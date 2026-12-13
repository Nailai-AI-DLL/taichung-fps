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

// A spray's two fixed corners straddle its attachment point. Individual
// blades only have one fixed vertex, so this works at all three LODs.
function branchTips({position,bend}) {
  const tips = [];
  for (let i=0; i+1<position.count; i++) {
    if (bend.getX(i) || bend.getX(i+1)) continue;
    const tip = new THREE.Vector3().fromBufferAttribute(position,i)
      .lerp(new THREE.Vector3().fromBufferAttribute(position,i+1),.5);
    if (!tips.some(p=>p.distanceTo(tip)<1e-5)) tips.push(tip);
  }
  assert.equal(tips.length,36);
  return tips;
}

// Group the moving twig surfaces by the point they retract towards. A leaf
// attached to a neighbouring fork can look fine up close but detach as the
// two shoots retract in different directions.
function twigSurfaces({attributes:{position,shootOffset},index}) {
  const groups=[];
  for (let i=0;i<index.count;i+=3) {
    const a=index.getX(i);
    const delta=new THREE.Vector3().fromBufferAttribute(shootOffset,a);
    if (!delta.lengthSq()) continue;
    const pivot=new THREE.Vector3().fromBufferAttribute(position,a).sub(delta);
    let group=groups.find(g=>g.pivot.distanceTo(pivot)<1e-5);
    if (!group) groups.push(group={pivot,faces:[]});
    group.faces.push(new THREE.Triangle().setFromAttributeAndIndices(position,a,index.getX(i+1),index.getX(i+2)));
  }
  return groups;
}

for (const quality of ['medium','high']) {
  test(`trees (${quality}) retain four distinct branching patterns across distance changes`, t => {
    stubCanvas(t);
    const scene = new THREE.Scene();
    const trees = Array.from({length:24},(_,i)=>({x:i-12,z:0,s:1,red:false}));
    const update = buildTrees(scene,{trees},{quality});
    const target = new THREE.WebGLCubeRenderTarget(32);
    t.after(()=>target.dispose());
    const camera = new THREE.CubeCamera(.2,1600,target);
    const matches = (a,b) => a.every(p=>b.some(q=>p.distanceTo(q)<1e-5));
    function inspect(z) {
      camera.position.set(0,1.65,z);
      update(0,camera);
      const patterns = [], byX = new Map(), matrix = new THREE.Matrix4();
      for (const mesh of scene.children) {
        if (!mesh.isInstancedMesh || !mesh.visible || !mesh.material.alphaTest) continue;
        const tips = branchTips(mesh.geometry.attributes);
        if (!patterns.some(p=>matches(p,tips))) patterns.push(tips);
        for (let i=0; i<mesh.count; i++) {
          mesh.getMatrixAt(i,matrix);
          byX.set(matrix.elements[12],tips);
        }
      }
      assert.equal(patterns.length,4);
      assert.equal(byX.size,trees.length);
      return byX;
    }
    const near = inspect(8);
    for (const lod of [inspect(30),inspect(100)]) {
      for (const {x} of trees) assert.ok(matches(near.get(x),lod.get(x)),`tree x=${x}`);
    }
  });
}

test('tree bark receives the ground bounce without affecting leaf transmission or shadows', t => {
  stubCanvas(t);
  const scene = new THREE.Scene(), bounceLight = {value:null};
  buildTrees(scene,{trees:[{x:0,z:0,s:1,red:false}]},{bounceLight});
  const materials = new Set();
  for (const mesh of scene.children) {
    if (!mesh.isInstancedMesh || !mesh.material.isMeshLambertMaterial) continue;
    materials.add(mesh.material);
    materials.add(mesh.customDepthMaterial);
  }
  assert.equal(materials.size,4);
  for (const material of materials) {
    const bark = material.isMeshLambertMaterial && !material.alphaTest;
    const shader = { ...(material.isMeshDepthMaterial ? THREE.ShaderLib.depth : THREE.ShaderLib.lambert), uniforms:{} };
    material.onBeforeCompile(shader);
    assert.ok(shader.uniforms.windTime);
    assert.equal(shader.uniforms.bounceLight,bark ? bounceLight : undefined);
  }
});

