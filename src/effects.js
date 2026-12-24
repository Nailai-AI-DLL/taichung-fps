// Combat effects for DUSK: smoke, fire, dust, sparks, tracers, bullet marks, chips and spent casings.
// Every particle shares one instanced draw, every mark another, and chips and casings one each.
// All pools have a fixed size and reuse their oldest entry, so a long fight costs no more than a short one.
import * as THREE from '../vendor/three.module.min.js';
import { mulberry32 } from './core.js';

const rand = Math.random, spread = n => (rand()-.5)*2*n;
const SMOKE = 0, FLASH = 4, DOT = 7;        // tiles in the particle atlas
const HOLE = 0, DENT = 2, SCORCH = 3, CRACK = 4, MARKS = 5; // tiles in the mark atlas

export const budgets = {
  high:   { particles: 560, marks: 110, chips: 90, casings: 28, density: 1 },
  medium: { particles: 400, marks: 80,  chips: 64, casings: 20, density: .8 },
  low:    { particles: 220, marks: 40,  chips: 28, casings: 10, density: .5 },
};
export const budgetFor = profile => budgets[profile.preset ? 'low' : profile.quality] ?? budgets.medium;

// What a bullet does to each kind of collider. Marks only go on faces that match their box; sandbags,
// barriers and cars are rounder than their colliders, so a mark there would float in the air.
const MASONRY = {dust:[.72,.67,.60], chips:0x8d8880, mark:HOLE};
const METAL = {dust:[.22,.22,.23], metal:true, mark:DENT};
const SAND = {dust:[.62,.49,.31], grains:[.42,.31,.18]};
export const surfaces = {
  bldg: MASONRY, block: MASONRY, barrier: {...MASONRY, mark:undefined},
  car: {...METAL, mark:undefined}, bus: {...METAL, mark:undefined}, container: METAL, crate: {...METAL, mark:undefined},
  sandbag: SAND, hesco: SAND, pallet: SAND,
  twall: {...MASONRY, mark:undefined}, truck: {...METAL, mark:undefined}, kiosk: {...METAL, mark:undefined}, shelter: {...METAL, mark:undefined},
  tree: {dust:[.30,.22,.14], chips:0x6b5136}, planter: {dust:[.16,.20,.09], grains:[.07,.10,.03]},
  glass: {dust:[.62,.66,.68], chips:0xaebcc0, mark:CRACK}, open: {dust:[.10,.09,.085]},
  road: MASONRY, grass: {dust:[.24,.185,.125], grains:[.10,.07,.045]},
};

function noiseField(seed, size) {
  const rng = mulberry32(seed), grids = [4,8,16,32].map(n => ({n, v:Float32Array.from({length:n*n}, rng)}));
  const ease = t => t*t*(3-2*t);
  return (x,y) => {
    let sum=0, total=0, weight=1;
    for (const {n,v} of grids) {
      const fx=x*n/size, fy=y*n/size, ix=Math.floor(fx), iy=Math.floor(fy), u=ease(fx-ix), w=ease(fy-iy);
      const at=(i,j)=>v[((i%n)+n)%n+(((j%n)+n)%n)*n];
      const a=at(ix,iy)+(at(ix+1,iy)-at(ix,iy))*u, b=at(ix,iy+1)+(at(ix+1,iy+1)-at(ix,iy+1))*u;
      sum+=weight*(a+(b-a)*w); total+=weight; weight*=.55;
    }
    return sum/total;
  };
}

