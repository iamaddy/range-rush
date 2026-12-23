import { makeCases, MuzzleSmoke } from './effects.js';
import { ammoPanel } from './hud.js';
import * as THREE from './vendor/engine.js';
import { tr } from './i18n.js';
import { W, H, mobile as MOBILE } from './viewport.js';
import {
  HEAD_Y,
  CHEST_Y,
  FOV_HIP,
  FOV_ADS,
  DEG,
  FONT,
  ACC,
  YEL,
  CYAN,
  ZONES,
  BASE_DMG,
  RELOAD_T,
  rng,
  clamp01,
  lerp,
  easeIO,
  easeOut,
  easeBack,
  spring,
  makeCanvas,
  txt,
  box,
  gunIcon,
  headIcon,
} from './shared.js';
import { buildCourt, placeProps, applyLighting, updateCourt } from './courtyard.js';
import {
  finishRifle,
  addHands,
  animateRifle,
  gearDetails,
  trainingRifle,
  poseArms,
  addVisor,
  fieldKit,
  dyeUniform,
} from './armory.js';
import { camoSkinCanvas } from './skins.js';
export { Vector3 } from './vendor/engine.js';
export const EYE = new THREE.Vector3(0, 1.6, 0); // 眼睛 = 射线起点 = 屏幕中心
function toTexture(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 随机的深浅小点，让平面看起来有质感。 */
function speckle(g, w, h, n, alpha) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = Math.random() < 0.5 ? `rgba(0,0,0,${alpha})` : `rgba(255,255,255,${alpha * 0.6})`;
    g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
}

/** 墙上的环形靶纸。 */
function targetTexture() {
  const c = makeCanvas(600, 800),
    g = c.getContext('2d');
  g.fillStyle = '#e9e2cf';
  g.fillRect(0, 0, 600, 800);
  speckle(g, 600, 800, 8000, 0.04);
  const cx = 300,
    cy = 400;
  for (let r = 10; r >= 1; r--) {
    g.beginPath();
    g.arc(cx, cy, r * 28, 0, Math.PI * 2);
    g.fillStyle = r === 1 ? ACC : r <= 3 ? '#1b1e25' : r % 2 ? '#e9e2cf' : '#d6cdb5';
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = r <= 3 ? '#e9e2cf' : '#1b1e25';
    g.stroke();
  }
  g.strokeStyle = 'rgba(20,20,25,.6)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(cx, 40);
  g.lineTo(cx, 760);
  g.moveTo(20, cy);
  g.lineTo(580, cy);
  g.stroke();
  g.fillStyle = '#1b1e25';
  g.font = `700 34px ${FONT}`;
  g.textAlign = 'center';
  g.fillText('RANGE · 12m', cx, 770);
  return toTexture(c);
}

/** 弹孔：黑洞 + 亮边 + 几道裂纹。 */
function holeTexture() {
  const c = makeCanvas(128, 128),
    g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0,0,0,1)');
  grad.addColorStop(0.28, 'rgba(5,5,5,1)');
  grad.addColorStop(0.42, 'rgba(40,36,32,.85)');
  grad.addColorStop(1, 'rgba(40,36,32,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(255,236,200,.95)';
  g.lineWidth = 5;
  g.beginPath();
  g.arc(64, 64, 21, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#000';
  g.beginPath();
  g.arc(64, 64, 18, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,.6)';
  g.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    const a = Math.random() * Math.PI * 2,
      r = 22 + Math.random() * 30;
    g.beginPath();
    g.moveTo(64 + Math.cos(a) * 16, 64 + Math.sin(a) * 16);
    g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
    g.stroke();
  }
  return toTexture(c);
}