test('high bark relief wraps across the trunk without a seam and follows the grain', t => {
  stubCanvas(t);
  const scene = new THREE.Scene();
  buildTrees(scene,{trees:[{x:0,z:0,s:1}]},{quality:'high'});
  const wood = scene.children.find(m=>m.material.isMeshLambertMaterial && !m.material.alphaTest);
  const {map,bumpMap} = wood.material;
  assert.equal(bumpMap,null);
  assert.equal(map.wrapS,THREE.RepeatWrapping);
  assert.equal(map.wrapT,THREE.RepeatWrapping);
  const {width,height,data} = map.image;
  const sample=(i,j)=>data[4*((j%height)*width+i%width)+3];
  let across=0, along=0, seamU=0, seamV=0, raised=0, grooves=0;
  for(let j=0;j<height;j++) for(let i=0;i<width;i++) {
    const h=sample(i,j);
    if(h<64) grooves++;
    if(h>192) raised++;
    const dx=Math.abs(h-sample(i+1,j)), dy=Math.abs(h-sample(i,j+1));
    across+=dx;
    along+=dy;
    if(i===width-1) seamU+=dx;
    if(j===height-1) seamV+=dy;
  }
  assert.ok(grooves>width*height*.05 && raised>width*height*.12);
  assert.ok(across>along*1.4,'the plates should be elongated along each limb');
  assert.ok(seamU*width<across*1.5 && seamV*height<along*1.5);
});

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
    const near = inspect(10);
    const range = {low:0,medium:17,high:25}[quality];
    if (range) {
      // Crossing the transition in either direction keeps the same geometry
      // until the player has cleared the two metre hysteresis band.
      const [wood,leaves] = active();
      assert.equal(inspect(range+1),near);
      const mid = inspect(range+3);
      assert.equal(inspect(range+1),mid);
      assert.ok(mid<2800 && near>mid && near<(quality==='high' ? 16000 : 6100));
      const midMeshes = active();
      for (const [i,mesh] of [wood,leaves].entries()) {
        const offsets = mesh.geometry.attributes.shootOffset;
        const core = midMeshes[i].geometry.attributes.shootOffset;
        assert.ok(core.array.every(v=>v===0));
        assert.ok(offsets.count>core.count && offsets.array.some(v=>v!==0));
      }
      // Every extra leaf uses eight vertices. Its actual shape, rather than
      // a translucent rectangle, defines the silhouette and shadow.
      const {uv,position,shootOffset} = leaves.geometry.attributes;
      const inner = [], outer = [];
      const groups = twigSurfaces(wood.geometry), closest = new THREE.Vector3();
      assert.equal(groups.length,40); // 36 tips and four hanging branches
      let blades = 0, exposed = 0, twisted = 0;
      for (let i=0; i<uv.count; i++) {
        if (uv.getX(i)<=.5 || uv.getY(i)>=.5) continue;
        const root = new THREE.Vector3().fromBufferAttribute(position,i);
        const tip = new THREE.Vector3().fromBufferAttribute(position,i+1);
        const length = root.distanceTo(tip);
        assert.ok(length>0 && length<.33);
        // Width vectors at the two shoulders should turn along the rib.
        // Coplanar flanks would lose this twist even with curved normals.
        const across=j=>new THREE.Vector3().fromBufferAttribute(position,i+j)
          .sub(new THREE.Vector3().fromBufferAttribute(position,i+j+2));
        if(across(4).angleTo(across(5))>.13) twisted++;
        const offset = new THREE.Vector3().fromBufferAttribute(shootOffset,i);
        if (offset.length()<.52) inner.push(length);
        if (offset.length()>.93) outer.push(length);
        if (offset.length()>1.09) exposed++;
        const pivot = root.clone().sub(offset);
        const group = groups.find(g=>g.pivot.distanceTo(pivot)<1e-5);
        assert.ok(group?.faces.some(f=>f.closestPointToPoint(root,closest).distanceTo(root)<.011),
          'leaf base must sit on a twig with the same LOD pivot');
        for (let j=i; j<i+8; j++) {
          const v = new THREE.Vector3().fromBufferAttribute(position,j);
          v.sub(new THREE.Vector3().fromBufferAttribute(shootOffset,j));
          assert.ok(v.distanceTo(pivot)<1e-5);
        }
        i+=7;
        blades++;
      }
      assert.equal(blades, quality==='high' ? 1440 : 360);
      assert.ok(twisted>blades*.5,'most blades must turn around their midrib');
      assert.ok(exposed>blades*.12,'fine growth must extend beyond the inner sprays');
      // Each shoot tapers into fine growth. Average over differently rolled
      // leaves so individual mature and young leaves may overlap in length.
      const mean = lengths=>lengths.reduce((sum,l)=>sum+l,0)/lengths.length;
      assert.ok(inner.length>0 && outer.length>0);
      assert.ok(mean(outer)<.9*mean(inner),'outer leaves should be finer than inner leaves');
      assert.equal(inspect(range-1),near);
    } else {
      assert.ok(near < 2800);
      assert.ok(active().every(m=>!m.geometry.attributes.shootOffset));
    }
    const far = inspect(100);
    assert.ok(near > far && far > 0 && far < 600);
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
      assert.equal(view.uniforms.treeEye,depth.uniforms.treeEye);
      // Crown transmission belongs only to the detailed colour pass. The
      // depth shader shares wind and silhouette but carries no extra varying.
      const transmit = quality!=='low' && material.alphaTest>0;
      assert.equal(view.vertexShader.includes('crownOffset ='),transmit);
      assert.equal(view.fragmentShader.includes('dot(crownOffset,'),transmit);
      assert.ok(!depth.vertexShader.includes('crownOffset'));
      if (material.alphaTest) {
        for (const samples of [4,0,2,null]) {
          material.onBeforeRender({getRenderTarget:()=>samples===null ? null : {samples}});
          const covered = quality!=='low' && samples>1;
          assert.equal(material.alphaToCoverage,covered);
          assert.equal(view.uniforms.leafCoverage.value,covered);
          assert.equal(shadow.alphaToCoverage,false);
          if (covered) {
            assert.equal(material.blendSrcAlpha,THREE.OneFactor);
            assert.equal(material.blendDstAlpha,THREE.OneMinusSrcAlphaFactor);
          }
        }
      }
    }
    // A tree behind the camera can still cast into view at the low sun angle.
    camera.rotation.y = Math.PI;
    assert.equal(inspect(10),near);
    camera.position.z = 100;
    update(3,camera);
    assert.equal(active().length,0);
    if (range) {
      const target=new THREE.WebGLCubeRenderTarget(32);
      const probe=new THREE.CubeCamera(.2,1600,target);
      probe.position.copy(camera.position);
      update(3,probe);
      assert.equal(active().length,2);
      update(3,camera);
      assert.equal(active().length,0);
      target.dispose();
    }
  });
}
