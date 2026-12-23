import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Ray } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import * as T from '../vendor/engine.js';
import { packed } from '../packed.js';
import { RELOAD_T } from '../shared.js';
import { buildHands } from '../hands.js';
import { animateRifle } from '../armory.js';

const bytes = await readFile('assets/packed/' + packed.ak.file);
const loader = new T.GLTFLoader().setMeshoptDecoder(T.MeshoptDecoder);
const rifle = (
  await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '')
).scene;

function rig() {
  const gun = new T.Group();
  gun.add(rifle.clone(true));
  const parts = {};
  gun.traverse((o) => {
    if (o.isMesh) parts[o.material.name] = o;
  });
  const magazine = parts.mag;
  const app = { t: 1 };
  // Only the canvas paint needs a DOM. Run the same geometry, contact shading
  // and animations as the first-person render, with an untextured material.
  const poseHands = buildHands(gun, null, new T.MeshStandardMaterial());
  const range = { app, gun, magazine, magHome: magazine.position.clone(), poseHands };
  function pose(phase, firing = false) {
    gun.position.set(0.161, -0.191, -0.415);
    gun.rotation.set(0.15, 0.17, -0.08);
    app.reloading = phase === 0 ? 0 : (1 - phase) * RELOAD_T;
    app.lastShot = firing ? app.t : -9;
    animateRifle(range, 0, RELOAD_T);
    gun.updateMatrixWorld(true);
  }
  pose(0);
  return {
    gun,
    parts,
    pose,
    left: gun.getObjectByName('left-glove'),
    right: gun.getObjectByName('right-glove'),
  };
}

test('Gloves share a material and keep their topology and normals across poses', () => {
  const { left, right, gun, pose } = rig();
  assert.equal(left.material, right.material);
  let draws = 0;
  gun.traverse((o) => {
    if (o.isMesh) draws++;
  });
  assert.equal(draws, 9);
  for (const { geometry: g } of [left, right]) {
    const { position, normal, uv } = g.attributes;
    assert.equal(position.count, uv.count);
    for (const a of [position, normal, uv, ...g.morphAttributes.position, ...g.morphAttributes.normal]) {
      assert.equal(a.count, position.count);
      assert.ok(a.array.every(Number.isFinite));
    }
    const n = new T.Vector3();
    for (const a of [normal, ...g.morphAttributes.normal]) {
      for (let i = 0; i < a.count; i++) assert.ok(Math.abs(1 - n.fromBufferAttribute(a, i).length()) < 1e-5);
    }
  }
  const { open, mag, hook } = left.morphTargetDictionary;
  const { clear, rest, pull } = right.morphTargetDictionary;
  pose(0.084);
  assert.equal(right.morphTargetInfluences[clear], 1);
  pose(0.12);
  assert.equal(left.morphTargetInfluences[open], 1);
  pose(0.196);
  assert.ok(left.morphTargetInfluences[hook] > left.morphTargetInfluences[mag]);
  pose(0.22);
  assert.equal(left.morphTargetInfluences[mag], 1);
  assert.equal(right.morphTargetInfluences[rest], 1);
  pose(0, true);
  assert.equal(right.morphTargetInfluences[pull], 1);
  pose(0);
  assert.ok(right.morphTargetInfluences.every((x) => x === 0));
});

test('Wrist roll stays continuous and the support hand follows the magazine without sliding', () => {
  const { gun, parts, pose, left, right } = rig();
  const wrist = gun.getObjectByName('left-wrist');
  const rest = left.position.clone(),
    grip = right.position.clone();
  const q = new T.Quaternion(),
    prev = wrist.getWorldQuaternion(q).clone();
  let held;
  for (let i = 0; i <= 1000; i++) {
    const t = i / 1000;
    pose(t);
    wrist.getWorldQuaternion(q);
    assert.ok(q.angleTo(prev) < 0.05, 'sudden wrist twist at ' + t);
    prev.copy(q);
    assert.ok(right.position.equals(grip));
    for (const hand of [left, right]) {
      const weights = hand.morphTargetInfluences;
      assert.ok(weights.every((x) => x >= -1e-8));
      assert.ok(weights.reduce((a, b) => a + b, 0) <= 1.000001);
    }
    if (t >= 0.22 && t <= 0.67) {
      const offset = gun.worldToLocal(parts.mag.getWorldPosition(new T.Vector3())).sub(left.position);
      held ??= offset.clone();
      assert.ok(offset.distanceTo(held) < 1e-6, 'magazine slip at ' + t);
    }
  }
  assert.ok(left.position.distanceTo(rest) < 1e-7);
  assert.ok(left.morphTargetInfluences.every((x) => x === 0));
});

