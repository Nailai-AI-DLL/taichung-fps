import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { buildCity } from '../src/city.js';

// Only the office interiors need a canvas. The surface channels are packed
// directly on the CPU and the browser suite exercises their actual shaders.
function civicBlock(t, quality, {sky,neighbours=[]}={}) {
  const ctx = {
    save() {}, restore() {}, scale() {}, translate() {}, fillRect() {},
    beginPath() {}, moveTo() {}, quadraticCurveTo() {}, fill() {},
    createLinearGradient:()=>({addColorStop() {}})
  };
  const original = globalThis.document;
  globalThis.document = {createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{
    if (original) globalThis.document=original;
    else delete globalThis.document;
  });
  const scene = new THREE.Scene();
  const map = {
    buildings:[{style:'gov',x:-34,y:0,z:-74,w:34,h:62,d:30},
      {style:'office',x:90,y:0,z:-47,w:25,h:72,d:31},...neighbours],
    labels:[], decos:[{type:'beam',x:0,y:55,z:-74,w:34,h:12,d:30}], playerStart:{x:0,z:20}
  };
  const wetSky = {value:null}, probeReady = {value:false};
  buildCity(scene,map,{quality,wetSky,probeReady,sky});
  const city = scene.children[0];
  const blocks = city.children.find(c=>c.material.isMeshStandardMaterial);
  const windows = city.children.find(c=>c.material.isShaderMaterial);
  return {blocks,windows,stone:blocks.material.map,glass:windows.material,wetSky,probeReady};
}

for(const quality of ['low','medium','high']) {
  test(`city (${quality}) shares stone and glass weathering and follows probe availability`, t=>{
    const {stone,glass,wetSky,probeReady} = civicBlock(t,quality);
    assert.equal(stone,glass.uniforms.stone.value);
    assert.equal(glass.defines.CLOUD_GLASS,undefined);
    assert.equal(stone.colorSpace,THREE.NoColorSpace);
    assert.ok(stone.generateMipmaps);
    assert.equal(stone.wrapS,THREE.RepeatWrapping);
    assert.equal(stone.wrapT,THREE.RepeatWrapping);
    if (quality==='low') {
      assert.equal(glass.uniforms.wetSky,undefined);
      assert.equal(glass.defines.CITY_PROBE,undefined);
      assert.equal(glass.uniforms.parkWalls,undefined);
      assert.equal(glass.uniforms.furniture,undefined);
      assert.equal(glass.defines.FURNISHED,undefined);
    } else {
      assert.equal(glass.uniforms.wetSky,wetSky);
      assert.equal(glass.uniforms.probeReady,probeReady);
      assert.equal(glass.defines.CITY_PROBE,1);
      const furniture=glass.uniforms.furniture.value;
      assert.equal(glass.defines.FURNISHED,1);
      assert.equal(furniture.colorSpace,THREE.SRGBColorSpace);
      assert.ok(furniture.premultiplyAlpha && furniture.generateMipmaps);
      assert.equal(furniture.image.width,quality==='high'?1024:512);
      assert.equal(furniture.image.width,furniture.image.height);
    }
    const {width:n,height,data} = stone.image;
    assert.equal(n,quality==='low'?256:512);
    assert.equal(height,n);
    let across=0, along=0, slopeU=0, slopeV=0;
    for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
      const i=4*(y*n+x);
      across+=Math.abs(data[i+1]-data[4*(y*n+(x+1)%n)+1]);
      along+=Math.abs(data[i+1]-data[4*(((y+1)%n)*n+x)+1]);
      slopeU+=data[i+2]-128;
      slopeV+=data[i+3]-128;
    }
    // Strong vertical correlation in runoff. No aggregate tilt of the fins.
    assert.ok(along>0 && across>4*along);
    assert.ok(Math.abs(slopeU)<n*n && Math.abs(slopeV)<n*n);
    // Stone UV increases upwards. Sample just inside the two edges of
    // every course. Rain tracks should originate underneath the cap.
    let upper=0,lower=0;
    const course=n/8;
    for(let y=0;y<n;y+=course) for(let x=0;x<n;x++) {
      upper+=data[4*((y+course-3)*n+x)+1];
      lower+=data[4*((y+2)*n+x)+1];
    }
    assert.ok(upper>1.12*lower && lower>0,'runoff should taper below each joint');
  });
}

test('glass uses the closest park frontages and shares the sky clock and cloud field', t=>{
  const cloudTime={value:13.5}, clouds={value:new THREE.Texture()};
  const sky={material:{uniforms:{clouds,cloudTime}}};
  const neighbours=[
    {style:'office',x:-108,z:24,w:32,h:52,d:24},
    {style:'office',x:-96,z:60,w:26,h:43,d:31},
    {style:'res',x:16,z:95,w:29,h:37,d:25},
  ];
  const {glass}=civicBlock(t,'high',{sky,neighbours});
  assert.deepEqual(glass.uniforms.probeOrigin.value.toArray(),[0,1.67,20]);
  assert.deepEqual(glass.uniforms.parkWalls.value.toArray(),[-83,-59,77.5,82.5]);
  assert.equal(glass.defines.CLOUD_GLASS,1);
  assert.equal(glass.uniforms.clouds,clouds);
  assert.equal(glass.uniforms.cloudTime,cloudTime);
  clouds.value.dispose();
});

test('low glass skips the cloud field even when the sky has loaded', t=>{
  const sky={material:{uniforms:{clouds:{value:null},cloudTime:{value:0}}}};
  const direct=civicBlock(t,'low',{sky}).glass;
  assert.equal(direct.defines.CLOUD_GLASS,undefined);
  assert.equal(direct.uniforms.clouds,undefined);
});

test('room projection preserves room dimensions on every orientation and opens the south gallery', t=>{
  const {blocks,windows}=civicBlock(t,'high');
  const {position,uv,spec,baySize}=windows.geometry.attributes;
  assert.equal(position.count,baySize.count);
  const point=i=>new THREE.Vector3().fromBufferAttribute(position,i);
  const kinds=new Set();
  let gallery;
  for(let i=0;i<position.count;i+=4) {
    const width=point(i).distanceTo(point(i+1))/uv.getX(i+1);
    const height=point(i).distanceTo(point(i+3))/uv.getY(i+3);
    // Only the towers' upper floors need the projected bronze frame.
    // Its depth follows the shallower recess of the inner elevation.
    const framed=spec.getW(i)===1 && uv.getY(i+3)>1;
    const inward=windows.geometry.attributes.normal.getX(i)>0;
    const expectedDepth=framed ? (inward ? .215 : 1) : 0;
    for(let j=i;j<i+4;j++) {
      assert.ok(Math.abs(baySize.getX(j)-width)<1e-5);
      assert.ok(Math.abs(baySize.getY(j)-height)<1e-5);
      assert.ok(Math.abs(baySize.getZ(j)-expectedDepth)<1e-5);
    }
    kinds.add(spec.getW(i));
    if(spec.getW(i)===3) gallery=point(i);
  }
  assert.deepEqual(kinds,new Set([-4,-1,1,2,3,4]));
  assert.ok(gallery.z>-60);
  // Trace a horizontal sightline at the bottom of the overhead bridge.
  // The soffit still needs to exist behind the gallery, clear of the glass.
  const ray=new THREE.Raycaster(new THREE.Vector3(1.5,49.44,0),new THREE.Vector3(0,0,-1));
  const [first]=ray.intersectObject(blocks,false);
  assert.ok(first && first.point.z<gallery.z-3.3);
});
