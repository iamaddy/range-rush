import * as T from './vendor/engine.js';
import { makeCanvas, rng, clamp01, easeIO } from './shared.js';

const V = T.Vector3;
const up = new V(0, 1, 0);
const finishes = new Map();

// Neutral luminance maps can be tinted by any of the existing skins. UVs are
// projected along the receiver in the offline bake. No extra texture requests.
function finish(wood) {
  if (finishes.has(wood)) return finishes.get(wood);
  const r = rng(wood ? 913 : 314);
  const c = makeCanvas(512, 256),
    g = c.getContext('2d');
  const p = g.createImageData(c.width, c.height);
  for (let y = 0; y < c.height; y++) {
    const scratch = (r() - 0.5) * 11;
    for (let x = 0; x < c.width; x++) {
      const i = (y * c.width + x) * 4;
      const grain =
        y * 0.87 +
        5 * Math.sin(x * 0.034 + y * 0.062) +
        Math.sin(1.69 * y + x * 0.014) +
        2 * Math.sin(x * 0.082 - y * 0.083);
      const rings = Math.sin(grain) + 0.54 * Math.sin(grain * 2.7) + 0.32 * Math.sin(y * 0.093);
      const value = wood ? 203 + 20 * rings + 26 * (r() - 0.5) : 206 + scratch + 32 * (r() - 0.5);
      p.data[i] = p.data[i + 1] = p.data[i + 2] = value;
      p.data[i + 3] = 255;
    }
  }
  g.putImageData(p, 0, 0);
  for (let i = 0; i < 430; i++) {
    const x = r() * 512,
      y = r() * 256;
    g.strokeStyle = r() > 0.35 ? 'rgba(255,255,255,.48)' : 'rgba(12,14,16,.44)';
    g.lineWidth = r() * 0.82 + 0.12;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 2 + r() * 32, y + (r() - 0.5) * (wood ? 2 : 14));
    g.stroke();
  }
  const map = new T.CanvasTexture(c);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  finishes.set(wood, map);
  return map;
}

export function finishRifle(mesh) {
  const m = mesh.material,
    wood = m.name === 'wood',
    mag = m.name === 'mag';
  m.map = finish(wood);
  m.color.setHex(wood ? 0xcd7139 : mag ? 0x596069 : 0x646c78);
  m.roughness = wood ? 0.5 : mag ? 0.52 : 0.38;
  m.metalness = wood ? 0.03 : mag ? 0.61 : 0.82;
  m.envMapIntensity = wood ? 0.58 : 1.24;
  m.bumpMap = m.map;
  m.bumpScale = wood ? 0.0018 : 0.00042;
}

// Merge small pieces by material, e.g. all the flex joints and knuckle guards
// render as one mesh. Parent transforms still drive soft recoil and reloads.
function parts(parent) {
  const geometries = [];
  function add(geo, color, position, rotation) {
    const tint = new T.Color(color);
    const data = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < data.length; i += 3) tint.toArray(data, i);
    geo.setAttribute('color', new T.BufferAttribute(data, 3));
    if (rotation) geo.applyQuaternion(rotation);
    geo.translate(...position);
    geometries.push(geo);
  }
  function pill(x, y, z, w, h, d, color, angle = 0) {
    const geo = new T.SphereGeometry(1, 12, 8);
    geo.scale(w, h, d);
    geo.rotateZ(angle);
    add(geo, color, [x, y, z]);
  }
  function finish(options = {}) {
    const geo = T.mergeGeometries(geometries);
    for (const g of geometries) g.dispose();
    const mesh = new T.Mesh(
      geo,
      new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.75,
        envMapIntensity: 0.62,
        ...options,
      }),
    );
    parent.add(mesh);
    return mesh;
  }
  return { add, pill, finish };
}

