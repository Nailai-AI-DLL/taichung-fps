import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { createArms } from '../src/arms.js';
import { buildMap } from '../src/map.js';
import { buildProps } from '../src/props.js';

// Check the packed material at the shader boundary. No separate texture
// reads for gloss, and the stored roughness never leaks into scene alpha.
function checkRoughness(mat) {
  assert.equal(mat.transparent,false);
  assert.equal(mat.roughnessMap,null);
  const shader={...THREE.ShaderLib.standard,uniforms:{}};
  mat.onBeforeCompile(shader);
  assert.match(shader.fragmentShader,/roughnessFactor\s*=.*diffuseColor\.a/);
  assert.match(shader.fragmentShader,/diffuseColor\.a\s*=\s*1\./);
  const {data}=mat.map.image;
  let min=255,max=0,sum=0;
  for (let i=3;i<data.length;i+=4) {
    min=Math.min(min,data[i]);
    max=Math.max(max,data[i]);
    sum+=data[i];
  }
  assert.ok(min>=128 && max-min>25, 'expected a varied, predominantly matte finish');
  return sum/(data.length/4);
}

// At the starting distance a side panel spans roughly 64 pixels in
// height. Average the tangent normals before measuring their tilt so
// individual threads cannot stand in for the much larger gathered folds.
function foldedShoulder({image:{width,data}}) {
  const step=width/64;
  let folds=0,flat=0,nFolds=0,nFlat=0;
  for(let y=0;y<width;y+=step) for(let x=0;x<width;x+=step) {
    const border=Math.min(x,y,width-step-x,width-step-y)/width;
    if (border<.045 || (border>.19 && border<.30)) continue;
    let nx=0,ny=0;
    for(let j=0;j<step;j++) for(let i=0;i<step;i++) {
      const k=4*((y+j)*width+x+i);
      nx+=data[k]-128;
      ny+=data[k+1]-128;
    }
    const tilt=Math.hypot(nx,ny)/(step*step);
    if (border<.19) { folds+=tilt; nFolds++; }
    else { flat+=tilt; nFlat++; }
  }
  assert.ok(folds/nFolds > 4*flat/nFlat);
  return folds/nFolds;
}

test('leather catches more specular light than woven sleeves at both resolutions', () => {
  for (const quality of ['low','high']) {
    const [cotton,leather]=createArms(quality).mesh.material;
    assert.ok(checkRoughness(leather)<checkRoughness(cotton));
  }
});

test('canvas shares a single finish between detail levels and skips extra sampling on low', () => {
  const map=buildMap();
  const props=[map.props.find(p=>p.type==='sandbag')];
  const gathers=[];
  for (const quality of ['low','medium','high']) {
    const scene=new THREE.Scene();
    buildProps(scene,{...map,props},{quality});
    const wall=scene.getObjectByName('props/sandbags');
    const materials=new Set();
    wall.traverse(o=>{if (o.isMesh) materials.add(o.material);});
    assert.equal(materials.size,1);
    const [mat]=materials;
    // Compare the rubbed shoulder with the sheltered centre, excluding
    // the raised seam. Worn fibres should be paler and more matte.
    const {data,width:n}=mat.map.image;
    const shoulder={count:0,light:0,rough:0}, centre={count:0,light:0,rough:0};
    for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
      const d=Math.min(x,y,n-x,n-y)/n;
      const zone=d>.3 ? centre : d>.035 && d<.083 ? shoulder : null;
      if(!zone) continue;
      const i=4*(y*n+x);
      zone.light+=data[i]; zone.rough+=data[i+3]; zone.count++;
    }
    assert.ok(shoulder.light/shoulder.count>centre.light/centre.count+3);
    assert.ok(shoulder.rough/shoulder.count>centre.rough/centre.count+2);
    if (quality==='low') {
      assert.equal(mat.normalMap,null);
      assert.equal(mat.onBeforeCompile,THREE.Material.prototype.onBeforeCompile);
    } else {
      checkRoughness(mat);
      const shader={...THREE.ShaderLib.standard,uniforms:{}};
      mat.onBeforeCompile(shader);
      assert.equal(shader.uniforms.soil.value.image.width,mat.map.image.width);
      assert.equal(mat.normalMap.image.width,mat.map.image.width);
      gathers.push(foldedShoulder(mat.normalMap));
    }
  }
  const [medium,high]=gathers;
  assert.ok(Math.abs(high-medium)<.15*medium,'fold strength should not depend on texture resolution');
});
