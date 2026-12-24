import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
const at=p=>new URL('../assets/'+p,import.meta.url);
const sources=JSON.parse(readFileSync(at('phone/sources.json')));
const parse=p=>{const b=readFileSync(at(p));return JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));};

test('phone copies were made from the current files (run scripts/phone-assets.py)',()=>{
  for(const [path,hash] of Object.entries(sources)) {
    assert.equal(createHash('sha256').update(readFileSync(at(path))).digest('hex').slice(0,16),hash,path);
    assert.ok(statSync(at('phone/'+path)).size<statSync(at(path)).size*.75,path);
  }
});
test('phone models keep every node, triangle and clip',()=>{
  for(const path of Object.keys(sources).filter(p=>p.endsWith('.glb'))) {
    const a=parse(path), b=parse('phone/'+path);
    assert.deepEqual(b.nodes,a.nodes); assert.deepEqual(b.meshes,a.meshes);
    assert.equal(b.animations?.length,a.animations?.length);
    a.accessors.forEach((x,i)=>assert.equal(b.accessors[i].count,x.count));
    for(const v of b.bufferViews) assert.equal(v.byteOffset%4,0);
  }
});
test('everything a phone downloads stays within 15 MB',()=>{
  const html=readFileSync(at('../index.html'),'utf8');
  const files=JSON.parse(html.match(/window\.ASSET_V = (\{.*?\});/)[1]);
  const {imports}=JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
  const used=Object.keys(files).filter(p=>!files[p.replace('assets/','assets/phone/')]);
  const total=[...used,...new Set(Object.values(imports).map(u=>u.split('?')[0]))]
    .reduce((n,p)=>n+statSync(at('../'+p)).size,0);
  assert.ok(total<15e6,`${(total/1e6).toFixed(1)} MB`);
});
