import * as THREE from '../vendor/three.module.min.js';
import { mulberry32 } from './core.js';
import { groundGLSL } from './irradiance.js';
import { windGLSL } from './breeze.js';

const profiles = {
  low:    { radius: 4, leaves: 4, grit: 2 },
  medium: { radius: 5, leaves: 5, grit: 3 },
  high:   { radius: 6, leaves: 6, grit: 4 },
};
const lawn = .06, step = 2;
const ochres = [0xb57c4c, 0xce9d61, 0x9f623f, 0xd9b170, 0xad8053, 0x956145, 0xc78e4c];
const tau = Math.PI * 2;

// The same small texture supplies the leaf ribs and mottling on the bark.
// The silhouette is geometry, so thin leaf edges don't need alpha testing.
function detailMap(shadow) {
  const size = shadow ? 32 : 128, rng = mulberry32(817);
  const data = new Uint8ClampedArray(size*size*4);
  for (let j=0, k=0; j<size; j++) for (let i=0; i<size; i++, k+=4) {
    const u = (i+.5)/size, v = Math.abs((j+.5)/size-.5)*2;
    if (shadow) {
      data[k+3] = 125 * Math.max(0,1-(2*u-1)**2-v*v)**2;
    } else {
      const branch = (u-.19*v+.06*v*v)*8;
      const ribs = Math.max(0, 1-11*Math.abs(branch-Math.round(branch)));
      const c = 206 + (rng()-.5)*42 - (rng()<.025 ? 76 : 0) - 52*v**4;
      const vein = 40*ribs*(1-v) + 82*Math.max(0,1-23*v);
      data[k] = c+vein;
      data[k+1] = c+1.28*vein;
      data[k+2] = c+1.44*vein;
      data[k+3] = 255;
    }
  }
  const texture = new THREE.DataTexture(new Uint8Array(data.buffer),size,size);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// A cell is baked only on entry. Fold the leaf along its midrib, bend the
// open end back up from the soil, and let the stalk rest on the ground.
function scatter(map, field, profile, cx, cz) {
  const rng = mulberry32(Math.imul(cx,73856093) ^ Math.imul(cz,19349663) ^ 14148);
  const pos = [], uv = [], rgb = [], index = [], contacts = [];
  const color = new THREE.Color(), matrix = new THREE.Matrix4(), size = new THREE.Vector3();
  const centerX = step*cx, centerZ = step*cz;
  let canopy = 0;
  for (const tree of map.trees) {
    const d2 = (centerX-tree.x)**2 + (centerZ-tree.z)**2;
    canopy = Math.max(canopy, 1 - d2/(25*tree.s*tree.s));
  }
  let x, z, c, s, wet, wear, cover, light;
  function place(dx, dz) {
    x = centerX + dx; z = centerZ + dz;
    if (!map.lawns.some(b=>x>b.x0+.51 && x<b.x1-.51 && z>b.z0+.51 && z<b.z1-.51)) return false;
    const pond = map.pond;
    if (pond && ((x-pond.x)/(1.5*pond.r))**2+((z-pond.z)/pond.r)**2 < 1.025) return false;
    ({ wet, wear, cover, light } = field.turf?.at(x,z) ?? {wet:field.at(x,z)});
    if (wet>=.65) return false;
    wear ??= 0; cover ??= .5; light ??= .5;
    return true;
  }
  function start(angle, length, width, hue) {
    c = Math.cos(angle); s = Math.sin(angle);
    color.setHex(hue).multiplyScalar((.85+.47*light) * (1-.52*THREE.MathUtils.smoothstep(wet,.48,.65)));
    matrix.makeRotationY(-angle).scale(size.set(length*1.5,1,width*1.7));
    matrix.setPosition(x,lawn+.001,z);
    matrix.toArray(contacts, contacts.length);
  }
  function point(dx,y,dz,shade,u=.44,v=.67) {
    pos.push(x+c*dx-s*dz,lawn+y,z+s*dx+c*dz);
    uv.push(u,v);
    rgb.push(color.r*shade,color.g*shade,color.b*shade);
    return pos.length/3-1;
  }
  function quad(a,b,c,d) { index.push(a,b,c,a,c,d); }
  function join(a,b) {
    quad(a,a+1,b+1,b);
    quad(a+1,a+2,b+2,b+1);
  }

  const drift = rng()*tau, clusterX = rng()-.5, clusterZ = rng()-.5;
  const count = Math.min(profile.leaves, Math.floor(2.1+rng()*3.3+2.9*canopy));
  for (let i=0; i<count; i++) {
    const grouped = i<2;
    const dx = grouped ? clusterX+(rng()-.5)*.68 : rng()*2-1;
    const dz = grouped ? clusterZ+(rng()-.5)*.68 : rng()*2-1;
    if (!place(dx,dz) || rng()<.38*wear) continue;
    const length = .123+.063*rng(), width = length*(.37+.24*rng());
    const curl = (.018+.026*rng()+.039*cover)*(1-.59*wear)*(1-.47*THREE.MathUtils.smoothstep(wet,.52,.64));
    start(drift+(rng()-.5)*(grouped ? 2.7 : tau),length,width,ochres[Math.floor(rng()*ochres.length)]);
    const root = point(-length*.45,.004,0,.68,0,.5);
    const twist = (rng()-.5)*.24;
    let previous;
    for (let j=0; j<3; j++) {
      const t = .21+.27*j, along = (t-.45)*length;
      const half = width*(j===1 ? .5 : .32+.1*rng());
      const bend = curl*(j===0 ? .31 : j===1 ? .62 : .48);
      const ridge = twist*width*(t-.5);
      const left = point(along,bend+curl*(.14+.36*rng()),ridge-half,.74+.41*rng(),t,0);
      point(along,bend,ridge,1.33,t,.5);
      point(along,bend+curl*(.08+.53*rng()),ridge+half,.62+.43*rng(),t,1);
      if (j===0) index.push(root,left+1,left,root,left+2,left+1);
      else join(previous,left);
      previous=left;
    }
    const tip = point(length*.55,curl*(.16+.88*rng()),twist*width,.95,1,.5);
    index.push(previous,previous+1,tip,previous+1,previous+2,tip);
    const stem = point(-length*.62,.001,-.0013,.83);
    point(-length*.62,.001,.0013,.82);
    point(-length*.4,.009,.0017,1.22);
    point(-length*.4,.009,-.0017,1.22);
    quad(stem,stem+1,stem+2,stem+3);
  }

  const leafVertices=pos.length/3;
  // Forked bark strips and broken twigs collect preferentially under trees.
  if (rng()<.49+.43*canopy && place(rng()*1.6-.8,rng()*1.6-.8)) {
    const length = .17+.23*rng(), r = .004+.004*rng(), bend = (rng()-.5)*.089;
    start(rng()*tau,length,.046, rng()<.45 ? 0x855337 : 0x654638);
    function section(t,h,w,d) {
      const a = point(t*length,h,d-w,.46);
      point(t*length,h+1.52*w,d,1.6);
      point(t*length,h,d+w,.63);
      return a;
    }
    const base = section(-.5,.001,r,0);
    const fork = section(.01,.008+cover*.018,r*.79,bend);
    join(base,fork);
    join(fork,section(.5,.002,r*.46,bend*.76));
    join(fork,section(.31,.005,r*.21,bend+(bend>0 ? .062 : -.062)));
  }

  // Small clusters of half-buried stones, finer and darker on damp trails.
  const px=rng()*1.5-.75, pz=rng()*1.5-.75;
  for (let i=0; i<profile.grit; i++) {
    if (!place(px+(rng()-.5)*.41,pz+(rng()-.5)*.36)) continue;
    if (rng()>.31+wear*.65) continue;
    const r = (.013+.029*rng())*(i ? .69 : 1);
    const mud = wet>.53 || rng()<.48;
    start(rng()*tau,2*r,1.6*r,mud ? 0x674632 : 0x978878);
    const peak = point(-.13*r,r*(mud ? .49 : .83),.14*r,1.41);
    for (let j=0; j<5; j++) {
      const a = j*tau/5, d = r*(.75+.44*rng());
      point(d*Math.cos(a),-.002,d*.8*Math.sin(a),.22+.26*rng());
      index.push(peak,peak+1+(j+1)%5,peak+1+j);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  const lift = new Float32Array(pos.length/3);
  for(let i=0;i<leafVertices;i++) lift[i] = Math.max(0,pos[i*3+1]-lawn-.005);
  geo.setAttribute('lift',new THREE.BufferAttribute(lift,1));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return {geo, contacts:new Float32Array(contacts)};
}

export function buildLitter(scene, MAP, field, quality='medium', groundLight) {
  const profile = profiles[quality], radius = profile.radius;
  const map = { lawns:MAP.blocks.filter(b=>b.green), trees:MAP.trees, pond:MAP.decos.find(d=>d.type==='pond') };
  const material = new THREE.MeshLambertMaterial({vertexColors:true, map:detailMap(false), side:THREE.DoubleSide});
  const shadow = new THREE.MeshBasicMaterial({map:detailMap(true), transparent:true, depthWrite:false});
  // Sink distant fragments into the grass before their cell is recycled.
  // Reserve a half-cell diagonal for each of the camera and object offsets.
  const end = radius*step-3.4;
  const fade = {value:end}, clock={value:0};
  for (const mat of [material,shadow]) mat.onBeforeCompile = shader => {
    shader.uniforms.litterEnd = fade;
    const shade = mat===shadow;
    const lighting = !shade && groundLight;
    if(!shade) shader.uniforms.leafTime = clock;
    if (lighting) shader.uniforms.groundLight = groundLight;
    shader.vertexShader = (lighting ? groundGLSL : '') +
      (shade ? '' : windGLSL+'uniform float leafTime; attribute float lift;\n')+
      'uniform float litterEnd;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vec2 anchor = ${shade ? 'instanceMatrix[3].xz' : 'position.xz'};
        ${shade ? '' : `
          float pulse = gustAt(anchor,leafTime);
          float roll = pulse * sin(dot(anchor,vec2(3.8,2.4))-leafTime*6.1);
          transformed += vec3(.31*pulse,.42*roll,.09*pulse)*lift;
        `}
        float away = smoothstep(.76*litterEnd,litterEnd,length(cameraPosition.xz-anchor));
        ${shade ? 'transformed.xz *= 1.-away;' : 'transformed.y = mix(transformed.y,.053,away);'}
        ${lighting ? 'vColor.rgb = litSurface(vColor.rgb,vColor.rgb,illumination(anchor));' : ''}
      `);
  };

  // Two persistent draw calls. At most 113 cells, each with six 14-triangle
  // leaves, one fork, four pebbles and one soft contact per object.
  const offsets = [];
  for (let i=-radius;i<=radius;i++) for (let j=-radius;j<=radius;j++) {
    if (i*i+j*j<=radius*radius) offsets.push([i,j]);
  }
  const capacity = offsets.length*128;
  const geometry = new THREE.BufferGeometry();
  for (const name of ['position','normal','color','uv','lift']) {
    const dim = name==='uv' ? 2 : name==='lift' ? 1 : 3;
    const attr = new THREE.BufferAttribute(new Float32Array(dim*capacity),dim);
    geometry.setAttribute(name,attr.setUsage(THREE.DynamicDrawUsage));
  }
  geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(3*capacity),1).setUsage(THREE.DynamicDrawUsage));
  const mesh = new THREE.Mesh(geometry, material);
  const contacts = new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),
    shadow,offsets.length*(profile.leaves+profile.grit+1));
  contacts.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.receiveShadow = true;
  mesh.visible = contacts.visible = false;
  scene.add(mesh,contacts);

  let cells = new Map(), lastX = Infinity, lastZ = Infinity;
  return (camera,elapsed=0) => {
    clock.value=elapsed;
    const {x,z} = camera.position;
    if (Math.abs(x-lastX*step)<1.19 && Math.abs(z-lastZ*step)<1.19) return;
    lastX = Math.round(x/step); lastZ = Math.round(z/step);
    const next = new Map();
    let vertices=0, indices=0, count=0;
    for (const [i,j] of offsets) {
      const cx = lastX+i, cz = lastZ+j, key = cx+','+cz;
      if (!map.lawns.some(b=>cx*step>=b.x0-1 && cx*step<=b.x1+1 && cz*step>=b.z0-1 && cz*step<=b.z1+1)) continue;
      const cell = cells.get(key) ?? scatter(map,field,profile,cx,cz);
      next.set(key,cell);
      for (const [name,attr] of Object.entries(geometry.attributes)) {
        attr.array.set(cell.geo.attributes[name].array,vertices*attr.itemSize);
      }
      for (const k of cell.geo.index.array) geometry.index.array[indices++] = vertices+k;
      vertices += cell.geo.attributes.position.count;
      contacts.instanceMatrix.array.set(cell.contacts,count*16);
      count += cell.contacts.length/16;
    }
    cells = next;
    contacts.count = count;
    geometry.setDrawRange(0,indices);
    mesh.visible = contacts.visible = count>0;
    if (!count) return;
    for (const attr of Object.values(geometry.attributes)) attr.needsUpdate=true;
    geometry.index.needsUpdate = contacts.instanceMatrix.needsUpdate = true;
    const bounds = new THREE.Sphere(new THREE.Vector3(lastX*step,lawn,lastZ*step),radius*step+2);
    geometry.boundingSphere = contacts.boundingSphere = bounds;
  };
}
