import * as T from '../vendor/three.module.min.js';
import { PLAYER } from './config.js';

const down = new T.Vector3(0,-1,0);
const cloth = 0x384046, trim = 0x202528, seam = 0x535b5a;

// Bake each moving part once, including the stitching and webbing.
function part(parent, material, build) {
  const positions=[], normals=[], colors=[], indices=[];
  function add(color,x,y,z,w,h,d,angle=0,box=false) {
    const g = box ? new T.BoxGeometry(2,2,2) : new T.SphereGeometry(1,16,10);
    g.scale(w,h,d).rotateZ(angle).translate(x,y,z);
    const c = new T.Color(color), base = positions.length/3;
    positions.push(...g.attributes.position.array);
    normals.push(...g.attributes.normal.array);
    for(let i=0;i<g.attributes.position.count;i++) colors.push(c.r,c.g,c.b);
    for(const i of g.index.array) indices.push(base+i);
    g.dispose();
  }
  build(add);
  const g = new T.BufferGeometry();
  for(const [key,data] of Object.entries({position:positions,normal:normals,color:colors}))
    g.setAttribute(key,new T.Float32BufferAttribute(data,3));
  g.setIndex(indices);
  const mesh = new T.Mesh(g,material);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

export function createBody(scene,sun) {
  const mask=sun && groundMask(scene,sun);
  const root = new T.Group();
  root.name='Player body';
  scene.add(root);
  const fabric = new T.MeshStandardMaterial({vertexColors:true,roughness:.89});
  fabric.onBeforeCompile = shader => {
    shader.vertexShader='varying vec3 clothPos;\n'+shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nclothPos=position;');
    shader.fragmentShader='varying vec3 clothPos;\n'+shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 cell = floor(clothPos*480.);
      float fiber = fract(dot(fract(cell*.1031),fract(cell.yzx*.11369))*47.);
      diffuseColor.rgb *= .78 + .36*fiber + .08*sin(160.*clothPos.y+sin(49.*clothPos.x));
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
    add(cloth,0,.015,0,.238,.121,.154);
    add(trim,0,.11,0,.241,.061,.163);
    add(seam,0,.118,-.161,.044,.023,.009,0,true);
    for(const s of [-1,1]) add(trim,s*.18,.084,-.105,.062,.063,.043);
  });
  const legs = [-1,1].map(s=>{
    const thigh = part(root,fabric,add=>{
      add(cloth,0,-.205,0,.115,.293,.129);
      for(let i=0;i<4;i++) add(i%2?cloth:0x444b4e,0,-.24-i*.048,0,.114-i*.004,.063,.129-i*.004,s*(i%2?.23:-.16));
      add(trim,s*.078,-.21,-.065,.055,.105,.048);
      add(seam,s*.078,-.169,-.085,.055,.041,.033);
      add(trim,0,-.387,0,.111,.036,.117);
    });
    const shin = part(root,fabric,add=>{
      add(cloth,0,-.19,0,.092,.264,.101);
      add(trim,0,-.085,0,.096,.033,.108);
      add(trim,0,0,-.056,.1,.123,.077);
      add(0x515454,0,0,-.099,.082,.094,.045);
      for(const y of [-.032,0,.032]) add(trim,0,y,-.141,.047,.005,.004);
      for(let i=0;i<3;i++) add(cloth,0,-.25-.038*i,0,.089,.051,.094,s*(i-1)*.24);
    });
    const foot = part(root,fabric,add=>{
      add(0x161616,0,-.068,-.064,.088,.031,.169);
      add(trim,0,-.026,-.067,.084,.07,.164);
      add(0x333333,0,.037,0,.084,.123,.098);
      for(let i=0;i<5;i++) add(seam,0,.041+.014*i,-.116+.008*i,.048,.006,.007);
    });
    return {s,thigh,shin,foot};
  });
  const axis=new T.Vector3(), pole=new T.Vector3(), prev=new T.Vector3();
  let facing, lateral, forward, run, air;
  function reset() {
    root.visible=false;
    mask?.hide();
    lateral=forward=run=air=0;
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
    const shift=.026*Math.sin(phase)*gait-.035*lateral-.045*lag;
    waist.position.set(shift,.923-.405*low-.065*p.landing-.024*gait*Math.cos(2*phase),.06+.13*low+.17*Math.max(0,-p.pitch-.46)*(1-.72*low)+.036*run);
    waist.rotation.y=.105*Math.cos(phase)*gait;
    chest.position.copy(waist.position);
    chest.rotation.set(-.085-.36*low-.24*run+.17*p.pitch,lag*.8-waist.rotation.y,-.09*lateral-.12*lag,'YXZ');
    for(const {s,thigh,shin,foot} of legs) {
      const swing=s*Math.cos(phase), lift=Math.max(0,-s*Math.sin(phase));
      thigh.position.copy(waist.position);
      thigh.position.x+=s*.115;
      thigh.position.z-=s*.115*waist.rotation.y;
      foot.position.set(s*(.152+.058*low)+.133*swing*lateral,
        .099+lift*lift*gait*(.123+.103*run)+air*(.16+s*.06),
        -.102+s*.067*(1-gait)-(.27+.058*run-.126*low)*swing*forward+.21*run+.11*low);
      foot.rotation.set(-lift*gait*(.23+.38*run),-.123*s-.55*lag,0);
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
  }
  return {update,reset};
}

// A low-resolution ground mask keeps the silhouette legible under the
// canopy. The regular shadow map still handles walls and raised objects.
function groundMask(scene,sun) {
  const canvas=document.createElement('canvas');
  canvas.width=128; canvas.height=384;
  const ctx=canvas.getContext('2d');
  const map=new T.CanvasTexture(canvas);
  map.generateMipmaps=false;
  map.minFilter=T.LinearFilter;
  const plane=new T.Mesh(new T.PlaneGeometry(3.2,12),new T.MeshBasicMaterial({
    map,transparent:true,depthWrite:false,opacity:.59,color:0x090e1c
  }));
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
    ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();
  }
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
        const knee=joint(shin,0,0,0);
        stroke(joint(foot,0,-.06,0),knee,.163);
        stroke(knee,joint(thigh,0,0,0),.205);
        stroke(joint(chest,s*.21,.5,0),joint(chest,s*.32,.24,-.14),.155);
        stroke(joint(chest,s*.32,.24,-.14),joint(chest,s*.105,.37,-.43),.135);
      }
      stroke(joint(chest,0,-.043,0),joint(chest,0,.52,0),.465);
      stroke(joint(chest,0,.48,0),joint(chest,0,.81,-.045),.217);
      stroke(joint(chest,0,.64,-.04),joint(chest,0,.845,-.04),.289);
      map.needsUpdate=true;
    }
  };
}
