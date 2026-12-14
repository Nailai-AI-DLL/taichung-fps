import * as THREE from '../vendor/three.module.min.js';
import { bounceGLSL } from './bounce.js';
import { mulberry32 } from './core.js';
import { groundGLSL, softenGroundSun } from './irradiance.js';
import { windGLSL } from './breeze.js';
import { canopyGLSL } from './canopy.js';

// Each level adds blades to the previous one. The farthest any one blade can
// reach is also the point where it has entirely sunk below the lawn.
const profiles = {
  lite:   { rows: 12, counts: [3, 8, 20], ends: [10, 6, 4], curveStep: 5 },
  low:    { rows: 14, counts: [4, 10, 28], ends: [12, 7, 4.6], curveStep: 5 },
  medium: { rows: 19, counts: [6, 17, 46], ends: [16, 9.5, 5.6], curveStep: 5, rosette: true },
  high:   { rows: 22, counts: [7, 19, 58], ends: [21, 12, 7], curveStep: 3, rosette: true },
};
const tile = 4.5;

function bladeGeometry({counts, ends, curveStep, rosette}) {
  const rng = mulberry32(74);
  const pos = [], colors = [], normals = [], fades = [], edges = [], indices = [];
  return counts.map((count, layer) => {
    for (let i = counts[layer - 1] || 0; i < count; i++) {
      // Distribute roots over a disc. The longest blades already contribute
      // to the first layer so that the skyline survives the LOD transitions.
      const angle = 2.39996*i + rng()*.47;
      const radius = .182*Math.sqrt(rng());
      const x = Math.sin(angle)*radius, z = Math.cos(angle)*radius;
      const a = rng()*Math.PI*2, dx = Math.cos(a), dz = Math.sin(a);
      const broad = layer===2 && i%(curveStep*3)===0;
      const h = (.041 + rng()*.059 + (layer===0 ? .016 : 0))*(broad ? .71 : 1);
      const w = (.0022 + rng()*.0033 + (layer===0 ? .0013 : 0))*(broad ? 2.2 : 1);
      const lean = (broad ? 1.29+rng()*.71 : .28+rng()*.98)*h;
      const end = ends[layer]*(.87 + rng()*.13);
      const straw = rng() < .09, tint = .68 + rng()*.59;
      const base = pos.length/3;
      // Keep the base in shadow. The sides of a folded blade catch
      // different amounts of skylight, with a slight twist towards the tip.
      const curl = Math.sin(angle*3.71);
      // A pair of fine, nodding stems grows from a single crown. The
      // smaller stem matures later. Both are in the existing near mesh.
      if (rosette && layer===2 && (i===21 || i===22)) {
        const leader = i===21;
        const cutoff = leader ? .91 : 1.09;
        const rise = leader ? .118 : .097;
        const reach = leader ? .048 : .066;
        function stalk(t,bend,side,light) {
          edges.push(dx*side,dz*side);
          pos.push(-.065+dx*side-dz*bend*reach, t*rise, .044+dz*side+dx*bend*reach);
          normals.push(-dz*(.78-.51*bend),.91,dx*(.78-.51*bend));
          colors.push(light*(1.1+.96*t),light*1.32,light*.94);
          fades.push(end,cutoff);
        }
        stalk(0,0,-.0019,.20); stalk(0,0,.0019,.23);
        stalk(.73,.47,-.00155,.65); stalk(.73,.47,.00155,.78);
        stalk(.87,.71,-.0036,1.86); stalk(.87,.71,.0036,1.46);
        stalk(1,1,0,1.12);
        for(let k=0;k<5;k++) indices.push(base+k,base+k+1,base+k+2);
        continue;
      }
      // Folded, broad leaves grow from one crown, sharing the clump's
      // rotation, ground moisture and trampling.
      if (broad && rosette) {
        const turn = 2.39996 * i/(curveStep*3);
        const along = Math.cos(turn), across = Math.sin(turn);
        const reach = .052+.026*curl, rise = .035+.35*h;
        function leaflet(u,side,y,shade) {
          const width = side*(.011+.002*curl);
          pos.push(.056+along*reach*u-across*width, y*rise, -.034+across*reach*u+along*width);
          normals.push(along*(u-.45)+across*side*.56,1,across*(u-.45)-along*side*.56);
          colors.push(shade*.82,shade*1.16,shade*.76);
          fades.push(end,0);
          edges.push(0,0);
        }
        leaflet(0,0,0,.31);
        leaflet(.52,-1,.93,1.11);
        leaflet(.56,0,.84,1.59);
        leaflet(.54,1,1,.87);
        leaflet(1,0,.67+.16*curl,1.25);
        indices.push(base,base+1,base+2, base,base+2,base+3,
          base+1,base+4,base+2, base+2,base+4,base+3);
        continue;
      }
      // Longer bent blades crest before their tip. The roll reverses
      // along the overhang, leaving one pale edge and a shaded underside.
      // Use the same five vertices and cutoff as the straight ribbon.
      const arch = rosette && layer===1 && i===10;
      const curved = arch || (layer===2 && i%curveStep===0);
      const nod = rosette && curved && (arch || curl>-.53);
      function point(side, t, bend, light) {
        const offset = (side + bend*bend*curl*(nod ? 2.65 : 1.23))*w;
        edges.push(dx*side*w,dz*side*w);
        pos.push(x + dx*offset - dz*bend*lean, t*h, z + dz*offset + dx*bend*lean);
        const fold = side*(broad ? .56 : .28) + .32*curl*bend;
        const tilt = .61-(nod ? .96 : .56)*bend;
        normals.push(-dz*tilt+dx*fold,.87,dx*tilt+dz*fold);
        const value = light*tint;
        colors.push(value*(straw ? 1.93 : .92+.12*t),value*(straw ? 1.14 : 1),value*(1.-.12*t));
        fades.push(end,0);
      }
      point(broad ? -.21 : -1,0,0,rosette ? .31 : .16);
      point(broad ? .21 : 1,0,0,rosette ? .44 : .26);
      if (curved) {
        if (nod) {
          point(-.67,.90+.07*curl,.42,.94);
          point(.63,.87+.07*curl,.45,1.86);
        } else {
          point(broad ? -1 : -.58,.64+.1*curl,.39,.75);
          point(broad ? 1 : .58,.62+.1*curl,.39,rosette ? 1.42 : 1.11);
        }
        indices.push(base,base+1,base+2,base+2,base+1,base+3,base+2,base+3,base+4);
      } else indices.push(base,base+1,base+2);
      if (nod) point(0,.53+.16*curl,1,1.42);
      else point(0,broad ? .42+.17*curl : 1,1,broad ? .87 : rosette ? 1.64 : 1.76);
    }
    const geo = new THREE.BufferGeometry();
    for (const [name, values] of [['position',pos],['normal',normals],['color',colors],['bladeEnd',fades]]) {
      geo.setAttribute(name, new THREE.Float32BufferAttribute(values, name==='bladeEnd' ? 2 : 3));
    }
    geo.setAttribute('bladeEdge',new THREE.Float32BufferAttribute(edges,2));
    geo.setIndex(indices.slice());
    return geo;
  });
}