/** 枪口火光：7 道放射状火舌 + 中心亮斑。 */
function flashTexture() {
  const c = makeCanvas(256, 256),
    g = c.getContext('2d');
  g.translate(128, 128);
  for (let i = 0; i < 7; i++) {
    g.rotate((Math.PI * 2) / 7 + Math.random() * 0.3);
    const grad = g.createLinearGradient(0, 0, 0, -120);
    grad.addColorStop(0, 'rgba(255,240,200,1)');
    grad.addColorStop(1, 'rgba(255,140,40,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(-14, 0);
    g.lineTo(0, -80 - Math.random() * 40);
    g.lineTo(14, 0);
    g.fill();
  }
  const core = g.createRadialGradient(0, 0, 0, 0, 0, 60);
  core.addColorStop(0, 'rgba(255,255,240,1)');
  core.addColorStop(0.4, 'rgba(255,200,90,.8)');
  core.addColorStop(1, 'rgba(255,120,30,0)');
  g.fillStyle = core;
  g.beginPath();
  g.arc(0, 0, 60, 0, Math.PI * 2);
  g.fill();
  return toTexture(c);
}

function dotTexture() {
  const c = makeCanvas(64, 64),
    g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,.7)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** 地上的距离标记文字（5m / 10m）。 */
function floorLabel(text) {
  const c = makeCanvas(256, 128),
    g = c.getContext('2d');
  g.fillStyle = 'rgba(255,210,74,.85)';
  g.font = `800 84px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 128, 66);
  return toTexture(c);
}

/** 沙漠迷彩：士兵的衣服和第一人称的袖子。用固定种子，每次画出来都一样。 */
function camoTexture() {
  const c = makeCanvas(512, 512),
    g = c.getContext('2d');
  const r = rng(11);
  g.fillStyle = '#a38d68';
  g.fillRect(0, 0, 512, 512);
  for (const [color, count, size] of [
    ['#86704f', 70, 40],
    ['#bfaa84', 60, 30],
    ['#5d4f37', 45, 22],
  ]) {
    g.fillStyle = color;
    for (let i = 0; i < count; i++) {
      const x = r() * 512,
        y = r() * 512;
      g.beginPath();
      for (let k = 0; k < 7; k++) {
        // 不规则的七边形色块
        const a = (k / 7) * Math.PI * 2,
          rr = size * (0.5 + r());
        g.lineTo(x + Math.cos(a) * rr * 1.4, y + Math.sin(a) * rr);
      }
      g.fill();
    }
  }
  speckle(g, 512, 512, 9000, 0.06);
  const t = toTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(0.38, 0.38);
  return t;
}

const TEX = {
  target: targetTexture(),
  hole: holeTexture(),
  flash: flashTexture(),
  dot: dotTexture(),
};

// ─── 外部素材（全部 CC0：Poly Haven / OpenGameArt，见 README）───
/** 第一人称持枪参数（枪的坐标系里 -z 朝前）。数值是对着画面一点点调出来的。 */
const GUN = {
  yaw: 0.17,
  pitch: 0.15,
  roll: -0.08, // 腰射时枪身略微斜着
  hip: [0.161, -0.191, -0.415], // 腰射位置（右下）
  ads: [0.0133, -0.067, -0.55], // 开镜位置（正中）
  muzzle: [-0.013, -0.033, -0.475], // 枪口
  arms: [
    // 两只手：[手的位置, 肘的位置, 拳头的缩放]
    [
      [0.004, -0.11, 0.17],
      [0.16, -0.3, 0.36],
      [0.038, 0.05, 0.045],
    ],
    [
      [-0.022, -0.053, -0.2],
      [-0.2, -0.27, 0.02],
      [0.04, 0.042, 0.055],
    ],
  ],
};

/**
 * 把原始士兵模型整理成能直接用的靶人：
 *   1. 上色：身体用迷彩，头部的面单独分出来用肤色；装具用橄榄绿 / 狼棕
 *   2. 摆持枪姿势，把 AK 挂到胸口骨骼上
 *   3. 加一顶头盔（爆头击杀时会飞出去）
 *   4. 缩放到脚底在地面、头中心在 HEAD_Y
 * 返回 { wrap 模型, info 碰撞盒要用的尺寸和关节位置 }。
 */
function prepSoldier(root) {
  const V = THREE.Vector3;
  const mat = (color, roughness = 0.85) =>
    new THREE.MeshStandardMaterial({ color, roughness, envMapIntensity: 0.55 });
  const camo = new THREE.MeshStandardMaterial({ map: camoTexture(), roughness: 0.92, envMapIntensity: 0.5 });
  camo.vertexColors = true;
  const skin = mat(0x393638, 0.82);
  skin.vertexColors = true;
  const gear = mat(0xffffff);
  gear.vertexColors = true;

  const bones = {};
  root.traverse((o) => {
    if (o.isBone) bones[o.name] = o;
  });
  const body = root.getObjectByName('Soldado');
  const geo = body.geometry;

  // 1. 按头骨权重将身体迷彩与面罩分组
  const headBone = body.skeleton.bones.findIndex((b) => b.name === 'Cabeza');
  const skinIndex = geo.attributes.skinIndex,
    skinWeight = geo.attributes.skinWeight,
    index = geo.index;
  const headWeight = (v) => {
    let w = 0;
    for (let k = 0; k < 4; k++) if (skinIndex.getComponent(v, k) === headBone) w += skinWeight.getComponent(v, k);
    return w;
  };
  const bodyTris = [],
    headTris = [];
  for (let f = 0; f < index.count; f += 3) {
    const tri = [index.getX(f), index.getX(f + 1), index.getX(f + 2)];
    const onHead = tri.filter((v) => headWeight(v) > 0.5).length >= 2;
    (onHead ? headTris : bodyTris).push(...tri);
  }
  geo.setIndex([...bodyTris, ...headTris]);
  geo.clearGroups();
  geo.addGroup(0, bodyTris.length, 0);
  geo.addGroup(bodyTris.length, headTris.length, 1);
  body.material = [camo, skin];
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (o.name === 'Equipment') o.material = gear;
    o.receiveShadow = true;
    o.castShadow = true;
    o.frustumCulled = false; // 蒙皮模型的包围盒不准，关掉剔除免得被误切
  });

  // 2. 头盔：先量出头的包围盒，再罩一个半球上去（替换原模型的帽子面片）
  root.updateMatrixWorld(true);
  const headBox = new THREE.Box3(),
    p = new V();
  for (let i = 0; i < geo.attributes.position.count; i++) {
    if (headWeight(i) < 0.5) continue;
    body.getVertexPosition(i, p);
    body.localToWorld(p);
    headBox.expandByPoint(p);
  }
  const headSize = headBox.getSize(new V()),
    headCenter = headBox.getCenter(new V());
  const helmetR = (headSize.x / 2) * 1.2;
  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(helmetR, 36, 18, 0, Math.PI * 2, 0, Math.PI * 0.56),
    mat(0x4c5038, 0.67),
  );
  helmet.scale.set(1, 0.95, 1.12);
  helmet.position.set(headCenter.x, headCenter.y + headSize.y * 0.1, headCenter.z - headSize.z * 0.05);
  helmet.castShadow = true;
  helmet.name = 'helmet';
  root.add(helmet);
  root.updateMatrixWorld(true);
  bones.Cabeza.attach(helmet);
  gearDetails(helmet, helmetR);
  addVisor(bones.Cabeza, headCenter, helmetR);

  // 3. 缩放：脚底 → y = 0，头中心 → HEAD_Y
  const footY = bones.PuntaDedoPieL.getWorldPosition(new V()).y - 0.037;
  const scale = HEAD_Y / (headCenter.y - footY);
  const wrap = new THREE.Group(),
    fit = new THREE.Group();
  wrap.add(fit);
  fit.add(root);
  root.position.set(-headCenter.x, -footY, -headCenter.z);
  fit.scale.setScalar(scale);
  wrap.updateMatrixWorld(true);

  // 4. Solve the arms after the rig is in metres. Attach the lightweight
  // rifle to the chest so the hands, gear and hitboxes recoil together.
  poseArms(bones);
  dyeUniform(body);
  fieldKit(bones);
  const ak = trainingRifle();
  ak.position.set(-0.045, 1.224, 0.213);
  ak.scale.setScalar(0.93);
  const z = new V(0.88, 0.35, -0.322).normalize();
  const x = new V().crossVectors(new V(0, 1, 0.13), z).normalize();
  const y = new V().crossVectors(z, x);
  ak.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  bones.Pecho.attach(ak);
  wrap.updateMatrixWorld(true);
  const jointPos = (name) => wrap.worldToLocal(bones[name].getWorldPosition(new V()));
  const info = {
    headR: helmetR * scale,
    arms: [
      ['BrazoL', 'AntebrazoL', 'HuesoMunecaL'],
      ['BrazoR', 'AntebrazoR', 'HuesoMunecaR'],
    ].map((chain) => chain.map(jointPos)),
    chest: jointPos('Pecho'),
    pelvis: jointPos('Pelvis'),
  };
  return { wrap, info };
}

// ─── 粒子 ───
//
// 固定大小的环形缓冲：新粒子覆盖最老的粒子，不分配内存。颜色随寿命变暗。

class Particles {
  constructor(capacity, size) {
    this.n = capacity;
    this.next = 0;
    this.pos = new Float32Array(capacity * 3).fill(-999);
    this.vel = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 3);
    this.baseCol = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.gravity = new Float32Array(capacity);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.mesh = new THREE.Points(
      this.geo,
      new THREE.PointsMaterial({
        size,
        map: TEX.dot,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /**
   * 从点 p 向随机方向喷出 count 个粒子。
   * opts: color [r,g,b], speed, dir 偏向的方向（比如墙面法线）, up 额外向上速度, life 寿命, gravity
   */
  emit(p, count, opts = {}) {
    this.mesh.visible = true;
    const [r, g, b] = opts.color ?? [1, 0.6, 0.2];
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.n;
      this.pos.set([p.x, p.y, p.z], i * 3);
      // 随机方向
      let vx = Math.random() * 2 - 1,
        vy = Math.random() * 2 - 1,
        vz = Math.random() * 2 - 1;
      const len = Math.hypot(vx, vy, vz) || 1;
      const speed = (opts.speed ?? 3) * (0.4 + Math.random() * 0.8);
      vx = (vx / len) * speed;
      vy = (vy / len) * speed;
      vz = (vz / len) * speed;
      if (opts.dir) {
        vx += opts.dir.x * speed * 1.2;
        vy += opts.dir.y * speed * 1.2;
        vz += opts.dir.z * speed * 1.2;
      }
      this.vel.set([vx, vy + (opts.up ?? 1), vz], i * 3);
      const life = (opts.life ?? 0.45) * (0.6 + Math.random() * 0.6);
      this.life[i] = this.maxLife[i] = life;
      this.gravity[i] = opts.gravity ?? 9;
      this.baseCol.set([r, g, b], i * 3);
    }
  }

  update(dt) {
    if (!this.mesh.visible) return;
    let live = 0;
    const drag = Math.exp(-2.5 * dt);
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      const i3 = i * 3;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.pos[i3 + 1] = -999;
        this.col.fill(0, i3, i3 + 3);
        continue;
      }
      live++;
      this.vel[i3 + 1] -= this.gravity[i] * dt;
      for (let a = 0; a < 3; a++) {
        if (a !== 1) this.vel[i3 + a] *= drag; // 只有水平方向有空气阻力
        this.pos[i3 + a] += this.vel[i3 + a] * dt;
      }
      if (this.pos[i3 + 1] < 0.01) {
        // 落地弹一下
        this.pos[i3 + 1] = 0.01;
        this.vel[i3 + 1] *= -0.3;
      }
      const fade = this.life[i] / this.maxLife[i];
      for (let a = 0; a < 3; a++) this.col[i3 + a] = this.baseCol[i3 + a] * fade;
    }
    this.mesh.visible = live > 0;
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }

  clear() {
    this.life.fill(0);
    this.pos.fill(-999);
    this.col.fill(0);
    this.update(0);
  }
}

// ─── 靶人 ───
//
// 看得见的是士兵模型；射线判定用的是另一套看不见的碰撞盒（略大一点，头部大 15%），
// 每个碰撞盒的 userData.zone 记着它是哪个部位。碰撞盒和模型骨骼一起晃、一起倒。

const HITBOX_MAT = new THREE.MeshBasicMaterial({ visible: false });
const tmpQ = new THREE.Quaternion();
const FRIEND_TINT = new THREE.Color(0.16, 1.06, 4.8); // 人质的衣服颜色（乘在原色上）

class Dummy {
  constructor(soldier) {
    const info = soldier.info;
    this.hitboxes = [];
    this.mats = []; // 模型的全部材质，受击白闪时一起变亮

    // 加一个看不见的碰撞盒
    const hitbox = (geo, zone, parent, x = 0, y = 0, z = 0) => {
      const o = new THREE.Mesh(geo, HITBOX_MAT);
      o.position.set(x, y, z);
      o.visible = false;
      o.userData.zone = zone;
      o.userData.dummy = this;
      parent.add(o);
      this.hitboxes.push(o);
      return o;
    };

    // 层级：root（位置）→ pivot（倒地时绕脚转）→ 模型 + 碰撞盒（legs / torso → head / arms）
    const root = (this.root = new THREE.Group());
    const pivot = (this.pivot = new THREE.Group());
    root.add(pivot);

    // 模型：每个靶人一份独立的骨骼和材质
    const model = (this.model = THREE.cloneRig(soldier.wrap));
    pivot.add(model);
    this.bones = {};
    model.traverse((o) => {
      if (o.isBone) this.bones[o.name] = o;
      if (!o.isMesh) return;
      o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
      this.mats.push(...[o.material].flat());
    });
    this.baseColors = this.mats.map((m) => m.color.clone());
    model.updateMatrixWorld(true);
    // 会动的关节：记下静止姿势，以及“世界坐标里的某根轴”换算到骨骼自己坐标系里是哪根轴
    const joint = (name, worldAxis) => {
      const bone = this.bones[name];
      const inv = bone.getWorldQuaternion(new THREE.Quaternion()).invert();
      return {
        bone,
        rest: bone.quaternion.clone(),
        axis: new THREE.Vector3(...worldAxis).applyQuaternion(inv).normalize(),
      };
    };
    this.joints = {
      chest: joint('Costillas', [1, 0, 0]),
      twist: joint('Abdomen', [0, 1, 0]),
      head: joint('Cabeza', [1, 0, 0]),
      armL: joint('BrazoL', [1, 0, 0]),
      armR: joint('BrazoR', [1, 0, 0]),
      legL: joint('MusloL', [1, 0, 0]),
      legR: joint('MusloR', [1, 0, 0]),
      stanceL: joint('MusloL', [0, 0, 1]),
      stanceR: joint('MusloR', [0, 0, 1]),
    };

    // 碰撞盒（位置量自模型的骨盆、胸口、肩肘腕）
    const pz = info.pelvis.z;
    this.legs = [-1, 1].map((side) => {
      const g = new THREE.Group();
      g.position.set(side * 0.1, 0.9, pz);
      pivot.add(g);
      hitbox(new THREE.CapsuleGeometry(0.095, 0.72, 2, 8), 'leg', g, 0, -0.45, 0);
      return g;
    });

    const torso = (this.torso = new THREE.Group());
    torso.position.set(0, 0.9, pz);
    pivot.add(torso);
    hitbox(new THREE.CapsuleGeometry(0.21, 0.32, 2, 10), 'body', torso, 0, 0.32, (info.chest.z - pz) * 0.5);

    const head = (this.head = new THREE.Group());
    head.position.set(0, 0.66, -pz);
    torso.add(head);
    hitbox(new THREE.SphereGeometry(info.headR * 1.15, 14, 10), 'head', head, 0, 0.1, 0); // 比头盔大 15%

    // 手臂：肩 → 肘 → 腕，两节胶囊
    this.arms = info.arms.map((points) => {
      const g = new THREE.Group();
      torso.add(g);
      const local = points.map((p) => p.clone().sub(torso.position));
      for (let i = 0; i < 2; i++) {
        const a = local[i],
          d = local[i + 1].clone().sub(a),
          r = 0.068;
        const h = hitbox(new THREE.CapsuleGeometry(r, Math.max(0.02, d.length() - r), 2, 8), 'arm', g);
        h.position.copy(a).addScaledVector(d, 0.5);
        h.quaternion.setFromUnitVectors(UP, d.normalize());
      }
      return g;
    });

    // 头盔：爆头击杀时飞出去，复活时放回原处
    this.helmet = model.getObjectByName('helmet');
    this.helmetHome = {
      parent: this.helmet.parent,
      position: this.helmet.position.clone(),
      scale: this.helmet.scale.clone(),
      quaternion: this.helmet.quaternion.clone(),
    };
    this.helmetFly = null;

    this.carrier = model.getObjectByName('carrier');
    this.armor = model.getObjectByName('armor');
    this.weapon = model.getObjectByName('training-rifle');
    this.reset();
  }

  /** 关节在静止姿势上绕自己的轴转 angle 弧度。 */
  setJoint(j, angle) {
    j.bone.quaternion.copy(j.rest).multiply(tmpQ.setFromAxisAngle(j.axis, angle));
  }

  reset() {
    this.hp = 100;
    this.landed = false;
    this.stepPhase = 0;
    this.legs.forEach((g) => g.rotation.set(0, 0, 0));
    this.alive = true;
    this.active = true; // 正在用的槽位
    this.hiding = false; // 正在缩回去（没打倒就跑了）
    this.respawnAt = null;
    this.state = 'up'; // up 站着 / fall 正在倒 / down 倒在地上
    // 受击弹簧：身体后仰、扭转、头部后甩、手臂甩动
    this.flinch = { p: 0, v: 0 };
    this.twist = { p: 0, v: 0 };
    this.headJ = { p: 0, v: 0 };
    this.armF = { p: 0, v: 0 };
    this.phi = 0; // 倒地角度
    this.w = 0; // 倒地角速度
    this.flashT = 0; // 受击白闪
    this.spawnT = 1; // 出生动画进度 0→1
    this.root.visible = true;
    this.pivot.rotation.set(0, 0, 0);
    this.pivot.position.set(0, 0, 0);
    for (const j of Object.values(this.joints)) j.bone.quaternion.copy(j.rest);
    if (this.helmetFly) {
      const home = this.helmetHome;
      home.parent.add(this.helmet);
      this.helmet.position.copy(home.position);
      this.helmet.scale.copy(home.scale);
      this.helmet.quaternion.copy(home.quaternion);
      this.helmetFly = null;
    }
  }

  /** 人质：整身染成蓝色，一眼就能和敌人区分开。 */
  setFriendly(on, armored = false) {
    this.friendly = on;
    this.weapon.visible = this.carrier.visible = !on;
    this.armor.visible = !on && !!armored;
    this.mats.forEach((m, i) => {
      m.color.copy(this.baseColors[i]);
      if (on) m.color.multiply(FRIEND_TINT);
    });
  }

  /** 受击：按部位给弹簧一个冲量。dir 是子弹方向，决定往哪边扭。 */
  impact(zone, dir) {
    const side = Math.sign(dir.x || 0.01);
    if (zone === 'head') {
      this.headJ.v += 16;
      this.flinch.v += 2.2;
      this.twist.v += side * 1.5;
    } else if (zone === 'leg') {
      this.flinch.v += 1.2;
      this.twist.v += side * 1.2;
    } else {
      this.flinch.v += 3.4;
      this.twist.v += side * 3.2;
      this.armF.v += 5;
    }
    this.flashT = 0.08;
  }

  /** 死亡：像一块板一样往后倒，爆头倒得更快，头盔被打飞。 */
  die(zone, dir) {
    this.alive = false;
    this.state = 'fall';
    this.phi = 0.02;
    this.w = zone === 'head' ? 3.0 : 2.3;
    if (zone === 'head') this.popHelmet(dir);
  }

  popHelmet(dir) {
    if (this.helmetFly || !this.root.parent) return;
    this.root.parent.attach(this.helmet); // 脱离骨骼，改挂到场景上，保持当前的世界位置
    this.helmetFly = {
      v: new THREE.Vector3(dir.x * 3 + 0.5, 4.8, dir.z * 3),
      spin: new THREE.Vector3(-14, 5, 4),
    };
  }

  update(dt, realDt, time) {
    spring(this.flinch, 120, 11, dt);
    spring(this.twist, 110, 10, dt);
    spring(this.headJ, 160, 9, dt);
    spring(this.armF, 90, 8, dt);
    const J = this.joints;

    if (this.state === 'fall' || this.state === 'down') {
      if (this.state === 'fall') {
        // 倒下的板：重力让角速度越来越快；碰到地面反弹一点，弹不动了就停
        this.w += 7.5 * Math.sin(this.phi) * dt;
        this.phi += this.w * dt;
        const lim = Math.PI / 2 - 0.06;
        if (this.phi >= lim) {
          this.phi = lim;
          this.w = -this.w * 0.28;
          if (Math.abs(this.w) < 0.35) {
            this.state = 'down';
            this.w = 0;
          }
        }
      }
      const pr = clamp01(this.phi / (Math.PI / 2));
      this.pivot.rotation.x = -this.phi;
      this.pivot.position.y = 0.16 * Math.sin(this.phi);
      this.head.rotation.x = -0.55 * pr - this.headJ.p * 0.06;
      this.torso.rotation.set(0, 0, 0);
      this.setJoint(J.head, -0.55 * pr - this.headJ.p * 0.06);
      this.setJoint(J.chest, -0.25 * pr);
      this.setJoint(J.twist, 0);
      this.setJoint(J.armL, -0.9 * pr + 0.5 * Math.sin(this.phi * 2) * (1 - pr)); // 倒的时候手臂甩一下
      this.setJoint(J.armR, -0.7 * pr);
      this.setJoint(J.legL, 0.15 * pr);
      this.setJoint(J.legR, 0.28 * pr);
    } else {
      const t = this.tg;
      const velocity = t.amp * t.w * Math.cos(t.w * time + t.ph);
      const breath = Math.sin(t.age * 2.8 + t.ph);
      const lean = -this.flinch.p * 0.06 + breath * 0.011;
      const twist = this.twist.p * 0.05 + 0.024 * Math.cos(t.age * 1.65 + t.ph) + velocity * 0.015;
      const nod = -this.headJ.p * 0.06 - breath * 0.008;
      // Anchor the stance at the hips. Swing the leg capsules with the model.
      this.stepPhase += Math.abs(velocity) * dt * 7.2;
      const step = Math.sin(this.stepPhase) * Math.min(1, Math.abs(velocity)) * 0.064;
      this.setJoint(J.stanceL, -0.087 - step);
      this.setJoint(J.stanceR, 0.087 + step);
      this.legs[0].rotation.z = -0.087 - step;
      this.legs[1].rotation.z = 0.087 + step;
      this.torso.rotation.x = lean;
      this.torso.rotation.y = twist;
      this.head.rotation.x = nod;
      this.setJoint(J.chest, lean);
      this.setJoint(J.twist, twist);
      this.setJoint(J.head, nod * 1.3);
      this.setJoint(J.armL, -this.armF.p * 0.05);
      this.setJoint(J.armR, -this.armF.p * 0.05);
    }

    // 飞出去的头盔：抛物线 + 乱转，落地弹一下
    if (this.helmetFly) {
      const f = this.helmetFly,
        h = this.helmet;
      f.v.y -= 9.8 * dt;
      h.position.addScaledVector(f.v, dt);
      h.rotation.x += f.spin.x * dt;
      h.rotation.y += f.spin.y * dt;
      h.rotation.z += f.spin.z * dt;
      if (h.position.y < 0.1) {
        h.position.y = 0.1;
        f.v.y *= -0.3;
        f.v.x *= 0.6;
        f.v.z *= 0.6;
        f.spin.multiplyScalar(0.5);
      }
    }

    // 出生：从地里“弹”出来；缩回去就是反过来
    if (this.hiding) {
      this.spawnT = Math.max(0, this.spawnT - dt / 0.22);
      this.root.scale.set(1, Math.max(0.01, easeOut(this.spawnT)), 1);
      if (this.spawnT === 0) {
        this.active = false;
        this.root.visible = false;
      }
    } else if (this.spawnT < 1) {
      this.spawnT = Math.min(1, this.spawnT + dt / 0.28);
      this.root.scale.set(1, Math.max(0.01, easeBack(this.spawnT)), 1);
    } else {
      this.root.scale.set(1, 1, 1);
    }

    // 受击白闪。击杀停顿时 dt = 0，所以按真实时间也扣一点，保证闪一下就灭
    this.flashT = Math.max(0, this.flashT - Math.max(dt, realDt * 0.5));
    const f = 0.39 * (this.flashT / 0.08) ** 1.4;
    for (const m of this.mats) m.emissive.setRGB(f, f * 0.85, f * 0.7);
  }
}

// ─── 靶场 ───
const UNIT_CYL = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
const UP = new THREE.Vector3(0, 1, 0);
const raycaster = new THREE.Raycaster();
const tmpV = new THREE.Vector3(),
  tmpV2 = new THREE.Vector3();

/** 把一根单位圆柱摆成从 a 到 b、半径 r 的线段（用来画弹光）。 */
function placeSegment(mesh, a, b, r) {
  const d = b.clone().sub(a),
    len = d.length();
  mesh.position.copy(a).addScaledVector(d, 0.5);
  mesh.quaternion.setFromUnitVectors(UP, d.normalize());
  mesh.scale.set(r, Math.max(1e-4, len), r);
}

export class Range {
  static renderer() {
    return new THREE.WebGLRenderer({
      canvas: document.getElementById('world'),
      antialias: true,
      alpha: false,
      powerPreference: MOBILE ? 'default' : 'high-performance',
    });
  }

  constructor(app, sound, assets, quality, renderer) {
    this.app = app;
    this.sound = sound;
    this.assets = assets;
    this.renderer = renderer;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.info.autoReset = false;
    const s = (this.scene = new THREE.Scene());
    const probe = new THREE.PMREMGenerator(renderer);
    s.environment = probe.fromEquirectangular(assets.sky).texture;
    probe.dispose();
    assets.sky.dispose();
    s.fog = new THREE.Fog(0xffe6c2, 6, 42);
    this.camera = new THREE.PerspectiveCamera(FOV_HIP, W / H, 0.03, 160);

    this.solids = [];
    buildCourt(this, assets.tex, TEX.target, floorLabel);
    const soldier = prepSoldier(assets.soldier);
    // 最多同时 3 个靶人；没用到的藏起来
    this.dummies = [0, 1, 2].map(() => {
      const d = new Dummy(soldier);
      d.active = false;
      d.root.visible = false;
      s.add(d.root);
      return d;
    });

    // 枪挂在 rig 上，rig 跟着视角转
    this.rig = new THREE.Object3D();
    this.rig.rotation.order = 'YXZ';
    s.add(this.rig);
    this.gun = this.buildGun();
    this.rig.add(this.gun);
    // 枪单独放在第 1 层，用固定视野的相机再画一遍（游戏里常说的 viewmodel）：
    // 开镜时主相机视野变窄，枪却不会跟着被放大变形，也不会插进墙里
    this.gun.traverse((o) => {
      o.layers.set(1);
      if (o.material) o.material.fog = false;
    });
    s.traverse((o) => {
      if (o.isLight) o.layers.enableAll();
    });
    this.gunCamera = new THREE.PerspectiveCamera(FOV_HIP, W / H, 0.01, 10);
    this.gunCamera.layers.set(1);

    // 特效
    this.sparks = new Particles(600, 0.05);
    s.add(this.sparks.mesh);
    this.dust = new Particles(300, 0.09);
    this.dust.mesh.material.blending = THREE.NormalBlending;
    s.add(this.dust.mesh);
    this.holeMat = new THREE.MeshBasicMaterial({
      map: TEX.hole,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    });
    this.holeGeo = new THREE.PlaneGeometry(0.075, 0.075);
    this.holes = new THREE.InstancedMesh(this.holeGeo, this.holeMat, 96);
    this.holes.count = 0;
    this.holes.frustumCulled = false;
    this.holeCursor = 0;
    this.decal = new THREE.Object3D();
    s.add(this.holes);
    this.fx = new THREE.Group();
    s.add(this.fx);
    this.tracers = [];
    this.tracerMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.93,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.spareTracers = [];
    this.shells = [];
    this.brass = makeCases(16);
    s.add(this.brass);
    this.smoke = new MuzzleSmoke(s);

    this.freeze = 0; // 击杀停顿剩余时间
    this.flashT = 0; // 枪口火光剩余时间
    this.hitMarker = null; // 准星上的命中“×”
    this.damageNums = [];
    this.killFeed = null;
    this.setQuality(quality);
    this.setTheme(0);
  }

  async warm() {
    // Compile the skinned target before the first round. KHR lets the driver
    // do its work without holding the UI thread. Avoid creating variants
    // for invisible colliders in browsers that do not support the extension.
    const { renderer, scene, camera } = this;
    const dummy = this.dummies[0].root;
    dummy.position.set(0.42, 0, -5.8);
    dummy.visible = true;
    // Prime transient materials as well so the first trigger pull never has
    // to create a different shader for the flash, sparks, gas or brass.
    const preview = [this.flashSprite, this.sparks.mesh, this.dust.mesh, this.smoke.mesh];
    const tracer = this.addTracerMesh();
    for (const obj of preview) obj.visible = true;
    try {
      if (renderer.extensions.has('KHR_parallel_shader_compile')) {
        await renderer.compileAsync(scene, camera);
      }
      // Warm texture uploads and both passes behind the title screen. Only
      // rasterize a small patch. Shadow targets manage their own viewport.
      renderer.setScissor(0, 0, 8, 8);
      renderer.setScissorTest(true);
      this.render();
    } finally {
      renderer.setScissorTest(false);
      this.fx.remove(tracer);
      this.spareTracers.push(tracer);
      for (const obj of preview) obj.visible = false;
      dummy.visible = false;
    }
  }

  setQuality(mode) {
    const resolution = mode === 'low' ? 512 : mode === 'high' || !MOBILE ? 2048 : 1024;
    const shadow = this.sun.shadow;
    if (shadow.mapSize.width !== resolution) {
      shadow.map?.dispose();
      shadow.map = null;
      shadow.mapSize.set(resolution, resolution);
    }
    this.quality = mode;
    this.renderer.shadowMap.needsUpdate = true;
    this.nextShadow = -1;
  }

  addProp(key, model) {
    placeProps(this, key, model);
    this.nextShadow = -1;
  }

  /** 第一人称的枪：AK 模型 + 两只手臂（迷彩袖子 + 手套）。muzzle = 枪口，port = 抛壳口。 */
  buildGun() {
    const g = new THREE.Group();
    const ak = this.assets.ak.clone(true);
    this.akMats = []; // 换皮肤时要用到原来的材质参数
    ak.traverse((o) => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      finishRifle(o);
      if (o.material.name === 'mag') this.magazine = o;
      const m = o.material;
      this.akMats.push({
        m,
        orig: { map: m.map, color: m.color.clone(), metalness: m.metalness, roughness: m.roughness },
      });
    });
    g.add(ak);

    this.support = addHands(g, camoTexture(), GUN.arms);
    this.magHome = this.magazine.position.clone();

    this.muzzle = new THREE.Object3D();
    this.muzzle.position.set(...GUN.muzzle);
    g.add(this.muzzle);
    this.port = new THREE.Object3D();
    this.port.position.set(0.03, 0.012, -0.03);
    g.add(this.port);

    this.flashSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: TEX.flash,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
      }),
    );
    this.flashSprite.scale.set(0.22, 0.22, 1);
    this.flashSprite.position.copy(this.muzzle.position).add(new THREE.Vector3(0, 0, -0.04));
    this.flashSprite.visible = false;
    g.add(this.flashSprite);
    this.flashLight = new THREE.PointLight(0xffb060, 0, 6, 2); // 开火时照亮周围
    this.flashLight.position.copy(this.muzzle.position);
    g.add(this.flashLight);

    g.traverse((o) => {
      if (o.isMesh) o.castShadow = false;
    });
    return g;
  }

  muzzleWorld(out = new THREE.Vector3()) {
    this.rig.updateMatrixWorld(true);
    return this.muzzle.getWorldPosition(out);
  }

  /** 射线判定：从 origin 沿 dir 打出去，返回最近的命中（墙、靶纸或靶人的碰撞盒）。 */
  hitTest(origin, dir, far) {
    raycaster.set(origin, dir);
    raycaster.far = far;
    const targets = [...this.solids];
    for (const d of this.dummies) {
      if (!d.active || !d.alive || d.hiding) continue;
      d.root.updateMatrixWorld(true); // 靶人这一帧可能刚移动过，先把碰撞盒的位置更新到最新
      targets.push(...d.hitboxes);
    }
    return raycaster.intersectObjects(targets, false)[0] ?? null;
  }

  /**
   * 开一枪。子弹是从眼睛（屏幕中心）发出的一条射线，瞬间到达；
   * 从枪口飞出去的那道光只是画给你看的，不参与判定。
   */
  shoot(dir) {
    const muzzle = this.muzzleWorld();
    const hit = this.hitTest(EYE, dir, 80);
    const end = hit ? hit.point.clone() : EYE.clone().addScaledVector(dir, 60);

    this.flashT = 0.048;
    this.freshFlash = true;
    if (this.quality !== 'low') this.smoke.emit(muzzle, dir);
    this.flashSprite.material.rotation = Math.random() * Math.PI;
    this.ejectShell();
    this.tracers.push({ a: muzzle.clone(), b: end.clone(), head: 0, mesh: this.addTracerMesh() });
    this.sound.shot(this.app.ammo, this.app.ads > 0.6);

    if (!hit) return;
    const zone = hit.object.userData.zone;
    if (zone) this.hitDummy(hit.object.userData.dummy, zone, hit.point, dir);
    else this.hitWall(hit, dir);
  }

  /** 打在墙上：贴一个弹孔，冒点灰和火花。 */
  hitWall(hit, dir) {
    const normal = hit.face
      ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld)
      : dir.clone().negate();
    const hole = this.decal;
    hole.position.copy(hit.point).addScaledVector(normal, 0.004);
    hole.lookAt(tmpV.copy(hit.point).add(normal));
    hole.rotation.z = Math.random() * 6.28;
    hole.scale.setScalar(0.85 + Math.random() * 0.3);
    hole.updateMatrix();
    this.holes.setMatrixAt(this.holeCursor, hole.matrix);
    this.holeCursor = (this.holeCursor + 1) % this.holes.instanceMatrix.count;
    this.holes.count = Math.min(this.holes.count + 1, this.holes.instanceMatrix.count);
    this.holes.instanceMatrix.needsUpdate = true;
    this.sound.surface(hit.object.userData.sound, hit.distance);
    this.dust.emit(hit.point, 8, {
      color: [0.78, 0.68, 0.52],
      speed: 1.2,
      dir: normal,
      life: 0.6,
      gravity: 3,
      up: 0.3,
    });
    this.sparks.emit(hit.point, 4, { color: [1, 0.7, 0.3], speed: 2.5, dir: normal, life: 0.2 });
  }

  /**
   * 打中靶人：扣血、命中提示、伤害数字、受击晃动；死了就击杀停顿 + 倒地。
   * 重甲打身体只有一半伤害；“只算爆头”的关打身体没伤害。打中人质直接扣分。
   */
  hitDummy(d, zone, point, dir) {
    const R = this.app.rules,
      head = zone === 'head';
    const back = dir.clone().negate();
    if (d.friendly) {
      d.hp = 0;
      d.impact(zone, dir);
      d.tg.deadX = this.targetX(d);
      d.die(zone, dir);
      this.hitMarker = { t: 0, head: false, kill: true, bad: true };
      this.killFeed = { t: 0, head: false, friendly: true };
      this.sparks.emit(point, 18, { color: [0.4, 0.7, 1], speed: 2.4, dir: back, life: 0.35 });
      this.sound.penalty();
      this.app.shake += 1.2;
      this.app.onFriendly(d);
      return;
    }
    let dmg = BASE_DMG * ZONES[zone].mult;
    if (!head && R.headOnly) dmg = 0;
    else if (!head && R.armor) dmg *= 0.5;
    d.hp -= dmg;
    const kill = d.hp <= 0;

    this.hitMarker = { t: 0, head, kill, blocked: dmg === 0 };
    this.damageNums.push({
      p: point.clone(),
      dmg: Math.round(dmg),
      head,
      t: 0,
      dx: (Math.random() - 0.5) * 60,
      armor: R.armor && !head,
    });
    if (kill) this.killFeed = { t: 0, head };
    if (head) this.sound.headshot();
    else if (dmg === 0) this.sound.block();
    else this.sound.hit(R.armor);

    d.impact(zone, dir);
    this.sparks.emit(point, head ? 34 : 18, {
      color: dmg === 0 ? [0.8, 0.85, 0.9] : head ? [1, 0.95, 0.85] : [1, 0.55, 0.15],
      speed: head ? 3.5 : 2.6,
      dir: back,
      life: 0.35,
    });
    if (head) this.sparks.emit(point, 16, { color: [0.3, 0.8, 1], speed: 2.2, life: 0.5 });

    if (kill) {
      this.freeze = head ? 0.1 : 0.07; // 整个世界停顿一下，击杀才有“分量”
      this.app.shake += 1.4;
      d.tg.deadX = this.targetX(d);
      d.die(zone, dir);
    }
    this.app.onHit(d, zone, kill, dmg);
  }

  /** 相对于玩家视角的左右声像。 */
  pan(d) {
    const { x, z } = d.root.position;
    const yaw = this.app.viewAngles().yaw;
    return (0.93 * (x * Math.cos(yaw) - z * Math.sin(yaw))) / Math.max(1, Math.hypot(x, z) * 0.54);
  }

  /** 靶人横移时的坐标，倒地后固定。 */
  targetX(d) {
    const t = d.tg;
    if (t.deadX != null) return t.deadX;
    return t.x + t.amp * Math.sin(t.w * this.app.t + t.ph);
  }

  /** 章节灯光：白天 / 黄昏 / 傍晚。 */
  setTheme(i) {
    applyLighting(this, i);
    this.nextShadow = -1;
  }

  /** 换枪皮肤：每次先恢复 AK 原来的材质，再套上皮肤。 */
  setSkin(skin) {
    this.tracerMat.color.setHex(skin.tracer ?? 0xffe08a);
    for (const { m, orig } of this.akMats) {
      Object.assign(m, {
        map: orig.map,
        metalness: orig.metalness,
        roughness: orig.roughness,
        emissiveMap: null,
        emissiveIntensity: 1,
      });
      m.color.copy(orig.color);
      m.emissive.setHex(0);
      if (skin.camo) {
        m.map = skin.camoTex ||= toTexture(camoSkinCanvas(skin.camo));
        m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping;
        m.color.setHex(0xffffff);
      }
      if (skin.tint != null) m.color.setHex(skin.tint);
      if (skin.nomap) m.map = null;
      if (skin.metal != null) m.metalness = skin.metal;
      if (skin.rough != null) m.roughness = skin.rough;
      if (skin.emissive) {
        m.emissive.setHex(skin.emissive);
        m.emissiveMap = orig.map;
        m.emissiveIntensity = skin.glow ?? 1;
      }
      m.needsUpdate = true;
    }
  }

  addTracerMesh() {
    const m = this.spareTracers.pop() || new THREE.Mesh(UNIT_CYL, this.tracerMat);
    m.visible = false;
    this.fx.add(m);
    return m;
  }

  /** 从抛壳口往右上方甩出一枚弹壳。 */
  ejectShell() {
    this.rig.updateMatrixWorld(true);
    const p = this.port.getWorldPosition(new THREE.Vector3());
    const v = new THREE.Vector3(1.6 + Math.random() * 0.5, 1.3 + Math.random() * 0.4, 0.4).applyQuaternion(
      this.rig.quaternion,
    );
    const mesh =
      this.shells.length >= this.brass.instanceMatrix.count ? this.shells.shift().mesh : new THREE.Object3D();
    mesh.position.copy(p);
    mesh.rotation.set(0.3, 0, -0.93);
    const spin = new THREE.Vector3(Math.random() * 20, Math.random() * 20, Math.random() * 20);
    this.shells.push({ mesh, v, spin, bounces: 0 });
  }

  clearFx() {
    this.holes.count = this.holeCursor = 0;
    this.flashT = this.flashLight.intensity = 0;
    this.freshFlash = this.flashSprite.visible = false;
    for (const t of this.tracers) this.spareTracers.push(t.mesh);
    this.brass.count = 0;
    this.smoke.clear();
    this.shells = [];
    this.fx.clear();
    this.tracers = [];
    this.sparks.clear();
    this.dust.clear();
    this.hitMarker = null;
    this.damageNums = [];
    this.killFeed = null;
    for (const d of this.dummies) {
      d.reset();
      d.active = false;
      d.root.visible = false;
      d.respawnAt = null;
    }
  }

  update(dt) {
    const realDt = dt;
    if (this.freeze > 0) {
      // 击杀停顿：整个世界停住
      this.freeze -= dt;
      dt = 0;
    }
    for (const d of this.dummies) {
      // 靶人位置：x 上做正弦横移
      if (!d.active) continue;
      d.root.position.set(this.targetX(d), 0, d.tg.z);
      const before = d.phi;
      d.update(dt, realDt, this.app.t);
      if (before < 1.45 && d.phi >= 1.45 && !d.landed) {
        this.sound.fall(this.pan(d));
        d.landed = true;
      }
    }

    // 枪口火光闪一帧，大小随机
    this.flashT = Math.max(0, this.flashT - realDt);
    this.flashSprite.visible = this.freshFlash || this.flashT > 0;
    this.flashLight.intensity = this.flashSprite.visible ? 1.7 + 1.7 * clamp01(this.flashT / 0.048) : 0;
    if (this.flashSprite.visible) {
      const k = 0.18 + Math.random() * 0.1;
      this.flashSprite.scale.set(k, k, 1);
    }

    updateCourt(this, dt);
    this.updateTracers(dt);
    this.updateShells(dt);
    this.smoke.update(realDt, this.renderer.domElement.height);
    this.sparks.update(dt);
    this.dust.update(dt);

    if (this.hitMarker) {
      this.hitMarker.t += dt;
      if (this.hitMarker.t > 0.45) this.hitMarker = null;
    }
    for (const n of this.damageNums) n.t += dt;
    this.damageNums = this.damageNums.filter((n) => n.t < 0.9);
    if (this.killFeed) {
      this.killFeed.t += dt;
      if (this.killFeed.t > 2.6) this.killFeed = null;
    }
  }

  /** 弹光：一段 1.6 米长的亮线，以 160 m/s 从枪口飞向命中点。 */
  updateTracers(dt) {
    for (const t of this.tracers) {
      const len = t.a.distanceTo(t.b);
      t.head += 160 * dt;
      // Clamp the leading edge only. Clamping the tail to the leading
      // edge would strand every tracer at its impact point for the round.
      const head = Math.min(t.head, len),
        tail = Math.max(0, t.head - 1.6);
      if (tail >= len - 1e-3) {
        t.dead = true;
        this.fx.remove(t.mesh);
        this.spareTracers.push(t.mesh);
        continue;
      }
      const dir = tmpV.copy(t.b).sub(t.a).normalize();
      placeSegment(
        t.mesh,
        tmpV2.copy(t.a).addScaledVector(dir, tail),
        t.a.clone().addScaledVector(dir, head),
        0.006,
      );
      t.mesh.visible = true;
    }
    this.tracers = this.tracers.filter((t) => !t.dead);
  }

  /** 弹壳：抛物线 + 乱转，落地弹两下。 */
  updateShells(dt) {
    this.brass.count = this.shells.length;
    for (const s of this.shells) {
      if (s.bounces >= 3) continue;
      s.v.y -= 9.8 * dt;
      s.mesh.position.addScaledVector(s.v, dt);
      s.mesh.rotation.x += s.spin.x * dt;
      s.mesh.rotation.y += s.spin.y * dt;
      s.mesh.rotation.z += s.spin.z * dt;
      if (s.mesh.position.y < 0.006) {
        s.mesh.position.y = 0.006;
        if (++s.bounces === 1) {
          const p = s.mesh.position,
            yaw = this.app.viewAngles().yaw;
          this.sound.shell((p.x * Math.cos(yaw) - p.z * Math.sin(yaw)) * 0.5);
        }
        if (s.bounces === 3) s.mesh.rotation.set(0, s.mesh.rotation.y, Math.PI / 2);
        s.v.y *= -0.35;
        s.v.x *= 0.5;
        s.v.z *= 0.5;
        s.spin.multiplyScalar(0.5);
      }
    }
    for (let i = 0; i < this.shells.length; i++) {
      const { mesh } = this.shells[i];
      mesh.updateMatrix();
      this.brass.setMatrixAt(i, mesh.matrix);
    }
    if (this.shells.length) this.brass.instanceMatrix.needsUpdate = true;
  }

  render() {
    const renderer = this.renderer;
    renderer.info.reset();
    const view = this.app.viewAngles(),
      kick = this.app.kick.p;

    // 枪：跟着视角转，开镜时从右下移到屏幕中间；kick 让枪身往后一顶、枪口上扬
    this.rig.position.copy(EYE);
    this.rig.rotation.set(view.pitch + kick * DEG, view.yaw, 0);
    const a = easeIO(this.app.ads);
    this.gun.position.set(
      lerp(GUN.hip[0], GUN.ads[0], a),
      lerp(GUN.hip[1], GUN.ads[1], a),
      lerp(GUN.hip[2], GUN.ads[2], a) + kick * 0.014,
    );
    this.gun.rotation.set(kick * DEG * 2.2 + lerp(GUN.pitch, 0, a), lerp(GUN.yaw, 0, a), lerp(GUN.roll, 0, a));

    animateRifle(this, a, RELOAD_T);
    // 镜头：在视角基础上叠加 kick（视觉后坐）和抖动。这两样只影响画面，不影响子弹方向
    const shake = this.app.shake,
      n = this.app.shakeNoise;
    const yaw = view.yaw + n.x * shake * 0.004;
    const pitch = view.pitch + kick * DEG + n.y * shake * 0.004;
    this.camera.position.copy(EYE);
    this.camera.quaternion.setFromEuler(new THREE.Euler(pitch, yaw, n.z * shake * 0.003, 'YXZ'));
    this.camera.fov = lerp(FOV_HIP, FOV_ADS, easeIO(this.app.ads));
    this.camera.updateProjectionMatrix();
    this.camera.layers.set(0);
    // Render the world shadow map only once. The weapon pass never updates it.
    if (this.quality === 'high' || this.app.t + 1e-6 >= this.nextShadow) {
      renderer.shadowMap.needsUpdate = true;
      this.nextShadow = this.app.t + 1 / (this.quality === 'low' ? 24 : 60);
    }
    renderer.render(this.scene, this.camera);

    // 第二遍只画枪：清掉深度、去掉天空和雾，枪就永远盖在场景上面
    const c = this.gunCamera;
    c.position.copy(this.camera.position);
    c.quaternion.copy(this.camera.quaternion);
    c.fov = lerp(FOV_HIP, 42, a);
    c.updateProjectionMatrix();
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.scene, c);
    renderer.autoClear = true;
    this.freshFlash = false;
  }

  /** 3D 点 → 2D 叠加层坐标。 */
  project(p) {
    const v = p.clone().project(this.camera);
    return { x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H, behind: v.z > 1 };
  }

  /** 角度 → 屏幕上的像素半径（用来画散布圈）。 */
  degToPx(deg) {
    return ((Math.tan(deg * DEG) / Math.tan((this.camera.fov / 2) * DEG)) * H) / 2;
  }

  /** 跟着 3D 场景走的 HUD：准星、命中提示、伤害数字、击杀播报、弹药。 */
  drawHUD(g) {
    // 准星画在“真实瞄准点”上：镜头被 kick 顶起来时，准星不跟着跳
    const aim = this.project(EYE.clone().addScaledVector(this.app.aimDir(), 30));
    this.drawTargetMarks(g);
    this.drawCrosshair(g, aim);
    if (this.hitMarker) this.drawHitMarker(g, aim);

    for (const n of this.damageNums) {
      const p = this.project(n.p);
      if (p.behind) continue;
      const t = n.t,
        alpha = 1 - clamp01((t - 0.55) / 0.35),
        pop = 1 + 0.5 * (1 - easeOut(clamp01(t / 0.15)));
      const x = p.x + 50 + n.dx;
      const blocked = n.dmg === 0;
      txt(g, blocked ? tr('无效') : String(n.dmg), x, p.y - 40 - t * 90, {
        size: (n.head ? 64 : blocked ? 38 : 46) * pop,
        color: n.head ? '#ff3b3b' : blocked || n.armor ? '#9fb4c8' : '#fff',
        w: 900,
        alpha,
        stroke: 8,
      });
      if (n.head) txt(g, tr('爆头'), x, p.y - 100 - t * 90, { size: 34, color: YEL, w: 900, alpha, stroke: 6 });
      else if (n.armor && !blocked) txt(g, '🛡', x, p.y - 96 - t * 90, { size: 30, alpha });
    }

    if (this.killFeed) this.drawKillFeed(g);
    ammoPanel(g, this.app);
  }

  /**
   * 靶人头上的标记：人质牌子、“还剩多久缩回去”的倒计时条；
   * 跑到画面外的敌人在屏幕边上画一个箭头。
   */
  drawTargetMarks(g) {
    for (const d of this.dummies) {
      if (!d.active || !d.alive || d.hiding) continue;
      const x = this.targetX(d);
      const top = this.project(tmpV.set(x, HEAD_Y + 0.42, d.tg.z));
      if (top.behind) continue;
      const onScreen = top.x > 30 && top.x < W - 30;
      if (onScreen && d.spawnT >= 1) {
        if (d.friendly) {
          box(g, top.x - 90, top.y - 30, 180, 54, 25, 'rgba(40,120,255,.88)', 'rgba(255,255,255,.7)');
          txt(g, tr('人质'), top.x, top.y - 4, { max: 155, size: 33, color: '#fff', w: 900 });
        } else if (d.tg.life) {
          const left = 1 - clamp01(d.tg.age / d.tg.life),
            w = 150;
          box(g, top.x - w / 2 - 3, top.y - 13, w + 6, 26, 13, 'rgba(0,0,0,.6)');
          box(g, top.x - w / 2, top.y - 10, Math.max(20, w * left), 20, 10, left < 0.35 ? '#ff4d4d' : YEL);
        }
      }
      if (!onScreen && !d.friendly) {
        const chest = this.project(tmpV.set(x, CHEST_Y, d.tg.z));
        const side = chest.x < W / 2 ? -1 : 1,
          ax = side < 0 ? 46 : W - 46;
        const ay = Math.max(420, Math.min(H - 420, chest.y));
        const pulse = 0.7 + 0.3 * Math.sin(this.app.clock * 10);
        g.save();
        g.translate(ax, ay);
        g.scale(side, 1);
        g.globalAlpha = pulse;
        g.fillStyle = ACC;
        g.strokeStyle = 'rgba(0,0,0,.5)';
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo(26, 0);
        g.lineTo(-14, -30);
        g.lineTo(-14, 30);
        g.closePath();
        g.stroke();
        g.fill();
        g.restore();
      }
    }
  }

  /** 十字准星：四条线之间的空隙 = 当前散布。开镜时淡出，换成红点。 */
  drawCrosshair(g, aim) {
    const gap = 12 + this.degToPx(this.app.spreadDeg()),
      len = 26;
    g.save();
    g.globalAlpha = 1 - easeIO(this.app.ads);
    g.lineCap = 'round';
    const lineColor = this.app.onTarget ? '#ff5a5a' : '#fff'; // 准星压着敌人时变红
    for (const [width, color] of [
      [9, 'rgba(0,0,0,.55)'],
      [5, lineColor],
    ]) {
      // 先画黑边再画白线
      g.lineWidth = width;
      g.strokeStyle = color;
      g.beginPath();
      g.moveTo(aim.x - gap - len, aim.y);
      g.lineTo(aim.x - gap, aim.y);
      g.moveTo(aim.x + gap, aim.y);
      g.lineTo(aim.x + gap + len, aim.y);
      g.moveTo(aim.x, aim.y - gap - len);
      g.lineTo(aim.x, aim.y - gap);
      g.moveTo(aim.x, aim.y + gap);
      g.lineTo(aim.x, aim.y + gap + len);
      g.stroke();
    }
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(aim.x, aim.y, 3.5, 0, Math.PI * 2);
    g.fill();
    g.restore();

    if (this.app.ads > 0.6) {
      // 红点镜
      g.save();
      g.globalAlpha = clamp01((this.app.ads - 0.6) / 0.3);
      g.shadowColor = '#ff2a2a';
      g.shadowBlur = 18;
      g.fillStyle = '#ff3b3b';
      g.beginPath();
      g.arc(aim.x, aim.y, 7, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  }

  /** 命中“×”：一出现先放大再收回；爆头是红色，击杀更大。 */
  drawHitMarker(g, aim) {
    const h = this.hitMarker,
      k = 1 + 0.6 * (1 - easeOut(clamp01(h.t / 0.12)));
    const r0 = (h.kill ? 22 : 16) * k,
      r1 = (h.kill ? 50 : 36) * k;
    g.save();
    g.globalAlpha = 1 - clamp01((h.t - 0.25) / 0.2);
    g.lineCap = 'round';
    const color = h.bad ? '#4f9dff' : h.blocked ? '#9fb4c8' : h.head ? '#ff3030' : '#fff';
    const layers = [
      [h.kill ? 12 : 9, 'rgba(0,0,0,.5)'],
      [h.kill ? 7 : 5, color],
    ];
    for (const [width, color] of layers) {
      g.lineWidth = width;
      g.strokeStyle = color;
      g.beginPath();
      for (const [sx, sy] of [
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ]) {
        g.moveTo(aim.x + sx * r0, aim.y + sy * r0);
        g.lineTo(aim.x + sx * r1, aim.y + sy * r1);
      }
      g.stroke();
    }
    g.restore();
  }

  /** 右上角的击杀播报：“你 [枪] 训练靶 [爆头]”。 */
  drawKillFeed(g) {
    const t = this.killFeed.t,
      head = this.killFeed.head,
      friendly = this.killFeed.friendly;
    const x = W * 0.97,
      y = Math.max(263, (60 * H) / innerHeight + 75),
      w = head ? 492 : 420;
    g.save();
    g.globalAlpha = clamp01(t / 0.12) * (1 - clamp01((t - 2.2) / 0.4));
    box(
      g,
      x - w,
      y - 36,
      w,
      72,
      14,
      'rgba(10,12,18,.78)',
      friendly ? 'rgba(79,157,255,.9)' : head ? 'rgba(255,77,77,.8)' : 'rgba(255,255,255,.25)',
    );
    txt(g, tr('你'), x - w + 22, y + 2, { max: 62, size: 34, color: CYAN, w: 800, align: 'left' });
    gunIcon(g, x - w + 114, y);
    txt(g, friendly ? tr('人质 ✕') : tr('训练靶'), x - w + 247, y + 2, {
      max: 146,
      size: 34,
      color: friendly ? '#7fb6ff' : '#fff',
      w: 800,
      align: 'left',
    });
    if (head) headIcon(g, x - 60, y);
    g.restore();
  }
}
