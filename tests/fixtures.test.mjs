import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { buildMap } from '../src/map.js';
import { buildProps } from '../src/props.js';
import { fixtureGeometry, fixtureMaterial } from '../src/fixtures.js';

test('flaked coatings reuse the dirt map and vary both metalness and roughness', () => {
  const noise=new THREE.Texture();
  for (const quality of ['low','medium','high']) {
    const mat=fixtureMaterial('paint',noise,quality);
    assert.equal(mat.map,noise);
    assert.equal(mat.roughnessMap,null);
    assert.equal(mat.metalnessMap,null);
    const shader={...THREE.ShaderLib.standard,uniforms:{}};
    mat.onBeforeCompile(shader);
    const detailed=quality!=='low';
    assert.equal(/roughnessFactor\s*=.*oxide.*bright/.test(shader.fragmentShader),detailed);
    assert.equal(/metalnessFactor\s*=.*oxide.*bright/.test(shader.fragmentShader),detailed);
    mat.dispose();
  }
  noise.dispose();
});

function bounds(mesh) {
  const g = mesh.geometry, position = g.attributes.position;
  for (const attr of Object.values(g.attributes)) {
    assert.equal(attr.count, position.count);
    assert.ok(attr.array.every(Number.isFinite), mesh.name);
  }
  assert.ok(g.index.count > 0 && g.index.count % 3 === 0);
  assert.ok(g.index.array.every(i => i < position.count), mesh.name);
  g.computeBoundingBox();
  const matrix = new THREE.Matrix4();
  return Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, matrix);
    return g.boundingBox.clone().applyMatrix4(matrix);
  });
}

test('fractured concrete caps stay closed with chipped edges and level centres', () => {
  const down = new THREE.Vector3(0,-1,0);
  for (const key of ['block','barrier']) {
    const mesh = new THREE.Mesh(fixtureGeometry(key,'high'));
    let chipped = false;
    for (let i=-38;i<=38;i++) {
      const x = i/100;
      const hit = new THREE.Raycaster(new THREE.Vector3(x,1.1,0),down).intersectObject(mesh)[0];
      assert.ok(hit && Math.abs(hit.point.y-1)<.0001, key + ' has a hole in its cap');
      const z = key==='block' ? .43 : .125;
      const lip = new THREE.Raycaster(new THREE.Vector3(x,1.1,z),down).intersectObject(mesh)[0];
      assert.ok(lip && lip.point.y > .85, key + ' has a hole in its lip');
      if (lip.point.y < .999) chipped = true;
    }
    assert.ok(chipped, key + ' should have a broken lip');
  }
});

test('fixture wear is deterministic and the low preset retains simple prototypes', () => {
  for (const key of ['barrier','block','hesco','cabinet','container','container-blue']) {
    const low = fixtureGeometry(key,'low');
    const mesh = fixtureGeometry(key,'high'), repeat = fixtureGeometry(key,'high');
    assert.deepEqual(mesh.attributes.position.array, repeat.attributes.position.array);
    assert.ok(low.index.count < mesh.index.count, key);
    assert.ok(mesh.index.count / 3 < 2000, key);
    const normal = mesh.attributes.normal;
    for (let i=0;i<normal.count;i++) {
      assert.ok(Math.abs(Math.hypot(normal.getX(i),normal.getY(i),normal.getZ(i))-1)<.0001,
        key + ' has a degenerate normal');
    }
  }
});

for (const quality of ['low', 'medium', 'high']) {
  test(`park fixtures (${quality}) preserve stepped tops and map footprints`, () => {
    const map = buildMap(), scene = new THREE.Scene();
    const props = map.props.filter(p => ['barrier','block','crate','container','hesco'].includes(p.type));
    const original = structuredClone(props);
    buildProps(scene, { ...map, props }, { quality });
    assert.deepEqual(props, original);

    const meshes = scene.children.filter(o => o.isInstancedMesh && o.material.depthWrite);
    const boxes = meshes.flatMap(bounds);
    const cabinet = scene.getObjectByName('props/cabinet');
    assert.ok(cabinet?.count > 0, 'no electrical cabinets');
    // A cabinet spans two adjacent tall cells. Its neighbouring step must
    // remain walkable at the original lower height.
    for (const box of bounds(cabinet)) {
      const cells = props.filter(p => p.type === 'crate' &&
        box.containsPoint(new THREE.Vector3(p.x, p.h/2, p.z)));
      assert.equal(cells.length, 2);
      assert.ok(Math.abs(box.max.z-box.min.z-cells[0].d-cells[1].d) < .03);
    }
    // Sample near the four corners and centre. This also covers independent
    // stacked crates, split baskets and the rotated container prototypes.
    for (const {type,x,z,w,d,h} of props) {
      for (const [dx,dz] of [[0,0],[-1,-1],[1,-1],[1,1],[-1,1]]) {
        const px = x+dx*(w/2-.04), pz = z+dz*(d/2-.04);
        const here = boxes.filter(b => b.min.x-.001<=px && b.max.x+.001>=px &&
          b.min.z-.001<=pz && b.max.z+.001>=pz);
        const top = Math.max(...here.map(b => b.max.y));
        assert.ok(Math.abs(top-h)<.015, `${type} at ${px},${pz} expected ${h}m, got ${top}m`);
      }
    }
  });
}
