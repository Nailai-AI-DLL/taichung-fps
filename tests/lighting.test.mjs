import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { createLighting } from '../src/lighting.js';
import { meterResponse, meterSize } from '../src/film.js';
import { bakeGroundLight } from '../src/irradiance.js';
import { graphicsProfile } from '../src/graphics.js';
import { duskSun, shadowGrid } from '../src/daylight.js';
import { canopyLight } from '../src/canopy.js';

test('diagonal walks shift fixed landmarks by whole texels in sun space', () => {
  const sun=new THREE.Vector3().copy(duskSun), target=new THREE.Vector3();
  const point=new THREE.Vector3(2.37,4.1,-9.2);
  for(const quality of ['low','medium','high']) {
    const {span,shadow}=graphicsProfile('?quality='+quality);
    const align=shadowGrid(sun,2*span/shadow);
    const camera=new THREE.OrthographicCamera(-span,span,span,-span,10,220);
    let origin;
    for(let step=0;step<50;step++) {
      const x=step*.046, z=20-step*.031;
      align(target,x,z);
      assert.ok(target.distanceTo(new THREE.Vector3(x,0,z))<=Math.SQRT2*span/shadow);
      camera.position.copy(target).add(sun);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      const pixel=point.clone().project(camera).multiplyScalar(shadow/2);
      origin ??= pixel.clone();
      pixel.sub(origin);
      for(const n of [pixel.x,pixel.y]) assert.ok(Math.abs(n-Math.round(n))<1e-8);
    }
  }
});

test('lateral tree lighting stays local and reuses its target when time is frozen', () => {
  const bounce=new THREE.Vector3(-5,1.72,.89);
  const map={playerStart:{x:0,z:20},blocks:[{green:true,x0:-63,x1:63,z0:-13,z1:42}]};
  assert.equal(canopyLight(map,'low',bounce),null);
  const pass=canopyLight(map,'high',bounce);
  const {canopyMask,castSlope}=pass.uniforms;
  assert.equal(canopyMask.value.format,THREE.RedFormat);
  assert.ok(castSlope.value.x>0 && castSlope.value.y<0);
  const geometry=new THREE.PlaneGeometry(), material=new THREE.MeshBasicMaterial();
  const source=new THREE.Mesh(geometry,material), wind=()=>{};
  const transforms=[[0,20],[0,-125],[84,20]].map(([x,z])=>({
    x,z,variant:0,transform:new THREE.Matrix4().makeTranslation(x,.06,z)
  }));
  pass.add({trunks:source,crowns:source,variant:0},transforms,wind);
  const previous={};
  let current=previous, calls=0;
  const renderer={
    getRenderTarget:()=>current, setRenderTarget:t=>{current=t;},
    render(scene) {
      assert.equal(current.texture,canopyMask.value);
      assert.equal(scene.children.length,2);
      for(const mesh of scene.children) {
        assert.equal(mesh.count,1);
        assert.equal(mesh.geometry,geometry);
        assert.equal(mesh.material.onBeforeCompile,wind);
      }
      calls++;
    }
  };
  pass.update(renderer,1,map.playerStart);
  pass.update(renderer,1,{x:-5,z:10});
  pass.update(renderer,2,{x:0,z:-158});
  assert.equal(calls,1);
  pass.update(renderer,2,map.playerStart);
  assert.equal(calls,2);
  assert.equal(current,previous);
  renderer.render=()=>{throw Error('interrupted');};
  assert.throws(()=>pass.update(renderer,3,map.playerStart),/interrupted/);
  assert.equal(current,previous);
});

test('ground lighting separates occlusion from lamp falloff and clips at map edges', () => {
  const map = {
    props:[{x:0,z:0,w:2,d:2,h:1}], trees:[],
    buildings:[{x:24,z:-31,w:34,d:30,style:'gov'}]
  };
  for (const quality of ['low','high']) {
    const field = bakeGroundLight(map,[[207,0]],[[0,0]],quality);
    const {width:n,data} = field.image;
    const index = x=>Math.floor((x/416+.5)*n);
    const at = (x,z,c)=>data[2*(index(x)+n*index(z))+c];
    assert.ok(at(0,0,0)>0 && at(0,0,1)>at(3,0,1));
    assert.ok(at(3,0,1)>0 && at(3,0,0)===0);
    assert.equal(at(8,0,1),0);
    assert.ok(at(24,-14,1)>at(24,14,1));
    assert.ok(at(207,0,1)>0);
    assert.equal(at(-207,0,1),0);
    field.dispose();
  }
});

