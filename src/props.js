// Static, procedural meshes for the detailed world. Dimensions come from the
// gameplay map, never the other way around. Prototypes share a draw per finish.
import * as THREE from '../vendor/three.module.min.js';
import { receiveBounce } from './bounce.js';
import { mulberry32 } from './core.js';
import { fixtureGeometry, fixtureMaterial } from './fixtures.js';
import { Model } from './prop-model.js';
import { FINISH, streetFixture } from './street-fixtures.js';
import { vehicle, vehicleMaterials } from './vehicles.js';

const { sin, cos, PI, abs, max, min } = Math;
const sides = [-1, 1];
const color = (hex, gain = 1) => new THREE.Color(hex).multiplyScalar(gain);

function texture(size, sample, srgb = false) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0, k = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [r, g = r, b = r, a = 255] = sample(x / size, y / size, x, y);
      data[k++] = r; data[k++] = g; data[k++] = b; data[k++] = a;
    }
  }
  const t = new THREE.DataTexture(new Uint8Array(data.buffer), size, size);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

// A seamless, multi-scale dirt field shared by cloth, stone and painted metal.
// Keep broad rain stains visible even after the weave has mipmapped away.
function weathering(n) {
  const rand = mulberry32(2718), values = new Float32Array(n * n);
  for (let count = 4, weight = 1; count <= n; count *= 2, weight *= 0.76) {
    const grid = Float32Array.from({ length: count * count }, () => rand() - 0.5);
    const size = n / count;
    for (let y = 0; y < n; y++) {
      const v = y / size, iy = Math.floor(v), dv = v - iy;
      const a = iy * count, b = ((iy + 1) % count) * count;
      for (let x = 0; x < n; x++) {
        const u = x / size, i = Math.floor(u), j = (i + 1) % count, du = u - i;
        const top = grid[a + i] * (1 - du) + grid[a + j] * du;
        const bottom = grid[b + i] * (1 - du) + grid[b + j] * du;
        values[y * n + x] += (top * (1 - dv) + bottom * dv) * weight;
      }
    }
  }
  // Pack height, grain, fine aggregate and pinholes into one linear texture.
  const stain = texture(n, (u,v,x,y) => {
    const dirt = values[y*n+x], pore = rand()<.017 ? 247 : 0;
    return [128+87*dirt+17*(rand()-.5), rand()*255, 128+86*values[((3*y)%n)*n+(5*x)%n], pore];
  });
  // Edge tension forms narrow valleys with raised lips. Each pleat tapers
  // and turns as it runs inwards. Height here is in metres per UV panel.
  const folds = new Float32Array(n*n);
  for (let edge = 0; edge < 4; edge++) {
    const pleats = 11+Math.floor(7*rand());
    for (let j = 0; j < pleats; j++) {
      const start = (j + rand())/pleats, drift = 1.63*(rand()-.5) + (.5-start)*1.08;
      const reach = .065 + .25*rand(), radius = .009 + rand()*.016;
      const arc = (rand()-.5)*.097, depth = .0021 + .007*rand();
      for (let r = 0; r < reach*n; r++) {
        const v = r/(reach*n), a = (start + drift*r/n + arc*sin(PI*v)+.005*sin(9*v+start*23))*n;
        const width = n*radius*(.67+.85*v), strength = depth*(1-v*v);
        for (let x = max(0,Math.floor(a-3*width)); x <= min(n-1,a+3*width); x++) {
          const t = ((x-a)/width)**2;
          const i = edge===0 ? r*n+x : edge===1 ? (n-1-r)*n+x : edge===2 ? x*n+r : x*n+n-1-r;
          folds[i] += (1.78*t-.88)*Math.exp(-t)*strength;
        }
      }
    }
  }
  // Gathered fabric pulls out from each tied corner into an uneven fan.
  // Paired ridges and troughs persist in the lower mip levels of the panel.
  for (const sx of sides) for (const sy of sides) {
    for (let j=0;j<4;j++) {
      const angle=.16+.39*j+rand()*.12, extent=.18+.16*rand();
      const arc=.067*(rand()-.5), width=.01+.011*rand();
      const depth=.006+.013*rand();
      for (let y=0;y<extent*n;y++) for (let x=0;x<extent*n;x++) {
        const t=(x*cos(angle)+y*sin(angle))/(n*extent);
        if (t>=1) continue;
        const r=((x*sin(angle)-y*cos(angle))/n+arc*sin(PI*t))/(width*(.52+t));
        if (abs(r)>3) continue;
        const k=(sy>0 ? y : n-1-y)*n+(sx>0 ? x : n-1-x);
        folds[k]+=depth*(1-t*t)*r*Math.exp(-r*r);
      }
    }
  }
  // Sideways pressure creases along the hem. Stagger their centres to avoid
  // a continuous stripe all the way around the loaded canvas.
  for (let edge=0; edge<4; edge++) for (let j=0; j<6; j++) {
    const mid=rand(), radius=.069+.146*rand(), peak=.026+rand()*.164;
    const tilt=(rand()-.5)*.52, width=.006+rand()*.012;
    const depth=.0018+rand()*.0039;
    for (let a=0; a<n; a++) {
      const dx=a/n-mid, t=dx/radius;
      if (abs(t)>=1) continue;
      const centre=(peak+dx*tilt+.01*sin(5*t+mid))*n;
      const reach=n*width*(1-.45*t*t), strength=depth*(1-t*t);
      for (let b=max(0,Math.floor(centre-3*reach)); b<min(n,centre+3*reach); b++) {
        const i=edge===0 ? b*n+a : edge===1 ? (n-1-b)*n+a : edge===2 ? a*n+b : a*n+n-1-b;
        const q=(b-centre)/reach;
        folds[i]+=strength*(1.6*q-.37)*Math.exp(-q*q);
      }
    }
  }
  // A doubled hem traps small clusters of gathers. They are sharp at the
  // stitch line but soften and fan apart over the rounded shoulder.
  // Bake this into the existing panel so the shadows survive minification.
  if (n>128) {
    const gather=mulberry32(452);
    for (let side=0;side<4;side++) for (let j=0;j<9;j++) {
      const centre=.05+.9*gather();
      const slant=(.5-centre)*.89+.89*(gather()-.5);
      const length=.087+.198*gather(), turn=.045*(gather()-.5);
      const depth=.002+.006*gather();
      for(let b=0;b<length*n;b++) {
        const t=b/(length*n), envelope=(1-t*t)*Math.min(1,b/(.042*n));
        const mid=n*(centre+slant*b/n+turn*sin(4*t)), width=n*(.005+.011*t);
        for(let a=max(0,Math.floor(mid-3*width)); a<min(n,mid+3*width); a++) {
          const q=(a-mid)/width;
          const i=side===0 ? b*n+a : side===1 ? (n-1-b)*n+a : side===2 ? a*n+b : a*n+n-1-b;
          folds[i]+=depth*envelope*(2.6*q-.75)*Math.exp(-q*q);
        }
      }
    }
  }
  // Loose yarns near the shoulders catch the light. Pair a short missing
  // thread with a raised neighbour in the same weave. Keep the seam intact.
  const fray = new Float32Array(n*n);
  for (let patch=0;patch<22;patch++) {
    const along=rand(), inset=.064+.22*rand();
    for (let j=0;j<18;j++) {
      const start=along+.068*(rand()-.5), end=start+.009+.043*rand();
      const offset=inset+.042*(rand()-.5);
      const lift=.39+.61*rand();
      for (let x=Math.floor(start*n);x<end*n;x++) {
        if (x<.04*n || x>.96*n) continue;
        const y=Math.floor(n*(offset+.0035*sin(96*x/n+patch)));
        const row=patch%2 ? y : n-1-y;
        const i=patch%4<2 ? row*n+x : x*n+row;
        const stride=patch%4<2 ? n : 1;
        fray[i]=lift;
        fray[i+stride]=-lift*.69;
      }
    }
  }
  const height = new Float32Array(n*n);
  const cloth = texture(n, (u,v,x,y) => {
    const i = y*n+x, border = min(u,v,1-u,1-v);
    const gap = (min(u,1-u)<min(v,1-v) ? v : u)*48 % 1;
    const stitch = abs(border-.022)<.0042 && gap<.72;
    const seam = max(0, 1-abs(border-.021)*89);
    const welt = max(0,1-abs(border-.009)*111);
    const grain = rand()-.5, dirt = values[i];
    // Plain weave. Alternate the raised yarn at each crossing. The yarn
    // curves with the wrinkles so its highlights follow the fabric.
    const warp=sin(PI*(x*.41+.39*dirt+folds[i]*32));
    const weft=cos(PI*(y*.43+.57*dirt-folds[i]*21));
    const thread=.57*warp*weft+.55*(warp*warp+weft*weft-1);
    const edge = max(0,1-border*8);
    const mud = THREE.MathUtils.smoothstep(-dirt+.16*grain+.12*edge,.36,.82);
    const wear = min(1,max(0,edge*(.44+1.18*dirt+.8*grain)+.54*fray[i]));
    const threadHeight = .00065*thread + .00037*grain + .00069*dirt;
    const fold=folds[i]*THREE.MathUtils.smoothstep(border,0,.023);
    height[i] = fold + threadHeight + .00067*fray[i] + .0032*welt - seam*.0034 + (stitch ? .002 : 0);
    const c = 199 + 49*dirt + 37*thread + 24*grain - 51*mud - 51*seam + 31*wear + 12*welt +
      (stitch ? 73 : 0) + max(-45,min(31,fold*3180)) + 60*fray[i] - (rand()<.012 ? 68 : 0);
    return [c,c-1-8*mud,c-10-17*mud+8*wear,229+16*wear-45*mud+22*grain];
  },true);
  // Preserve directional folds after mipmapping, including on the vertical
  // faces where a screen-space bump map would flatten out in the distance.
  const clothNormal = n===128 ? null : texture(n,(u,v,x,y) => {
    const dx = (height[y*n+max(0,x-1)]-height[y*n+min(n-1,x+1)])*n*.56;
    const dy = (height[max(0,y-1)*n+x]-height[min(n-1,y+1)*n+x])*n*.56;
    const s = 127/Math.sqrt(dx*dx + dy*dy + 1);
    return [128+s*dx,128+s*dy,128+s];
  });
  return { stain, cloth, clothNormal };
}

