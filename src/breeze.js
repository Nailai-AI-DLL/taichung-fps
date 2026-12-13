// DUSK wind uses simulation seconds and world coordinates. A gust passes
// through the crowns, then through the grass in the same direction.
import * as THREE from '../vendor/three.module.min.js';
import { mulberry32 } from './core.js';

export const windGLSL = `
  float gustAt(vec2 xz, float time) {
    float phase = time*1.19-dot(xz,vec2(.46,.17));
    return smoothstep(-.56,1.12,sin(phase)+.37*sin(phase*1.83+time*.17));
  }
`;

// Integrate a strip from the pinned edge. Each segment keeps its length as
// the cloth folds, and the free end hangs lower in the lulls.
export function animateFlag(flag) {
  const geo = flag.geometry;
  const {width,height,widthSegments:n,heightSegments:m}=geo.parameters;
  const p=geo.attributes.position;
  p.setUsage(THREE.DynamicDrawUsage);
  geo.boundingSphere=new THREE.Sphere(new THREE.Vector3(),Math.hypot(width,height));
  const phase=(flag.position.x-width*.5)*.46+flag.position.z*.17;
  let lastTime;
  return t=>{
    if(t===lastTime) return;
    lastTime=t;
    const pulse=.5+.5*Math.sin(t*1.19-phase);
    for (let j=0;j<=m;j++) {
      let x=-width*.5, z=0, y=height*(.5-j/m);
      p.setXYZ(j*(n+1),x,y,z);
      for (let i=1;i<=n;i++) {
        const u=i/n, v=j/m;
        const slope=.34*(1.-pulse)*u+.11*Math.sin(u*9-t*3.1+v*2.9);
        const turn=.07+.50*Math.sin(u*7-t*3.12+v*.84)
          +.25*Math.sin(u*14.35-t*5.6-v*1.7)*u+.09*Math.cos(v*6+u*4-t*1.71);
        const stride=width/n*Math.cos(slope);
        x+=Math.cos(turn)*stride;
        z+=Math.sin(turn)*stride;
        y-=Math.sin(slope)*width/n;
        p.setXYZ(j*(n+1)+i,x,y,z);
      }
    }
    p.needsUpdate=true;
    geo.computeVertexNormals();
  };
}