export function addHands(g, camo, arms) {
  const sleeves = new T.MeshStandardMaterial({ map: camo, roughness: 0.98, envMapIntensity: 0.62 });
  // Tight woven fabric on the glove and cuff. The noise is shared across
  // both arms and independent of the random stream used by the game.
  const swatch = makeCanvas(256, 128),
    context = swatch.getContext('2d');
  const yarn = rng(815),
    pixels = context.createImageData(256, 128);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const weave = (i / 4 + Math.floor(i / 1024)) % 4;
    const tone = (weave < 2 ? 241 : 192) + (yarn() - 0.5) * 28;
    pixels.data.set([tone, tone, tone, 255], i);
  }
  context.putImageData(pixels, 0, 0);
  const fabric = new T.CanvasTexture(swatch);
  fabric.colorSpace = T.SRGBColorSpace;
  fabric.anisotropy = 4;
  const textile = { map: fabric, bumpMap: fabric, bumpScale: 0.00062, roughness: 0.89 };
  let support;
  for (const [i, [hand, elbow, size]] of arms.entries()) {
    const group = new T.Group();
    g.add(group);
    group.position.set(...hand);

    const forearm = new V(...elbow).sub(group.position);
    const wrist = new T.Group();
    group.add(wrist);
    const glove = parts(group),
      cuff = parts(wrist);
    const palm = 0x292729,
      joint = 0x151519,
      pad = 0x463e35;
    const tube = new T.CylinderGeometry(0.072, 0.047, 1, 16, 5);
    tube.translate(0, 0.5, 0);
    const sleeve = new T.Mesh(tube, sleeves);
    sleeve.position.y = 0.05;
    const pointArm = (dir) => {
      sleeve.scale.y = Math.max(0.05, dir.length() - 0.05);
      wrist.quaternion.setFromUnitVectors(up, dir.normalize());
    };
    pointArm(forearm);
    wrist.add(sleeve);
    // The wrist pivots independently of the palm as the hand changes grip.
    for (const [at, r, depth, color] of [
      [0.043, 0.047, 0.033, palm],
      [0.06, 0.05, 0.012, joint],
      [0.067, 0.05, 0.004, pad],
      [0.078, 0.052, 0.012, 0x78664b],
      [0.097, 0.053, 0.006, 0x6b5a45],
    ]) {
      cuff.add(new T.CylinderGeometry(r + 0.001, r, depth, 16), color, [0, at, 0]);
    }
    cuff.finish(textile);
    if (i === 1) support = { hand: group, rest: group.position.clone(), pointArm };
    glove.pill(0, 0, 0, ...size, palm);
    if (i === 1) {
      // Left hand curls under the fore-end, thumb along the visible side.
      glove.pill(-0.025, 0.016, -0.009, 0.016, 0.031, 0.063, pad, -0.23);
      glove.pill(-0.024, 0.044, -0.011, 0.014, 0.014, 0.055, palm);
      glove.pill(-0.035, 0.033, -0.009, 0.006, 0.009, 0.039, joint);
      glove.pill(-0.028, -0.003, -0.002, 0.017, 0.034, 0.056, pad, -0.12);
      glove.pill(-0.041, -0.003, 0.001, 0.007, 0.023, 0.048, joint, -0.12);
      for (let j = 0; j < 4; j++) {
        const z = 0.029 - j * 0.022;
        glove.pill(0.013, 0.004, z, 0.038, 0.018, 0.013, palm);
        glove.pill(0.033, 0.025, z, 0.012, 0.026, 0.011, joint, -0.16);
        const shield = new T.BoxGeometry(0.008, 0.03, 0.017);
        shield.rotateZ(-0.15);
        glove.add(shield, 0x383637, [-0.046, -0.003, z]);
        for (const h of [-1, 0, 1]) {
          const ridge = new T.BoxGeometry(0.002, 0.004, 0.014);
          ridge.rotateZ(-0.15);
          glove.add(ridge, 0x484645, [-0.05 + 0.0012 * h, -0.003 + h * 0.008, z]);
        }
      }
    } else {
      glove.pill(0.017, -0.006, 0.005, 0.032, 0.043, 0.034, pad, -0.18);
      for (let j = 0; j < 4; j++) glove.pill(-0.013, 0.043 - j * 0.019, -0.015, 0.026, 0.012, 0.021, palm, 0.12);
    }
    glove.finish(textile);
  }

  return support;
}

