import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { limitMaps } from '../src/weapon-maps.js';

// Boxes of the models these replaced: hand poses, sight heights and muzzle positions were set for them.
// glTF x is the barrel, y is up, z is the side.
const guns={
  M16:{box:[.4998,.2593,.0364],parts:['body','bolt','lod','magazine','round'],triangles:45000},
  Beretta92:{box:[.4998,.6431,.0779],parts:['body','magazine','round','slide'],triangles:40000},
  M24:{box:[.499,.2246,.0479],parts:['body','bolt','magazine','round'],triangles:40000},
  DesertEagle:{box:[.4998,.5679,.0808],parts:['body','magazine','round','slide'],triangles:40000},
};

for(const [name,want] of Object.entries(guns)) {
  const file=readFileSync(new URL(`../assets/models/${name}.glb`,import.meta.url));
  const gltf=JSON.parse(file.subarray(20,20+file.readUInt32LE(12)));
  const of=nodes=>nodes.flatMap(n=>gltf.meshes[n.mesh].primitives);
  const near=gltf.nodes.filter(n=>n.name!=='lod'), light=gltf.nodes.filter(n=>n.name==='lod');
  const count=list=>list.reduce((n,p)=>n+gltf.accessors[p.indices].count/3,0);

  test(`${name} keeps the box its hand poses and sight height were set for`,()=>{
    const [x,y,z]=want.box;
    for(const nodes of [near,light].filter(n=>n.length)) {
      const at=of(nodes).map(p=>gltf.accessors[p.attributes.POSITION]);
      const low=[0,1,2].map(i=>Math.min(...at.map(a=>a.min[i]))), high=[0,1,2].map(i=>Math.max(...at.map(a=>a.max[i])));
      [-x,0,-z].forEach((v,i)=>assert.ok(Math.abs(low[i]-v)<.002,`low ${i}: ${low[i]}`));
      [x,y,z].forEach((v,i)=>assert.ok(Math.abs(high[i]-v)<.002,`high ${i}: ${high[i]}`));
    }
  });

  test(`${name} has separate moving parts, full surface maps and a bounded size`,()=>{
    assert.deepEqual(gltf.nodes.map(n=>n.name).sort(),want.parts);
    for(const node of gltf.nodes) assert.ok(!node.translation && !node.rotation && !node.scale);
    assert.ok(of(gltf.nodes).every(p=>'TEXCOORD_0' in p.attributes));
    const surface=gltf.materials.find(m=>m.name==='rifle');
    assert.ok(surface.normalTexture && surface.occlusionTexture && surface.pbrMetallicRoughness.baseColorTexture && surface.pbrMetallicRoughness.metallicRoughnessTexture);
    assert.ok(count(of(near))<want.triangles,`${count(of(near))} triangles`);
    // Up to a wave of soldiers holds this one at once.
    if(light.length) assert.ok(count(of(light))<=6000);
    assert.ok(file.length<3.2e6,`${file.length} bytes`);
  });
}

test('every muzzle points the way VIEW says',()=>{
  const source=readFileSync(new URL('../src/weapons.js',import.meta.url),'utf8');
  for(const name of Object.keys(guns)) {
    const muzzle=+source.match(new RegExp(`file: '${name}'.*?muzzle:\\s*(-?1)`))[1];
    const file=readFileSync(new URL(`../assets/models/${name}.glb`,import.meta.url)), gltf=JSON.parse(file.subarray(20,20+file.readUInt32LE(12)));
    const at=gltf.meshes[gltf.nodes.find(n=>n.name==='magazine').mesh].primitives.map(p=>gltf.accessors[p.attributes.POSITION]);
    // On all four guns the magazine sits behind the middle.
    const middle=(Math.min(...at.map(a=>a.min[0]))+Math.max(...at.map(a=>a.max[0])))/2;
    assert.equal(Math.sign(middle),-muzzle,`${name}: magazine at ${middle}`);
  }
});

test('phones, LOW and CLASSIC shrink each shared map once, and small maps stay as they are',()=>{
  let drawn=0, closed=0;
  const canvas=()=>({getContext:()=>({drawImage(){drawn++;}})});
  const texture=(width,height)=>({isTexture:true,source:{data:{width,height,close(){closed++;}}}});
  const shared=texture(2048,2048), wide=texture(2048,1024), small=texture(512,512);
  const meshes=[{material:{map:wide,roughnessMap:shared,metalnessMap:shared}},{material:[{map:small},{aoMap:shared}]},{}];
  limitMaps({traverse:f=>meshes.forEach(f)},1024,canvas);
  assert.deepEqual([shared,wide,small].map(t=>[t.source.data.width,t.source.data.height]),[[1024,1024],[1024,512],[512,512]]);
  assert.deepEqual([drawn,closed],[2,2]);
});