// Pack roughness into the free alpha channel of the canvas. Project the
// shared dirt field in world space so streaks cross seams and no two sacks
// acquire the same waterline. Wet fibres reflect more light at a low angle.
function canvasMaterial({stain,cloth,clothNormal}) {
  const mat=new THREE.MeshStandardMaterial({vertexColors:true, roughness:.84,
    map:cloth, normalMap:clothNormal, normalScale:new THREE.Vector2(.94,.94), envMapIntensity:.40});
  if (!clothNormal) return mat;
  mat.onBeforeCompile = shader => {
    shader.uniforms.soil={value:stain};
    shader.vertexShader='varying vec3 sackPoint;\n'+shader.vertexShader
      .replace('#include <uv_vertex>', `
        #include <uv_vertex>
        // Share the same pattern between walls. Stretch the slack cloth
        // between knots but leave the stitched edges pinned in place.
        vec3 anchor=(modelMatrix*instanceMatrix[3]).xyz;
        float panel=fract(dot(anchor,vec3(.283,.914,.391)));
        vec2 tension=fract(anchor.xz*vec2(.924,.873)+panel)-.5;
        vMapUv+=vMapUv*(1.-vMapUv)*tension*.52;
        if (panel>.5) vMapUv=vMapUv.yx;
        if (fract(2.*panel)>.5) vMapUv.x=1.-vMapUv.x;
        vNormalMapUv=vMapUv;
      `)
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        sackPoint=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
      `);
    shader.fragmentShader='varying vec3 sackPoint; uniform sampler2D soil;\n'+shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', `
        vec2 st=vec2(sackPoint.x+.69*sackPoint.z,sackPoint.y+.29*sackPoint.z);
        vec4 grain=texture2D(soil,st*vec2(1.31,1.87));
        float damp=1.-smoothstep(.16,.49,sackPoint.y+.48*(grain.r-.5));
        float spot=1.-smoothstep(.29,.46,.69*grain.r+.31*grain.b+.17*(grain.g-.5));
        float earth=clamp(.49*damp+spot*(.74+.47*damp),0.,1.);
        // Exposed fibres lose their dye first. Packed mud collects in the
        // roughness channel's darker patches and along the loaded course.
        float worn=smoothstep(.61,.84,grain.r+.45*(grain.b-.5))*(1.-damp);
        diffuseColor.rgb*=mix(vec3(1.08,1.027,.97),vec3(.32,.23,.175),earth);
        diffuseColor.rgb+=vec3(.058,.046,.028)*worn*diffuseColor.g;
        float roughnessFactor=clamp(diffuseColor.a-.26*earth,.48,.98);
        diffuseColor.a=1.;
      `)
      .replace('#include <opaque_fragment>', `
        // Short fibres catch a warm rim along the backlit shoulders.
        float grazing=1.-max(0.,dot(normal,normalize(vViewPosition)));
        float rim=smoothstep(.125,.94,grazing);
        outgoingLight+=vec3(.72,.49,.26)*reflectedLight.directDiffuse*rim;
        #include <opaque_fragment>
      `);
  };
  return mat;
}

// Two canvas panels share a sagging hem. Pressure rounds the exposed crown
// while the loaded courses spread out and flatten against their neighbours.
function sack(seed, divisions, top) {
  const bag = new Model(), phase = seed*2.39, edges = [];
  const foldSide = sin(phase+1) > 0 ? -1 : 1;
  const cols = divisions, rows = divisions>7 ? divisions-1 : divisions;
  for (const sign of sides) {
    const start = bag.p.length/3;
    for (let j = 0; j <= rows; j++) {
      const v = -cos(j*PI/rows);
      for (let i = 0; i <= cols; i++) {
        // Even the distant mesh needs an inset ring at the end of each
        // contact patch. Otherwise reduced tessellation opens light leaks.
        const u = cols <= 7 && (i===1 || i===cols-1)
          ? (i===1 ? -.961 : .961) : -cos(i*PI/cols);
        const side = v*v, end = u*u, corner = side*end;
        // The loose upper panel drapes over the fill. The underside sits
        // flatter and spans the joint under it, even on an offset course.
        const crown = top && sign>0;
        const shoulder = (1-abs(u)**(crown ? 2.28 : 3.31))*(1-abs(v)**(crown ? 2.04 : 2.92));
        const panel = shoulder**(crown ? .55 : sign>0 ? .44 : .39);
        const rim = 1-panel;
        const broad = sin(5*u+2*v+phase)*.64 + .36*cos(8*v-3*u+phase);
        const pinch = .54*sin(14*u+5*v+phase) + .46*cos(9*u-12*v+2*phase);
        // The ties pinch the two opposite corners into drooping ears.
        // A diagonal tuck and raised lip run from each knot towards the
        // middle. Both panels end on the same line, including at low LOD.
        const tied = .5+.5*u*v, ear = corner**4*tied;
        const line = (u-v)*6.8 + .46*sin(4*u+phase);
        const tuck = corner*tied*(1.8*line*line-1)*Math.exp(-line*line);
        // Broad pleats pull the sides inward. The much finer stitch and
        // wrinkle normal map continues over these silhouette changes.
        const crease = 8*(abs(u)-.54-.22*side) + foldSide*v;
        const pleat = side*(2*crease*crease-1)*Math.exp(-crease*crease);
        const tension = sin(19*u-9*v+phase)*.48 + .52*cos(11*u+8*v-phase);
        // Inset the fabric immediately behind the piping. Creases on the
        // front shoulder skew towards the closest taut corner, bending
        // both the seam silhouette and the fabric behind it.
        const gather = divisions<=7 ? 0 : side*(1-.73*end)*
          sin(14*u-6*v+phase+1.84*u*side)*cos(5*u+phase+.8*v);
        const roll = side**9*(1-side**9);
        // The stitched rim protrudes past the fill. An inset below the seam
        // and a flatter underside produce a shadow line between courses.
        const lip = .015*side**12 - (sign<0 ? .018 : .007)*side*(1-side**12) - .036*roll;
        const x = u*(.519-.056*side+.032*ear) + .011*broad + .009*pinch;
        const z = v*(.495-.086*end+.05*ear+.019*u*foldSide+.018*tuck+.019*pleat+.016*gather+lip)
          + .014*broad + .01*pinch;
        const droop = top ? .052*end + .024*corner : .022*end;
        const hem = -.025 + .022*broad + .005*pinch + .026*u*foldSide + .013*gather
          - corner*(.016+.013*v*foldSide) - .028*ear - droop;
        const loft = sign<0 ? .17 : crown ? .227 : .193;
        const bulk = loft + .011*broad + (.005+.025*rim)*tension + .062*tuck + .045*pleat + .027*gather;
        const drape = hem + sign*panel*bulk - panel*(.018*broad+.008*pinch);
        // Flatten only the load-bearing strip. The free edges retain their
        // wrinkles and knot tension while adjacent rows press into each other.
        const contact = (1-end**22)*(1-side**3);
        // A broad centre of packed fill supports the top even at the
        // junction between two bags. The outer skin still curls downward.
        const y = crown ? drape+max(0,.142-drape)*contact :
          drape + contact*((sign<0 ? -.214 : .202)-drape)*.88;
        // Ambient shadow under the overhanging lip, at compressed ends and
        // between courses. Keep a light, exposed shoulder on each lower bag.
        const occlusion = sign<0 ? .86-.63*panel : top ? 1.13 : 1.17-.98*panel**2;
        const gain = occlusion*(1 + .13*pinch + .18*tension + .3*tuck + .24*pleat
          + .22*gather - .96*roll - .18*corner - .21*end*end);
        const s = i/cols + .045*(1-end)*sin(phase+v), t = j/rows + .025*(1-side)*cos(phase+u);
        const k = bag.point(x,y,z,color(0xffffff,gain),
          seed%2 ? 1-s : s, (seed===2)!==(sign<0) ? t : 1-t);
        if (i && j) {
          const n = k-cols-1;
          if (sign>0) bag.face(n-1,k-1,k,n);
          else bag.face(n-1,n,k,k-1);
        }
      }
    }
    if (sign<0 || divisions<=5) continue;
    const edge = (u,v) => {
      const i = 3*(start+v*(cols+1)+u);
      edges.push(bag.p.slice(i,i+3));
    };
    for (let i=0;i<cols;i++) edge(i,0);
    for (let j=0;j<rows;j++) edge(cols,j);
    for (let i=cols;i>0;i--) edge(i,rows);
    for (let j=rows;j>0;j--) edge(0,j);
  }
  if (!edges.length) return bag.finish();
  bag.seam([...edges,edges[0]],.0087,color(0xfff3dd,1.31));
  // Gather and bind two corners with a twisted loop and unequal loose ends.
  for (const i of [0,cols+rows]) {
    const [x,y,z] = edges[i], dir = Math.sign(x);
    const knot = (a,b,c) => [x+dir*a,y+b,z+dir*c];
    const yarn = color(0xffefda,1.28+.19*sin(phase+dir));
    if (divisions>7) {
      bag.seam([knot(-.02,.003,-.004),knot(-.013,.018,.01),knot(.008,.013,.013),
        knot(.012,-.005,.005),knot(-.006,-.014,.008),knot(-.016,-.003,.016),
        knot(.008,.007,.025)],.0085,yarn);
    }
    for (const s of sides) {
      const curl = .017*sin(phase+dir+s);
      const endX=.027*s+curl, endY=-.089-.019*s*foldSide+.008*dir, endZ=.036+curl;
      bag.seam([knot(0,0,.01),knot(.022*s,-.022,.029),knot(.028*s+curl,-.064,.037),
        knot(endX,endY,endZ)],.007,yarn);
      if (divisions>7) {
        // The free ends unravel where the cords were cut. Keep them in
        // the parent mesh and remove these fine strands with the close LOD.
        for (const twist of sides) {
          bag.seam([knot(endX,endY+.004,endZ),knot(endX+.009*twist,endY-.012,endZ+.006*s),
            knot(endX+.014*twist+curl,endY-.028-.012*twist*s,endZ+.009*s)],.0033,yarn);
        }
      }
    }
  }
  return bag.finish();
}

function submit(parent, batches, shade, trim) {
  for (const [key, {geo, mat, transforms, colors}] of batches) {
    const batch = new THREE.InstancedMesh(geo, mat, transforms.length);
    batch.name = 'props/' + key;
    transforms.forEach((matrix, i) => {
      batch.setMatrixAt(i, matrix);
      if (colors[i]) batch.setColorAt(i, colors[i]);
    });
    batch.castShadow = mat !== shade && mat !== trim;
    batch.receiveShadow = mat !== shade;
    parent.add(batch);
  }
}

// Which vehicles burnt out, decided by their place alone: the map, its random numbers and the colliders stay as they were.
export function vehicleState({ type, x, z }) {
  const roll = (n) => { const v = sin(x * 12.9898 + z * 78.233 + n) * 43758.5453; return v - Math.floor(v); };
  // The fighting came from the north, towards City Hall and the park.
  const chance = type === 'bus' ? .5 : abs(x) < 100 && z < 60 ? .48 : .22;
  return { burnt: roll(1) < chance, style: type === 'bus' ? 'bus' : roll(2) < .5 ? 'hatch' : 'sedan' };
}

const roll = (x, z) => { const v = sin(x*12.9898 + z*78.233)*43758.5453; return v - Math.floor(v); };

export function buildProps(scene, MAP, { quality = 'medium', bounceLight } = {}) {
  const low = quality === 'low', high = quality === 'high';
  const maps = weathering(low ? 128 : high ? 512 : 256);
  const {stain} = maps;
  const stone = fixtureMaterial('stone', stain, quality);
  const canvas = canvasMaterial(maps);
  const {paint,trim,glass,burnt:burntSteel} = vehicleMaterials(quality), sectors = new Map();
  const steel = fixtureMaterial('paint', stain, quality);
  const basket = fixtureMaterial('wire', stain, quality);
  for (const mat of [canvas,stone,steel,basket,paint,burntSteel]) receiveBounce(mat,bounceLight);
  const shade = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, color: 0x160f14,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    map: texture(128, (u, v) => {
      const d = Math.hypot(max(0, abs(u - 0.5) - 0.29), max(0, abs(v - 0.5) - 0.245));
      return [255, 255, 255, 156 * max(0, 1 - d * 4.8) ** 1.5];
    }) });
  const ground = new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2);
  const rand = mulberry32(41377), batches = new Map(), shapes = new Map();
  function shape(key, create) {
    if (!shapes.has(key)) shapes.set(key, create());
    return shapes.get(key);
  }
  const rot = new THREE.Quaternion(), pos = new THREE.Vector3(), size = new THREE.Vector3();
  const euler = new THREE.Euler();
  function put(key, geo, mat, tint, x, y, z, yaw = 0, w = 1, h = 1, d = 1, tilt = 0, target = batches) {
    if (!target.has(key)) target.set(key, { geo, mat, transforms: [], colors: [] });
    const b = target.get(key);
    rot.setFromEuler(euler.set(0, yaw, tilt, 'YXZ'));
    b.transforms.push(new THREE.Matrix4().compose(pos.set(x, y, z), rot, size.set(w, h, d)));
    b.colors.push(tint);
  }
  const make = key => shape(key, () => (FINISH[key] ? streetFixture : fixtureGeometry)(key, quality));
  // Join touching tall cells in pairs without depending on map iteration
  // order. Single cells and lower steps keep their own geometry.
  const tall = MAP.props.filter(p => p.type === 'crate' && p.h > 1.5).sort((a,b) => a.z-b.z);
  const pairs = new Map();
  for (const p of tall) {
    if (pairs.has(p)) continue;
    const next = tall.find(q => q.x===p.x && q.w===p.w && q.h===p.h && q.d===p.d &&
      abs(q.z-p.z-p.d)<.001 && !pairs.has(q));
    if (next) pairs.set(p,next).set(next,p);
  }
  const fabrics = [0xb3986f, 0x9d8b68, 0xb89e78, 0xaf9c78, 0xa08d72];
  for (const p of MAP.props) {
    const { x, z, type, w, h, d } = p;
    const alongX = w >= d, length = max(w,d), width = min(w,d);
    const yaw = alongX ? 0 : PI/2;
    const isStreet = !MAP.blocks.some(b => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1);
    const base = abs(z + 125) < 1.5 ? 0.12 : isStreet ? 0 : 0.06;
    const tint = color(p.color, 0.92 + rand() * 0.29);
    put('contact', ground, shade, null, x, base + 0.003, z, yaw, length*1.37, 1, width*1.68);
    if (type === 'sandbag') {
      // Both detail levels share the same per-bag placement and tint. Keep the
      // culling bounds local so looking across the park skips walls behind us.
      const wall = new THREE.LOD(), near = new Map(), far = new Map();
      wall.position.set(x, base, z);
      wall.rotation.y = yaw;
      wall.name = 'props/sandbags';
      const rowHeight = (h - base) / 3;
      const divisions = low ? 7 : high ? 16 : 12;
      const simple = shape('sack-far', () => sack(1, 5, false));
      // Neighbours rest on the same uneven surface. Sample at the joints
      // so the pitch follows the rising and falling line of the course.
      const settle = (u, row) => (.009+.018*row)*sin(2.6*u+x+.55*row)
        + .009*cos(4.1*u+z);
      for (let row = 0; row < 3; row++) {
        // Lower bags spread lengthwise under load. Offset their internal
        // joints in opposite directions, keeping the ends against the wall.
        const count = Math.max(1, Math.round(length) - (row===2 ? 0 : 1));
        const stagger = row===2 ? 0 : (row ? -.19 : .19)*Math.sign(sin(x+z));
        const seed = Math.floor(rand()*2);
        let left = -length / 2;
        for (let i = 0; i < count; i++) {
          const variant = (seed + i) % 2 + (row === 2 ? 2 : 0);
          const key = 'sack-' + variant;
          const geo = shape(key, () => sack(variant+1, divisions, row===2));
          const right = i === count - 1 ? length / 2 : (i+1)*length/count - length/2 + stagger + (rand()-.5)*.22;
          const tint = color(fabrics[Math.floor(rand() * fabrics.length)], .94 + .15 * row);
          const a = settle(left,row), b = settle(right,row);
          const fill = rand()-.5, offset = (rand()-.5)*.10;
          const turn = (rand()-.5)*.142, reverse = rand()<.5;
          const slope = (b-a)/(right-left) + (rand()-.5)*.055;
          // Extra fill raises the crown and draws in the sides. The lower
          // rows spread laterally under load. Overlap neighbouring ends.
          const placement = [(left+right)/2, (row+.5)*rowHeight + (a+b)/2 + .024*fill,
            offset, turn + (reverse ? PI : 0), (right-left)*1.033,
            rowHeight/.308*(1+.11*fill), width*(1.037-.024*row-.046*fill),
            reverse ? -slope : slope];
          put(key, geo, canvas, tint, ...placement, near);
          put('sack-far', simple, canvas, row===2 ? tint.clone().multiplyScalar(1.42) : tint, ...placement, far);
          left = right;
        }
      }
      const close = new THREE.Group(), distant = new THREE.Group();
      submit(close, near, shade, trim);
      submit(distant, far, shade, trim);
      wall.addLevel(close, 0);
      wall.addLevel(distant, low ? 16 : high ? 40 : 29, 0.1);
      scene.add(wall);
    } else if (type === 'car' || type === 'bus') {
      const bus = type === 'bus', {burnt, style} = vehicleState(p);
      const dir = yaw + (rand() < 0.5 ? PI : 0);
      // Everything is grouped by street sector: a single visible car does not draw the whole city's fleet.
      const sector = Math.floor(x / 100) + ',' + Math.floor(z / 100);
      if (!sectors.has(sector)) sectors.set(sector, {near: new Map(), far: new Map(), x: 0, z: 0, n: 0});
      const area = sectors.get(sector);
      area.x += x; area.z += z; area.n++;
      for (const target of low ? ['near'] : ['near', 'far']) {
        const key = type + '-' + style + (burnt ? '-burnt' : '');
        const geo = shape(key + target, () => vehicle(bus, quality, {style, burnt, far: target === 'far'}));
        const mats = burnt ? [burntSteel, burntSteel] : [paint, trim, glass];
        geo.forEach((g, i) => put(key + '-' + i, g, mats[i], i || burnt ? null : tint, x, base, z, dir, 1, 1, 1, 0, area[target]));
      }
    } else {
      const finish = color(0xffffff, .9 + .16 * sin(4*x + z));
      const orientation = low ? 0 : Math.floor(abs(x*11 + z*7));
      const neighbour = pairs.get(p);
      if (FINISH[type]) {
        const wall = type === 'twall', count = wall ? Math.round(length/1.5) : 1, step = length/count;
        // Bus stops and kiosks open towards the road or the square, never towards a wall behind them.
        const back = type === 'shelter' ? (alongX ? MAP.roads.some(r => r.axis==='x' && z > r.c && abs(z-r.c) < r.w) : false) : wall ? orientation%2 : roll(x,z) < .5;
        for (let i=0; i<count; i++) {
          const offset = (i+.5)*step - length/2;
          put(type, make(type), FINISH[type]==='stone' ? stone : steel, finish, x+offset*cos(yaw), base, z-offset*sin(yaw), back ? yaw+PI : yaw, step, h-base, width);
        }
      } else if (neighbour) {
        if (z < neighbour.z) {
          const front = x > MAP.playerStart.x ? -PI/2 : PI/2;
          put('cabinet', make('cabinet'), steel, null, x, base, (z+neighbour.z)/2, front, 2*d, h-base, w);
        }
      } else if (type === 'hesco') {
        const count = Math.round(length / width);
        for (let i = 0; i < count; i++) {
          const offset = (i+.5)*length/count - length/2;
          // Rotate the dents and slumped rim without moving the footprint.
          const quarter = low ? 0 : (orientation+i)%4;
          const [w,d] = quarter%2 ? [width,length/count] : [length/count,width];
          put(type, make(type), basket, finish, x+offset*cos(yaw), base, z-offset*sin(yaw), yaw+quarter*PI/2, w, h-base, d);
        }
      } else if (type === 'crate') {
        const stacks = h>1.5 ? 2 : 1;
        const rise = (h-base)/stacks;
        for (let i=0; i<stacks; i++) put(type, make(type), steel, finish, x, base+i*rise, z, i*PI/2, w, rise, d);
      } else {
        const cargo = type==='container';
        const key = cargo && tint.b>tint.r ? 'container-blue' : type;
        // Turn the cargo doors towards the central approach.
        const flip = cargo ? (alongX ? x > MAP.playerStart.x : z < MAP.playerStart.z) : orientation%2;
        const dir = flip ? yaw+PI : yaw;
        put(key, make(key), cargo ? steel : stone, finish, x, base, z, dir, length, h-base, width);
      }
    }
  }
  for (const [name, {near, far, x, z, n}] of sectors) {
    const area = new THREE.LOD(), group = new THREE.Group();
    area.name = 'props/vehicles-' + name;
    area.position.set(x/n, 0, z/n); group.position.set(-x/n, 0, -z/n);
    submit(group, near, shade, trim); area.addLevel(group, 0);
    if (far.size) {
      const distant = new THREE.Group(); distant.position.copy(group.position);
      submit(distant, far, shade, trim); area.addLevel(distant, high ? 105 : 85, .06);
    }
    scene.add(area);
  }
  submit(scene, batches, shade, trim);
}