function grassMaterial(time,groundLight,quality,canopy,bounceLight) {
  const mat = new THREE.MeshLambertMaterial({side:THREE.DoubleSide,vertexColors:true});
  const pixelAngle = {value:0};
  mat.onBeforeRender = (renderer,scene,camera) => {
    const height = renderer.getRenderTarget()?.height ?? renderer.domElement.height;
    pixelAngle.value = 2/(height*camera.projectionMatrix.elements[5]);
  };
  mat.onBeforeCompile = s => {
    softenGroundSun(s,quality);
    s.uniforms.grassTime = time;
    s.uniforms.groundLight = groundLight;
    s.uniforms.pixelAngle = pixelAngle;
    if (canopy) Object.assign(s.uniforms,canopy.uniforms);
    if (bounceLight) s.uniforms.bounceLight=bounceLight;
    s.vertexShader = groundGLSL + windGLSL + (bounceLight ? bounceGLSL : '') + (canopy ? canopyGLSL : '') + `
      uniform float grassTime, pixelAngle;
      attribute vec2 bladeEnd;
      attribute vec2 bladeEdge;
    ` + s.vertexShader
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vec3 root = instanceMatrix[3].xyz;
        vec3 eye = cameraPosition-root;
        float dist = length(eye);
        float growth = 1.-smoothstep(.71*bladeEnd.x, bladeEnd.x, dist);
        // The Y scale carries the root's vigour. A wet, trodden or recently
        // cut clump stays short enough to hide its seed heads below the turf.
        if (bladeEnd.y>0.) growth *= smoothstep(bladeEnd.y,bladeEnd.y+.18,instanceMatrix[1].y);
        // One blade shares its cutoff, distance and maturity. Clip the
        // entire triangle before wind, shadow and irradiance texture reads.
        if (growth<=0.) {
          gl_Position=vec4(2.,2.,2.,1.);
          return;
        }
        transformed.y *= growth;
        // Keep narrow stems from blinking on alternate pixels. Widen each
        // side around the centreline and soften tip highlights as the stem
        // approaches one pixel. The footprint tracks zoom and resolution.
        float footprint = dist*pixelAngle;
        float thin = smoothstep(.0028,.012,footprint);
        float spread = clamp(.54*footprint/max(.001,length(bladeEdge))-1.,0.,.78);
        transformed.xz += bladeEdge*spread;
        // Rain-flattened clumps barely move under the same gust that
        // bows the taller seed heads. Sway in world metres, accounting
        // for the Y-only scale applied by the instance matrix below.
        float gust = gustAt(root.xz,grassTime);
        float ripple = sin(dot(root.xz,vec2(3.19,-1.34)) - grassTime*3.1);
        float flex = smoothstep(.016,.095,transformed.y);
        vec2 wind = vec2(.07+.31*gust+.075*ripple,.03+.12*gust+.052*ripple*gust);
        wind *= (.56+.66*flex)*min(1.15,.51+.48*instanceMatrix[1].y);
        vec2 bend = vec2(dot(wind,instanceMatrix[0].xz),dot(wind,instanceMatrix[2].xz));
        transformed.xz += transformed.y*instanceMatrix[1].y*bend;
        transformed.y *= 1.-.41*dot(wind,wind);
        // Warm transmission at the tips, strongest looking towards the sunset.
        float sun = max(0.,dot(eye,vec3(.045,-.25,.966))/max(dist,.001));
        vec2 incident = illumination(root.xz);
        vColor.rgb = litSurface(vColor.rgb,vColor.rgb,incident);
        ${bounceLight ? 'vColor.rgb *= 1.+lateralBounce(root.xz)*(1.-incident.r);' : ''}
        float rim = smoothstep(.027,.086,transformed.y);
        // The side of a turning blade that faces the sunset transmits
        // more light. Keep this local to tips with a resolvable width.
        float turn = dot(bend,normal.xz)*(1.-thin);
        vColor.rgb *= vec3(1.) + vec3(.77,.55,.29)*sun*sun*rim*(1.-.52*thin+.76*turn);
        vColor.rgb *= 1.-.21*thin*rim;
        ${canopy ? `
          vec3 worldBlade = (instanceMatrix*vec4(transformed,1.)).xyz;
          vec2 sideLight=parkSun(worldBlade.xz+(worldBlade.y-.06)*castSlope,dist);
          float transmission=sideLight.y*(1.-incident.r)*(.74+.79*rim);
          vColor.rgb *= 1.-vec3(.15,.105,.075)*sideLight.x+vec3(1.10,.66,.16)*transmission;
          // Keep sunset glints on the creases of wide leaves. A narrow
          // tip has too little screen coverage to carry the same peak.
          vColor.rgb /= 1.+vColor.rgb*rim*(.54+1.46*thin);
        ` : ''}
      `);
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', `
      #include <normal_fragment_begin>
      normal *= faceDirection;`);
  };
  return mat;
}

export function meadow(scene, MAP, field, quality, groundLight, canopy,bounceLight,grass=quality) {
  const clock = {value:0}, mat = grassMaterial(clock,groundLight,quality,canopy,bounceLight);
  const profile = profiles[grass], {rows, ends} = profile;
  const [far, mid, near] = bladeGeometry(profile);
  const patches = [], pool = [];
  const pond = MAP.decos.find(d => d.type === 'pond');
  const temp = new THREE.Object3D(), color = new THREE.Color();
  for (const b of MAP.blocks.filter(b => b.green)) {
    // Leave the concrete kerb free of roots.
    const right = b.x1-.45, back = b.z1-.45;
    for (let x=b.x0+.45; x<right; x+=tile) for (let z=b.z0+.45; z<back; z+=tile) {
      const w = Math.min(right-x,tile), d = Math.min(back-z,tile);
      const center = new THREE.Vector3(x+w/2,.056,z+d/2);
      const radius = Math.hypot(w,d)/2;
      patches.push({x,z,w,d,center,radius,seed:619+patches.length,mesh:null});
    }
  }

  // A jittered grid fills gaps without obvious tufts. Soil and exposure vary
  // coherently across tile boundaries, independently of the per-tile seed.
  function populate({x,z,w,d,seed,center,radius}) {
    const rng = mulberry32(seed);
    const mesh = pool.pop() || new THREE.InstancedMesh(far, mat, rows*rows);
    if (!mesh.parent) {
      mesh.receiveShadow = true;
      mesh.boundingSphere = new THREE.Sphere();
      scene.add(mesh);
    }
    mesh.boundingSphere.center.copy(center);
    mesh.boundingSphere.radius = radius+.4;
    const nx = Math.ceil(w*rows/tile), nz = Math.ceil(d*rows/tile);
    let n = 0;
    for (let i=0; i<nx; i++) for (let j=0; j<nz; j++) {
      const px=x+(i+rng())*w/nx, pz=z+(j+rng())*d/nz;
      if (pond && ((px-pond.x)/(1.5*pond.r))**2 + ((pz-pond.z)/pond.r)**2 < 1.02) continue;
      const {wet,wear,cover,light}=field.turf.at(px,pz);
      // Let isolated tufts survive along the broken edges of the path.
      // Draw the same random values even if a root lies under water.
      const drop=rng(), yaw=rng()*6.28, height=rng(), tint=rng();
      const crush = THREE.MathUtils.smoothstep(wear,.37,.96);
      const saturation = THREE.MathUtils.smoothstep(wet,.528,.65);
      if (drop>=(1-saturation)*(.79+.32*cover)*(1-.83*crush)) continue;
      const dry = THREE.MathUtils.smoothstep(.61-wet+.69*(1-cover),.28,.88);
      temp.position.set(px,.056,pz);
      temp.rotation.y = yaw;
      temp.scale.y = (.34 + .64*cover + height*.26)*(1-.67*crush)*(1-.44*saturation);
      if (profile.rosette) {
        // Contiguous stands follow the turf map. Vary individual clumps
        // within those stands and flatten their margins next to puddles.
        const stand = THREE.MathUtils.smoothstep(cover+.23*light,.31,.87);
        temp.scale.y *= (.78+.42*stand+.31*height)*(1-.26*saturation);
      }
      temp.updateMatrix();
      mesh.setMatrixAt(n,temp.matrix);
      color.setRGB(.105+.074*dry,.143+.011*dry,.057-.005*dry);
      if (profile.rosette) color.multiplyScalar(1.02+.095*light);
      color.multiplyScalar((.54+.45*cover+.45*tint)*(.62+.74*light)*(1-.34*saturation));
      mesh.setColorAt(n++,color);
    }
    mesh.count = n;
    mesh.visible = n>0;
    mesh.instanceMatrix.needsUpdate = true;
    if (n) mesh.instanceColor.needsUpdate = true;
    return mesh;
  }

  return (camera,time=0) => {
    clock.value = time;
    for (const p of patches) {
      // Use the nearest possible root, so a switch only removes hidden blades.
      const dx = Math.max(0, Math.abs(camera.position.x-p.center.x)-p.w/2);
      const dz = Math.max(0, Math.abs(camera.position.z-p.center.z)-p.d/2);
      const dy = camera.position.y-p.center.y;
      p.distance = Math.sqrt(dx*dx + dy*dy + dz*dz);
      if (p.mesh && p.distance>=ends[0]) {
        p.mesh.visible = false;
        pool.push(p.mesh);
        p.mesh = null;
      }
    }
    for (const p of patches) {
      if (p.distance>=ends[0]) continue;
      p.mesh ??= populate(p);
      p.mesh.geometry = p.distance<ends[2] ? near : p.distance<ends[1] ? mid : far;
    }
  };
}
