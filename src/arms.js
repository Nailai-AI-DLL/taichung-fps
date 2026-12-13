// First-person garment and glove model. Both limbs are built in the same
// wrist-local bind space (+Y toward the fingertips, +Z toward the palm).
// The model has its own topology, texture set and bones, independent of NPCs.
import * as THREE from '../vendor/three.module.min.js';
import { mulberry32 } from './core.js';

const { sin, cos, exp, PI } = Math;
const TAU = 2 * PI;
const smooth = THREE.MathUtils.smoothstep;
const bell = x => exp(-x*x);
const mix = (a,b,t) => a+(b-a)*t;
const wrap = x => x-Math.round(x);
const vec = () => new THREE.Vector3();
const limit = v => Math.max(-1, Math.min(1, v));

// A periodic fabric swatch. Develop normals from the same height field as
// the albedo and keep mipmaps so the yarn doesn't shimmer at oblique angles.
function clothMaps(leather, low) {
  const n = low ? 256 : 512, rng = mulberry32(leather ? 817 : 304);
  const height = new Float32Array(n*n);
  const base = new Uint8Array(4*n*n), normal = new Uint8Array(4*n*n);
  const fields = [4,8,16,32,64,128].map(size=>{
    const data=Float32Array.from({length:size*size},()=>rng()-.5);
    return (u,v)=>{
      const x=u*size, y=v*size, ix=Math.floor(x), iy=Math.floor(y);
      const a=(ix+1)%size, b=(iy+1)%size;
      return mix(mix(data[ix+iy*size],data[a+iy*size],x-ix),
        mix(data[ix+b*size],data[a+b*size],x-ix),y-iy);
    };
  });
  for (let y=0; y<n; y++) for (let x=0; x<n; x++) {
    const u=x/n, v=y/n, i=y*n+x;
    const fibre = sin(TAU*(94*u+76*v+fields[1](u,v))) * (.55+.45*cos(TAU*(71*u-117*v)));
    const noise = rng()-.5;
    const dye = fields[0](u,v)+.8*fields[1](u,v)+.62*fields[2](u,v)+.54*fields[3](u,v);
    const fuzz=fields[4](u,v)+fields[5](u,v);
    const grain = leather ? .72*noise+.21*fuzz : .35*fibre+.6*noise+.25*fuzz;
    height[i] = grain+.34*dye;
    const lint=Math.max(0,.8*dye+fuzz-.43);
    const tint = 177+57*grain+56*noise+66*dye+12*fuzz;
    base[4*i] = Math.min(255,Math.max(0,tint+lint*148));
    base[4*i+1] = Math.min(255,Math.max(0,tint+lint*80));
    base[4*i+2] = Math.min(255,Math.max(0,tint+lint*45));
    base[4*i+3] = 255;
  }
  const sample = (x,y) => height[(x & (n-1)) + (y & (n-1))*n];
  for (let y=0; y<n; y++) for (let x=0; x<n; x++) {
    const dx = sample(x-1,y)-sample(x+1,y), dy = sample(x,y-1)-sample(x,y+1);
    const k = 127 / Math.hypot(dx,dy,1);
    const i=4*(y*n+x);
    normal[i]=128+dx*k;
    normal[i+1]=128+dy*k;
    normal[i+2]=128+k;
    normal[i+3]=255;
  }
  function map(bytes) {
    const texture = new THREE.DataTexture(bytes,n,n);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = low ? 1 : 4;
    texture.needsUpdate = true;
    return texture;
  }
  const strength = leather ? .32 : .42;
  return new THREE.MeshStandardMaterial({
    map:map(base), normalMap:map(normal), normalScale:new THREE.Vector2(strength,strength),
    vertexColors:true, roughness:leather ? .70 : .84, envMapIntensity:.7,
  });
}

