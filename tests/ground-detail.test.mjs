import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { buildMap } from '../src/map.js';
import { buildTerrain } from '../src/terrain.js';
import { bakeGroundLight } from '../src/irradiance.js';
import { parkLanterns } from '../src/streets.js';
import { optics } from '../src/optics.js';
import { waterGLSL } from '../src/weather.js';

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
    const places=parkLanterns(scene);
    const groundLight={value:bakeGroundLight(map,[],places,quality)};
    const bounceLight=detailed ? {value:null} : null;
    t.after(()=>{groundLight.value.dispose();bounceLight?.value?.dispose();});
    const update = buildTerrain(scene,map,{
      quality, groundLight, bounceLight, samples:4, wetMask:detailed, sky:{material:{uniforms:{clouds}}},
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
    const water={...THREE.ShaderLib.standard,uniforms:{}};
    pond.material.onBeforeCompile(water);
    assert.ok(water.fragmentShader.includes(waterGLSL));
    assert.ok(optics.includes(waterGLSL));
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
    // Opaque markings and raised surfaces should reject covered asphalt
    // before running the wet road shader.
    const asphalt=lit.find(o=>o.material.map===assets.get('assets/terrain/asphalt.webp'));
    const lawn=lit.find(o=>o!==asphalt);
    assert.ok(asphalt.material.depthTest);
    for(const mesh of [...stripes,lawn]) {
      assert.ok(mesh.renderOrder<asphalt.renderOrder);
      assert.ok(!mesh.material.transparent && mesh.material.depthWrite);
    }
    assert.ok(clouds.value.generateMipmaps);
    for (const mesh of [...stripes,...lit]) {
      const {material} = mesh;
      const shader = {...THREE.ShaderLib.standard,uniforms:{}};
      material.onBeforeCompile(shader);
      assert.equal(shader.uniforms.drainage.value,clouds.value);
      if (lit.includes(mesh)) {
        assert.equal(shader.uniforms.bounceLight,bounceLight ?? undefined);
        assert.equal(!!shader.uniforms.bounceLight?.value,detailed);
        assert.equal(shader.fragmentShader.includes(waterGLSL),detailed);
        assert.equal(shader.uniforms.windTime,water.uniforms.windTime);
        const lights=shader.uniforms.lanterns?.value;
        if (mesh===lawn && detailed) {
          assert.equal(lights.length,places.length);
          for (const [i,[x,z]] of places.entries()) {
            assert.ok(lights[i].distanceTo(new THREE.Vector3(x,2.13,z))<1e-5);
          }
          // Project the nearest lamp through the player's eye onto a
          // horizontal mirror. Its reflection falls in the left rut.
          const {x,z}=map.playerStart;
          const bulb=lights[0], t=(1.67-.06)/(1.67+bulb.y-2*.06);
          const point=new THREE.Vector3(x,1.67,z).lerp(bulb,t);
          assert.ok(Math.hypot(point.x-(x-4.56),point.z-(z-4.63))<.1);
        } else assert.equal(lights,undefined);
        // Only standing water goes to the screen-space reflection pass.
        assert.equal(shader.fragmentShader.includes('gl_FragColor.a=1.-puddle;'),detailed);
        assert.equal(shader.fragmentShader.includes('skyFilm'),detailed && material.map===assets.get('assets/terrain/grass.webp'));
      }
      assert.equal(!!material.normalMap,detailed && lit.includes(mesh));
    }

    const camera = new THREE.PerspectiveCamera();
    camera.position.set(map.playerStart.x,1.67,map.playerStart.z);
    update(camera,13.5);
    assert.equal(water.uniforms.windTime.value,13.5);
    update(camera,0);
    assert.equal(water.uniforms.windTime.value,0);
    const layers = new Set(scene.children.map(o=>o.geometry).filter(g=>g.hasAttribute('bladeEnd')));
    assert.equal(layers.size,3);
    const lods = [...layers].sort((a,b)=>a.index.count-b.index.count);
    for (const [level,g] of lods.entries()) {
      assert.equal(g.attributes.bladeEdge.itemSize,2);
      assert.ok(g.attributes.bladeEdge.array.some(v=>Math.abs(v)>.001));
      const {bladeEnd} = g.attributes;
      assert.equal(bladeEnd.itemSize,2);
      const maturity = new Set();
      for (let i=0;i<bladeEnd.count;i++) {
        assert.ok(bladeEnd.getX(i)>0);
        if (bladeEnd.getY(i)>0) maturity.add(bladeEnd.getY(i));
      }
      assert.equal(maturity.size, detailed && level===2 ? 2 : 0);
      if (detailed && level>0) {
        // A rolled blade has two root vertices, two bright shoulders,
        // then a tip which turns over and hangs below both shoulders.
        const {position:p,bladeEdge:e}=g.attributes;
        const first=lods[level-1].attributes.position.count;
        let bent=0;
        for (let i=first+4;i<p.count;i++) {
          if (bladeEnd.getX(i)!==bladeEnd.getX(i-4) || p.getY(i-4)!==0 || p.getY(i-3)!==0) continue;
          if (p.getY(i)+.005>=Math.min(p.getY(i-1),p.getY(i-2))) continue;
          assert.equal(Math.hypot(e.getX(i),e.getY(i)),0);
          assert.ok(p.getY(i)>.01);
          bent++;
        }
        assert.ok(bent>0);
      }
      // The vertex shader skips hidden blades. A split cutoff would
      // stretch a triangle from a live vertex to the clip corner.
      const indices=g.index.array;
      for (let i=0;i<indices.length;i+=3) {
        for (let j=i+1;j<i+3;j++) {
          assert.equal(bladeEnd.getX(indices[i]),bladeEnd.getX(indices[j]));
          assert.equal(bladeEnd.getY(indices[i]),bladeEnd.getY(indices[j]));
        }
      }
      for (const attr of Object.values(g.attributes)) {
        assert.equal(attr.count,g.attributes.position.count);
        assert.ok(attr.array.every(Number.isFinite));
      }
      if (level>0) {
        // The closer mesh retains all distant blades, including their
        // fade distances, so that swapping a whole patch cannot move them.
        for (const [name,prior] of Object.entries(lods[level-1].attributes)) {
          assert.deepEqual(g.attributes[name].array.subarray(0,prior.array.length),prior.array);
        }
        assert.deepEqual(g.index.array.subarray(0,lods[level-1].index.count),lods[level-1].index.array);
      }
      if (maturity.size) {
        // Tall patches at spawn expose both seed heads. Short ones have none.
        let short=false, mature=false;
        for (const patch of scene.children.filter(o=>o.geometry===g && o.visible)) {
          for (let i=0;i<patch.count;i++) {
            const scaleY=patch.instanceMatrix.array[i*16+5];
            short ||= scaleY<Math.min(...maturity);
            mature ||= scaleY>Math.max(...maturity)+.18;
          }
        }
        assert.ok(short && mature);
      }
      assert.ok(g.index.array.every(i=>i<g.attributes.position.count));
      g.computeBoundingBox();
      assert.equal(g.boundingBox.min.y,0);
      assert.ok(g.boundingBox.max.y<.12);
    }
    const grass=scene.children.find(o=>layers.has(o.geometry)).material;
    const shader={...THREE.ShaderLib.lambert,uniforms:{}};
    grass.onBeforeCompile(shader);
    const angle=shader.uniforms.pixelAngle;
    grass.onBeforeRender({getRenderTarget:()=>null,domElement:{height:720}},scene,camera);
    const original=angle.value;
    assert.ok(original>0);
    const renderer={getRenderTarget:()=>({height:1440})};
    grass.onBeforeRender(renderer,scene,camera);
    assert.equal(angle.value,original/2);
    camera.fov=35;
    camera.updateProjectionMatrix();
    grass.onBeforeRender(renderer,scene,camera);
    assert.ok(angle.value>0 && angle.value<original/2);
  });
}
