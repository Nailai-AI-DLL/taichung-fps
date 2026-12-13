import * as THREE from '../vendor/three.module.min.js';
import { mulberry32 } from './core.js';
import { groundGLSL } from './irradiance.js';
import { windGLSL } from './breeze.js';
import { canopyGLSL } from './canopy.js';
import { bounceGLSL } from './bounce.js';

const profiles = {
  low:    { radius: 4, leaves: 4, scraps: 0, grit: 2, chips: 0 },
  medium: { radius: 5, leaves: 5, scraps: 2, grit: 3, chips: 1 },
  high:   { radius: 6, leaves: 6, scraps: 3, grit: 4, chips: 2 },
};
const lawn = .06, step = 2;
const ochres = [0xb57c4c, 0xce9d61, 0x9f623f, 0xd9b170, 0xad8053, 0x956145, 0xc78e4c];
const tau = Math.PI * 2;

// A dry blade can peel up around a stalk caught in the grass. The leading
// edge lifts on a passing gust, then rocks back into contact. Use the same
// world-space phase for the whole blade and its shadow, even on cell reuse.
const peelGLSL = `
  float peelAngle(vec2 centre, float pulse, float freedom) {
    float flutter = sin(dot(centre,vec2(6.8,-4.3))-leafTime*4.75);
    return freedom*(.18*pulse + smoothstep(.57,1.,pulse)*(.42+.39*flutter));
  }
  vec3 peel(vec3 p, vec2 axis, vec2 cs) {
    float along = dot(p.xz,axis);
    p.xz += axis*(along*(cs.x-1.)-p.y*cs.y);
    p.y = p.y*cs.x+along*cs.y;
    return p;
  }
`;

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
function scatter(map, field, profile, cx, cz, moving) {
  const rng = mulberry32(Math.imul(cx,73856093) ^ Math.imul(cz,19349663) ^ 14148);
  const pos = [], uv = [], rgb = [], index = [], contacts = [], surface = [], hinge = [];
  const color = new THREE.Color(), matrix = new THREE.Matrix4(), size = new THREE.Vector3();
  const centerX = step*cx, centerZ = step*cz;
  let canopy = 0;
  for (const tree of map.trees) {
    const d2 = (centerX-tree.x)**2 + (centerZ-tree.z)**2;
    canopy = Math.max(canopy, 1 - d2/(25*tree.s*tree.s));
  }
  let x, z, c, s, wet, wear, cover, light, damp;
  function place(dx, dz) {
    x = centerX + dx; z = centerZ + dz;
    if (!map.lawns.some(b=>x>b.x0+.51 && x<b.x1-.51 && z>b.z0+.51 && z<b.z1-.51)) return false;
    const pond = map.pond;
    if (pond && ((x-pond.x)/(1.5*pond.r))**2+((z-pond.z)/pond.r)**2 < 1.025) return false;
    ({ wet, wear, cover, light } = field.turf?.at(x,z) ?? {wet:field.at(x,z)});
    if (wet>=.65) return false;
    damp = THREE.MathUtils.smoothstep(wet,.455,.64);
    wear ??= 0; cover ??= .5; light ??= .5;
    return true;
  }
  let reach, freedom;
  function start(angle, length, width, hue, stem=0) {
    c = Math.cos(angle); s = Math.sin(angle);
    color.setHex(hue).multiplyScalar((.96+.64*light)*(1-.46*damp));
    reach = stem*length;
    // A tip facing the wind catches the most air. Soggy or compacted
    // leaves cling to the ground. Twigs and gravel have no hinge.
    freedom = moving && stem ? (1-damp)**2 * (1-wear) *
      (.13+.87*THREE.MathUtils.smoothstep(-.94*c-.34*s,-.28,.96)) : 0;
    // The horizontal plane has zero local Y. Carry its matching response
    // in the otherwise unused Y scale without a second instance buffer.
    matrix.makeRotationY(-angle).scale(size.set(length*1.5,1+freedom,width*1.7));
    matrix.setPosition(x,lawn+.001,z);
    matrix.toArray(contacts, contacts.length);
  }
  function point(dx,y,dz,shade,u=.44,v=.67) {
    pos.push(x+c*dx-s*dz,lawn+y,z+s*dx+c*dz);
    uv.push(u,v);
    rgb.push(color.r*shade,color.g*shade,color.b*shade);
    surface.push(0,damp,freedom);
    if (moving) hinge.push(x,z,c*reach,s*reach);
    return pos.length/3-1;
  }
  function quad(a,b,c,d) { index.push(a,b,c,a,c,d); }
  function join(a,b) {
    quad(a,a+1,b+1,b);
    quad(a+1,a+2,b+2,b+1);
  }

  // Windblown fragments catch where short grass meets exposed wet soil.
  // Pick a local pocket, but leave a proportion scattered across the cell.
  const drift = rng()*tau;
  let clusterX=0, clusterZ=0, best=-1;
  for (let i=0;i<4;i++) {
    const dx=(rng()-.5)*1.54, dz=(rng()-.5)*1.54;
    if (!place(dx,dz)) continue;
    const score = .7*rng()+.66*damp-Math.abs(cover-.27)-.5*Math.abs(wear-.45);
    if (score>best) { best=score; clusterX=dx; clusterZ=dz; }
  }
  const count = Math.min(profile.leaves, Math.floor(3.8+rng()*3.2+2.3*canopy));
  for (let i=0; i<count; i++) {
    const grouped = i<2;
    const dx = grouped ? clusterX+(rng()-.5)*.46 : rng()*2-1;
    const dz = grouped ? clusterZ+(rng()-.5)*.46 : rng()*2-1;
    if (!place(dx,dz) || rng()<.21*wear) continue;
    const length = .105+.102*rng(), width = length*(.33+.26*rng());
    const curl = (.02+.027*rng()+.053*cover)*(1-.52*wear)*(1-.65*damp);
    start(drift+(rng()-.5)*(grouped ? 2.7 : tau),length,width,ochres[Math.floor(rng()*ochres.length)],.62);
    // Desiccated leaves bleach towards straw. A missing lobe interrupts
    // the outline without introducing individual alpha-tested edges.
    const bleach = rng()**3*(1-.72*damp);
    color.g *= 1+.37*bleach;
    color.b *= 1+.62*bleach;
    const tear = rng()<.56 ? Math.floor(rng()*6) : -1;
    const root = point(-length*.45,.004,0,.68,0,.5);
    const twist = (rng()-.5)*.24;
    let previous;
    for (let j=0; j<3; j++) {
      const t = .21+.27*j, along = (t-.45)*length;
      const half = width*(j===1 ? .5 : .32+.1*rng());
      const bend = curl*(j===0 ? .31 : j===1 ? .62 : .48);
      const ridge = twist*width*(t-.5);
      const left = point(along,bend+curl*(.14+.36*rng()),ridge-half*(tear===2*j ? .36 : 1),.74+.41*rng(),t,0);
      point(along,bend,ridge,1.33,t,.5);
      point(along,bend+curl*(.08+.53*rng()),ridge+half*(tear===2*j+1 ? .28 : 1),.62+.43*rng(),t,1);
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

  // Small torn pieces and curled strips of leaf blade gather in the same
  // pocket. One end touches the ground and the split edge catches light.
  for (let i=0;i<profile.scraps;i++) {
    const dx = i===0 ? clusterX : rng()*1.86-.93;
    const dz = i===0 ? clusterZ : rng()*1.86-.93;
    if (!place(dx,dz)) continue;
    const len=.052+rng()*.088, w=len*(.15+.24*rng());
    const h=(.012+.024*rng()+.035*cover)*(1-.66*damp)*(1-.56*wear);
    start(drift+rng()*tau,len,w,rng()<.46 ? 0xd6b17a : 0x935234,.52);
    const a=point(-.52*len,.002,0,.61,.28,.5);
    point(-.12*len,h,-.45*w,.98,.5,.16);
    point(-.19*len,h*.63,.49*w,1.32,.46,.89);
    point(.35*len,h*.25,-.57*w,.72,.84,.07);
    point(.48*len,h*.41,.19*w,1.16,.91,.64);
    index.push(a,a+2,a+1);
    quad(a+1,a+2,a+4,a+3);
  }
  const leafVertices=pos.length/3;
  // Forked bark strips and broken twigs collect preferentially under trees.
  if (rng()<.72+.27*canopy && place(rng()*1.6-.8,rng()*1.6-.8)) {
    const length = .16+.29*rng(), r = .005+.006*rng(), bend = (rng()-.5)*.078;
    start(rng()*tau,length,.055, rng()<.45 ? 0x966342 : 0x664938);
    function section(t,h,w,d) {
      const a = point(t*length,h,d-w,.46,t+.5,.09);
      point(t*length,h+1.52*w,d,t===.5 ? 2.48 : 1.53,t+.5,.46);
      point(t*length,h,d+w,.63,t+.5,.85);
      return a;
    }
    const base = section(-.5,.001,r,0);
    const fork = section(.01,.008+cover*.037,r*.79,bend);
    join(base,fork);
    join(fork,section(.5,.002,r*.46,bend*.76));
    join(fork,section(.31,.005,r*.21,bend+(bend>0 ? .062 : -.062)));
  }

  // Coarse grit collects in shallow ruts. Give each stone a broken ridge
  // between two peaks and a skirt below the soil to hide the open base.
  for (let i=0; i<profile.grit; i++) {
    if (!place(clusterX+(rng()-.5)*.45,clusterZ+(rng()-.5)*.42)) continue;
    if (rng()>.22+wear*.66+.46*damp) continue;
    const r = (.023+.03*rng())*(i ? .67 : 1);
    const h = r*(.55+.32*rng())*(1-.36*damp);
    start(rng()*tau,2*r,1.6*r,rng()<.5 ? 0x705347 : 0xb6a690);
    const a = point(-.44*r,h*.81,.07*r,1.33,.24,.22);
    point(.28*r,h,-.09*r,1.61,.64,.35);
    for (let j=0; j<6; j++) {
      const angle = (j+.5)*tau/6, d = r*(.81+.36*rng());
      point(d*Math.cos(angle),-.003,d*.8*Math.sin(angle),.21+.26*rng(),.19*j,.93);
      index.push(a+(j===0||j>=4?1:0),a+2+(j+1)%6,a+2+j);
    }
    index.push(a,a+3,a+1,a,a+1,a+6);
  }
  // Scatter smaller angular chips out from the washed gravel. They
  // protrude only a few mm and stay buried on undisturbed turf.
  for (let i=0;i<profile.chips;i++) {
    if (!place(clusterX+(rng()-.5)*.61,clusterZ+(rng()-.5)*.57)) continue;
    if (wear+damp*.4<.42 || cover>.55) continue;
    const r=.009+.01*rng(), h=r*(.55-.24*damp);
    start(rng()*tau,2*r,1.6*r,rng()<.5 ? 0xb69672 : 0x846f5c);
    const a=point(-.18*r,h,.21*r,1.45,.37,.58);
    point(-r,-.001,-.68*r,.41);
    point(.99*r,-.001,-.32*r,.66);
    point(.16*r,-.001,.97*r,.23);
    index.push(a,a+2,a+1,a,a+3,a+2,a,a+1,a+3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  for(let i=0;i<leafVertices;i++) surface[3*i] = Math.max(0,pos[i*3+1]-lawn-.005);
  geo.setAttribute('surface',new THREE.Float32BufferAttribute(surface,3));
  if (moving) geo.setAttribute('hinge',new THREE.Float32BufferAttribute(hinge,4));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return {geo, contacts:new Float32Array(contacts)};
}

export function buildLitter(scene, MAP, field, quality='medium', groundLight, canopy, bounceLight) {
  const profile = profiles[quality], radius = profile.radius;
  const map = { lawns:MAP.blocks.filter(b=>b.green), trees:MAP.trees, pond:MAP.decos.find(d=>d.type==='pond') };
  const material = new THREE.MeshLambertMaterial({vertexColors:true, map:detailMap(false), side:THREE.DoubleSide});
  const shadow = new THREE.MeshBasicMaterial({map:detailMap(true), transparent:true, depthWrite:false});
  // Sink distant fragments into the grass before their cell is recycled.
  // Reserve a half-cell diagonal for each of the camera and object offsets.
  const end = radius*step-3.4;
  const fade = {value:end}, clock={value:0}, moving = quality!=='low';
  for (const mat of [material,shadow]) mat.onBeforeCompile = shader => {
    shader.uniforms.litterEnd = fade;
    const shade = mat===shadow;
    const lighting = !shade && groundLight;
    const glints = !shade && moving;
    if(!shade || moving) shader.uniforms.leafTime = clock;
    if (lighting) shader.uniforms.groundLight = groundLight;
    if (!shade && canopy) Object.assign(shader.uniforms,canopy.uniforms);
    if (!shade && bounceLight) shader.uniforms.bounceLight=bounceLight;
    shader.vertexShader = (lighting ? groundGLSL : '') + (!shade && canopy ? canopyGLSL : '') +
      (!shade && bounceLight ? bounceGLSL : '') +
      (glints ? 'varying float film;\n' : '') +
      (shade && !moving ? '' : windGLSL+'uniform float leafTime;\n')+
      (moving ? peelGLSL : '')+
      (shade ? '' : 'attribute vec3 surface;\n')+
      (!shade && moving ? 'attribute vec4 hinge;\n' : '')+
      'uniform float litterEnd;\n' + shader.vertexShader
      .replace('#include <beginnormal_vertex>', `
        #include <beginnormal_vertex>
        ${!shade && moving ? `
          float pulse = gustAt(hinge.xy,leafTime);
          float angle = peelAngle(hinge.xy,pulse,surface.z);
          vec2 cs = vec2(cos(angle),sin(angle));
          vec2 axis = hinge.zw/max(length(hinge.zw),.001);
          objectNormal = peel(objectNormal,axis,cs);
        ` : ''}
      `)
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vec2 anchor = ${shade ? 'instanceMatrix[3].xz' : 'position.xz'};
        ${moving && shade ? `
          float angle = peelAngle(anchor,gustAt(anchor,leafTime),instanceMatrix[1].y-1.);
          transformed.x = (transformed.x+.4)*cos(angle)-.4;
        ` : ''}
        ${shade ? '' : `
          ${moving ? `
            vec2 base = hinge.xy-hinge.zw;
            vec3 pivot = vec3(base.x,${lawn},base.y);
            transformed = pivot + peel(transformed-pivot,axis,cs);
          ` : 'float pulse = gustAt(anchor,leafTime);'}
          float roll = pulse * sin(dot(anchor,vec2(3.8,2.4))-leafTime*6.1);
          transformed += vec3(.21*pulse,.31*roll,.07*pulse)*surface.x*(1.-surface.y);
        `}
        float dist = length(cameraPosition.xz-anchor);
        float away = smoothstep(.76*litterEnd,litterEnd,dist);
        ${shade ? 'transformed.xz *= 1.-away;' : 'transformed.y = mix(transformed.y,.053,away);'}
        ${lighting ? 'vColor.rgb = litSurface(vColor.rgb,vColor.rgb,illumination(anchor));' : ''}
        ${!shade && bounceLight ? 'vColor.rgb *= 1.+lateralBounce(anchor);' : ''}
        ${!shade && canopy ? `
          vec2 beam=parkSun(anchor,dist);
          vColor.rgb *= 1.-vec3(.15,.11,.06)*beam.x+vec3(.93,.57,.17)*beam.y;
        ` : ''}
        ${glints ? 'film = surface.y*(1.-smoothstep(3.,litterEnd,dist));' : ''}
      `);
    // A thin film of rain gives a broad, cool reflection as a surface
    // turns away from the eye. Avoid point highlights on tiny pebbles.
    if (glints) shader.fragmentShader='varying float film;\n'+shader.fragmentShader
      .replace('#include <opaque_fragment>', `
        float grazing = 1.-abs(dot(normal,normalize(vViewPosition)));
        outgoingLight += film*grazing*grazing*(vec3(.033,.039,.052)+.6*reflectedLight.directDiffuse);
        #include <opaque_fragment>
      `);
  };

  // Two persistent draw calls. Each shape has at most one triangle per
  // vertex except the stones (eight each). A full HIGH cell has at most
  // 157 vertices, 143 triangles and 16 two-triangle contacts.
  const offsets = [];
  for (let i=-radius;i<=radius;i++) for (let j=-radius;j<=radius;j++) {
    if (i*i+j*j<=radius*radius) offsets.push([i,j]);
  }
  const capacity = offsets.length*(15*profile.leaves+5*profile.scraps+12+8*profile.grit+4*profile.chips);
  const geometry = new THREE.BufferGeometry();
  const layout = {position:3,normal:3,color:3,uv:2,surface:3};
  if (moving) layout.hinge=4;
  for (const [name,dim] of Object.entries(layout)) {
    const attr = new THREE.BufferAttribute(new Float32Array(dim*capacity),dim);
    geometry.setAttribute(name,attr.setUsage(THREE.DynamicDrawUsage));
  }
  geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(3*capacity),1).setUsage(THREE.DynamicDrawUsage));
  const mesh = new THREE.Mesh(geometry, material);
  const contacts = new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),
    shadow,offsets.length*(profile.leaves+profile.scraps+profile.grit+profile.chips+1));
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
      const cell = cells.get(key) ?? scatter(map,field,profile,cx,cz,moving);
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