// Build closed, indexed strips and group indices by surface finish. The UV
// seam has two vertices with identical normals, including at the glove joints.
function tailor(low) {
  const pos=[], uv=[], tint=[], joints=[], weights=[], seams=[];
  const faces=[[],[],[]], colors=new Map();
  const materials = [clothMaps(false,low), clothMaps(true,low),
    new THREE.MeshStandardMaterial({vertexColors:true, roughness:.83, envMapIntensity:.48})];
  function strip(mat, around, along, surface, closed=true) {
    const offset=pos.length/3, stride=around+1;
    for (let j=0; j<=along; j++) {
      const row=offset+j*stride;
      if (closed) seams.push([row,row+around]);
      for (let i=0; i<=around; i++) {
        const p=surface(i/around,j/along);
        pos.push(p.x,p.y,p.z);
        uv.push(p.u,p.v);
        if (!colors.has(p.color)) colors.set(p.color,new THREE.Color(p.color));
        const c=colors.get(p.color), a=p.ao ?? 1;
        tint.push(c.r*a,c.g*a,c.b*a);
        joints.push(p.bone,p.next ?? p.bone,0,0);
        const f=p.blend ?? 0;
        weights.push(1-f,f,0,0);
        if (i<around && j<along) {
          const k=row+i;
          faces[mat].push(k,k+stride,k+1, k+1,k+stride,k+stride+1);
        }
      }
    }
  }
  function finish() {
    const g=new THREE.BufferGeometry();
    for (const [name,values,size] of [['position',pos,3],['uv',uv,2],['color',tint,3],['skinWeight',weights,4]]) {
      g.setAttribute(name,new THREE.Float32BufferAttribute(values,size));
    }
    g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(joints,4));
    let start=0;
    faces.forEach((list,i)=>{g.addGroup(start,list.length,i); start+=list.length;});
    g.setIndex(faces.flat());
    g.computeVertexNormals();
    const n=g.attributes.normal, a=vec(), b=vec();
    for (const [i,j] of seams) {
      a.fromBufferAttribute(n,i).add(b.fromBufferAttribute(n,j)).normalize();
      n.setXYZ(i,a.x,a.y,a.z); n.setXYZ(j,a.x,a.y,a.z);
    }
    const mesh = new THREE.SkinnedMesh(g,materials);
    mesh.name='Field jacket and gloves';
    mesh.frustumCulled=false;
    return mesh;
  }
  return {strip,finish};
}

// The profile is measured along the limb. Interpolate between successive
// rings to round the compressed edge of each hem and padded panel.
function profile(points,t) {
  const f=t*(points.length-1), i=Math.min(Math.floor(f),points.length-2);
  return points[i].map((v,k)=>mix(v,points[i+1][k],f-i));
}

function dressArm(strip,side,low) {
  const {fore,hand,sign}=side;
  const steps=low ? 28 : 56;
  const folds=[
    [.037,.0065,2.1,.009,.0035], [.065,.013,1.8,.013,.0046],
    [.106,.020,3.4,.021,.0053], [.141,.020,4.9,.014,.0042],
    [.193,.038,1.1,.021,.006], [.239,.025,5.2,.015,.0054],
    [.284,.018,3.2,.018,.0067], [.328,.020,4.4,.02,.0056],
  ];
  function jacket(u,d) {
    const a=u*TAU, c=cos(a), s=sin(a);
    const half=mix(.044,.065,smooth(d,.01,.18));
    const tight=1-smooth(d,.033,.067);
    let r=half+.005*smooth(d,.03,.065)+.0015*sin(3*a+17*d)+.0013*cos(5*a-22*d);
    let shade=1;
    for (const [y,skew,phi,width,depth] of folds) {
      const t=(d-y-skew*sin(a+phi)-.006*cos(2*a+phi+5*d))/width;
      const strength=.5+.5*cos(a*2+phi);
      r+=depth*(.12+.62*strength)*(bell(t)-.68*bell(1.52*t+1.55));
      shade-=.27*bell(1.64*t+1.55)*(.4+.6*strength);
    }
    r+=.00081*cos(10*a+19*d+2*sin(37*d))+.00068*sin(6*a-49*d+1.5*cos(47*d));
    const hem=wrap(u-(sign<0 ? .417 : .025)-.048*sin(9*d));
    const ridge=bell(hem/.012)+bell((.5-Math.abs(hem))/.012);
    r+=.0018*ridge;
    shade-=.26*bell((Math.abs(hem)-.014)/.005);
    const tension=(1-.065*tight)*(.97+.03*cos(7*a+31*d));
    const dust=.96+.089*sin(8*a+sin(58*d))*sin(83*d)+.045*cos(4*a-41*d);
    return { x:c*r*tension, y:-d, z:s*r*.94, u:u*2, v:-d*5.5, color:0x454859,
      ao:shade*dust*(1-.44*bell((d-.034)/.009)), bone:fore };
  }
  strip(0,steps,low?54:108,(u,v)=>jacket(u,mix(.40,.022,v)));
  // Double-stitched inseam, set into the fabric rather than floating above it.
  for(const offset of [-.008,.008]) {
    strip(0,2,low?66:166,(u,v)=>{
      const d=.255-.217*v;
      const p=jacket((sign<0 ? .417 : .025)+.048*sin(9*d)+offset+(u-.5)*.003,d);
      p.x*=1.015; p.z*=1.015;
      p.color=Math.floor(v*100)%2 ? 0x606172 : 0x30303d;
      return p;
    },false);
  }
  const cuff=[
    [.046,.046,.38],[.043,.051,.76],[.041,.0518,1.24],[.040,.051,.55],
    [.038,.0515,.94],[.026,.0485,.92],[.018,.046,.84],[.016,.0457,1.1],
    [.015,.045,.52],[.014,.0458,1.2],[.012,.044,.74],[.013,.033,.40],
  ];
  strip(0,steps,cuff.length-1,(u,v)=>{
    const [d,r,ao]=profile(cuff,v), a=u*TAU;
    const radius=r+.0014*sin(a*4+.45)+.0008*cos(a*9);
    return { x:radius*cos(a), y:-d-.005+.003*sin(a*2+.6), z:radius*sin(a)*.89,
      u:u*3,v:-d*10, color:0x35394b, ao, bone:fore };
  });
  // A continuous wrist connects the two independently oriented sections.
  strip(2,steps,14,(u,v)=>{
    const a=u*TAU, y=mix(-.036,.039,v);
    const r=.0335+.004*bell((y+.029)/.026)+.0007*cos(4*a+.37);
    return {x:cos(a)*r,y,z:sin(a)*r*.83,u,v,color:0xaa725a,
      ao:.18+.63*bell((y+.006)/.011),bone:fore,next:hand,blend:smooth(y,-.026,.032)};
  });
}

