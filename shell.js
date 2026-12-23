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
    try {
      data = JSON.parse(localStorage.getItem(this.key)) || {};
    } catch {
      /* private mode */
    }
    this.data = { ...structuredClone(defaults), ...data };
  }
  get(k) {
    return this.data[k];
  }
  set(k, v) {
    this.data[k] = v;
    this.flush();
  }
  update(fn) {
    fn(this.data);
    this.flush();
  }
  flush() {
    try {
      localStorage.setItem(this.key, JSON.stringify(this.data));
    } catch {
      /* private mode */
    }
  }
}

// ───────────────────────── Audio ─────────────────────────

/**
 * Web Audio mixer. Decoding is independent per sample. Nothing is queued to
 * surprise the player after a slow download; time-critical cues have a small
 * synthesized attack that also works with the sample server offline.
 */
export class Audio {
  constructor(base, names, { music = null, sfxOn = true, musicOn = true } = {}) {
    this.base = base;
    this.names = names;
    this.musicName = music;
    this.sfxOn = sfxOn;
    this.musicOn = musicOn;
    this.buffers = {};
    this.pending = new Map();
    this.voices = new Set();
    this.lastPlay = {};
    this.ctx = null;
    this.musicSrc = null;
    this.wantMusic = false;
  }

  unlock() {
    if (this.ctx) {
      this.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC({ latencyHint: 'interactive' });
    } catch {
      return;
    }
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = 0.72;
    this.master.connect(c.destination);
    // Protect the sum of music, gun, brass and hit confirmation.
    this.comp = c.createDynamicsCompressor();
    this.comp.threshold.value = -8;
    this.comp.knee.value = 12;
    this.comp.ratio.value = 6;
    this.comp.attack.value = 0.002;
    this.comp.release.value = 0.13;
    this.comp.connect(this.master);
    this.sfx = c.createGain();
    this.sfx.gain.value = this.sfxOn ? 1 : 0;
    this.sfx.connect(this.comp);
    this.music = c.createGain();
    this.music.gain.value = this.musicOn ? 0.185 : 0;
    this.music.connect(this.comp);
    this.duckGain = c.createGain();
    this.duckGain.connect(this.music);
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const wave = this.noise.getChannelData(0);
    for (let i = 0; i < wave.length; i++) wave[i] = Math.random() * 2 - 1;
    if (this.sfxOn) this.loadEffects();
    this.resume();
  }

  async load(name) {
    if (this.buffers[name]) return this.buffers[name];
    if (this.pending.has(name)) return this.pending.get(name);
    const promise = (async () => {
      try {
        const res = await fetch(this.base + name + '.mp3', {
          priority: name === this.musicName ? 'low' : 'auto',
        });
        if (!res.ok) return;
        this.buffers[name] = await this.ctx.decodeAudioData(await res.arrayBuffer());
        return this.buffers[name];
      } catch {
        /* An unavailable sound must not interrupt the round. */
      } finally {
        this.pending.delete(name);
      }
    })();
    this.pending.set(name, promise);
    return promise;
  }
  loadEffects() {
    if (this.ctx && this.sfxOn) for (const name of this.names) this.load(name);
  }

  // Route a short source, optionally through a filter and a stereo panner.
  voice(src, node, start, duration, vol, pan, tag, decay = false) {
    const c = this.ctx;
    if (this.voices.size >= 48) this.stopVoice(this.voices.values().next().value);
    const env = c.createGain();
    const end = start + duration;
    const attack = Math.min(0.0018, duration * 0.07);
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(vol, start + attack);
    if (decay) env.gain.exponentialRampToValueAtTime(0.0001, end);
    else {
      env.gain.setValueAtTime(vol, end - Math.min(0.025, duration * 0.2));
      env.gain.linearRampToValueAtTime(0, end);
    }
    node.connect(env);
    if (pan && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      env.connect(p).connect(this.sfx);
    } else env.connect(this.sfx);
    const v = { src, env, tag };
    this.voices.add(v);
    src.onended = () => {
      this.voices.delete(v);
      src.disconnect();
      env.disconnect();
    };
  }
  stopVoice(v) {
    const t = this.ctx.currentTime;
    v.env.gain.cancelScheduledValues(t);
    v.env.gain.setTargetAtTime(0, t, 0.003);
    v.src.stop(t + 0.012);
    this.voices.delete(v);
  }
  clear(tag) {
    for (const voice of this.voices) if (!tag || voice.tag === tag) this.stopVoice(voice);
    if (!tag) this.lastPlay = {};
  }

  /** skip and length refer to seconds in the source recording. */
  play(
    name,
    { vol = 1, rate = 1, vary = 0.04, delay = 0, gap = 0.03, skip = 0, length, pan = 0, tag = name } = {},
  ) {
    const c = this.ctx,
      buf = this.buffers[name];
    if (!c || !buf || !this.sfxOn) return false;
    const now = c.currentTime;
    if (gap && now - (this.lastPlay[tag] ?? -Infinity) < gap) return false;
    this.lastPlay[tag] = now;
    const src = c.createBufferSource();
    src.buffer = buf;
    const speed = rate * (1 + (Math.random() * 2 - 1) * vary);
    src.playbackRate.value = speed;
    const start = now + delay;
    const span = Math.min(length ?? buf.duration, buf.duration - skip);
    if (span <= 0) return false;
    this.voice(src, src, start, span / speed, vol, pan, tag);
    src.start(start, skip, span);
    return true;
  }

