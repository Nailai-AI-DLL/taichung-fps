// Broadleaf park trees. Geometry, bark and the four leafy sprays are generated
// once and shared. The map remains the sole source of positions and scale.
import * as THREE from '../vendor/three.module.min.js';
import { mulberry32 } from './core.js';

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

// Each card starts at a real branch tip. Short twigs fan out from a central
// stem. Grayscale leaf shading lets a single atlas serve both parks.
function sprays() {
  const random = mulberry32(3102);
  return canvasTexture(1024, ctx => {
    function leaf(x, y, angle, length) {
      const w = length * (0.065 + random() * 0.16);
      const l = length * (random() * 0.65 + 0.59);
      const sag = (random() - 0.44) * l * 0.65;
      const c = Math.floor(111 + random() * 138);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(l * 0.42, -w, l * 0.65, -w + sag * 0.3, l, sag);
      ctx.bezierCurveTo(l * 0.56, w + sag * 0.3, l * 0.28, w, 0, 0);
      const grad = ctx.createLinearGradient(0, 0, l, 0);
      grad.addColorStop(0, 'rgb(' + c * 0.52 + ',' + c * 0.55 + ',' + c * 0.45 + ')');
      grad.addColorStop(0.6, 'rgb(' + c + ',' + c + ',' + c * 0.91 + ')');
      grad.addColorStop(1, 'rgb(' + c + ',' + c * 0.97 + ',' + c * 0.76 + ')');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(l * 0.5, -w * 0.1, l, sag);
      ctx.lineWidth = 0.9;
      ctx.strokeStyle = 'rgba(255,248,188,0.42)';
      ctx.stroke();
      ctx.bezierCurveTo(l * 0.56, w + sag * 0.3, l * 0.28, w, 0, 0);
      ctx.fillStyle = 'rgba(228,248,255,' + random() * 0.33 + ')';
      ctx.fill();
      ctx.restore();
    }

    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.translate((i % 2) * 512, (i >> 1) * 512);
      ctx.beginPath();
      ctx.rect(5, 5, 502, 502);
      ctx.clip();
      const lean = (random() - 0.5) * 52;
      ctx.strokeStyle = '#77654b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(256, 511);
      ctx.quadraticCurveTo(256, 340, 256 + lean, 112);
      ctx.stroke();
      const branches = 12 + i;
      for (let j = 0; j < branches; j++) {
        const u = j / branches, x = 256 + lean * u * u, y = 435 - u * 329;
        const sign = j % 2 ? -1 : 1;
        const dx = sign * (95 + random() * 89) * (1 - u ** 3);
        const dy = -24 - random() * 78 + (1 - u) * 61;
        const angle = Math.atan2(dy, dx);
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + dx * 0.48, y + dy * 0.8, x + dx, y + dy);
        ctx.stroke();
        for (let k = 0; k < 12; k++) {
          const t = (k + random()) / 12;
          const tilt = (k % 2 ? -1 : 1) * (1.32 - t * 0.81) + (random()-.5) * .99;
          leaf(x + t * dx, y + t * (1.6 - t * 0.6) * dy, angle + tilt, 34 + random() * 25);
        }
      }
      ctx.restore();
    }
  });
}