function glove(strip,side,low) {
  const {fore,hand,sign,digits}=side;
  const steps=low ? 26 : 48;
  // Palm, thenar mound, padded knuckles and elastic edge.
  const palm=[
    [.002,.030,.024,.42],[.006,.036,.028,.72],[.013,.038,.028,1],
    [.026,.040,.028,1],[.043,.043,.026,1],[.061,.046,.023,1],
    [.076,.046,.022,.95],[.083,.043,.019,.91],[.089,.037,.015,.74],
    [.092,.022,.008,.53],[.092,0,0,.44],
  ];
  strip(1,steps,(palm.length-1)*3,(u,v)=>{
    const [y,w,h,shade]=profile(palm,v), a=u*TAU;
    const c=cos(a),s=sin(a),round=k=>Math.sign(k)*Math.pow(Math.abs(k),.78);
    const knuckles=bell((y-.075)/.012)*Math.max(0,-s);
    const thenar=bell((y-.040)/.021)*Math.max(0,c*sign)*Math.max(0,s);
    const ridge=.0013*cos(6*a+y*91)*bell((y-.031)/.02);
    const x=round(c)*(w+ridge)+sign*.004*thenar;
    const z=round(s)*(h+ridge)+.010*thenar-knuckles*(.002+.002*cos(302*x+PI));
    return {x,y:y+sign*x*.12*smooth(y,.042,.09),z,u:u*2,v:y*9,
      color:0x302e2f,ao:shade*(.86+.11*cos(5*a+2*y)),bone:hand};
  });
  const strap=[
    [-.008,.030,.5],[-.007,.0385,.78],[-.005,.0396,1.35],[-.004,.039,.62],
    [.005,.039,.96],[.013,.040,1],[.015,.040,.59],[.016,.0405,1.2],
    [.018,.039,.86],[.020,.036,.48],
  ];
  strip(0,steps,strap.length-1,(u,v)=>{
    const [y,r,shade]=profile(strap,v), a=u*TAU;
    return {x:r*cos(a),y:y+.001*sin(3*a),z:r*.82*sin(a),u:u*3,v:y*15,
      color:0x302e30,ao:shade,bone:fore,next:hand,blend:smooth(y,-.032,.018)};
  });
  // Flexible panels over the metacarpals, with a rolled edge.
  for (let i=0;i<4;i++) {
    const d=digits[i];
    strip(1,12,12,(u,v)=>{
      const a=u*TAU, r=Math.pow(Math.max(0,sin(PI*v)),.34);
      const x=d.x*(.71+.29*v);
      return {x:x+cos(a)*.010*r, y:.024+(.058+.11*d.x*sign)*v,
        z:-.022+.005*(x/.035)**2+sin(a)*.0075*r, u:u*1.3,v:v*1.5,
        color:0x323033,ao:.6+.52*r,bone:hand};
    });
  }
  for(const d of digits) {
    const [a,b,c]=d.lengths;
    const rings=[
      [-.011,.77,.5],[-.006,1,.78],[0,1.02,.94],[.005,1,1],
      [a*.59,.96,.93],[a-.005,.93,.91],[a-.002,1,.72],[a,1.04,.88],
      [a+.003,1,.96],[a+b*.48,.91,1],[a+b-.003,.90,.68],[a+b,.92,.93],
      [a+b+.004,.9,.95],[a+b+c*.57,.87,.97],[a+b+c*.81,.71,1],
      [a+b+c*.94,.46,.95],[a+b+c,0,.7],
    ];
    strip(1,low?12:20,(rings.length-1)*2,(u,v)=>{
      const [y,scale,shade]=profile(rings,v);
      const a0=TAU*u, cs=cos(a0), sn=sin(a0);
      const seam=bell((sn-.1)/.18), r=d.radius*scale*(1+.047*seam);
      const joint=y<a*.5 ? 0 : y<a+b*.5 ? 1 : 2;
      const pivot=[0,a,a+b][joint];
      return {
        x:d.x+cs*r, y:d.y+y, z:d.z+sn*r*1.04,
        u:u,v:y*10, color:seam>.6?0x484448:0x312e31,
        ao:shade*(.94+.06*cos(a0*4)), bone:joint?d.joints[joint-1]:hand,
        next:d.joints[joint], blend:smooth(y,pivot-.008,pivot+.007)
      };
    });
  }
}