test('direct rendering needs no off-screen framebuffer', () => {
  for (const quality of ['classic','low']) {
    assert.equal(createLighting({},graphicsProfile('?quality='+quality)),null);
  }
  const medium=graphicsProfile('');
  assert.equal(createLighting({capabilities:{isWebGL2:false}},medium),null);
  const unsupported={capabilities:{isWebGL2:true},extensions:{has:()=>false}};
  assert.equal(createLighting(unsupported,medium),null);
});

test('exposure follows elapsed simulation time, pauses and resets on cuts', () => {
  assert.equal(meterResponse(0,undefined),1);
  assert.equal(meterResponse(7.8,7.8),0);
  assert.equal(meterResponse(.01,7.8),1);
  assert.equal(meterResponse(8.8,7.8),1);
  const one=meterResponse(.1,0), two=meterResponse(.05,0);
  assert.ok(one>0 && one<1);
  assert.ok(Math.abs((1-two)**2-(1-one))<1e-12);
});

test('HDR metering alternates targets, reuses a frozen reading and frees both', () => {
  const time={value:13.5}, meterDraws=[], grades=[];
  const renderer={
    capabilities:{isWebGL2:true},extensions:{has:()=>true},
    getContext:()=>({getInternalformatParameter:()=>[4]}),
    getDrawingBufferSize:v=>v.set(1280,720),
    setRenderTarget(target) { this.current=target; },
    render(mesh) {
      const u=mesh.material.uniforms;
      if (u.response) meterDraws.push([this.current,u.meter.value,u.response.value]);
      else if (u.meter) grades.push(u.meter.value);
    }
  };
  const view={sunOffset:new THREE.Vector3().copy(duskSun),sky:{material:{uniforms:{cloudTime:time}}}};
  const camera=new THREE.PerspectiveCamera(), lighting=createLighting(renderer,graphicsProfile(''),view);
  for(const t of [13.5,13.6,13.6,0]) {
    time.value=t;
    lighting.begin(camera);
    lighting.finish(camera);
  }
  const [[a],[b]]=meterDraws;
  assert.notEqual(a,b);
  assert.deepEqual(meterDraws,[[a,null,1],[b,a.texture,meterResponse(13.6,13.5)],[a,b.texture,1]]);
  assert.deepEqual(grades,[a.texture,b.texture,b.texture,a.texture]);
  let disposed=0;
  for (const target of [a,b]) {
    assert.equal(target.width,meterSize);
    assert.equal(target.height,meterSize);
    assert.equal(target.depthBuffer,false);
    assert.ok(target.texture.generateMipmaps);
    assert.equal(target.texture.type,THREE.HalfFloatType);
    target.addEventListener('dispose',()=>disposed++);
  }
  lighting.dispose();
  assert.equal(disposed,2);
});

test('sun shafts follow the current shadow target and stop inside its bounds', () => {
  for (const quality of ['medium','high']) {
    const profile=graphicsProfile('?quality='+quality);
    let air, grade, airTarget;
    const renderer={
      capabilities:{isWebGL2:true},extensions:{has:()=>true},
      getContext:()=>({getInternalformatParameter:()=>[4]}),
      getDrawingBufferSize:v=>v.set(1920,1080),
      setRenderTarget(target) { this.current=target; },
      render(mesh) {
        const u=mesh.material.uniforms;
        if (u.sunDepth) { air=u; airTarget=this.current; }
        if (u.obscurance && u.meter && !u.response) grade=u;
      }
    };
    const sunShadow={matrix:new THREE.Matrix4(),map:null};
    const view={sunShadow,sunOffset:new THREE.Vector3().copy(duskSun),sky:{material:{uniforms:{}}}};
    const camera=new THREE.PerspectiveCamera();
    const lighting=createLighting(renderer,{...profile,scale:1},view);
    lighting.begin(camera);
    lighting.finish(camera);
    assert.equal(air.scatterRange.value,0);
    assert.deepEqual([airTarget.width,airTarget.height],[480,270]);
    const texture=new THREE.Texture();
    lighting.begin(camera);
    sunShadow.map={texture};
    sunShadow.matrix.makeTranslation(.3,.5,.7);
    lighting.finish(camera);
    assert.equal(air.sunDepth.value,texture);
    assert.deepEqual(air.worldToSun.value,sunShadow.matrix);
    assert.equal(air.scatterRange,grade.scatterRange);
    assert.ok(air.scatterRange.value>30 && air.scatterRange.value<profile.span);
    sunShadow.map=null;
    lighting.begin(camera);
    lighting.finish(camera);
    assert.equal(air.sunDepth.value,null);
    assert.equal(grade.scatterRange.value,0);
    lighting.dispose();
    texture.dispose();
  }
});

