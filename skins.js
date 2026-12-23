import { makeCanvas, rng } from './shared.js';
/** 四色迷彩贴图（固定种子，每次画出来都一样）。 */
export function camoSkinCanvas(colors) {
  const c = makeCanvas(256, 256),
    g = c.getContext('2d'),
    r = rng(7);
  g.fillStyle = colors[0];
  g.fillRect(0, 0, 256, 256);
  for (const [k, count, size] of [
    [1, 40, 26],
    [2, 34, 20],
    [3, 26, 14],
  ]) {
    g.fillStyle = colors[k];
    for (let i = 0; i < count; i++) {
      const x = r() * 256,
        y = r() * 256;
      g.beginPath();
      for (let s = 0; s < 6; s++) {
        const a = (s / 6) * Math.PI * 2,
          rr = size * (0.5 + r());
        g.lineTo(x + Math.cos(a) * rr * 1.5, y + Math.sin(a) * rr);
      }
      g.fill();
    }
  }
  return c;
}

/** 商店里的皮肤图：一把 AK 的剪影，用皮肤的颜色 / 迷彩填充。 */
export function gunSwatch(skin) {
  const c = makeCanvas(400, 150),
    g = c.getContext('2d');
  const hex = (n) => '#' + n.toString(16).padStart(6, '0');
  // 剪影：枪托、机匣、弹匣、护木、枪管（逻辑坐标 400×150）
  const body = new Path2D(
    'M18 62 L110 52 L128 50 L262 50 L268 44 L292 44 L296 52 L372 54 L372 62 L300 64 L290 76 L268 78 L246 78 L240 70 L200 72 L196 80 L210 132 L186 136 L170 84 L156 80 L140 92 L122 96 L120 80 L96 84 L30 98 L14 94 Z',
  );
  if (skin.camo) {
    const pat = camoSkinCanvas(skin.camo);
    g.fillStyle = g.createPattern(pat, 'repeat');
  } else if (skin.id === 'classic') {
    const grad = g.createLinearGradient(0, 0, 400, 0);
    grad.addColorStop(0, '#7a4f2c');
    grad.addColorStop(0.32, '#7a4f2c');
    grad.addColorStop(0.33, '#2d2f33');
    grad.addColorStop(0.58, '#2d2f33');
    grad.addColorStop(0.59, '#7a4f2c');
    grad.addColorStop(0.72, '#7a4f2c');
    grad.addColorStop(0.73, '#2d2f33');
    g.fillStyle = grad;
  } else {
    const base = hex(skin.tint);
    const grad = g.createLinearGradient(0, 40, 0, 140);
    grad.addColorStop(0, skin.metal > 0.8 ? '#fff3c0' : base);
    grad.addColorStop(0.45, base);
    grad.addColorStop(1, '#111');
    g.fillStyle = grad;
  }
  if (skin.emissive) {
    g.shadowColor = hex(skin.emissive === 0x5a0800 ? 0xff4020 : skin.emissive);
    g.shadowBlur = 22;
  }
  g.fill(body);
  g.shadowBlur = 0;
  g.lineWidth = 3;
  g.strokeStyle = 'rgba(0,0,0,.55)';
  g.stroke(body);
  g.strokeStyle = 'rgba(255,255,255,.25)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(130, 54);
  g.lineTo(260, 54);
  g.stroke();
  return c.toDataURL('image/png');
}
