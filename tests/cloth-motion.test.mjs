import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { createArms } from '../src/arms.js';

// MEDIUM and HIGH share the same fabric topology.
for (const quality of ['low','high']) {
  test(`sleeve compression (${quality}) keeps each glove fixed and all folds open`, () => {
    const {mesh,sides}=createArms(quality);
    const g=mesh.geometry, {position,normal,skinIndex}=g.attributes;
    const {position:shift,normal:tilt}=g.morphAttributes;
    assert.ok(g.morphTargetsRelative);
    assert.deepEqual(mesh.morphTargetDictionary,{leftSleeve:0,rightSleeve:1});
    assert.deepEqual(mesh.morphTargetInfluences,[0,0]);
    const delta=new THREE.Vector3(), n=new THREE.Vector3();
    for (const [side,arm] of [sides.l,sides.r].entries()) {
      let cuff=0, fold=0, relief=0;
      for (let i=0;i<position.count;i++) {
        const offset=delta.fromBufferAttribute(shift[side],i).length();
        const y=position.getY(i);
        delta.fromBufferAttribute(tilt[side],i);
        const pinned=skinIndex.getX(i)!==arm.fore;
        if (pinned || y>=-.025) assert.equal(offset,0);
        // Normals also reflect the adjacent ring on the fixed cuff edge.
        if (pinned || y>=-.018) assert.equal(delta.lengthSq(),0);
        if (y>-.051) cuff=Math.max(cuff,offset);
        fold=Math.max(fold,offset);
        relief=Math.max(relief,delta.length());
        if (delta.lengthSq()>0) {
          n.fromBufferAttribute(normal,i).add(delta);
          assert.ok(Math.abs(n.length()-1)<1e-5);
        }
      }
      assert.ok(fold>.01 && fold<.02);
      assert.ok(cuff>.0005 && cuff<.002);
      assert.ok(relief>.05);
    }

    // Check winding after applying both extremes through the skinned mesh.
    const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();
    const rest=new THREE.Vector3(),pressed=new THREE.Vector3();
    mesh.morphTargetInfluences.fill(1);
    mesh.updateMatrixWorld(true);
    for (let i=0;i<g.groups[0].count;i+=3) {
      const ia=g.index.getX(i),ib=g.index.getX(i+1),ic=g.index.getX(i+2);
      a.fromBufferAttribute(position,ia);
      rest.crossVectors(b.fromBufferAttribute(position,ib).sub(a),c.fromBufferAttribute(position,ic).sub(a));
      mesh.getVertexPosition(ia,a);
      pressed.crossVectors(mesh.getVertexPosition(ib,b).sub(a),mesh.getVertexPosition(ic,c).sub(a));
      assert.ok(rest.dot(pressed)>0);
    }
  });
}
