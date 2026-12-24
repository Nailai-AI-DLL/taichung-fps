// What the fighting left behind: shell hits on the facades, craters, rubble, broken glass, soot and standing fires.
// Only looks. Everything here is low enough to walk over, and neither colliders nor paths know about it.
// Positions come from the map alone, so every player and every quality level sees the same street.
import * as THREE from '../vendor/three.module.min.js';
import { mulberry32 } from './core.js';
import { particleAtlas, particleFragment } from './effects.js';
import { vehicleState } from './props.js';

const { abs, cos, floor, hypot, max, min, sin, PI } = Math;
const LIMIT = 190;

// One hit at most on each building: on the side that faces City Hall Square, where players spend their time.
export function blastSites(MAP) {
  const sites = [];
  MAP.buildings.forEach((building, i) => {
    const { x, z, w, d, h, style } = building, rng = mulberry32(911 + i * 37);
    if (style === 'opera' || abs(x) > LIMIT || abs(z) > LIMIT) return;
    if (rng() > (style === 'gov' || style === 'mall' ? 1 : .62)) return;
    const dx = -x, dz = -20 - z;
    // A tower next to its neighbour shows its front, not the gap between them.
    const alongX = abs(dx) - w / 2 > abs(dz) - d / 2 && style !== 'gov';
    const nx = alongX ? Math.sign(dx) : 0, nz = alongX ? 0 : Math.sign(dz) || 1;
    const width = alongX ? d : w, u = (rng() - .5) * width * .62;
    const r = style === 'gov' ? 6.5 : 4.5 + rng() * 4;
    const y = min(h - 4, style === 'gov' ? (x < 0 ? 31 : 14) : 7 + rng() ** 1.4 * 24);
    sites.push({ building, x: x + (alongX ? nx * w / 2 : u), y, z: z + (alongX ? u : nz * d / 2), nx, nz, r });
  });
  return sites;
}

