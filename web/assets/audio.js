// Original grid score. Numbers in each phrase are semitones above its bar's root, -1 is a rest.
const songs = {
  home: { bpm: 126, bass: [50, 55, 47, 52, 50, 57, 55, 52, 47, 52, 55, 57, 50, 55, 52, 57],
    melody: [[7, -1, 14, 12, 9, -1, 4, 7], [4, 7, -1, 9, 7, 2, -1, 4],
      [7, 4, 2, -1, 9, 7, 4, -1], [12, -1, 9, 4, 2, -1, 7, -1]] },
  battle: { bpm: 160, bass: [45, 48, 43, 50, 45, 41, 50, 43],
    melody: [[12, 7, -1, 3, 10, -1, 7, 5], [3, -1, 10, 7, 5, 3, -1, 7],
      [7, 10, 5, -1, 3, 7, 12, -1], [10, -1, 5, 7, -1, 3, 5, 7]] },
  result: { bpm: 96, bass: [53, 50, 55, 48, 53, 57, 55, 48],
    melody: [[4, -1, -1, 7, 9, -1, 7, -1], [7, -1, 4, -1, 9, -1, 2, -1],
      [2, -1, 7, -1, 4, 2, -1, -1], [7, -1, -1, 4, 2, -1, -1, -1]] },
};
const hz = midi => 440 * 2 ** ((midi - 69) / 12);
const tiers = ["Common", "Uncommon", "Rare", "Very Rare", "Legendary"];
const phrases = {
  encounter: [0.16, [48, 55, 51, 60, -1, 58, 62, 67, 66]],
  victory: [0.28, [62, 69, -1, 66, 74, 71, 69, -1, 66, 69, 76, 74, -1, 69, 71, 74, 78, 74]],
  loss: [0.25, [62, -1, 58, 55, -1, 53, 51, 48]],
  arrival: [0.25, [67, 74, 71, -1, 76, 79, 74, -1, 71, 74, 78, 79]],
};
const musicalCues = new Set(["encounter", "victory", "loss", "evolution", "arrival"]);
const pitches = {
  button: [73], "menu-open": [64, 71], "menu-close": [69, 62],
  tally: [70], xp: [76], level: [69, 78], wrong: [42, 39],
};
const moves = {
  tackle: [45, 29, 0.12], scratch: [96, 55, 0.13], slash: [88, 33, 0.18],
  "quick-attack": [54, 88, 0.10], ember: [62, 79, 0.16], "water-gun": [80, 53, 0.19],
  "thunder-shock": [90, 45, 0.12], "vine-whip": [49, 69, 0.16], gesture: [64, 68, 0.10],
};
function ramp(gain, value, now, duration) {
  gain.cancelScheduledValues(now);
  gain.setValueAtTime(gain.value, now);
  gain.linearRampToValueAtTime(value, now + duration);
}
function duty(context, fraction) {
  const real = new Float32Array(33), imaginary = new Float32Array(33);
  for (let n = 1; n < real.length; n++) {
    real[n] = 2 * Math.sin(2 * Math.PI * n * fraction) / (Math.PI * n);
    imaginary[n] = 2 * (1 - Math.cos(2 * Math.PI * n * fraction)) / (Math.PI * n);
  }
  return context.createPeriodicWave(real, imaginary);
}
/** The browser and the offline audit share every oscillator, mix route and score. */
export class Instrument {
  constructor(context) {
    this.ctx = context;
    this.master = context.createGain();
    this.master.gain.value = 0.3;
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.knee.value = 7;
    limiter.ratio.value = 10;
    this.master.connect(limiter).connect(context.destination);
    this.music = context.createGain(); this.effects = context.createGain();
    this.duck = context.createGain();
    this.music.connect(this.duck).connect(this.master); this.effects.connect(this.master);
    this.waves = { wide: duty(context, 0.5), narrow: duty(context, 0.125) };
    this.noise = context.createBuffer(1, Math.floor(context.sampleRate * 0.52), context.sampleRate);
    const samples = this.noise.getChannelData(0);
    let seed = 1497, previous = 0;
    for (let i = 0; i < samples.length; i++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const value = seed / 2147483648 - 1;
      samples[i] = (value - previous) * 0.5;
      previous = value;
    }
  }
  note(bus, voice, midi, at, length, strength = 0.17, endMidi = midi) {
    const c = this.ctx, gate = c.createGain();
    const source = voice === "noise" ? c.createBufferSource() : c.createOscillator();
    if (voice === "noise") source.buffer = this.noise;
    else {
      if (voice === "triangle") source.type = "triangle";
      else source.setPeriodicWave(this.waves[voice]);
      source.frequency.setValueAtTime(hz(midi), at);
      if (endMidi !== midi) source.frequency.exponentialRampToValueAtTime(hz(endMidi), at + length);
    }
    gate.gain.setValueAtTime(0, at);
    gate.gain.linearRampToValueAtTime(strength, at + Math.min(0.009, length / 5));
    gate.gain.exponentialRampToValueAtTime(0.00015, at + length);
    source.connect(gate).connect(bus);
    source.start(at); source.stop(at + length + 0.003);
    source.onended = () => { source.disconnect(); gate.disconnect(); };
  }
  step(name, index, at, bus, intensity) {
    const song = songs[name], bar = Math.floor(index / 16) % song.bass.length, beat = index % 16;
    const root = song.bass[bar], quarter = 60 / song.bpm;
    const tune = (voice, pitch, fraction, amplitude) =>
      this.note(bus, voice, pitch, at, quarter * fraction, amplitude);
    if (name === "battle") {
      if (beat % 2 === 0) tune("triangle", root - 12 + [0, 0, 7, 3][(beat >> 1) % 4], 0.42, 0.58);
      if (beat % 4 === 0) tune("noise", 0, beat % 8 ? 0.23 : 0.11, 0.24);
      if (beat % 2 === 0 || intensity.hp === 1 || intensity.secondsLeft <= 5)
        tune("noise", 0, intensity.secondsLeft <= 5 ? 0.13 : 0.045, beat % 2 ? 0.15 : 0.10);
      if (intensity.hp === 1) tune("narrow", root + [12, 15, 19, 22][beat % 4], 0.16, 0.11);
    } else {
      if (beat === 0 || beat === 8 || (name === "home" && beat === 12))
        tune("triangle", root - 12 + (beat ? 7 : 0), name === "result" ? 1.7 : 0.85, 0.53);
      if (name === "home" && [2, 4, 10, 12].includes(beat)) tune("noise", 0, 0.11, 0.14);
      if (beat === 6 || beat === 14) tune("wide", root + (bar % 3 === 2 ? 3 : 4), 0.44, 0.12);
    }
    if (beat % 2 || (name === "battle" && intensity.hits < 2)) return;
    const offset = song.melody[bar % song.melody.length][beat >> 1];
    if (offset >= 0) tune(name === "result" ? "wide" : "narrow", root + 12 + offset,
      name === "result" ? 0.85 : 0.51, 0.25);
  }
  configure({ music, fx, muted }) {
    const now = this.ctx.currentTime;
    ramp(this.music.gain, music ? 1 : 0, now, 0.05);
    ramp(this.effects.gain, fx ? 1 : 0, now, 0.05);
    ramp(this.master.gain, muted ? 0 : 0.3, now, 0.12);
  }
  cue(name, detail, at = this.ctx.currentTime + 0.007, bus = musicalCues.has(name) ? this.music : this.effects) {
    const note = (voice, pitch, time, length, volume, end = pitch) =>
      this.note(bus, voice, pitch, at + time, length, volume, end);
    let duration = 0.20;
    if (phrases[name]) {
      const [step, melody] = phrases[name];
      duration = step * melody.length;
      melody.forEach((pitch, i) => {
        if (pitch < 0) return;
        note("wide", pitch, i * step, step * 0.94, 0.49);
        if (i % 4 === 0) note("triangle", pitch - 19, i * step, step * 1.7, 0.45);
      });
    } else if (name === "evolution") {
      duration = 6.5;
      for (let i = 0; i < 26; i++) note("narrow", 52 + Math.floor(i / 4) * 2 + [0, 4, 7, 12][i % 4],
        i * 0.25, 0.25, 0.20 + i * 0.003);
    } else if (name === "hit") {
      const rank = Math.max(0, tiers.indexOf(detail));
      for (let i = 0; i <= rank + 1; i++) note("narrow", 62 + rank + [0, 3, 7, 10, 14, 17][i],
        i * 0.055, 0.13, 0.46);
      duration = 0.14 + (rank + 1) * 0.055;
    } else if (name === "move") {
      const [low, high, length] = moves[detail] || moves.gesture;
      note(detail === "tackle" ? "triangle" : "narrow", low, 0, length, 0.52, high);
      note("noise", 0, 0, length * 0.8, 0.44);
    } else if (name === "miss" || name === "ko") {
      duration = name === "ko" ? 0.52 : 0.24;
      note("triangle", name === "ko" ? 67 : 58, 0, duration, 0.7, 29);
      note("noise", 0, 0.035, duration * 0.76, 0.39);
    } else if (name === "evolution-step") {
      note("triangle", 74 + Number(detail || 0) * 2, 0, 0.27, 0.55);
    } else if (pitches[name]) {
      pitches[name].forEach((pitch, i) => note(name === "wrong" ? "wide" : "triangle", pitch,
        i * 0.055, name === "xp" ? 0.045 : 0.13, 0.58));
    } else return 0;
    return duration;
  }
}

