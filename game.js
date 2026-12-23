import { soundDesign } from './sound.js';
import { scorePanel, clockPanel } from './hud.js';
import { installControls, pointerLocked } from './controls.js';
import { Save, Audio, Haptics, Ads, $, showScreen, countUp, toast, sleep, starsHTML, today } from './shell.js';
import { loadLang, tr, translateDOM, fitText } from './i18n.js';
import { bindViewport, fitMakegamePlayer, W, H, mobile as MOBILE } from './viewport.js';
import { coreAssets } from './delivery.js';
import { gunSwatch } from './skins.js';
import {
  DEG,
  MAG,
  CHEST_Y,
  HEAD_Y,
  FIRE_DT,
  ACC,
  YEL,
  RELOAD_T,
  clamp01,
  easeIO,
  easeBack,
  rng,
  spring,
  txt,
  box,
} from './shared.js';

fitMakegamePlayer();
const out = $('out'),
  ctx = out.getContext('2d');
if (MOBILE) document.body.classList.add('touch');

// Texture and mesh downloads can overlap the language request. Attach the
// rejection handler immediately in case the locale server takes longer.
const essential = coreAssets((n) => progress(n * 0.72));
essential.catch(() => {});
await loadLang();
translateDOM();
document.title = tr('王牌靶场 · Range Rush');
const fitMenu = () =>
  fitText(document.querySelectorAll('.kicker, .menu .col > span:first-child, .menu .col small'));
fitMenu();
document.fonts.ready.then(fitMenu);
window.addEventListener('resize', fitMenu);

let Vector3, EYE, tmpV, viewport;
const save = new Save('range', {
  coins: 0,
  stars: [], // 每关拿到的星数
  bestScore: [], // 每关最高分
  challengeBest: 0,
  skins: ['classic'], // 已买的枪皮肤
  skin: 'classic',
  music: true,
  sfx: true,
  haptics: true,
  assist: MOBILE, // 辅助瞄准：触屏默认开
  quality: 'auto',
  sens: 1, // 灵敏度档位 0 / 1 / 2
  daily: { last: '', streak: 0 },
});
// 旧版只存了一个最高分
try {
  const old = +localStorage.getItem('gd:shooter');
  if (old > save.get('challengeBest')) save.set('challengeBest', old);
} catch {}
const SENS = [0.75, 1, 1.3];
/** yaw / pitch → 单位方向向量。yaw = 0、pitch = 0 时朝 -z。 */
function dirFrom(yaw, pitch, out = new Vector3()) {
  return out.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
}

/** 从眼睛看向点 p 需要的 yaw / pitch。 */
function anglesTo(p) {
  const d = p.clone().sub(EYE);
  return { yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)) };
}

/**
 * 弹道路线：第 i 发子弹时视角被顶到哪（单位：度，累计值）。
 * 先往上跳，再往左摆，再往右摆。路线固定 → 玩家可以练出“压枪”的手感。
 */
const PATTERN = (() => {
  const p = [];
  let x = 0,
    y = 0;
  for (let i = 0; i < MAG; i++) {
    if (i > 0) {
      if (i < 10) {
        y += 0.5;
        x += i % 2 ? 0.05 : -0.04;
      } // 前 10 发：往上
      else if (i < 19) {
        y += 0.12;
        x -= 0.3;
      } // 然后往左
      else {
        y += 0.05;
        x += 0.35;
      } // 最后往右
    }
    p.push({ x, y });
  }
  return p;
})();

// ─── 音效 ───
//
const audio = new Audio(
  'assets/sfx/',
  [
    'shot',
    'shot_dry',
    'shell',
    'hit',
    'headshot',
    'kill',
    'empty',
    'reload',
    'pop',
    'whiz',
    'thud',
    'slowmo',
    'ding',
    'buzzer',
  ],
  { music: 'bgm', sfxOn: save.get('sfx'), musicOn: save.get('music') },
);
Haptics.on = save.get('haptics');

const Sound = soundDesign(audio);

// ─── 枪皮肤 ───
//
// 只改第一人称 AK 的材质：tint 和原贴图相乘；camo 换一张迷彩贴图；nomap 去掉贴图（纯金属）。
// tracer 是弹光颜色。

// prettier-ignore
const GUN_SKINS = [
  { id: 'classic', name: tr('原厂木纹'), price: 0 },
  { id: 'black', name: tr('暗夜战术'), price: 300, tint: 0x45484e, rough: 0.55, metal: 0.35 },
  { id: 'desert', name: tr('沙漠迷彩'), price: 400, camo: ['#c8b07e', '#a08454', '#e2d1a6', '#6e5a3a'] },
  { id: 'jungle', name: tr('丛林迷彩'), price: 500, camo: ['#5c7440', '#3a4a28', '#86985a', '#22301a'] },
  { id: 'arctic', name: tr('极地白'), price: 600, camo: ['#e6ebf0', '#bcc6d2', '#ffffff', '#8d9aaa'], tracer: 0xdff4ff },
  { id: 'dragon', name: tr('赤龙'), price: 800, tint: 0xc4281f, emissive: 0x5a0800, metal: 0.45, rough: 0.35, tracer: 0xff6a40 },
  { id: 'neon', name: tr('霓虹'), price: 1000, tint: 0x1c2036, emissive: 0x00c8ff, glow: 0.4, tracer: 0x6fe8ff },
  { id: 'gold', name: tr('黄金'), price: 1500, tint: 0xffc548, nomap: true, metal: 1, rough: 0.22, tracer: 0xffd76a },
];
const gunSkinById = (id) => GUN_SKINS.find((s) => s.id === id) || GUN_SKINS[0];

// ─── 关卡和规则 ───

const RESPAWN_T = 0.7; // 击杀后多久出新靶
const PTS = { head: 30, body: 10, arm: 10, leg: 5 }; // 每枪按部位给分
const KILL_PTS = { head: 100, body: 50 }; // 击杀奖励（乘以连杀倍数，最多 ×4）
const FRIEND_PENALTY = 150; // 误伤人质扣分
const TIME_CAP = 90; // 弹药关 / 清场关的时间上限

const CHAPTERS = [
  { name: tr('训练场'), en: 'TRAINING' },
  { name: tr('移动靶'), en: 'MOVING TARGETS' },
  { name: tr('精英考核'), en: 'ELITE' },
];

/**
 * 30 关。每关一行：
 *   mode   time = 限时得分 / ammo = 子弹有限 / kills = 清场（打够数量，越快奖励越多）
 *   time / ammo / kills  对应模式的数值
 *   n      同时最多几个靶人（1~3）
 *   z / x  靶人距离范围（米，负数 = 前方）/ 左右散开的范围
 *   amp/w  左右横移的幅度 / 角速度
 *   life   靶人站多久就缩回去（秒，0 = 不缩）。没打倒就跑掉了，连杀中断
 *   hostage  出人质的概率。人质穿蓝衣服，打中扣分
 *   armor  重甲：打身体只有一半伤害，爆头还是一枪
 *   headOnly  只有爆头才算伤害
 *   bloom  连射散布：一直按着打会越来越散
 * 星级门槛见 STAR_TABLE。
 */