function bark() {
  const random = mulberry32(1189);
  // Tileable, vertically stretched bands of noise for grooves and mottling.
  const size = 256, data = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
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
        height[z * size + x] += THREE.MathUtils.lerp(lower, upper, y - a);
      }
    }
  }
  for (let i = 0; i < height.length; i++) {
    const value = height[i] + (random() - 0.5) * 25;
    const crack = Math.max(0, 1 - Math.abs(value + 12) / 9);
    const lichen = Math.max(0, height[i] - 20);
    const c = Math.max(17, 84 + value * .86 + 13 * Math.sin(value / 7) - 32*crack);
    data[i*4] = c * 1.16;
    data[i*4+1] = c * .99 + lichen * .8;
    data[i*4+2] = c * .85 + .62*lichen;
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
    vertex(v, normal, u, t, light, sway) {
      p.push(v.x, v.y, v.z);
      n.push(normal.x, normal.y, normal.z);
      uv.push(u, t);
      color.push(light, light, light);
      if (sway !== undefined) bend.push(sway);
      return p.length / 3 - 1;
    },
    quad(a, b, c, d) { indices.push(a, b, d, b, c, d); },
    finish() {
      const g = new THREE.BufferGeometry();
      for (const [name, data, stride] of [['position',p,3], ['normal',n,3], ['uv',uv,2], ['color',color,3]]) {
        g.setAttribute(name, new THREE.Float32BufferAttribute(data, stride));
      }
      if (bend.length) g.setAttribute('bend', new THREE.Float32BufferAttribute(bend, 1));
      g.setIndex(indices);
      g.computeBoundingSphere();
      if (bend.length) g.boundingSphere.radius += 0.14;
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
        const normal = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
        const ridge = Math.cos(5*a + 0.7*i);
        const pos = p.clone().addScaledVector(normal, radii[i] * (1 + 0.105 * ridge));
        const light = Math.min(1, 0.42 + p.y) * (0.9 + 0.2 * ridge);
        const id = wood.vertex(pos, normal, j / sides, distance * (sides < 10 ? 1.64 : 0.72), light);
        if (i && j) wood.quad(id-sides-2, id-sides-1, id, id-1);
      }
    });
  }

  function spray(base, a, elevation, roll, len, quadrant, tint) {
    const up = radial(a, Math.cos(elevation), Math.sin(elevation));
    const right = radial(a + Math.PI/2, 1, 0).applyAxisAngle(up, roll);
    const u = (quadrant % 2) / 2, v = (quadrant >> 1) / 2;
    // Bend the normals across the whole crown to avoid flat, dark card backs.
    function corner(side, t) {
      const pos = base.clone().addScaledVector(up, t*len).addScaledVector(right, side*len*0.53);
      // A slight twist prevents a whole spray from going edge-on at once.
      pos.y += len*t*(.39-.59*t + (quadrant%2 ? .105 : -.105)*side);
      const normal = pos.clone().sub(V(0, 3.5, 0)).normalize().addScaledVector(up, 0.79);
      normal.y += .45 - t*.52;
      const shade = THREE.MathUtils.clamp(0.42 + 0.19*(pos.y-3.3) + t*0.37, 0.22, 1.32);
      return leaves.vertex(pos, normal.normalize(), u + (side + 1)*0.25, v + t*0.5, shade*tint, t);
    }
    const l = corner(-1,0), r = corner(1,0);
    if (near) {
      const a = corner(-1,.56), b = corner(1,.56);
      leaves.quad(l, r, b, a);
      leaves.quad(a, b, corner(1,1), corner(-1,1));
    } else leaves.quad(l, r, corner(1,1), corner(-1,1));
  }

  const trunk = [V(0, -0.07, 0), V(-0.02, 0.2, -0.01), V(0.04, 1.04, -0.04), V(0, 1.93, 0), V(-0.1, 2.54, 0.02), V(0.08, 3.23, -0.09), V(0.11, 4.07, 0)];
  if (near) stem(trunk, [0.39, 0.245, 0.197, 0.168, 0.13, 0.078, 0.02], 15);
  else stem([trunk[0], trunk[3], trunk[5], trunk[6]], [0.25, 0.16, 0.085, 0.02], 5);
  if (near) for (let i = 0; i < 6; i++) {
    const a = i * 2.4;
    stem([V(0,0.29,0), radial(a,0.275,0.085), radial(a+0.14,0.54,-0.01), radial(a-0.08,0.82,-0.06)], [0.12,0.095,0.05,0.005], 5);
  }

  // Both detail levels share the same silhouette and the same main sprays.
  for (let i = 0; i < 13; i++) {
    const f = i / 12, a = i * 2.4 + random() * 0.48;
    const seg = 2.68 + i*.25, index = Math.floor(seg);
    const start = trunk[index].clone().lerp(trunk[index+1],seg-index);
    const reach = (1.63 + 0.61 * random()) * Math.sqrt(1 - f*f);
    const reachY = 2.75 + f*1.74 + random()*0.44;
    const fork = radial(a, reach, reachY);
    const crook = start.clone().lerp(fork, 0.5).add(radial(a + 1.57, random()*0.52, random()*0.45 - 0.12));
    if (near) {
      const collar = start.clone().lerp(crook,.42).add(radial(a - 1.57,.06, .088));
      const bend = crook.clone().lerp(fork,.59).add(radial(a+1.26,.09,-.05));
      stem([start, collar, crook, bend, fork], [.124-f*.067, .094-f*.057, .066-f*.032, .043-f*.021, .023], 6);
    } else stem([start, fork], [0.096-f*0.046, 0.033], 3);
    for (let j = -1; j <= 1; j++) {
      const angle = a + j * 1.08 + random()*0.42;
      const origin = j === -1 ? crook : fork;
      const tip = origin.clone().add(radial(angle, 0.41 + random()*0.32, 0.18+random()*0.53));
      const elbow = origin.clone().lerp(tip,0.5).add(radial(angle+1.57,0.11,0.07));
      if (near) stem([origin, elbow, tip], [0.042,0.027,0.008], 3);
      else stem([j === -1 ? start.clone().lerp(fork, .5) : origin, tip], [0.039,0.008], 3);
      for (let k = 0; k < 6; k++) {
        const dir = angle + k * 2.4 + random()*0.7;
        const elevation = (k%3)*0.57 - 0.51 + random()*0.56;
        const roll = (random()-0.5)*1.72;
        const size = 0.85 + random()*0.58, quadrant = Math.floor(random()*4);
        const tint = 0.72 + random()*0.69;
        if (near || k < 3) spray(tip, dir, elevation, roll, size, quadrant, tint);
      }
    }
  }
  return { trunk: wood.finish(), crown: leaves.finish() };
}

