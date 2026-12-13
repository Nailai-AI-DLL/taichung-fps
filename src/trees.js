// Broadleaf park trees. Geometry, bark and the four leafy sprays are generated
// once and shared. The map remains the sole source of positions and scale.
import * as THREE from '../vendor/three.module.min.js';
import { mulberry32 } from './core.js';
import { windGLSL } from './breeze.js';

const TAU = 2 * Math.PI;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const radial = (angle, radius, y) => V(Math.cos(angle) * radius, y, Math.sin(angle) * radius);

function canvasTexture(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Store the inclination, brightness and folded edge of each leaf in RGB.
// This gives the individual blades their own lighting without a second atlas.
function sprays() {
  const random = mulberry32(3102);
  const atlas = canvasTexture(1024, ctx => {
    function leaf(x, y, angle, length) {
      const w = length * (.093 + random()*.153);
      const l = length * (.71 + random()*.46);
      const sag = (random() - 0.44) * l * 0.65;
      const c = 135 + random() * 104;
      const roll = 32 + random() * 192;
      const fold = 91 + random() * 89;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(l * 0.42, -w, l * 0.65, -w + sag * 0.3, l, sag);
      ctx.bezierCurveTo(l * 0.56, w + sag * 0.3, l * 0.28, w, 0, 0);
      const grad = ctx.createLinearGradient(0, 0, l, sag);
      grad.addColorStop(0, `rgb(${roll},${c*.59},${fold+53})`);
      grad.addColorStop(.54, `rgb(${roll},${c},${fold})`);
      grad.addColorStop(1, `rgb(${roll},${c*.87},${fold-38})`);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(l * 0.5, -w * 0.1, l, sag);
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = `rgba(${roll},255,173,.55)`;
      ctx.stroke();
      ctx.bezierCurveTo(l * 0.56, w + sag * 0.3, l * 0.28, w, 0, 0);
      ctx.fillStyle = `rgba(${255-roll},${c*.89},${fold+58},.52)`;
      ctx.fill();
      ctx.restore();
    }

    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.translate((i % 2) * 512, (i >> 1) * 512);
      ctx.beginPath();
      ctx.rect(5, 5, 502, 502);
      ctx.clip();
      const lean = (random() - 0.5) * 81;
      ctx.strokeStyle = '#804600';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(256, 511);
      ctx.quadraticCurveTo(256, 340, 256 + lean, 112);
      ctx.stroke();
      // Mix broad, pendulous leaves on the outside with shorter, denser shoots.
      const branches = [14, 17, 13, 16][i];
      for (let j = 0; j < branches; j++) {
        const u = (j + random()*.8) / branches, x = 256 + lean * u * u, y = 455 - u * 340;
        const sign = j % 2 ? -1 : 1;
        const dx = sign * (85 + random() * 89) * (1 - u ** 2.7);
        const dy = -15 - random() * 69 + (1 - u) * 42;
        const angle = Math.atan2(dy, dx);
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + dx * 0.48, y + dy * 0.8, x + dx, y + dy);
        ctx.stroke();
        const count = 10 + Math.ceil(random() * 5);
        for (let k = 0; k < count; k++) {
          const t = (k + random()) / count;
          const tilt = (k % 2 ? -1 : 1) * (1.45 - t * .81) + (random()-.5) * 1.18;
          const size = (i%2 ? 31 : 40) + random()*20;
          leaf(x + t*dx, y + t*(1.6 - t*.6)*dy, angle + tilt, size);
        }
      }
      ctx.restore();
    }
  });
  atlas.colorSpace = THREE.NoColorSpace;
  atlas.premultiplyAlpha = true;
  return atlas;
}