// One double-sided, folded blade with a raised vein, curved tip and stem.
function leafGeometry() {
  const pos=[], rgb=[], index=[];
  const add=(x,y,z,shade)=>{
    pos.push(x,y,z);
    rgb.push(shade,shade,shade);
  };
  for (let j=0;j<=5;j++) {
    const t=j/5, r=.012+.225*Math.sin(t*Math.PI)**.72;
    const h=.096*(t-.44)**2, s=.66+.39*t;
    add(t-.5,h+r*.26,-r,s);
    add(t-.5,h,0,s*1.55);
    add(t-.5,h+r*.48,r,s*.81);
    if(j) for(let k=0;k<2;k++) {
      const a=(j-1)*3+k;
      index.push(a,a+1,a+3,a+3,a+1,a+4);
    }
  }
  add(-.72,.044,0,.65);
  index.push(0,18,2);
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

// Falling leaves originate at individual trees. A steady sideways drift is
// superimposed on a slower glide, a quick flutter and a brief settling phase.
// Evaluate the trajectory analytically so pauses and large time steps are safe.
function leafFall(scene,map,quality) {
  const random=mulberry32(3229), origins=[];
  const pond=map.decos.find(d=>d.type==='pond');
  // Match the water, raised median, city blocks and road in terrain.js.
  function surface(x,z) {
    if (pond && ((x-pond.x)/1.5)**2+(z-pond.z)**2 < pond.r**2) return .09;
    if (Math.abs(z+125)<1.5 && Math.abs(x)<200) return .12;
    for(const b of map.blocks) {
      if(x>b.x0 && x<b.x1 && z>b.z0 && z<b.z1) return .06;
    }
    return 0;
  }
  const count=quality==='high' ? 5 : quality==='medium' ? 3 : 2;
  const range=quality==='high' ? 39 : quality==='medium' ? 30 : 21;
  const colors=[0xa67027,0xd89734,0x93612d,0xb79444,0x827537,0x9a4b21];
  for(const tree of map.trees) for(let i=0;i<count;i++) {
    const angle=random()*Math.PI*2, r=(.88+1.45*random())*tree.s;
    const h=tree.s*(3.32+random()*1.73);
    origins.push({
      x:tree.x+Math.cos(angle)*r,z:tree.z+Math.sin(angle)*r,h,
      phase:random()*6.28, shift:random(), period:h*(1.68+random()*.91)+4,
      speed:.34+random()*.56, length:.098+random()*.062,
      tint:tree.red ? 0xba5125 : colors[Math.floor(random()*colors.length)]
    });
  }
  const material=new THREE.MeshLambertMaterial({side:THREE.DoubleSide,vertexColors:true});
  const mesh=new THREE.InstancedMesh(leafGeometry(),material,origins.length);
  mesh.name='park/falling-leaves';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled=false;
  mesh.receiveShadow=true;
  mesh.visible=false;
  scene.add(mesh);
  const item=new THREE.Object3D(), tint=new THREE.Color();
  const smooth=THREE.MathUtils.smoothstep;
  return (camera,t)=>{
    let n=0;
    for(const o of origins) {
      const dx=o.x-camera.position.x, dz=o.z-camera.position.z;
      if(dx*dx+dz*dz>(range+12)**2) continue;
      const cycle=t/o.period+o.shift;
      const f=cycle-Math.floor(cycle);
      if(f>=.84) continue;
      // Integrate a linear slowdown between .67 and .73, then stay put.
      const brake=Math.max(0,Math.min(f,.73)-.67);
      const age=(Math.min(f,.73)-brake*brake/.12)*o.period;
      const seed=o.phase+Math.floor(cycle)*2.4;
      const flutter=age*4.71+seed;
      const glide=age*1.77+seed*.65;
      const airborne=1-smooth(f,.58,.69);
      const x=o.x+age*o.speed+.45*Math.sin(glide)+.085*Math.sin(flutter)*airborne;
      const z=o.z+age*.29+.46*Math.cos(glide*1.13)+.33*Math.sin(seed);
      // Accelerate into terminal speed. Flatten the roll just before landing.
      const progress=Math.min(1,f/.7);
      const descent=(progress-.047*(1-Math.exp(-progress/.047)))/.953;
      const y=surface(x,z)+.014+o.h*(1-descent)+.072*Math.sin(flutter*.74)*airborne;
      const dist2=(x-camera.position.x)**2+(z-camera.position.z)**2+(y-camera.position.y)**2;
      const fade=smooth(f,0,.044)*(1-smooth(f,.72,.84))*
        smooth(dist2,1.2,4.4)*(1-smooth(dist2,.61*range*range,range*range));
      if(fade<.01) continue;
      item.position.set(x,y,z);
      item.rotation.set(airborne*(.35+Math.sin(flutter)*.98),seed+age*1.06,
        airborne*(.64*Math.sin(glide)+.33*Math.cos(flutter)),'YXZ');
      item.scale.setScalar(o.length*fade);
      item.updateMatrix();
      mesh.setMatrixAt(n,item.matrix);
      mesh.setColorAt(n++,tint.setHex(o.tint).multiplyScalar(.64+.43*airborne));
    }
    mesh.visible=n>0;
    mesh.count=n;
    if(n) mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true;
  };
}

// Tiny backlit particles are anchored in a wrapping volume, fading before
// the boundary. The depth test hides them behind scene objects and sleeves.
function motes(scene,quality) {
  const random=mulberry32(6813);
  const points=quality==='high' ? 490 : 260;
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(
    Float32Array.from({length:3*points},random),3));
  const time={value:0};
  const mat=new THREE.ShaderMaterial({
    uniforms:{seconds:time},
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,
    vertexShader:windGLSL+`
      uniform float seconds;
      varying float alpha;
      void main() {
        float seed=position.z*62.3+position.x*17.;
        vec2 xz=position.xz*34.+vec2(.49,.17)*seconds*(.56+position.y);
        xz+=.42*vec2(sin(seed+seconds),cos(seed-seconds*.74));
        xz=cameraPosition.xz+mod(xz-cameraPosition.xz+17.,34.)-17.;
        float y=.34+position.y*5.2+.22*sin(seed+seconds*.93)+.17*gustAt(xz,seconds);
        vec3 p=vec3(xz.x,y,xz.y);
        vec3 toPoint=p-cameraPosition;
        float dist=max(length(toPoint),.01);
        float glint=pow(max(0.,dot(toPoint/dist,normalize(vec3(-.1,.18,-1.)))),3.);
        alpha=(1.-smoothstep(9.,16.5,dist))*smoothstep(1.3,3.6,dist)
          *(.08+.56*glint)*(.36+.64*smoothstep(-.21,1.,sin(seed*1.21+seconds*1.55)));
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        gl_PointSize=clamp((7.8+position.x*9.)*projectionMatrix[1][1]/dist,1.3,4.8);
      }`,
    fragmentShader:`
      varying float alpha;
      void main(){
        vec2 q=gl_PointCoord*2.-1.;
        float soft=max(0.,1.-dot(q,q));
        gl_FragColor=vec4(vec3(1.,.69,.33),alpha*soft*soft);
        #include <colorspace_fragment>
      }`
  });
  const dust=new THREE.Points(geo,mat);
  dust.frustumCulled=false;
  dust.name='park/backlit-dust';
  scene.add(dust);
  return t=>{time.value=t;};
}

export function buildBreeze(scene,map,quality) {
  const leaves=leafFall(scene,map,quality);
  const particles=quality==='low' ? null : motes(scene,quality);
  const previous=new THREE.Vector3();
  let lastTime;
  return (camera,t)=>{
    if(t===lastTime && previous.equals(camera.position)) return;
    previous.copy(camera.position);
    lastTime=t;
    leaves(camera,t);
    particles?.(t);
  };
}