export function gearDetails(helmet, r) {
  const gear = parts(helmet);
  const band = new T.TorusGeometry(0.983 * r, 0.064 * r, 6, 28);
  band.rotateX(Math.PI / 2);
  gear.add(band, 0x292a25, [0, -0.14 * r, 0]);
  gear.add(new T.BoxGeometry(r * 0.39, r * 0.36, r * 0.16), 0x2d302b, [0, 0.17 * r, 0.976 * r]);
  gear.add(new T.BoxGeometry(r * 0.22, r * 0.13, r * 0.032), 0xd78932, [0, 0.18 * r, 1.069 * r]);
  for (const side of [-1, 1]) {
    gear.pill(side * 0.93 * r, -0.32 * r, -0.076 * r, 0.156 * r, 0.38 * r, 0.28 * r, 0x383931);
    gear.add(new T.BoxGeometry(0.13 * r, 0.14 * r, 0.82 * r), 0x676346, [0.937 * side * r, 0.06 * r, 0]);
  }
  gear.finish({ metalness: 0.23, roughness: 0.64 }).castShadow = true;
}

const step = (x, a, b) => easeIO(clamp01((x - a) / (b - a)));

const elbow = new V(),
  inverse = new T.Quaternion();
export function animateRifle(range, ads, duration) {
  const { app, gun, magazine, magHome, support } = range;
  const t = app.t,
    free = 1 - ads;
  const phase = app.reloading > 0 ? 1 - app.reloading / duration : 0;
  const roll = step(phase, 0, 0.24) - step(phase, 0.72, 1);
  const reach = step(phase, 0.04, 0.22) - step(phase, 0.67, 0.87);
  const remove = step(phase, 0.22, 0.39) - step(phase, 0.47, 0.67);
  const latch = step(phase, 0.64, 0.68) - step(phase, 0.68, 0.77);
  // Keep iron sights still at full ADS. Barrel lag is visual only.
  gun.position.x += free * (Math.sin(t * 1.51) * 0.0028 + 0.009 * (app.swayX || 0)) + roll * 0.035;
  gun.position.y +=
    free * (Math.sin(t * 2.42) * 0.0022 + 0.006 * (app.swayY || 0)) + 0.118 * roll + latch * 0.012;
  gun.position.z -= 0.084 * roll;
  gun.rotation.z += free * 0.006 * Math.sin(1.76 * t) - roll * 1.03;
  gun.rotation.y += 0.49 * roll;
  gun.rotation.x += 0.07 * roll - 0.042 * latch;
  magazine.position.copy(magHome);
  // The GLB quantization transform lives on the parent node.
  const unit = magazine.parent.scale.y;
  magazine.position.y -= (0.255 * remove) / unit;
  magazine.position.z -= (0.028 * remove) / unit;
  const { hand, rest, pointArm } = support;
  hand.position.copy(rest);
  hand.position.z += 0.16 * reach - 0.028 * remove;
  hand.position.x -= 0.026 * reach;
  hand.position.y -= 0.086 * reach + 0.255 * remove;
  hand.rotation.x = -1.1 * reach;
  // The elbow remains low on the support side of the body, even when the
  // receiver rolls. Transform that point back into the moving hand's frame.
  elbow
    .set(-0.046 - 0.13 * reach, -0.495, -0.228)
    .sub(gun.position)
    .applyQuaternion(inverse.copy(gun.quaternion).invert())
    .sub(hand.position)
    .applyQuaternion(inverse.copy(hand.quaternion).invert());
  pointArm(elbow);
}

