import * as T from './vendor/engine.js';
import { makeCanvas, rng } from './shared.js';

// One small atlas for both hands. The same seams follow the knuckles in all
// three poses. Draw the textile once, independently of the gameplay RNG.
export function gloveCloth() {
  const canvas = makeCanvas(768, 768),
    g = canvas.getContext('2d');
  const rand = rng(815);
  const leather = '#594837',
    canvasTan = '#826746',
    rubber = '#242424',
    thread = '#c7a779';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  function stroke(p, color, width) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.stroke(p);
  }
  function stitch(p, color = thread) {
    stroke(p, 'rgba(20,13,10,.55)', 3.4);
    g.setLineDash([5, 4]);
    stroke(p, color, 1.45);
    g.setLineDash([]);
  }
  function rounded(x, y, w, h, r) {
    const path = new Path2D();
    path.roundRect(x, y, w, h, r);
    return path;
  }
  function panel(p, color, sewn = true) {
    stroke(p, 'rgba(13,12,12,.38)', 11);
    stroke(p, '#151419', 6);
    g.fillStyle = color;
    g.fill(p);
    stroke(p, 'rgba(255,234,201,.33)', 1.9);
    if (sewn) {
      g.save();
      g.clip(p);
      stroke(p, 'rgba(14,10,9,.57)', 12);
      stroke(p, color, 8);
      g.setLineDash([6, 4]);
      stroke(p, 'rgba(232,207,164,.66)', 10);
      g.setLineDash([]);
      stroke(p, color, 7);
      g.restore();
    }
  }
  function rib(p) {
    stroke(p, '#171718', 9);
    stroke(p, '#474441', 6);
    stroke(p, '#333130', 3);
  }
  // Palm and back. The four padded sections sit on the modeled crowns.
  g.fillStyle = '#363332';
  g.fillRect(0, 0, 768, 768);
  panel(
    new Path2D('M166 6 L600 6 L591 124 Q562 151 566 213 L544 266 L221 266 L201 202 Q204 150 178 116Z'),
    canvasTan,
  );
  panel(new Path2D('M291 0 H479 L489 55 L446 132 H322 L281 55Z'), leather);
  for (let i = 0; i < 5; i++) {
    const x = 312 + i * 36;
    stitch(new Path2D('M' + x + ' 4 l' + (385 - x) * 0.36 + ' 98'), '#a88a60');
  }
  panel(new Path2D('M215 219 Q228 110 282 110 L485 110 Q541 116 554 219 L512 236 L258 236Z'), rubber);
  for (const x of [283, 356, 412, 485]) {
    const w = x === 283 || x === 485 ? 69 : 48;
    const outline = rounded(x - w / 2, 128, w, 82, w * 0.36);
    const ridge = g.createLinearGradient(x - 4, 130, x + 4, 207);
    ridge.addColorStop(0, '#302b26');
    ridge.addColorStop(0.33, '#554c40');
    ridge.addColorStop(0.73, '#38322c');
    ridge.addColorStop(1, '#282426');
    panel(outline, ridge, false);
    for (let i = -1; i <= 1; i++)
      rib(
        new Path2D('M' + (x - w * 0.28) + ' ' + (168 + i * 16) + 'q' + w * 0.28 + ' -5 ' + w * 0.56 + ' 0'),
      );
  }
  for (const offset of [0, 768]) {
    g.save();
    g.translate(offset, 0);
    panel(new Path2D('M-204 72 Q-124 118 0 115 Q124 118 204 72 L164 228 Q0 190 -164 228Z'), leather);
    g.restore();
  }

  // Thumb and fingers. Stagger the suede wear patches across the flex lines.
  for (const thumb of [true, false]) {
    g.save();
    g.translate(thumb ? 0 : 256, 288);
    g.fillStyle = '#292626';
    g.fillRect(0, 0, 256, 320);
    panel(new Path2D('M52 5 L210 5 L195 159 L155 184 L74 152Z'), thumb ? '#826a4c' : leather);
    panel(
      new Path2D('M82 40 L155 27 Q180 61 167 119 L142 140 L84 129 Q65 101 82 40Z'),
      thumb ? '#68513a' : '#342f29',
    );
    for (let i = 0; i < 3; i++) {
      const y = 69 + i * 16;
      rib(new Path2D('M93 ' + y + ' q27 -11 58 -7'));
    }
    panel(new Path2D('M66 202 Q116 185 152 191 L195 202 L191 279 L65 279Z'), canvasTan);
    for (const y of [160, 172, 184]) {
      rib(new Path2D('M73 ' + y + ' Q127 ' + (y - 12) + ' 179 ' + (y + 4)));
    }
    panel(new Path2D('M-10 203 L61 195 Q87 240 146 234 Q183 233 206 204 L270 203 V325 H-10Z'), rubber);
    stitch(new Path2D('M33 219 Q98 271 180 241 L226 221'), '#87745b');
    g.restore();
  }
  // Wrist webbing with folded binding and the same small amber bars as the
  // range vest. No text is mirrored when the material is reused on the right.
  g.save();
  g.translate(0, 608);
  g.fillStyle = '#242222';
  g.fillRect(0, 0, 768, 160);
  for (const y of [13, 25, 40, 52, 133, 144]) rib(new Path2D('M0 ' + y + ' H768'));
  g.fillStyle = leather;
  g.fillRect(0, 65, 768, 54);
  for (let i = 0; i < 768; i += 4) stroke(new Path2D('M' + i + ' 67 v49'), 'rgba(34,23,12,.38)', 1.6);
  for (const y of [72, 112]) stitch(new Path2D('M0 ' + y + ' H768'));
  panel(rounded(86, 61, 284, 62, 14), '#463b30');
  panel(rounded(212, 65, 140, 54, 10), '#1d1e21', false);
  for (let x = 111; x < 189; x += 13) rib(new Path2D('M' + x + ' 78 v29'));
  for (let x = 0; x < 3; x++) {
    g.fillStyle = x === 0 ? '#ab6b28' : '#d99439';
    g.fill(new Path2D('M' + (244 + x * 23) + ' 104 l12 -24 h14 l-12 24Z'));
  }
  g.restore();

  // Bias-cut weave plus irregular fibres and edge wear. Mipmaps filter the
  // fine grain at phone resolutions without sharpening the silhouette.
  const tile = makeCanvas(128, 128),
    ctx = tile.getContext('2d');
  const pixels = ctx.createImageData(128, 128);
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 128; x++) {
      const j = (y * 128 + x) * 4;
      const tone = ((x + y) % 4 < 2 ? 150 : 104) + ((x - y) & 2 ? 12 : -12) + (rand() - 0.5) * 114;
      pixels.data.set([tone, tone, tone, 255], j);
    }
  ctx.putImageData(pixels, 0, 0);
  g.globalCompositeOperation = 'overlay';
  g.fillStyle = g.createPattern(tile, 'repeat');
  g.fillRect(0, 0, 768, 768);
  const fabric = new T.CanvasTexture(canvas);
  fabric.colorSpace = T.SRGBColorSpace;
  fabric.flipY = false;
  fabric.anisotropy = 8;
  return new T.MeshStandardMaterial({
    vertexColors: true,
    map: fabric,
    bumpMap: fabric,
    bumpScale: 0.86,
    roughness: 0.79,
    envMapIntensity: 0.62,
  });
}
