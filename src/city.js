// City elevations. The playable footprint always comes from map.js. Glass is
// recessed behind solid stone piers and slab edges, independent of collision.
import * as THREE from '../vendor/three.module.min.js';
import { bounceGLSL, receiveBounce } from './bounce.js';
import { mulberry32 } from './core.js';
import { blastSites } from './wreckage.js';
import { skylineDistrict, skylineMaterial } from './skyline.js';
import { panoramaGLSL } from './daylight.js';

function texture(width, height, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d'));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// One atlas of lit interiors shared by all windows. The fragment shader moves
// this back plane behind the mullions as the viewer moves along the street.
function interiors(rng, size) {
  return texture(size, size, ctx => {
    ctx.scale(size / 1024, size / 1024);
    for (let i = 0; i < 64; i++) {
      ctx.save();
      ctx.translate((i % 8) * 128, Math.floor(i / 8) * 128);
      const rect = (color, x, y, w, h) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };
      const grad = ctx.createLinearGradient(0, 25, 0, 122);
      grad.addColorStop(0, '#ffecca');
      grad.addColorStop(0.55, '#fdbd71');
      grad.addColorStop(1, '#78432c');
      rect(grad, 0, 0, 128, 128);
      rect('#bb835a', 0, 0, 128, 35);
      for (let j = 0; j < 3; j++) rect('#ffd4a4', 0, 15 + j * 9, 128, 1);
      rect('#fffbe3', 10 + rng() * 20, 20, 68, 4);
      rect('#ffddae', 31 + rng()*24, 28, 32, 2);
      for (let j = 0; j < 3; j++) rect('#91523266', j * 42 + 7, 36, 2, 69);
      const x = 10 + rng() * 47;
      if (i % 3 === 0) {
        rect('#78493c', x, 48, 39, 21);
        rect('#c6875f', x + 2, 50, 35, 17);
      } else if (i % 3 === 1) {
        rect('#844730', x+8, 39, 48, 65);
        rect('#a76540', x+9, 41, 22, 61);
        rect('#c0895b', x+33, 41, 21, 61);
      } else {
        for (let j = 0; j < 5; j++) {
          rect('#784e3b', x, 52+9*j, 55, 2);
          for (let k = 0; k < 12; k++) rect('#764638bd', x+rng()*47, 46+9*j, 3, 6);
        }
      }
      rect('#5b3832', 0, 91, 128, 3);
      rect('#302933', 0, 102, 128, 26);
      rect('#312c36', 2 + rng() * 107, 0, 2 + rng() * 7, 128);
      // Reserve the last row for the long, open public galleries. Painted
      // back walls, ceiling grids, pendant lamps and waist-height dividers
      // sit behind the closer door frames built out of geometry.
      if (i>=56) {
        const door = i<60;
        const light = ctx.createLinearGradient(0,12,0,125);
        light.addColorStop(0,'#423a3a');
        light.addColorStop(.42,door?'#ffbf72':'#ebb678');
        light.addColorStop(.76,'#b27a43');
        light.addColorStop(1,'#463832');
        rect(light,0,0,128,128);
        for (let k=0;k<4;k++) {
          const x=k*32;
          rect('#3928279e',x,53,2,65);
          rect('#5c403785',x+2,56,29,37);
          if ((k+i)%3) rect('#feb665bb',x+4,58,25,32);
          rect('#6e4b35', x,64,32,2);
        }
        for (let j=0;j<4;j++) {
          const y=17+j*10;
          rect('#392a2596',0,y,128,1);
          rect('#ffe2a5',8+6*j,y+4,6,2);
          rect('#ffe2a5',108-6*j,y+4,7,2);
        }
        rect('#ffe2a9',0,49,128,4);
        rect('#ffeeda',43,39,35,3);
        const px = 30+(i%4)*19;
        rect('#291f21cf',px,18,door?6:3,102);
        rect('#382625',0,97,128,4);
        rect('#4c3830',px+6,86,31,16);
        rect('#372c2a',px-22,80,18,10);
        rect('#392d2a',px-15,89,3,11);
        rect('#171923bb',0,112,128,16);
        // Narrow pendant lamps, handrails and reflections on the lobby floor.
        for (let j=0;j<3;j++) {
          const lx = 17+43*j+(i%3)*3;
          const ly = 37+(j+i)%3*4;
          rect('#271e21bb',lx,12,1,ly-12);
          rect('#482d22',lx-7,ly,15,3);
          rect('#fff2c5',lx-6,ly+2,13,2);
          rect('#dd954d55',lx-4,113,8,14);
        }
        rect('#331f206b',0,92,128,2);
        rect('#ffe6b56b',0,91,128,1);
        for (let x=6;x<128;x+=21) rect('#3c292778',x,93,1,19);
      }
      ctx.restore();
    }
  });
}

// A transparent layer in front of the lit wall. Tile layout matches the
// interior atlas, with the last eight tiles reserved for lobbies and galleries.
function furnishings(size) {
  const random=mulberry32(1373);
  const map=texture(size,size,ctx=>{
    ctx.scale(size/1024,size/1024);
    for(let i=0;i<64;i++) {
      ctx.save();
      ctx.translate(i%8*128,Math.floor(i/8)*128);
      function rect(x,y,w,h,color='#252535') {
        ctx.fillStyle=color;
        ctx.fillRect(x,y,w,h);
      }
      const hall=i>=56, bridge=i>=60;
      const desk=13+random()*34;
      if(hall) {
        // Reception counter or waiting bench, with a brushed metal reveal.
        rect(desk,102,63,23,'#594136');
        rect(desk-2,101,67,3,'#291d24');
        rect(desk,104,63,1,'#edbb7b');
        rect(desk+2,116,59,9);
        if(bridge) {
          rect(0,99,128,2);
          rect(0,98,128,1,'#efb776');
          for(let x=8;x<128;x+=16) rect(x,101,1,26);
        }
      } else {
        // Office desks and task chairs. Set monitors at different heights
        // so the view down a row isn't a series of identical silhouettes.
        rect(desk,95,66,5,'#392a29');
        rect(desk+2,99,3,27); rect(desk+60,99,3,27);
        const m=desk+6+random()*16, h=67+random()*7;
        rect(m,h,25,15); rect(m+11,h+15,3,95-h-15);
        rect(m+7,93,12,2); rect(m+1,h+1,23,1,'#957768');
        const chair=desk+36;
        rect(chair,83,19,19,'#211b26');
        rect(chair-2,101,23,4); rect(chair+8,105,3,18);
        rect(chair+1,122,17,3);
      }
      if(hall || i%3===1) {
        const x=desk>29?19:106;
        rect(x-7,110,14,16,'#49342e');
        rect(x-8,110,16,3,'#685044');
        const top=73+random()*13;
        rect(x-1,top,2,111-top);
        for(let j=0;j<16;j++) {
          const y=top+(101-top)*j/16;
          const w=(j%2 ? -1 : 1)*(6+random()*10);
          const rise=4+random()*10;
          ctx.beginPath();
          ctx.moveTo(x,y);
          ctx.quadraticCurveTo(x+w*.42,y-rise-3,x+w,y-rise*.45);
          ctx.quadraticCurveTo(x+w*.66,y+1,x,y);
          ctx.fillStyle=j%3 ? '#26382c' : '#40523c';
          ctx.fill();
        }
      }
      ctx.restore();
    }
  });
  map.premultiplyAlpha=true;
  return map;
}

// The cube was captured in the park. Project reflected rays to the surrounding
// frontages before sampling it, so adjacent panes show one continuous block.
function parkWalls({playerStart:eye,buildings}) {
  const walls=new THREE.Vector4(eye.x-115,eye.z-150,eye.x+115,eye.z+150);
  for(const {x,z,w,d} of buildings) {
    const dx=x-eye.x, dz=z-eye.z;
    if (Math.abs(dx)>Math.abs(dz)) {
      if (dx>w/2) walls.z=Math.min(walls.z,x-w/2);
      if (-dx>w/2) walls.x=Math.max(walls.x,x+w/2);
    } else {
      if (dz>d/2) walls.w=Math.min(walls.w,z-d/2);
      if (-dz>d/2) walls.y=Math.max(walls.y,z+d/2);
    }
  }
  return walls;
}