// Four puffs (slope in RG, inner detail in B, density in A), three muzzle flames and one soft dot.
export function particleAtlas() {
  const S=128, W=S*4, H=S*2, data=new Uint8Array(W*H*4), clamp=v=>Math.max(0,Math.min(255,Math.round(v)));
  for (let tile=0; tile<8; tile++) {
    const noise=noiseField(41+tile*7,S), rng=mulberry32(90+tile), ox=(tile%4)*S, oy=(tile>>2)*S;
    const petals=Array.from({length:3+tile%3},(_,i,)=>[i/(3+tile%3)*6.283+rng()*1.1,.42+rng()*.55,.1+rng()*.13]);
    const density=(x,y)=>{
      const u=(x+.5)/S*2-1, v=(y+.5)/S*2-1, r=Math.hypot(u,v);
      if (tile===DOT) return Math.max(0,1-r)**1.6;
      if (tile>=FLASH) {
        const a=Math.atan2(v,u); let f=.95*Math.max(0,1-r/.34)**1.5;
        for (const [angle,reach,width] of petals) {
          const d=Math.abs(Math.atan2(Math.sin(a-angle),Math.cos(a-angle)));
          f=Math.max(f,Math.max(0,1-r/reach)**.8*Math.max(0,1-d/(width*(1.9-1.2*r)))**1.4*(.1+1.35*noise(x*2,y*2)));
        }
        return Math.min(1,f)*(r<.97?1:0);
      }
      const edge=1-Math.min(1,r/(.52+.62*noise(x*.7+31,y*.7)));
      const rim=Math.max(0,Math.min(1,(.97-r)/.22)); // reach zero inside the tile, or its square shows
      return rim*rim*(3-2*rim)*Math.min(1,Math.max(0,edge)*1.75)**1.25*(.3+1.25*(noise(x+9,y+55)-.16));
    };
    for (let y=0;y<S;y++) for (let x=0;x<S;x++) {
      const i=4*((oy+y)*W+ox+x), d=density(x,y);
      data[i]=clamp(128+(density(x-2,y)-density(x+2,y))*360);
      data[i+1]=clamp(128+(density(x,y-2)-density(x,y+2))*360);
      data[i+2]=clamp(255*noise(x*1.7,y*1.7));
      data[i+3]=clamp(255*d);
    }
  }
  const t=new THREE.DataTexture(data,W,H,THREE.RGBAFormat);
  t.magFilter=t.minFilter=THREE.LinearFilter; t.needsUpdate=true;
  return t;
}

// Marks double-multiply the surface: .5 leaves it alone, less darkens, more exposes pale material.
function markAtlas() {
  const S=128, W=S*MARKS, data=new Uint8Array(W*S*4);
  for (let tile=0; tile<MARKS; tile++) {
    const noise=noiseField(200+tile,S), rng=mulberry32(300+tile), cracks=Array.from({length:5},()=>rng()*6.283);
    for (let y=0;y<S;y++) for (let x=0;x<S;x++) {
      const u=(x+.5)/S*2-1, v=(y+.5)/S*2-1, r=Math.hypot(u,v), n=noise(x,y), a=Math.atan2(v,u);
      const step=(lo,hi,t)=>{ t=Math.max(0,Math.min(1,(t-lo)/(hi-lo))); return t*t*(3-2*t); };
      let m=.5;
      if (tile===SCORCH) {
        const ray=.72+.55*noise(64+a*14,20)+.25*(n-.5);
        m=.5-.43*(1-step(.12,.95*ray,r))*(.72+.5*n);
      } else if (tile===CRACK) {
        // A hole, frosted glass around it, rays and two broken rings
        m+=.5*(1-step(.10,.22,r))*(.6+.6*n);
        for (let k=0;k<11;k++) { const c=k*.571+.35*Math.sin(k*5.1), d=Math.abs(Math.atan2(Math.sin(a-c-.12*n),Math.cos(a-c-.12*n)))*r; m+=.5*(1-step(.002,.022,d))*(1-step(.35+.55*((k*.618)%1),.97,r)); }
        for (const q of [.34,.6]) m+=.32*(1-step(.0,.018,Math.abs(r-q*(.9+.25*n))))*step(.48,.56,noise(40+a*9,60*q));
        m=Math.min(1,m)*step(.03,.07,r);
      } else {
        const metal=tile===DENT, core=metal?.17:.2+.1*n, rim=metal?.3:.5+.3*n;
        m+=(metal?.34:.2)*(1-step(core,rim,r))*(.5+n);
        m=m*step(core*.55,core,r)+.02*(1-step(core*.55,core,r));
        if (!metal) for (const c of cracks) {
          const d=Math.abs(Math.atan2(Math.sin(a-c),Math.cos(a-c)))*r;
          m-=.22*(1-step(.0,.03,d))*(1-step(.3,.86,r))*step(.12,.25,r);
        }
      }
      if (r>.98) m=.5;
      const i=4*(y*W+tile*S+x), c=Math.max(0,Math.min(255,Math.round(255*m)));
      data[i]=data[i+1]=data[i+2]=c; data[i+3]=255;
    }
  }
  const t=new THREE.DataTexture(data,W,S,THREE.RGBAFormat);
  t.magFilter=t.minFilter=THREE.LinearFilter; t.needsUpdate=true;
  return t;
}