// A silhouette model for the targets. At 4–11 m the full 30k-triangle
// first-person mesh would spend most of its triangles on sub-pixel screws.
export function trainingRifle() {
  const object = new T.Group();
  object.name = 'training-rifle';
  const p = parts(object);
  const steel = 0x2a2d35,
    rail = 0x474749,
    walnut = 0x8b4927;
  const bar = (x, y, z, w, h, d, color, angle = 0) => {
    const geo = new T.BoxGeometry(w, h, d);
    geo.rotateX(angle);
    p.add(geo, color, [x, y, z]);
  };
  bar(0, 0, 0, 0.055, 0.08, 0.3, steel);
  bar(0, 0.034, -0.012, 0.032, 0.029, 0.242, rail);
  bar(0, -0.091, 0.124, 0.041, 0.115, 0.058, 0x432f27, -0.22);
  bar(0, -0.014, 0.264, 0.042, 0.067, 0.239, walnut, 0.13);
  bar(0, -0.041, 0.373, 0.048, 0.104, 0.051, walnut, 0.08);
  bar(0, -0.041, 0.401, 0.05, 0.105, 0.013, steel, 0.08);
  bar(0, -0.091, -0.024, 0.038, 0.118, 0.083, steel, 0.16);
  bar(0, -0.178, -0.055, 0.039, 0.087, 0.085, steel, 0.55);
  for (const side of [-1, 1]) {
    for (let i = -1; i <= 1; i++) bar(0.019 * side, -0.094, -0.024 + 0.018 * i, 0.003, 0.096, 0.006, rail, 0.16);
  }
  bar(0, -0.003, -0.212, 0.052, 0.068, 0.145, walnut);
  for (const z of [-0.154, -0.276]) bar(0, -0.006, z, 0.055, 0.075, 0.014, steel);
  bar(0, -0.014, -0.341, 0.026, 0.026, 0.266, steel);
  bar(0, 0.019, -0.312, 0.023, 0.024, 0.08, steel);
  bar(0, 0.012, -0.428, 0.019, 0.061, 0.022, steel);
  bar(0, -0.014, -0.465, 0.032, 0.032, 0.04, rail);
  p.finish({ metalness: 0.35, roughness: 0.53 }).castShadow = true;
  return object;
}

// The imported skeleton is mirrored. Align joints in their parent's local
// frame so a negative scale can never reverse an elbow or wrist rotation.
function pointJoint(joint, child, target) {
  const frame = joint.parent;
  const origin = joint.position;
  const aim = frame.worldToLocal(target.clone()).sub(origin).normalize();
  const current = frame.worldToLocal(child.getWorldPosition(new V())).sub(origin).normalize();
  joint.quaternion.premultiply(new T.Quaternion().setFromUnitVectors(current, aim));
  joint.updateMatrixWorld(true);
}

export function poseArms(bones) {
  const pos = (bone) => bone.getWorldPosition(new V());
  for (const side of [-1, 1]) {
    const id = side === 1 ? 'R' : 'L';
    const a = bones['Brazo' + id],
      b = bones['Antebrazo' + id],
      c = bones['HuesoMuneca' + id];
    const wrist = side === 1 ? new V(0.196, 1.131, 0.133) : new V(-0.218, 1.056, 0.193);
    const hand = side === 1 ? new V(0.1, 1.149, 0.199) : new V(-0.207, 1.115, 0.306);
    const origin = pos(a),
      l1 = pos(b).distanceTo(origin),
      l2 = pos(b).distanceTo(pos(c));
    const axis = wrist.clone().sub(origin),
      l = axis.length();
    axis.normalize();
    const proj = (l * l + l1 * l1 - l2 * l2) / (2 * l);
    const pole = new V(0.82 * side, -1, -0.18);
    pole.addScaledVector(axis, -axis.dot(pole)).normalize();
    const elbow = origin
      .clone()
      .addScaledVector(axis, proj)
      .addScaledVector(pole, Math.sqrt(Math.max(0, l1 * l1 - proj * proj)));
    pointJoint(a, b, elbow);
    pointJoint(b, c, wrist);
    pointJoint(c, bones['dedo3,1' + id], hand);
    // Close the fingers around the grip.
    for (let i = 1; i <= 4; i++) {
      for (let j = 1; j < 3; j++) {
        const base = bones['dedo' + i + ',' + j + id],
          next = bones['dedo' + i + ',' + (j + 1) + id];
        if (!base || !next) continue;
        const bend = new V(-side * (j === 1 ? 0.029 : 0.011), j === 1 ? 0.035 : 0.006, j === 1 ? 0.019 : -0.037);
        pointJoint(base, next, pos(base).add(bend));
      }
    }
  }
}

