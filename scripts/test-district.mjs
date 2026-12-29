import assert from 'node:assert/strict';
import * as THREE from 'three';
import { trainPose, createDistrict } from '../src/render/district.js';

for (const t of [0, 10, 20]) {
  const stop = trainPose(t);
  assert.equal(stop.x, t === 10 ? 1 : 11);
  assert.ok(Math.abs(stop.z - 2.6) < 1e-6);
  assert.deepEqual(trainPose(t + 1), stop);
}
for (let i = 1; i <= 2000; i++) {
  const a = trainPose((i - 1) / 100), b = trainPose(i / 100);
  assert.ok(Math.hypot(b.x - a.x, b.z - a.z) < 0.04);
  assert.ok(Math.cos(b.yaw - a.yaw) > 0.99);
}
const scene = new THREE.Scene();
const district = createDistrict(scene, Object.freeze({ seed: 20261228 }));
const foliage = new THREE.Color(0x779944);
district.update(5, 1, 1, 0, foliage);
const before = district.train.position.clone();
district.update(0, 0, 1, 1, foliage);
district.update(3, 0, 0.18, 1, foliage);
assert.deepEqual(district.train.position, before);
district.update(1, 0, 1, 1, foliage);
assert.notDeepEqual(district.train.position, before);
scene.traverse(obj => {
  if (obj.isInstancedMesh) assert.ok(obj.instanceMatrix.array.every(Number.isFinite));
});
district.dispose();
assert.equal(scene.children.length, 0);
console.log('District motion, stations, power, geometry and disposal passed.');
