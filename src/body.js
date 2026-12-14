import { canopyGLSL } from './canopy.js';
import { groundAt } from './core.js';
import * as T from '../vendor/three.module.min.js';
import { PLAYER } from './config.js';

const down = new T.Vector3(0,-1,0);
const cloth = 0x384046, trim = 0x202528, seam = 0x535b5a;

// Bake each moving part once, including the stitching and webbing.
function part(parent, material, build) {
  const lod=parent.userData.detail;
  let silhouette;
  const positions=[], normals=[], colors=[], indices=[], finish=[];
  let bend;
  function add(color,x,y,z,w,h,d,angle=0,box=false) {
    // Rounded panels and continuous folded cloth are baked in joint space.
    const tailored = box==='leg', panel = box==='panel';
    const segments=n=>Math.max(6,Math.round(lod*n));
    const g = box===true ? new T.BoxGeometry(2,2,2) :
      new T.SphereGeometry(1,segments(tailored?36:panel?14:16),segments(tailored?64:10));
    if(tailored || panel) {
      const a=g.attributes.position;
      const shape=(x,n)=>Math.sign(x)*Math.abs(x)**n;
      for(let i=0;i<a.count;i++){
        const x=a.getX(i), y=a.getY(i), z=a.getZ(i);
        const t=17*y+3*x+Math.sin(z*4+y*7);
        const fold=1+.09*y+.034*Math.sin(t)+.016*Math.cos(2*t)+.012*Math.sin(29*y-5*x);
        // Full quadriceps above the knee, calf bulge above a narrow ankle.
        const taper=h>.27 ? .94+.075*y+.07*Math.exp(-((y-.22)**2)/.24)
          : .86+.17*Math.exp(-((y-.24)**2)/.31);
        const r=panel?1:fold*taper;
        a.setXYZ(i,r*shape(x,panel?.36:.69),shape(y,panel?.36:.8),r*shape(z,panel?.36:.69));
      }
      g.computeVertexNormals();
    }
    g.scale(w,h,d).rotateZ(angle).translate(x,y,z);
    // A second pose compresses fabric towards the knee. Keep hardware rigid.
    if(tailored) {
      const folded=g.clone(), a=folded.attributes.position;
      const thigh=h>.27;
      for(let i=0;i<a.count;i++){
        const x=a.getX(i), y=a.getY(i), z=a.getZ(i);
        const dist=thigh?y+.452:-y;
        const envelope=Math.exp(-((dist-.139)**2)/.012);
        const wave=dist*106+4*Math.sin(13*x)+17*z;
        const crease=envelope*(.083*Math.sin(wave)-.045*Math.cos(2*wave));
        a.setXYZ(i,x*(1+crease),y+(thigh?-1:1)*.012*envelope,z*(1+crease));
      }
      folded.computeVertexNormals();
      bend=folded.attributes;
    }
    const c = new T.Color(color), base = positions.length/3;
    positions.push(...g.attributes.position.array);
    normals.push(...g.attributes.normal.array);
    for(let i=0;i<g.attributes.position.count;i++) {
      colors.push(c.r,c.g,c.b);
      finish.push(h===.264 || (y<-.02 && d>.15) ? .25 : color===0x787773 || color===0x555651 ? 1 : tailored ? .5 : 0);
    }
    for(const i of g.index.array) indices.push(base+i);
    if(!silhouette || d===.151) silhouette=indices.length;
    g.dispose();
  }
  build(add);
  const g = new T.BufferGeometry();
  for(const [key,data] of Object.entries({position:positions,normal:normals,color:colors}))
    g.setAttribute(key,new T.Float32BufferAttribute(data,3));
  g.setIndex(indices);
  g.userData.silhouette=silhouette;
  g.setAttribute('finishType',new T.Float32BufferAttribute(finish,1));
  if(bend){
    // The tailored surface is the first section of each leg mesh.
    for(const key of ['position','normal']){
      const pose=g.attributes[key].clone();
      pose.array.set(bend[key].array);
      g.morphAttributes[key]=[pose];
    }
  }
  const mesh = new T.Mesh(g,material);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

export function createBody(scene,sun,colliders=[],canopy,preset) {
  const mask=sun && groundMask(scene,sun,canopy);
  const root = new T.Group();
  root.name='Player body';
  root.userData.detail=({'mobile-lite':.46,mobile:.62,'mobile-high':.82})[preset] ?? 1;
  const mobile=root.userData.detail<1;
  scene.add(root);
  const fabric = new T.MeshStandardMaterial({vertexColors:true,roughness:.89});
  fabric.onBeforeCompile = shader => {
    shader.vertexShader='attribute float finishType; varying float surface; varying vec3 clothPos;\n'+shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nclothPos=position; surface=finishType;');
    shader.fragmentShader='varying float surface; varying vec3 clothPos;\n'+shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 cell = floor(clothPos*480.);
      float fiber = fract(dot(fract(cell*.1031),fract(cell.yzx*.11369))*47.);
      vec2 thread = (clothPos.xy+clothPos.z*vec2(.62,.82))*115.;
      vec2 rib = smoothstep(vec2(.36),vec2(.48),abs(fract(thread)-.5));
      float weave = max(rib.x,rib.y)*(1.-smoothstep(.25,.8,length(fwidth(thread))));
      float dye = sin(39.*clothPos.y+sin(61.*clothPos.x))*sin(57.*clothPos.z+clothPos.x*33.);
      float textile=1.-step(.75,surface);
      float wear=smoothstep(.42,.95,abs(dye))*.18;
      diffuseColor.rgb *= .84 + .22*fiber + textile*(.18*weave + .12*dye + wear);
      diffuseColor.rgb += vec3(.028,.021,.013)*wear;
      // Soil collects on the lower cuffs and boots, with lighter worn edges.
      float cuff=1.-step(.08,abs(surface-.25));
      float grit=sin(77.*clothPos.z+4.*dye)*sin(115.*clothPos.x+27.*clothPos.y);
      float dirt=cuff*smoothstep(-.13,.26,-clothPos.y+.07*grit+.09*fiber);
      float dust=smoothstep(.46,.96,dye+.23*grit)*textile;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.142,.086,.046),.49*dirt+.093*dust);
      diffuseColor.rgb+=vec3(.012,.009,.006)*dust;
    `).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor=mix(.91-.12*weave-.15*dirt,.36+.19*fiber,step(.75,surface));
    `).replace('#include <metalnessmap_fragment>', `
      #include <metalnessmap_fragment>
      metalnessFactor=.73*step(.75,surface);
    `);
  };
  // Camera-space arms already exist. The world-space upper body only
  // contributes to the directional depth pass.
  const shadow = new T.MeshBasicMaterial({colorWrite:false,depthWrite:false});
  const chest = part(root,shadow,add=>{
    add(trim,0,.28,0,.247,.36,.158);
    add(trim,0,.31,.145,.18,.24,.092);
    add(trim,0,.59,0,.09,.16,.09);
    add(trim,0,.716,-.04,.119,.152,.131);
    add(trim,0,.79,-.045,.14,.104,.164);
    for(const s of [-1,1]) {
      add(trim,s*.245,.425,-.07,.083,.195,.105,s*.24);
      add(trim,s*.19,.338,-.235,.085,.086,.212);
    }
    add(trim,.104,.41,-.34,.055,.075,.336,0,true);
  });
  const waist = part(root,fabric,add=>{
    add(cloth,0,.014,0,.211,.131,.149);
    // Tucked jacket hem bridges the belt and upper torso.
    add(0x303944,0,.154,.031,.19,.057,.121,0,'panel');
    add(0x252d36,0,.146,.018,.197,.027,.133,0,'panel');
    add(0x48515a,0,.164,-.089,.012,.037,.009,0,'panel');
    add(trim,0,.11,0,.217,.048,.153);
    add(0x787773,0,.118,-.161,.046,.028,.012,0,'panel');
    add(trim,0,.119,-.17,.033,.017,.006,0,'panel');
    for(const s of [-1,1]){
      add(cloth,s*.089,.117,-.15,.014,.042,.012,0,'panel');
      add(trim,s*.154,.093,-.116,.045,.051,.035,0,'panel');
      add(cloth,s*.154,.125,-.149,.045,.019,.01,0,'panel');
      add(seam,s*.154,.116,-.16,.008,.008,.004);
    }

  });
  const legs = [-1,1].map(s=>{
    const thigh = part(root,fabric,add=>{
      add(cloth,0,-.205,0,.111,.287,.124,0,'leg');
      // Double topstitching on the front panel follows the taper.
      if(root.userData.detail>.5) for(const offset of [.045,.051]) for(let j=0;j<18;j++){
        const y=-.092-j*.012;
        const z=-.122+.021*((y+.205)/.19)**2;
        add(0x776f60,s*offset,y,z,.0011,.0036,.0014,0,true);
      }
      add(trim,s*.09,-.216,-.062,.048,.094,.048,0,'panel');
      add(0x41494d,s*.09,-.21,-.067,.047,.088,.048,0,'panel');
      add(cloth,s*.089,-.156,-.072,.05,.037,.052,0,'panel');
      add(trim,s*.09,-.186,-.123,.014,.022,.005,0,'panel');
      add(seam,s*.09,-.189,-.129,.006,.006,.002);
      for(let j=0;j<9;j++) add(0x918972,s*(.055+j*.008),-.17,-.123,.0026,.001,.001,0,true);
      add(trim,0,-.328,0,.107,.021,.119,0,'panel');
      add(0x555651,0,-.328,-.119,.026,.018,.005,0,'panel');
      add(trim,0,-.328,-.124,.019,.012,.003,0,true);
      add(trim,0,-.387,0,.111,.036,.117);
    });
    const shin = part(root,fabric,add=>{
      add(cloth,0,-.19,0,.092,.264,.101,0,'leg');
      add(trim,0,-.085,0,.096,.033,.108);
      add(trim,0,0,-.056,.1,.123,.077);
      add(0x515454,0,0,-.099,.082,.094,.045,0,'panel');
      for(const y of [-.032,0,.032]) add(trim,0,y,-.141,.047,.005,.004);
      for(let i=0;i<3;i++) add(cloth,0,-.25-.038*i,0,.089,.051,.094,s*(i-1)*.24);
    });
    const foot = part(root,fabric,add=>{
      add(0x161616,0,-.068,-.064,.081,.031,.155,0,'panel');
      add(trim,0,-.026,-.067,.078,.07,.151,0,'panel');
      add(0x343638,0,-.023,-.162,.076,.052,.052,0,'panel');
      for(let i=0;i<7;i++) add(trim,0,-.081,.05-.039*i,.082,.017,.012,0,true);
      add(0x333333,0,.037,0,.084,.123,.098);
      for(let i=0;i<5;i++) add(seam,0,.041+.014*i,-.116+.008*i,.048,.006,.007);
    });
    return {s,thigh,shin,foot,anchor:new T.Vector3(),locked:false};
  });
  const axis=new T.Vector3(), pole=new T.Vector3(), prev=new T.Vector3();
  const motion={roll:0,forward:0,side:0,drop:0};
  let inertia, bank, compression, stanceLag, reduced;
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
    // Outside the lower field of view, keep just the large casting surfaces.
    const distant=mobile && p.pitch>-.12 && low<.1 && air<.05;
    if(distant!==reduced){
      reduced=distant;
      for(const mesh of root.children){
        if(mesh===chest) continue;
        const g=mesh.geometry;
        g.setDrawRange(0,reduced?g.userData.silhouette:Infinity);
      }
    }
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
      const flex=T.MathUtils.smoothstep(.453-half,0,.23);
      thigh.morphTargetInfluences[0]=flex;
      shin.morphTargetInfluences[0]=flex*.83;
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
