import * as THREE from '../vendor/three.module.min.js';
import { mulberry32 } from './core.js';
import { createField, waterGLSL } from './weather.js';
import { createTurf } from './turf.js';
import { buildLitter } from './litter.js';
import { meadow } from './meadow.js';
import { groundGLSL, softenGroundSun } from './irradiance.js';
import { windGLSL } from './breeze.js';
import { canopyGLSL } from './canopy.js';
import { bakeBounce, bounceGLSL } from './bounce.js';

// Use the installed lamp centres, so a narrow highlight can still be seen
// when the source moves off-screen or is smaller than a ray-march step.
function lampCentres(scene) {
  const lamps=scene.getObjectByName('park/lantern-glass');
  if (!lamps) return [];
  lamps.updateWorldMatrix(true,false);
  const transform=new THREE.Matrix4();
  return Array.from({length:lamps.count},(_,i)=>{
    lamps.getMatrixAt(i,transform);
    return new THREE.Vector3().setFromMatrixPosition(transform).applyMatrix4(lamps.matrixWorld);
  });
}

function wetLamps(count) {
  return `
    uniform vec3 lanterns[${count}];
    float lampSpecular(vec2 xz,vec3 reflected) {
      float specular=0.;
      for(int i=0;i<${count};i++) {
        vec3 toLamp=lanterns[i]-vec3(xz.x,.06,xz.y);
        float r2=dot(toLamp,toLamp);
        if(r2>324.) continue;
        vec3 delta=reflected-toLamp*inversesqrt(r2);
        // Angular size of the glowing cylinder plus a rough skirt from
        // surface tension around grit. Each lobe moves with the viewer.
        float miss=dot(delta,delta)*r2/(.019+.00032*r2);
        float core=1./(1.+miss);
        float skirt=1./(1.+.081*miss);
        specular+=(core*core+.17*skirt*skirt)*(1.-smoothstep(100.,324.,r2));
      }
      return specular;
    }
  `;
}