// Shared with the standing fires in wreckage.js.
export const particleFragment=`
      uniform sampler2D atlas; uniform vec3 sun;
      varying vec4 vTint; varying vec3 vLook; varying vec2 vUV, vTurn; varying float vFade, vHeat;
      void main() {
        vec4 t=texture2D(atlas,vUV);
        float body=smoothstep(vLook.y,vLook.y+(vLook.z>.5?.42:.62),t.a)*vTint.a*vFade;
        if(body<.004) discard;
        vec3 colour=vTint.rgb;
        if(vLook.z<.5) {
          vec2 slope=t.rg*2.-1.;
          slope=vec2(slope.x*vTurn.x-slope.y*vTurn.y,slope.x*vTurn.y+slope.y*vTurn.x);
          vec3 n=normalize(vec3(slope,.55)), l=normalize((viewMatrix*vec4(sun,0.)).xyz);
          float lit=clamp(dot(n,l)*.62+.38,0.,1.);
          // Low sun behind thin smoke shines through its edge.
          float through=pow(clamp(-l.z,0.,1.),2.)*(1.-t.a)*.22;
          colour*=vec3(.27,.31,.40)*(.65+.35*n.y)+vec3(1.25,.74,.42)*(lit*lit+through);
          // Hot gas shows through the thin parts of the soot and cools from yellow to dark red.
          float core=clamp((t.b*1.5-.42+.35*t.a)*vHeat,0.,1.6);
          colour+=vec3(2.6,.62,.085)*core*core+vec3(1.6,1.15,.42)*pow(core,5.);
        }
        gl_FragColor=vec4(colour*body,body*(1.-vLook.z));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`;