function leafMaterials(time) {
  const options = { map: sprays(), side: THREE.DoubleSide, alphaTest: .32 };
  const material = new THREE.MeshLambertMaterial({ ...options, vertexColors: true });
  const depth = new THREE.MeshDepthMaterial({ ...options, depthPacking: THREE.RGBADepthPacking });
  // The sun and camera passes use one deformation and the same clock. Bend
  // in world space to keep neighbouring trees in the same gust.
  function wind(shader) {
    shader.uniforms.windTime = time;
    shader.vertexShader = 'uniform float windTime; attribute float bend;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vec3 p = (instanceMatrix * vec4(position, 1.)).xyz;
      float breeze = sin(windTime * 1.43 - p.x * .42 - p.z * .19);
      float flutter = sin(windTime * 3.6 + p.x * 3.5 + p.y * 2.5);
      vec3 sway = vec3(.054,.014,.02) * breeze + vec3(.011,.025,-.01) * flutter;
      transformed += (sway * mat3(instanceMatrix)) * bend;
    `);
  }
  depth.onBeforeCompile = wind;
  material.onBeforeCompile = shader => {
    wind(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', `
      // Soften the dark fringe where a mip texel also samples transparent sky.
      diffuseColor.rgb *= 1. + .57*(1. - sampledDiffuseColor.a);
      vec3 normal = normalize(vNormal);
    `).replace('#include <opaque_fragment>', `
      // Sunlit leaf edges transmit warm light towards the observer.
      #if NUM_DIR_LIGHTS > 0
        float facing = dot(normal, directionalLights[0].direction);
        float scattering = max(0., -dot(normalize(vViewPosition), directionalLights[0].direction));
        float glint = smoothstep(.17,.72, sampledDiffuseColor.g);
        float rim = smoothstep(-.48,.8,facing) * pow(scattering, 5.);
        #if NUM_DIR_LIGHTS > 1
          float sideLight = dot(normal,directionalLights[1].direction);
          rim += smoothstep(.3, .97, sideLight) * .26;
        #endif
        vec3 sunlight = diffuseColor.rgb * .81 + reflectedLight.directDiffuse * 2.;
        outgoingLight += sunlight * vec3(3.45, 1.26, .25) * rim * (.18 + 1.78*glint);
        outgoingLight += diffuseColor.g * vec3(.06,.08,.10) * glint;
      #endif
      #include <opaque_fragment>
    `);
  };
  return { material, depth };
}

// One instanced draw for soft contacts, even when shadow texels are larger
// than individual leaves. Reuse each blade's orientation and footprint.
function addContacts(scene, trees, litter) {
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
  const count = litter.reduce((n, mesh) => n + mesh.count, trees.length);
  const ground = new THREE.InstancedMesh(new THREE.PlaneGeometry(3.1,3.1).rotateX(-Math.PI/2), material, count);
  const m = new THREE.Matrix4();
  trees.forEach(({x, z, s}, i) => ground.setMatrixAt(i, m.makeScale(s,1,s).setPosition(x, z === -125 ? 0.122 : 0.062, z)));
  let index = trees.length;
  const footprint = V(.081,1,.034);
  for (const patch of litter) for (let i = 0; i < patch.count; i++) {
    patch.getMatrixAt(i,m);
    m.elements[13] = .062;
    ground.setMatrixAt(index++,m.scale(footprint));
  }
  scene.add(ground);
}

function dryLeaf() {
  const rng = mulberry32(617);
  return canvasTexture(128, ctx => {
    ctx.beginPath();
    ctx.moveTo(10,64);
    ctx.bezierCurveTo(46,-20,86,8,126,53);
    ctx.bezierCurveTo(83,99,54,159,10,64);
    ctx.fillStyle = '#e8d7bf';
    ctx.fill();
    ctx.save();
    ctx.clip();
    for (let i=0; i<650; i++) {
      ctx.fillStyle = rng() > .5 ? 'rgba(63,29,12,.4)' : 'rgba(255,241,225,.4)';
      ctx.fillRect(rng()*128,rng()*128,1+rng()*7,1+rng()*6);
    }
    ctx.strokeStyle = 'rgba(255,248,214,.5)';
    for (let i=0; i<13; i++) {
      const x = 12+i*7;
      ctx.beginPath();
      ctx.moveTo(x,68-.09*x);
      ctx.lineTo(x+37,i%2 ? 8 : 112);
      ctx.stroke();
    }
    ctx.restore();
    ctx.beginPath();
    ctx.moveTo(1,65);
    ctx.quadraticCurveTo(56,72,123,53);
    ctx.strokeStyle = '#fff3c1';
    ctx.lineWidth = 2;
    ctx.stroke();
  });
}

// Curled, two-toned fallen leaves. A few small drifts carry into the clearing.
function addLeafLitter(scene, MAP) {
  const rng = mulberry32(4378), litter = [];
  const blade = new THREE.PlaneGeometry(.19,.083,2,2).rotateX(-Math.PI/2);
  const heights = [.013,.019,.015, .003,0,.023, .004,.009,.034];
  heights.forEach((h,i) => blade.attributes.position.setY(i,h));
  blade.computeVertexNormals();
  const material = new THREE.MeshLambertMaterial({ map: dryLeaf(), alphaTest: .41, side: THREE.DoubleSide });
  const palette = [0xac7249, 0xe6b968, 0x994e36, 0xbe8c61, 0xc49b4c, 0x926647];
  const t = new THREE.Object3D(), color = new THREE.Color();
  for (const block of MAP.blocks.filter(b => b.green)) {
    const inside = ({x,z}) => x > block.x0 + .5 && x < block.x1 - .5 && z > block.z0 + .5 && z < block.z1 - .5;
    const trees = MAP.trees.filter(inside);
    const spawn = inside(MAP.playerStart);
    const scatter = new THREE.InstancedMesh(blade, material, trees.length * 24 + (spawn ? 216 : 0));
    let n = 0;
    function drift(center, patches, radius) {
      for (let j = 0; j < patches; j++) {
        const a = TAU * rng(), r = radius * (.19 + .81 * rng());
        const x = center.x + Math.sin(a)*r, z = center.z + Math.cos(a)*r;
        for (let k = 0; k < 3; k++) {
          t.position.set(x + (rng()-.5)*.89, .063 + rng()*.003, z + (rng()-.5)*.67);
          if (!inside(t.position)) continue;
          t.rotation.y = TAU * rng();
          t.scale.set(.58 + rng()*.84, .32 + rng()*.78, .69 + rng()*.67);
          t.updateMatrix();
          scatter.setMatrixAt(n,t.matrix);
          color.setHex(palette[Math.floor(rng()*palette.length)]);
          scatter.setColorAt(n++,color);
        }
      }
    }
    for (const tree of trees) drift(tree, 8, 4.2*tree.s);
    if (spawn) {
      drift(MAP.playerStart, 48, 9);
      drift({x: MAP.playerStart.x, z: MAP.playerStart.z-3.1}, 24, 4.2);
    }
    scatter.count = n;
    scatter.receiveShadow = true;
    scene.add(scatter);
    litter.push(scatter);
  }
  return litter;
}

export function buildTrees(scene, MAP, { quality = 'medium' } = {}) {
  const random = mulberry32(3291), time = { value: 0 };
  const foliage = leafMaterials(time);
  const map = bark();
  const wood = new THREE.MeshLambertMaterial({
    vertexColors: true, map, bumpMap: quality === 'low' ? null : map, bumpScale: .019,
  });
  // A grazing reflection of the warm sky on the wet bark ridges.
  wood.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      #if NUM_DIR_LIGHTS > 1
        float edge = 1. - max(0., dot(normalize(vViewPosition),normal));
        float sideLight = max(0.,dot(normal,directionalLights[1].direction));
        outgoingLight += diffuseColor.rgb * vec3(1., .44, .16) * sideLight * edge * edge;
      #endif
      #include <opaque_fragment>
    `);
  };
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
    const height = (0.94 + random()*0.12) * s * (atCenter ? 0.7 : 1);
    const width = (0.90 + random()*0.15) * s * (atCenter ? 0.74 : 1);
    const transform = new THREE.Matrix4().makeRotationY(random()*TAU).scale(V(width,height,width)).setPosition(x, z === -125 ? 0.12 : 0.06, z);
    const tint = new THREE.Color(red ? 0xd77040 : 0x91af73).offsetHSL((random()-0.5)*0.051, 0, (random()-0.5)*0.10);
    const r = 4.6*width, h = 7*height;
    const bounds = new THREE.Box3(V(x-r,0,z-r), V(x+r,h,z+r));
    bounds.expandByPoint(V(x-r,h,z-r).addScaledVector(shadow,h));
    bounds.expandByPoint(V(x+r,h,z+r).addScaledVector(shadow,h));
    return { x, z, transform, tint, bounds, visible: true, near: false, variant: random() < 0.5 ? 0 : 1 };
  });

  for (const variant of [0,1]) for (const near of [false,true]) {
    const geometry = treeGeometry(52 + 119 * variant, near);
    const trunks = new THREE.InstancedMesh(geometry.trunk, wood, poses.length);
    const crowns = new THREE.InstancedMesh(geometry.crown, foliage.material, poses.length);
    crowns.customDepthMaterial = foliage.depth;
    trunks.castShadow = crowns.castShadow = near || quality !== 'low';
    trunks.receiveShadow = crowns.receiveShadow = true;
    scene.add(trunks, crowns);
    batches.push({ trunks, crowns, variant, near });
  }
  const litter = addLeafLitter(scene, MAP);
  addContacts(scene, MAP.trees, litter);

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
