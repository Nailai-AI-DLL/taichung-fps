// Turns the rigid kit in assets/models/soldier-gear.glb into one skinned mesh per soldier type.
// Nodes are named <type>_<bone> and share the soldier's rest-pose space, so one draw call carries a whole kit.
import * as THREE from '../vendor/three.module.min.js';

export function buildGear(root, skeleton) {
  const bones = new Map(skeleton.bones.map((b, i) => [b.name.replace(/^mixamorig:?/, ''), i])), found = {};
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh) return;
    const [type, bone] = o.name.split('_');
    if (!bones.has(bone)) throw new Error('gear for an unknown bone: ' + o.name);
    (found[type] ??= []).push({ mesh: o, bone: bones.get(bone) });
  });
  const kits = {};
  for (const [type, parts] of Object.entries(found)) {
    const count = parts.reduce((n, p) => n + p.mesh.geometry.attributes.position.count, 0);
    const out = { position: new Float32Array(count * 3), normal: new Float32Array(count * 3), uv: new Float32Array(count * 2) };
    const joints = new Uint16Array(count * 4), weights = new Float32Array(count * 4), index = [];
    let at = 0; const v = new THREE.Vector3(), turn = new THREE.Matrix3();
    for (const { mesh, bone } of parts) {
      const { position, normal, uv } = mesh.geometry.attributes; turn.getNormalMatrix(mesh.matrixWorld);
      for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).toArray(out.position, (at + i) * 3);
        v.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize().toArray(out.normal, (at + i) * 3);
        out.uv[(at + i) * 2] = uv.getX(i); out.uv[(at + i) * 2 + 1] = uv.getY(i);
        joints[(at + i) * 4] = bone; weights[(at + i) * 4] = 1;
      }
      for (let i = 0; i < mesh.geometry.index.count; i++) index.push(at + mesh.geometry.index.getX(i));
      at += position.count;
    }
    const geometry = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) geometry.setAttribute(name, new THREE.BufferAttribute(out[name], size));
    geometry.setAttribute('skinIndex', new THREE.BufferAttribute(joints, 4));
    geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
    geometry.setIndex(index); geometry.computeBoundingSphere();
    kits[type] = { geometry, material: parts[0].mesh.material };
  }
  return kits;
}