  /** Pitched steel / short filtered bursts. No network or decode latency. */
  tone(hz, endHz, seconds, vol, { delay = 0, pan = 0, tag = 'tone', type = 'sine' } = {}) {
    const c = this.ctx;
    if (!c || !this.sfxOn) return;
    const src = c.createOscillator(),
      start = c.currentTime + delay;
    src.type = type;
    src.frequency.setValueAtTime(hz, start);
    src.frequency.exponentialRampToValueAtTime(endHz, start + seconds);
    this.voice(src, src, start, seconds, vol, pan, tag, true);
    src.start(start);
    src.stop(start + seconds);
  }
  burst(hz, endHz, seconds, vol, { delay = 0, pan = 0, q = 0.7, tag = 'burst' } = {}) {
    const c = this.ctx;
    if (!c || !this.sfxOn) return;
    const src = c.createBufferSource(),
      filter = c.createBiquadFilter(),
      start = c.currentTime + delay;
    src.buffer = this.noise;
    filter.type = 'bandpass';
    filter.Q.value = q;
    filter.frequency.setValueAtTime(hz, start);
    filter.frequency.exponentialRampToValueAtTime(endHz, start + seconds);
    src.connect(filter);
    this.voice(src, filter, start, seconds, vol, pan, tag, true);
    src.start(start, Math.random() * Math.max(0, 1 - seconds), seconds);
  }
  async startMusic() {
    this.wantMusic = true;
    const c = this.ctx;
    if (!c || !this.musicName || !this.musicOn || this.musicSrc || this.starting) return;
    this.starting = true;
    const buf = await this.load(this.musicName);
    this.starting = false;
    if (!buf || !this.wantMusic || !this.musicOn || this.musicSrc) return;
    const src = (this.musicSrc = c.createBufferSource());
    src.buffer = buf;
    src.loop = true;
    this.duckGain.gain.cancelScheduledValues(c.currentTime);
    this.duckGain.gain.setValueAtTime(0, c.currentTime);
    this.duckGain.gain.linearRampToValueAtTime(1, c.currentTime + 1.2);
    src.connect(this.duckGain);
    src.start();
  }

  duck(amount = 0.35, dur = 0.8) {
    if (!this.musicSrc) return;
    const g = this.duckGain.gain,
      t = this.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(amount, t + 0.04);
    g.linearRampToValueAtTime(1, t + dur);
  }
  setSfx(on) {
    this.sfxOn = on;
    if (on) this.loadEffects();
    else this.clear();
    if (this.sfx) this.sfx.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.008);
  }
  setMusic(on) {
    this.musicOn = on;
    if (this.music) this.music.gain.setTargetAtTime(on ? 0.185 : 0, this.ctx.currentTime, 0.032);
    if (on && this.wantMusic) this.startMusic();
    if (!on && this.musicSrc) {
      this.musicSrc.stop(this.ctx.currentTime + 0.16);
      this.musicSrc = null;
    }
  }
  suspend() {
    this.ctx?.suspend().catch(() => {});
  }
  resume() {
    if (this.ctx && ['suspended', 'interrupted'].includes(this.ctx.state) && !document.hidden) {
      this.ctx.resume().catch(() => {});
    }
  }
}

// ───────────────────────── Haptics ─────────────────────────

export const Haptics = {
  on: true,
  /** Browsers block vibrate() until the user has tapped the page at least once. */
  buzz(p) {
    if (this.on && (navigator.userActivation?.hasBeenActive ?? true)) navigator.vibrate?.(p);
  },
  tap() {
    this.buzz(8);
  },
  hit() {
    this.buzz(18);
  },
  heavy() {
    this.buzz([30, 40, 30]);
  },
};

// ───────────────────────── Ads ─────────────────────────

/**
 * Rewarded-ad adapter. A host (app shell, mini-game platform) can install a provider:
 *   window.GameAds = { rewarded: () => Promise<boolean> }   // true = watched to the end
 * Without one, ad buttons are hidden and the game plays exactly the same.
 */
export const Ads = {
  get available() {
    return typeof window.GameAds?.rewarded === 'function';
  },
  async rewarded() {
    if (!this.available) return false;
    try {
      return !!(await window.GameAds.rewarded());
    } catch {
      return false;
    }
  },
};

// ───────────────────────── UI helpers ─────────────────────────

export const $ = (id) => document.getElementById(id);

/** Show one `.screen` by id (or none with null). Expose the current screen on body.dataset.screen. */
export function showScreen(id) {
  for (const s of document.querySelectorAll('.screen')) {
    const on = s.id === id;
    s.classList.toggle('show', on);
    s.inert = !on;
    if (on) s.scrollTop = 0;
  }
  document.body.dataset.screen = id || 'play';
}

/** Count a number up inside an element. */
export function countUp(el, from, to, ms = 700, current = () => true) {
  const t0 = performance.now();
  return new Promise((done) => {
    const step = (now) => {
      if (!current()) {
        done();
        return;
      }
      const u = Math.min(1, (now - t0) / ms),
        e = 1 - (1 - u) ** 3;
      el.textContent = Math.round(from + (to - from) * e);
      if (u < 1) requestAnimationFrame(step);
      else done();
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

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Stars as markup: n filled of 3. */
export function starsHTML(n, cls = '') {
  return [0, 1, 2].map((i) => `<i class="star ${i < n ? 'on' : ''} ${cls}">★</i>`).join('');
}

/** Today's date as YYYY-MM-DD in local time (for daily rewards). */
export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
