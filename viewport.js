// Keep vertical FOV stable as the desktop window widens. The overlay and WebGL
// use identical CSS bounds, but only the world changes resolution under load.
export let W = 1080,
  H = 1920;
export const mobile = matchMedia('(pointer:coarse)').matches;
const forced = Number(new URLSearchParams(location.search).get('q'));

export function dimensions(width, height, dpr, touch, q = 0) {
  const ratio = Math.max(1, width) / Math.max(1, height);
  const h = Math.max(1920, 1080 / ratio);
  const pixels = touch ? 1450000 : 3700000;
  const limit = Math.sqrt(pixels / Math.max(1, width * height));
  const native = Math.min(touch ? 2.5 : 1.75, dpr || 1);
  const scale = q > 0 ? Math.max(0.4, Math.min(1, q)) * (dpr || 1) : Math.min(native, limit);
  return {
    w: h * ratio,
    h,
    scale: Math.min(scale, 4096 / Math.max(width, height, 1)),
    hud: Math.min(native, limit * 1.15),
  };
}

export function bindViewport(renderer, range, hud, repaint, quality) {
  const host = document.getElementById('stage');
  let density = 1,
    width = 0,
    height = 0,
    factor = 1,
    elapsed = 0,
    frames = 0,
    good = 0;
  const drawSize = () => {
    renderer.setSize(Math.round(width * density * factor), Math.round(height * density * factor), false);
  };
  let prevMode = '',
    prevDpr;
  function resize() {
    const mode = quality();
    if (
      width === host.clientWidth &&
      height === host.clientHeight &&
      mode === prevMode &&
      devicePixelRatio === prevDpr
    )
      return;
    if (mode !== prevMode) factor = 1;
    prevMode = mode;
    prevDpr = devicePixelRatio;
    width = Math.max(host.clientWidth, 1);
    height = Math.max(host.clientHeight, 1);
    const value = dimensions(width, height, devicePixelRatio, mobile, forced);
    W = value.w;
    H = value.h;
    density = value.scale;
    if (forced > 0 || mode === 'high') factor = 1;
    else if (mode === 'low') factor = 0.7;
    range.camera.aspect = range.gunCamera.aspect = width / height;
    range.camera.updateProjectionMatrix();
    range.gunCamera.updateProjectionMatrix();
    hud.width = Math.round(width * value.hud);
    hud.height = Math.round(height * value.hud);
    drawSize();
    elapsed = frames = good = 0;
    repaint();
  }
  new ResizeObserver(resize).observe(host);
  window.addEventListener('resize', resize);
  resize();
  function sample(dt) {
    if (forced > 0 || quality() !== 'auto' || dt <= 0 || document.hidden) return;
    elapsed += dt;
    frames++;
    if (elapsed < 1.5) return;
    const fps = frames / elapsed,
      prev = factor;
    good = fps > 56 ? good + 1 : 0;
    if (fps < 42) factor = Math.max(0.55, factor - 0.12);
    if (good >= 3) {
      factor = Math.min(1, factor + 0.06);
      good = 0;
    }
    if (prev !== factor) drawSize();
    elapsed = frames = 0;
  }
  return {
    resize,
    sample,
    get factor() {
      return factor;
    },
  };
}

// makegame.store's current guide constrains its own iframe to 9:16. Upgrade
// just this game's same-origin player. No top-level navigation or changes to
// other embedders. Remove once the catalogue marks Range Rush responsive.
export function fitMakegamePlayer() {
  if (window.parent === window || location.pathname !== '/game/range-rush/') return;
  const frame = window.frameElement;
  if (!frame?.matches('iframe.player-frame')) return;
  const player = frame.closest('dialog.game-player.fixed-portrait');
  const view = frame.closest('.player-viewport');
  if (!player || !view) return;
  const style = frame.ownerDocument.createElement('style');
  style.textContent = `
    .game-player:has(.player-viewport > iframe[data-range-rush]) .player-stage {grid-template: minmax(0,1fr) / minmax(0,1fr)}
    .game-player .player-viewport:has(> iframe[data-range-rush]),
    .game-player .player-frame[data-range-rush] {width:100% !important;height:100% !important;transform:none !important}
  `;
  if (!CSS.supports('selector(:has(*))')) return;
  player.classList.remove('fixed-portrait');
  frame.dataset.rangeRush = '';
  view.append(style);
}