// `groundAt(x,z)` returns {grass, height} of the visible ground, which lies slightly above the collision plane.
export function createEffects(scene, camera, profile, sunOffset, groundAt, wallAt) {
  const budget=budgetFor(profile), N=budget.particles;
  const amount=n=>Math.max(1,Math.round(n*budget.density));

  // ---- particles
  const quad=new THREE.InstancedBufferGeometry();
  quad.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0],3));
  quad.setIndex([0,1,2,0,2,3]);
  const attribute=name=>{ const a=new THREE.InstancedBufferAttribute(new Float32Array(N*4),4); a.setUsage(THREE.DynamicDrawUsage); quad.setAttribute(name,a); return a; };
  const place=attribute('place'), tint=attribute('tint'), look=attribute('look'), trail=attribute('trail');
  const material=new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, side:THREE.DoubleSide, blending:THREE.CustomBlending, // streaks face either way
    // Premultiplied colour lets smoke and light share the draw. Alpha in the target marks wet ground and stays untouched.
    blendSrc:THREE.OneFactor, blendDst:THREE.OneMinusSrcAlphaFactor, blendSrcAlpha:THREE.ZeroFactor, blendDstAlpha:THREE.OneFactor,
    uniforms:{atlas:{value:particleAtlas()}, sun:{value:sunOffset.clone().normalize()}},
    vertexShader:`
      attribute vec4 place, tint, look, trail; // position+size, colour+opacity, angle+tile+dissolve+light, tail+heat
      varying vec4 vTint; varying vec3 vLook; varying vec2 vUV, vTurn; varying float vFade, vHeat;
      void main() {
        vec3 c=(viewMatrix*vec4(place.xyz,1.)).xyz, p;
        vec3 tail=mat3(viewMatrix)*trail.xyz;
        vec2 corner=position.xy;
        vTurn=vec2(cos(look.x),sin(look.x));
        float glow=look.w;
        if(dot(trail.xyz,trail.xyz)>0.) {
          vec3 side=cross(tail,c);
          p=c-tail*(.5-.5*corner.y);
          // Never thinner than about a pixel and a half, and never a thick bar when it passes the camera.
          float away=max(.02,-p.z), width=clamp(place.w,away*.0011,away*.0032);
          p+=normalize(side+vec3(1.e-6))*corner.x*width;
        } else p=c+place.w*vec3(corner.x*vTurn.x-corner.y*vTurn.y,corner.x*vTurn.y+corner.y*vTurn.x,0.);
        float height=place.y+dot(vec3(viewMatrix[1].xyz),p-c);
        // Dissolve where a puff meets the ground or the camera instead of showing a straight cut.
        vFade=glow>.5?1.:smoothstep(.0,.45*place.w+.02,height)*smoothstep(.15,1.1,-c.z);
        vTint=tint; vLook=look.yzw; vHeat=trail.w;
        vUV=(vec2(mod(look.y,4.),floor(look.y/4.))+.5+corner*.492)/vec2(4.,2.);
        gl_Position=projectionMatrix*vec4(p,1.);
      }`,
    fragmentShader:particleFragment,
  });
  const cloud=new THREE.Mesh(quad,material);
  cloud.name='effects/particles'; cloud.frustumCulled=false; cloud.renderOrder=20; quad.instanceCount=0; scene.add(cloud);
  const parts=Array.from({length:N},()=>({life:0}));
  let cursor=0;
  const defaults={x:0,y:0,z:0,vx:0,vy:0,vz:0,s0:.1,s1:.1,r:1,g:1,b:1,a:1,life:1,delay:0,drag:0,pull:0,tile:SMOKE,turn:0,spin:0,light:0,heat:0,tail:0,lead:0,grow:.5,bounce:false};
  function emit(options) {
    const p=parts[cursor]; cursor=(cursor+1)%N;
    Object.assign(p,defaults,options); p.max=p.life; p.age=0;
    return p;
  }
  const puff=(at,colour,options)=>emit({x:at.x,y:at.y,z:at.z,r:colour[0],g:colour[1],b:colour[2],tile:SMOKE+Math.floor(rand()*4),turn:rand()*6.3,spin:spread(.7),drag:2.4,...options});

  function updateParticles(frame) {
    let n=0;
    for (const p of parts) {
      if (p.life<=0) continue;
      if (p.delay>0) { p.delay-=frame; continue; }
      // Tracers and flashes can be shorter than a slow frame. Everything is drawn at least once.
      const dt=p.age ? frame : Math.min(frame,p.max*.5);
      p.life-=dt; p.age+=dt;
      if (p.life<=0) continue;
      const slow=Math.exp(-p.drag*dt);
      p.vx*=slow; p.vz*=slow; p.vy=p.vy*slow-p.pull*dt;
      p.x+=p.vx*dt; p.y+=p.vy*dt; p.z+=p.vz*dt;
      if (p.bounce && p.y<.07) { p.y=.07; p.vy*=-.35; p.vx*=.6; p.vz*=.6; }
      p.turn+=p.spin*dt;
      const k=p.age/p.max, i=n*4;
      place.array[i]=p.x; place.array[i+1]=p.y; place.array[i+2]=p.z; place.array[i+3]=p.s0+(p.s1-p.s0)*k**p.grow;
      const fade=p.light ? 1-k*k : Math.min(1,p.age*24)*Math.min(1,(1-k)*1.9);
      tint.array[i]=p.r; tint.array[i+1]=p.g; tint.array[i+2]=p.b; tint.array[i+3]=p.a*fade;
      look.array[i]=p.turn; look.array[i+1]=p.tile; look.array[i+2]=p.light?0:.02+.42*k*k; look.array[i+3]=p.light;
      const back=Math.min(p.tail,p.age+p.lead); // a streak never reaches back past its origin
      trail.array[i]=p.vx*back; trail.array[i+1]=p.vy*back; trail.array[i+2]=p.vz*back; trail.array[i+3]=p.heat*Math.max(0,1-k*2.1);
      n++;
    }
    quad.instanceCount=n; cloud.visible=n>0;
    for (const a of [place,tint,look,trail]) { a.clearUpdateRanges?.(); a.needsUpdate=true; }
  }

  // ---- marks on walls and ground
  const markGeo=new THREE.PlaneGeometry(2,2), markInfo=new THREE.InstancedBufferAttribute(new Float32Array(budget.marks*2),2);
  markGeo.setAttribute('info',markInfo);
  const marks=new THREE.InstancedMesh(markGeo,new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-3, polygonOffsetUnits:-3,
    blending:THREE.CustomBlending, blendSrc:THREE.DstColorFactor, blendDst:THREE.SrcColorFactor, blendSrcAlpha:THREE.ZeroFactor, blendDstAlpha:THREE.OneFactor,
    uniforms:{atlas:{value:markAtlas()}},
    vertexShader:`attribute vec2 info; varying vec2 vUV; varying float vShow;
      void main() {
        vec4 p=viewMatrix*instanceMatrix*vec4(position,1.);
        vUV=vec2((info.x+.5+position.x*.49)/5.,.5+position.y*.49);
        vShow=info.y*(1.-smoothstep(55.,90.,-p.z));
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`uniform sampler2D atlas; varying vec2 vUV; varying float vShow;
      void main() { gl_FragColor=vec4(mix(vec3(.5),texture2D(atlas,vUV).rgb,vShow),1.); }`,
  }),budget.marks);
  marks.name='effects/marks'; marks.frustumCulled=false; marks.renderOrder=6; marks.count=0; scene.add(marks);
  let markAt=0;
  const _m=new THREE.Matrix4(), _q=new THREE.Quaternion(), _s=new THREE.Vector3(), _p=new THREE.Vector3(), _n=new THREE.Vector3(), _z=new THREE.Vector3(0,0,1), _t=new THREE.Quaternion();
  function mark(point,normal,tile,size) {
    const i=markAt; markAt=(markAt+1)%budget.marks;
    _q.setFromUnitVectors(_z,normal).multiply(_t.setFromAxisAngle(_z,rand()*6.3));
    marks.setMatrixAt(i,_m.compose(_p.copy(point).addScaledVector(normal,.006),_q,_s.setScalar(size)));
    markInfo.setXY(i,tile,1);
    marks.count=Math.max(marks.count,i+1); marks.instanceMatrix.needsUpdate=markInfo.needsUpdate=true;
  }

  // ---- chips and casings
  function solids(name,count,geometry,surface) {
    const mesh=new THREE.InstancedMesh(geometry,surface,count), list=Array.from({length:count},()=>({life:0,p:new THREE.Vector3(),v:new THREE.Vector3(),q:new THREE.Quaternion(),w:new THREE.Vector3(),s:1}));
    mesh.name=name; mesh.frustumCulled=false; mesh.count=0; scene.add(mesh);
    let at=0; const colour=new THREE.Color();
    return {
      add(point,velocity,size,life,hex) {
        const i=at, o=list[i]; at=(at+1)%count;
        o.p.copy(point); o.v.copy(velocity); o.s=size; o.life=life; o.rest=false;
        o.w.set(spread(22),spread(22),spread(22)); o.q.setFromEuler(_e.set(rand()*6,rand()*6,rand()*6));
        mesh.setColorAt(i,colour.setHex(hex)); mesh.instanceColor.needsUpdate=true;
      },
      update(dt) {
        let top=0;
        for (const [i,o] of list.entries()) {
          if (o.life<=0) continue;
          o.life-=dt;
          if (!o.rest) {
            o.v.y-=9.8*dt; o.p.addScaledVector(o.v,dt);
            const speed=o.w.length(); if (speed>.01) o.q.premultiply(_t.setFromAxisAngle(_n.copy(o.w).divideScalar(speed),speed*dt));
            const floor=.065+o.s*.4;
            if (o.p.y<floor) {
              o.p.y=floor; o.v.y*=-.34; o.v.x*=.55; o.v.z*=.55; o.w.multiplyScalar(.45);
              if (Math.abs(o.v.y)<.35) o.rest=true;
            }
          }
          mesh.setMatrixAt(i,_m.compose(o.p,o.q,_s.setScalar(o.life<=0?0:o.s*Math.min(1,o.life*2.5))));
          top=i+1;
        }
        mesh.count=top; mesh.visible=top>0; if (top) mesh.instanceMatrix.needsUpdate=true;
      },
      clear() { for (const o of list) o.life=0; mesh.count=0; }
    };
  }
  const _g=new THREE.Vector3(), _up=new THREE.Vector3(0,1,0), _e=new THREE.Euler(), _v=new THREE.Vector3(), _w=new THREE.Vector3();
  const chips=solids('effects/chips',budget.chips,new THREE.TetrahedronGeometry(.6),new THREE.MeshStandardMaterial({roughness:.92}));
  const brass=solids('effects/casings',budget.casings,new THREE.CylinderGeometry(.105,.115,1,7),new THREE.MeshStandardMaterial({roughness:.34,metalness:.8}));

  // ---- one shared light, because every light in the scene adds cost to every material
  const light=new THREE.PointLight(0xffb060,0,22); scene.add(light);
  let glow=0, glowMax=1, glowPeak=0;
  function shine(point,peak,life,range=22) {
    if (glow>0 && glowPeak*glow/glowMax>peak) return; // a muzzle flash must not cut an explosion short
    light.position.copy(point); light.distance=range; glow=glowMax=life; glowPeak=peak;
  }

  // ---- camera shake
  const calm=typeof matchMedia==='function' && matchMedia('(prefers-reduced-motion:reduce)').matches;
  let trauma=0, clock=0;
  const sway={pitch:0,yaw:0,roll:0};

  const api={
    shot(muzzle,dir,right,{size=1,port,drift}={}) {
      for (let i=0;i<2;i++) emit({x:muzzle.x+dir.x*.03,y:muzzle.y+dir.y*.03,z:muzzle.z+dir.z*.03,s0:.1*size,s1:(.19+rand()*.1)*size,r:4.6,g:1.75,b:.42,a:.85,life:.042,tile:FLASH+Math.floor(rand()*3),turn:rand()*6.3,light:1});
      const reach=(5+rand()*3)*size;
      emit({x:muzzle.x+dir.x*.26*size,y:muzzle.y+dir.y*.26*size,z:muzzle.z+dir.z*.26*size,vx:dir.x*reach,vy:dir.y*reach,vz:dir.z*reach,s0:.05*size,s1:.03*size,r:6,g:2.5,b:.65,life:.045,tail:.08,lead:.05,tile:DOT,light:1});
      for (let i=0;i<2;i++) puff(muzzle,[.5,.49,.48],{vx:dir.x*(1.4+i)+spread(.25),vy:dir.y*1.4+.35+rand()*.2,vz:dir.z*(1.4+i)+spread(.25),s0:.05,s1:.3+rand()*.25,a:.085*size,life:.5+rand()*.4});
      if (port) api.eject(port,right,{size,drift});
    },
    // An empty case leaves the port. A bolt-action rifle does this long after the shot.
    eject(port,right,{size=1,drift}={}) {
      _v.copy(right).multiplyScalar(1.5+rand()*.7).add(drift??_w.set(0,0,0)); _v.y+=1.5+rand()*.6;
      brass.add(port,_v,size>1.2?.062:size<.9?.022:.045,6,0x9a7430);
    },
    enemyFlash(point,dir) {
      emit({x:point.x,y:point.y,z:point.z,s0:.14,s1:.34,r:5,g:1.9,b:.5,life:.06,tile:FLASH+Math.floor(rand()*3),turn:rand()*6.3,light:1});
      puff(point,[.5,.49,.48],{vx:dir.x*1.2,vy:.4,vz:dir.z*1.2,s0:.06,s1:.4,a:.16,life:.7});
    },
    tracer(a,b,enemy) {
      _v.subVectors(b,a); const distance=_v.length(); if (distance<1) return;
      _v.multiplyScalar(240/distance);
      const [r,g,bl]=enemy?[1.5,4.2,1.7]:[5,3.1,1.3];
      emit({x:a.x,y:a.y,z:a.z,vx:_v.x,vy:_v.y,vz:_v.z,s0:.014,s1:.014,r,g,b:bl,a:enemy?.9:.65,life:Math.max(.03,distance/240),tail:.024,tile:DOT,light:1});
    },
    impact(point,normal,kind) {
      if (kind==='ground') {
        const under=groundAt(point.x,point.z);
        kind=under.grass?'grass':'road';
        point=_g.copy(point).setY(under.height);
      }
      if (kind==='bldg' && wallAt && !normal.y) {
        // Windows lie behind the flat collider, and so do most walls.
        const wall=wallAt(point.x,point.y,point.z,Math.round(normal.x),Math.round(normal.z));
        if (wall) { point=_g.copy(point).addScaledVector(normal,wall.depth); if (wall.glass) kind=wall.open ? 'open' : 'glass'; }
      }
      const s=surfaces[kind]; if (!s) return kind;
      const out=(k,side)=>({vx:normal.x*k+spread(side),vy:normal.y*k+spread(side)+.25,vz:normal.z*k+spread(side)});
      for (let i=amount(s.metal?2:9);i--;) puff(point,s.dust,{...out(.5+rand()*3.4,1.1),s0:.05+rand()*.05,s1:.16+rand()*.5,a:s.metal?.3:.62,life:.4+rand()*.75,drag:3.6,pull:.25});
      if (s.grains) for (let i=amount(9);i--;) { const c=s.grains,k=.7+rand()*.6; emit({x:point.x,y:point.y,z:point.z,...out(1.5+rand()*2.2,1.3),s0:.012+rand()*.016,s1:.012,r:c[0]*k,g:c[1]*k,b:c[2]*k,life:.4+rand()*.4,pull:9.8,tile:DOT}); }
      for (let i=amount(s.metal?11:s.chips?3:0)*(s.metal||s.chips?1:0);i-->0;) emit({x:point.x,y:point.y,z:point.z,...out(1.5+rand()*4,2.4),s0:.007,s1:.004,r:7,g:3.8,b:1.2,life:.16+rand()*.32,pull:9.8,tail:.022,tile:DOT,light:1,bounce:true});
      if (s.chips) for (let i=amount(4);i--;) { const v=out(1.2+rand()*2.4,1.1); chips.add(point,_v.set(v.vx,v.vy+.6,v.vz),.014+rand()*.03,1.6+rand()*1.6,s.chips); }
      if (s.mark!==undefined) mark(point,normal,s.mark===HOLE?HOLE+Math.floor(rand()*2):s.mark,s.mark===CRACK ? .16+rand()*.16 : (s.metal?.04:.055)+rand()*.022);
      return kind;
    },
    // Dust and torn fabric only. Hits show no blood.
    body(point,dir,kind) {
      if (kind==='drone' || kind==='head') {
        for (let i=amount(kind==='head'?6:12);i--;) emit({x:point.x,y:point.y,z:point.z,vx:-dir.x*2+spread(2.6),vy:rand()*2.4,vz:-dir.z*2+spread(2.6),s0:.007,s1:.004,r:7,g:4,b:1.4,life:.14+rand()*.24,pull:9.8,tail:.02,tile:DOT,light:1});
      }
      for (let i=amount(7);i--;) puff(point,kind==='drone'?[.12,.12,.13]:[.74,.69,.60],{vx:-dir.x*1.3+spread(1.5),vy:.3+rand()*.9,vz:-dir.z*1.3+spread(1.5),s0:.07,s1:.26+rand()*.3,a:.75,life:.35+rand()*.4,drag:3.6});
      if (kind!=='drone') for (let i=amount(4);i--;) emit({x:point.x,y:point.y,z:point.z,vx:-dir.x*1.5+spread(1),vy:.8+rand()*1.2,vz:-dir.z*1.5+spread(1),s0:.011,s1:.008,r:.09,g:.10,b:.13,life:.5+rand()*.3,drag:2,pull:6,tile:DOT});
    },
    explosion(point,size=1) {
      const under=groundAt(point.x,point.z), low=point.y<1.2, grass=low && under.grass, ground=_w.set(point.x,Math.max(.12,point.y),point.z);
      for (let i=0;i<2;i++) emit({x:ground.x,y:ground.y+.55*size,z:ground.z,s0:.9*size,s1:(2+i*.7)*size,r:6,g:3,b:1,a:.8,life:.075+i*.03,tile:FLASH+Math.floor(rand()*3),turn:rand()*6.3,light:1});
      // The fireball: soot that glows through its gaps and cools within a second.
      for (let i=amount(15);i--;) { const a=rand()*6.3,k=(.8+rand()*3)*size; puff(ground,[.055,.048,.044],{x:ground.x+spread(.35*size),y:ground.y+(.3+rand()*.5)*size,z:ground.z+spread(.35*size),vx:Math.cos(a)*k,vy:(1+rand()*3.6)*size,vz:Math.sin(a)*k,s0:.45*size,s1:(1.15+rand()*.8)*size,a:1,life:.95+rand()*.75,heat:1.3+rand()*.4,drag:2.9,grow:.34}); }
      // The column that stays, leaning with the wind.
      for (let i=amount(20);i--;) { const k=.95*size,up=rand(); puff(ground,[.085,.078,.075],{delay:.03+rand()*.22,x:ground.x+spread(.55*size),y:ground.y+(.4+up*.9)*size,z:ground.z+spread(.55*size),vx:spread(k)+.35+up*.3,vy:(1.1+up*2.5)*size,vz:spread(k)+.12,s0:.55*size,s1:(1.5+rand()*1.5)*size,a:1,life:2.2+rand()*2.2,drag:.95,pull:-.22,grow:.42,spin:spread(.35)}); }
      if (low) {
        const c=grass?[.30,.235,.165]:[.60,.56,.50];
        for (let i=amount(18);i--;) { const a=i/18*6.3/budget.density+rand()*.5,k=(4+rand()*4)*size; puff(ground,c,{y:.2,vx:Math.cos(a)*k,vy:.35+rand()*.5,vz:Math.sin(a)*k,s0:.3*size,s1:(1.1+rand()*.9)*size,a:1,life:1.1+rand()*1.2,drag:2.9}); }
        for (let i=amount(16);i--;) { const k=(2+rand()*6)*size,a=rand()*6.3; chips.add(ground,_v.set(Math.cos(a)*k*.7,2.5+rand()*5*size,Math.sin(a)*k*.7),.02+rand()*.055,2.4+rand()*2,grass?0x2c2118:0x77716a); }
        mark(_v.set(point.x,under.height,point.z),_up,SCORCH,1.7*size);
      }
      for (let i=amount(30);i--;) { const a=rand()*6.3,k=(4+rand()*11)*size; emit({x:ground.x,y:ground.y+.2,z:ground.z,vx:Math.cos(a)*k,vy:(1.5+rand()*7)*size,vz:Math.sin(a)*k,s0:.018,s1:.008,r:9,g:4,b:1,life:.4+rand()*.75,drag:.9,pull:9.8,tail:.045,tile:DOT,light:1,bounce:true}); }
      shine(_v.copy(ground).setY(ground.y+1.2),90*size*size,.42,34);
      if (!calm) trauma=Math.min(1,trauma+size*Math.max(0,1.05-camera.position.distanceTo(point)/26));
    },
    shine,
    sway,
    updateFx(dt) {
      updateParticles(dt); chips.update(dt); brass.update(dt);
      glow=Math.max(0,glow-dt); light.intensity=glow>0?glowPeak*(glow/glowMax)**1.5:0;
      clock+=dt; trauma=Math.max(0,trauma-dt*1.5);
      const k=trauma*trauma;
      sway.pitch=k*.05*Math.sin(clock*47+1); sway.yaw=k*.04*Math.sin(clock*39+4); sway.roll=k*.06*Math.sin(clock*31);
    },
    clearFx() {
      for (const p of parts) p.life=0;
      quad.instanceCount=0; marks.count=0; markAt=0; chips.clear(); brass.clear();
      glow=trauma=0; light.intensity=0; sway.pitch=sway.yaw=sway.roll=0;
    },
    stats:()=>({particles:quad.instanceCount,marks:marks.count,budget}),
  };
  return api;
}
