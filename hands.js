// The near-camera gloves use the rifle's local frame. Profiles are in mm so the
// contact points are easy to compare with the fore-end and magazine sections.
import * as T from './vendor/engine.js';
import { clamp01, easeIO } from './shared.js';
import { gloveCloth } from './glove-cloth.js';

const V = T.Vector3;
const Q = T.Quaternion;
const TAU = 2 * Math.PI;
const mm = 0.001;
const foreEnd = new V(-13, -12, -188);
const magazine = new V(-13, -129, -34);
const grip = new V(-13, -110, 167);

// In hand space X points along the fingers, +Y into the palm, -Z toward
// the index finger. Turn the palm in to meet the side of the curved magazine.
function basis(tilt) {
  const x = new V(0, tilt, -1).normalize();
  const y = new V(1, 0, 0);
  return new Q().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, new V().crossVectors(x, y)));
}
const magazineFrame = basis(0.79);
const gripFrame = basis(-0.374);
const ramp = (t, a, b) => easeIO(clamp01((t - a) / (b - a)));
const foreWrist = new V(-64, -57, 44);
const magWrist = new V(-65, -49, 34);
const gripWrist = new V(-62, -48, 29);

const uv = {
  palm: [0, 0, 768, 288],
  thumb: [0, 288, 256, 320],
  finger: [256, 288, 256, 320],
  cuff: [0, 608, 768, 160],
};