const STAGE_DEFAULTS = {
  mode: 'time',
  time: 30,
  ammo: 0,
  kills: 0,
  n: 1,
  z: [-6, -7.5],
  x: 1.2,
  amp: 0,
  w: 0,
  life: 0,
  hostage: 0,
  armor: false,
  headOnly: false,
  bloom: false,
  boss: false,
  tip: '',
};
// prettier-ignore
const STAGE_ROWS = [
  // 第 1 章 训练场
  { name: tr('新兵报到'), time: 30, z: [-6, -7], x: 1.0, tip: tr('拖动瞄准，开火打倒靶人。打头一枪倒，打身体要 4 枪。') },
  { name: tr('双靶'), time: 30, n: 2, z: [-6, -7.5], x: 1.4, tip: tr('同时出两个靶，打完一个马上转向下一个。') },
  { name: tr('弹药有限'), mode: 'ammo', ammo: 60, z: [-6, -8], tip: tr('只有两个弹匣，子弹打完就结束。点射比扫射省子弹。') },
  { name: tr('拉远一点'), time: 35, z: [-8, -10], x: 1.4, tip: tr('远处的靶小一些，可以开镜（右键 / 开镜按钮）再打。') },
  { name: tr('爆头练习'), time: 30, z: [-6, -7], headOnly: true, tip: tr('这关只有爆头算数，打身体没有伤害。') },
  { name: tr('限时清场'), mode: 'kills', kills: 8, n: 2, z: [-6, -8], x: 1.6, tip: tr('打倒 8 个靶人就过关，用时越短奖励越多。') },
  { name: tr('会躲的靶'), time: 35, n: 2, z: [-6, -8], life: 3, tip: tr('靶人头上有倒计时条，条走完就缩回去了。') },
  { name: tr('压枪'), time: 35, z: [-9, -11], bloom: true, tip: tr('连射时准星会往上跳，边打边往下拉；或者两三发一停。') },
  { name: tr('三靶齐射'), time: 40, n: 3, z: [-6, -9], x: 1.8, tip: tr('屏幕边上的箭头指着画面外的靶人。') },
  { name: tr('新兵结业'), time: 45, n: 2, z: [-6, -10], x: 1.8, life: 3.2, amp: 0.4, w: 1, bloom: true, boss: true, tip: tr('第一章的考核：远近都有，还会躲。') },
  // 第 2 章 移动靶
  { name: tr('开始横移'), time: 35, z: [-6.5, -9], amp: 0.8, w: 1.3, tip: tr('靶人会左右走，准星稍微提前一点。') },
  { name: tr('人质'), time: 35, n: 2, z: [-6, -8], x: 1.6, hostage: 0.3, tip: tr('穿蓝衣服、头上有“人质”标记的不要打，打中扣 150 分。') },
  { name: tr('移动又会躲'), time: 40, n: 2, amp: 0.7, w: 1.4, life: 3.2, z: [-6, -8.5] },
  { name: tr('移动弹药关'), mode: 'ammo', ammo: 60, n: 2, amp: 0.8, w: 1.5, bloom: true, z: [-6, -8.5], tip: tr('子弹有限，打移动靶更要点射。') },
  { name: tr('移动爆头'), time: 35, amp: 0.7, w: 1.2, headOnly: true, z: [-6, -7.5] },
  { name: tr('快速横移'), time: 40, amp: 1.2, w: 2.0, z: [-7, -10] },
  { name: tr('清场救人质'), mode: 'kills', kills: 10, n: 3, amp: 0.5, w: 1.2, hostage: 0.3, z: [-6, -9], x: 1.8 },
  { name: tr('远距移动'), time: 40, n: 2, z: [-9, -11.5], amp: 0.9, w: 1.6, bloom: true },
  { name: tr('闪现靶'), time: 40, n: 3, life: 2.1, amp: 0.4, w: 1, z: [-6, -9], x: 1.8, tip: tr('靶人只站两秒，看到就打。') },
  { name: tr('移动靶考核'), time: 50, n: 3, amp: 1.1, w: 1.9, life: 3.2, hostage: 0.2, bloom: true, z: [-6.5, -10], x: 1.8, boss: true },
  // 第 3 章 精英考核
  { name: tr('重甲'), time: 40, z: [-6, -8], armor: true, tip: tr('重甲靶身体很硬，瞄头打。') },
  { name: tr('重甲移动'), time: 40, n: 2, armor: true, amp: 0.9, w: 1.6, z: [-6.5, -9] },
  { name: tr('一枪一个'), mode: 'ammo', ammo: 45, n: 2, headOnly: true, z: [-6, -8], x: 1.5, tip: tr('只有爆头算数，子弹也不多。') },
  { name: tr('人质密集'), time: 40, n: 3, hostage: 0.45, amp: 0.6, w: 1.4, life: 2.8, z: [-6, -9], x: 1.8 },
  { name: tr('极限距离'), time: 45, n: 2, z: [-10, -11.5], amp: 0.8, w: 1.4, bloom: true },
  { name: tr('闪电清场'), mode: 'kills', kills: 12, n: 3, amp: 1, w: 2, bloom: true, z: [-6.5, -10], x: 1.8 },
  { name: tr('重甲闪现'), time: 40, n: 3, armor: true, life: 2.4, z: [-6, -9], x: 1.8 },
  { name: tr('最后一梭'), mode: 'ammo', ammo: 60, n: 3, amp: 1.2, w: 2.2, bloom: true, hostage: 0.2, z: [-6.5, -10], x: 1.8 },
  { name: tr('精英考核'), time: 50, n: 3, armor: true, amp: 1.2, w: 2.4, life: 2.8, hostage: 0.25, bloom: true, z: [-6.5, -10.5], x: 1.8 },
  { name: tr('王牌射手'), time: 60, n: 3, armor: true, amp: 1.5, w: 2.6, life: 2.6, hostage: 0.25, bloom: true, z: [-7, -11.5], x: 1.8, boss: true, tip: tr('最后一关：重甲、人质、会躲、快速横移，全都有。') },
];

/**
 * 按难度估算一个“打得好”的分数（用自动瞄准的机器人在每关跑出来校准过），
 * 三颗星分别是它的 30% / 55% / 85%。
 *   secsPerKill  平均几秒打倒一个：越远、横移越快、越硬越慢；同时出的靶越多越快
 *   perKill      平均每个击杀多少分：连杀倍数会把它推得很高，爆头关更高
 */
function autoStars(S) {
  const dist = -(S.z[0] + S.z[1]) / 2;
  const hard =
    1 +
    (dist - 7) * 0.09 +
    S.amp * 0.3 +
    S.amp * S.w * 0.06 +
    (S.armor ? 0.35 : 0) +
    (S.headOnly ? 0.55 : 0) +
    (S.bloom ? 0.05 : 0) +
    (S.life ? 0.3 / S.life : 0) +
    S.hostage * 0.5;
  const secsPerKill = (1.75 * hard) / (1 + (S.n - 1) * 0.45);
  const perKill = (S.headOnly ? 380 : S.armor ? 300 : 230) * (S.n > 1 ? 1.15 : 1);
  let kills;
  if (S.mode === 'time') kills = S.time / secsPerKill;
  else if (S.mode === 'ammo') kills = Math.min(TIME_CAP / secsPerKill, S.ammo / (4.5 * hard));
  else kills = S.kills;
  let full = kills * perKill;
  if (S.mode === 'kills') full += Math.max(0, S.par - S.kills * secsPerKill) * 20;
  const round = (v) => Math.max(10, Math.round(v / 10) * 10);
  return [0.3, 0.55, 0.85].map((k) => round(full * k));
}

/**
 * 三颗星的分数线。用一个“中等水平”的自动瞄准机器人（反应 0.4 秒、有抖动、只压一半枪）
 * 每关跑 5 次取平均，三颗星 = 平均分的 28% / 50% / 80%。真人用手指瞄比机器人慢，
 * 所以一般能拿 1~2 星，3 星要练。新加的关不在表里时由 autoStars() 估算。
 */
const STAR_TABLE = [
  [950, 1750, 2800], // 1
  [2000, 3550, 5650], // 2
  [650, 1150, 1800], // 3
  [950, 1650, 2650], // 4
  [1650, 2950, 4750], // 5
  [650, 1150, 1800], // 6
  [2250, 4050, 6450], // 7
  [1000, 1750, 2800], // 8
  [3600, 6450, 10300], // 9
  [2800, 5000, 8000], // 10
  [1100, 1950, 3100], // 11
  [1700, 3000, 4800], // 12
  [2650, 4750, 7650], // 13
  [700, 1250, 2000], // 14
  [1850, 3250, 5250], // 15
  [1150, 2050, 3250], // 16
  [800, 1400, 2250], // 17
  [2450, 4350, 6950], // 18
  [2100, 3750, 6000], // 19
  [2400, 4300, 6850], // 20
  [1050, 1900, 3050], // 21
  [2150, 3800, 6100], // 22
  [1050, 1850, 2950], // 23
  [1700, 3050, 4900], // 24
  [2500, 4500, 7150], // 25
  [1050, 1850, 2950], // 26
  [1550, 2750, 4450], // 27
  [850, 1500, 2400], // 28
  [1050, 1850, 3000], // 29
  [1250, 2250, 3600], // 30
];

