// Bake short-range occlusion in object space. The browser only pays for vertex colors.
// Both the AK and the rest-pose soldier use a single common frame for all primitives.
import { BufferGeometry, BufferAttribute, Vector3, Ray, DoubleSide, Matrix3, Matrix4, Color } from 'three';
import { MeshBVH } from 'three-mesh-bvh';

import { joinPrimitives, prune } from '@gltf-transform/functions';

// The original rig has separate mesh nodes for every pouch and pair of glasses.
// Give rigid bone attachments 100% weight on that bone and share a single draw.
export async function combineEquipment(doc) {
  const root = doc.getRoot(), rig = root.listSkins()[0];
  const gear = [], remove = [], mat = doc.createMaterial('Gear');
  const body = root.listNodes().find(n => n.getName() === 'Soldado');
  const palette = {
    'Mano.001': 0x322f2a, Cinturon: 0x252326, 'Sphere.001': 0x937555, 'Sphere.002': 0x937555,
    'Cube.001': 0x80654b, 'Cube.002': 0x886f51, 'Plane.005': 0x947357,
    'Soldado.008': 0x221d1a, 'Soldado.005': 0x171923, 'Soldado.007': 0x1f3540,
    Circle: 0x302e28, Sphere: 0x252832, 'Soldado.004': 0x292c29, 'Soldado.006': 0x292c29,
  };
  const array = (type, a) => doc.createAccessor().setBuffer(root.listBuffers()[0]).setType(type).setArray(a);
  for (const node of root.listNodes()) {
    if (!node.getMesh() || node === body) continue;
    remove.push(node);
    if (node.getName() === 'Plane.002') continue; // replaced at runtime by a detachable helmet
    const p = node.getMesh().listPrimitives()[0], pos = p.getAttribute('POSITION');
    const count = pos.getCount(), colors = new Float32Array(count * 3);
    const color = new Color(palette[node.getName()] ?? 0x555b39);
    for (let i = 0; i < count; i++) color.toArray(colors, i * 3);
    p.setMaterial(mat).setAttribute('TEXCOORD_0', null).setAttribute('COLOR_0', array('VEC3', colors));
    if (!node.getSkin()) {
      const index = Math.max(0, rig.listJoints().indexOf(node.getParentNode()));
      const matrix = new Matrix4().fromArray(node.getWorldMatrix());
      const normalMatrix = new Matrix3().getNormalMatrix(matrix);
      const normals = p.getAttribute('NORMAL'), v = new Vector3();
      const joints = new Uint8Array(count * 4), weights = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) {
        v.fromArray(pos.getArray(), i * 3).applyMatrix4(matrix).toArray(pos.getArray(), i * 3);
        v.fromArray(normals.getArray(), i * 3).applyNormalMatrix(normalMatrix).toArray(normals.getArray(), i * 3);
        joints[i * 4] = index;
        weights[i * 4] = 1;
      }
      p.setAttribute('JOINTS_0', array('VEC4', joints)).setAttribute('WEIGHTS_0', array('VEC4', weights));
    }
    gear.push(p);
  }
  const merged = doc.createMesh('Equipment').addPrimitive(joinPrimitives(gear));
  body.getParentNode().addChild(doc.createNode('Equipment').setSkin(rig).setMesh(merged));
  for (const node of remove) node.dispose();
  await doc.transform(prune({keepLeaves: true, keepAttributes: true}));
}

export function bakeDetails(doc, weapon) {
  const primitives = doc.getRoot().listMeshes().flatMap(m => m.listPrimitives());
  const vertices = [], indices = [];
  for (const p of primitives) {
    const offset = vertices.length / 3;
    for (const index of p.getIndices().getArray()) indices.push(index + offset);
    vertices.push(...p.getAttribute('POSITION').getArray());
  }
  const mesh = new BufferGeometry();
  mesh.setAttribute('position', new BufferAttribute(Float32Array.from(vertices), 3));
  mesh.setIndex(indices);
  const tree = new MeshBVH(mesh);
  mesh.computeBoundingBox();
  const radius = mesh.boundingBox.getSize(new Vector3()).length() * (weapon ? 0.048 : 0.075);
  const samples = 36;
  const kernel = Array.from({length: samples}, (_, i) => {
    const a = i * 2.39996323, r = Math.sqrt((i + 0.5) / samples);
    return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)];
  });
  const up = new Vector3(0, 1, 0), side = new Vector3(1, 0, 0);
  const n = new Vector3(), t = new Vector3(), b = new Vector3(), ray = new Ray();
  const attr = (type, arr) => doc.createAccessor().setType(type).setArray(arr)
    .setBuffer(doc.getRoot().listBuffers()[0]);
  for (const p of primitives) {
    const pos = p.getAttribute('POSITION'), normals = p.getAttribute('NORMAL');
    const colors = new Float32Array(pos.getCount() * 3);
    const uv = new Float32Array(pos.getCount() * 2);
    for (let i = 0; i < pos.getCount(); i++) {
      n.fromArray(normals.getArray(), i * 3).normalize();
      t.crossVectors(Math.abs(n.y) > .95 ? side : up, n).normalize();
      b.crossVectors(n, t);
      ray.origin.fromArray(pos.getArray(), i * 3);
      if (weapon) {
        // No UVs on the source gun. Follow the stock length and wrap over the receiver.
        const {x, y, z} = ray.origin;
        uv[2*i] = .5 + z + x * .32;
        uv[2*i + 1] = .23 - y * 2.9 + x * 1.65;
      }
      ray.origin.addScaledVector(n, radius * .008);
      let occ = 0;
      for (const [u, v, w] of kernel) {
        ray.direction.copy(n).multiplyScalar(w).addScaledVector(t, u).addScaledVector(b, v);
        const hit = tree.raycastFirst(ray, DoubleSide, radius * .001, radius);
        if (hit) occ += 1 - hit.distance / radius;
      }
      const shade = Math.max(.26, 1 - occ / samples * .94);
      const tint = p.getAttribute('COLOR_0')?.getArray();
      for (let k = i * 3; k < i * 3 + 3; k++) colors[k] = (tint?.[k] ?? 1) * shade;
    }
    p.setAttribute('COLOR_0', attr('VEC3', colors));
    if (weapon) p.setAttribute('TEXCOORD_0', attr('VEC2', uv));
  }
}