// Craters keep to the open road and the paved squares, away from cover, the command post and where enemies arrive.
export function craterSites(MAP) {
  const rng = mulberry32(5519), sites = [], spawns = Object.values(MAP.spawns).flat();
  const clear = (x, z, r) =>
    !MAP.props.some((p) => abs(p.x - x) < p.w / 2 + r && abs(p.z - z) < p.d / 2 + r) &&
    !MAP.buildings.some((b) => abs(b.x - x) < b.w / 2 + r + 2 && abs(b.z - z) < b.d / 2 + r + 2) &&
    !MAP.trees.some((t) => hypot(t.x - x, t.z - z) < r + 1) && !spawns.some(([a, b]) => hypot(a - x, b - z) < 6) &&
    !MAP.blocks.some((b) => b.green && x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r) && abs(z + 125) > 2 + r &&
    // Not across a kerb, where road and pavement differ in height
    !MAP.blocks.some((b) => [b.x0, b.x1].some((e) => abs(e - x) < r && z > b.z0 - r && z < b.z1 + r) || [b.z0, b.z1].some((e) => abs(e - z) < r && x > b.x0 - r && x < b.x1 + r));
  const add = (x, z, r) => {
    if (abs(x) > LIMIT || abs(z) > LIMIT || !clear(x, z, r * 1.35) || sites.some((s) => hypot(s.x - x, s.z - z) < 9)) return;
    sites.push({ x, z, r, y: MAP.blocks.some((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) ? .06 : 0 });
  };
  // City Hall Square first, then along every road
  for (let i = 0; i < 40 && sites.length < 6; i++) add((rng() - .5) * 90, -28 - rng() * 28, 1.3 + rng() * .9);
  for (const road of MAP.roads) for (let t = -180; t < 180; t += 17 + rng() * 26) {
    const lateral = road.c + (rng() - .5) * road.w * .62, r = 1.2 + rng() * 1.1;
    road.axis === 'x' ? add(t, lateral, r) : add(lateral, t, r);
  }
  return sites;
}

// Which wrecks still burn. A handful only: each one is a landmark, and smoke costs fill rate.
export function fireSites(MAP) {
  const wrecks = MAP.props.filter((p) => (p.type === 'car' || p.type === 'bus') && vehicleState(p).burnt);
  const near = (p) => hypot(p.x, (p.z + 20) * .8), sites = [];
  for (const p of wrecks.sort((a, b) => near(a) - near(b))) {
    if (sites.length >= 9 || sites.some((s) => hypot(s.x - p.x, s.z - p.z) < 34)) continue;
    sites.push({ x: p.x, y: p.type === 'bus' ? 1.5 : .62, z: p.z, size: p.type === 'bus' ? 1.5 : 1, flames: sites.length % 3 !== 2, car: true, w: p.w, d: p.d });
  }
  // Two upper floors smoulder.
  for (const s of blastSites(MAP).filter((s) => s.y > 12).slice(0, 2)) sites.push({ x: s.x - s.nx * .4, y: s.y - s.r * .2, z: s.z - s.nz * .4, size: 1.5, flames: false, car: false });
  return sites;
}

// ------------------------------------------------------------------ solids
// A broken block of concrete: the solid between a skewed box and a few random planes. Every face is flat and every
// edge sharp, for some forty triangles.
export function lump(seed, flat) {
  const rng = mulberry32(seed), R = (a, b) => a + rng() * (b - a), planes = [];
  for (const axis of [0, 1, 2]) for (const s of [-1, 1]) planes.push({ n: new THREE.Vector3(...[0, 1, 2].map((k) => k === axis ? s : R(-.24, .24))).normalize(), d: (axis === 1 && flat ? .30 : .62) * R(.8, 1.15) });
  for (let i = 0; i < 6; i++) planes.push({ n: new THREE.Vector3(R(-1, 1), R(-.7, .7), R(-1, 1)).normalize(), d: R(.5, .72) });
  const positions = [], normals = [];
  for (const { n, d } of planes) {
    const u = new THREE.Vector3(abs(n.y) < .9 ? 0 : 1, abs(n.y) < .9 ? 1 : 0, 0).cross(n).normalize(), w = n.clone().cross(u);
    let face = [[-3, -3], [3, -3], [3, 3], [-3, 3]].map(([a, b]) => n.clone().multiplyScalar(d).addScaledVector(u, a).addScaledVector(w, b));
    for (const cut of planes) if (cut.n !== n) {
      const next = [];
      face.forEach((p, i) => {
        const q = face[(i + 1) % face.length], a = p.dot(cut.n) - cut.d, b = q.dot(cut.n) - cut.d;
        if (a <= 0) next.push(p);
        if (a * b < 0) next.push(p.clone().lerp(q, a / (a - b)));
      });
      face = next; if (!face.length) break;
    }
    for (let i = 1; i < face.length - 1; i++) for (const p of [face[0], face[i], face[i + 1]]) { positions.push(p.x, p.y, p.z); normals.push(n.x, n.y, n.z); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return g;
}

// Soot, ash and dust on the ground. .5 leaves the surface alone, less darkens it, more lightens it.
function stainTexture(size) {
  const data = new Uint8Array(size * size * 4 * 4), rng = mulberry32(77);
  const grid = Float32Array.from({ length: 4096 }, rng);
  const value = (x, y) => {
    const i = floor(x), j = floor(y), u = x - i, v = y - j, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v), at = (a, b) => grid[((b & 63) << 6) + (a & 63)];
    return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t;
  };
  const noise = (x, y) => .5 * value(x, y) + .27 * value(x * 2.1, y * 2.1) + .15 * value(x * 4.3, y * 4.3) + .08 * value(x * 9, y * 9);
  for (let tile = 0; tile < 3; tile++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + .5) / size * 2 - 1, v = (y + .5) / size * 2 - 1, r = hypot(u, v), n = noise(u * 5 + 20 + 9 * tile, v * 5 + 20);
    const fade = min(1, max(0, (.98 - r) / .3)), body = min(1, max(0, (1.02 - r - .95 * (n - .32)) * 1.7)) * fade;
    // Soot under a fire; pale dust below a broken wall; the burnt hollow of a crater with rays of thrown earth
    const a = Math.atan2(v, u), ray = noise(30 + 6 * cos(a), 30 + 6 * sin(a)), hollow = max(0, min(1, (.40 - r) / .16)), thrown = max(0, 1 - r / (.35 + 1.15 * max(0, ray - .22))) ** .8 * fade;
    const m = tile === 2 ? .5 - .47 * hollow * (.86 + .3 * n) - .36 * (1 - hollow) * min(1, thrown * 1.5) * (.55 + .8 * n) : tile ? .5 + .17 * body * (.4 + n) - .10 * body * (n > .56) : .5 - .44 * body * (.62 + .5 * n);
    const c = max(0, min(255, Math.round(255 * m))), k = 4 * (y * size * 4 + tile * size + x);
    data[k] = data[k + 1] = data[k + 2] = c; data[k + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size * 4, size);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

// Every loose piece, as plain data. Kept apart from the meshes so that tests can check it.
export function scatter(MAP, density = 1) {
  const chunks = [], shards = [], stains = [], sheets = [], rng = mulberry32(2207), R = (a, b) => a + rng() * (b - a);
  const inside = (x, z) => MAP.buildings.some((b) => abs(b.x - x) < b.w / 2 && abs(b.z - z) < b.d / 2);
  const filled = (x, z, r) => MAP.props.some((p) => abs(p.x - x) < p.w / 2 + r && abs(p.z - z) < p.d / 2 + r);
  const ground = (x, z) => MAP.blocks.some((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) ? .065 : .005;
  const chunk = (x, z, s, lift = 0) => {
    if (inside(x, z) || filled(x, z, s) || abs(x) > 198 || abs(z) > 198) return;
    chunks.push({ x, y: ground(x, z) + s * .22 + lift, z, s, sy: s * R(.55, .95), yaw: R(0, 6.28), tilt: R(-.5, .5), kind: floor(rng() * 4), dark: R(.62, 1.05) });
  };
  for (const s of blastSites(MAP)) {
    const tx = s.nz, tz = -s.nx, n = Math.round((s.y < 12 ? 96 : 70) * density);
    for (let i = 0; i < n; i++) {
      // Thrown outwards: the big pieces lie by the wall, the small ones reach the kerb.
      const far = rng() ** 2.8, along = (rng() + rng() - 1) * s.r * (1 + far), out = .25 + far * 9;
      const size = (.05 + .33 * rng() ** 2.8) * (1 - .6 * far);
      chunk(s.x + tx * along + s.nx * out, s.z + tz * along + s.nz * out, size, far < .03 ? R(0, .1) : 0);
    }
    for (let i = Math.round(70 * density); i--;) {
      const out = .4 + rng() ** 1.5 * 6, along = (rng() + rng() - 1) * s.r * 1.4, x = s.x + tx * along + s.nx * out, z = s.z + tz * along + s.nz * out;
      if (!inside(x, z) && !filled(x, z, 0)) shards.push({ x, y: ground(x, z) + .008, z, s: R(.025, .09), yaw: R(0, 6.28), tilt: R(-.25, .25) });
    }
    stains.push({ x: s.x + s.nx * 2.6, y: ground(s.x + s.nx * 2.6, s.z + s.nz * 2.6), z: s.z + s.nz * 2.6, w: s.r * 1.5, d: s.r * 1.5, tile: 1, yaw: 0 });
  }
  for (const c of craterSites(MAP)) {
    // The rim: slabs of the surface tipped outwards, loose earth between them, and small pieces all around
    const turn = R(0, 6.28), slabs = Math.round(c.r * 11), road = c.y === 0;
    for (let i = 0; i < slabs; i++) {
      const a = turn + (i + R(-.6, .6)) / slabs * 2 * PI, r = c.r * R(.58, 1.08), s = c.r * (.06 + .17 * rng() ** 1.6), x = c.x + cos(a) * r, z = c.z + sin(a) * r;
      if (!filled(x, z, s)) chunks.push({ x, y: ground(x, z) + s * .3, z, s, sy: s * .62, yaw: PI / 2 - a, tilt: -R(.15, .6), kind: 2 + i % 2, dark: road ? R(.18, .34) : R(.42, .72) });
    }
    for (let i = Math.round(70 * density); i--;) {
      const a = R(0, 6.28), r = c.r * R(.45, 1), s = R(.04, .13), x = c.x + cos(a) * r, z = c.z + sin(a) * r;
      if (!filled(x, z, s)) chunks.push({ x, y: ground(x, z) + s * .15, z, s, sy: s * .6, yaw: R(0, 6.28), tilt: R(-.6, .6), kind: floor(rng() * 4), dark: R(.13, .26) });
    }
    for (let i = Math.round(26 * density); i--;) { const a = R(0, 6.28), r = c.r * (1 + rng() ** 1.7 * 2.4); chunk(c.x + cos(a) * r, c.z + sin(a) * r, .025 + .09 * rng() ** 2.5); }
    stains.push({ x: c.x, y: c.y, z: c.z, w: c.r * 2.6, d: c.r * 2.6, tile: 2, yaw: R(0, 6.28) });
  }
  for (const p of MAP.props) if (p.type === 'car' || p.type === 'bus') {
    const { burnt } = vehicleState(p), long = max(p.w, p.d), y = ground(p.x, p.z);
    if (burnt) stains.push({ x: p.x, y, z: p.z, w: p.w * .5 + 1.5, d: p.d * .5 + 1.5, tile: 0, yaw: 0 });
    for (let i = Math.round((burnt ? 46 : 9) * density * long / 4.4); i--;) {
      const side = rng() < .5 ? -1 : 1, spread = .1 + rng() ** 2 * 1.5, t = rng() - .5, out = (p.w > p.d ? p.d : p.w) / 2 + spread;
      const x = p.x + (p.w > p.d ? t * p.w : side * out), z = p.z + (p.w > p.d ? side * out : t * p.d);
      if (!filled(x, z, 0)) shards.push({ x, y: ground(x, z) + .006, z, s: R(.012, .045), yaw: R(0, 6.28), tilt: R(-.3, .3) });
    }
    if (burnt) for (let i = Math.round(7 * density); i--;) chunk(p.x + R(-1, 1) * (p.w / 2 + 1.2), p.z + R(-1, 1) * (p.d / 2 + 1.2), R(.03, .08));
  }
  // Loose paper, blown against the kerbs from the offices
  for (const road of MAP.roads) for (let i = Math.round(34 * density); i--;) {
    const t = R(-180, 180), side = (rng() < .5 ? -1 : 1) * road.w * (.5 - .38 * rng() ** 2.4), x = road.axis === 'x' ? t : road.c + side, z = road.axis === 'x' ? road.c + side : t;
    if (!inside(x, z) && !filled(x, z, .2)) sheets.push({ x, y: ground(x, z) + .012, z, s: R(.10, .16), yaw: R(0, 6.28), tilt: R(-.12, .12), dark: R(.45, .95) });
  }
  return { chunks, shards, stains, sheets };
}

export function buildWreckage(scene, MAP, { quality = 'medium', rubble, sunOffset = new THREE.Vector3(-1, .5, -.4) }) {
  const low = quality === 'low', group = new THREE.Group(), detail = !low;
  group.name = 'wreckage'; scene.add(group);
  const { chunks, shards, stains, sheets } = scatter(MAP, low ? .4 : quality === 'high' ? 1 : .75);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), at = new THREE.Vector3(), size = new THREE.Vector3(), tint = new THREE.Color();
  // By sector, so that a view down one street does not draw the rubble behind it.
  function submit(name, list, geometry, material, { cast = false, reach = 90 } = {}) {
    const sectors = new Map();
    for (const o of list) { const key = floor(o.x / 80) + ',' + floor(o.z / 80); if (!sectors.has(key)) sectors.set(key, []); sectors.get(key).push(o); }
    for (const items of sectors.values()) {
      const cx = items.reduce((s, o) => s + o.x, 0) / items.length, cz = items.reduce((s, o) => s + o.z, 0) / items.length;
      const mesh = new THREE.InstancedMesh(geometry, material, items.length), lod = new THREE.LOD();
      items.forEach((o, i) => {
        q.setFromEuler(e.set(o.tilt ?? 0, o.yaw ?? 0, (o.tilt ?? 0) * .7, 'YXZ'));
        mesh.setMatrixAt(i, m.compose(at.set(o.x, o.y, o.z), q, size.set(o.s, o.sy ?? o.s, o.s)));
        if (o.dark) mesh.setColorAt(i, tint.setScalar(o.dark));
      });
      mesh.castShadow = cast; mesh.receiveShadow = true;
      // World coordinates stay in the instances, because the stone texture is laid out from them.
      lod.position.set(cx, 0, cz); mesh.position.set(-cx, 0, -cz);
      lod.name = 'wreckage/' + name; lod.addLevel(mesh, 0); lod.addLevel(new THREE.Object3D(), reach + 60, .05);
      group.add(lod);
    }
  }
  const lumps = [lump(3, false), lump(8, false), lump(21, true), lump(34, true)];
  lumps.forEach((geometry, kind) => submit('rubble', chunks.filter((c) => c.kind === kind), geometry, rubble, { cast: !low, reach: 80 }));

  const shard = new THREE.BufferGeometry();
  shard.setAttribute('position', new THREE.Float32BufferAttribute([-.6, 0, -.4, .7, 0, -.25, -.1, 0, .75], 3));
  shard.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  const glass = new THREE.MeshStandardMaterial({ color: 0x3f4d50, roughness: .08, metalness: .35, side: THREE.DoubleSide, envMapIntensity: 1.6 });
  submit('glass', shards, shard, glass, { reach: 0 });

  const page = new THREE.PlaneGeometry(1.41, 2, 2, 2).rotateX(-PI / 2), pp = page.attributes.position;
  for (let i = 0; i < pp.count; i++) pp.setY(i, .11 * abs(pp.getX(i)) + .05 * pp.getZ(i) ** 2);
  page.computeVertexNormals();
  submit('paper', sheets, page, new THREE.MeshLambertMaterial({ color: 0xc9c1b2, side: THREE.DoubleSide }), { reach: 0 });

  const plane = new THREE.PlaneGeometry(2, 2).rotateX(-PI / 2);
  const tile = new THREE.InstancedBufferAttribute(new Float32Array(stains.map((s) => s.tile)), 1); plane.setAttribute('tile', tile);
  const ground = new THREE.InstancedMesh(plane, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    // Doubles the product, and leaves alpha alone: it marks wet ground.
    blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { atlas: { value: stainTexture(low ? 128 : 256) } },
    vertexShader: `attribute float tile; varying vec2 vUV;
      void main() { vUV=vec2((tile+.5+position.x*.49)*.25,.5+position.z*.49); gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.); }`,
    fragmentShader: 'uniform sampler2D atlas; varying vec2 vUV; void main() { gl_FragColor=vec4(texture2D(atlas,vUV).rgb,1.); }',
  }), stains.length);
  stains.forEach((s, i) => ground.setMatrixAt(i, m.compose(at.set(s.x, s.y + .017, s.z), q.setFromEuler(e.set(0, s.yaw, 0)), size.set(s.w, 1, s.d))));
  ground.name = 'wreckage/stains'; ground.frustumCulled = false; ground.renderOrder = 3; group.add(ground);

  // The hollow of each crater. The road is flat, so the shader looks along the ray into a bowl below it.
  const holes = craterSites(MAP), pit = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-PI / 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    // Alpha falls where the ground is wet. Loose earth is dry, so the hollow brings it back to one.
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    uniforms: { sun: { value: sunOffset.clone().normalize() } },
    vertexShader: `varying vec2 vAt; varying vec3 vRay; varying float vSeed;
      void main() {
        float scale=length(instanceMatrix[0].xyz); vec4 world=instanceMatrix*vec4(position,1.);
        vAt=position.xz; vRay=(world.xyz-cameraPosition)/scale; vSeed=instanceMatrix[3].x; gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: `uniform vec3 sun; varying vec2 vAt; varying vec3 vRay; varying float vSeed;
      float h(vec2 p) { vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      float n(vec2 p) { vec2 i=floor(p), f=fract(p); f*=f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+1.),f.x),f.y); }
      void main() {
        float a=atan(vAt.y,vAt.x), r=length(vAt);
        float edge=.70+.16*(n(vec2(cos(a),sin(a))*2.6+vSeed)-.5)+.12*(n(vec2(cos(a),sin(a))*9.+vSeed)-.5);
        float cover=1.-smoothstep(edge-.03,edge+.035,r);
        if(cover<=0.) discard;
        const float D=.36;
        vec3 d=normalize(vRay); float R2=edge*edge, k=D/R2;
        float A=k*dot(d.xz,d.xz), B=2.*k*dot(vAt,d.xz)-d.y, C=D*(r*r/R2-1.);
        float t=(-B+sqrt(max(0.,B*B-4.*A*C)))/max(1e-4,2.*A);
        vec3 p=vec3(vAt.x+t*d.x,t*d.y,vAt.y+t*d.z);
        float clod=n(p.xz*7.+vSeed)*.5+n(p.xz*19.-vSeed)*.32+n(p.xz*47.)*.18;
        vec3 normal=normalize(vec3(-2.*k*p.x+2.1*(n(p.xz*11.+3.)-.5),1.,-2.*k*p.z+2.1*(n(p.xz*11.+31.)-.5)));
        // Sun only where it clears the rim
        vec2 leave=p.xz+sun.xz*(-p.y/max(.05,sun.y));
        float lit=max(0.,dot(normal,sun))*(1.-smoothstep(edge-.12,edge+.04,length(leave)));
        float deep=clamp(-p.y/D,0.,1.);
        vec3 earth=mix(vec3(.020,.014,.010),vec3(.088,.064,.045),clod);
        // The upper wall is the broken edge of the road, dark and full of stones.
        float layer=smoothstep(.115,.085,-p.y+.03*(clod-.5)), stone=smoothstep(.58,.70,n(p.xz*31.+vSeed)*.6+n(p.xz*67.)*.4);
        earth=mix(earth,vec3(.013,.012,.012)+vec3(.050,.046,.042)*stone,layer);
        earth*=.55+.9*n(p.xz*88.);
        vec3 c=earth*((.35+.65*normal.y)*mix(1.,.30,deep)*vec3(.70,.66,.70)+lit*vec3(.95,.52,.28));
        // The near lip is seen along its slope: let it fall into shade instead of stretching its grain.
        c*=.25+.75*smoothstep(-.05,.45,dot(normalize(vec3(-2.*k*p.x,1.,-2.*k*p.z)),-d));
        gl_FragColor=vec4(c*${low ? '.9' : '1.'},1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor=vec4(gl_FragColor.rgb*cover,cover);
      }`,
  }), holes.length);
  holes.forEach((c, i) => pit.setMatrixAt(i, m.makeScale(c.r, 1, c.r).setPosition(c.x, c.y + .021, c.z)));
  pit.name = 'wreckage/craters'; pit.frustumCulled = false; pit.renderOrder = 4; group.add(pit);
  return group;
}

// ------------------------------------------------------------------ fires
// Every particle is a function of time, so nothing is updated per frame but one clock. One mesh per fire lets the
// renderer sort and skip them.
export function buildFires(scene, MAP, profile, sunOffset) {
  const low = profile.quality === 'low' || !!profile.preset, high = profile.quality === 'high' && !low;
  const counts = { smoke: low ? 12 : high ? 24 : 18, flame: low ? 9 : 18, ember: low ? 0 : 9 };
  const clock = { value: 0 }, atlas = { value: particleAtlas() }, sun = { value: sunOffset.clone().normalize() };
  function geometry(flames) {
    const g = new THREE.InstancedBufferGeometry(), id = [];
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    // [kind, share of the cycle, random]: smoke 0, flame 1, ember 2
    for (let i = 0; i < counts.smoke; i++) id.push(0, i / counts.smoke, (i * .618034) % 1);
    if (flames) for (const [kind, n] of [[1, counts.flame], [2, counts.ember]]) for (let i = 0; i < n; i++) id.push(kind, i / n, (i * .618034 + .31) % 1);
    g.setAttribute('id', new THREE.InstancedBufferAttribute(new Float32Array(id), 3)); g.instanceCount = id.length / 3;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(4, 9, 1.5), 16);
    return g;
  }
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { atlas, sun, clock },
    vertexShader: `
      attribute vec3 id; uniform float clock;
      varying vec4 vTint; varying vec3 vLook; varying vec2 vUV, vTurn; varying float vFade, vHeat;
      float roll(float n) { return fract(sin(n*91.7+dot(modelMatrix[3].xz,vec2(1.31,2.17)))*43758.5); }
      void main() {
        float size=length(modelMatrix[0].xyz), kind=id.x, period=kind<.5 ? 7.5 : kind<1.5 ? .85 : 2.1;
        float cycle=clock/period+id.y+roll(3.), k=fract(cycle), lap=floor(cycle)+id.z*17.;
        float a=roll(lap), b=roll(lap+.37), c=roll(lap+.71), tile, grow, light=0.; vec3 at; vec2 stretch=vec2(1.);
        vec3 wind=vec3(.92,0.,.33);
        vTurn=vec2(1.,0.); vHeat=0.;
        if(kind<.5) {
          float rise=k*(1.55-.55*k);
          at=vec3((a-.5)*.9,.35+rise*13.,(b-.5)*.9)+wind*(5.6*k*k+1.1*k)*(.8+.4*c);
          at.xz+=vec2(sin(k*7.+a*6.),cos(k*6.+b*6.))*.35*k;
          grow=.38+2.5*pow(k,.72); tile=floor(c*4.);
          float turn=a*6.3+(b-.5)*k*3.; vTurn=vec2(cos(turn),sin(turn));
          // Thin at eye level, so that it hides nobody for long.
          vTint=vec4(vec3(.050,.046,.045)+.10*k,(.42+.46*smoothstep(.05,.25,k))*smoothstep(0.,.05,k)*(1.-smoothstep(.4,1.,k)));
          vLook=vec3(tile,.34*k-.12,0.); vHeat=${'FLAMES'}*.55*max(0.,1.-k*9.);
        } else if(kind<1.5) {
          // The body of the fire is broad and low, single tongues tear off its top.
          float tall=step(.62,c);
          at=vec3((a-.5)*1.7,.24+k*(.62+1.15*tall),(b-.5)*.8)+wind*(.25+.3*tall)*k*k;
          at.x+=.12*sin(k*8.+a*17.)*k;
          grow=(.40+.22*c)*(1.-.5*k); stretch=vec2(.52,1.15+1.1*k);
          float turn=(a-.5)*.5+.22*sin(clock*7.+b*6.); vTurn=vec2(cos(turn),sin(turn));
          tile=floor(b*4.); light=1.; vLook=vec3(tile,.10+.52*k,1.);
          vTint=vec4(mix(vec3(3.1,1.30,.27),vec3(1.7,.26,.025),smoothstep(0.,.8,k)),.62*smoothstep(0.,.10,k)*(1.-smoothstep(.6,1.,k)));
        } else {
          at=vec3((a-.5)*1.1,.3+k*(2.6+2.4*c),(b-.5)*1.1)+wind*1.5*k+vec3(sin(k*11.+a*6.),0.,cos(k*9.+b*6.))*.22;
          grow=.011+.008*c; tile=7.; light=1.; vLook=vec3(tile,0.,1.); vTint=vec4(5.2,1.7,.3,(1.-k)*step(.25,c));
        }
        vec3 centre=(viewMatrix*vec4(modelMatrix[3].xyz+at*size,1.)).xyz; grow*=size;
        if(kind>1.5) grow=max(grow,-centre.z*.0009);
        vec2 corner=position.xy*stretch, turned=vec2(corner.x*vTurn.x-corner.y*vTurn.y,corner.x*vTurn.y+corner.y*vTurn.x);
        vec3 p=centre+grow*vec3(turned,0.);
        // Fade out before a puff fills the view.
        vFade=smoothstep(.5,kind<.5 ? 1.8+.5*grow : 2.5,-centre.z);
        vUV=(vec2(mod(tile,4.),floor(tile/4.))+.5+position.xy*.492)/vec2(4.,2.);
        gl_Position=projectionMatrix*vec4(p,1.);
      }`,
    fragmentShader: particleFragment,
  });
  const meshes = [true, false].map((flames) => {
    const own = material.clone();
    Object.assign(own.uniforms, { atlas, sun, clock });
    own.vertexShader = own.vertexShader.replace('FLAMES', flames ? '1.' : '0.');
    return { geometry: geometry(flames), material: own };
  });
  const list = fireSites(MAP).slice(0, low ? 6 : 20);
  for (const s of list) {
    const { geometry: g, material: own } = meshes[s.flames ? 0 : 1], mesh = new THREE.Mesh(g, own);
    mesh.position.set(s.x, s.y, s.z); mesh.scale.setScalar(s.size); mesh.renderOrder = 19; mesh.name = 'wreckage/fire';
    scene.add(mesh);
  }
  // Firelight on the road, without a light source that every material would have to add up.
  const burning = list.filter((s) => s.flames && s.car);
  // The body keeps the light off the ground below and right beside it.
  const sheet = new THREE.PlaneGeometry(2, 2).rotateX(-PI / 2);
  sheet.setAttribute('body', new THREE.InstancedBufferAttribute(new Float32Array(burning.length ? burning.flatMap((s) => [s.w / 2, s.d / 2]) : [1, 1]), 2));
  const pools = new THREE.InstancedMesh(sheet, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: { clock },
    vertexShader: 'attribute vec2 body; varying vec2 vUV, vOut; varying float vPhase; void main() { vUV=position.xz; vOut=vec2(length(instanceMatrix[0].xyz)*position.x,length(instanceMatrix[2].xyz)*position.z); vOut=abs(vOut)-body; vPhase=instanceMatrix[3].x; gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.); }',
    fragmentShader: `uniform float clock; varying vec2 vUV, vOut; varying float vPhase;
      void main() {
        float r=dot(vUV,vUV), pulse=.78+.13*sin(clock*11.3+vPhase)+.09*sin(clock*23.7+vPhase*3.);
        gl_FragColor=vec4(vec3(.20,.066,.014)*${low ? '.45' : '1.'}*pulse*pow(max(0.,1.-r),1.6)*smoothstep(.12,1.7,length(max(vOut,0.))),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }), Math.max(1, burning.length));
  const m = new THREE.Matrix4();
  burning.forEach((s, i) => pools.setMatrixAt(i, m.makeScale(4.6 * s.size, 1, 4.6 * s.size).setPosition(s.x, .035, s.z)));
  pools.count = burning.length; pools.name = 'wreckage/firelight'; pools.frustumCulled = false; pools.renderOrder = 5; scene.add(pools);
  return (time) => { clock.value = time; };
}