function curtainWall(atlas, stone, map, options) {
  const origin=map.playerStart;
  const environment = options.sky?.material?.uniforms;
  const probe = options.quality!=='low' && options.wetSky && options.probeReady;
  const detail=options.quality!=='low';
  const clouds=detail && environment?.clouds && environment?.cloudTime;
  return new THREE.ShaderMaterial({
    fog: true,
    defines:{BLASTED:1,...(probe && {CITY_PROBE:1}),...(detail && {FURNISHED:1}),...(clouds && {CLOUD_GLASS:1})},
    shadowSide: THREE.DoubleSide,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      atlas: { value: atlas },
      stone: { value: stone },
      ...(options.bounceLight && {bounceLight:options.bounceLight}),
      ...(detail && {furniture:{value:furnishings(options.quality==='high'?1024:512)}}),
      ...(probe && {
        wetSky: options.wetSky,
        probeReady: options.probeReady,
        probeOrigin: { value:new THREE.Vector3(origin.x,1.67,origin.z) },
        parkWalls: {value:parkWalls(map)},
      }),
      ...(clouds && {clouds:environment.clouds,cloudTime:environment.cloudTime}),
      panorama: environment?.panorama || { value: null },
      loaded: environment?.loaded || { value: false },
    },
    vertexShader: `
      #include <fog_pars_vertex>
      attribute vec4 spec;
      attribute vec3 baySize;
      attribute vec4 blast;
      varying vec4 vBlast; varying vec3 place;
      varying vec3 location, faceNormal;
      varying vec4 finish;
      varying vec2 cell, metres;
      varying float frameDepth;
      void main() {
        cell = uv;
        metres = baySize.xy;
        frameDepth = baySize.z;
        finish = spec;
        location = (modelMatrix * vec4(position, 1.)).xyz;
        vBlast = blast; place = location;
        faceNormal = normal;
        #include <begin_vertex>
        #include <project_vertex>
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      #include <common>
      #include <fog_pars_fragment>
      uniform sampler2D atlas;
      #ifdef FURNISHED
        uniform sampler2D furniture;
      #endif
      uniform sampler2D stone;
      uniform sampler2D panorama;
      uniform bool loaded;
      ${panoramaGLSL}
      ${options.bounceLight ? bounceGLSL : ''}
      #ifdef CITY_PROBE
        uniform samplerCube wetSky;
        uniform bool probeReady;
        uniform vec3 probeOrigin;
        uniform vec4 parkWalls;
      #endif
      #ifdef CLOUD_GLASS
        uniform sampler2D clouds;
        uniform float cloudTime;
      #endif
      varying vec3 location, faceNormal;
      varying vec4 finish;
      varying vec2 cell, metres;
      varying float frameDepth;
      ${blastGLSL}
      float noise2(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * vec3(.1031,.103,.0973));
        p3 += dot(p3,p3.yzx+33.33);
        return fract((p3.x+p3.y)*p3.z);
      }
      // Convolve a narrow divider with a one-pixel footprint. Keep the
      // integrated coverage of subpixel bars as their centres move.
      float barCoverage(float d,float halfWidth,float pixel) {
        float w=max(pixel*1.49,halfWidth*.23);
        return clamp((halfWidth+.5*w-abs(d))/w,0.,min(1.,2.*halfWidth/w));
      }
      void main() {
        vec2 pane = fract(cell), grid = floor(cell) + finish.x;
        float r = noise2(grid), k = noise2(grid + 19.0);
        vec3 ray = normalize(location - cameraPosition);
        vec3 across = vec3(faceNormal.z,0.,-faceNormal.x);
        vec2 edge = min(pane,1.-pane);
        // Each insulated unit has a slight bow and a narrow seal. Vary the
        // reflection with the surface normal, keeping the interior ray straight.
        vec2 localPane = fract(pane*vec2(2.,finish.w>.5 ? 3. : 1.))-.5;
        vec2 bow = localPane*(.006+.015*k) + (vec2(r,k)-.5)*.013;
        vec3 mirror = reflect(ray,normalize(faceNormal + across*bow.x + vec3(0.,bow.y,0.)));
        float grazing = pow(1.-clamp(dot(-ray,faceNormal),0.,1.),4.);
        // Vertical panes reflect a simplified neighbouring skyline at the
        // horizon and the evening sky above. Each bay has minor distortion.
        float u = mirror.x + mirror.z * .73 + (r-.5)*.011;
        float v = mirror.y + (k-.5)*.018;
        float block = floor(u*7.);
        float height = .1 + .49 * noise2(vec2(block,1.));
        vec3 cool = mix(vec3(.15,.165,.24),vec3(.06,.092,.17),smoothstep(.2,1.,v));
        float west = smoothstep(.0,.8,-mirror.x) * (1. - smoothstep(.35,1.,v));
        vec3 sky = mix(cool,vec3(.62,.31,.17),west);
        if (loaded) {
          float angle = skyAngle(mirror) + (r-.5)*.013;
          vec2 skyUv = panoramaUV(angle,v);
          vec3 skySample = texture2D(panorama,skyUv).rgb;
          vec3 gain = mix(vec3(.25,.21,.21),vec3(.06,.072,.095),smoothstep(.18,.52,v));
          sky = .5 * sky + .5 * min(skySample * gain, vec3(.82,.58,.42));
          #ifdef CLOUD_GLASS
            // Reflect the low bank at the same angular scale and speed as
            // the visible sky. Keep only broad undulations through glass.
            vec2 wind=vec2(.00063,.00017)*cloudTime;
            vec2 lower=mirror.xz*(.43/(max(mirror.y,0.)+.15))-wind;
            float cloud=texture2D(clouds,lower*.51+.13,2.).r;
            float cover=smoothstep(.22,.77,cloud)*smoothstep(.08,.31,v);
            sky=mix(sky,vec3(.033,.055,.103),cover*.81);
          #endif
        }
        vec3 city = vec3(.028,.037,.061) * (.6 + .85*noise2(vec2(block,5.)));
        vec2 reflGrid = vec2(u * 69., v * 52.);
        city += vec3(.075,.045,.027) * step(.92,noise2(floor(reflGrid))) *
                step(.15,fract(reflGrid.x))*step(.48,fract(reflGrid.y)) * smoothstep(.04,.17,v);
        vec3 reflected = mix(city,sky,smoothstep(height-.009,height+.009,v));
        float streak = 0.;
        #ifdef CITY_PROBE
          // Bound the parallax correction near the corners of the park and
          // fade to the procedural skyline outside the probe's neighbourhood.
          if (probeReady) {
            vec2 sense=step(vec2(0.),mirror.xz);
            vec2 wall=mix(parkWalls.xy,parkWalls.zw,sense);
            vec2 toWall=(wall-location.xz)*(sense*2.-1.)/max(abs(mirror.xz),vec2(.001));
            float reach = clamp(min(toWall.x,toWall.y),5.,220.);
            vec3 direction = location-probeOrigin + reach*mirror;
            vec3 captured = textureCube(wetSky,direction).rgb;
            float local = smoothstep(5.,36.,reach)*(1.-smoothstep(96.,155.,length(location.xz-probeOrigin.xz)));
            float skyMix=smoothstep(.22,.66,v);
            reflected = mix(reflected,min(captured,vec3(.65,.51,.42)),local*(.91-.38*skyMix));
          }
          vec2 washUv=vec2(dot(across,location),location.y)*vec2(.146,.078);
          // Dust adheres to the pane above a wet seal. A thinner trail
          // hangs from the upper frame after the rain stops.
          float grime=texture2D(stone,washUv+finish.xx).g;
          float sillDust=1.-smoothstep(.018,.23+.14*grime,pane.y);
          streak=grime*(.22+.81*sillDust+.56*smoothstep(.45,.98,pane.y));
        #endif
        reflected *= (.38 + .34*r + .20*abs(mirror.x)) * finish.z;
        // Recessed civilian offices, entrance halls and the two-storey gallery
        // share a room atlas. Project a view ray through the pane into the room.
        // Positive finishes belong to City Hall. Negative finishes select
        // curtain wall offices, retail, apartments and shop fronts.
        bool civic = finish.w > .5;
        bool district = finish.w < -.5;
        bool retail = abs(finish.w+2.) < .5;
        bool apartment = abs(finish.w+3.) < .5;
        bool store = finish.w < -3.5;
        bool lobby = finish.w > 1.5 && finish.w < 2.5;
        bool gallery = finish.w > 2.5 && finish.w < 3.5;
        bool hall = lobby || gallery || store;
        bool office = civic && !hall;
        // Use actual bay dimensions so side walls have a consistent depth
        // in metres even when adjoining elevations have different widths.
        vec2 bounds = office ? vec2(.124,.52) : gallery ? vec2(.094,.88)
                    : hall ? vec2(.035,.93) : vec2(.117,.977);
        float span=bounds.y-bounds.x;
        vec2 roomUV=vec2(pane.x,(pane.y-bounds.x)/span);
        vec2 entry=clamp(roomUV,0.,1.);
        vec2 slope = vec2(dot(ray,across),ray.y)/max(.19,dot(-ray,faceNormal));
        vec2 delta = slope*(hall ? 3.3 : apartment ? 2.6 : 2.05)/(metres*vec2(1.,span));
        vec2 reach=mix(entry,1.-entry,step(vec2(0.),delta))/max(abs(delta),vec2(.0001));
        // Hallways run continuously across adjacent glazed bays.
        if(hall) reach.x=2.;
        float depth=min(1.,min(reach.x,reach.y));
        vec2 hit=entry+delta*depth;
        vec2 tile=floor(vec2(k,noise2(grid+3.))*vec2(8.,7.))+vec2(0.,1.);
        if(hall) {
          tile=vec2(mod(floor(cell.x)+floor(hit.x),4.)+(gallery?4.:0.),0.);
          hit.x=fract(hit.x);
        }
        vec2 st=hit;
        if(depth<1.) {
          if(reach.x<reach.y) st.x=mix(.47,hit.x,depth);
          else st.y=mix(hit.y,hit.y>.5?.72:.16,depth);
        }
        // Derivatives of continuous facade coordinates prevent wrong mip
        // levels at the seams between unrelated rooms in the atlas.
        vec2 dx=dFdx(cell)*vec2(.171,.171/span);
        vec2 dy=dFdy(cell)*vec2(.171,.171/span);
        vec3 room=textureGrad(atlas,(tile+.035+.93*st)*.125,dx,dy).rgb;
        float side=1.-smoothstep(.96,1.,depth);
        room*=1.-side*(reach.x<reach.y?.61:.38);
        #ifdef FURNISHED
          // Desks, plants and rails occlude the far layer only when the ray
          // reaches their plane before intersecting a wall or the ceiling.
          vec2 front=entry+delta*.29;
          vec2 layer=tile;
          if(hall) {
            layer.x=mod(floor(cell.x)+floor(front.x),4.)+(gallery?4.:0.);
            front.x=fract(front.x);
          }
          vec4 props=textureGrad(furniture,(layer+clamp(front,.012,.988))*.125,dx,dy);
          float visible=smoothstep(.28,.31,depth)*smoothstep(.0,.045,roomUV.y);
          room=mix(room,room*(1.-props.a)+props.rgb,visible);
        #endif
        vec2 cellWidth=fwidth(cell);
        vec2 seam = 1.-vec2(barCoverage(edge.x,.016,cellWidth.x),
                            barCoverage(edge.y,.011,cellWidth.y));
        float frame = seam.x*seam.y;
        float shade = .62 + .38*smoothstep(0.,.16,min(edge.x,edge.y));
        vec3 interior;
        if (civic) {
          float bay = noise2(vec2(floor(cell.x*.5),floor(cell.y))+finish.xx);
          // Fixtures share a colour temperature across a suite, but desks
          // can remain lit independently of the ceiling lights.
          float activeRoom = smoothstep(.61,.74,bay*.71+r*.29);
          float task = smoothstep(.79,.96,r)*(1.-activeRoom);
          float occupation = .008 + .047*r*r + activeRoom*(.32 + .52*k);
          float inside = 1.-smoothstep(.77,1.045,roomUV.y);
          if (lobby) {
            float mainDoor = 1.-smoothstep(.9,1.8,abs(cell.x-3.));
            occupation = .052 + .098*k + mainDoor*.58;
          }
          if (gallery) occupation = .054+(.52+.18*k)*smoothstep(.05,1.19,min(cell.x,4.-cell.x));
          if (finish.w>3.5) occupation *= .065;
          // Roller blinds are in front of the back plane. A partially drawn
          // blind has its own fixed strand spacing along the facade.
          float blind = smoothstep(.65,.71,k)*smoothstep(.21+.53*r,.25+.53*r,roomUV.y);
          if (lobby || gallery) blind = 0.;
          float slat = cos(roomUV.y*119.)*(1.-smoothstep(.007,.024,cellWidth.y/span));
          vec3 curtain = vec3(.24,.183,.13)*(.94+.22*slat);
          room = mix(room,curtain,blind*.86);
          float coolLight=noise2(floor(vec2(cell.x*.5,cell.y))+finish.xx+87.);
          vec3 lamp=mix(vec3(1.12,.91,.69),vec3(.68,.80,1.26),smoothstep(.53,.91,coolLight));
          interior = room * (hall ? vec3(1.04,.97,.83) : lamp)*occupation*inside;
          reflected = reflected * vec3(.50,.76,1.06) + vec3(.005,.012,.021)*(1.25-.66*r);
          // The upper insulated panel has a cooler coating and a recessed
          // head, while the sill sees more of the lit office opposite.
          float upper=smoothstep(.48,.53,pane.y)*(1.-smoothstep(.86,1.,pane.y));
          reflected *= 1.+upper*vec3(.07,.17,.27);
          reflected += vec3(.006,.011,.018)*upper;
          float wash = smoothstep(.01,.32,pane.y)*(1.-smoothstep(.26,.57,pane.y));
          interior += vec3(.092,.047,.018) * wash * occupation;
          if (gallery || lobby) {
            // Keep the overhead glass cool, with continuous cove lighting
            // falling across the back of the public gallery.
            float cove=1.-smoothstep(.022,.04+min(.10,cellWidth.y),abs(hit.y-.62));
            interior += vec3(.54,.33,.19)*occupation*cove*depth;
            // Pools of downlight across the back wall leave the corners
            // darker, especially below the entrance canopy.
            float cone=abs(fract(hit.x*3.+.35)-.5);
            float pool=1.-smoothstep(.04,.36+.26*(1.-hit.y),cone);
            interior *= .71 + .53*pool;
            reflected *= .86+.30*smoothstep(.41,.84,pane.y);
          } else {
            float strip=barCoverage(st.y-.70,.041,cellWidth.y/span);
            float desk=1.-smoothstep(.02,.31,abs(st.y-.36));
            float fixtures=strip*occupation*.28+desk*task*.078;
            interior+=lamp*vec3(1.,.72,.41)*fixtures*depth*inside*(1.-blind);
            // The recessed glass begins behind the piers and the first floor
            // slab. Extend the contact shadows beyond their physical edges.
            float pier = smoothstep(.131,.228,edge.x);
            float post = 1.-barCoverage(pane.x-.5,.028,cellWidth.x);
            float ledge = smoothstep(.112,.194,pane.y);
            float crossbar = 1.-barCoverage(pane.y-.354,.016,cellWidth.y);
            shade *= (.54+.46*pier)*(.67+.33*post)*(.58+.42*ledge)*(.64+.36*crossbar);
            // The bronze posts and rails on the upper floors can span less
            // than a pixel from the park. Project their box cross sections
            // onto the glass, including the sides exposed at grazing angles.
            if (frameDepth>0.) {
              vec2 pixel = cellWidth*metres;
              vec2 shift = slope*frameDepth;
              vec2 radius = vec2(.045,.065)+abs(shift)*vec2(.09,.17);
              float upright = (pane.x-.5)*metres.x-.14*shift.x;
              float y = pane.y*metres.y;
              float rail = min(abs(y-3.22-.24*shift.y),abs(y-6.8-.20*shift.y));
              frame *= (1.-barCoverage(upright,radius.x,pixel.x))*
                       (1.-barCoverage(rail,radius.y,pixel.y));
            }
          }
          shade *= (.67+.33*smoothstep(.0,.088,edge.x))*(1.-.48*smoothstep(.86,1.,pane.y));
        } else if (district) {
          // Adjacent rooms tend to share office hours, blinds and lighting.
          float suite = noise2(floor(vec2(cell.x*.35,cell.y))+finish.xx);
          float power = smoothstep(.97-finish.y,.995-finish.y,.46*suite+.54*k);
          float blind = smoothstep(.50,.67,r)*smoothstep(.31+.47*k,.35+.47*k,pane.y);
          float pleat = .84+.13*cos(42.*(apartment?pane.x:pane.y))*
                        (1.-smoothstep(.023,.083,apartment?cellWidth.x:cellWidth.y));
          vec3 curtain = vec3(.34,.29,.23)*pleat;
          vec3 office = mix(room,curtain,blind*.84);
          vec3 lamp = mix(vec3(1.04,.72,.46),vec3(.70,.83,1.29),smoothstep(.43,.86,r));
          interior = office*(.011+power*(.38+.33*r))*lamp*(.27+.73*depth);
          // A narrow illuminated ceiling and the darker spandrel below it.
          float ceiling = barCoverage(st.y-.72,.043,cellWidth.y/span);
          interior += lamp*vec3(.78,.58,.35)*ceiling*power*(1.-blind)*depth;
          if (store) {
            interior = room*vec3(.72,.46,.23)*(.11+.47*suite+.23*k);
            interior *= .42+.58*depth;
          }
          // A cool glass base, with the warm band restricted to panes
          // facing the west sky. Stone apartment returns catch a wider glow.
          float peak = apartment ? .385 : retail ? .245 : .259;
          float spread = apartment ? .18 : retail ? .094 : .078;
          float offset = abs(v-peak+(r-.5)*.047+.037*(suite-.5));
          float sunset = 1.-smoothstep(.008,spread,offset);
          float fire = max(-mirror.z,0.)*abs(faceNormal.x)*(store ? .18 : 1.);
          float crest = 1.-smoothstep(.0,.028,offset);
          float shimmer = sunset*(.095+.40*k) + crest*(.07+.41*r);
          if (!apartment) shimmer *= .44+.58*smoothstep(.50,.70,-mirror.z);
          if (retail) shimmer *= 1.-.9*smoothstep(32.,44.,location.y);
          reflected *= apartment ? .40 : .32;
          reflected += vec3(.005,.009,.016)*(.64+r);
          reflected += vec3(1.16,.37,.103)*fire*shimmer*(apartment ? 1.27 : .75);
          float sill = .35+.65*smoothstep(.13,.37,pane.y);
          reflected *= sill;
          reflected += vec3(.025,.018,.016)*fire*sunset*(1.-smoothstep(.018,.052,abs(pane.y-.305)));
          if (store) interior *= .68+.32*r;
          else {
            shade *= 1.-.38*barCoverage(pane.x-.5,.014,cellWidth.x);
          }
          float transom = barCoverage(pane.y-.735,.019,cellWidth.y);
          reflected += vec3(.027,.031,.043)*smoothstep(.8,.98,pane.y);
          shade *= 1.-.43*transom;
        } else {
          // Theatre glazing behind the curved concrete shell.
          float lit = step(r,finish.y);
          interior = mix(room.bgr*.018,room*vec3(.97,.69,.52)*(.19+.83*k*k),lit);
          float catchLight = max(0.,-mirror.z)*abs(faceNormal.x);
          float strip = 1.-smoothstep(.012,.216,abs(v - .329 + (r-.5)*.056));
          float sheen = smoothstep(.08,.3,mirror.y) * catchLight;
          reflected *= .53;
          reflected += vec3(.93,.34,.104)*sheen*(.026+strip*strip)*(.21+.76*k);
          reflected *= .64+.44*smoothstep(.12,.41,pane.y);
        }
        if (lobby || gallery || store) {
          // Brass caps catch a sliver of light above the seals. The door's
          // recessed edges stay darker than the outer glass.
          float unit = fract(cell.x*(gallery?2.5:3.));
          float jamb = min(unit,1.-unit);
          vec2 bars = gallery ? vec2(.25,.59) : store ? vec2(.63) : vec2(.498,.732);
          float sill = min(abs(pane.y-bars.x),abs(pane.y-bars.y));
          float reveal = smoothstep(.021,.117,jamb)*smoothstep(.009,.074,sill);
          shade *= .69+.31*reveal;
          float lip = barCoverage(sill-.016,.005,cellWidth.y);
          reflected += vec3(.063,.045,.023)*lip;
        }
        // Edge-on panes transmit less of the room and show a cooler,
        // stronger reflection, including the dark insulated edge band.
        float seal=barCoverage(edge.x,.021,cellWidth.x);
        ${options.bounceLight ? 'reflected+=facadeBounce(location,faceNormal)*.055;' : ''}
        reflected *= (1.+1.15*grazing-.26*streak)*(1.-.38*seal);
        interior *= 1.-.72*grazing-.18*streak;
        reflected += vec3(.023,.022,.021)*streak;
        vec3 color = mix(vec3(.012,.017,.025),reflected+interior,frame)*shade;
        if(vBlast.w>0.) {
          vec2 harm=blastAt(location,vBlast,.35+.6*noise2(floor(location.xz*1.7+location.yy*1.3)));
          // Whole panes fall out near the hit. Further away they only crack.
          vec2 unit=vec2(2.,finish.w<-3.5 ? 1. : 2.), at=fract(cell*unit), id=floor(cell*unit)+finish.xx;
          float chance=noise2(id+7.);
          float gone=step(chance,harm.x*1.7);
          vec2 q=at-.5, rim=.5-abs(q);
          // Splinters stay in the frame.
          // The outline is a ring of straight breaks between uneven points; some panes are gone to the frame.
          vec2 off=q-.22*(vec2(chance,noise2(id+5.))-.5);
          float turn=(atan(off.y,off.x)/6.28318+.5)*13., k0=floor(turn), k1=mod(k0+1.,13.);
          float reach=mix(noise2(vec2(k0*3.7,chance*91.)),noise2(vec2(k1*3.7,chance*91.)),fract(turn));
          float open_=.16+.62*reach+.4*step(.72,noise2(id+13.)), ring=max(abs(off.x),abs(off.y)), soft=.008+fwidth(at.x)+fwidth(at.y);
          float hole=gone*(1.-smoothstep(open_-soft,open_+soft,ring))*smoothstep(.0,.012+soft,min(rim.x,rim.y)-.012);
          float lip=gone*(1.-hole)*(1.-smoothstep(0.,.02+soft,ring-open_))*step(open_,ring);
          float ember=pow(noise2(id+31.),6.)*harm.x;
          vec3 inside=room*.022*frame+vec3(.95,.24,.035)*ember*.34*pow(1.-fract(cell.y),3.);
          color=mix(color,inside,hole)+vec3(.05,.055,.058)*lip;
          // Cracks run from the point that was hit.
          vec2 r2=at-vec2(.3+.4*chance,.3+.4*noise2(id+3.));
          float ray=abs(fract(atan(r2.y,r2.x)*1.43+chance*4.+.05*sin(length(r2)*19.))-.5);
          float cracked=(1.-gone)*step(chance,harm.x*2.2)*(1.-smoothstep(.0,.035+fwidth(at.x)*.6,ray*length(r2)));
          color+=vec3(.075,.072,.07)*cracked*(1.-smoothstep(12.,48.,length(location-cameraPosition)));
          color*=1.-.8*harm.y*(1.-.5*hole);
        }
        gl_FragColor = vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
    extensions: { derivatives: true, shaderTextureLOD: true },
  });
}

// Linear packed texture. Red stores the stone pigment, green the tracks left
// by water and BA the slope of the relief. Derivatives wrap across the tile.
function facadeTexture(low) {
  const rng = mulberry32(905), n = low ? 256 : 512, mask = n-1;
  const data = new Uint8ClampedArray(n*n*4), relief = new Float32Array(n*n);
  const grain = new Float32Array(n*n), water = new Float32Array(n*n);
  function layer(field,cols,rows,weight) {
    const lattice = Float32Array.from({length:cols*rows},()=>rng()-.5);
    for (let y=0;y<n;y++) {
      const v=y*rows/n, j=Math.floor(v), t=v-j;
      const a=j*cols, b=(j+1)%rows*cols;
      for (let x=0;x<n;x++) {
        const u=x*cols/n, i=Math.floor(u), k=(i+1)%cols, s=u-i;
        const p=lattice[a+i]*(1-s)+lattice[a+k]*s;
        const q=lattice[b+i]*(1-s)+lattice[b+k]*s;
        field[y*n+x]+=weight*(p*(1-t)+q*t);
      }
    }
  }
  layer(grain,16,16,.52);
  layer(grain,64,64,.31);
  layer(grain,128,128,.25);
  layer(water,32,4,.44);
  layer(water,128,8,.59);
  layer(water,256,8,.36);
  const tiles = Float32Array.from({length:64},()=>rng()-.5);
  // Flow starts underneath a horizontal joint and tapers as the stone
  // dries. Several rivulets can merge into one uneven mineral stain.
  for (let row=1;row<=8;row++) for (let j=0;j<32;j++) {
    const centre=n*rng(), drift=(rng()-.5)*.018*n;
    const width=n*(.002+.012*rng()), length=n*(.034+.123*rng());
    const strength=.08+.29*rng();
    for (let y=0;y<length;y++) {
      const t=y/length, a=centre+t*drift, w=(1-.66*t)*width;
      const base=((row*n/8-y-1)&mask)*n;
      for (let x=Math.ceil(a-w);x<=a+w;x++) {
        const f=(x-a)/w;
        water[base+(x&mask)]+=strength*(1-t*t)*(1-f*f);
      }
    }
  }
  for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
    const i=y*n+x, u=(x+.5)*8/n, v=(y+.5)*8/n;
    const dx=u%1, dy=v%1, panel=tiles[Math.floor(v)*8+Math.floor(u)];
    const margin=Math.min(dx,1-dx,dy,1-dy);
    const joint=1-THREE.MathUtils.smoothstep(margin,.007,.029);
    const runoff=THREE.MathUtils.smoothstep(water[i]+.19*grain[i],.021,.355);
    const stain=runoff*(.31+.57*dy+.29*joint);
    const speck=rng()-.5, pore=speck<-.467 ? .23 : 0;
    const pigment=.81+.149*panel+.27*grain[i]+.11*speck-pore-.24*stain;
    const lip=dy<.047||dx>.961 ? .12 : 0;
    data[4*i] = 255*(pigment+lip)*(1-joint*.74);
    data[4*i+1] = 255*runoff;
    relief[i]=grain[i]*.24+.094*speck-.38*joint-.42*pore;
  }
  for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
    const i=y*n+x;
    data[4*i+2]=128+296*(relief[y*n+((x-1)&mask)]-relief[y*n+((x+1)&mask)]);
    data[4*i+3]=128+296*(relief[((y-1)&mask)*n+x]-relief[((y+1)&mask)*n+x]);
  }
  const map=new THREE.DataTexture(new Uint8Array(data.buffer),n,n);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps=true;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.magFilter=THREE.LinearFilter;
  map.anisotropy=low ? 1 : 4;
  map.needsUpdate=true;
  return map;
}

// Project onto the two axes of each face. The stone courses, grain and
// micro-normal basis all stay at the same scale across differently sized fins.
// Where a shell struck: x is how broken the wall is, y how sooty. Smoke climbs, so the stain reaches further up.
const blastGLSL=`
  #ifdef BLASTED
    varying vec4 vBlast; varying vec3 place;
    vec2 blastAt(vec3 p,vec4 b,float grain) {
      vec3 d=(p-b.xyz)/b.w;
      float broken=1.-smoothstep(.3,1.,length(d)+.42*(grain-.5));
      d.y=d.y>0. ? d.y*.40 : d.y*1.25;
      float soot=1.-smoothstep(.12,1.12,length(vec3(d.x*1.15,d.y,d.z*1.15))+.5*(grain-.5));
      return vec2(broken,soot);
    }
  #endif
`;

const speckGLSL=`
  float speckle(vec2 p) { vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
  float speck(vec2 p) { vec2 i=floor(p), f=fract(p); f*=f*(3.-2.*f);
    return mix(mix(speckle(i),speckle(i+vec2(1.,0.)),f.x),mix(speckle(i+vec2(0.,1.)),speckle(i+1.),f.x),f.y); }
`;

export function limestone(map,low,color=0xffffff,roughness=.83,loose=false) {
  const material = new THREE.MeshStandardMaterial({ map, color, roughness });
  material.customProgramCacheKey=()=>(loose?'broken-stone':'cut-stone')+(low?'-low':'');
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying float altitude;\n#ifdef BLASTED\nattribute vec4 blast; varying vec4 vBlast; varying vec3 place;\n#endif\n' + shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      vec3 p = (instanceMatrix * vec4(position,1.)).xyz;
      altitude=p.y;
      #ifdef BLASTED
        vBlast=blast; place=p;
      #endif
      vMapUv = (abs(normal.y) > .5 ? p.xz : abs(normal.x) > .5 ? p.zy : p.xy) * vec2(.081,.09);
    `);
    shader.fragmentShader='varying float altitude;\n'+(loose ? speckGLSL : '')+blastGLSL+shader.fragmentShader
      .replace('#include <map_fragment>', `
        ${loose ? `// Broken concrete: the grain of the stone without the joints of the wall
        vec2 bit=vMapUv*38.; float grit=.5*speck(bit)+.3*speck(bit*3.1)+.2*speck(bit*9.7);\n        vec4 slab=vec4(.40+.62*grit-.22*smoothstep(.60,.72,speck(bit*5.3+9.)),.45,.502,.502);` : 'vec4 slab = texture2D(map,vMapUv);'}
        float runoff = slab.g;
        ${low||loose ? '' : `
          vec4 grain = texture2D(map,vMapUv*vec2(3.67,1.27));
          runoff = .65*runoff+.35*grain.g;
          slab.ba += (grain.ba-.502)*.42;
        `}
        float damp = 1.-smoothstep(.08,.79+runoff*.62,altitude);
        diffuseColor.rgb *= slab.r*(1.-.37*damp);
        diffuseColor.rgb *= 1.-vec3(.095,.125,.158)*runoff;
        #ifdef BLASTED
          if(vBlast.w>0.) {
            vec2 harm=blastAt(place,vBlast,slab.g+.6*slab.r);
            // Chipped edges show pale stone, the smoke above stains it black.
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.47,.44,.40)*slab.r,.7*smoothstep(.46,.78,harm.x*(.5+slab.g)));
            diffuseColor.rgb*=1.-.86*harm.y;
          }
        #endif
      `)
      .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = roughness-.29*runoff-.15*damp;
      `)
      .replace('#include <normal_fragment_maps>', low ? '' : `
        vec3 axis = abs(inverseTransformDirection(normal,viewMatrix));
        vec3 slope = axis.x>.5 ? vec3(0.,slab.a-.502,slab.b-.502)
                     : axis.y>.5 ? vec3(slab.b-.502,0.,slab.a-.502)
                     : vec3(slab.ba-.502,0.);
        normal = normalize(normal + mat3(viewMatrix)*slope*.48);
      `);
  };
  return material;
}

// Raised brass lettering. Outlines are in a 10-unit cap height grid and
// joined in one draw, including the slim contact shadow against the stone.
function civicSign(parent, text, x, y, z) {
  const curve = [8,7.7,7,9.1,5.5,10,3.2,10,1.3,9.1,0,7.1,0,2.9,1.3,.9,3.2,0,5.5,0];
  const glyphs = {
    T:[0,10,8,10,8,8.2,5,8.2,5,0,3,0,3,8.2,0,8.2],
    A:[0,0,3.45,10,5.55,10,9,0,6.9,0,6.18,2.15,2.82,2.15,2.1,0],
    I:[0,0,2,0,2,10,0,10],
    C:[...curve,7,.9,8,2.7,6.3,3.4,5.4,2.1,4,1.8,2.6,2.6,2,4,2,6.3,2.6,7.7,4.1,8.2,5.6,7.9,6.5,6.8],
    H:[0,0,2,0,2,4.2,6,4.2,6,0,8,0,8,10,6,10,6,6,2,6,2,10,0,10],
    U:[0,10,2,10,2,3,2.6,2.1,4,1.8,5.4,2.1,6,3,6,10,8,10,8,2.6,7,1,5.2,0,2.8,0,1,1,0,2.6],
    N:[0,0,2,0,2,6.52,6.2,0,8.2,0,8.2,10,6.2,10,6.2,3.45,2,10,0,10],
    G:[...curve,8.4,1.38,8.4,5.85,4.35,5.85,4.35,4.15,6.5,4.15,6.5,2.5,5.1,1.85,3.9,1.85,2.6,2.6,2,4,2,6.3,2.6,7.7,4.1,8.2,5.6,7.9,6.5,6.8],
    Y:[0,10,2.3,10,4.45,5.96,6.7,10,9,10,5.48,4.1,5.48,0,3.5,0,3.5,4.1],
    L:[0,10,2,10,2,1.8,6.7,1.8,6.7,0,0,0]
  };
  let pen = 0;
  const shapes = [];
  for (const c of text) {
    if (c===' ') { pen+=4.2; continue; }
    const glyph = glyphs[c], shape = new THREE.Shape();
    const draw = (path,coords) => {
      for(let j=0;j<coords.length;j+=2)
        path[j?'lineTo':'moveTo'](pen+coords[j],coords[j+1]-5);
      path.closePath();
    };
    draw(shape,glyph);
    if (c==='A') {
      const hole = new THREE.Path();
      draw(hole,[3.34,3.86,5.66,3.86,4.5,7.55]);
      shape.holes.push(hole);
    }
    shapes.push(shape);
    pen += Math.max(...glyph.filter((_,i)=>!(i%2))) + 1.28;
  }
  const geo = new THREE.ExtrudeGeometry(shapes,{
    depth:.19,bevelSize:.1,bevelThickness:.022,bevelSegments:1
  });
  const pos=[], colors=[], tone=new THREE.Color();
  const {position,normal} = geo.attributes;
  for (let i=0;i<position.count;i++) {
    const front = normal.getZ(i), shadow = front<-.99;
    // Flip the back cap to face the viewer, projecting it onto the panel.
    const j = shadow ? i+2-2*(i%3) : i;
    const px = (position.getX(j)-(pen-1.28)/2)*27/(pen-1.28);
    pos.push(px+(shadow ? .095 : 0),position.getY(j)*.177-(shadow ? .18 : 0), shadow?0:position.getZ(j)+.085);
    tone.setHex(shadow?0x261e1a:front>.96?0xcdbbaa:front>.35?0x998470:0x735842);
    colors.push(tone.r,tone.g,tone.b);
  }
  geo.dispose();
  const letters = new THREE.BufferGeometry();
  letters.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  letters.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  const mesh = new THREE.Mesh(letters,new THREE.MeshBasicMaterial({vertexColors:true}));
  mesh.position.set(x,y,z);
  parent.add(mesh);
}

function sign(parent, text, width, x, y, z, rotation) {
  const map = texture(2048, 176, ctx => {
    ctx.font = '600 124px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.translate(1024, 88);
    ctx.scale(1960 / ctx.measureText(text).width, 1);
    ctx.shadowColor = '#100c0a';
    ctx.shadowOffsetY = 7;
    ctx.shadowOffsetX = 3;
    ctx.shadowBlur = 9;
    ctx.fillStyle = '#87715a';
    ctx.fillText(text, 0, 4);
    ctx.fillStyle = '#f8e6cc';
    ctx.fillText(text, 0, 0);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width, width * 176 / 2048),
    new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
  m.position.set(x, y, z);
  m.rotation.y = rotation;
  parent.add(m);
}

// Double-height bays with a recessed bronze frame, stone returns and a
// lighter face on the projecting fins. Every element shares the city batches.
function civicFacade(width, height, band, windows, lights, low, inward) {
  const columns = Math.round(width/3.8), bay = width/columns;
  const lobby = 7.35, storeys = 6, level = (height-lobby)/storeys;
  const above = (height+lobby)*.5, span = height-lobby;
  const stone = 0xcabfb0, edge = 0x94867e, bronze = 0x353434;
  // The inner elevations are flush curtain walls. Leaving them as deep
  // as the street piers hides every pane at the grazing view from the park.
  const depth = inward ? .215 : 1;
  const trim = (u,y,z,w,h,d,color) => band(u,y,z*depth,w,h,d*depth,color);
  windows(lobby,height,-.92*depth,columns,storeys,.27,1,1,depth);
  for (let i=0;i<=columns;i++) {
    const u = (i-columns*.5)*bay;
    trim(u,above,-.48,1.09,span,1.06,edge);
    trim(u,above,.09,.93,span,.26,stone);
    if (!low) {
      trim(u-.4,above,.22,.052,span,.055,0xe9dbc7);
      trim(u,above,-.75,1.31,span,.36,bronze);
    }
  }
  for (let i=0;i<storeys;i++) {
    const y = lobby+i*level;
    trim(0,y+.53,-.47,width,1.06,1.02,0xb3a79c);
    trim(0,y+1.11,-.32,width,.105,.89,edge);
    trim(0,y-.104,-.62,width,.225,.73,0x3a3436);
  }
  // Lobby. Wide bronze doors, transom lights, stone feet and a layered canopy.
  const groundBays = 6;
  windows(0,lobby,-.87,groundBays,1,.96,1,2);
  for (let i=0;i<=groundBays;i++) {
    const u = width*(i/groundBays-.5);
    if (i!==3) {
      band(u,lobby*.5,-.4,1.24,lobby,1.08,stone);
      band(u,.36,-.38,1.38,.72,1.12,0x837267);
      band(u,lobby-.42,-.38,1.41,.84,1.15,edge);
    }
    if (i<groundBays) for (const f of [.33,.67]) {
      band(u+f*width/groundBays,lobby*.5,-.77,.131,lobby,.33,bronze);
    }
  }
  band(0,.14,-.36,width,.27,1.26,0x625348);
  band(0,3.66,-.67,width,.18,.45,bronze);
  band(0,5.37,-.67,width,.14,.41,bronze);
  const canopy = width*.445;
  band(0,6.04,1.8,canopy,.38,5.1,0x605550);
  band(0,6.29,1.8,canopy+.28,.17,5.35,0xcec0a8);
  band(0,5.79,1.8,canopy-.19,.15,4.93,0x393438);
  for (let j=-3;j<=3;j++) {
    band(j*canopy*.125,5.684,3.48,.38,.078,.37,0xffca82,lights);
  }
  for (const side of [-1,1]) {
    band(side*2.33,1.9,-.54,.149,3.7,.42,bronze);
    band(side*.16,1.62,-.34,.075,1.16,.13,0xd0bd92);
    band(side*width/6,2.54,.195,.136,.98,.123,0xffcd89,lights);
    band(side*width/6,2.54,.13,.27,1.22,.152,bronze);
  }
  band(0,1.88,-.56,.18,3.7,.48,bronze);
  band(0,3.6,-.62,4.4,.092,.14,0xffd095,lights);
}

export function buildCity(scene, MAP, options = {}) {
  const stone=facadeTexture(options.quality==='low');
  const { quality = 'medium' } = options;
  const rng = mulberry32(326);
  const city = new THREE.Group();
  city.name = 'Taichung · civic district';
  scene.add(city);
  const blocks = [], lights = [];
  const positions = [], normals = [], uv = [], spec = [], baySize = [], blast = [], indices = [];
  const struck = blastSites(MAP), panes = [];
  const low = quality === 'low';
  const box = (x, y, z, w, h, d, color, group = blocks) => group.push({ x, y, z, w, h, d, color });

  // Each face has an outward normal and a horizontal local coordinate u.
  function elevation(b, nx, nz) {
    const width = nx ? b.d : b.w;
    const x = b.x + nx * b.w / 2, z = b.z + nz * b.d / 2;
    function band(u, y, offset, w, h, d, color, batch) {
      box(x + u*nz + offset*nx, y, z - u*nx + offset*nz, nx ? d : w, h, nx ? w : d, color, batch);
    }
    function windows(bottom, top, offset, columns, levels, probability, reflectivity, kind = 0, frameDepth = 0) {
      const i = positions.length / 3, seed = rng() * 512;
      panes.push({ nx, nz, face: (nx ? x*nx : z*nz) + offset, at: nx ? z : x, half: width/2, bottom, top });
      for (const [a, c] of [[0,0],[1,0],[1,1],[0,1]]) {
        const u = (a - .5) * width;
        positions.push(x + u*nz + offset*nx, c ? top : bottom, z - u*nx + offset*nz);
        normals.push(nx, 0, nz);
        uv.push(a * columns, c * levels);
        baySize.push(width/columns,(top-bottom)/levels,frameDepth);
        spec.push(seed, probability, reflectivity, kind);
        const hit = struck.find(s => s.building === b && s.nx === nx && s.nz === nz);
        blast.push(...(hit ? [hit.x, hit.y, hit.z, hit.r] : [0,0,0,0]));
      }
      indices.push(i,i+1,i+2,i,i+2,i+3);
    }
    if (b.type === 'beam' || b.style === 'opera') return { band, windows };
    if (b.style === 'gov') return civicFacade(width, b.h, band, windows, lights, low, b.x*nx<0);
    const mall = b.style === 'mall', home = b.style === 'res';
    const lobby = mall ? 7 : 4.5;
    const levels = Math.max(2, Math.round((b.h - lobby) / (home ? 3.3 : 4)));
    const floors = (b.h - lobby) / levels;
    const columns = Math.round(width / (home ? 3 : 2.35));
    const bay = width / columns;
    const stone = home ? 0x9c8e80 : mall ? 0x56545b : 0x3c3e48;
    const trim = home ? 0x554f49 : mall ? 0x3f3e41 : 0x292c36;
    const slab = mall ? .84 : home ? .75 : .57;
    const pier = mall ? .148 : home ? .46 : .144;
    windows(lobby, b.h, home ? -.47 : -.29, columns, levels, home ? .26 : mall ? .208 : .179,
      home ? .73 : 1, home ? -3 : mall ? -2 : -1);
    const piers = Math.round(width/5);
    windows(0, lobby, -.32, piers, 1, .63, .92, -4);
    // Retain the fine projecting fins on the park frontages. On the side
    // streets the curtain-wall shader supplies the smaller glazing divisions.
    const frontage = Math.abs(b.x)<123 && b.z<0 && b.z>-115 && (nx*b.x<0 || nz>0);
    const stride = (low && !mall) || (home && !frontage) ? 2 : 1;
    for (let i = 0; i <= columns; i++) {
      if (i % stride && i < columns) continue;
      const u = (i - columns / 2) * bay;
      const corner = i===0 || i===columns;
      const fin = corner || (mall && i%5===0) || (!home && !mall && i%4===0);
      const thickness = corner ? .53 : fin ? .29 : pier;
      band(u,(lobby+b.h)/2,-.17,thickness,b.h-lobby,home ? .68 : fin ? .57 : .40,fin ? trim : stone);
      if (fin && !low && frontage) band(u,(lobby+b.h)/2,.11,.081,b.h-lobby,.078,0x96918c);
    }
    for (let k = 0; k < levels; k++) {
      const ledge = home && k%3===0;
      const y = lobby+k*floors;
      band(0,y+slab/2,-.155,width,slab,ledge ? .91 : home ? .71 : .42,stone);
      if (ledge && !low) {
        band(0,y-.18,-.25,width,.36,.24,0x353940);
        if (frontage) band(0,y+slab+.55,.18,width,.098,.10,trim);
      } else if ((mall || (frontage && !home && k%5===0)) && !low) {
        band(0,y+slab,-.05,width,.086,.38,0x88817b);
      }
    }
    // Recessed lobby with structural plinth, stone pillars, deep sunshade
    // above the walkway, a warm soffit and raised panes above the doors.
    for (let p = 0; p <= piers; p++) {
      const u = width * (p/piers - .5);
      band(u, lobby/2, -.16, .65, lobby, .62, stone);
      if (p < piers && (mall || !low)) {
        for (const f of [.33,.67]) band(u + f*width/piers, lobby/2, -.29, .088, lobby, .15, 0x3c3535);
      }
    }
    band(0, .18, -.16, width, .36, .53, 0x59504b);
    band(0, lobby*.63, -.29, width, .12, .24, 0x2b2928);
    band(0, lobby-.22, .32, width, .44, 1.63, 0x544c48);
    band(0, lobby-.465, .91, width-.35, .055, .14, 0xffcf8e, lights);
    if (mall) {
      band(0, 4.35, 1.32, width*.45, .24, 3.45, 0x504b47);
      for (let j = -3; j <= 3; j++) band(j * width*.054, 4.21, 2.65, .27, .045, .29, 0xffe3b3, lights);
      for (const side of [-1,1]) {
        band(side * 1.62, 1.68, -.19, .16, 3.36, .29, 0x393331);
        band(side * .11, 1.36, -.14, .063, .96, .12, 0xd0bd92);
      }
    }
  }

  for (const b of MAP.buildings) {
    if (b.style === 'opera') {
      theater(city, b, elevation, box, low, limestone(stone,low,0xa99f92,.9), options.bounceLight);
      continue;
    }
    for (const [nx,nz] of [[0,1],[1,0],[0,-1],[-1,0]]) elevation(b,nx,nz);
    box(b.x, b.h-.3, b.z, b.w+.38, .6, b.d+.38, 0x837b73);
    if (b.style !== 'gov') {
      box(b.x, b.h+1.25, b.z, b.w*.46, 2.5, b.d*.7, 0x79746b);
      box(b.x+2, b.h+2.85, b.z-2, b.w*.27, .7, b.d*.26, 0x53545a);
    }
  }
  // The public gallery is suspended below the office bridge at its south
  // end. Keep the deep, higher rear soffit and the view under the bridge.
  for (const b of MAP.decos) {
    if (b.type !== 'beam') continue;
    const base = b.y-b.h*.5, top = b.y+b.h*.5;
    for (const nz of [-1,1]) {
      const { band, windows } = elevation(b, 0, nz);
      const south = nz > 0, foot = south ? base-5.55 : base;
      const name = b.y - 1.34;
      windows(foot+.6, name-2, -.74, 4, 1, 1, 1, south ? 3 : 1);
      windows(name+2, top-.75, -.74, 4, 1, .22, 1, 4);
      for (let i=-5;i<=5;i++) {
        band(i*b.w/10,(top+foot)/2,-.46,.177,top-foot,.64,0x39393d);
      }
      for (const y of [foot+2.5,foot+5.1,top-3]) {
        if (y<name-2 || y>name+2) band(0,y,-.59,b.w,.139,.22,0x252933);
      }
      band(0,name,-.24,b.w,4.08,1.08,0x978879);
      for (const k of [-1,1]) {
        band(0, name+k*2.08, .02, b.w, .17, .63, 0x473f39);
        band(k*(b.w*.5-.38), (foot+top)/2, .02, .74, top-foot, .45, 0xaa9b8b);
      }
      if (south) {
        // A low balustrade, a continuous lit wall and inlaid spotlights.
        band(0,foot+.65,-.12,b.w,1.3,.88,0x918277);
        band(0,foot+1.38,-.26,b.w,.13,.72,0x3a3431);
        for(let j=0;j<10;j++) {
          const u = (j-4.5)*b.w/10;
          band(u,foot+3.01,-.68,1.09,.11,.09,0xffd08a,lights);
          if (!low) band(u+.42,foot+5.92,-.67,.13,.1,.09,0xffdbae,lights);
        }
        box(b.x,foot+.43,b.z+b.d*.5-3,b.w,.86,6.1,0x685b54);
        box(b.x,(foot+base)*.5,b.z+b.d*.5-6,b.w,base-foot,.32,0x594c45);
      }
    }
    // The lower soffit stops at the back of the suspended gallery. Extending
    // it through the glass would cut a solid stripe across the lit ceiling.
    box(b.x,base+.44,b.z-3,b.w,.88,b.d-6+.42,0x746258);
    box(b.x,top-.44,b.z,b.w,.88,b.d+.42,0x938274);
    if (!low) for (let i=-4;i<=4;i++) {
      box(b.x+i*3.7, base, b.z, .12,.11,b.d-.1,0x574941);
    }
  }

  for (const label of MAP.labels) {
    const { text, x, y, z, ry } = label;
    if (text === 'TAICHUNG CITY HALL') {
      civicSign(city, text, x, y-1.34, z+.118);
    } else if (text === 'MAPLE GARDEN') {
      box(x, .74, z, 10.7, 1.48, .32, 0x554a3b);
      sign(city, text, 8.8, x, .81, z+.17, ry);
    } else if (text === 'DEPARTMENT STORE') {
      box(x, y, z, .68, 3.38, 28, 0x4a3c35);
      sign(city, text, 25, x+.36, y, z, ry);
    } else {
      box(x, y, z, 30, 3.4, .59, 0x534c49);
      sign(city, text, 28, x, y, z-.32, ry);
    }
  }

  const skyline = skylineDistrict(rng,low || options.preset==='mobile');
  const glass = new THREE.BufferGeometry();
  for (const [key, data, size] of [['position',positions,3], ['normal',normals,3], ['uv',uv,2], ['spec',spec,4], ['baySize',baySize,3], ['blast',blast,4]]) {
    glass.setAttribute(key, new THREE.Float32BufferAttribute(data,size));
  }
  glass.setIndex(indices);
  const rooms=interiors(rng, low ? 512 : quality === 'high' ? 1536 : 1024);
  const glazing = new THREE.Mesh(glass, curtainWall(rooms, stone, MAP, options));
  glazing.castShadow = true;
  city.add(glazing);

  const cube = new THREE.BoxGeometry(1, 1, 1);
  const matrix = new THREE.Matrix4(), color = new THREE.Color();
  function batch(list, material) {
    const group = new THREE.InstancedMesh(cube, material, list.length);
    list.forEach((b, i) => {
      matrix.makeScale(b.w, b.h, b.d).setPosition(b.x, b.y, b.z);
      group.setMatrixAt(i, matrix);
      group.setColorAt(i, color.setHex(b.color));
    });
    city.add(group);
    return group;
  }
  const masonry=limestone(stone,low);
  receiveBounce(masonry,options.bounceLight,true);
  masonry.defines={...masonry.defines,BLASTED:1};
  const walls = batch(blocks, masonry), scars = new Float32Array(blocks.length*4);
  blocks.forEach((b,i) => {
    // The nearest hit within reach of this piece
    let best=1;
    for (const s of struck) {
      const gap=(c,size,at)=>Math.max(0,Math.abs(c-at)-size/2);
      const d=Math.hypot(gap(b.x,b.w,s.x),gap(b.y,b.h,s.y)*.4,gap(b.z,b.d,s.z))/(1.4*s.r);
      if (d<best) { best=d; scars.set([s.x,s.y,s.z,s.r],i*4); }
    }
  });
  walls.geometry = cube.clone(); walls.geometry.setAttribute('blast',new THREE.InstancedBufferAttribute(scars,4));
  walls.receiveShadow = true;
  batch(lights, new THREE.MeshBasicMaterial());
  batch(skyline, skylineMaterial());
  const rubble = limestone(stone,low,0xb9afa3,.95,true);
  receiveBounce(rubble,options.bounceLight);
  // What a bullet meets behind a flat collider: the depth of the outermost wall, sill or pane at that place.
  function wallAt(px, py, pz, nx, nz) {
    const plane = nx ? px*nx : pz*nz, along = nx ? pz : px;
    let depth = -Infinity, glass = false;
    for (const p of panes) if (p.nx === nx && p.nz === nz && py >= p.bottom && py <= p.top && Math.abs(along-p.at) <= p.half) {
      const d = p.face-plane; if (d < .3 && d > -1.5 && d > depth) { depth = d; glass = true; }
    }
    for (const b of blocks) {
      if (Math.abs(py-b.y) > b.h/2 || Math.abs(along-(nx ? b.z : b.x)) > (nx ? b.d : b.w)/2) continue;
      const d = (nx ? b.x*nx+b.w/2 : b.z*nz+b.d/2)-plane;
      if (d < .3 && d > -1.5 && d > depth) { depth = d; glass = false; }
    }
    if (depth === -Infinity) return null;
    // Panes that have already fallen out take no new crack.
    const open = glass && struck.some(s => Math.hypot(px-s.x,py-s.y,pz-s.z) < s.r*.75);
    return { depth, glass, open };
  }
  return { rubble, wallAt };
}

// Repeated sculpted bays in front of a continuous recessed glass wall. The
// courtyard-facing arches and inverted slots share a smooth, bevelled reveal.
function theater(city, b, elevation, box, low, facade, bounceLight) {
  receiveBounce(facade, bounceLight, true);
  for (const nx of [0, 1]) {
    const count = nx ? 3 : 5, span = (nx ? b.d : b.w) / count;
    const w = span/2, h = b.h;
    const profile = new THREE.Shape();
    profile.moveTo(-w, 0);
    profile.lineTo(-w*.71, 0);
    profile.bezierCurveTo(-w*.7, h*.12, -w*.33, h*.68, 0, h*.68);
    profile.bezierCurveTo(w*.33, h*.68, w*.7, h*.12, w*.71, 0);
    profile.lineTo(w, 0);
    profile.lineTo(w, h*.21);
    profile.bezierCurveTo(w*.48, h*.21, w*.55, h*.84, w*.18, h);
    profile.lineTo(-w*.18, h);
    profile.bezierCurveTo(-w*.55, h*.84, -w*.48, h*.21, -w, h*.21);
    profile.closePath();
    const geo = new THREE.ExtrudeGeometry(profile, {
      depth: .42, bevelSegments: low ? 1 : 3, bevelSize: .14, bevelThickness: .24, curveSegments: low ? 8 : 16,
    });
    const arches = new THREE.InstancedMesh(geo, facade, count*2);
    for (let side = 0; side < 2; side++) {
      const facing = side ? -1 : 1;
      const { windows, band } = elevation(b, nx*facing, (1-nx)*facing);
      windows(0, h, -.33, count*9, 7, .22, 1.21);
      for (let j = 1; j < 7; j++) band(0, j*h/7, -.24, span*count, .17, .28, 0x514f4f);
      for (let i = 0; i < count; i++) {
        const u = (i + .5 - count*.5) * span;
        const m = new THREE.Matrix4().makeRotationY(nx*Math.PI/2 + Math.PI*side);
        m.setPosition(b.x+facing*(nx ? b.w/2-.22 : u), 0, b.z+facing*(nx ? -u : b.d/2-.22));
        arches.setMatrixAt(side*count + i,m);
      }
    }
    arches.receiveShadow = true;
    city.add(arches);
  }
  box(b.x, b.h-.35, b.z, b.w+.44, .9, b.d+.44, 0xa8a197);
}