const STAGES = STAGE_ROWS.map((row, index) => {
  const S = { ...STAGE_DEFAULTS, ...row, index, chapter: Math.floor(index / 10) };
  if (S.mode === 'kills') S.par = Math.round(S.kills * 2.6 + (S.n < 2 ? 4 : 0)); // 清场关：比 par 快多少秒，每秒奖励 20 分
  S.stars = row.stars || STAR_TABLE[index] || autoStars(S);
  return S;
});

// 60 秒挑战：到了 at 秒切到下一级（最早的玩法）
// prettier-ignore
const CHALLENGE = [
  { at: 0,  name: tr('固定靶'),   en: 'STATIC',     z: [-6, -7.5],  x: 1.0, amp: 0,   w: 0,   bloom: false },
  { at: 12, name: tr('拉远一点'), en: 'FARTHER',    z: [-7, -10],   x: 1.6, amp: 0,   w: 0,   bloom: false },
  { at: 24, name: tr('开始横移'), en: 'STRAFING',   z: [-6.5, -9],  x: 1.2, amp: 0.8, w: 1.3, bloom: true },
  { at: 36, name: tr('更快更远'), en: 'FASTER',     z: [-7.5, -11], x: 1.0, amp: 1.3, w: 1.9, bloom: true },
  { at: 48, name: tr('最后冲刺'), en: 'FINAL PUSH', z: [-7, -11],   x: 0.8, amp: 1.6, w: 2.6, bloom: true },
];
const ROUND = 60;

// 状态机：idle → play → ending → over；play 可以进出 paused
const game = {
  state: 'idle',
  kind: 'stage',
  stage: null,
  time: 0,
  elapsed: 0,
  level: 0,
  banner: null,
  score: 0,
  bonus: 0,
  shots: 0,
  hits: 0,
  heads: 0,
  kills: 0,
  headKills: 0,
  escaped: 0,
  friendlyHits: 0,
  combo: 0,
  lastKill: -9,
  bestCombo: 0,
  endT: 0,
  endReason: '',
  pops: [],
  lastTick: 0,
};

