import { canopyGLSL } from './canopy.js';
import { groundAt } from './core.js';
import * as T from '../vendor/three.module.min.js';
import { PLAYER } from './config.js';

const down = new T.Vector3(0,-1,0);
// Only the shadow map sees the silhouette. No first-person clothing meshes.
export function createBody(scene,sun,colliders=[],canopy) {
  const mask=sun && groundMask(scene,sun,canopy);
  const root=new T.Group();
  root.name='Player shadow';
  scene.add(root);
  const shadow=new T.MeshBasicMaterial({colorWrite:false,depthWrite:false});
  function shape(parent,x,y,z,w,h,d) {
    const geometry=new T.SphereGeometry(1,10,8);
    geometry.scale(w,h,d).translate(x,y,z);
    const mesh=new T.Mesh(geometry,shadow);
    mesh.castShadow=true;
    parent.add(mesh);
    return mesh;
  }
  const chest=shape(root,0,.3,0,.248,.37,.176);
  shape(chest,0,.72,-.04,.136,.18,.14);
  for(const sign of [-1,1]) {
    shape(chest,sign*.24,.42,-.065,.09,.195,.105);
    shape(chest,sign*.19,.34,-.24,.085,.09,.22);
  }
  const waist=shape(root,0,0,0,.21,.15,.15);
  const legs=[-1,1].map(s=>({
    s, thigh:shape(root,0,-.21,0,.11,.28,.121),
    shin:shape(root,0,-.21,0,.093,.27,.094),
    foot:shape(root,0,-.027,-.06,.081,.072,.16),
    anchor:new T.Vector3(),locked:false
  }));
  const axis=new T.Vector3(), pole=new T.Vector3(), prev=new T.Vector3();
  const motion={roll:0,forward:0,side:0,drop:0};
  let inertia, bank, compression, stanceLag;
  let facing, lateral, forward, run, air, pivot, support, settle;
  const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
  function reset() {
    root.visible=false;
    inertia=bank=compression=stanceLag=0;
    mask?.hide();
    for(const leg of legs) leg.locked=false;
    lateral=forward=run=air=settle=0;
    pivot=null;
    for(const leg of legs) leg.angle=undefined;
  }
  reset();
  function update(p,dt) {
    if(!root.visible) { facing=p.yaw; prev.copy(p.pos); root.visible=true; }
    const follow=1-Math.exp(-14*dt);
    const lag=T.MathUtils.clamp(Math.atan2(Math.sin(p.yaw-facing),Math.cos(p.yaw-facing)),-.55,.55);
    facing=p.yaw-lag*(1-follow);
    root.position.copy(p.pos);
    root.rotation.y=facing;
    const dx=p.pos.x-prev.x, dz=p.pos.z-prev.z;
    prev.copy(p.pos);
    const scale=1/Math.max(.00001,dt*PLAYER.walk);
    const c=Math.cos(facing), s=Math.sin(facing);
    lateral+=follow*(T.MathUtils.clamp((dx*c-dz*s)*scale,-1,1)-lateral);
    forward+=follow*(T.MathUtils.clamp((-dz*c-dx*s)*scale,-1,1)-forward);
    run+=follow*(Number(p.sprinting)-run);
    air+=follow*(Number(!p.onGround)-air);
    const low=p.stance, phase=p.bob, gait=p.gait;
    // Keep one sole still during a pivot. Start the next step only after
    // the free sole lands, including when the turn reverses direction.
    const idle=p.onGround && gait<.12 && Math.hypot(dx,dz)<.01;
    if(!idle || legs[0].angle===undefined){
      pivot=null;
      support=0;
      for(const leg of legs) leg.angle=facing;
    } else {
      if(!pivot){
        const first=legs[support], other=legs[1-support];
        const err=wrap(facing-first.angle);
        if(Math.abs(err)>.36 || Math.abs(wrap(facing-other.angle))>.36){
          const leg=Math.abs(err)>=Math.abs(wrap(facing-other.angle))?first:other;
          pivot={leg,start:leg.angle,t:0};
          support=leg===first?1-support:support;
        }
      }
      if(pivot){
        pivot.t=Math.min(1,pivot.t+dt/.175);
        pivot.leg.angle=pivot.start+wrap(facing-pivot.start)*T.MathUtils.smoothstep(pivot.t,0,1);
        if(pivot.t===1) pivot=null;
      }
    }
    const load=pivot?pivot.leg.s*Math.sin(Math.PI*pivot.t):0;
    settle+=follow*((Math.abs(lateral)+Math.abs(forward))*(1-gait)-settle);
    // Follow actual travel, so leaning into a wall cannot sustain a surge.
    const loadSpeed=forward*(1+.45*run);
    inertia+=(loadSpeed-inertia)*(1-Math.exp(-7*dt));
    bank+=(lateral-bank)*(1-Math.exp(-8*dt));
    compression+=(p.landing-compression)*(1-Math.exp(-16*dt));
    stanceLag+=(low-stanceLag)*(1-Math.exp(-13*dt));
    const surge=inertia-loadSpeed, transfer=bank-lateral, fold=low-stanceLag;
    const strength=p.ads?.15:1;
    motion.roll=strength*(.024*transfer-.032*lag+.006*Math.sin(phase)*gait);
    motion.side=strength*(.035*transfer-.023*lag);
    motion.forward=strength*(.055*surge+.024*run+.017*fold);
    motion.drop=strength*(.026*Math.abs(surge)+.022*fold+.038*p.landing-.024*compression+.015*air);
    const shift=-.031*load+.026*Math.sin(phase)*gait-.035*lateral-.045*lag;
    waist.position.set(shift,.923-.405*low-.065*p.landing-.024*gait*Math.cos(2*phase),.06+.13*low+.17*Math.max(0,-p.pitch-.46)*(1-.72*low)+.036*run);
    const twist=(.095+.063*run)*Math.cos(phase)*gait;
    waist.rotation.set(.06*low,twist-.23*lag,.042*gait*Math.sin(phase)-.046*lateral);
    waist.position.z+=.026*surge+.021*fold;
    waist.position.y-=.031*compression+.023*run+.016*low+.032*settle+.013*Math.abs(load);
    chest.position.copy(waist.position);
    chest.rotation.set(-.085-.36*low-.24*run+.17*p.pitch-.11*surge-.12*fold-.14*compression,lag*.8-twist*1.15,-.09*lateral-.12*lag-.55*waist.rotation.z,'YXZ');
    for(const leg of legs) {
      const {s,thigh,shin,foot,anchor}=leg;
      const swing=s*Math.cos(phase), lift=Math.max(0,-s*Math.sin(phase));
      thigh.position.copy(waist.position);
      thigh.position.x+=s*.104;
      thigh.position.z-=s*.104*waist.rotation.y;
      foot.position.set(s*(.152+.055*low)+.133*swing*lateral,
        .099+lift*lift*gait*(.123+.103*run)+air*(.16+s*.06),
        -.102+s*.067*(1-gait)-(.27+.058*run-.126*low)*swing*forward+.21*run+.11*low);
      const swivel=idle?T.MathUtils.clamp(wrap(leg.angle-facing),-.83,.83):0;
      const fx=foot.position.x, fz=foot.position.z;
      foot.position.x=fx*Math.cos(swivel)+fz*Math.sin(swivel);
      foot.position.z=fz*Math.cos(swivel)-fx*Math.sin(swivel);
      if(pivot?.leg===leg) foot.position.y+=.084*Math.abs(load);
      // Hold the load-bearing portion of each step in world space.
      // Release progressively before the animated stride exceeds reach.
      const u=Math.atan2(s*Math.sin(phase),s*Math.cos(phase))/Math.PI;
      const plant=p.onGround && u>=0 && u<.5 && gait>.09;
      const yaw=-.123*s+swivel+(idle?0:-.55*lag)+.14*lateral;
      const x=p.pos.x+c*foot.position.x+Math.sin(facing)*foot.position.z;
      const z=p.pos.z-Math.sin(facing)*foot.position.x+c*foot.position.z;
      if(plant && !leg.locked) {
        anchor.set(x,0,z);
        leg.heading=facing+yaw;
      }
      leg.locked=plant;
      const reach=plant?Math.hypot(anchor.x-x,anchor.z-z):0;
      const pin=plant?(1-T.MathUtils.smoothstep(u,.23,.5))*
        (1-T.MathUtils.smoothstep(reach,.49,.72))*T.MathUtils.smoothstep(gait,.09,.36):0;
      const ax=x+(anchor.x-x)*pin, az=z+(anchor.z-z)*pin;
      foot.position.x=c*(ax-p.pos.x)-Math.sin(facing)*(az-p.pos.z);
      foot.position.z=Math.sin(facing)*(ax-p.pos.x)+c*(az-p.pos.z);
      // Limit crossover while strafing, even after a fast reversal.
      foot.position.x=s*Math.max(.079,s*foot.position.x);
      const floor=groundAt(p.pos.x+c*foot.position.x+Math.sin(facing)*foot.position.z,
        p.pos.z-Math.sin(facing)*foot.position.x+c*foot.position.z,p.pos.y,colliders,.055);
      if(p.onGround) foot.position.y+=T.MathUtils.clamp(floor-p.pos.y,-.22,.35);
      const turn=plant?leg.heading-facing-yaw:0;
      foot.rotation.set(-lift*gait*(.23+.38*run),yaw+pin*Math.atan2(Math.sin(turn),Math.cos(turn)),0);
      foot.rotation.x+=lift*gait*(.32*Math.min(0,forward)-.12*Math.abs(lateral));
      foot.rotation.z=.095*lateral*lift*gait;
      // Equal-length two-link solve. Project the knee direction onto
      // the plane normal to the hip-to-ankle axis.
      axis.subVectors(foot.position,thigh.position);
      const half=axis.length()*.5;
      axis.normalize();
      pole.set(s*(.18+.23*low),0,-1);
      pole.addScaledVector(axis,-pole.dot(axis)).normalize();
      shin.position.lerpVectors(thigh.position,foot.position,.5)
        .addScaledVector(pole,Math.sqrt(Math.max(.001,.452**2-half**2)));
      for(const [bone,end] of [[thigh,shin],[shin,foot]]) {
        axis.subVectors(end.position,bone.position);
        bone.scale.y=axis.length()/.452;
        bone.quaternion.setFromUnitVectors(down,axis.normalize());
      }
    }
    mask?.draw(root,chest,legs);
    return motion;
  }
  return {update,reset};
}

