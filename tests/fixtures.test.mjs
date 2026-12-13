import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { buildMap } from '../src/map.js';
import { buildProps } from '../src/props.js';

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
