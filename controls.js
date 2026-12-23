import { $, Haptics } from './shell.js';
import { mobile } from './viewport.js';
import { tr } from './i18n.js';

export const pointerLocked = () => document.pointerLockElement === $('out');

// Use mouse events for locked buttons. Pointer events only emit one down/up for
// a chord, so right-click + fire would otherwise stick or drop one of the inputs.
export function installControls(app, game, audio, sound) {
  const out = $('out'),
    held = new Set(),
    keys = new Set();
  let look = null,
    everLocked = false,
    locking = false,
    dragMode = mobile;
  function trigger(input, down) {
    if (down && game.state === 'play') {
      if (!held.size && !app.reloading) app.burstLeft = 1;
      held.add(input);
    } else {
      held.delete(input);
    }
    app.held = held.size > 0;
  }
  function aim(on, silent = false) {
    if (game.state !== 'play' && on) return;
    if (!silent && app.adsT !== Number(on)) sound.aim(on);
    app.adsT = Number(on);
    $('adsBtn').classList.toggle('lit', !!on);
  }
  function reset() {
    held.clear();
    keys.clear();
    look = null;
    app.held = false;
    app.burstLeft = 0;
    aim(false, true);
    for (const el of document.querySelectorAll('.pad')) el.classList.remove('on');
  }

  async function lock() {
    if (game.state !== 'play' || pointerLocked() || locking || mobile) return;
    if (!out.requestPointerLock || navigator.userActivation?.isActive === false) {
      dragMode = !out.requestPointerLock;
      return;
    }
    locking = true;
    try {
      try {
        await out.requestPointerLock({ unadjustedMovement: true });
      } catch (e) {
        if (e.name !== 'NotSupportedError' || game.state !== 'play') throw e;
        await out.requestPointerLock();
      }
    } catch {
      dragMode = true;
    } finally {
      locking = false;
    }
  }
  function release() {
    reset();
    if (pointerLocked()) document.exitPointerLock();
  }
  document.addEventListener('pointerlockchange', () => {
    const active = pointerLocked();
    if (active && game.state !== 'play') {
      document.exitPointerLock();
      return;
    }
    if (active) {
      dragMode = false;
      look = null;
    }
    if (!active && everLocked && game.state === 'play') app.pause();
    everLocked = active;
  });
  document.addEventListener('pointerlockerror', () => {
    if (!pointerLocked()) dragMode = true;
  });

  function move(dx, dy) {
    app.look(dx, dy);
    app.swayX = Math.max(-1, Math.min(1, app.swayX + dx * 0.009));
    app.swayY = Math.max(-1, Math.min(1, app.swayY + dy * 0.009));
  }
  out.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('mousemove', (e) => {
    if (pointerLocked() && game.state === 'play') move(e.movementX * 0.78, e.movementY * 0.78);
  });
  out.addEventListener('mousedown', (e) => {
    if (game.state !== 'play') return;
    if (e.button === 2) {
      e.preventDefault();
      aim(true);
    }
    if (e.button === 0 && pointerLocked()) trigger('mouse', true);
  });
  document.addEventListener('mouseup', (e) => {
    if (e.button === 2) aim(false);
    if (e.button === 0) trigger('mouse', false);
  });
  out.addEventListener('pointerdown', (e) => {
    if (game.state !== 'play' || pointerLocked() || e.button !== 0 || look) return;
    if (e.pointerType === 'mouse' && !dragMode) {
      lock();
      return;
    }
    look = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, t: performance.now() };
    out.setPointerCapture(e.pointerId);
  });
  out.addEventListener('pointermove', (e) => {
    if (pointerLocked() || game.state !== 'play' || e.pointerId !== look?.id) return;
    const scale = e.pointerType === 'mouse' ? 0.86 : 600 / Math.min(out.clientWidth, out.clientHeight);
    const dx = e.clientX - look.x,
      dy = e.clientY - look.y;
    look.x = e.clientX;
    look.y = e.clientY;
    look.moved += Math.abs(dx) + Math.abs(dy);
    move(dx * scale, dy * scale);
  });
  out.addEventListener('pointerup', (e) => {
    if (e.pointerId !== look?.id) return;
    if (look.moved < 7 && performance.now() - look.t < 300 && game.state === 'play' && !app.reloading) {
      app.burstLeft = 1;
    }
    look = null;
  });
  out.addEventListener('lostpointercapture', (e) => {
    if (e.pointerId === look?.id) look = null;
  });

  function hold(id, down, up) {
    const el = $(id);
    let active = null;
    el.addEventListener('pointerdown', (e) => {
      if (active != null || game.state !== 'play') return;
      e.preventDefault();
      active = e.pointerId;
      el.setPointerCapture(active);
      el.classList.add('on');
      Haptics.tap();
      down();
    });
    const end = (e) => {
      if (active !== e.pointerId) return;
      active = null;
      el.classList.remove('on');
      up?.();
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(type, end);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  hold(
    'fireBtn',
    () => trigger('touch', true),
    () => trigger('touch', false),
  );
  hold('adsBtn', () => aim(!app.adsT));
  hold('reloadBtn', () => app.startReload());

  const full = $('fullBtn');
  full.hidden = !document.fullscreenEnabled || !document.documentElement.requestFullscreen;
  async function fullscreen() {
    if (full.hidden) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      /* Optional capability in embedded webviews. */
    }
  }
  full.addEventListener('click', fullscreen);
  document.addEventListener('fullscreenchange', () => {
    const on = !!document.fullscreenElement;
    full.querySelector('use').setAttribute('href', on ? '#shrink' : '#expand');
    full.title = tr(on ? '退出全屏' : '全屏');
    full.setAttribute('aria-label', full.title);
  });

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.code;
    if (key === 'Escape') {
      if ($('loading').classList.contains('waiting') && !$('cancelLoad').hidden) {
        e.preventDefault();
        $('cancelLoad').click();
        return;
      }
      // The same-origin host also handles Escape. Keep the current round alive.
      if (['play', 'paused', 'ending'].includes(game.state)) {
        e.preventDefault();
        if (!e.repeat && game.state === 'play') app.pause();
      } else {
        const back = document.querySelector('.screen.show [data-back]');
        if (back) {
          e.preventDefault();
          if (!e.repeat) back.click();
        }
      }
      return;
    }
    if (key === 'KeyP' && game.state === 'paused' && !e.repeat) {
      app.resume();
      return;
    }
    if (key === 'KeyG' && !e.repeat) {
      fullscreen();
      return;
    }
    if (game.state !== 'play') return;
    if (key === 'Space' || key.startsWith('Arrow')) e.preventDefault();
    if (e.repeat) return;
    if (key === 'KeyP') app.pause();
    if (key === 'Space' || key === 'KeyF') trigger(key, true);
    if (key === 'KeyR') app.startReload();
    if (key === 'KeyA' || key === 'KeyE') aim(!app.adsT);
    if (key.startsWith('Arrow') || key.startsWith('Shift')) keys.add(key);
  });
  document.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    if (e.code === 'Space' || e.code === 'KeyF') trigger(e.code, false);
  });
  function tick(dt) {
    if (keys.size) {
      const step = dt * (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 120 : 480);
      move(
        (+keys.has('ArrowRight') - keys.has('ArrowLeft')) * step,
        (+keys.has('ArrowDown') - keys.has('ArrowUp')) * step,
      );
    }
    app.swayX *= Math.exp(-8 * dt);
    app.swayY *= Math.exp(-8 * dt);
  }
  const wake = () => {
    sound.init();
    if (!audio.wantMusic) audio.startMusic();
  };
  document.addEventListener('pointerdown', wake, { capture: true });
  document.addEventListener('keydown', wake, { once: true, capture: true });
  window.addEventListener('blur', () => {
    reset();
    app.pause();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      reset();
      app.pause();
      audio.suspend();
    } else audio.resume();
  });
  return { lock, release, reset, tick };
}