export function addVisor(head, center, radius) {
  const face = new T.Group();
  face.position.copy(center);
  face.scale.setScalar(radius);
  const mask = parts(face);
  mask.pill(0, -0.21, 0, 0.88, 1, 1.03, 0x24242a);
  mask.pill(0, -0.46, 0.55, 0.82, 0.56, 0.605, 0x26262b);
  mask.pill(0, -0.09, 0.685, 0.988, 0.39, 0.51, 0x111318);
  mask.pill(0, -0.11, 0.823, 0.935, 0.337, 0.405, 0x181716);
  for (const side of [-1, 1]) {
    mask.add(new T.BoxGeometry(0.18, 0.24, 0.33), 0x282a2b, [side * 0.887, -0.087, 0.56]);
    mask.pill(0.59 * side, -0.52, 0.72, 0.055, 0.18, 0.26, 0x393b3e, side * 0.62);
  }
  mask.finish({ roughness: 0.9 }).castShadow = true;
  const lens = new T.Mesh(
    new T.SphereGeometry(1, 24, 12),
    new T.MeshStandardMaterial({
      color: 0xdf620b,
      metalness: 0.75,
      roughness: 0.19,
      envMapIntensity: 1.64,
    }),
  );
  lens.name = 'visor';
  lens.scale.set(0.874, 0.268, 0.371);
  lens.position.set(0, -0.091, 0.924);
  face.add(lens);
  head.attach(face);
}

