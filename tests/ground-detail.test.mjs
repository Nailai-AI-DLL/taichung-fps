import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { buildMap } from '../src/map.js';
import { buildTerrain } from '../src/terrain.js';

// Real geometry and materials, with a stub for the one painted paving tile.
// The browser check exercises the compiled shaders and actual terrain assets.
for (const quality of ['low','medium','high']) {
  test(`ground (${quality}) keeps stripe wear in metres and shares the drainage texture`, t => {
    if (typeof document==='undefined') {
      globalThis.document = { createElement:() => ({getContext:() => ({fillRect() {}})}) };
      t.after(()=>{delete globalThis.document;});
    }
    const scene = new THREE.Scene(), map = buildMap(), assets = new Map();
    const clouds = {value:null};
    const detailed = quality!=='low';
    const update = buildTerrain(scene,map,{
      quality, samples:4, wetMask:detailed, sky:{material:{uniforms:{clouds}}},
      loadTexture(path) {
        assert.ok(!assets.has(path));
        const texture = new THREE.Texture();
        assets.set(path,texture);
        return texture;
      }
    });
    assert.equal(assets.size,detailed ? 4 : 2);
    const stripes = scene.children.filter(o=>o.geometry.hasAttribute('stripeOffset'));
    const pond = scene.children.find(o=>o.geometry.type==='CircleGeometry');
    assert.equal(pond.material.blending,detailed ? THREE.CustomBlending : THREE.NormalBlending);
    if(detailed) {
      assert.equal(pond.material.blendSrcAlpha,THREE.ZeroFactor);
      assert.equal(pond.material.blendDstAlpha,THREE.OneMinusSrcAlphaFactor);
    }
    assert.equal(stripes.length,2);
    const widths = new Set();
    for (const {geometry} of stripes) {
      const {stripeOffset,position} = geometry.attributes;
      assert.equal(stripeOffset.count,position.count);
      for (let i=0;i<position.count;i+=4) {
        const w = position.getX(i+2)-position.getX(i);
        const d = position.getZ(i+2)-position.getZ(i);
        const measure = j => w<d ? position.getX(j) : position.getZ(j);
        const mid = (measure(i)+measure(i+2))/2;
        for (let j=i;j<i+4;j++) {
          assert.ok(Math.abs(measure(j)-mid-stripeOffset.getX(j))<.00002);
        }
        widths.add(Math.round(Math.min(w,d)*100));
      }
    }
    assert.deepEqual(widths,new Set([11,14,16,46]));

    const lit = scene.children.filter(o=>!stripes.includes(o) &&
      (o.material.map===assets.get('assets/terrain/grass.webp') ||
       o.material.map===assets.get('assets/terrain/asphalt.webp')));
    assert.equal(lit.length,2);
    assert.ok(clouds.value.generateMipmaps);
    for (const mesh of [...stripes,...lit]) {
      const {material} = mesh;
      const shader = {...THREE.ShaderLib.standard,uniforms:{}};
      material.onBeforeCompile(shader);
      assert.equal(shader.uniforms.drainage.value,clouds.value);
      assert.equal(!!material.normalMap,detailed && lit.includes(mesh));
    }

    const camera = new THREE.PerspectiveCamera();
    camera.position.set(map.playerStart.x,1.67,map.playerStart.z);
    update(camera,0);
    const layers = new Set(scene.children.map(o=>o.geometry).filter(g=>g.hasAttribute('bladeEnd')));
    assert.equal(layers.size,3);
    for (const g of layers) {
      for (const attr of Object.values(g.attributes)) {
        assert.equal(attr.count,g.attributes.position.count);
        assert.ok(attr.array.every(Number.isFinite));
      }
      assert.ok(g.index.array.every(i=>i<g.attributes.position.count));
      g.computeBoundingBox();
      assert.equal(g.boundingBox.min.y,0);
      assert.ok(g.boundingBox.max.y<.12);
    }
  });
}
