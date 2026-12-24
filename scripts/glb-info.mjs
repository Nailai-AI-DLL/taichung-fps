// What a .glb spends its bytes on: node scripts/glb-info.mjs assets/models/*.glb
import { readFileSync } from 'node:fs';
for (const f of process.argv.slice(2)) {
  const b = readFileSync(f), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20+n));
  const len = i => j.bufferViews[i].byteLength;
  const images = (j.images||[]).map(i => `${i.name} ${i.mimeType} ${(len(i.bufferView)/1024)|0}K`);
  const seen = new Set(), geo = {};
  for (const m of j.meshes||[]) for (const p of m.primitives) for (const [k,a] of [...Object.entries(p.attributes),['index',p.indices]]) {
    if (seen.has(a)) continue; seen.add(a);
    const c = j.accessors[a], size = {5120:1,5121:1,5122:2,5123:2,5125:4,5126:4}[c.componentType]*{SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[c.type]*c.count;
    geo[k] = (geo[k]||0)+size;
  }
  const verts = (j.meshes||[]).flatMap(m=>m.primitives).reduce((s,p)=>s+j.accessors[p.attributes.POSITION].count,0);
  const tris = (j.meshes||[]).flatMap(m=>m.primitives).reduce((s,p)=>s+(p.indices===undefined?0:j.accessors[p.indices].count/3),0);
  console.log(f, `${(b.length/1024)|0}K json ${(n/1024)|0}K verts ${verts} tris ${tris} anims ${(j.animations||[]).length} ext ${j.extensionsUsed||''}\n  `,
    images.join(' | '), '\n  ', Object.entries(geo).map(([k,v])=>`${k} ${(v/1024)|0}K`).join(' '));
}