const app = {
  range: null,
  clock: 0, // 真实时间
  t: 0, // 游戏时间
  realDt: 0,
  rules: { ...STAGE_DEFAULTS }, // 当前生效的规则（关卡行，或挑战模式的当前等级）

  // 视角
  yaw: 0,
  pitch: 0,
  swayX: 0,
  swayY: 0,
  ads: 0,
  adsT: 0, // 开镜进度 0~1 和目标值
  recoil: { x: 0, y: 0, tx: 0, ty: 0 }, // 真后坐：改变子弹方向（度）
  kick: { p: 0, v: 0 }, // 视觉后坐：只顶镜头和枪身
  shake: 0,
  shakeNoise: { x: 0, y: 0, z: 0 },
  onTarget: null, // 准星压着的敌人（辅助瞄准用）

  // 枪
  ammo: MAG,
  reserve: Infinity,
  reloading: 0,
  fireCd: 0,
  held: false, // 扳机按住 = 全自动
  burstLeft: 0, // 轻点一下 = 打一发
  streak: 0, // 这一梭子打了几发（决定弹道走到 PATTERN 第几格）
  lastShot: -9,
  rand: rng(Date.now() & 0xffff),
  timers: [],

  init(range) {
    this.range = range;
    this.range.setSkin(gunSkinById(save.get('skin')));
    this.aimAt(new Vector3(0, CHEST_Y, -7));
  },

  /** 视角 = 玩家自己转的角度 + 后坐力把枪口顶上去的角度。 */
  viewAngles() {
    return { yaw: this.yaw - this.recoil.x * DEG, pitch: this.pitch + this.recoil.y * DEG };
  },
  aimDir() {
    const v = this.viewAngles();
    return dirFrom(v.yaw, v.pitch);
  },

  /** 子弹散布（度）。开了 bloom 后，连续开火越久越散，停手 0.3 秒后慢慢收回。开镜时散布减半。 */
  spreadDeg() {
    let s = 0.06;
    if (this.rules.bloom) {
      const sinceShot = this.t - this.lastShot;
      const n = sinceShot < 0.3 ? this.streak : Math.max(0, this.streak - (sinceShot - 0.3) * 30);
      s = 0.12 + Math.min(1.8, n * 0.13);
    }
    return s * (1 - 0.5 * this.ads);
  },

  aimAt(p) {
    const a = anglesTo(p);
    this.yaw = a.yaw;
    this.pitch = a.pitch;
  },

  /** 转视角（dx / dy 是逻辑像素）。开镜时灵敏度降低；辅助瞄准时准星压在敌人身上会变“粘”。 */
  look(dx, dy) {
    let k = 0.0022 * (1 - 0.45 * easeIO(this.ads)) * SENS[save.get('sens')];
    if (this.onTarget && save.get('assist')) k *= 0.55;
    this.yaw -= dx * k;
    this.pitch = Math.max(-0.7, Math.min(0.8, this.pitch - dy * k));
  },

  canFire() {
    return game.state === 'play';
  },

  fire() {
    if (this.reloading > 0) return;
    if (this.ammo <= 0) {
      Sound.empty();
      this.held = false;
      this.startReload();
      return;
    }
    const idx = Math.min(this.streak, MAG - 1);

    // 在瞄准方向周围的一个小圆里随机取一个方向（sqrt 让落点在圆内均匀分布）
    const v = this.viewAngles();
    const spread = this.spreadDeg() * DEG;
    const r = Math.sqrt(this.rand()) * spread,
      a = this.rand() * Math.PI * 2;
    const dir = dirFrom(v.yaw + Math.cos(a) * r, v.pitch + Math.sin(a) * r);

    this.streak++;
    this.lastShot = this.t;
    this.ammo--;
    game.shots++;
    if (game.shots === 1) performance.mark('range:first-shot');
    if (game.banner) game.banner.t = Math.max(game.banner.t, 1.98);

    // 真后坐：下一发的枪口位置按 PATTERN 走
    const next = PATTERN[Math.min(idx + 1, MAG - 1)];
    this.recoil.tx = next.x;
    this.recoil.ty = next.y;
    // 视觉后坐 + 抖动
    this.kick.v += 62;
    this.shake = Math.min(2, this.shake + 0.7);

    this.range.shoot(dir);
    if (this.ammo === 0) this.after(0.25, () => this.startReload());
  },

  startReload() {
    if (this.reloading > 0 || this.ammo === MAG || game.state !== 'play') return;
    if (this.reserve <= 0) return; // 弹药关：备弹打完了
    this.reloading = RELOAD_T;
    Sound.reload();
  },

  /** 延时执行（按真实时间）。 */
  after(sec, fn) {
    this.timers.push({ at: this.clock + sec, fn });
  },

  /** 命中敌人时由 Range.hitDummy 调用。dmg = 0 表示被重甲 / 爆头规则挡住了。 */
  onHit(d, zone, kill, dmg) {
    if (game.state !== 'play') return;
    game.hits++;
    if (zone === 'head') game.heads++;
    let pts = dmg > 0 ? PTS[zone] || 10 : 0;
    if (kill) {
      game.kills++;
      game.combo = this.t - game.lastKill < 3 ? game.combo + 1 : 1; // 3 秒内连续击杀算连杀
      game.lastKill = this.t;
      game.bestCombo = Math.max(game.bestCombo, game.combo);
      if (zone === 'head') game.headKills++;
      const mult = Math.min(game.combo, 4);
      pts += (zone === 'head' ? KILL_PTS.head : KILL_PTS.body) * mult;
      d.respawnAt = this.t + RESPAWN_T;
      const label = zone === 'head' ? tr('爆头击杀') : tr('击杀');
      const multi = ['', '', tr('双杀'), tr('三杀'), tr('四杀')][game.combo] || tr('暴走');
      game.pops.push({
        text: `+${pts}`,
        sub: game.combo > 1 ? tr('{name}！ ×{n}', { name: multi, n: mult }) : label,
        t: 0,
        head: zone === 'head',
        big: game.combo > 1,
      });
      Sound.kill(game.combo);
      Haptics.hit();
    }
    game.score += pts;
  },

  /** 误伤人质：扣分，连杀中断。 */
  onFriendly(d) {
    if (game.state !== 'play') return;
    game.friendlyHits++;
    game.combo = 0;
    game.score = Math.max(0, game.score - FRIEND_PENALTY);
    game.pops.push({ text: `-${FRIEND_PENALTY}`, sub: tr('误伤人质！'), t: 0, bad: true });
    d.respawnAt = this.t + RESPAWN_T;
    Haptics.heavy();
  },

  /** 敌人站够时间缩回去了：算逃走，连杀中断。 */
  onEscape(d) {
    if (d.friendly) return;
    game.escaped++;
    game.combo = 0;
    game.pops.push({
      text: tr('跑了'),
      t: 0,
      miss: true,
      at: new Vector3(this.range.targetX(d), HEAD_Y + 0.2, d.tg.z),
    });
    Sound.escape(this.range.pan(d));
  },

  /** 在 d 这个槽位出一个新靶人：尽量离其他靶人远一点；可能是人质。 */
  spawnTarget(d) {
    const R = this.rules,
      r = Math.random;
    const others = this.range.dummies.filter((o) => o !== d && o.active && o.alive);
    let best = null;
    for (let tries = 0; tries < 10; tries++) {
      const z = R.z[0] + (R.z[1] - R.z[0]) * r();
      const amp = R.amp * (0.7 + 0.3 * r());
      const maxX = Math.max(0, 2.2 - amp); // 横移时不能走出靶道
      const x = (r() * 2 - 1) * Math.min(R.x, maxX);
      const gap = others.length
        ? Math.min(...others.map((o) => Math.abs(o.tg.x - x) + Math.abs(o.tg.z - z) * 0.25))
        : 9;
      if (!best || gap > best.gap) best = { x, z, amp, gap };
      if (gap > 1.2) break;
    }
    // 至少要留一个敌人可打：其他都是人质时这个一定是敌人
    const enemies = others.filter((o) => !o.friendly).length;
    const friendly = R.hostage > 0 && enemies > 0 && r() < R.hostage;
    d.reset();
    d.setFriendly(friendly, R.armor);
    d.tg = {
      x: best.x,
      z: best.z,
      amp: best.amp,
      w: R.w * (0.85 + 0.3 * r()),
      ph: r() * 6.28,
      age: 0,
      life: friendly ? R.life || 3 : R.life,
      deadX: null,
    };
    d.spawnT = 0;
    d.respawnAt = null;
    this.range.update(0);
    Sound.spawn(this.range.pan(d));
  },

  /** 清场关：已经打倒的 + 场上活着的敌人够数了，就不再出新靶。 */
  wantsSpawn() {
    if (game.kind !== 'stage' || game.stage.mode !== 'kills') return true;
    const alive = this.range.dummies.filter((d) => d.active && d.alive && !d.friendly).length;
    return game.kills + alive < game.stage.kills;
  },

  /** 挑战模式升级：换一套规则。 */
  setLevel(i) {
    game.level = i;
    Object.assign(this.rules, CHALLENGE[i]);
    if (i > 0) {
      game.banner = { t: 0, title: CHALLENGE[i].name, sub: CHALLENGE[i].en, tag: `LEVEL ${i + 1}` };
      Sound.banner();
    }
  },

  /** 开一局：kind = 'stage'（闯关，带关卡行）或 'challenge'（60 秒挑战）。 */
  start(kind, stage = null) {
    // A queued click is replayed when the renderer is ready. Retain the
    // original request time and only keep marks for the most recent round.
    if (!queued) {
      for (const name of ['start-request', 'play', 'first-frame', 'first-shot', 'result'])
        performance.clearMarks('range:' + name);
      performance.mark('range:start-request');
    }
    if (!ready) {
      queued = [kind, stage];
      $('loading').classList.add('waiting');
      $('cancelLoad').hidden = false;
      document.querySelector('.screen.show').inert = true;
      return;
    }
    clearResult();
    controls.reset();
    this.swayX = this.swayY = 0;
    Sound.init();
    Sound.begin();
    Object.assign(game, {
      state: 'play',
      kind,
      stage,
      time: 0,
      elapsed: 0,
      level: 0,
      banner: null,
      score: 0,
      bonus: 0,
      shots: 0,
      hits: 0,
      heads: 0,
      kills: 0,
      headKills: 0,
      escaped: 0,
      friendlyHits: 0,
      combo: 0,
      lastKill: -9,
      bestCombo: 0,
      endT: 0,
      endReason: '',
      pops: [],
      lastTick: 0,
    });
    if (kind === 'stage') {
      this.rules = { ...stage };
      game.time = stage.mode === 'time' ? stage.time : 0;
      this.reserve = stage.mode === 'ammo' ? stage.ammo - MAG : Infinity;
      game.banner = {
        t: 0,
        title: stage.name,
        sub: briefGoal(stage),
        tag: tr('第 {n} 关', { n: stage.index + 1 }),
      };
      this.range.setTheme(stage.chapter);
    } else {
      this.rules = { ...STAGE_DEFAULTS };
      this.setLevel(0);
      game.time = ROUND;
      this.reserve = Infinity;
      game.banner = { t: 0, title: tr('60 秒挑战'), sub: tr('越往后越难，能拿多少分？'), tag: 'CHALLENGE' };
      this.range.setTheme(0);
    }
    Object.assign(this, {
      t: 0,
      held: false,
      ammo: MAG,
      reloading: 0,
      fireCd: 0,
      streak: 0,
      lastShot: -9,
      ads: 0,
      adsT: 0,
      timers: [],
      recoil: { x: 0, y: 0, tx: 0, ty: 0 },
      kick: { p: 0, v: 0 },
      shake: 0,
      burstLeft: 0,
      onTarget: null,
    });
    performance.mark('range:play');
    $('adsBtn').classList.remove('lit');
    this.range.clearFx();
    this.range.freeze = 0;
    // 靶人一个接一个冒出来
    this.range.dummies.forEach((d, i) => {
      d.respawnAt = i < this.rules.n ? i * 0.45 : null;
    });
    // 开局稍微偏开一点，让玩家自己瞄
    this.aimAt(new Vector3(0, CHEST_Y, -7));
    this.yaw += 0.055;
    this.pitch -= 0.008;
    showScreen(null);
    out.focus({ preventScroll: true });
    controls.lock();
    run();
  },

  /** 一局结束（进入 1.4 秒的结束动画）。 */
  end(reason) {
    if (game.state !== 'play') return;
    game.state = 'ending';
    game.endT = 0;
    game.endReason = reason;
    this.held = false;
    this.adsT = 0;
    if (reason === 'clear') {
      game.bonus = Math.max(0, Math.round((game.stage.par - game.elapsed) * 20));
      game.score += game.bonus;
      Sound.clear();
    } else Sound.timeUp(reason);
  },

  finish() {
    game.state = 'over';
    this.held = false;
    controls.release();
    showResult();
    performance.mark('range:result');
  },

  pause() {
    if (game.state !== 'play') return;
    game.state = 'paused';
    Sound.pause();
    this.held = false;
    showScreen('paused');
    controls.release();
  },

  resume() {
    if (game.state !== 'paused') return;
    game.state = 'play';
    Sound.resume();
    showScreen(null);
    out.focus({ preventScroll: true });
    controls.lock();
    run();
  },

  update(realDt) {
    this.realDt = realDt;
    this.clock += realDt;
    if (game.state === 'paused' || game.state === 'idle' || game.state === 'over') {
      this.range.update(game.state === 'idle' ? realDt : 0);
      return;
    }

    const due = this.timers.filter((t) => t.at <= this.clock);
    this.timers = this.timers.filter((t) => t.at > this.clock);
    for (const t of due) t.fn();

    const dt = realDt;
    this.t += dt;
    if (game.state === 'play') controls.tick(dt);
    this.updateClock(dt);
    this.updateTargets(dt);

    this.ads += ((this.reloading ? 0 : this.adsT) - this.ads) * (1 - Math.exp(-12 * realDt));
    this.updateAssist(dt);
    this.updateTrigger(dt);
    this.updateRecoil(dt);
    if (this.reloading > 0 && game.state === 'play') {
      const prev = 1 - this.reloading / RELOAD_T;
      this.reloading -= dt;
      const pos = 1 - this.reloading / RELOAD_T;
      if (prev < 0.22 && pos >= 0.22) Sound.magOut();
      if (prev < 0.67 && pos >= 0.67) Sound.magIn();
      if (prev < 0.88 && pos >= 0.88) Sound.charged();
      if (this.reloading <= 0) {
        this.reloading = 0;
        const take = Math.min(MAG - this.ammo, this.reserve);
        this.ammo += take;
        this.reserve -= take;
      }
    }

    if (game.banner) {
      game.banner.t += realDt;
      if (game.banner.t > 2.2) game.banner = null;
    }
    for (const p of game.pops) p.t += realDt;
    game.pops = game.pops.filter((p) => p.t < 1.1);
    this.range.update(dt);
  },

  /** 倒计时 / 计时、挑战模式升级、各种结束条件。 */
  updateClock(dt) {
    if (game.state === 'play') {
      game.elapsed += dt;
      const S = game.stage;
      if (game.kind === 'challenge' || S.mode === 'time') {
        game.time = Math.max(0, game.time - dt);
        const sec = Math.ceil(game.time);
        if (sec <= 5 && sec > 0 && sec !== game.lastTick) {
          game.lastTick = sec;
          Sound.tick(sec);
        }
        if (game.time === 0) this.end('time');
      } else if (game.elapsed >= TIME_CAP) this.end('time');
      if (game.kind === 'challenge') {
        const next = CHALLENGE[game.level + 1];
        if (next && game.elapsed >= next.at) this.setLevel(game.level + 1);
      } else if (S.mode === 'ammo' && this.ammo === 0 && this.reserve === 0 && this.reloading === 0) {
        this.after(0.5, () => this.end('ammo')); // 留半秒让最后一个靶倒下
        this.reserve = -1;
      } else if (S.mode === 'kills' && game.kills >= S.kills) this.end('clear');
    } else if (game.state === 'ending') {
      game.endT += dt;
      if (game.endT > 1.4) this.finish();
    }
  },

  /** 靶人：站够时间就缩回去；空出来的槽位过一会儿再出新靶。 */
  updateTargets(dt) {
    if (game.state !== 'play') return;
    this.range.dummies.forEach((d, i) => {
      if (i >= this.rules.n) return;
      if (d.active && d.alive && !d.hiding) {
        d.tg.age += dt;
        if (d.tg.life && d.tg.age > d.tg.life) {
          d.hiding = true;
          this.onEscape(d);
        }
      }
      if (!d.active && d.respawnAt == null) d.respawnAt = this.t + 0.35;
      if (d.respawnAt != null && this.t >= d.respawnAt && this.wantsSpawn()) this.spawnTarget(d);
    });
  },

  /**
   * 辅助瞄准（设置里可关）：准星压在敌人身上时，look() 的灵敏度变低（“粘”），
   * 视角还会跟着敌人横移的速度走一半，移动靶更容易跟住。
   */
  updateAssist(dt) {
    this.onTarget = null;
    if (game.state !== 'play') return;
    const aim = this.aimDir();
    for (const d of this.range.dummies) {
      if (!d.active || !d.alive || d.hiding || d.friendly) continue;
      const x = this.range.targetX(d),
        dist = Math.hypot(x, d.tg.z);
      const radius = Math.atan(0.32 / dist);
      for (const y of [CHEST_Y, HEAD_Y]) {
        const to = tmpV.set(x, y, d.tg.z).sub(EYE).normalize();
        if (aim.angleTo(to) < radius) this.onTarget = d;
      }
    }
    const d = this.onTarget;
    if (d && save.get('assist') && d.tg.amp) {
      const vx = d.tg.amp * d.tg.w * Math.cos(d.tg.w * this.t + d.tg.ph);
      this.yaw -= (vx / Math.hypot(this.range.targetX(d), d.tg.z)) * 0.5 * dt;
    }
  },

  /** 扳机：按住就按 FIRE_DT 的节奏一直打。松手时不积攒下一次开火的时间。 */
  updateTrigger(dt) {
    this.fireCd -= dt;
    if (!this.held && !this.burstLeft) this.fireCd = Math.max(0, this.fireCd);
    while (this.canFire() && (this.held || this.burstLeft > 0) && this.fireCd <= 0 && dt > 0) {
      this.fire();
      this.fireCd = Math.max(0, this.fireCd + FIRE_DT);
      if (this.burstLeft > 0) this.burstLeft--;
      if (this.reloading > 0 || this.ammo <= 0) {
        this.burstLeft = 0;
        break;
      }
    }
    if (this.t - this.lastShot > 0.3) this.streak = 0; // 停手 0.3 秒，弹道从头算
  },

  /**
   * 真后坐：连射时视角按 PATTERN 一格格往上爬（快速跟上），停手后慢慢回正。
   * 所以想一直打在同一个点，就得边打边往下拉——这就是“压枪”。
   */
  updateRecoil(dt) {
    const firing = this.t - this.lastShot < 0.14;
    if (!firing) {
      this.recoil.tx = 0;
      this.recoil.ty = 0;
    }
    const follow = 1 - Math.exp(-(firing ? 28 : 7) * dt);
    this.recoil.x += (this.recoil.tx - this.recoil.x) * follow;
    this.recoil.y += (this.recoil.ty - this.recoil.y) * follow;
    spring(this.kick, 420, 30, dt);
    this.shake *= Math.exp(-9 * dt);
    // 三个不同频率的正弦当作平滑噪声
    this.shakeNoise = { x: Math.sin(this.t * 91), y: Math.sin(this.t * 77 + 1), z: Math.sin(this.t * 63 + 2) };
  },

  render() {
    this.range.render();
    ctx.setTransform(out.width / W, 0, 0, out.height / H, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (game.state === 'idle') return;
    this.range.drawHUD(ctx);
    drawOverlay(ctx);
  },
};

/** 关卡目标的一句话描述。 */
function briefGoal(S) {
  if (S.mode === 'ammo') return tr('{n} 发子弹，尽量多得分', { n: S.ammo });
  if (S.mode === 'kills') return tr('打倒 {n} 个靶人，越快越好', { n: S.kills });
  return tr('{n} 秒内尽量多得分', { n: S.time });
}

// ─── 画面叠加 ───

function drawOverlay(g) {
  scorePanel(g, game, app, save.get('challengeBest'));
  clockPanel(g, game, app);
  for (const p of game.pops) drawKillPop(g, p);
  if (game.banner) drawLevelBanner(g);
  if (
    game.state === 'play' &&
    game.shots === 0 &&
    game.elapsed > 1.6 &&
    game.elapsed < 12 &&
    (game.kind === 'challenge' || game.stage.index < 2)
  )
    drawFirstHint(g);
  if (app.reloading > 0) drawReloadRing(g);
  if (game.state === 'ending') {
    const text = { time: tr('时间到！'), ammo: tr('弹药耗尽'), clear: tr('清场！') }[game.endReason];
    const k = easeBack(clamp01(game.endT / 0.3));
    g.save();
    g.translate(W / 2, 560);
    g.scale(k, k);
    txt(g, text, 0, 0, { size: 120, color: game.endReason === 'clear' ? YEL : '#fff', w: 900, stroke: 16 });
    if (game.bonus)
      txt(g, tr('用时 {t} 秒 · 时间奖励 +{n}', { t: game.elapsed.toFixed(1), n: game.bonus }), 0, 110, {
        size: 42,
        color: '#fff',
        w: 800,
        stroke: 8,
      });
    g.restore();
  }
}

/** 击杀得分飘字：在屏幕中间偏下，不挡准星。“跑了”是小字，飘在靶人原来的位置。 */
function drawKillPop(g, p) {
  if (p.at) {
    const s = app.range.project(p.at);
    if (!s.behind)
      txt(g, p.text, s.x, s.y - p.t * 80, {
        size: 40,
        color: 'rgba(255,255,255,.9)',
        w: 900,
        stroke: 7,
        alpha: 1 - clamp01((p.t - 0.6) / 0.4),
      });
    return;
  }
  const scale = easeBack(clamp01(p.t / 0.18)) * (p.big ? 1.15 : 1),
    alpha = 1 - clamp01((p.t - 0.8) / 0.3);
  const color = p.bad ? '#ff4d4d' : p.head ? '#ff4d4d' : YEL;
  g.save();
  g.globalAlpha = alpha;
  g.translate(W / 2, H / 2 + 223 - p.t * 64);
  g.scale(scale, scale);
  txt(g, p.text, 0, 0, { size: 96, color, w: 900, stroke: 10, glow: p.head || p.bad ? color : null });
  txt(g, p.sub, 0, 76, { size: 40, color: p.bad ? '#ffb3b3' : '#fff', w: 800, stroke: 7 });
  g.restore();
}

function drawLevelBanner(g) {
  const b = game.banner;
  const scale = easeBack(clamp01(b.t / 0.35)),
    alpha = 1 - clamp01((b.t - 1.7) / 0.5);
  g.save();
  g.globalAlpha = alpha;
  g.translate(W / 2, H * 0.236);
  g.scale(scale, scale);
  box(g, -160, -130, 320, 64, 32, ACC);
  txt(g, b.tag, 0, -97, { size: 34, color: '#160803', w: 900 });
  txt(g, b.title, 0, 0, { size: 96, color: '#fff', w: 900, stroke: 14, strokeColor: 'rgba(0,0,0,.6)' });
  txt(g, b.sub, 0, 78, { size: 38, color: YEL, w: 800, stroke: 7 });
  g.restore();
}

/** 前两关还没开过枪时的操作提示，按设备和是否锁定了鼠标显示不同文字。 */
function drawFirstHint(g) {
  const alpha = 0.86 + 0.14 * Math.sin(app.clock * 4);
  let lines;
  if (MOBILE) lines = [tr('拖动屏幕瞄准'), tr('点一下打一发 · 按住右下角连射')];
  else if (pointerLocked()) lines = [tr('移动鼠标瞄准 · 左键开火'), tr('右键开镜 · R 换弹')];
  else lines = [tr('拖动画面瞄准 · 空格/F 开火'), tr('A 开镜 · R 换弹')];
  const y = H * (MOBILE ? 0.618 : 0.779);
  const w = Math.min(W * 0.87, 845);
  box(g, W / 2 - w / 2, y - 65, w, 155, 13, 'rgba(10,15,18,.8)');
  lines.forEach((line, i) =>
    txt(g, line, W / 2, y - 10 + i * 57, { size: 43, color: i ? YEL : '#fff', max: w - 46, alpha }),
  );
}

/** 准星下方的换弹进度环。 */
function drawReloadRing(g) {
  const progress = 1 - app.reloading / RELOAD_T,
    cx = W / 2,
    cy = H / 2 + 120;
  g.save();
  g.lineWidth = 8;
  g.strokeStyle = 'rgba(255,255,255,.2)';
  g.beginPath();
  g.arc(cx, cy, 34, 0, Math.PI * 2);
  g.stroke();
  g.strokeStyle = '#fff';
  g.beginPath();
  g.arc(cx, cy, 34, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
  g.stroke();
  g.restore();
}

// ─── 页面 ───

const stageUnlocked = (i) => i === 0 || (save.get('stars')[i - 1] || 0) > 0;
const totalStars = () => save.get('stars').reduce((a, b) => a + (b || 0), 0);
/** 第一个还没过的关；全过了就是最后一关。 */
const nextStage = () => {
  const i = STAGES.findIndex((_, k) => !(save.get('stars')[k] > 0));
  return i < 0 ? STAGES.length - 1 : i;
};

function setCoins(n, bump = false) {
  for (const el of document.querySelectorAll('.coins .n')) el.textContent = n;
  if (bump)
    for (const el of document.querySelectorAll('.coins')) {
      el.classList.remove('bump');
      void el.offsetWidth;
      el.classList.add('bump');
    }
}

function addCoins(n) {
  save.set('coins', save.get('coins') + n);
}

function go(id) {
  clearResult();
  Sound.ui();
  if (id === 'home') renderHome();
  if (id === 'levels') renderLevels(app.chapter ?? STAGES[nextStage()].chapter);
  if (id === 'shop') renderShop();
  if (id === 'settings') renderSettings();
  showScreen(id);
}

function renderHome() {
  setCoins(save.get('coins'));
  const n = nextStage();
  $('playSub').textContent =
    `${tr('第 {n} 关 · {name}', { n: n + 1, name: STAGES[n].name })} · ★ ${totalStars()}/${STAGES.length * 3}`;
  $('challengeBest').textContent = tr('最高 {n}', { n: save.get('challengeBest') });
  $('shopSub').textContent = tr('{n}/{total} 款', { n: save.get('skins').length, total: GUN_SKINS.length });
  const fresh = save.get('daily').last !== today();
  $('dailyBtn').classList.toggle('fresh', fresh);
  fitMenu();
}

function renderLevels(ch) {
  app.chapter = ch;
  setCoins(save.get('coins'));
  $('chapterTabs').innerHTML = CHAPTERS.map(
    (c, i) =>
      `<button class="${i === ch ? 'on' : ''} ${stageUnlocked(i * 10) ? '' : 'locked'}" data-ch="${i}">${stageUnlocked(i * 10) ? '' : '<svg aria-hidden="true"><use href="#lock"/></svg>'}${c.name}</button>`,
  ).join('');
  const got = save
    .get('stars')
    .slice(ch * 10, ch * 10 + 10)
    .reduce((a, b) => a + (b || 0), 0);
  $('chapterInfo').innerHTML = `${CHAPTERS[ch].en} · ${tr('本章')} <b>★ ${got}/30</b>`;
  const next = nextStage();
  $('levelGrid').innerHTML = STAGES.slice(ch * 10, ch * 10 + 10)
    .map((s) => {
      const open = stageUnlocked(s.index),
        st = save.get('stars')[s.index] || 0;
      return `<button class="lvl ${open ? '' : 'locked'} ${s.index === next && open ? 'next' : ''} ${s.boss ? 'boss' : ''}" data-stage="${s.index}" ${open ? '' : 'disabled'} aria-label="${tr('第 {n} 关 · {name}', { n: s.index + 1, name: s.name })}">
      <b>${String(s.index + 1).padStart(2, '0')}</b><span class="stars">${open ? starsHTML(st) : '<svg><use href="#lock"/></svg>'}</span></button>`;
    })
    .join('');
}

/** 关卡说明：目标、三档星级、特殊规则。 */
function openBrief(i) {
  clearResult();
  const S = STAGES[i];
  app.briefStage = S;
  $('briefNum').textContent =
    `${tr('第 {n} 章 {name}', { n: S.chapter + 1, name: CHAPTERS[S.chapter].name })} · ${tr('第 {n} 关', { n: i + 1 })}`;
  $('briefName').textContent = S.name;
  $('briefCrown').style.display = S.boss ? '' : 'none';
  $('briefGoal').textContent = briefGoal(S) + ' · ' + tr('拿到 {n} 分过关', { n: S.stars[0] });
  const best = save.get('bestScore')[i] || 0;
  $('briefStars').innerHTML = S.stars
    .map((s, k) => `<li><span class="stars">${starsHTML(k + 1)}</span>${tr('{n} 分', { n: s })}</li>`)
    .join('');
  $('briefBest').textContent = best ? tr('最高 {n} 分', { n: best }) : '';
  const mods = [];
  if (S.n > 1) mods.push(['team', tr('👥 同时 {n} 个靶', { n: S.n })]);
  if (S.amp) mods.push(['strafe', S.w > 1.8 ? tr('↔️ 快速横移') : tr('↔️ 横移')]);
  if (-S.z[1] >= 10) mods.push(['reticle', tr('🔭 远距离')]);
  if (S.life) mods.push(['stopwatch', S.life < 2.5 ? tr('⚡ 闪现') : tr('⏳ 会躲')]);
  if (S.hostage) mods.push(['hostage', tr('🧑 人质')]);
  if (S.armor) mods.push(['shield', tr('🛡 重甲')]);
  if (S.headOnly) mods.push(['reticle', tr('💀 只算爆头')]);
  if (S.bloom) mods.push(['spread', tr('〰️ 连射散布')]);
  if (!mods.length) mods.push(['reticle', tr('🎯 基础练习')]);
  // Locale keys include the original emoji. Render the same line icons in every language.
  $('briefMods').innerHTML = mods
    .map(
      ([icon, label]) =>
        `<span><svg aria-hidden="true"><use href="#${icon}"/></svg>${label.replace(/^[^\p{L}\p{N}]+/u, '')}</span>`,
    )
    .join('');
  $('briefTip').textContent = S.tip || '';
  Sound.ui();
  showScreen('brief');
}

/** 结算：星星逐个弹出、金币数字往上涨。 */
let displayed = null;
function clearResult() {
  if (!displayed) return;
  displayed = null;
  audio.clear();
}

async function showResult() {
  const result = (displayed = { doubled: false });
  const current = () => result === displayed;
  const score = game.score;
  const $t = $('resTitle'),
    starsEl = $('resStars').children;
  let coins = 0,
    stars = 0,
    newBest = false;

  if (game.kind === 'stage') {
    const S = game.stage,
      i = S.index;
    stars = S.stars.filter((s) => score >= s).length;
    const prevStars = save.get('stars')[i] || 0;
    newBest = score > (save.get('bestScore')[i] || 0);
    coins = Math.round((score / 20) * (prevStars ? 0.5 : 1)) + Math.max(0, stars - prevStars) * 30;
    save.update((d) => {
      d.stars[i] = Math.max(prevStars, stars);
      d.bestScore[i] = Math.max(d.bestScore[i] || 0, score);
    });
    $t.textContent = stars ? (stars === 3 ? tr('完美！') : tr('过关！')) : tr('差一点！');
    $t.className = 'result-title ' + (stars ? 'win' : 'lose');
    $('resSub').textContent = stars
      ? tr('第 {n} 关 · {name}', { n: i + 1, name: S.name })
      : tr('还差 {n} 分过关', { n: S.stars[0] - score });
    $('nextBtn').hidden = !stars || i >= STAGES.length - 1;
    $('resStars').hidden = false;
    $('menuBtn').textContent = tr('关卡');
  } else {
    const prev = save.get('challengeBest');
    newBest = score > prev;
    if (newBest) save.set('challengeBest', score);
    coins = Math.round(score / 30);
    $t.textContent = newBest && score ? tr('新纪录！') : tr('时间到');
    $t.className = 'result-title ' + (newBest ? 'win' : 'lose');
    $('resSub').textContent = tr('最高 {n} 分', { n: Math.max(prev, score) });
    $('nextBtn').hidden = true;
    $('resStars').hidden = true;
    $('menuBtn').textContent = tr('首页');
  }
  addCoins(coins);
  result.coins = coins;
  const pct = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '–');
  $('resBest').classList.toggle('on', newBest && game.kind === 'stage' && score > 0);
  $('stKills').textContent = game.kills;
  $('stAcc').textContent = pct(game.hits, game.shots);
  $('stHead').textContent = pct(game.headKills, game.kills);
  $('resScore').textContent = '0';
  $('resCoins').textContent = '0';
  $('adBtn').hidden = !Ads.available || coins <= 0;
  for (const s of starsEl) s.className = 'star' + (s.classList.contains('mid') ? ' mid' : '');
  audio.duck(0.35, 2.5);
  showScreen('result');

  await sleep(350);
  if (!current()) return;
  await countUp($('resScore'), 0, score, 600, current);
  if (!current()) return;
  if (game.kind === 'stage') {
    for (const k of [0, 1, 2]) {
      await sleep(260);
      if (!current()) return;
      const el = starsEl[k];
      if (k < stars) {
        el.classList.add('pop');
        Sound.star(k);
        Haptics.hit();
      } else el.classList.add('empty');
    }
    if (!stars) Sound.fail();
  }
  await sleep(200);
  if (!current() || result.doubled || !coins) return;
  Sound.coin();
  await countUp($('resCoins'), 0, coins, 500, () => current() && !result.doubled);
  if (current()) setCoins(save.get('coins'), true);
}

/** 商店：买、换枪皮肤。 */
function renderShop() {
  setCoins(save.get('coins'));
  const owned = save.get('skins'),
    cur = save.get('skin');
  $('shopGrid').innerHTML = GUN_SKINS.map((s) => {
    const have = owned.includes(s.id),
      on = s.id === cur;
    return `<button class="item ${on ? 'equipped' : ''} ${have ? '' : 'locked'}" data-skin="${s.id}">
      <span class="gun-swatch" style="background-image:url(${swatchURL(s)})"></span>
      <span class="name">${s.name}</span>
      ${
        on
          ? `<span class="state">${tr('使用中')}</span>`
          : have
            ? `<span class="state" style="color:var(--dim)">${tr('点击使用')}</span>`
            : `<span class="price"><span class="coin">¥</span>${s.price}</span>`
      }
    </button>`;
  }).join('');
}

const swatchCache = {};
const swatchURL = (s) => (swatchCache[s.id] ||= gunSwatch(s));

function buySkin(id) {
  const s = gunSkinById(id),
    owned = save.get('skins');
  if (owned.includes(id)) {
    save.set('skin', id);
    Sound.equip();
  } else if (save.get('coins') >= s.price) {
    save.update((d) => {
      d.coins -= s.price;
      d.skins.push(id);
      d.skin = id;
    });
    Sound.money();
    Haptics.hit();
    toast(tr('获得「{name}」皮肤！', { name: s.name }));
    setCoins(save.get('coins'), true);
  } else {
    Sound.fail();
    toast(tr('金币不够，还差 {n}', { n: s.price - save.get('coins') }));
    return;
  }
  app.range?.setSkin(s);
  renderShop();
}

function renderSettings() {
  $('swMusic').classList.toggle('on', save.get('music'));
  $('swSfx').classList.toggle('on', save.get('sfx'));
  $('swHaptic').classList.toggle('on', save.get('haptics'));
  $('swAssist').classList.toggle('on', save.get('assist'));
  for (const b of $('qualitySeg').children) b.classList.toggle('on', b.dataset.quality === save.get('quality'));
  for (const b of $('sensSeg').children) b.classList.toggle('on', +b.dataset.sens === save.get('sens'));
  $('resetBtn').textContent = tr('清除存档');
  for (const b of document.querySelectorAll('#settings .switch, #settings .seg button')) {
    b.setAttribute('aria-pressed', String(b.classList.contains('on')));
  }
  app.resetArm = false;
}

/** 每日奖励：连续登录天数越多奖励越多（最多 7 天封顶）。 */
function claimDaily() {
  const d = save.get('daily'),
    t = today();
  if (d.last === t) {
    Sound.ui();
    toast(tr('今天的奖励已经领过了，明天再来'));
    return;
  }
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const y = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
  const streak = d.last === y ? Math.min(7, d.streak + 1) : 1;
  const amount = 40 + streak * 20;
  save.update((s) => {
    s.daily = { last: t, streak };
    s.coins += amount;
  });
  Sound.money();
  Haptics.hit();
  toast(tr('每日奖励 第 {n} 天：+{amount} 金币', { n: streak, amount }));
  setCoins(save.get('coins'), true);
  renderHome();
}

// ── Menu actions and lifecycle ──
const controls = installControls(app, game, audio, Sound);
const on = (id, fn) => $(id).addEventListener('click', fn);
for (const b of document.querySelectorAll('[data-back]')) b.addEventListener('click', () => go(b.dataset.back));
on('playBtn', () => go('levels'));
on('challengeBtn', () => app.start('challenge'));
on('shopBtn', () => go('shop'));
on('settingsBtn', () => go('settings'));
on('dailyBtn', claimDaily);
on('pauseBtn', () => app.pause());
on('resumeBtn', () => app.resume());
on('restartBtn', () => app.start(game.kind, game.stage));
on('quitBtn', () => {
  game.state = 'idle';
  app.range.clearFx();
  go(game.kind === 'stage' ? 'levels' : 'home');
});
on('briefGo', () => app.start('stage', app.briefStage));
on('retryBtn', () => (game.kind === 'stage' ? openBrief(game.stage.index) : app.start('challenge')));
on('nextBtn', () => openBrief(game.stage.index + 1));
on('menuBtn', () => {
  game.state = 'idle';
  app.range.clearFx();
  go(game.kind === 'stage' ? 'levels' : 'home');
});
on('adBtn', async () => {
  const reward = displayed;
  if (!reward || !reward.coins || reward.doubled || $('adBtn').disabled) return;
  $('adBtn').disabled = true;
  if (await Ads.rewarded()) {
    reward.doubled = true;
    addCoins(reward.coins);
    setCoins(save.get('coins'), true);
    if (displayed === reward) {
      $('resCoins').textContent = reward.coins * 2;
      Sound.money();
      $('adBtn').hidden = true;
    }
  }
  $('adBtn').disabled = false;
});
$('chapterTabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-ch]');
  if (!b) return;
  if (!stageUnlocked(+b.dataset.ch * 10)) {
    Sound.fail();
    toast(tr('先通过上一章的最后一关'));
    return;
  }
  Sound.ui();
  renderLevels(+b.dataset.ch);
});
$('levelGrid').addEventListener('click', (e) => {
  const b = e.target.closest('[data-stage]');
  if (b && stageUnlocked(+b.dataset.stage)) openBrief(+b.dataset.stage);
});
$('shopGrid').addEventListener('click', (e) => {
  const b = e.target.closest('[data-skin]');
  if (b) buySkin(b.dataset.skin);
});
const toggle = (id, key, apply) =>
  on(id, () => {
    save.set(key, !save.get(key));
    apply?.(save.get(key));
    renderSettings();
    Sound.ui();
  });
