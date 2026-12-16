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
    const noise = rng()-.5, warp = fields[1](u,v), thread=fields[3](u,v);
    const dye = fields[0](u,v)+.8*warp+.62*fields[2](u,v)+.54*thread;
    const fuzz=fields[4](u,v)+fields[5](u,v);
    let tint,polish;
    if (leather) {
      // The crevices between raised grains hold darker pigment. High spots
      // are scuffed paler and polished smoother by repeated contact.
      const pit=bell((thread+.34*fuzz)/.073), score=bell((fuzz+.56*thread)/.115);
      // Shallow creases in the hide break into finer grain. Keep the
      // diagonal ridges periodic even where the glove UV wraps.
      const crease=bell((sin(TAU*(u*3+v*2+.21*warp+.059*thread))+.3*thread)/.17);
      const relief=.78*fuzz+.29*noise-.48*pit-.36*score-.39*crease;
      const pores=bell((fuzz-.25*warp)/.09);
      height[i]=relief+.43*dye-.24*pores;
      tint=223+42*relief+19*noise+34*dye-14*pores+18*score;
      polish=183-55*relief-30*dye+24*pit+16*crease;
    } else {
      // Group individual threads into diagonal ribs, offsetting each row
      // of crossings by one yarn. The lower-frequency ribs survive mipmaps.
      const a=TAU*((low?70:139)*u+.54*thread+.44*warp);
      const b=TAU*((low?53:106)*v-.28*thread+.51*warp);
      const rib=sin(TAU*(39*u-33*v+.33*thread+.45*warp));
      const yarn=cos(a)*(.5+.5*rib)+sin(b)*(.5-.5*rib);
      // Faded whiskers of fibre follow the twill ribs.
      const nap=Math.max(0,(fuzz+.67*thread+.34*noise-.34)*(.5+.5*rib));
      const grain=.33*noise+.32*fuzz+.29*yarn+.246*rib+.31*nap;
      const grid=Math.max(Math.pow(.5+.5*cos(TAU*u*13),18),Math.pow(.5+.5*cos(TAU*v*11),18));
      height[i]=grain+.36*dye+.16*grid;
      tint=184+17*grid+57*grain+29*noise+68*dye+18*fuzz+85*nap;
      polish=232-20*yarn-15*dye-12*grain;
    }
    const lint=Math.max(0,.73*dye+fuzz-.39);
    base[4*i] = Math.min(255,Math.max(0,tint+lint*155));
    base[4*i+1] = Math.min(255,Math.max(0,tint+lint*97));
    base[4*i+2] = Math.min(255,Math.max(0,tint+lint*54));
    base[4*i+3] = Math.min(255,Math.max(128,polish));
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
  const strength = leather ? .43 : .35;
  const material = new THREE.MeshStandardMaterial({
    map:map(base), normalMap:map(normal), normalScale:new THREE.Vector2(strength,strength),
    vertexColors:true, envMapIntensity:.58,
  });
  // Opaque garments can store roughness in albedo alpha. This avoids a
  // second read and keeps bright worn leather independent of its gloss.
  material.onBeforeCompile = shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
      float roughnessFactor = diffuseColor.a;
      diffuseColor.a = 1.;
    `);
  };
  return material;
}

// Build closed, indexed strips and group indices by surface finish. The UV
// seam has two vertices with identical normals, including at the glove joints.
function tailor(low) {
  const pos=[], uv=[], tint=[], joints=[], weights=[], seams=[];
  const gathered=[], sleeves=[];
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
        if (p.fold!==undefined) {
          // As the elbow flexes, ease material back towards the cuff.
          // Amplify the existing ridges and their shadows together. The
          // turned seam and its topstitching use the same displacement.
          const d=-p.y, r=Math.hypot(p.x,p.z);
          const load=(.77+.23*p.z/r)*(1-smooth(d,.22,.394));
          const radial=1+load*smooth(d,.026,.078)*(.0017+.38*p.fold)/r;
          const slip=.016*load*smooth(d,.025,.163);
          gathered.push(p.x*radial,p.y+slip,p.z*radial);
        } else gathered.push(p.x,p.y,p.z);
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
  function sleeve(side) {
    const first=pos.length;
    dressArm(strip,side,low);
    sleeves.push([first,pos.length]);
  }
  function sewNormals(g) {
    g.computeVertexNormals();
    const n=g.attributes.normal, a=vec(), b=vec();
    for (const [i,j] of seams) {
      a.fromBufferAttribute(n,i).add(b.fromBufferAttribute(n,j)).normalize();
      n.setXYZ(i,a.x,a.y,a.z); n.setXYZ(j,a.x,a.y,a.z);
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
    sewNormals(g);
    // The sleeves share no vertices. Bake both fully gathered at once,
    // then split the deltas so each arm can respond independently before
    // skinning. Leave the glove, wrist bridge and bind pose untouched.
    const pressed=new THREE.BufferGeometry();
    pressed.setIndex(g.index);
    pressed.setAttribute('position',new THREE.Float32BufferAttribute(gathered,3));
    sewNormals(pressed);
    g.morphTargetsRelative=true;
    for (const attr of ['position','normal']) {
      const a=g.attributes[attr].array, b=pressed.attributes[attr].array;
      g.morphAttributes[attr]=sleeves.map(([first,end],i)=>{
        const delta=new THREE.BufferAttribute(new Float32Array(a.length),3);
        for (let j=first;j<end;j++) delta.array[j]=b[j]-a[j];
        delta.name=i===0 ? 'leftSleeve' : 'rightSleeve';
        return delta;
      });
    }
    const mesh = new THREE.SkinnedMesh(g,materials);
    mesh.name='Field jacket and gloves';
    mesh.frustumCulled=false;
    return mesh;
  }
  return {strip,sleeve,finish};
}

// The profile is measured along the limb. Interpolate between successive
// rings to round the compressed edge of each hem and padded panel.
function profile(points,t) {
  const f=t*(points.length-1), i=Math.min(Math.floor(f),points.length-2);
  return points[i].map((v,k)=>mix(v,points[i+1][k],f-i));
}

function dressArm(strip,side,low) {
  const {fore,hand,sign}=side;
  const steps=low ? 28 : 52;
  const seamAt=d=>(sign<0 ? .405 : .095)-sign*.043*sin(9*d);
  // Each compressed ridge has a narrower valley on one side. Offset the
  // peaks around the arm to let the folds converge and die out at the seam.
  // Distance, bias, angle of peak, half-width, height.
  const folds=[
    [.058, .011,3.7,.011,.0051], [.084,-.018,3.3,.013,.0067],
    [.116, .030,2.9,.018,.0082], [.153, .033,3.8,.014,.0053],
    [.194,-.044,3.6,.023,.0083], [.247, .034,4.1,.018,.0071],
    [.284,-.018,2.7,.018,.0067], [.328, .020,4.4,.02,.0056],
  ];
  function jacket(u,d) {
    const a=u*TAU, c=cos(a), s=sin(a);
    const loose=smooth(d,.041,.070);
    let r=mix(.044,.050,loose)+.018*smooth(d,.042,.18)+.0017*sin(3*a+17*d)+.0015*cos(5*a-22*d);
    let shade=1, fold=0;
    for (const [y,skew,phi,width,depth] of folds) {
      const t=(d-y-skew*sin(a-phi)-.004*cos(3*a+phi+5*d))/width;
      const strength=.29+.71*bell(1.4*sin(a-phi));
      const ridge=bell(t), crease=bell(1.8*t+1.86);
      fold+=depth*strength*(ridge-.69*crease)*loose;
      shade*=1+strength*(.23*ridge-.54*crease);
    }
    // Short gathers where the sleeve is eased into the cuff.
    const gather=sin(11*a+31*d+1.5*cos(39*d))*bell((d-.070)/.039);
    fold+=.0019*gather;
    r+=fold+.0011*sin(6*a-49*d+1.5*cos(47*d));
    const hem=wrap(u-seamAt(d));
    const ridge=bell(hem/.012)+bell((.5-Math.abs(hem))/.012);
    r+=.00125*ridge;
    shade*=1+.15*gather-.33*bell((Math.abs(hem)-.014)/.008);
    const tension=.977+.023*cos(7*a+31*d);
    const dust=1+.148*sin(8*a+sin(58*d))*sin(83*d)+.067*cos(4*a-41*d);
    return { x:c*r*tension, y:-d, z:s*r*.94, u:u*2, v:-d*5.5, color:0x464957,
      ao:shade*dust*(1-.62*bell((d-.045)/.014)), bone:fore,fold };
  }
  // Spend more rings on the compressed portion closest to the wrist.
  strip(0,steps,low?56:112,(u,v)=>jacket(u,.037+(1-v)*(.363-.164*v)));
  // Turn the overlapping allowance under the long seam. Its bound edge
  // rolls into shadow beside the stitch, then flattens under the cuff.
  if (!low) strip(0,5,110,(u,v)=>{
    const d=.254-.205*v;
    const p=jacket(seamAt(d)+(u-.5)*.041,d);
    const t=smooth(v,0,.044)*(1-smooth(v,.96,1));
    const lift=1+t*(.021+.009*cos(4*PI*u+.73))-.042*bell((u-.015)/.12)-.043*bell((u-.985)/.12);
    p.x*=lift; p.z*=lift;
    p.color=0x4a4c59;
    p.ao*=.57+.49*sin(PI*u);
    return p;
  },false);
  // Double-stitched inseam, set into the folded cloth.
  for(const offset of [-.008,.008]) {
    strip(0,2,low?84:172,(u,v)=>{
      const d=.256-.204*v;
      const p=jacket(seamAt(d)+offset+(u-.5)*.003,d);
      const lift=1.006+(low ? .013 : .036)*sin(u*PI);
      p.x*=lift; p.z*=lift;
      p.color=0x76766f;
      p.ao*=.66+.52*cos(TAU*v*42);
      return p;
    },false);
  }
  const cuff=[
    [.051,.035,.30],[.051,.049,.54],[.050,.051,1.22],[.048,.052,1.42],
    [.047,.051,.52],[.045,.0518,1.1],[.043,.0504,.76],[.042,.0508,1.04],
    [.030,.048,.98],[.023,.046,.91],[.021,.0457,1.10],[.020,.045,.59],
    [.019,.0457,1.29],[.017,.045,.92],[.016,.042,.62],[.020,.028,.28],
  ];
  function band(u,v) {
    const [d,r,ao]=profile(cuff,v), a=u*TAU;
    const radius=r+.0017*sin(a*4+.45+d*12)+.00081*cos(a*9+d*41);
    const rub=bell((d-.044)/.005)*(.13+.12*cos(5*a)+.08*sin(11*a));
    return { x:radius*cos(a), y:-d+.003*sin(a*2+.6)+.001*cos(a*5), z:radius*sin(a)*.90,
      u:u*2,v:-d*6, color:0x404352, ao:ao*(1+rub), bone:fore,next:hand,blend:.16*(1-smooth(d,.01,.044)),fold:0 };
  }
  strip(0,steps,cuff.length-1,band);
  // Raised ribbing around the folded edge, bound to the same wrist weights.
  if(!low) strip(0,steps*2,2,(u,v)=>{
    const p=band(u,(8.1+1.3*v)/(cuff.length-1));
    const scale=1.006+.013*sin(PI*v);
    p.x*=scale; p.z*=scale;
    p.ao*=.79+.23*cos(48*TAU*u);
    p.color=0x555463;
    return p;
  });
  if(!low) strip(0,steps*4,2,(u,v)=>{
    const p=band(u,(5.95+.38*v)/(cuff.length-1)), lift=1.005+.009*sin(PI*v);
    p.x*=lift; p.z*=lift;
    p.color=0x999182;
    p.ao*=.72+.54*cos(TAU*u*64);
    return p;
  });
  // Blend the bridge into the wristband, then taper before the palm creases.
  // This keeps the skin inside the leather even when the wrist flexes.
  strip(2,steps,9,(u,v)=>{
    const a=u*TAU, y=mix(-.036,.027,v);
    const r=.0335+.004*bell((y+.029)/.026)+.0007*cos(4*a+.37)-.009*smooth(y,-.001,.019);
    return {x:cos(a)*r,y,z:sin(a)*r*.83,u,v,color:0xb27d60,
      ao:.12+.51*bell((y+.005)/.010),bone:fore,next:hand,blend:smooth(y,-.026,.023)};
  });
}

function glove(strip,side,low) {
  const {fore,hand,sign,digits}=side;
  const steps=low ? 26 : 44;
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
    const crease=bell((y-.034-.008*cos(2*a))/.004);
    const ridge=.0017*cos(6*a+y*91)*bell((y-.031)/.02)-.0013*crease;
    const x=round(c)*(w+ridge)+sign*.004*thenar;
    const backing=smooth(-s,.32,.57)*smooth(y,.018,.027)*(1-smooth(y,.073,.085));
    const z=round(s)*(h+ridge)+.010*thenar-knuckles*(.002+.002*cos(302*x+PI))-.0025*backing;
    return {x,y:y+sign*x*.12*smooth(y,.042,.09),z,u:u*3,v:y*11,
      color:0x393330,ao:shade*(.84+.13*cos(5*a+2*y)-.34*crease+.21*knuckles-.19*backing),bone:hand};
  });
  const strap=[
    [-.007,.029,.36],[-.006,.0385,.75],[-.005,.0396,1.3],[-.003,.039,.5],
    [-.002,.0398,1.12],[.001,.040,.8],[.005,.0405,1],[.011,.041,1.06],
    [.013,.041,.68],[.015,.0415,1.37],[.017,.040,.86],[.019,.035,.46],
  ];
  function binding(u,v) {
    const [y,r,shade]=profile(strap,v), a=u*TAU;
    const radius=r+.0009*cos(6*a+y*77);
    return {x:radius*cos(a),y:y+.0027*sin(3*a),z:radius*.85*sin(a),u:u*3,v:y*13,
      color:0x383731,ao:shade*(.94+.13*cos(18*a)),bone:fore,next:hand,blend:smooth(y,-.032,.018)};
  }
  strip(0,steps,strap.length-1,binding);
  if(!low) for(const row of [4.4,7.2]){
    strip(0,steps*2,1,(u,v)=>{
      const p=binding(u,(row+.38*v)/(strap.length-1));
      p.x*=1.012;p.z*=1.012;
      p.color=0x968b75;
      p.ao*=.69+.42*cos(35*TAU*u);
      return p;
    });
  }
  // Overlapping end of the wrist tab, with a turned and topstitched edge.
  strip(1,low?12:24,8,(u,v)=>{
    const p=binding((sign<0 ? .36 : -.15)+.29*u+.018*v,(1.3+7.9*v)/(strap.length-1));
    const edge=Math.min(u,1-u,v,1-v);
    const lift=1+.069*smooth(edge,0,.095);
    p.x*=lift; p.z*=lift;
    p.color=0x48443a;
    p.ao*=edge<.01 ? .32 : edge<.13 ? 1.22+.46*cos(TAU*u*11) : .86;
    return p;
  },false);
  // Flexible panels over the metacarpals, with a rolled edge.
  for (let i=0;i<4;i++) {
    const d=digits[i];
    strip(1,low?10:14,low?12:18,(u,v)=>{
      const a=u*TAU;
      const joint=bell((v-.61)/.059), pad=bell((v-.79)/.14);
      const r=Math.pow(Math.max(0,sin(PI*v)),.29)*(1-.28*joint+.09*pad);
      const edge=bell((sin(a)+.55)/.21);
      const x=d.x*(.71+.29*v);
      return {x:x+cos(a)*.0096*r, y:.024+(.062+.13*d.x*sign)*v,
        z:-.0235+.004*(x/.035)**2+sin(a)*(.0074+.001*edge)*r, u,v,
        color:0x433e37,ao:(.48+.53*r+.28*pad-.35*joint)*(1+.33*edge),bone:hand};
    });
  }
  for(const d of digits) {
    const [a,b,c]=d.lengths;
    const thumb=d.name==='Thumb';
    const rings=[
      [-.011,.77,.48],[-.006,1,.79],[0,1.02,.94],[.005,1,1],
      [a*.59,.96,.95],[a-.006,.94,.89],[a-.003,.94,.54],[a,1.06,1.12],
      [a+.004,1.01,.99],[a+b*.44,.93,.93],[a+b-.004,.91,.60],[a+b,.98,1.12],
      [a+b+.004,.93,.94],[a+b+c*.57,.88,.99],[a+b+c*.81,.75,1],
      [a+b+c*.94,.49,.95],[a+b+c,0,.7],
    ];
    function finger(u,v) {
      const [y,scale,shade]=profile(rings,v);
      const a0=TAU*u, cs=cos(a0), sn=sin(a0);
      // A turned leather gusset runs up each side of the finger. Its welt
      // curves around the fingertip, leaving a reinforced panel on the back.
      const side=sn-.69+.24*smooth(y,a+b,a+b+c);
      const seam=bell(side/.11), groove=bell((side+.15)/.105);
      const pad=Math.max(-sn,0)*bell((y-a)/.009);
      const flex=bell((y-a-.002*cs)/.009)*sin(713*y+1.7*cs);
      const r=d.radius*scale*(1+.058*seam-.032*groove+.052*pad+.018*sin(a0*5+95*y)+.021*flex);
      const joint=y<a*.5 ? 0 : y<a+b*.5 ? 1 : 2;
      const pivot=[0,a,a+b][joint];
      return {
        x:d.x+cs*r, y:d.y+y, z:d.z+sn*r*1.04,
        u:u,v:y*12, color:side>0?0x262427:0x322f2e,
        ao:shade*(.97+.25*pad+.60*seam-.45*groove-.08*cos(a0*4)+.19*flex), bone:joint?d.joints[joint-1]:hand,
        next:d.joints[joint], blend:smooth(y,pivot-.008,pivot+.007)
      };
    }
    strip(1,thumb ? (low?16:28) : (low?12:20),(rings.length-1)*(thumb?2:1),finger);
    if(thumb) strip(1,2,low?42:84,(u,v)=>{
      const angle=.119-.038*smooth(v,.72,.98);
      const p=finger((sign<0 ? .5-angle : angle)+(u-.5)*.007,.09+.86*v);
      const lift=1+.024*sin(u*PI);
      p.x=d.x+(p.x-d.x)*lift; p.z=d.z+(p.z-d.z)*lift;
      p.color=0x59534a;
      p.ao=.69+.51*cos(TAU*21*v);
      return p;
    },false);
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
  const {strip,sleeve,finish}=tailor(low), bones=[], sides={};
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
    sleeve(side);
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
    mesh.morphTargetInfluences.fill(0);
  }
  function orient(y,z) {
    across.crossVectors(y,z).normalize();
    normal.crossVectors(across,y);
    return rotation.setFromRotationMatrix(frame.makeBasis(across,y,normal));
  }
  function pose(config,fit,aim,time=0,motion) {
    // Capture the actual current pose, including any unfinished transition.
    if (lastPose && lastPose!==config) {
      blendStart=time;
      for (let i=0;i<bones.length;i++) {
        previous[i].position.copy(bones[i].position);
        previous[i].rotation.copy(bones[i].quaternion);
      }
    }
    lastPose=config;
    const {breath=sin(1.72*time)*(1-aim),swing=0,pump=0,low=0,sprint=0,
      air=0,drop=0,contact=0,turn=0,reachOut=0,returnBeat=0,exchange=0,sweep=0,relax=0,wrist=0,followThrough=0}=motion ?? {};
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
      const free=key==='l'?reachOut:0;
      const loose=key==='l'?relax:0;
      const arc=key==='l'?sweep:0;
      fore.position.x-=.073*free+.066*arc;
      fore.position.y-=.365*free+.025*arc;
      fore.position.z+=.19*free-.037*arc;
      elbow.fromArray(target.elbow);
      if(target.elbowAim) elbow.lerp(offset.fromArray(target.elbowAim),aim);
      // The shoulders counter-rotate as the wrists move across the view.
      // Solve the forearms in local space so the palm anchors never slide.
      elbow.y-=.17*loose+.018*followThrough+.012*arc+.037*returnBeat+.08*exchange;
      elbow.x+=sign*(.04*exchange+.019*returnBeat+.012*turn);
      const travel=.79*sign*swing+.46*pump;
      elbow.x+=sign*(.006*breath-.038*low-.044*sprint+.026*air-.033*contact)
        + .019*travel-.028*turn;
      elbow.y+=.008*breath+.023*travel-.036*low+.044*drop+.033*air-.042*contact;
      elbow.z+=.026*sign*followThrough+.026*travel+.038*low-.035*sprint+.024*contact;
      if (motion) elbow.sub(motion.shift).applyQuaternion(motion.inverse);
      offset.subVectors(fore.position,elbow).normalize();
      fore.quaternion.copy(orient(offset,palm));
      hand.quaternion.copy(fore.quaternion).invert().multiply(orient(along,palm));
      if(key==='l'){
        hand.rotateZ(-.37*wrist+.11*arc);
        hand.rotateX(.22*wrist-.08*arc);
      }
      const tension=.25*loose+.06*free+.18*returnBeat+.23*exchange+.15*low+.39*sprint+.102*air+.58*contact+.17*Math.abs(drop);
      mesh.morphTargetInfluences[sign<0?0:1]=THREE.MathUtils.clamp(
        .16+.056*breath+tension+.12*travel+sign*.07*turn,0,1);
      const shape=fit.grips[target.shape];
      for(const d of side.digits) {
        const [base,mid,tip]=d.joints;
        // Small changes at successive knuckles mostly cancel at the tip.
        const flex=.052*tension+.007*travel+.011*breath
          + (1-aim)*.006*sin(1.72*time+54*d.x);
        if(d.name==='Thumb') {
          bones[base].rotation.set(wide ? .80 : .19,sign*.36,-sign*(shape.thumb[0]+(wide ? .34 : 0)),'ZXY');
          bones[mid].rotation.set((wide ? .07 : .35)+shape.thumb[1]+.35*flex,0,sign*.57);
          bones[tip].rotation.set(.17-.22*flex,0,sign*.42);
        } else {
          const curve=shape[d.name] || shape.rest;
          const phaseOffset=d.x*48+arc;
          const settle=(d.name==='Index' ? .3*flex : flex)-loose*(.24+.09*sin(phaseOffset));
          bones[base].rotation.set(curve[0]+settle,0,d.x*1.2);
          bones[mid].rotation.x=curve[1]-.84*settle;
          bones[tip].rotation.x=curve[2]-.32*settle;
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

export { createViewMotion } from './view-motion.js';
