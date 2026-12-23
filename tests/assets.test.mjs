import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { packed } from '../packed.js';
import { release } from '../delivery.js';
import { GLTFLoader, MeshoptDecoder, RGBELoader, Vector3, Box3, cloneRig } from '../vendor/engine.js';

const get = async (key) => await readFile('assets/packed/' + packed[key].file);
const array = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);

test('Every CDN path is content-addressed and has an identical local fallback', async () => {
  assert.match(release, /^[0-9a-f]{40}$/);
  let total = 0;
  for (const [key, { bytes, file }] of Object.entries(packed)) {
    const data = await get(key);
    const digest = createHash('sha256').update(data).digest('hex').slice(0, 12);
    assert.equal(file.split('.')[1], digest, key);
    assert.equal(data.length, bytes, key);
    if (file.endsWith('.glb')) {
      const json = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)));
      assert.ok(json.extensionsRequired.includes('EXT_meshopt_compression'));
      assert.ok([...(json.images || []), ...json.buffers].every((entry) => entry.uri == null));
    }
    total += bytes;
  }
  assert.ok(total <= 2e6);
  assert.equal((await readdir('assets/packed')).length, Object.keys(packed).length);
});

test('Runtime decoder preserves weapon scale, surface groups, skeleton and independent clones', async () => {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const parse = async (key) => (await loader.parseAsync(array(await get(key)), '')).scene;
  const [ak, soldier] = await Promise.all(['ak', 'soldier'].map(parse));
  const size = new Box3().setFromObject(ak, true).getSize(new Vector3());
  assert.ok(Math.abs(size.z - 0.88) < 0.002);
  const mats = [];
  ak.traverse((o) => {
    if (!o.isMesh) return;
    assert.ok(o.geometry.attributes.uv && o.geometry.attributes.color);
    mats.push(o.material.name);
  });
  assert.deepEqual(mats.sort(), ['mag', 'metal', 'wood']);
  const body = soldier.getObjectByName('Soldado');
  const rig = cloneRig(soldier);
  assert.ok(body.isSkinnedMesh);
  assert.ok(rig.getObjectByName('Equipment').isSkinnedMesh);
  assert.ok(rig.getObjectByName('Cabeza').isBone);
  assert.notEqual(body.skeleton.bones[0], rig.getObjectByName('Soldado').skeleton.bones[0]);
  for (const name of ['Soldado', 'Equipment']) {
    const { skeleton, geometry } = rig.getObjectByName(name);
    const { skinIndex, skinWeight } = geometry.attributes;
    for (let i = 0; i < skinWeight.count; i++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        const weight = skinWeight.getComponent(i, k);
        if (weight > 0) assert.ok(skinIndex.getComponent(i, k) < skeleton.bones.length);
        sum += weight;
      }
      assert.ok(Math.abs(sum - 1) < 0.01, 'bone weights at ' + i);
    }
  }
});

test('Lighting probe decodes to a finite 2:1 map with an HDR highlight', async () => {
  const { width, height, data } = new RGBELoader().parse(array(await get('light')));
  assert.equal(width, height * 2);
  assert.equal(data.length, width * height * 4);
  assert.ok(data.every((c) => c < 0x7c00));
  assert.ok(data.some((c) => c > 0x3c00));
});