test('Contact shading switches sides without accumulating or rewriting resting geometry', () => {
  const { parts, pose } = rig();
  const wood = parts.wood.geometry.attributes.color,
    mag = parts.mag.geometry.attributes.color;
  const a = wood.array.slice(),
    b = mag.array.slice(),
    v = wood.version;
  pose(0, true);
  assert.equal(wood.version, v);
  pose(0.22);
  assert.ok(wood.array.some((x, i) => x > a[i]));
  assert.ok(mag.array.some((x, i) => x < b[i]));
  pose(1);
  assert.deepEqual(wood.array, a);
  assert.deepEqual(mag.array, b);
});

// Use the shipped, quantized rifle, not a bounding box. Convert its surfaces
// into millimetres in weapon space, before the camera sway and magazine slide.
function surface(mesh) {
  mesh.updateWorldMatrix(true, false);
  const pos = mesh.geometry.attributes.position,
    g = new T.BufferGeometry();
  const pts = new Float32Array(pos.count * 3),
    p = new T.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i)
      .applyMatrix4(mesh.matrixWorld)
      .multiplyScalar(1000)
      .toArray(pts, i * 3);
  }
  g.setAttribute('position', new T.BufferAttribute(pts, 3));
  g.setIndex(mesh.geometry.index.clone());
  const tree = new MeshBVH(g);
  const ray = new Ray();
  function edge(x) {
    ray.origin.set(x, p.y, p.z);
    ray.direction.set(-Math.sign(x), 0, 0);
    return tree.raycastFirst(ray, T.DoubleSide)?.point.x;
  }
  return (hand) => {
    // The palm and each digit form consecutive, disjoint strips of triangles.
    // Discover their boundaries so changing tessellation won't move the tests.
    const idx = hand.geometry.index.array;
    const ends = [];
    let end = -1;
    for (let j = 0; j < idx.length; j += 3) {
      end = Math.max(end, idx[j], idx[j + 1], idx[j + 2]);
      if (j + 3 === idx.length || idx[j + 3] > end) ends.push(end);
    }
    assert.equal(ends.length, 6);
    let i = 0;
    const hit = { point: new T.Vector3() };
    return ends.map((last) => {
      let gap = Infinity;
      for (; i <= last; i++) {
        hand.getVertexPosition(i, p).applyMatrix4(hand.matrix).multiplyScalar(1000);
        if (!tree.closestPointToPoint(p, hit, 0, 10)) continue;
        gap = Math.min(gap, hit.distance);
        // The fore-end, grip and magazine are convex across their width.
        if (mesh.material.name !== 'metal' && hit.distance > 0.8 && edge(-100) < p.x && edge(100) > p.x)
          assert.fail('glove inside ' + mesh.material.name + ' at ' + p.toArray());
      }
      return gap;
    });
  };
}

test('Both palms and all digits make contact with the packed rifle and let go in sequence', () => {
  const { pose, left, right } = rig();
  const parts = {};
  rifle.traverse((o) => {
    if (o.isMesh) parts[o.material.name] = o;
  });
  const wood = surface(parts.wood),
    mag = surface(parts.mag),
    steel = surface(parts.metal);
  // Geometry order is palm, thumb and index through little finger.
  const index = 2;
  const holds = (gaps) =>
    assert.ok(
      gaps.every((mm) => mm < 1),
      'contact gaps (mm) ' + gaps.join(', '),
    );
  const rightGaps = wood(right);
  rightGaps[index] = steel(right)[index];
  holds(rightGaps);
  pose(0.084);
  assert.ok(steel(right)[index] > 5, 'finger clears the trigger guard');
  pose(0.22);
  assert.ok(steel(right)[index] < 1, 'finger rests alongside the receiver');
  holds(mag(left));
  const frames = Math.round(RELOAD_T * 60);
  for (let frame = 0; frame <= frames; frame++) {
    const phase = frame / frames;
    // During removal both move together, already checked by the slip test.
    if (phase > 0.22 && phase < 0.67) continue;
    pose(phase);
    const gaps = wood(left);
    mag(left);
    if (frame === 0 || frame === frames) holds(gaps);
  }
});