function wetMaterial(grass, field, time, lanterns, {loadTexture, quality, preset, samples, wetSky, probeReady, groundLight, wetMask, canopy, bounceLight}) {
  const detailed = quality !== 'low';
  // Accumulated antialiasing averages shimmer away, so presets that use it can read sharper mip levels.
  const lod = bias => (wetMask && preset!=='mobile' ? bias-.55 : bias).toFixed(2);
  const base = 'assets/terrain/' + (grass ? 'grass' : 'asphalt');
  const map = loadTexture(base+'.webp');
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = samples;
  const normalMap = detailed ? loadTexture(base+'-n.webp', true) : null;
  if (normalMap) {
    normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
    normalMap.anisotropy = grass ? Math.min(4,samples) : 2;
  }
  const material = new THREE.MeshStandardMaterial({
    color: grass ? 0xabc886 : 0x979aab, map, normalMap, roughness: .89,
    normalScale: new THREE.Vector2(.64,.64), envMapIntensity: .7
  });
  material.customProgramCacheKey = () => (grass ? 'park-rain-' : 'street-rain-') + quality + (wetMask ? '-mask' : '') + '-' + lanterns.length;
  material.onBeforeCompile = shader => {
    softenGroundSun(shader,quality);
    shader.uniforms.wetSky = wetSky;
    shader.uniforms.groundLight = groundLight;
    if (bounceLight) shader.uniforms.bounceLight = bounceLight;
    shader.uniforms.windTime = time;
    shader.uniforms.probeReady = probeReady;
    shader.uniforms.drainage = { value: field.texture };
    if (grass) shader.uniforms.lawn = {value:field.turf.texture};
    shader.vertexShader = (grass ? 'attribute vec2 lawnUV; varying vec2 plotUV;\n' : '') +
      'varying vec2 groundXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      ${grass ? 'plotUV = lawnUV;' : ''}
      groundXZ = (modelMatrix * vec4(position,1.)).xz;`);
    if (grass && canopy) Object.assign(shader.uniforms,canopy.uniforms);
    if (lanterns.length) shader.uniforms.lanterns={value:lanterns};
    shader.fragmentShader = groundGLSL + windGLSL + (detailed ? waterGLSL : '') +
      (lanterns.length ? wetLamps(lanterns.length) : '') +
      (bounceLight ? bounceGLSL : '') + (grass && canopy ? canopyGLSL : '') + `
      ${grass ? 'uniform sampler2D lawn; varying vec2 plotUV;' : ''}
      varying vec2 groundXZ;
      uniform sampler2D drainage;
      uniform samplerCube wetSky;
      uniform bool probeReady;
      uniform float windTime;
    `+shader.fragmentShader
      .replace('#include <map_fragment>', `
        // Follow the same basin as the grass tufts, with smaller depressions
        // and individual clods breaking up the margin of the standing water.
        vec2 detailUv = groundXZ * vec2(1.,-1.) / ${grass ? '2.65' : '4.6'};
        vec3 base = texture2D(map, detailUv,${lod(.22)}).rgb;
        vec4 height = texture2D(drainage, groundXZ / vec2(27.,20.) + .5/512.);
        vec4 micro = texture2D(drainage, groundXZ / 3.7);
        float variation = texture2D(drainage, groundXZ / 43. + .24).r;
        float grain = (micro.a-.5)*.63 + (height.a-.5)*.37;
        float grit = (micro.r-.5)*1.9 + grain;
        ${grass ? `
          // A rotated second scale avoids repeating bright tufts in rows.
          vec2 rotatedUv = vec2(-detailUv.y,detailUv.x) * 1.63 + .42;
          float patchMix = smoothstep(.37,.61,variation + (micro.r-.5)*.45);
          base = mix(base, texture2D(map, rotatedUv,${lod(.4)}).rgb, patchMix);
          float litter = clamp((base.r - .20)*.58 - (base.g - base.r)*.42,-.13,.19);
          vec4 ground = plotUV.x < 0. ? vec4(height.r,.12,.63,.5) : texture2D(lawn,plotUV);
          float wear = smoothstep(.38,.98,ground.g + grit*.42 + litter*.39);
          float packedSoil = smoothstep(.46,.85,ground.g);
          // Compaction and standing water flatten the smallest ridges.
          height.r = ground.r;
          float relief = (grit*.13-litter*.31) * (1.-.29*wear);
        ` : `float relief = grit*.062;`}
        float depth = height.r + relief;
        float damp = smoothstep(.45,.685,depth);
        float puddle = smoothstep(.608,.665,depth);
        ${detailed ? `
          // A sub-centimetre aggregate layer. Its height, slopes and fine
          // grain share one mipmapped sample. Fade it before grazing angles
          // turn the individual granules into sparkling highlights.
          float resolve = 1.-smoothstep(3.,13.,length(vViewPosition));
          vec4 gritMap = texture2D(drainage, groundXZ/1.073 + .019*(height.gb-.5));
          float grains = (gritMap.a-.5)*.7 + (gritMap.r-.5)*.86;
          vec2 slopes = (gritMap.gb-.5)*vec2(1.,-1.);
          ${grass ? `
            // Soil clods protrude through shallow water. Break up their
            // shoreline at close range and filter it out before minification.
            float bank=depth-resolve*(.068*grains+.018*(micro.a-.5));
            float aa=min(.036,.34*fwidth(bank));
            puddle=smoothstep(.606-aa,.657+aa,bank);
            float film=smoothstep(.50,.622,bank)*(.33+.67*wear)*(1.-puddle);
            float margin=1.-smoothstep(.008+aa,.044+aa,abs(bank-.613));
          ` : ''}
          float nearDetail = resolve*(1.-puddle);
          ${grass ? `
            // The coarse drainage sample spans ~7 mm per texel. Its slope
            // follows the same clod as its height, while fine noise breaks
            // up the exposed grains along that clod's lip. Widen the
            // transition as it shrinks below a pixel at grazing angles.
            float gritHeight=(.5-micro.r)*.82+.54*grains+.32*(micro.a-.5);
            float footprint=min(.12,.46*fwidth(gritHeight));
            float chips=smoothstep(.088-footprint,.284+footprint,gritHeight)*nearDetail;
          ` : ''}
        ` : ''}
        diffuseColor.rgb *= base * (.65 + .72*variation) * (1.-.37*damp);
        ${grass ? `
          // High traffic exposes dry earth too. Small surviving pockets of
          // grass soften the transition from each patch to undisturbed turf.
          float mud = smoothstep(.51,.665,depth + (base.r-base.g)*.38 + wear*.131);
          mud = mix(mud,1.,packedSoil*(.35+.48*wear));
          float clod = clamp(.76 + grit + litter*4.5 + .5*(height.a-.5),.23,2.);
          vec3 earth = mix(vec3(.132,.094,.065),vec3(.085,.050,.037),damp)*clod;
          float growth = ground.b + (micro.r-.5)*.6 + litter*.84 + grain*.27;
          vec3 thatch = mix(vec3(1.,.77,.8),vec3(1.23,.9,.86),smoothstep(.35,.68,variation));
          diffuseColor.rgb *= mix(thatch,vec3(.82,.93,1.06),smoothstep(.17,.74,growth));
          diffuseColor.rgb *= mix(.63,1.38,smoothstep(.17,.81,growth));
          ${detailed ? `
            // Short, dense clumps shade the soil between their roots.
            float cover = smoothstep(.23,.79,growth)*(1.-wear);
            diffuseColor.rgb *= 1.-.37*cover*nearDetail;
            // Pale exposed grit and dark pores along the damp track.
            earth *= 1.+.61*grains*nearDetail;
            earth += vec3(.091,.075,.052)*chips*(1.-damp*.65);
            // The damp crevice stays dark at the foot of exposed grit.
            earth *= 1.-.29*smoothstep(.02,.21,-gritHeight)*nearDetail;
            // Damp silt darkens and takes on a slightly cooler sheen.
            earth *= mix(vec3(1.),vec3(.54,.61,.7),film);
            earth *= 1.-.32*margin*resolve;
          ` : ''}
          diffuseColor.rgb = mix(diffuseColor.rgb,earth,mud);
          diffuseColor.rgb *= mix(vec3(.59,.66,.79),vec3(1.19,1.15,.98),smoothstep(.28,.74,ground.a));
        ` : detailed ? `
          // Blend irregular stretches of bitumen with exposed pale stones.
          // The road noise and the source photograph have different periods.
          float binder = smoothstep(.28,.66,micro.r + .63*(variation-.5) - .47*grains*nearDetail);
          diffuseColor.rgb *= mix(vec3(1.19,1.16,1.13),vec3(.74,.79,.84),binder);
          diffuseColor.rgb += vec3(.051,.044,.04)*smoothstep(.19,.43,grains)*nearDetail;
        ` : ''}
        diffuseColor.rgb *= 1. - .35*puddle;
      `)
      .replace('#include <roughnessmap_fragment>', `
        float surfaceRoughness = roughness - damp*.52 + .26*grain;
        ${detailed ? grass ? `
          surfaceRoughness += ((.21*grains-.08*wear)*nearDetail+.14*chips)*mud-.24*film;
        ` : `
          surfaceRoughness += .17*grains*nearDetail - .16*binder;
        ` : ''}
        float roughnessFactor = mix(clamp(surfaceRoughness,.21,1.), .17, puddle);`)
      .replace('#include <normal_fragment_maps>', `
        #ifdef USE_NORMALMAP_TANGENTSPACE
          vec3 n = texture2D(normalMap,detailUv,${lod(.39)}).xyz * 2. - 1.;
          ${grass ? `
            vec3 second = texture2D(normalMap,rotatedUv,${lod(.55)}).xyz * 2. - 1.;
            n = mix(n, vec3(second.y,-second.x,second.z),patchMix);
            vec2 pores = (micro.gb-.5)*vec2(.95,-.95)*(1.+.68*nearDetail)+slopes*nearDetail;
            n.xy = mix(n.xy,n.xy*.28+pores,mud)*(1.-.45*film-.22*packedSoil);
          ` : `
            n.xy *= 1.-.28*binder;
            n.xy += .56*slopes*nearDetail;
          `}
          n.xy *= normalScale * (1.-.97*puddle);
          normal = normalize(tbn * n);
        #endif`)
      .replace('#include <opaque_fragment>', `
        // Matte vegetation, glossy clods and smooth open water have different
        // specular responses. Avoid doubling the scene probe and the sky IBL.
        outgoingLight = totalDiffuse + totalSpecular * mix(${grass ? '.24' : '.52'},.91,damp) * (1.-.75*puddle);
        ${grass ? `
          // Backlit seed heads remain visible in the transition to mipped grass.
          // Narrow flecks survive the loss of the last geometric grass LOD.
          float across = smoothstep(6.,21.,length(vViewPosition));
          float seed = smoothstep(.50,.77,micro.r+.47*grain+.23*(height.a-.5));
          float tips = smoothstep(.42,.77,growth+.21*(height.a-.5));
          // Let the larger patches carry the contrast as individual tips
          // disappear. Retain the cool colour of dense growth in shade.
          float speckle = (.15+.85*across)*seed + .47*tips;
          vec3 straw = mix(vec3(.63,.51,.32),vec3(1.15,.84,.47),across);
          outgoingLight += totalDiffuse * straw*speckle*ground.a*(1.-mud);
        ` : ''}
        vec2 light = illumination(groundXZ);
        outgoingLight = litSurface(outgoingLight,diffuseColor.rgb,light);
        ${bounceLight ? `
          vec3 spill=lateralBounce(groundXZ);
          outgoingLight+=diffuseColor.rgb*spill*(1.-.65*light.r)*(1.-.8*puddle);
        ` : ''}
        ${grass ? `
          // Warm lateral light leaks through the high grass alongside lamps.
          float rim = smoothstep(.5,.86,ground.a+.21*grain)*(.31+.69*tips);
          outgoingLight += diffuseColor.rgb * vec3(.58,.37,.13) * rim * (1.-mud)*(1.-light.r);
          ${canopy ? `
            vec2 sun=parkSun(groundXZ,length(vViewPosition));
            float beam=sun.y*(1.-light.r)*(.63+.53*tips+.31*seed)*(1.-.52*mud);
            outgoingLight *= 1.-vec3(.15,.12,.06)*sun.x+vec3(1.18,.73,.23)*beam;
          ` : ''}
        ` : ''}
        ${grass && detailed ? `
          // A wet film scatters the sky over a wide angle. Keep it out of
          // the screen-space water mask so only open water mirrors objects.
          float grazing=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
          vec3 skyFilm=vec3(.073,.081,.098)*(.13+.79*grazing*grazing);
          outgoingLight+=skyFilm*film*(1.-light.r)*(.65+.35*resolve);
        ` : ''}
        if (puddle>.005) {
          vec3 eyeDir = inverseTransformDirection(normalize(vViewPosition),viewMatrix);
          vec2 ripple = (micro.gb-.5) * ${detailed ? '.016' : '.048'};
          ${grass && detailed ? `
            // Water clings to soil at the edge of a pool. Only the nearest
            // rim bends the reflection, keeping the centre relatively calm.
            ripple+=margin*resolve*(slopes*.127+(height.gb-.5)*.16);
          ` : ''}
          vec3 rings = vec3(0.);
          ${quality !== 'low' ? `
            rings = waterSlope(drainage,groundXZ,windTime,length(vViewPosition));
            ripple += rings.xy;
          ` : ''}
          vec3 waterNormal = normalize(vec3(ripple.x,1.,ripple.y));
          vec3 reflection = reflect(-eyeDir,waterNormal);
          float glow = pow(max(0.,dot(reflection,normalize(vec3(-.05,.29,-1.)))),8.);
          vec3 reflected = mix(vec3(.16,.19,.24),vec3(.90,.38,.16),glow);
          if (probeReady) reflected = mix(reflected,textureCube(wetSky,reflection).rgb,.76);
          float fresnel = .148 + .52*pow(1.-clamp(dot(eyeDir,waterNormal),0.,1.),3.);
          float glint = smoothstep(.51,.76,micro.r+.47*grain + .28*(height.a-.5));
          reflected += vec3(1.11,.59,.29) * glint * max(0.,-reflection.z-.39*reflection.x)
                       * ${grass ? '.56' : '.32'};
          ${grass ? `
            // A low west-facing strip of warm sky is mirrored in shallow ruts.
            float west = pow(max(0.,dot(reflection,normalize(vec3(-.86,.32,-1.)))),18.);
            reflected += vec3(1.41,.67,.36)*west*(.52+1.13*glint)*${lanterns.length ? '.39' : '1.'};
            reflected *= mix(vec3(.63,.61,.61),vec3(.93,.89,.88),smoothstep(.62,.73,depth));
            ${lanterns.length ? `
              float mirror=lampSpecular(groundXZ,reflection);
              reflected+=vec3(3.6,1.56,.51)*mirror*(1.-light.r*.71);
            ` : ''}
          ` : ''}
          reflected += vec3(.46,.21,.067)*light.g*(.32+glint);
          reflected += vec3(.63,.48,.39)*rings.z;
          outgoingLight = mix(outgoingLight,reflected,puddle*fresnel);
          // Compress only the specular peaks on wet ground to retain sunset colour.
          outgoingLight /= 1. + .84 * smoothstep(.07,.5,puddle) * outgoingLight;
        }
        #include <opaque_fragment>
        // Resolved coverage is available to the reflection pass at MSAA edges.
        ${wetMask ? 'gl_FragColor.a=1.-puddle;' : ''}
      `);
  };
  return material;
}

