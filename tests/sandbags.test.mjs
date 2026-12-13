import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { buildMap } from '../src/map.js';
import { buildProps } from '../src/props.js';

function checkGeometry(geometry) {
  const { position } = geometry.attributes;
  for (const attr of Object.values(geometry.attributes)) {
    assert.equal(attr.count, position.count);
    assert.ok(attr.array.every(Number.isFinite), 'non-finite vertex data');
  }
  const index = geometry.index?.array;
  const count = index?.length ?? position.count;
  assert.ok(count > 0 && count % 3 === 0, 'incomplete triangle mesh');
  if (index) assert.ok(index.every(i => i < position.count), 'invalid vertex index');
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < count; i += 3) {
    a.fromBufferAttribute(position, index?.[i] ?? i);
    b.fromBufferAttribute(position, index?.[i + 1] ?? i + 1);
    c.fromBufferAttribute(position, index?.[i + 2] ?? i + 2);
    assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 0, 'zero-area triangle');
  }
}

function checkBounds(actual, expected, tolerance, label) {
  for (const face of ['min', 'max']) for (const axis of ['x', 'y', 'z']) {
    const drift = Math.abs(actual[face][axis] - expected[face][axis]);
    assert.ok(drift <= tolerance, `${label} ${face}.${axis} drifted ${drift} m`);
  }
}

// A bounding box hides gaps between rows. Sample the actual cloth from
// both sides and merge the occupied vertical intervals along the given line.
function checkContact(wall, object, length, height, offset = 0) {
  const ray = new THREE.Raycaster();
  for (let u = -length/2 + .14; u <= length/2 - .14; u += .16) {
    const base = wall.localToWorld(new THREE.Vector3(u, 0, offset));
    const spans = new Map();
    for (const dy of [1, -1]) {
      ray.ray.origin.set(base.x, dy > 0 ? -1 : height + 1, base.z);
      ray.ray.direction.set(0, dy, 0);
      for (const { object: mesh, instanceId, point } of ray.intersectObject(object, true)) {
        const key = mesh.id + '/' + instanceId;
        const span = spans.get(key) ?? [Infinity, -Infinity];
        if (dy > 0) span[0] = Math.min(span[0], point.y);
        else span[1] = Math.max(span[1], point.y);
        spans.set(key, span);
      }
    }
    let top = base.y;
    for (const [bottom, upper] of [...spans.values()].sort((a, b) => a[0] - b[0])) {
      if (bottom >= upper) continue;
      assert.ok(bottom <= top + .005, `gap of ${bottom-top} m at ${base.x}, ${base.z}`);
      top = Math.max(upper, top);
    }
    assert.ok(top >= height - .18, 'missing course');
  }
}

// Compare the actual placements. Equal bounding boxes can still hide a
// misaligned joint when the close and distant batches have different orders.
function courses(object, height) {
  const rows=[[],[],[]];
  const matrix=new THREE.Matrix4();
  for (const mesh of object.children) {
    for (let i=0;i<mesh.count;i++) {
      mesh.getMatrixAt(i,matrix);
      const level=Math.floor(3*matrix.elements[13]/height);
      assert.ok(level>=0 && level<3);
      rows[level].push(matrix.clone());
    }
  }
  for (const row of rows) row.sort((a,b)=>a.elements[12]-b.elements[12]);
  return rows;
}

for (const quality of ['low', 'medium', 'high']) {
  test(`sandbags (${quality}) form a continuous stack in the full scene`, () => {
    const map = buildMap(), scene = new THREE.Scene();
    // Use production prop order so placement gets the same seeded variation.
    buildProps(scene, map, { quality });
    scene.updateMatrixWorld(true);
    const walls = scene.children.filter(o => o.name === 'props/sandbags');
    assert.ok(walls.length > 0);
    for (const wall of walls) {
      const prop = map.props.find(p => p.type === 'sandbag' &&
        p.x === wall.position.x && p.z === wall.position.z);
      let placements;
      for (const { object, distance } of wall.levels) {
        assert.ok(object.children.length <= (distance ? 1 : 4), 'extra draw per wall');
        checkContact(wall, object, Math.max(prop.w, prop.d), prop.h);
        // Also test either side of the wall's centre near the player.
        if (Math.hypot(prop.x-map.playerStart.x,prop.z-map.playerStart.z)<9) {
          for (const offset of [-.13,.13]) {
            checkContact(wall, object, Math.max(prop.w, prop.d), prop.h, offset);
          }
        }
        const rows=courses(object,prop.h-wall.position.y);
        if (!placements) {
          placements=rows;
          const averageLength=row=>row.reduce((total,m)=>
            total+new THREE.Vector3().setFromMatrixScale(m).x,0)/row.length;
          assert.ok(averageLength(rows[0])>averageLength(rows[2]),'lower bags must spread under load');
        } else assert.deepEqual(rows,placements,'a bag moved during the LOD swap');
      }
    }
  });

  test(`sandbags (${quality}) stay aligned with the map across detail levels`, () => {
    const map = buildMap(), scene = new THREE.Scene();
    const props = map.props.filter(p => p.type === 'sandbag');
    assert.ok(props.length > 0);
    const remaining = new Set(props);
    buildProps(scene, { ...map, props }, { quality });
    scene.updateMatrixWorld(true);

    const checked = new Set();
    scene.traverse(wall => {
      if (!wall.isLOD) return;
      const prop = props.find(p => p.x === wall.position.x && p.z === wall.position.z);
      assert.ok(remaining.delete(prop), 'duplicate or misplaced wall');
      const { x, z, w, h, d } = prop;
      const expected = new THREE.Box3(new THREE.Vector3(x - w/2, 0, z - d/2),
        new THREE.Vector3(x + w/2, h, z + d/2));
      assert.ok(wall.levels.length >= 2, 'missing distant mesh');
      let near;
      const costs = wall.levels.map(({ object }) => {
        let triangles = 0;
        object.traverse(mesh => {
          if (!mesh.isMesh) return;
          const g = mesh.geometry;
          if (!checked.has(g)) {
            checkGeometry(g);
            checked.add(g);
          }
          triangles += (g.index?.count ?? g.attributes.position.count) / 3 *
            (mesh.isInstancedMesh ? mesh.count : 1);
        });
        const bounds = new THREE.Box3().setFromObject(object);
        // Allow for knots, compressed fabric and the conservative bounds of
        // rotated instances. Changing detail should move the outline far less.
        checkBounds(bounds, expected, 0.18, 'map');
        if (near) checkBounds(bounds, near, 0.08, 'LOD');
        else near = bounds;
        return triangles;
      });
      assert.ok(costs.at(-1) > 0 && costs.at(-1) < costs[0], 'ineffective distant mesh');
    });
    assert.equal(remaining.size, 0, 'missing sandbag walls');
  });
}