test('HDR targets follow drawing buffer and lens changes without multisampling', () => {
  const size=new THREE.Vector2(1201,801);
  const destinations=[];
  const filters=[];
  let uniforms;
  const renderer={
    capabilities:{isWebGL2:true},extensions:{has:()=>true},    getDrawingBufferSize:v=>v.copy(size),
    setRenderTarget:target=>destinations.push(target),
    render:mesh=>{
      uniforms=mesh.material.uniforms;
      if (uniforms.strideUV) filters.push(uniforms);
    }
  };
  const camera=new THREE.PerspectiveCamera(75,1.5,.05,1600);
  const clouds={value:new THREE.Texture()}, cloudTime={value:13.5};
  const view={sunOffset:new THREE.Vector3(-12,25,-106),sky:{material:{uniforms:{clouds,cloudTime}}}};
  const lighting=createLighting(renderer,{...graphicsProfile('?quality=high'),scale:1},view);
  camera.position.set(6,1.67,-148);
  camera.rotation.y=.25;
  camera.updateMatrixWorld();
  lighting.begin(camera);
  lighting.finish(camera);
  const [scene,contact,bright,glow]=destinations;
  function checkBloom() {
    const [near,wide]=filters.splice(0);
    assert.equal(near.source.value,bright.texture);
    assert.equal(wide.source.value,glow.texture);
    // The four bilinear samples form a tent only when the centres of
    // the two grids coincide, including after an odd-sized resize.
    assert.deepEqual([glow.width,glow.height],[bright.width,bright.height]);
    assert.deepEqual(near.strideUV.value.toArray(),[.5/bright.width,.5/bright.height]);
    assert.deepEqual(wide.strideUV.value.toArray(),[1.85/glow.width,1.85/glow.height]);
  }
  checkBloom();
  assert.equal(scene.samples,0);
  assert.equal(scene.depthTexture,uniforms.depthMap.value);
  assert.deepEqual(uniforms.eyeWorld.value,camera.position);
  assert.deepEqual(uniforms.eyeToWorld.value,new THREE.Matrix3().setFromMatrix4(camera.matrixWorld));
  assert.equal(uniforms.slopes,clouds);
  assert.equal(uniforms.windTime,cloudTime);
  assert.deepEqual(uniforms.sunDirection.value,view.sunOffset.clone().normalize());
  assert.equal(view.sunOffset.z,-106);
  assert.deepEqual([contact.width,contact.height],[601,401]);
  // Scene, contact, bright, glow, haze, meter, graded, resolved, canvas.
  const graded=destinations.at(-3), resolved=destinations.at(-2);
  assert.deepEqual([resolved.width,resolved.height],[1201,801]);
  assert.equal(resolved.texture.type,THREE.HalfFloatType);
  assert.equal(uniforms.resolved.value,resolved.texture);
  assert.deepEqual([graded.width,graded.height],[1201,801]);
  assert.equal(graded.depthBuffer,false);
  assert.equal(graded.texture.type,THREE.UnsignedByteType);
  assert.equal(graded.texture.colorSpace,THREE.NoColorSpace);
  assert.notEqual(graded.texture,scene.texture);
  assert.equal(destinations.at(-1),null);
  const initial=uniforms.halfPlane.value.y;
  const focus=uniforms.lensScale.value;
  size.set(3840,2160);
  camera.fov=47;
  camera.updateProjectionMatrix();
  lighting.begin(camera);
  lighting.finish(camera);
  assert.equal(scene.samples,0);
  checkBloom();
  assert.equal(destinations.at(-2),graded);
  assert.deepEqual([graded.width,graded.height],[3840,2160]);
  assert.deepEqual([scene.width,scene.height],[3840,2160]);
  assert.ok(uniforms.halfPlane.value.y<initial);
  const largeFocus=uniforms.lensScale.value;
  assert.ok(largeFocus>focus);
  size.set(7680,4320);
  lighting.begin(camera);
  lighting.finish(camera);
  assert.equal(uniforms.lensScale.value,largeFocus,'focus radius should stop growing at large resolutions');
  assert.equal(destinations.at(-1),null);
  let disposed=false;
  graded.addEventListener('dispose',()=>{ disposed=true; });
  lighting.dispose();
  assert.ok(disposed);
  clouds.value.dispose();
});

test('occlusion under a park lamp is local and coexists with emitted light', () => {
  const field=bakeGroundLight({buildings:[],props:[],trees:[]},[],[[0,0]],'high');
  const {width:n,data}=field.image;
  const centre=2*(n/2*n+n/2);
  assert.ok(data[centre]>0 && data[centre+1]>0);
  assert.equal(data[centre+4],0);
  assert.ok(data[centre+5]>0);
  field.dispose();
});