// A single indexed surface per material, with metre-based texture coordinates.
function surfaces(scene, material, rects, {turf, striping} = {}) {
  const pos=[],uv=[],ix=[],plots=[],edge=[];
  for (const [x,z,w,d,y] of rects) {
    const i=pos.length/3;
    pos.push(x,y,z,x+w,y,z,x+w,y,z+d,x,y,z+d);
    uv.push(x,-z,x+w,-z,x+w,-z-d,x,-z-d);
    if (turf) plots.push(...turf.uv(x,z),...turf.uv(x+w,z),...turf.uv(x+w,z+d),...turf.uv(x,z+d));
    if (striping) {
      // Signed distance from the stripe centre in metres.
      const half=Math.min(w,d)*.5;
      edge.push(-half, w<d ? half : -half, half, w<d ? -half : half);
    }
    ix.push(i,i+2,i+1,i,i+3,i+2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  if (turf) geo.setAttribute('lawnUV',new THREE.Float32BufferAttribute(plots,2));
  if (striping) geo.setAttribute('stripeOffset',new THREE.Float32BufferAttribute(edge,1));
  geo.setIndex(ix); geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo,material);
  mesh.receiveShadow = true; scene.add(mesh);
  return mesh;
}

// Stone, kerbs and stripes use the same world coordinates as the wet ground.
function lightPaving(shader,quality,groundLight,bounceLight) {
  softenGroundSun(shader,quality);
  shader.uniforms.groundLight = groundLight;
  if (bounceLight) shader.uniforms.bounceLight=bounceLight;
  shader.fragmentShader = groundGLSL + (bounceLight ? bounceGLSL : '') + shader.fragmentShader.replace('#include <opaque_fragment>', `
    vec2 xz = cameraPosition.xz - (vec4(vViewPosition,0.)*viewMatrix).xz;
    vec3 sheen = totalSpecular / (1.+2.2*totalSpecular);
    outgoingLight = litSurface(totalDiffuse+sheen,diffuseColor.rgb,illumination(xz));
    ${bounceLight ? 'outgoingLight+=diffuseColor.rgb*lateralBounce(xz);' : ''}
    #include <opaque_fragment>`);
}

function paving(quality,groundLight,bounceLight) {
  const c=document.createElement('canvas'); c.width=c.height=512;
  const ctx=c.getContext('2d'),rng=mulberry32(156);
  ctx.fillStyle='#4c4540';ctx.fillRect(0,0,512,512);
  for(let j=0;j<6;j++) for(let i=-1;i<3;i++) {
    const v=119+Math.floor(20*rng());
    ctx.fillStyle='rgb('+v+','+(v-6)+','+(v-10)+')';
    ctx.fillRect((i+(j%2)*.5)*512/3,j*512/6,169,84);
  }
  for(let i=0;i<32000;i++){
    ctx.fillStyle=rng()<.5?'rgba(235,234,232,.25)':'rgba(33,31,30,.29)';
    ctx.fillRect(rng()*512,rng()*512,1.1,1.1);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.repeat.setScalar(.35);map.anisotropy=4;
  const material = new THREE.MeshStandardMaterial({map,roughness:.63,bumpMap:map,bumpScale:.051});
  material.onBeforeCompile = shader => lightPaving(shader,quality,groundLight,bounceLight);
  return material;
}

// Height of the road markings. Stains and craters have to lie above it.
export const PAINT = .012;
function roadPaint(scene, MAP, asphalt, field, quality, groundLight) {
  const white=[], yellow=[];
  for(const r of MAP.roads) {
    const alongX = r.axis==='x';
    const mark = (group,t,side,w,d)=>group.push(alongX?[t,r.c+side,w,d,PAINT]:[r.c+side,t,d,w,PAINT]);
    const crossings = MAP.roads.filter(v=>v.axis!==r.axis);
    for(let t=-198;t<198;t+=6) {
      if(crossings.some(o=>Math.abs(t+1.6-o.c)<o.w*.5+6.6)) continue;
      if(r.w>17) for(const sign of [-1,1]) mark(white,t,sign*r.w*.245,3.3,.14);
    }
    let start=-200;
    for(const crossing of [...crossings,{c:206,w:0}]) {
      const end=crossing.c-crossing.w/2-4.6;
      for(const sign of [-1,1]) {
        const offset = r.name==='Taiwan Blvd'?1.59:.09;
        mark(yellow,start,sign*offset-.055,end-start,.11);
        mark(white,start,sign*(r.w/2-.53)-.08,end-start,.16);
      }
      if(crossing.c>200) break;
      for(const side of [-1,1]) for(let s=-r.w/2+1;s<r.w/2-1;s+=.88) {
        if(r.name==='Taiwan Blvd' && Math.abs(s)<1.8) continue;
        mark(white,crossing.c+side*(crossing.w/2+2.55)-1.4,s,2.8,.46);
      }
      start=crossing.c+crossing.w/2+4.6;
    }
  }
  for(const [rects,color] of [[white,0xc1bcb2],[yellow,0xe3a842]]) {
    const paint = new THREE.MeshStandardMaterial({color,roughness:.57,map:asphalt.map});
    paint.onBeforeCompile = shader => {
      lightPaving(shader,quality,groundLight);
      shader.uniforms.drainage = { value: field.texture };
      shader.vertexShader = 'attribute float stripeOffset; varying vec2 stripe;\n' + shader.vertexShader
        .replace('#include <begin_vertex>', `
          #include <begin_vertex>
          stripe = vec2(stripeOffset,abs(stripeOffset));
        `);
      shader.fragmentShader = 'uniform sampler2D drainage; varying vec2 stripe;\n' + shader.fragmentShader
        .replace('#include <map_fragment>', `
          // Abrasion exposes the tarmac first at the edge of a painted line.
          vec3 road = texture2D(map,vMapUv/4.6).rgb;
          vec4 wear = texture2D(drainage,vMapUv/3.13);
          // Wide pedestrian markings wear away inside the stripe too.
          // Filter the narrow edge at distance to keep chipped paint steady.
          float footprint = fwidth(stripe.x);
          float fray = 1.-smoothstep(.0,.017+footprint,stripe.y-abs(stripe.x));
          float crossing = step(.2,stripe.y)*smoothstep(.36,.63,wear.r);
          float chipped = smoothstep(.56,.81,wear.r+.49*(wear.a-.5)+.18*fray+.113*crossing);
          diffuseColor.rgb *= clamp(.51 + road.g*3.6 + .28*(wear.a-.5),.43,1.08);
          diffuseColor.rgb = mix(diffuseColor.rgb,road*.34,chipped);
        `).replace('#include <roughnessmap_fragment>', `
          float roughnessFactor = roughness+.24*chipped+.19*(wear.a-.5);
        `);
    };
    surfaces(scene,paint,rects,{striping:true});
  }
}

// The northern park is well outside the city-hall cubemap. Use the shared
// sky lighting and a gently moving normal instead of reflecting that probe.
function buildPond(scene, pond, field, time, wetMask) {
  const water = new THREE.MeshStandardMaterial({
    color:0x233437, roughness:.18, metalness:.32, map:field.texture,
    transparent:true, depthWrite:false
  });
  // Preserve the translucent shoreline in RGB while reducing the dry mask
  // by the same coverage. The pond lies just 3 cm above the ground depth.
  if (wetMask) {
    water.blending=THREE.CustomBlending;
    water.blendSrcAlpha=THREE.ZeroFactor;
    water.blendDstAlpha=THREE.OneMinusSrcAlphaFactor;
  }
  water.onBeforeCompile = shader => {
    shader.uniforms.windTime = time;
    shader.fragmentShader = windGLSL + waterGLSL + 'uniform float windTime;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', `
        vec2 xz = cameraPosition.xz - (vec4(vViewPosition,0.)*viewMatrix).xz;
        vec4 dirt = texture2D(map,xz/4.);
        float edge = 2.*length(vMapUv-.5) + .031*(dirt.r-.5) + .009*(dirt.a-.5);
        float silt = smoothstep(.955,.986,edge);
        diffuseColor.a = 1.-smoothstep(.978,.998,edge);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.12,.069,.036) * (dirt.r+dirt.a),silt);
      `)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness+.56*silt;')
      .replace('#include <normal_fragment_maps>', `
        vec3 rings = waterSlope(map,xz,windTime,length(vViewPosition));
        vec2 wave = rings.xy*1.7;
        normal = normalize(mat3(viewMatrix) * vec3(wave.x,1.,wave.y));
      `).replace('#include <opaque_fragment>', `
        outgoingLight += vec3(.086,.073,.068)*rings.z;
        #include <opaque_fragment>
      `);
  };
  const pool = new THREE.Mesh(new THREE.CircleGeometry(pond.r*1.022,96),water);
  pool.scale.x=1.5;pool.rotation.x=-Math.PI/2;pool.position.set(pond.x,.09,pond.z);
  pool.receiveShadow=true;
  scene.add(pool);
}

export function buildTerrain(scene, MAP, options) {
  const {bounceLight,groundLight,canopy}=options;
  const field=createField(), pavingMat=paving(options.quality,groundLight,bounceLight);
  field.turf = createTurf(MAP,field,options.quality);
  if (bounceLight) bounceLight.value=bakeBounce(MAP,field.turf,groundLight.value);
  field.turf.texture.anisotropy = options.samples;
  field.texture.anisotropy = Math.min(4,options.samples);
  options.sky.material.uniforms.clouds.value = field.texture;
  const time = { value: 0 };
  const lamps=options.quality==='low' ? [] : lampCentres(scene);
  const asphalt=wetMaterial(false,field,time,[],options),park=wetMaterial(true,field,time,lamps,options);
  // The 900 m road plane lies underneath both parks and every plaza. Fill
  // depth with the opaque scenery, kerbs and road markings first, then
  // shade only exposed ground. Keep all of it ahead of the sky (order 5).
  surfaces(scene,asphalt,[[-450,-450,900,900,0]]).renderOrder=2;
  const edges=[], plazas=[],lawns=[[-200,-126.5,400,3,.12]];
  for (const b of MAP.blocks) {
    const {x0,x1,z0,z1}=b,w=x1-x0,d=z1-z0;
    (b.green?lawns:plazas).push([x0,z0,w,d,.06]);
    edges.push([x0,z0,w,.3,.071],[x0,z1-.3,w,.3,.071],[x0,z0+.3,.3,d-.6,.071],[x1-.3,z0+.3,.3,d-.6,.071]);
  }
  surfaces(scene,park,lawns,{turf:field.turf}).renderOrder=1;
  surfaces(scene,pavingMat,plazas).renderOrder=1;
  const kerb=new THREE.MeshStandardMaterial({color:0xb3a797,roughness:.74});
  kerb.onBeforeCompile=pavingMat.onBeforeCompile;
  surfaces(scene,kerb,edges);
  roadPaint(scene,MAP,asphalt,field,options.quality,groundLight);
  const pond=MAP.decos.find(d=>d.type==='pond');
  if (pond) buildPond(scene,pond,field,time,options.wetMask);
  const updateGrass = meadow(scene,MAP,field,options.quality,groundLight,canopy,bounceLight,options.grass);
  const updateLitter = buildLitter(scene,MAP,field,options.quality,groundLight,canopy,bounceLight);
  return (camera, elapsed = 0) => {
    time.value = elapsed;
    updateGrass(camera, elapsed);
    updateLitter(camera, elapsed);
  };
}