// A continuous section around each digit. Duplicate only the UV seam and
// weld its normals so it doesn't catch a line of light as the gun turns.
function surfaces() {
  const positions = [],
    indices = [],
    colors = [],
    coords = [],
    seams = [];
  function loft([left, top, width, height], count, sides, sample) {
    for (let j = 0; j < count; j++) {
      const base = positions.length / 3;
      seams.push(base, base + sides);
      for (let i = 0; i <= sides; i++) {
        const u = i / sides,
          angle = TAU * u;
        const [p, shade] = sample(j, -Math.sin(angle), Math.cos(angle), angle);
        positions.push(p.x * mm, p.y * mm, p.z * mm);
        coords.push((left + 2 + (width - 4) * u) / 768, (top + 2 + ((height - 4) * j) / (count - 1)) / 768);
        colors.push(shade, shade, shade);
        if (i === sides || j === count - 1) continue;
        const a = base + i,
          b = a + sides + 1;
        indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  function finish() {
    const geo = new T.BufferGeometry();
    geo.setIndex(indices);
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(coords, 2));
    geo.computeVertexNormals();
    const n = geo.attributes.normal,
      a = new V(),
      b = new V();
    for (let i = 0; i < seams.length; i += 2) {
      const j = seams[i],
        k = seams[i + 1];
      a.fromBufferAttribute(n, j).add(b.fromBufferAttribute(n, k)).normalize();
      n.setXYZ(j, a.x, a.y, a.z);
      n.setXYZ(k, a.x, a.y, a.z);
    }
    return geo;
  }
  return { loft, finish };
}
const flatten = (n) => Math.sign(n) * Math.abs(n) ** 0.82;

function palm(batch, wrist, depth, padding) {
  // Cross-sections fan out from the oval wrist to the four knuckles.
  // The thumb side sits higher than the ball of the little finger.
  const [x, y, z] = wrist.toArray();
  // [centre xyz, lateral axis xyz, normal axis xyz, baked occlusion].
  // The last two sections tuck under the roots of the fingers.
  // prettier-ignore
  const rings=[
    [x-12,y-9,z+12, -15,12,-19, 10,16,6,.54],
    [x-3,y-2,z+4, -18,16,-22, 12,19,7,.68],
    [x+7,y+4,z-7, -19,18,-27, 13,20,7,1],
    [x+14,y+10,z-17, -18,18,-32, 14,20,7,.93],
    [-42,-42+depth*.56,14, -14,15,-40, 13,18,5,1],
    [-33,-39+depth*.8,7, -10,11,-44, 9,16,2,.97],
    [-25,-38+depth,3, -6,7,-45, 5,15,1,.92],
    [-18,-37+depth,1, -4,4,-45, 3,14,0,1],
    [-12,-36+depth,0, -3,3,-44, 2,13,0,.94],
    [-6,-35+depth,0, -2,1,-43, 1,11,0,.72],
    [0,-35+depth,0, 0,0,-39, 0,7,0,.52],
    [2,-35+depth,0, 0,0,-1, 0,.2,0,.44],
  ];
  batch.loft(uv.palm, rings.length, 32, (j, u, v) => {
    const [x, y, z, a, b, c, d, e, f, shade] = rings[j];
    // Four low crowns, continuous with the metacarpals, not separate caps.
    const lobes = Math.cos(4 * Math.PI * flatten(u));
    const knuckle = v < 0 ? Math.max(0, 1 - Math.abs(j - 7) * 0.33) : 0;
    const lift = (1 - lobes) * knuckle * 2.25;
    const w = flatten(u),
      h = flatten(v) * (1 + lift / 15);
    const seat = padding * Math.max(0, v) * clamp01((j - 4) / 3);
    return [
      new V(x + a * w + d * h, y + b * w + e * h + seat, z + c * w + f * h),
      shade * (1 - 0.42 * Math.max(0, v)) * (0.94 + lift * 0.04 - knuckle * (1 + lobes) * 0.14),
    ];
  });
}

// Carry a local frame down each bent finger. The section narrows at the
// flexion creases and flattens against the wood instead of tapering to a point.
// Each sample gives the centre, two radii and optional shading at a crease.
function digit(batch, isThumb, path, radius = 1) {
  const centers = path.map((p) => new V(...p));
  const widths = [],
    heights = [];
  const width = new V(0, 0, isThumb ? 1 : -1),
    turn = new Q();
  let previous;
  for (let i = 0; i < path.length; i++) {
    const dir = centers[Math.min(i + 1, path.length - 1)]
      .clone()
      .sub(centers[Math.max(0, i - 1)])
      .normalize();
    if (previous) width.applyQuaternion(turn.setFromUnitVectors(previous, dir));
    else width.addScaledVector(dir, -width.dot(dir)).normalize();
    widths.push(width.clone().multiplyScalar(radius * path[i][3]));
    heights.push(new V().crossVectors(dir, width).multiplyScalar(radius * path[i][4]));
    previous = dir;
  }
  batch.loft(isThumb ? uv.thumb : uv.finger, path.length, isThumb ? 20 : 12, (i, u, v) => {
    const p = centers[i]
      .clone()
      .addScaledVector(widths[i], flatten(u))
      .addScaledVector(heights[i], flatten(v));
    const shade = path[i][5] ?? 1;
    const crease = isThumb ? i === 8 || i === 11 : i === 5 || i === 9;
    if (crease && v < 0) p.addScaledVector(heights[i], -0.052 * v);
    return [
      p,
      shade * (1 - 0.48 * Math.max(0, v)) * (crease ? 0.84 : 1) * (1 - (isThumb ? 0.08 : 0.3) * u * u),
    ];
  });
}

// The web of the thumb is on the near side of the rifle. It opens away
// from the fore-end first, then closes around the rear edge of the magazine.
function thumb(batch, pose, hook) {
  // prettier-ignore
  const base = [
   [-58,-52,33,14,11,.67],[-50,-43,27,20,17,.82],
   [-44,-32,22,22,20],[-41,-22,18,21,18],
  ];
  // prettier-ignore
  const rail = [
   [-37,-13,13,19,16],[-34,-5,8,16,14],[-32,1,2,15,13],
   [-31,4,-3,14,12,.84],[-31,7,-9,13,12,.76],
   [-31,10,-15,13.6,12.3],[-31,12,-19,13.4,12.4],
   [-30,14,-25,12.6,11.7,.96],[-30,15,-34,12,11],
   [-30,15,-41,10.8,9.7],[-30,15,-45,8,7.2],
   [-30,15,-47,5,4.3],[-30,15,-48,.3,.3],
  ];
  // prettier-ignore
  const open = [
   [-44,-15,11,19,16],[-46,-10,4,16,14],[-48,-6,-3,15,13],
   [-50,-3,-9,14,12],[-52,0,-14,13,12],[-54,3,-20,13.6,12.3],
   [-55,5,-24,13.4,12.4],[-56,7,-30,12.6,11.7],[-57,9,-38,12,11],
   [-57,10,-44,10.8,9.7],[-57,10,-48,8,7.2],[-57,10,-50,5,4.3],[-57,10,-51,.3,.3],
  ];
  // prettier-ignore
  const mag = [
   [-51.7,-12,12,18,16],[-51.5,-5,7,16,14],[-50,2,2,15,13],
   [-49,7,-2,14,12],[-48,12,-6,13,12],[-46,16,-10,13.6,12.3],
   [-44,20,-13,13.4,12.4],[-40,23,-16,12.6,11.7],[-33,25,-19,12,11],
   [-27,25,-22,10.8,9.7],[-23,25,-24,8,7.2],[-21,25,-25,5,4.3],[-20,25,-25.5,.3,.3],
  ];
  if (hook) {
    // Sweep the pad behind the magazine lip before wrapping the thumb
    // around it. Linear interpolation alone cuts across the rear corner.
    for (const p of mag) {
      const tip = ramp(p[1], 4, 25);
      p[0] -= 14 * tip;
      p[1] += 4 * tip;
    }
  }
  if (pose === 'grip') {
    // The pistol grip flares into the stock above the thumb.
    for (const p of mag) {
      p[0] += 13.1;
      p[2] = p[2] * 0.73 - 6;
      if (p[1] > 15) p[1] += 1.3;
    }
  }
  const tip = pose === 'fore' ? rail : pose === 'open' ? open : mag;
  if (pose === 'mag' || pose === 'grip') {
    base[0] = [-60, -46, 28, 14, 11, 0.67];
    base[1] = [-56, -38, 23, 20, 17, 0.82];
    base[2] = [-53, -28, 19, 21, 19];
    base[3] = [pose === 'mag' ? -52 : -47, -20, 16, 20, 17];
  }
  digit(batch, true, [...base, ...tip]);
}

function triggerFinger(action) {
  // prettier-ignore
  const path=[
    [-22,-34,-30,11,10,.65],[-11,-33,-36,12,12],[-1,-32,-44,11,11],
    [9,-31,-52,10.4,10.8],[21,-30,-60,10.5,10.5],[33,-29,-66,10.5,10],
    [40,-28,-68,10.2,10.2],[46,-26,-70,10.7,10.1],[50,-23,-71,10,10],
    [54,-18,-72,9.7,9.7],[56,-12,-73,9.4,9.7],[57,-6,-73,9.4,9.6],
    [57,1,-73,9.2,9.3],[57,6,-73,8,8],[57,10,-73,5.6,5.6],[57,12,-73,.2,.2],
  ];
  // Withdraw the finger sideways before resting it along the receiver.
  if (action === 'clear' || action === 'rest') {
    const straight = action === 'rest';
    // prettier-ignore
    const free=straight ? [
      [9,-29,-53],[20,-29,-62],[31,-29,-70],[39,-29,-75],[46,-29,-79],
      [52,-29,-83],[59,-29,-87],[64,-29,-90],[68,-29,-92],[73,-29,-95],
      [77,-29,-97],[80,-29,-98],[82,-29,-99]
    ] : [
      [8,-34,-52],[18,-36,-59],[28,-38,-65],[36,-40,-69],[43,-40,-72],
      [49,-39,-75],[55,-38,-77],[60,-36,-78],[65,-33,-79],[69,-29,-80],
      [72,-25,-81],[74,-22,-81],[75,-20,-81]
    ];
    free.forEach((pt, j) => path[j + 3].splice(0, 3, ...pt));
  } else {
    for (const pt of path) {
      const f = clamp01((pt[0] - 22) / 35);
      pt[0] += f * (action === 'pull' ? -0.12 : 1.4);
      pt[2] -= f * 0.9;
    }
  }
  return path;
}

function fingers(batch, pose, action) {
  for (let i = 0; i < 4; i++) {
    // Index to little finger, separated by the width of the padded joints.
    const z = [-32, -10, 12, 32][i];
    const radius = [1, 1.025, 0.98, 0.871][i];
    const length = [0, 4, -2, -11][i];
    const root = pose === 'fore' ? -35 : pose === 'grip' ? -28 : -26;
    const first = [
      [-18, root, z, 10, 9, 0.64],
      [-11, root, z, 12, 12, 0.82],
      [-3, root, z, 11.6, 11.5],
    ];
    let path;
    if (pose === 'grip' && i === 0) {
      path = triggerFinger(action);
    } else {
      let points;
      if (pose === 'fore') {
        // prettier-ignore
        points=[[6,-33],[14,-31],[19,-28],[23,-24],[26,-18],[28,-11],[28,-5],[28,1],[28,6],[27,14],[27,19],[27,22],[27,23]];
      } else if (pose === 'open') {
        // prettier-ignore
        points=[[6,-26],[17,-25],[25,-24],[32,-22],[38,-19],[43,-16],[48,-13],[53,-10],[57,-6],[62,0],[65,4],[67,7],[68,8]];
      } else {
        const x = pose === 'grip' ? (i === 3 ? 37 : 33) : [43, 40, 40, 42][i];
        const h = pose === 'grip' ? 26 : 24;
        // prettier-ignore
        points=[[8,root+1],[18,root+1],[x-11,root+1],[x-5,root+3],[x-1,-17],[x,-10],[x,-3],[x,4],[x-1,11],[x-5,h-5],[x-10,h-2],[x-16,h],[x-19,h]];
      }
      const pads = [11, 10.6, 10.1, 10.9, 11, 10.4, 9.7, 10.1, 10, 9.8, 9, 6.3, 0.3];
      const shades = [1, 0.94, 0.71, 0.97, 1, 0.95, 0.76, 0.9, 1, 0.99, 1, 0.94, 0.89];
      path = first.concat(
        points.map(([x, y], k) => {
          const f = clamp01((k - 5) / 7);
          if (pose === 'fore') {
            y += f * length;
            x += clamp01((k - 3) / 4) * [0.1, 0.9, 0.85, 0.14][i];
          } else if (pose === 'open') {
            x += length * clamp01((k + 2) / 12);
            y += clamp01((k + 1) / 10) * [-3, -2, 2, 7][i];
          } else {
            x -= f * length;
            if (pose === 'grip') {
              if (i === 2) {
                x -= 0.7;
                y += 0.85 * (k < 5 ? 1 : 0) - 1.0 * f;
              }
              if (i === 3) {
                x -= 3.46;
                y += 0.85 * (k < 5 ? 1 : 0) - 1.6 * f;
              }
            } else {
              x += [-0.35, 0.62, -1.98, -4.8][i] * Math.sin((k / 12) * Math.PI);
            }
          }
          const splay = pose === 'open' ? f * (i - 1.5) * 6 : 0;
          return [x, y, z + splay, pads[k], pads[k], shades[k]];
        }),
      );
    }
    digit(batch, false, path, radius);
  }
}
// Radius and padding depend on the object held. Opening the fingers already
// relaxes the palm before the wrist has rotated to catch the magazine.
const palms = {
  fore: [foreWrist, 0, 3.24],
  open: [foreWrist, 9, -1.62],
  mag: [magWrist, 9, -1.62],
  grip: [gripWrist, 7, 0],
};
function shape(name) {
  const pose = name === 'hook' ? 'mag' : ['pull', 'clear', 'rest'].includes(name) ? 'grip' : name;
  const batch = surfaces();
  palm(batch, ...palms[pose]);
  thumb(batch, pose, name === 'hook');
  fingers(batch, pose, name);
  const g = batch.finish();
  g.attributes.position.name = name;
  return g;
}

// Blend positions and normals on the GPU. UVs, seams, and topology are
// identical in all poses. No per-frame skinning or regenerated geometry.
function glove(side, material) {
  const left = side === 'left';
  const base = shape(left ? 'fore' : 'grip');
  const poses = left
    ? [shape('open'), shape('mag'), shape('hook')]
    : [shape('pull'), shape('clear'), shape('rest')];
  for (const key of ['position', 'normal']) base.morphAttributes[key] = poses.map((g) => g.attributes[key]);
  const mesh = new T.Mesh(base, material);
  mesh.name = side + '-glove';
  return mesh;
}

function cuff() {
  const batch = surfaces();
  // Rolled glove edge, recessed seam, compression strap and rib-knit hem.
  // prettier-ignore
  const rows=[
    [-8,15,.38],[-6,24,.45],[-3,31,.65],[1,34,.95],[3,35,.91],
    [6,36,.87],[8,35,.65],[9,37,.51],[10,38,.94],[12,38.6,1],
    [17,38.8,.99],[22,39,.93],[28,39,1],[31,39,.93],[32,38,.64],
    [33,36,.52],[37,36.6,.83],[42,37,.86],[46,38,.65],[49,38,.48],[50,31,.32],[50,.1,.20],
  ];
  batch.loft(uv.cuff, rows.length, 32, (j, u, v, a) => {
    const [y, r, s] = rows[j];
    const width = r + Math.sin(5 * a + j * 0.31) * Math.min(0.38, r * 0.03);
    return [new V(width * u, y, -width * 0.84 * v), s];
  });
  return batch.finish();
}
function sleeve() {
  const batch = surfaces();
  const folds = [28, 32, 36, 39, 40, 44, 42, 41, 47, 48, 43, 52, 55, 48, 55, 57, 52, 61, 62, 65, 64, 68];
  batch.loft([0, 0, 768, 768], folds.length, 24, (j, u, v, a) => {
    // Vary both angle and height to break up the concentric silhouette.
    const f = clamp01((j - 2) * 0.23);
    const wave = Math.sin(5 * a + 0.26 * j) + 0.6 * Math.cos(7 * a - 0.57 * j);
    const r = folds[j] + f * (2.4 * wave + 1.5 * Math.sin(0.91 * j + 2 * a));
    const y = (j / 21) ** 1.52 * 1000 + f * 20 * Math.sin(3 * a + 0.53 * j);
    const shade =
      [0.24, 0.41, 0.61, 0.75, 0.82, 1, 0.76, 0.55, 0.91, 1, 0.61, 0.85, 1, 0.66, 0.83, 0.98, 0.76][j] ?? 1;
    return [new V(u * r, y, -v * r), shade * (0.81 + wave * 0.13)];
  });
  return batch.finish();
}
// A stable palm frame avoids an abrupt twist when a returning arm points
// almost straight at the camera. Let the sleeve bend a little at the wrist.
const strapDir = new V(-0.82, -0.23, -0.71);
const forearm = new V(-0.69, -0.29, 0.665).normalize();

function arm(root, mesh, band, cloth) {
  const wrist = new T.Group();
  wrist.name = mesh.name.replace('glove', 'wrist');
  wrist.add(band, cloth);
  // Keep the first sleeve ring parallel to the cuff. Shear only along
  // the length so the sleeve can follow the elbow without opening a gap.
  cloth.matrixAutoUpdate = false;
  const hem = 0.045;
  root.add(mesh, wrist);
  const x = new V(),
    y = new V(),
    z = new V(),
    frame = new T.Matrix4(),
    line = new V(),
    invBand = new Q();
  return function fit(offset, elbow, inverse) {
    wrist.position
      .copy(offset)
      .multiplyScalar(mm)
      .multiply(mesh.scale)
      .applyQuaternion(mesh.quaternion)
      .add(mesh.position);
    line.copy(elbow).applyQuaternion(inverse).sub(wrist.position);
    y.copy(forearm).multiply(mesh.scale).applyQuaternion(mesh.quaternion);
    y.lerp(x.copy(line).normalize(), 0.46).normalize();
    x.copy(strapDir).multiply(mesh.scale).applyQuaternion(mesh.quaternion);
    z.crossVectors(x, y).normalize();
    x.crossVectors(y, z);
    wrist.quaternion.setFromRotationMatrix(frame.makeBasis(x, y, z));
    line.applyQuaternion(invBand.copy(wrist.quaternion).invert());
    // prettier-ignore
    cloth.matrix.set(
      1, line.x, 0, 0,
      0, Math.max(.06,line.y-hem), 0, hem,
      0, line.z, 1, 0,
      0, 0, 0, 1,
    );
    cloth.matrixWorldNeedsUpdate = true;
  };
}

// The first-person camera has no shadow pass. Darken the existing vertex
// colours on the wood and magazine only where the gloves are close. This
// works with every skin, without shadow textures or an extra draw call.
function contactShadows(gun) {
  const apply = [];
  gun.updateMatrixWorld(true);
  gun.traverse((o) => {
    if (!o.isMesh) return;
    const wood = o.material.name === 'wood';
    if (!wood && o.material.name !== 'mag') return;
    // The clone's geometry is shared with the GLB. Keep the master's baked
    // lighting intact and use a separate, compact, non-interleaved colour.
    const geo = o.geometry.clone();
    o.geometry = geo;
    const { position, color } = geo.attributes;
    const baked = new Uint8Array(position.count * 3),
      amount = new Float32Array(position.count);
    const p = new V(),
      v = new V();
    const shade = (x, y, z, inner, outer) => 1 - ramp(p.distanceTo(v.set(x, y, z)), inner, outer);
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld).multiplyScalar(1000);
      // Right hand stays on the grip. Left-hand shadow follows the pose.
      const fixed = wood ? 0.55 * shade(-12, -115, 163, 41, 78) : 0;
      amount[i] = wood
        ? Math.max(
            shade(-43, 2, -221, 14, 35),
            shade(-46, -3, -197, 17, 41),
            shade(-41, -28, -175, 19, 45),
            shade(-3, -34, -211, 24, 47),
            shade(-6, -32, -167, 23, 44),
          )
        : Math.max(shade(-38, -128, -37, 48, 76), shade(-12, -99, -32, 27, 52), shade(-6, -147, -69, 23, 51));
      v.fromBufferAttribute(color, i)
        .multiplyScalar(255 * (1 - fixed))
        .round()
        .toArray(baked, 3 * i);
    }
    const out = new T.BufferAttribute(baked.slice(), 3, true).setUsage(T.DynamicDrawUsage);
    geo.setAttribute('color', out);
    let last = -1;
    apply.push((support, catchMag) => {
      const strength = wood ? support : catchMag;
      if (strength === last) return;
      last = strength;
      for (let i = 0; i < amount.length; i++) {
        const factor = 1 - 0.7 * strength * amount[i];
        for (let k = 3 * i; k < 3 * i + 3; k++) out.array[k] = Math.round(baked[k] * factor);
      }
      out.needsUpdate = true;
    });
  });
  return (support, catchMag) => {
    for (const update of apply) update(support, catchMag);
  };
}