function bark() {
  const random = mulberry32(1189);
  // Tileable, vertically stretched bands of noise for grooves and mottling.
  const size = 256, data = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  const patches = new Float32Array(size * size);
  const wave = Float32Array.from({ length: size }, (_,i) => Math.sin(TAU*i/size));
  for (const [w, h, strength] of [[8, 6, 17], [27, 10, 25], [76, 20, 34], [139, 42, 42], [183,123,29]]) {
    const n = Float32Array.from({length: w * h}, () => (random() - 0.5) * strength);
    for (let z = 0; z < size; z++) {
      const y = h * z / size, a = Math.floor(y), b = (a + 1) % h;
      for (let x = 0; x < size; x++) {
        const warp = wave[(x + z*3) % size] * 2 + wave[(x*4 - z*7 + size*7) % size];
        const t = (1 + (x + warp) / size) * w, l = Math.floor(t) % w, r = (l + 1) % w;
        const lower = THREE.MathUtils.lerp(n[a * w + l], n[a * w + r], t % 1);
        const upper = THREE.MathUtils.lerp(n[b * w + l], n[b * w + r], t % 1);
        const value = THREE.MathUtils.lerp(lower, upper, y - a);
        height[z * size + x] += value;
        if (w<=27) patches[z * size + x] += value;
      }
    }
  }
  for (let i = 0; i < height.length; i++) {
    const value = height[i] + (random() - 0.5) * 18;
    const crack = Math.max(0, 1 - Math.abs(value + 12) / 8);
    const lichen = THREE.MathUtils.smoothstep(patches[i]+value*.16,9,17);
    const c = Math.max(17, 86 + value * .92 + 14 * Math.sin(value / 8) - 34*crack);
    data[i*4] = c * 1.16 + 11*lichen;
    data[i*4+1] = c * .98 + 35*lichen;
    data[i*4+2] = c * .82 + 28*lichen;
    data[i*4+3] = 255;
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function geometryBuilder() {
  const p = [], n = [], uv = [], color = [], indices = [], bend = [];
  return {
    vertex(v, normal, u, t, light, sway = 0, moss = 0) {
      p.push(v.x, v.y, v.z);
      n.push(normal.x, normal.y, normal.z);
      uv.push(u, t);
      color.push(light*(1-moss*.36), light*(1+moss*.21), light*(1-moss*.17));
      bend.push(sway);
      return p.length / 3 - 1;
    },
    quad(a, b, c, d) { indices.push(a, b, d, b, c, d); },
    fan(center, rim) {
      for (let i=0; i<rim.length; i++) indices.push(center,rim[i],rim[(i+1)%rim.length]);
    },
    finish() {
      const g = new THREE.BufferGeometry();
      for (const [name, data, stride] of [['position',p,3], ['normal',n,3], ['uv',uv,2], ['color',color,3]]) {
        g.setAttribute(name, new THREE.Float32BufferAttribute(data, stride));
      }
      g.setAttribute('bend', new THREE.Float32BufferAttribute(bend, 1));
      g.setIndex(indices);
      g.computeBoundingSphere();
      g.boundingSphere.radius += .58; // upper branch lean and wind
      return g;
    },
  };
}

function treeGeometry(seed, near) {
  const random = mulberry32(seed);
  const wood = geometryBuilder(), leaves = geometryBuilder();

  // A tapered tube with a continuous local frame, also used for flared roots.
  function stem(points, radii, sides) {
    const axis = points.at(-1).clone().sub(points[0]).normalize();
    let u = V(0, 0, 1).cross(axis).normalize();
    let distance = 0;
    points.forEach((p, i) => {
      if (i) distance += p.distanceTo(points[i - 1]);
      const tangent = points[Math.min(i+1, points.length-1)].clone().sub(points[Math.max(0,i-1)]).normalize();
      const v = tangent.clone().cross(u).normalize();
      u = v.clone().cross(tangent);
      for (let j = 0; j <= sides; j++) {
        const a = TAU * j / sides;
        const ridge = Math.cos(5*a + 0.42*i);
        const flare = sides>10 ? .08 + .095*Math.max(0,1-p.y) : .044;
        const radius = radii[i] * (1 + flare*ridge);
        const pos = p.clone().addScaledVector(u,radius*Math.cos(a)).addScaledVector(v,radius*Math.sin(a));
        const twist = a + Math.sin(5*a+.42*i)*flare*2.6;
        const normal = u.clone().multiplyScalar(Math.cos(twist)).addScaledVector(v, Math.sin(twist));
        const moss = Math.max(0, 1-p.y*1.35) * (.45 + .4*Math.cos(a*3));
        const light = Math.min(1, 0.37 + p.y) * (0.92 + 0.17 * ridge);
        const id = wood.vertex(pos, normal, j / sides, distance * (sides < 10 ? 1.64 : 0.72), light, 0, moss);
        if (i && j) wood.quad(id-sides-2, id-sides-1, id, id-1);
      }
    });
  }

  function spray(base, a, elevation, roll, len, quadrant, tint) {
    const up = radial(a, Math.cos(elevation), Math.sin(elevation));
    const right = radial(a + Math.PI/2, 1, 0).applyAxisAngle(up, roll);
    const u = (quadrant % 2) / 2, v = (quadrant >> 1) / 2;
    const arch = right.clone().cross(up);
    // Each shoot arches over its own spine. The margins droop and twist, with
    // a different silhouette from above, below and across the canopy.
    function corner(side, t) {
      const pos = base.clone().addScaledVector(up, t*len);
      pos.addScaledVector(right, side*len*(.42+.14*t));
      pos.addScaledVector(arch, len*t*(1-t)*(side ? .21 : .66));
      pos.y -= len*t*(.32*t + side*roll*.17);
      // The lowest tips curl outwards above eye height on the smaller trees.
      if (t && pos.y<2.9) pos.y = 2.9 - .49*Math.tanh((2.9-pos.y)/.49);
      const normal = pos.clone().sub(V(0, 3.88, 0)).normalize().addScaledVector(up, .54);
      normal.addScaledVector(arch,.46-t*.59).addScaledVector(right,side*.29);
      const shade = THREE.MathUtils.clamp(.28 + .175*(pos.y-3.3) + t*.49, .18, 1.31);
      return leaves.vertex(pos, normal.normalize(), u + (side + 1)*0.25, v + t*0.5, shade*tint, t);
    }
    const l = corner(-1,0), r = corner(1,0);
    if (near) {
      leaves.fan(corner(0,.49),[l,r,corner(1,.54),corner(1,1),corner(-1,1),corner(-1,.62)]);
    } else leaves.quad(l, r, corner(1,1), corner(-1,1));
  }

  const trunk = [V(0, -.07, 0), V(-.02, .28, -.01), V(.04, 1.04, -.04), V(-.03, 1.87, .02),
    V(-.14, 2.68, .05), V(.06, 3.56, -.1), V(.14, 4.54, 0)];
  if (near) stem(trunk, [.39, .25, .196, .184, .14, .088, .026], 16);
  else stem([trunk[0], trunk[3], trunk[5], trunk[6]], [.26, .17, .088, .026], 5);
  const roots = mulberry32(seed+33);
  if (near) for (let i = 0; i < 6; i++) {
    const a = i * 2.4 + roots()*.32, len = .62+roots()*.5;
    stem([V(0,.32+roots()*.26,0), radial(a,.265,.13), radial(a+.19,len*.69,.008),
      radial(a-.05,len,-.065)], [.135,.115,.062,.008], 4);
  }

  // Older limbs spread out under the rising upper crown. The two LODs share
  // fork points, terminal twigs, and the outer three sprays of each cluster.
  for (let i = 0; i < 12; i++) {
    const f = i / 11, a = i * 2.4 + random()*.53;
    const seg = 2.64 + i*.29, index = Math.floor(seg);
    const start = trunk[index].clone().lerp(trunk[index+1],seg-index);
    const reach = (1.58 + .55*random()) * Math.sqrt(1 - f*f);
    const reachY = 2.65 + f*2.12 + random()*.43;
    const fork = radial(a, reach, reachY);
    const crook = start.clone().lerp(fork, .56).add(radial(a + 1.57, random()*.55-.19, random()*.36-.15));
    if (near) {
      const collar = start.clone().lerp(crook,.42).add(radial(a - 1.57,.06, .088));
      const bend = crook.clone().lerp(fork,.59).add(radial(a+1.26,.09,-.05));
      stem([start, collar, crook, bend, fork], [.128-f*.067, .096-f*.057, .062-f*.032, .04-f*.021, .021], 5);
    } else stem([start, fork], [0.096-f*0.046, 0.033], 3);
    for (let j = -1; j <= 1; j++) {
      const angle = a + j * 1.18 + random()*.57-.21;
      const origin = j === -1 ? crook : fork;
      const tip = origin.clone().add(radial(angle, .34 + random()*.33, .23+random()*.42));
      const elbow = origin.clone().lerp(tip,0.5).add(radial(angle+1.57,0.11,0.07));
      if (near) stem([origin, elbow, tip], [0.042,0.027,0.008], 3);
      else stem([j === -1 ? start.clone().lerp(fork, .5) : origin, tip], [0.039,0.008], 3);
      const density = .93 + random()*.14;
      for (let k = 0; k < 6; k++) {
        const dir = angle + k * 2.4 + random()*.98;
        const elevation = (k%3)*.49 - .37 + random()*.47;
        const roll = (random()-.5)*2.1;
        const size = (1.04 + random()*.32)*density, quadrant = Math.floor(random()*4);
        const tint = .68 + random()*.66;
        const farCount = j<0 ? 3 : 4;
        if (near || k<farCount) spray(tip, dir, elevation, roll, size, quadrant, tint);
      }
      if (near && i<5 && j>=0) spray(tip, angle-.28, -.12, .73-j*1.47, .9, i%4, 1.08);
    }
  }
  return { trunk: wood.finish(), crown: leaves.finish() };
}

function treeMaterials(time, quality) {
  const options = { map: sprays(), side: THREE.DoubleSide, alphaTest: .3 };
  if (quality==='high') options.map.anisotropy = 2;
  const foliage = new THREE.MeshLambertMaterial({ ...options, vertexColors: true });
  const leafDepth = new THREE.MeshDepthMaterial({ ...options, depthPacking: THREE.RGBADepthPacking });
  const woodDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  // The sun and camera passes use one deformation and the same clock. Bend
  // in world space to keep neighbouring trees in the same gust.
  function wind(shader) {
    shader.uniforms.windTime = time;
    shader.vertexShader = windGLSL + 'uniform float windTime; attribute float bend;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vec3 p = (instanceMatrix * vec4(position, 1.)).xyz;
      float growth = smoothstep(1.6,6.35,position.y);
      float seed = dot(instanceMatrix[3].xz,vec2(1.23,.61));
      transformed.xz += growth * .29 * vec2(cos(seed),sin(seed));
      transformed.y += growth * .18 * sin(seed + position.x*1.7 + position.z);
      float gust = gustAt(p.xz,windTime);
      float breeze = sin(windTime * 1.83 - p.x * .53 - p.z * .19);
      float flutter = sin(windTime * 4.4 + p.x * 3.5 + p.y * 2.5);
      vec3 sway = vec3(.118,-.018,.044) * (gust-.4) * growth;
      sway += bend * (.58+gust) * (vec3(.052,.018,.02)*breeze + vec3(.017,.033,-.01)*flutter);
      transformed += sway * mat3(instanceMatrix);
    `);
  }
  leafDepth.onBeforeCompile = woodDepth.onBeforeCompile = wind;
  foliage.onBeforeCompile = shader => {
    wind(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      vec4 texel = texture2D(map,vMapUv);
      vec3 blade = texel.rgb / max(.29,texel.a);
      float green = smoothstep(.06,.24,blade.b);
      diffuseColor.a *= texel.a;
      diffuseColor.rgb *= mix(vec3(.19,.075,.05),vec3(1.,1.,.84)*blade.g*blade.g,green);
    `).replace('#include <normal_fragment_begin>', `
      vec3 normal = normalize(vNormal);
      vec3 sky = viewMatrix[1].xyz;
      normal = normalize(normal + cross(normal,sky)*(blade.r-.5)*1.36 + sky*(blade.b-.51)*1.24);
    `).replace('#include <opaque_fragment>', `
      // Sunlit leaf edges transmit warm light towards the observer.
      #if NUM_DIR_LIGHTS > 0
        float facing = dot(normal, directionalLights[0].direction);
        float scattering = max(0., -dot(normalize(vViewPosition), directionalLights[0].direction));
        float glint = smoothstep(.56,.91,blade.g) * green;
        float rim = smoothstep(.02,.91,facing) * pow(scattering, 4.);
        #if NUM_DIR_LIGHTS > 1
          float sideLight = dot(normal,directionalLights[1].direction);
          float edge = 1. - abs(dot(normal,normalize(vViewPosition)));
          rim += smoothstep(.49, .99, sideLight) * (.46+edge*.53);
        #endif
        vec3 sunlight = diffuseColor.rgb*.45 + reflectedLight.directDiffuse*1.54;
        outgoingLight += sunlight * vec3(4.18,1.05,.12) * rim * (.09 + 1.7*glint);
        outgoingLight += diffuseColor.g * vec3(.12,.16,.18) * glint * max(0.,dot(normal,sky));
        ${quality==='low' ? '' : `
          // A wet waxy cuticle catches the sky on the convex side of a leaf.
          // Only exposed leaf tips show the narrow grazing reflection.
          vec3 view=normalize(vViewPosition);
          vec3 reflected=reflect(-view,normal);
          float sheen=smoothstep(.21,.89,dot(reflected,sky));
          float fresnel=1.-abs(dot(view,normal));
          float sunTip=smoothstep(.87,.99,dot(reflected,directionalLights[0].direction));
          float exposed=glint*smoothstep(.022,.135,diffuseColor.g);
          outgoingLight+=exposed*(vec3(.034,.046,.056)*sheen*fresnel*fresnel
                         +vec3(.31,.149,.047)*sunTip*(.22+.78*fresnel));
        `}
      #endif
      #include <opaque_fragment>
    `);
  };
  const map = bark();
  const wood = new THREE.MeshLambertMaterial({
    vertexColors: true, map, bumpMap: quality === 'low' ? null : map, bumpScale: .024,
  });
  wood.onBeforeCompile = shader => {
    wind(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      #if NUM_DIR_LIGHTS > 1
        float edge = 1. - max(0., dot(normalize(vViewPosition),normal));
        float sideLight = max(0.,dot(normal,directionalLights[1].direction));
        outgoingLight += diffuseColor.rgb * vec3(1.3, .54, .15) * sideLight * edge * edge;
      #endif
      #include <opaque_fragment>
    `);
  };
  return { foliage, leafDepth, wood, woodDepth };
}

function addContacts(scene, trees) {
  const map = canvasTexture(128, (ctx, size) => {
    const g = ctx.createRadialGradient(64,64,0,64,64,64);
    g.addColorStop(0,'rgba(10,7,3,.9)');
    g.addColorStop(0.17,'rgba(15,12,8,.58)');
    g.addColorStop(0.45,'rgba(20,17,11,.22)');
    g.addColorStop(1,'rgba(20,17,11,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0,0,size,size);
  });
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const ground = new THREE.InstancedMesh(new THREE.PlaneGeometry(3.1,3.1).rotateX(-Math.PI/2), material, trees.length);
  const m = new THREE.Matrix4();
  trees.forEach(({x, z, s}, i) => ground.setMatrixAt(i, m.makeScale(s,1,s).setPosition(x, z === -125 ? 0.122 : 0.062, z)));
  scene.add(ground);
}

export function buildTrees(scene, MAP, { quality = 'medium' } = {}) {
  const random = mulberry32(3291), time = { value: 0 };
  const { foliage, leafDepth, wood, woodDepth } = treeMaterials(time,quality);
  const limit = quality === 'low' ? 25 : quality === 'high' ? 65 : 42;
  const batches = [];
  const projection = new THREE.Matrix4(), frustum = new THREE.Frustum();
  // The sun moves with the camera at a fixed angle. Include the entire
  // projected shadow in each culling box so offscreen trees can cast into view.
  const sun = scene.children.find(child => child.isDirectionalLight && child.castShadow);
  const shadow = sun ? sun.target.position.clone().sub(sun.position) : V(0,-1,0);
  shadow.divideScalar(Math.max(.01,-shadow.y));
  const poses = MAP.trees.map(({x, z, s, red}) => {
    const atCenter = Math.abs(x) < 5 && z < 0 && z > -13;
    const height = (0.96 + random()*.13) * s * (atCenter ? .74 : 1);
    const width = (.91 + random()*.13) * s * (atCenter ? .68 : 1);
    const depth = width * (.96 + .12*Math.sin(x+z*.5));
    const transform = new THREE.Matrix4().makeRotationY((random()+.25)*TAU).scale(V(width,height,depth)).setPosition(x, z === -125 ? 0.12 : 0.06, z);
    const tint = new THREE.Color(red ? 0xc16638 : 0x859e64).offsetHSL((random()-0.5)*.042, 0, (random()-0.5)*.085);
    const r = 4.9*Math.max(width,depth), h = 7.7*height;
    const bounds = new THREE.Box3(V(x-r,0,z-r), V(x+r,h,z+r));
    bounds.expandByPoint(V(x-r,h,z-r).addScaledVector(shadow,h));
    bounds.expandByPoint(V(x+r,h,z+r).addScaledVector(shadow,h));
    return { x, z, transform, tint, bounds, visible: true, near: false, variant: random() < 0.5 ? 0 : 1 };
  });

  for (const variant of [0,1]) for (const near of [false,true]) {
    const geometry = treeGeometry(52 + 119 * variant, near);
    const trunks = new THREE.InstancedMesh(geometry.trunk, wood, poses.length);
    const crowns = new THREE.InstancedMesh(geometry.crown, foliage, poses.length);
    trunks.customDepthMaterial = woodDepth;
    crowns.customDepthMaterial = leafDepth;
    trunks.castShadow = crowns.castShadow = near || quality !== 'low';
    trunks.receiveShadow = crowns.receiveShadow = true;
    scene.add(trunks, crowns);
    batches.push({ trunks, crowns, variant, near });
  }
  addContacts(scene, MAP.trees);

  function distribute() {
    for (const {trunks, crowns, variant, near} of batches) {
      let i = 0;
      for (const t of poses) if (t.visible && t.variant === variant && t.near === near) {
        trunks.setMatrixAt(i, t.transform);
        crowns.setMatrixAt(i, t.transform);
        crowns.setColorAt(i++, t.tint);
      }
      for (const mesh of [trunks, crowns]) {
        mesh.count = i;
        mesh.visible = i > 0;
        mesh.instanceMatrix.needsUpdate = true;
        if (i) mesh.computeBoundingSphere();
      }
      if (i) crowns.instanceColor.needsUpdate = true;
    }
  }
  distribute();
  return (seconds, camera) => {
    time.value = seconds;
    const {x,z} = camera.position;
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let dirty = false;
    for (const tree of poses) {
      // Hysteresis prevents LOD flicker around the transition distance.
      const d2 = (tree.x - x)**2 + (tree.z - z)**2;
      const visible = frustum.intersectsBox(tree.bounds);
      const near = d2 < (limit + (tree.near ? 3 : 0))**2;
      if (near !== tree.near || visible !== tree.visible) {
        tree.near = near;
        tree.visible = visible;
        dirty = true;
      }
    }
    if (dirty) distribute();
  };
}
