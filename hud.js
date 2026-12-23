// All measurements are in the same logical coordinates as the projected
// reticle. A scale floor keeps text readable on short landscape displays.
import { W, H, mobile } from './viewport.js';
import { tr } from './i18n.js';
import { txt, box, clamp01, MAG, RELOAD_T, YEL, FONT } from './shared.js';

const label = 'Barlow,' + FONT;
const number = 'Teko,' + FONT;
const ivory = '#faf9ef',
  muted = '#d9ddd9';
function scale() {
  return Math.min(1.48, Math.max(1, 640 / innerHeight), W / 1080);
}

function tile(g, x, y, w, h, accent, fill = 'rgba(10,15,18,.85)') {
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + w, y);
  g.lineTo(x + w, y + h - 20);
  g.lineTo(x + w - 20, y + h);
  g.lineTo(x, y + h);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = '#ffffff38';
  g.stroke();
  if (accent) {
    g.fillStyle = accent;
    g.fillRect(x, y, 7, h);
  }
}

export function scorePanel(g, game, app, best) {
  const stage = game.stage;
  const header = stage
    ? tr('第 {n} 关 · {name}', { n: stage.index + 1, name: stage.name })
    : tr('60 秒挑战 · Lv {n}', { n: game.level + 1 });
  const k = scale();
  const width = Math.min(484, (W / k) * 0.336),
    height = stage ? 202 : 168;
  g.save();
  g.translate(W * 0.03, H * 0.027);
  g.scale(k, k);
  tile(g, 0, 0, width, height, YEL);
  txt(g, header.toUpperCase(), 30, 38, { size: 39, color: YEL, face: label, align: 'left', max: width - 51 });
  txt(g, String(game.score), 28, 121, {
    size: 101,
    color: ivory,
    face: number,
    align: 'left',
    max: width * (stage ? 0.84 : 0.47),
  });
  if (stage) {
    const x = 30,
      y = 168,
      w = width - 69;
    const total = stage.stars[2] * 1.05;
    const progress = clamp01(game.score / total);
    box(g, x, y - 5, w, 10, 4, '#ffffff42');
    if (progress) box(g, x, y - 5, Math.max(9, w * progress), 10, 4, YEL);
    for (const s of stage.stars) {
      const on = game.score >= s;
      txt(g, '★', x + (w * s) / total, y, {
        size: 40,
        color: on ? YEL : '#9a9c98',
        stroke: 5,
        strokeColor: '#171613',
      });
    }
  } else {
    txt(g, tr('最高 {n}', { n: best }).toUpperCase(), width - 26, 110, {
      size: 38,
      color: muted,
      face: label,
      align: 'right',
      max: width * 0.42,
    });
  }
  const delta = app.t - game.lastKill;
  if (game.combo > 1 && delta < 3) {
    g.globalAlpha = clamp01((3 - delta) / 0.5);
    tile(g, 0, height + 13, 267, 65, null, '#b83a14f5');
    txt(g, tr('连杀 ×{n}', { n: Math.min(game.combo, 4) }), 130, height + 45, {
      size: 42,
      face: label,
      max: 226,
    });
    g.fillStyle = YEL;
    g.fillRect(0, height + 74, 246 * (1 - delta / 3), 5);
  }
  g.restore();
}

function objective(g, type, color) {
  g.strokeStyle = g.fillStyle = color;
  g.lineWidth = 5;
  g.lineCap = 'round';
  g.beginPath();
  if (type === 'ammo') {
    for (const x of [-14, 2]) {
      g.moveTo(x, -11);
      g.lineTo(x + 5, -21);
      g.lineTo(x + 10, -11);
      g.lineTo(x + 10, 11);
      g.lineTo(x, 11);
      g.closePath();
      g.fillRect(x, 15, 10, 4);
    }
    g.fill();
  } else {
    g.arc(0, 0, 21, 0, Math.PI * 2);
    if (type === 'time') {
      g.moveTo(-7, -31);
      g.lineTo(7, -31);
      g.moveTo(0, -31);
      g.lineTo(0, -24);
      g.moveTo(0, 0);
      g.lineTo(9, -10);
    } else {
      g.moveTo(10, 0);
      g.arc(0, 0, 10, 0, Math.PI * 2);
      g.fillRect(-3, -3, 6, 6);
    }
    g.stroke();
  }
}

export function clockPanel(g, game, app) {
  const S = game.stage,
    mode = S?.mode ?? 'time',
    timed = mode === 'time';
  const remaining = timed
    ? game.time
    : mode === 'ammo'
      ? app.ammo + Math.max(0, app.reserve)
      : Math.max(0, S.kills - game.kills);
  const warn = mode !== 'kills' && remaining <= 10 && game.state === 'play';
  const k = scale(),
    narrow = W / k < 1460;
  const w = timed ? 282 : 224;
  g.save();
  g.translate(W * (narrow ? 0.565 : 0.5), H * 0.027);
  g.scale(k, k);
  tile(g, -w / 2, 0, w, 106, null, warn ? '#be3428f2' : undefined);
  g.save();
  g.translate(-w / 2 + 54, 56);
  objective(g, mode, warn ? '#fff' : YEL);
  g.restore();
  txt(g, timed ? remaining.toFixed(1) : String(remaining), 37, 62, {
    size: 76,
    face: number,
    color: ivory,
    max: w - 103,
  });
  if (warn) {
    g.fillStyle = YEL;
    g.fillRect(-w / 2, 102, ((w - 20) * remaining) / 10, 5);
  }
  if (!timed) {
    const sub =
      mode === 'kills'
        ? tr('还要打倒 · {t}s / 目标 {par}s', { t: game.elapsed.toFixed(1), par: S.par })
        : tr('剩余子弹');
    txt(g, sub, 0, 144, { size: 35, face: label, max: narrow ? W * 0.34 : 702, stroke: 7, color: ivory });
  }
  g.restore();
}

export function ammoPanel(g, app) {
  const k = scale(),
    landscape = mobile && W > H;
  const low = app.ammo <= 8,
    reload = app.reloading > 0;
  const color = low ? '#ff7762' : YEL;
  const w = 411;
  const x = landscape ? (W - w * k) / 2 : W * 0.97 - w * k;
  const y = mobile && !landscape ? H - Math.max(0.195 * H, (129 * H) / innerHeight) : H * 0.953;
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  tile(g, 0, -170, w, 170, null);
  g.save();
  g.translate(54, -103);
  g.scale(1.17, 1.17);
  objective(g, 'ammo', color);
  g.restore();
  txt(g, reload ? tr('换弹中').toUpperCase() : String(app.ammo), w - 154, reload ? -105 : -94, {
    size: reload ? 43 : 108,
    face: reload ? label : number,
    align: 'right',
    max: w - 244,
    color: low && !reload ? color : ivory,
  });
  txt(g, '/', w - 123, -103, { size: 52, face: label, color: '#8a9090' });
  txt(g, app.reserve === Infinity ? '∞' : String(Math.max(0, app.reserve)), w - 72, -101, {
    size: app.reserve === Infinity ? 62 : 56,
    face: app.reserve === Infinity ? FONT : label,
    color: muted,
    max: 76,
  });
  const n = reload ? MAG * (1 - app.reloading / RELOAD_T) : app.ammo;
  for (let i = 0; i < MAG; i++) {
    g.fillStyle = i < n ? color : '#ffffff30';
    g.fillRect(27 + i * 12, -50, 8, 23);
  }
  g.restore();
}