// A low-resolution ground mask keeps the silhouette legible under the
// canopy. The regular shadow map still handles walls and raised objects.
function groundMask(scene,sun,canopy) {
  const canvas=document.createElement('canvas');
  canvas.width=128; canvas.height=384;
  const ctx=canvas.getContext('2d');
  const map=new T.CanvasTexture(canvas);
  map.generateMipmaps=false;
  map.minFilter=T.LinearFilter;
  const plane=new T.Mesh(new T.PlaneGeometry(3.2,12),new T.MeshBasicMaterial({
    map,transparent:true,depthWrite:false,opacity:.59,color:0x090e1c
  }));
  if(canopy){
    plane.material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,canopy.uniforms);
      shader.vertexShader='varying vec2 maskXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        maskXZ=(modelMatrix*vec4(position,1.)).xz;
      `);
      shader.fragmentShader=canopyGLSL+'varying vec2 maskXZ;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
        #include <map_fragment>
        vec2 lightMask=parkSun(maskXZ,length(cameraPosition.xz-maskXZ));
        float shade=lightMask.x-lightMask.y;
        float contact=1.-smoothstep(.25,.94,length(cameraPosition.xz-maskXZ));
        diffuseColor.a*=1.-.72*shade*(1.-contact);
      `);
    };
  }
  plane.rotation.x=-Math.PI/2;
  scene.add(plane);
  const sx=-sun.x/sun.y, sz=-sun.z/sun.y;
  const v=new T.Vector3();
  function joint(mesh,x,y,z) {
    v.set(x,y,z).applyMatrix4(mesh.matrixWorld).sub(plane.position);
    return [64+40*(v.x+sx*v.y),192+32*(v.z+sz*v.y)];
  }
  function stroke(a,b,width) {
    ctx.lineWidth=width*40;
    ctx.shadowBlur=1+Math.max(0,(a[1]-60)*.009);
    ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();
  }
  ctx.shadowColor='rgba(255,255,255,.55)';
  ctx.lineCap='round';
  ctx.strokeStyle='white';
  return {
    hide(){plane.visible=false;},
    draw(root,chest,legs){
      plane.visible=root.position.y<.15;
      if(!plane.visible)return;
      plane.position.set(root.position.x+sx*.9,.109,root.position.z+sz*.9);
      root.updateMatrixWorld();
      ctx.clearRect(0,0,128,384);
      for(const {s,thigh,shin,foot} of legs){
        const sole=foot.getWorldPosition(v).sub(plane.position);
        const weight=1-T.MathUtils.smoothstep(sole.y,.02,.2);
        if(weight>0){
          ctx.save();
          ctx.translate(64+40*sole.x,192+32*sole.z);
          ctx.rotate(-root.rotation.y-foot.rotation.y);
          ctx.scale(5,9);
          const fade=ctx.createRadialGradient(0,-.24,0,0,-.24,1);
          fade.addColorStop(0,'rgba(255,255,255,'+weight+')');
          fade.addColorStop(1,'rgba(255,255,255,0)');
          ctx.fillStyle=fade;
          ctx.fillRect(-1,-1.24,2,2);
          ctx.restore();
        }
        const knee=joint(shin,0,0,0);
        stroke(joint(foot,0,-.06,0),knee,.163);
        stroke(knee,joint(thigh,0,0,0),.205);
        stroke(joint(chest,s*.21,.5,0),joint(chest,s*.32,.24,-.14),.155);
        stroke(joint(chest,s*.32,.24,-.14),joint(chest,s*.105,.37,-.43),.135);
      }
      stroke(joint(chest,0,-.043,0),joint(chest,0,.26,0),.375);
      stroke(joint(chest,0,.23,0),joint(chest,0,.52,0),.465);
      stroke(joint(chest,0,.48,0),joint(chest,0,.81,-.045),.217);
      stroke(joint(chest,0,.64,-.04),joint(chest,0,.845,-.04),.289);
      map.needsUpdate=true;
    }
  };
}
