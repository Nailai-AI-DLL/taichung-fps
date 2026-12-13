import * as THREE from '../vendor/three.module.min.js';
import { mulberry32 } from './core.js';
import { groundGLSL, softenGroundSun } from './irradiance.js';
import { windGLSL } from './breeze.js';

// Each level adds blades to the previous one. The farthest any one blade can
// reach is also the point where it has entirely sunk below the lawn.
const profiles = {
  low:    { rows: 14, counts: [4, 10, 28], ends: [12, 7, 4.6], curveStep: 5 },
  medium: { rows: 19, counts: [6, 17, 46], ends: [16, 9.5, 5.6], curveStep: 5 },
  high:   { rows: 22, counts: [7, 19, 58], ends: [21, 12, 7], curveStep: 3 },
};
const tile = 4.5;

function bladeGeometry({counts, ends, curveStep}) {
  const rng = mulberry32(74);
  const pos = [], colors = [], normals = [], fades = [], indices = [];
  return counts.map((count, layer) => {
    for (let i = counts[layer - 1] || 0; i < count; i++) {
      // Distribute roots over a disc, leaving a few swept, taller leaves in
      // the short undergrowth. Only the near layer needs segmented curves.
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
      function point(side, t, bend, light) {
        const offset = (side + bend*bend*curl*1.23)*w;
        pos.push(x + dx*offset - dz*bend*lean, t*h, z + dz*offset + dx*bend*lean);
        const fold = side*(broad ? .56 : .28) + .32*curl*bend;
        const tilt = .61-.56*bend;
        normals.push(-dz*tilt+dx*fold,.87,dx*tilt+dz*fold);
        const value = light*tint;
        colors.push(value*(straw ? 1.93 : .92+.12*t),value*(straw ? 1.14 : 1),value*(1.-.12*t));
        fades.push(end);
      }
      point(broad ? -.21 : -1,0,0,.16);
      point(broad ? .21 : 1,0,0,.26);
      if (layer===2 && i%curveStep===0) {
        point(broad ? -1 : -.58,.64+.1*curl,.39,.75);
        point(broad ? 1 : .58,.62+.1*curl,.39,1.11);
        indices.push(base,base+1,base+2,base+2,base+1,base+3,base+2,base+3,base+4);
      } else indices.push(base,base+1,base+2);
      point(0,broad ? .42+.17*curl : 1,1,broad ? .87 : 1.76);
    }
    const geo = new THREE.BufferGeometry();
    for (const [name, values] of [['position',pos],['normal',normals],['color',colors],['bladeEnd',fades]]) {
      geo.setAttribute(name, new THREE.Float32BufferAttribute(values, name==='bladeEnd' ? 1 : 3));
    }
    geo.setIndex(indices.slice());
    return geo;
  });
}

function grassMaterial(time,groundLight,quality) {
  const mat = new THREE.MeshLambertMaterial({side:THREE.DoubleSide,vertexColors:true});
  mat.onBeforeCompile = s => {
    softenGroundSun(s,quality);
    s.uniforms.grassTime = time;
    s.uniforms.groundLight = groundLight;
    s.vertexShader = groundGLSL + windGLSL + 'uniform float grassTime; attribute float bladeEnd;\n' + s.vertexShader
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vec3 root = instanceMatrix[3].xyz;
        vec3 eye = cameraPosition-root;
        float dist = length(eye);
        float growth = 1.-smoothstep(.71*bladeEnd, bladeEnd, dist);
        transformed.y *= growth;
        // Project two travelling gusts onto the rotated axes of each clump.
        float gust = gustAt(root.xz,grassTime);
        float ripple = sin(dot(root.xz,vec2(3.19,-1.34)) - grassTime*3.1);
        vec2 wind = vec2(.086 + .38*gust + .067*ripple,.043 + .12*gust);
        transformed.xz += transformed.y * vec2(dot(wind,instanceMatrix[0].xz),dot(wind,instanceMatrix[2].xz));
        transformed.y *= 1.-.41*dot(wind,wind);
        // Warm transmission at the tips, strongest looking towards the sunset.
        float sun = max(0.,dot(eye,vec3(.045,-.25,.966))/max(dist,.001));
        vColor.rgb = litSurface(vColor.rgb,vColor.rgb,illumination(root.xz));
        float rim = smoothstep(.027,.086,transformed.y);
        vColor.rgb *= vec3(1.) + vec3(.77,.55,.29)*sun*sun*rim;
      `);
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', `
      #include <normal_fragment_begin>
      normal *= faceDirection;`);
  };
  return mat;
}

export function meadow(scene, MAP, field, quality, groundLight) {
  const clock = {value:0}, mat = grassMaterial(clock,groundLight,quality);
  const profile = profiles[quality], {rows, ends} = profile;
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
      temp.updateMatrix();
      mesh.setMatrixAt(n,temp.matrix);
      color.setRGB(.105+.074*dry,.143+.011*dry,.057-.005*dry);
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