const fingerTable = [
  ['Index',.031,.084,.0113,[.037,.024,.018]],
  ['Middle',.0104,.085,.0116,[.041,.026,.019]],
  ['Ring',-.0107,.082,.011,[.038,.024,.018]],
  ['Pinky',-.030,.075,.0097,[.032,.019,.016]],
  ['Thumb',.024,.022,.015,[.034,.031,.025]],
];

function model(low) {
  const {strip,finish}=tailor(low), bones=[], sides={};
  function bone(parent,name,x=0,y=0,z=0) {
    const b=new THREE.Bone();
    b.name=name;
    b.position.set(x,y,z);
    if(parent!=null) bones[parent].add(b);
    return bones.push(b)-1;
  }
  for(const key of ['l','r']) {
    const sign=key==='l' ? -1 : 1;
    const fore=bone(null,key+'_sleeve');
    const hand=bone(fore,key+'_wrist');
    const digits=fingerTable.map(([name,offset,y,radius,lengths])=>{
      const x=sign*offset, z=name==='Thumb' ? .009 : 0;
      const first=bone(hand,key+name+'1',x,y,z);
      const mid=bone(first,key+name+'2',0,lengths[0]);
      const last=bone(mid,key+name+'3',0,lengths[1]);
      return {x,y,z,radius,lengths,name,joints:[first,mid,last]};
    });
    const side=sides[key]={sign,fore,hand,digits};
    dressArm(strip,side,low);
    glove(strip,side,low);
  }
  const mesh=finish();
  mesh.add(bones[sides.l.fore],bones[sides.r.fore]);
  mesh.bind(new THREE.Skeleton(bones));
  return {sides,mesh,bones};
}

