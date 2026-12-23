// Each cue has an audible leading edge at the game event. Do not schedule
// game actions on the audio clock: the simulation can pause or be restarted.
export function soundDesign(audio) {
  const tone = audio.tone.bind(audio);
  const play = audio.play.bind(audio);
  const burst = audio.burst.bind(audio);
  const latch = (strength, pan, tag, delay = 0) => {
    burst(4200, 1100, 0.063, 0.26 * strength, { pan, delay, tag });
    tone(1330, 770, 0.05, 0.073 * strength, { pan, delay, tag, type: 'triangle' });
    tone(396, 127, 0.08, 0.1 * strength, { pan, delay: delay + 0.013, tag });
  };
  function plate(pan, delay = 0) {
    for (const [hz, vol] of [
      [1460, 0.089],
      [2250, 0.045],
      [3810, 0.019],
    ]) {
      tone(hz, hz * 0.946, 0.29, vol, { pan, delay, tag: 'plate' });
    }
  }
  return {
    init() {
      audio.unlock();
    },
    begin() {
      audio.clear();
      latch(0.84, 0.08, 'begin');
      tone(446, 883, 0.21, 0.064, { delay: 0.07 });
      audio.startMusic();
    },
    pause() {
      audio.clear();
      audio.duck(0.33, 1.2);
      tone(484, 248, 0.19, 0.095);
    },
    resume() {
      audio.clear();
      tone(310, 620, 0.146, 0.075);
      audio.resume();
    },
    aim(on) {
      audio.clear('sight');
      burst(on ? 1050 : 690, on ? 3450 : 390, 0.17, 0.14, { tag: 'sight', pan: 0.12 });
      latch(on ? 0.42 : 0.26, 0.08, 'sight', 0.072);
    },
    shot(ammo, ads) {
      const fired = play('shot', { vol: ads ? 0.83 : 0.77, vary: 0.061, gap: 0, length: 0.67 });
      // Close transients remain centred. Reflections are wide and quiet.
      tone(156, 51, 0.145, fired ? 0.17 : 0.39, { tag: 'shot' });
      if (!fired) burst(4300, 190, 0.235, 1.12, { tag: 'shot' });
      burst(1640, 340, 0.21, 0.102, { delay: 0.045, pan: -0.52, tag: 'shot' });
      burst(1220, 280, 0.19, 0.069, { delay: 0.084, pan: 0.46, tag: 'shot' });
      if (ammo < 9) {
        play('shot_dry', { vol: 0.27, rate: 1.18, gap: 0, pan: 0.15, delay: 0.026 });
        if (ammo <= 3) tone(1150 + ammo * 110, 743, 0.082, 0.067, { pan: 0.2, delay: 0.066 });
      }
      audio.duck(0.62, 0.31);
    },
    shell(pan) {
      // Trim to the first clang. The live casing calls this once at its first bounce.
      if (!play('shell', { skip: 0.113, length: 0.52, vol: 0.235, vary: 0.18, gap: 0.055, pan })) {
        tone(4070, 3860, 0.11, 0.027, { pan });
      }
    },
    surface(kind, distance) {
      const delay = Math.min(0.08, distance / 340);
      const pan = (Math.random() - 0.5) * 0.27;
      switch (kind) {
        case 'metal':
          plate(pan, delay);
          break;
        case 'paper':
          burst(6200, 1800, 0.078, 0.33, { pan, delay });
          break;
        case 'wood':
          tone(305, 103, 0.16, 0.15, { pan, delay, type: 'triangle' });
          burst(1670, 379, 0.21, 0.21, { pan, delay });
          break;
        case 'sand':
          burst(1920, 370, 0.23, 0.145, { pan, delay });
          break;
        default:
          burst(3400, 960, 0.14, 0.25, { pan, delay, q: 1.8 });
          burst(2730, 1380, 0.07, 0.092, { delay: delay + 0.078, pan: -pan });
      }
    },
    hit(armor) {
      if (!play('hit', { vol: armor ? 0.34 : 0.46, vary: 0.08, length: 0.32, gap: 0.02 }))
        burst(970, 230, 0.14, 0.57);
      if (armor) plate(0.06, 0.008);
    },
    headshot() {
      play('headshot', { vol: 0.77, vary: 0.024, length: 0.79 });
      tone(1976, 1610, 0.188, 0.069, { delay: 0.009 });
    },
    kill(combo = 1) {
      const pitch = 2 ** ((Math.min(3, combo - 1) * 2) / 12);
      play('kill', { vol: 0.49, rate: pitch, gap: 0, length: 0.38 });
      tone(517 * pitch, 784 * pitch, 0.105, 0.063, { delay: 0.038 });
      if (combo > 1) tone(784 * pitch, 988 * pitch, 0.19, 0.067, { delay: 0.101 });
      audio.duck(0.43, 0.54);
    },
    fall(pan) {
      if (!play('thud', { vol: 0.19, length: 0.46, pan, gap: 0.07 })) tone(118, 53, 0.16, 0.101, { pan });
    },
    block() {
      plate(-0.12);
      play('hit', { vol: 0.29, rate: 0.69, length: 0.27, gap: 0.04 });
      tone(244, 114, 0.131, 0.058, { type: 'triangle' });
    },
    empty() {
      if (!play('empty', { vol: 0.46, skip: 0.241, length: 0.143, gap: 0.18, pan: 0.14 }))
        latch(0.54, 0.14, 'empty');
    },
    reload() {
      audio.clear('reload');
      burst(1000, 620, 0.33, 0.16, { pan: 0.12, tag: 'reload' });
      play('reload', { vol: 0.64, vary: 0, pan: 0.13, tag: 'reload' });
    },
    magOut() {
      latch(0.77, 0.18, 'reload');
    },
    magIn() {
      latch(1.03, 0.01, 'reload');
      tone(146, 69, 0.11, 0.145, { tag: 'reload' });
    },
    charged() {
      latch(0.85, 0.11, 'reload');
    },
    spawn(pan) {
      if (!play('pop', { vol: 0.134, rate: 0.83, pan, vary: 0.12, gap: 0.08, length: 0.245 })) {
        burst(455, 1100, 0.14, 0.085, { pan });
      }
    },
    escape(pan) {
      if (!play('whiz', { vol: 0.19, rate: 1.17, skip: 0.04, length: 0.42, pan }))
        burst(2800, 650, 0.291, 0.17, { pan });
    },
    penalty() {
      play('buzzer', { vol: 0.59, rate: 1.09 });
      tone(294, 147, 0.35, 0.135, { type: 'triangle' });
      tone(186, 102, 0.33, 0.108, { type: 'triangle', delay: 0.11 });
      audio.duck(0.32, 0.68);
    },
    banner() {
      play('whiz', { vol: 0.26, skip: 0.043, length: 0.73 });
      tone(416, 832, 0.27, 0.077);
    },
    tick(sec) {
      const hz = sec === 1 ? 1175 : 880;
      tone(hz, hz, 0.156, 0.096);
      play('pop', { vol: 0.15, rate: 1.59, gap: 0.24, length: 0.19 });
    },
    timeUp(reason) {
      audio.clear('reload');
      if (reason === 'ammo') this.empty();
      else play('buzzer', { vol: 0.66 });
      tone(391, 196, 0.41, 0.14, { type: 'triangle' });
      audio.duck(0.28, 1.52);
    },
    clear() {
      audio.clear('reload');
      play('slowmo', { vol: 0.28, rate: 1.26 });
      [523, 659, 784].forEach((f, i) => tone(f, f, 0.42, 0.105, { delay: 0.1 * i }));
      audio.duck(0.28, 1.6);
    },
    star(k) {
      const rate = [1, 1.26, 1.5][k];
      if (!play('ding', { vol: 0.52, rate, vary: 0, length: 0.58 })) tone(700 * rate, 700 * rate, 0.41, 0.11);
    },
    coin() {
      if (!play('ding', { vol: 0.36, rate: 1.52, vary: 0.015, length: 0.5 })) tone(1415, 1590, 0.206, 0.07);
    },
    money() {
      this.coin();
      tone(1046, 1046, 0.17, 0.072, { type: 'triangle' });
      tone(1568, 1568, 0.31, 0.098, { delay: 0.083 });
    },
    equip() {
      latch(0.82, 0.09, 'equip');
      latch(0.49, -0.1, 'equip', 0.062);
    },
    ui() {
      if (!play('pop', { vol: 0.33, rate: 1.31, length: 0.19 })) tone(747, 442, 0.088, 0.073);
    },
    fail() {
      this.empty();
      tone(260, 133, 0.241, 0.082, { type: 'triangle' });
    },
  };
}
