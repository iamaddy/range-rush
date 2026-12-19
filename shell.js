// shell.js — the parts every game in this series shares:
//   Save     progress, coins, skins and settings in localStorage
//   Audio    sample playback (assets/sfx/*.mp3) with pitch variation, music loop, ducking
//   Haptics  navigator.vibrate behind a setting
//   Ads      optional rewarded-ad adapter (off unless a host page installs one)
//   ui       screen switching, coin counter, toasts, star reveal
//
// The game imports this module and passes its own ids (save key, sound list, theme).
// Nothing here knows about the game's rules.

// ───────────────────────── Save ─────────────────────────

/**
 * One JSON object per game in localStorage. Missing fields fall back to `defaults`,
 * so old saves keep working when new fields are added.
 */
export class Save {
  constructor(key, defaults) {
    this.key = 'gd:' + key + ':v2';
    this.defaults = defaults;
    let data = {};
    try { data = JSON.parse(localStorage.getItem(this.key)) || {}; } catch { /* private mode */ }
    this.data = { ...structuredClone(defaults), ...data };
  }
  get(k) { return this.data[k]; }
  set(k, v) { this.data[k] = v; this.flush(); }
  update(fn) { fn(this.data); this.flush(); }
  flush() {
    try { localStorage.setItem(this.key, JSON.stringify(this.data)); } catch { /* private mode */ }
  }
}

// ───────────────────────── Audio ─────────────────────────

/**
 * Sample player. Sounds are decoded once into AudioBuffers; each play() makes a
 * BufferSource with a small random pitch change so repeated hits don't sound identical.
 * Two buses: sfx and music. Music can be ducked under big moments.
 */
export class Audio {
  constructor(base, names, { music = null, sfxOn = true, musicOn = true } = {}) {
    this.base = base;
    this.names = names;
    this.musicName = music;
    this.buffers = {};
    this.sfxOn = sfxOn;
    this.musicOn = musicOn;
    this.ctx = null;
    this.musicSrc = null;
    this.wantMusic = false;
    this.lastPlay = {};
  }

  /** Browsers only allow audio after a user gesture; call this from the first tap. */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain();
    this.master.connect(c.destination);
    // a gentle compressor keeps stacked hits from clipping
    this.comp = c.createDynamicsCompressor();
    this.comp.threshold.value = -10;
    this.comp.ratio.value = 4;
    this.comp.connect(this.master);
    this.sfx = c.createGain();
    this.sfx.gain.value = this.sfxOn ? 1 : 0;
    this.sfx.connect(this.comp);
    this.music = c.createGain();
    this.music.gain.value = this.musicOn ? 0.55 : 0;
    this.music.connect(this.master);
    this.duckGain = c.createGain();
    this.duckGain.connect(this.music);
    this.load();
  }

  async load() {
    const all = [...this.names, ...(this.musicName ? [this.musicName] : [])];
    await Promise.all(all.map(async n => {
      try {
        const res = await fetch(`${this.base}${n}.mp3`);
        const arr = await res.arrayBuffer();
        this.buffers[n] = await new Promise((ok, fail) => this.ctx.decodeAudioData(arr, ok, fail));
      } catch { /* a missing file just stays silent */ }
    }));
    if (this.wantMusic) this.startMusic();
  }

  /**
   * Play a sample. opts: vol (0..2), rate (playback rate), vary (random ± pitch),
   * delay (seconds), gap (ignore repeats closer than this many seconds).
   */
  play(name, { vol = 1, rate = 1, vary = 0.04, delay = 0, gap = 0.03 } = {}) {
    const c = this.ctx, buf = this.buffers[name];
    if (!c || !buf || !this.sfxOn) return;
    const now = c.currentTime;
    if (gap && this.lastPlay[name] && now - this.lastPlay[name] < gap) return;
    this.lastPlay[name] = now;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * vary);
    const g = c.createGain();
    g.gain.value = vol;
    src.connect(g).connect(this.sfx);
    src.start(now + delay);
  }

  startMusic() {
    this.wantMusic = true;
    const c = this.ctx, buf = this.buffers[this.musicName];
    if (!c || !buf || this.musicSrc) return;
    const src = this.musicSrc = c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    this.duckGain.gain.setValueAtTime(0, c.currentTime);
    this.duckGain.gain.linearRampToValueAtTime(1, c.currentTime + 1.2);
    src.connect(this.duckGain);
    src.start();
  }

  stopMusic(fade = 0.6) {
    this.wantMusic = false;
    const src = this.musicSrc, c = this.ctx;
    if (!src) return;
    this.musicSrc = null;
    const g = this.duckGain.gain;
    g.cancelScheduledValues(c.currentTime);
    g.setValueAtTime(g.value, c.currentTime);
    g.linearRampToValueAtTime(0, c.currentTime + fade);
    src.stop(c.currentTime + fade + 0.05);
  }

  /** Dip the music for `dur` seconds (big moments, slow motion). */
  duck(amount = 0.35, dur = 0.8) {
    const c = this.ctx;
    if (!c || !this.musicSrc) return;
    const g = this.duckGain.gain, t = c.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(amount, t + 0.06);
    g.linearRampToValueAtTime(1, t + dur);
  }

  /** Music playback speed, e.g. slower during slow motion. */
  musicRate(r) {
    if (this.musicSrc) this.musicSrc.playbackRate.setTargetAtTime(r, this.ctx.currentTime, 0.08);
  }

  setSfx(on) { this.sfxOn = on; if (this.sfx) this.sfx.gain.value = on ? 1 : 0; }
  setMusic(on) { this.musicOn = on; if (this.music) this.music.gain.value = on ? 0.55 : 0; }
  suspend() { this.ctx?.suspend(); }
  resume() { if (this.ctx?.state === 'suspended') this.ctx.resume(); }
}