// The source rig has only one modeled hand. Close the support glove around
// the fore-end and seat the other palm on the grip, in the same frame as the
// low-detail rifle. Share one draw with the carrier and webbing.
export function fieldKit(bones) {
  const kit = new T.Group(),
    vest = parts(kit),
    plate = parts(kit);
  const olive = 0x4e4b37,
    trim = 0x2f3029,
    strap = 0x665e44,
    pad = 0x232426;
  function block(batch, color, x, y, z, w, h, d, turn = 0, pitch = 0) {
    const geo = new T.BoxGeometry(w, h, d);
    geo.rotateX(pitch);
    geo.rotateZ(turn);
    batch.add(geo, color, [x, y, z]);
  }
  function oval(batch, color, x, y, z, rx, ry, rz, pitch = 0, turn = 0) {
    const geo = new T.SphereGeometry(1, 9, 5);
    geo.scale(rx, ry, rz);
    geo.rotateX(pitch);
    geo.rotateZ(turn);
    batch.add(geo, color, [x, y, z]);
  }
  // Soft collar, shoulder straps, canvas pouches and their fasteners.
  oval(vest, trim, 0, 1.465, -0.037, 0.145, 0.063, 0.132);
  block(vest, olive, 0, 1.264, 0.115, 0.314, 0.296, 0.075);
  for (const s of [-1, 1]) {
    block(vest, trim, 0.13 * s, 1.36, 0.111, 0.067, 0.215, 0.055, -s * 0.18, -0.31);
    block(vest, strap, 0.13 * s, 1.36, 0.13, 0.048, 0.201, 0.038, -s * 0.18, -0.31);
    block(vest, pad, 0.133 * s, 1.373, 0.15, 0.06, 0.035, 0.017, -s * 0.18);
    block(vest, trim, 0.169 * s, 1.17, 0.073, 0.068, 0.135, 0.104, -s * 0.06);
    block(vest, strap, 0.169 * s, 1.198, 0.114, 0.069, 0.044, 0.035, -s * 0.06);
    // High visibility band on a front-facing section of each upper arm.
    oval(vest, trim, 0.229 * s, 1.291, -0.04, 0.095, 0.079, 0.103, 0, s * 0.44);
    block(vest, 0xd96422, 0.23 * s, 1.293, 0.057, 0.132, 0.022, 0.013, s * 0.49);
  }
  for (let i = -1; i <= 1; i++) {
    block(vest, trim, 0.093 * i, 1.16, 0.153, 0.088, 0.145, 0.056);
    block(vest, olive, 0.093 * i, 1.156, 0.177, 0.079, 0.131, 0.034);
    block(vest, strap, 0.093 * i, 1.187, 0.188, 0.082, 0.054, 0.031);
    block(vest, pad, 0.093 * i, 1.158, 0.204, 0.027, 0.023, 0.009);
    block(vest, strap, 0, 1.328 + 0.029 * i, 0.155, 0.209, 0.016, 0.009);
  }
  block(vest, pad, 0, 1.377, 0.16, 0.135, 0.053, 0.015);
  for (let i = -1; i <= 1; i++) block(vest, 0xffa938, i * 0.029, 1.376, 0.17, 0.016, 0.031, 0.005, -0.36);

  // Rounded cuffs and articulated finger pads. Front is +Z in this rig.
  oval(vest, pad, -0.218, 1.064, 0.195, 0.053, 0.053, 0.068, -0.52);
  oval(vest, trim, -0.218, 1.092, 0.242, 0.06, 0.052, 0.078, -0.48);
  oval(vest, pad, -0.224, 1.121, 0.285, 0.06, 0.046, 0.058);
  for (let i = 0; i < 4; i++) {
    oval(
      vest,
      0x26262a,
      -0.258 + 0.022 * i,
      1.135 + 0.008 * i,
      0.329 - 0.008 * i,
      0.013,
      0.046,
      0.021,
      0.15,
      0.3,
    );
    oval(
      vest,
      0x504a40,
      -0.256 + 0.022 * i,
      1.129 + 0.008 * i,
      0.344 - 0.008 * i,
      0.009,
      0.019,
      0.011,
      0.15,
      0.3,
    );
  }
  oval(vest, pad, -0.211, 1.161, 0.234, 0.06, 0.023, 0.026, 0, 0.32);
  oval(vest, pad, 0.19, 1.133, 0.133, 0.06, 0.061, 0.05);
  oval(vest, trim, 0.129, 1.139, 0.173, 0.08, 0.053, 0.056, 0, -0.19);
  for (let i = 0; i < 4; i++) {
    oval(vest, pad, 0.075 + 0.008 * i, 1.177 - 0.021 * i, 0.21, 0.052, 0.014, 0.026, 0, 0.27);
  }
  const carrier = vest.finish();
  carrier.name = 'carrier';
  carrier.castShadow = carrier.receiveShadow = true;

  // Reinforced collar and ceramic shoulder caps are visible in armor rounds.
  for (const side of [-1, 1]) {
    oval(plate, 0x28303c, side * 0.225, 1.36, -0.023, 0.11, 0.114, 0.127, 0, 0.56 * side);
    block(plate, 0x454f61, side * 0.228, 1.366, 0.077, 0.16, 0.104, 0.044, 0.56 * side);
    for (const y of [1.35, 1.38])
      block(plate, 0xf49832, side * 0.233, y, 0.103, 0.112, 0.013, 0.008, 0.56 * side);
    block(plate, 0x333b4a, side * 0.12, 1.415, 0.098, 0.087, 0.15, 0.098, -0.38 * side);
  }
  block(plate, 0x303741, 0, 1.315, 0.17, 0.242, 0.181, 0.038);
  for (const s of [-1, 1]) block(plate, 0xe79137, s * 0.046, 1.367, 0.194, 0.108, 0.019, 0.012, 0.37 * s);
  block(plate, 0x171e25, 0, 1.304, 0.194, 0.213, 0.015, 0.012);
  const armor = plate.finish({ metalness: 0.23, roughness: 0.57 });
  armor.name = 'armor';
  armor.castShadow = armor.receiveShadow = true;
  armor.visible = false;
  bones.Pecho.attach(kit);
}

// Reuse the baked occlusion channel to give boots and trousers a darker tone.
export function dyeUniform(body) {
  const { color, skinIndex } = body.geometry.attributes;
  const tint = body.skeleton.bones.map((b) =>
    /Pie|Tarso|Cuello/i.test(b.name) ? 0.09 : /Muslo|Espinilla|Cader|Pelvis/i.test(b.name) ? 0.54 : 0.86,
  );
  for (let i = 0; i < color.count; i++) {
    const k = tint[skinIndex.getX(i)];
    color.setXYZ(i, color.getX(i) * k, color.getY(i) * k, color.getZ(i) * k);
  }
  color.needsUpdate = true;
}