toggle('swMusic', 'music', (v) => {
  audio.setMusic(v);
  if (v) audio.startMusic();
});
toggle('swSfx', 'sfx', (v) => audio.setSfx(v));
toggle('swHaptic', 'haptics', (v) => {
  Haptics.on = v;
  Haptics.hit();
});
toggle('swAssist', 'assist');
$('sensSeg').addEventListener('click', (e) => {
  const b = e.target.closest('[data-sens]');
  if (!b) return;
  save.set('sens', +b.dataset.sens);
  renderSettings();
  Sound.ui();
});
on('resetBtn', () => {
  if (!app.resetArm) {
    app.resetArm = true;
    $('resetBtn').textContent = tr('再点一次确认清除');
    return;
  }
  try {
    localStorage.removeItem(save.key);
  } catch {}
  location.reload();
});

$('qualitySeg').addEventListener('click', (e) => {
  const choice = e.target.closest('[data-quality]')?.dataset.quality;
  if (!choice) return;
  save.set('quality', choice);
  app.range?.setQuality(choice);
  viewport?.resize();
  renderSettings();
  Sound.ui();
});
for (const b of document.querySelectorAll('button[aria-label]')) b.title = b.getAttribute('aria-label');

// The main menu is usable while WebGL, the rig and the first materials are loading.
let queued = null,
  ready = false;