export function buildHands(gun, camo, textile = gloveCloth()) {
  const shade = contactShadows(gun);
  if (camo) camo.repeat.set(0.86, 1.3);
  const cloth = new T.MeshStandardMaterial({
    map: camo,
    vertexColors: true,
    roughness: 0.96,
    envMapIntensity: 0.54,
  });
  const band = new T.Mesh(cuff(), textile),
    blouse = new T.Mesh(sleeve(), cloth);
  const left = glove('left', textile),
    right = glove('right', textile);
  const fitLeft = arm(gun, left, band, blouse);
  const fitRight = arm(gun, right, band.clone(), blouse.clone());
  right.scale.y = -1;
  right.position.copy(grip).multiplyScalar(mm);
  right.quaternion.copy(gripFrame);
  const inverse = new Q(),
    elbow = new V(),
    at = new V(),
    wrist = new V();
  const start = new Q(),
    pose = left.morphTargetDictionary,
    index = right.morphTargetDictionary;
  return (phase, travelY, travelZ, shot) => {
    // Leave the wood downwards, clear the receiver, then wrap over the mag
    // from its left. Both grips stay fixed relative to the object they hold.
    const reach = clamp01((phase - 0.012) / 0.208) - clamp01((phase - 0.674) / 0.221);
    const move = ramp(reach, 0, 1),
      rotate = ramp(reach, 0.12, 0.89);
    const release = ramp(reach, 0, 0.34),
      squeeze = ramp(reach, 0.71, 1);
    const wrap = ramp(reach, 0.875, 1);
    shade(1 - release, squeeze);
    left.morphTargetInfluences[pose.open] = release - squeeze;
    left.morphTargetInfluences[pose.hook] = squeeze - wrap;
    left.morphTargetInfluences[pose.mag] = wrap;

    // Keep the grip steady as the index finger changes pose.
    const clear = ramp(phase, 0, 0.084) - ramp(phase, 0.91, 0.99);
    const rest = ramp(phase, 0.084, 0.16) - ramp(phase, 0.83, 0.91);
    right.morphTargetInfluences[index.pull] = shot * (1 - clear);
    right.morphTargetInfluences[index.clear] = clear - rest;
    right.morphTargetInfluences[index.rest] = rest;

    left.quaternion.slerpQuaternions(start, magazineFrame, rotate);
    at.lerpVectors(foreEnd, magazine, move);
    at.x -= 105 * Math.sin(Math.PI * move) * ramp(reach, 0.105, 0.3);
    at.z = foreEnd.z + (magazine.z - foreEnd.z) * ramp(reach, 0.045, 0.825);
    const clearance = ramp(reach, 0.6, 0.79) * (1 - squeeze);
    at.y -= clearance * 6;
    at.z += clearance * 7.6;
    at.y -= 58 * Math.sin(Math.PI * ramp(reach, 0, 0.84));
    left.position.copy(at).multiplyScalar(mm);
    left.position.y += travelY;
    left.position.z += travelZ;

    inverse.copy(gun.quaternion).invert();
    wrist.lerpVectors(foreWrist, magWrist, squeeze);
    elbow.set(-0.155 - 0.105 * move, -0.446 - 0.088 * move, -0.212).sub(gun.position);
    fitLeft(wrist, elbow, inverse);
    elbow.set(0.335, -0.43, 0.025).sub(gun.position);
    fitRight(gripWrist, elbow, inverse);
  };
}
