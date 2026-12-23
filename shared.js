export const DEG = Math.PI / 180;
export const FONT = '-apple-system, "PingFang SC", "Helvetica Neue", sans-serif';
export const WALL_Z = -12; // 靶场尽头的墙
export const CHEST_Y = 1.22; // 开局默认瞄准的高度
export const HEAD_Y = 1.66; // 士兵模型缩放后，头的中心在这个高度
export const FIRE_DT = 0.1; // 射速：每 0.1 秒一发
export const MAG = 30; // 弹匣容量
export const BASE_DMG = 25; // 身体一枪的伤害（靶人 100 血）
export const FOV_HIP = 50,
  FOV_ADS = 28; // 腰射 / 开镜的视角
export const ACC = '#ffaf24',
  CYAN = '#4fd2ff',
  YEL = '#ffce45';

// 部位伤害倍率：头 ×4 = 一枪死，身体 4 枪
export const ZONES = {
  head: { mult: 4 },
  body: { mult: 1 },
  arm: { mult: 1 },
  leg: { mult: 0.75 },
};

export const clamp01 = (x) => Math.max(0, Math.min(1, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const easeIO = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export const easeOut = (t) => 1 - Math.pow(1 - t, 3);
export const easeBack = (t) => {
  const c = 1.9;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
};

/** 可设种子的伪随机数（mulberry32），给子弹散布用。 */
export function rng(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 阻尼弹簧 s = { p 位移, v 速度 }，k 劲度，c 阻尼。用于受击晃动和枪身后坐。 */
export const spring = (s, k, c, dt) => {
  s.v += (-k * s.p - c * s.v) * dt;
  s.p += s.v * dt;
};
export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
/** 画文字。opts: size, w(字重), color, align, alpha, stroke(描边宽度), strokeColor, glow(发光颜色), max(最大宽度) */
export function txt(g, s, x, y, o = {}) {
  g.save();
  g.font = `${o.w ?? 700} ${o.size ?? 40}px ${o.face || FONT}`;
  g.textAlign = o.align ?? 'center';
  g.textBaseline = 'middle';
  g.globalAlpha *= o.alpha ?? 1;
  if (o.stroke) {
    g.lineJoin = 'round';
    g.lineWidth = o.stroke;
    g.strokeStyle = o.strokeColor ?? 'rgba(0,0,0,.65)';
    g.strokeText(s, x, y, o.max ?? 1000);
  }
  if (o.glow) {
    g.shadowColor = o.glow;
    g.shadowBlur = 24;
  }
  g.fillStyle = o.color ?? '#fff';
  g.fillText(s, x, y, o.max ?? 1000); // 译文太长时横向压缩，不出屏
  g.restore();
}

export function box(g, x, y, w, h, radius, fill, stroke) {
  g.beginPath();
  g.roundRect(x, y, w, h, radius);
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (stroke) {
    g.lineWidth = 3;
    g.strokeStyle = stroke;
    g.stroke();
  }
}

export function gunIcon(g, x, y) {
  g.save();
  g.translate(x, y);
  g.fillStyle = '#fff';
  g.fillRect(0, -10, 90, 14); // 枪身
  g.fillRect(90, -6, 30, 6); // 枪管
  g.fillRect(20, 4, 14, 22); // 弹匣
  g.fillRect(50, 4, 10, 16); // 握把
  g.fillRect(-20, -8, 20, 16); // 枪托
  g.restore();
}

export function headIcon(g, x, y) {
  g.save();
  g.strokeStyle = g.fillStyle = '#ff4d4d';
  g.lineWidth = 4;
  g.beginPath();
  g.arc(x, y, 18, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.arc(x, y, 6, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.moveTo(x - 28, y);
  g.lineTo(x - 12, y);
  g.moveTo(x + 12, y);
  g.lineTo(x + 28, y);
  g.moveTo(x, y - 28);
  g.lineTo(x, y - 12);
  g.moveTo(x, y + 12);
  g.lineTo(x, y + 28);
  g.stroke();
  g.restore();
}

export const RELOAD_T = 1.4; // 换弹时间