let instrument, timer = 0, nextAt = 0, cursor = 0, songBus, currentTrack = "", sceneName = "home";
let prefs = { music: true, fx: true, muted: false };
let intensity = { hits: 0, hp: 4, secondsLeft: 25 }, barIntensity = { ...intensity };
let duckUntil = 0, resultAfter = 0, pendingResult = 0, evolutionBus;
function switchTrack() {
  if (!instrument) return;
  const name = sceneName === "setup" ? "home" : sceneName;
  const now = instrument.ctx.currentTime;
  clearTimeout(pendingResult);
  if (name === "result" && resultAfter > now) {
    pendingResult = window.setTimeout(switchTrack, (resultAfter - now) * 1000 + 10);
    return;
  }
  if (name === currentTrack) {
    if (songBus) ramp(songBus.gain, sceneName === "setup" ? 0.46 : 0.82, now, 0.3);
    return;
  }
  if (songBus) {
    const old = songBus;
    ramp(old.gain, 0, now, 0.3);
    window.setTimeout(() => old.disconnect(), 350);
  }
  currentTrack = name;
  songBus = null;
  if (!songs[name]) return;
  songBus = instrument.ctx.createGain();
  songBus.gain.value = 0;
  songBus.connect(instrument.music);
  ramp(songBus.gain, sceneName === "setup" ? 0.46 : 0.82, now, 0.3);
  nextAt = now + 0.025; cursor = 0;
}
function pump() {
  if (!instrument || document.hidden || instrument.ctx.state !== "running") return;
  const now = instrument.ctx.currentTime;
  if (songBus) {
    const tick = 60 / songs[currentTrack].bpm / 4;
    // A late browser callback advances the score instead of bunching missed notes together.
    if (nextAt < now) { const missed = Math.ceil((now - nextAt) / tick); cursor += missed; nextAt += missed * tick; }
    while (nextAt < now + 0.14) {
      if (cursor % 16 === 0) barIntensity = { ...intensity };
      instrument.step(currentTrack, cursor++, nextAt, songBus, { ...barIntensity, secondsLeft: intensity.secondsLeft });
      nextAt += tick;
    }
  }
  timer = window.setTimeout(pump, 45);
}
function startClock() { window.clearTimeout(timer); pump(); }
function volume() {
  instrument?.configure(prefs);
}
export const sound = {
  async wake() {
    if (!window.AudioContext || document.hidden) return;
    if (!instrument) { instrument = new Instrument(new AudioContext()); volume(); switchTrack(); }
    if (instrument.ctx.state === "suspended") {
      try { await instrument.ctx.resume(); } catch { return; }
    }
    startClock();
  },
  configure(options) { prefs = { ...prefs, ...options }; volume(); },
  scene(name) { sceneName = name; switchTrack(); },
  battle(state) { intensity = { ...intensity, ...state }; },
  play(name, detail = undefined) {
    const music = musicalCues.has(name);
    if (!instrument || document.hidden || (!music && (!prefs.fx || prefs.muted))) return;
    const now = instrument.ctx.currentTime;
    if (evolutionBus && (name === "arrival" || name === "evolution")) {
      const old = evolutionBus;
      ramp(old.gain, 0, now, 0.045); window.setTimeout(() => old.disconnect(), 60);
      evolutionBus = null; duckUntil = now;
    }
    if (name === "evolution") {
      evolutionBus = instrument.ctx.createGain(); evolutionBus.connect(instrument.music);
    }
    const bus = name === "evolution" ? evolutionBus : music ? instrument.music : instrument.effects;
    const duration = instrument.cue(name, detail, now + 0.007, bus);
    if (!duration) return;
    if (name === "victory" || name === "loss") resultAfter = now + duration;
    if (music) return;
    duckUntil = Math.max(now + duration, duckUntil);
    const gain = instrument.duck.gain;
    ramp(gain, 0.5, now, 0.025);
    gain.setValueAtTime(0.5, duckUntil);
    gain.linearRampToValueAtTime(1, duckUntil + 0.11);
  },
  stop() {
    window.clearTimeout(timer); window.clearTimeout(pendingResult);
    if (instrument) void instrument.ctx.close();
    instrument = null; songBus = null; evolutionBus = null; currentTrack = "";
    sceneName = "silent"; duckUntil = 0; resultAfter = 0;
  },
};
if (typeof document !== "undefined") {
  for (const event of ["pointerdown", "keydown"]) document.addEventListener(event, () => {
    if (!instrument || instrument.ctx.state === "suspended") void sound.wake();
  }, { capture: true });
  document.addEventListener("visibilitychange", () => {
    if (!instrument) return;
    if (document.hidden) { window.clearTimeout(timer); void instrument.ctx.suspend(); }
    else { instrument.master.gain.value = 0; volume(); void sound.wake(); }
  });
}