on('cancelLoad', () => {
  queued = null;
  $('loading').classList.remove('waiting');
  $('cancelLoad').hidden = true;
  const screen = document.querySelector('.screen.show');
  if (screen) screen.inert = false;
});
on('retryLoad', () => location.reload());
window.app = app;
window.game = game;
window.STAGES = STAGES;
renderHome();
showScreen('home');
performance.mark('range:menu');

function progress(fraction) {
  $('loadProgress').textContent = Math.round(fraction * 100) + '%';
  $('loading').style.setProperty('--progress', fraction);
}
function loadError(err) {
  console.error(err);
  ready = false;
  queued = null;
  $('loading').classList.add('failed', 'waiting');
  $('cancelLoad').hidden = !document.querySelector('.screen.show') || !!app.range;
  const screen = document.querySelector('.screen.show');
  if (screen) screen.inert = true;
  $('loadLabel').textContent = tr(/webgl/i.test(err.message) ? '需要 WebGL 支持' : '加载失败');
  $('loadProgress').hidden = true;
  $('retryLoad').hidden = false;
}
// Let a painted menu respond to input before each expensive GPU step.
function yieldFrame() {
  return new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
}
async function prepare() {
  const world = import('./range.js');
  const assets = import('./scene-assets.js');
  const gpu = Promise.all([world, yieldFrame()]).then(([module]) => {
    const renderer = module.Range.renderer();
    performance.mark('range:renderer');
    return renderer;
  });
  const core = Promise.all([assets, essential]).then(async ([assets, files]) => {
    performance.mark('range:core');
    const data = await assets.decodeCore(files);
    performance.mark('range:decoded');
    return data;
  });
  const [engine, renderer, decoded] = await Promise.all([world, gpu, core]);
  ({ Vector3, EYE } = engine);
  tmpV = new Vector3();
  progress(0.8);
  await yieldFrame();
  const range = new engine.Range(app, Sound, decoded, save.get('quality'), renderer);
  app.init(range);
  viewport = bindViewport(
    range.renderer,
    range,
    out,
    () => {
      if (game.state === 'paused' || game.state === 'over') app.render();
    },
    () => save.get('quality'),
  );
  // Compile and upload once behind the cover. Menus and paused screens are then idle.
  progress(0.92);
  await yieldFrame();
  await range.warm();
  if (renderer.getContext().isContextLost()) throw new Error('WebGL context lost');
  ready = true;
  performance.mark('range:ready');
  progress(1);
  $('loading').classList.add('done');
  $('loading').classList.remove('waiting');
  if (queued) {
    app.start(...queued);
    queued = null;
    if (document.hidden) app.pause();
  }
  (await assets).addDetails(range);
}
$('world').addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  app.pause();
  $('loading').classList.remove('done');
  loadError(new Error('WebGL context lost'));
});

let running = false,
  last = 0;
function run() {
  last = 0;
  if (!running) requestAnimationFrame(frame);
  running = true;
}
function frame(now) {
  const first = last === 0;
  const dt = first ? 0.001 : Math.max(0, Math.min(2, (now - last) / 1000));
  last = now;
  if (game.state !== 'play' && game.state !== 'ending') {
    running = false;
    return;
  }
  viewport.sample(dt);
  // Bound each physics step, without tying the round clock or rate of fire to rendering FPS.
  const steps = Math.max(1, Math.ceil(dt * 60));
  for (let i = 0; i < steps; i++) app.update(dt / steps);
  app.render();
  if (first && !performance.getEntriesByName('range:first-frame').length) {
    performance.mark('range:first-frame');
  }
  requestAnimationFrame(frame);
}
prepare().catch(loadError);