// ───────────────────────── Haptics ─────────────────────────

export const Haptics = {
  on: true,
  /** Browsers block vibrate() until the user has tapped the page at least once. */
  buzz(p) { if (this.on && (navigator.userActivation?.hasBeenActive ?? true)) navigator.vibrate?.(p); },
  tap() { this.buzz(8); },
  hit() { this.buzz(18); },
  heavy() { this.buzz([30, 40, 30]); },
};

// ───────────────────────── Ads ─────────────────────────

/**
 * Rewarded-ad adapter. A host (app shell, mini-game platform) can install a provider:
 *   window.GameAds = { rewarded: () => Promise<boolean> }   // true = watched to the end
 * Without one, ad buttons are hidden and the game plays exactly the same.
 */
export const Ads = {
  get available() { return typeof window.GameAds?.rewarded === 'function'; },
  async rewarded() {
    if (!this.available) return false;
    try { return !!(await window.GameAds.rewarded()); } catch { return false; }
  },
};

// ───────────────────────── UI helpers ─────────────────────────

export const $ = id => document.getElementById(id);

/** Show one `.screen` by id (or none with null). The body gets a `screen-<id>` class. */
export function showScreen(id) {
  for (const s of document.querySelectorAll('.screen')) {
    const on = s.id === id;
    s.classList.toggle('show', on);
    s.inert = !on;
  }
  document.body.dataset.screen = id || 'play';
}

/** Count a number up inside an element. */
export function countUp(el, from, to, ms = 700) {
  const t0 = performance.now();
  return new Promise(done => {
    const step = now => {
      const u = Math.min(1, (now - t0) / ms), e = 1 - (1 - u) ** 3;
      el.textContent = Math.round(from + (to - from) * e);
      if (u < 1) requestAnimationFrame(step); else done();
    };
    requestAnimationFrame(step);
  });
}

/** Small message that slides in at the top of the stage. */
export function toast(text, ms = 1800) {
  const host = $('toasts');
  if (!host) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = text;
  host.appendChild(el);
  setTimeout(() => el.classList.add('out'), ms);
  setTimeout(() => el.remove(), ms + 400);
}

export const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Stars as markup: n filled of 3. */
export function starsHTML(n, cls = '') {
  return [0, 1, 2].map(i => `<i class="star ${i < n ? 'on' : ''} ${cls}">★</i>`).join('');
}

/** Today's date as YYYY-MM-DD in local time (for daily rewards). */
export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