// Pose the two wrist frames in view-model coordinates; all finger movement
// remains local to the hand and the elbow stays outside the camera frustum.
export function createArms(quality='medium') {
  const {sides,bones,mesh}=model(quality==='low');
  const rig=new THREE.Group();
  rig.name='First person';
  rig.visible=false;
  rig.add(mesh);
  const along=vec(), palm=vec(), offset=vec(), elbow=vec(), across=vec(), normal=vec();
  const frame=new THREE.Matrix4(), rotation=new THREE.Quaternion();
  const previous=bones.map(()=>({position:vec(),rotation:new THREE.Quaternion()}));
  let lastPose, blendStart=-1;
  function reset() {
    lastPose=undefined;
    blendStart=-1;
  }
  function orient(y,z) {
    across.crossVectors(y,z).normalize();
    normal.crossVectors(across,y);
    return rotation.setFromRotationMatrix(frame.makeBasis(across,y,normal));
  }
  function pose(config,fit,aim,time=0,movement=0) {
    // Capture the actual current pose, including any unfinished transition.
    if (lastPose && lastPose!==config) {
      blendStart=time;
      for (let i=0;i<bones.length;i++) {
        previous[i].position.copy(bones[i].position);
        previous[i].rotation.copy(bones[i].quaternion);
      }
    }
    lastPose=config;
    const breathe=sin(2.26*time)*(1-aim);
    for(const key of ['r','l']) {
      const side=sides[key], {sign}=side, target=config[key];
      const fore=bones[side.fore], hand=bones[side.hand];
      along.fromArray(target.fingers).normalize();
      palm.fromArray(target.palm);
      palm.addScaledVector(along,-along.dot(palm)).normalize();
      const wide = sign===1 && !target.elbowAim;
      const padded = target.shape==='foregrip';
      fore.position.fromArray(target.at)
        .addScaledVector(palm,-fit.palmDepth-(padded ? .008 : 0)+(wide ? .006 : 0))
        .addScaledVector(along,-fit.wristBack+(wide ? .015 : 0));
      if (padded) fore.position.y+=.007;
      elbow.fromArray(target.elbow);
      if(target.elbowAim) elbow.lerp(offset.fromArray(target.elbowAim),aim);
      elbow.y+=.004*breathe+.011*movement;
      elbow.x+=sign*(.004*breathe-.008*movement);
      offset.subVectors(fore.position,elbow).normalize();
      fore.quaternion.copy(orient(offset,palm));
      hand.quaternion.copy(fore.quaternion).invert().multiply(orient(along,palm));
      const shape=fit.grips[target.shape];
      for(const d of side.digits) {
        const [base,mid,tip]=d.joints;
        if(d.name==='Thumb') {
          bones[base].rotation.set(wide ? .80 : .19,sign*.36,-sign*(shape.thumb[0]+(wide ? .34 : 0)),'ZXY');
          bones[mid].rotation.set((wide ? .07 : .35)+shape.thumb[1],0,sign*.57);
          bones[tip].rotation.set(.17,0,sign*.42);
        } else {
          const curve=shape[d.name] || shape.rest;
          const settle=(1-aim)*.013*sin(2.26*time+100*d.x);
          bones[base].rotation.set(curve[0]+settle,0,d.x*1.2);
          bones[mid].rotation.x=curve[1];
          bones[tip].rotation.x=curve[2];
        }
      }
    }
    const blend=1-smooth(time-blendStart,0,.115);
    if (blend>0) for (let i=0;i<bones.length;i++) {
      bones[i].position.lerp(previous[i].position,blend);
      bones[i].quaternion.slerp(previous[i].rotation,blend);
    }
  }
  return {rig,sides,mesh,pose,reset};
}

// Damped visual motion only. Keep view offsets separate from the simulation
// and never accumulate the current frame's breathing or stride into the next.
export function createViewMotion() {
  const anchor=vec(), target=vec();
  let lastId, yaw, pitch, turn=0, nod=0, weight=0, dip=0;
  function reset() {
    lastId=undefined;
    turn=nod=weight=dip=0;
  }
  function update(group,id,P,dt,time,x,y,z,ads,cycle) {
    target.set(x,y,z);
    if(!lastId) {
      yaw=P.yaw;
      pitch=P.pitch;
      anchor.copy(target);
    } else if(id!==lastId) {
      dip=1;
    }
    lastId=id;
    const delta=1-Math.exp(-16*dt);
    anchor.lerp(target,delta);
    const response=dt>0 ? .16/dt : 0;
    turn+=delta*(limit((P.yaw-yaw)*response)-turn);
    nod+=delta*(limit((P.pitch-pitch)*response)-nod);
    yaw=P.yaw; pitch=P.pitch;
    weight+=(1-Math.exp(-10*dt))*(Math.min(1,Math.hypot(P.vel.x,P.vel.z)/6)-weight);
    const stride=cos(P.bob)*weight;
    const drift=ads ? .09 : 1;
    const breath=sin(time*2.26);
    group.position.copy(anchor);
    group.position.x+=drift*(stride*.010+.00135*sin(1.13*time)+turn*.012);
    group.position.y+=drift*(Math.abs(sin(P.bob))*.011*weight+.0018*breath-nod*.009)-dip*.11;
    group.rotation.set(P.kick*.05-cycle*.7-.23*dip,cycle*.35+turn*.013*drift,
      cycle*.25+(.014*stride-.021*turn)*drift+.12*dip);
    group.translateZ(P.kick*.035);
    dip*=Math.exp(-18*dt);
    return stride*drift;
  }
  return {reset,update};
}
