import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { buildTrees } from '../src/trees.js';

// Geometry and culling need no rasterizer. Browser checks exercise the actual
// atlas pixels, shader compilation and shadow render targets.
function stubCanvas(t) {
  if (typeof document !== 'undefined') return;
  const gradient = () => ({ addColorStop() {} });
  const context = {
    save() {}, restore() {}, translate() {}, rotate() {}, clip() {}, rect() {},
    beginPath() {}, moveTo() {}, bezierCurveTo() {}, quadraticCurveTo() {},
    stroke() {}, fill() {}, fillRect() {},
    createLinearGradient:gradient, createRadialGradient:gradient,
  };
  globalThis.document = { createElement:() => ({ getContext:() => context }) };
  t.after(() => { delete globalThis.document; });
}

for (const quality of ['low','medium','high']) {
  test(`trees (${quality}) keep branches, foliage and their shadows aligned across LODs`, t => {
    stubCanvas(t);
    const scene = new THREE.Scene(), sun = new THREE.DirectionalLight();
    sun.position.set(-5,28,-106);
    sun.castShadow = true;
    scene.add(sun);
    const tree = Object.freeze({ x:4, z:0, s:1, red:false });
    const update = buildTrees(scene, { trees:[tree] }, { quality });
    const camera = new THREE.PerspectiveCamera(75,16/9,.05,1600);
    const meshes = scene.children.filter(m => m.isInstancedMesh && m.material.isMeshLambertMaterial);
    const active = () => meshes.filter(m => m.visible && m.count);
    function inspect(z) {
      camera.position.set(tree.x,1.65,z);
      update(2,camera);
      const pair = active();
      assert.equal(pair.length,2);
      assert.deepEqual(pair[0].instanceMatrix.array,pair[1].instanceMatrix.array);
      const matrix = new THREE.Matrix4();
      pair[0].getMatrixAt(0,matrix);
      assert.equal(matrix.elements[12],tree.x);
      assert.equal(matrix.elements[14],tree.z);
      return pair.reduce((n,m) => n + m.geometry.index.count/3,0);
    }
    const near = inspect(10), far = inspect(100);
    assert.ok(near > far && far > 0);
    assert.ok(near < 2800 && far < 600);
    for (const mesh of meshes) {
      const { attributes, index } = mesh.geometry;
      for (const attr of Object.values(attributes)) {
        assert.equal(attr.count,attributes.position.count);
        assert.ok(attr.array.every(Number.isFinite));
      }
      assert.ok(index.array.every(i => i < attributes.position.count));
      const material = mesh.material, shadow = mesh.customDepthMaterial;
      if (material.alphaTest) {
        assert.equal(shadow.map,material.map);
        assert.equal(shadow.alphaTest,material.alphaTest);
      }
      const view = { ...THREE.ShaderLib.lambert, uniforms:{} };
      const depth = { ...THREE.ShaderLib.depth, uniforms:{} };
      material.onBeforeCompile(view);
      shadow.onBeforeCompile(depth);
      assert.equal(view.uniforms.windTime,depth.uniforms.windTime);
      assert.equal(view.uniforms.windTime.value,2);
    }
    // A tree behind the camera can still cast into view at the low sun angle.
    camera.rotation.y = Math.PI;
    assert.equal(inspect(10),near);
    camera.position.z = 100;
    update(3,camera);
    assert.equal(active().length,0);
  });
}
