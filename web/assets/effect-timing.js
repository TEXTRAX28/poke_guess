export const EVOLUTION_SWAP_MAX_HZ = 3;
export const petTiming = { duration: 520, blinkCooldown: 600 };
const swapInterval = Math.max(500, Math.ceil(1000 / EVOLUTION_SWAP_MAX_HZ));
export const timing = {
  ko: { duration: 2200, flashes: [[90, 180]], shakes: [] },
  loss: { duration: 1600, flashes: [], shakes: [] },
  evolution: { duration: 6750, morphAt: 2100, holdAt: 4600, revealAt: 5100, arrivalAt: 6150,
    flashes: [], shakes: [], swapInterval },
  attack: { duration: 1120, flashes: [], shakes: [[640, 2], [820, 0]] },
  wrong: { duration: 360, flashes: [], shakes: [[0, -1], [180, 1], [360, 0]] },
};
export function shakeWrong(input) {
  const pixel = parseInt(getComputedStyle(input).getPropertyValue("--ui-px"), 10) || 1;
  for (const active of input.getAnimations()) if (active.id === "wrong-try") active.cancel();
  const frames = timing.wrong.shakes.map(([ms, shift]) => ({
    offset: ms / timing.wrong.duration, transform: "translateX(" + shift * pixel + "px)",
    easing: "steps(1, end)",
  }));
  input.animate(frames, { duration: timing.wrong.duration, id: "wrong-try" });
}
export function terminalFrame(kind, ms) {
  if (kind === "loss") {
    const progress = Math.max(0, Math.min(1, (ms - 300) / 850));
    return { phase: ms < 300 ? "turn" : ms < 1150 ? "run" : "dust", flash: false,
      remaining: ms < 1150 ? 1 : 0, travel: progress, turn: ms >= 120,
      drop: -[0, 2, 4, 2][Math.floor(ms / 90) % 4] * Number(ms >= 300), hop: 0 };
  }
  const sinking = Math.max(0, Math.min(1, (ms - 380) / 780));
  const victory = ms - 1250;
  return { phase: ms < 380 ? "impact" : ms < 1200 ? "faint" : "celebrate",
    flash: timing.ko.flashes.some(([from, to]) => ms >= from && ms < to),
    remaining: 1 - Math.floor(sinking * 12) / 12, travel: 0, turn: false, drop: Math.floor(sinking * 11),
    hop: victory >= 0 && victory < 760 ? -[0, 2, 5, 3, 0][Math.floor(victory / 76) % 5] : 0 };
}
export function evolutionFrame(ms) {
  const t = timing.evolution;
  if (ms < 850) return { phase: "intro", form: 0, swap: -1, bands: 0 };
  if (ms < t.morphAt) return { phase: "orbs", form: 0, swap: -1, bands: 0 };
  if (ms < t.holdAt) {
    const swap = Math.floor((ms - t.morphAt) / t.swapInterval);
    return { phase: "morph", form: (swap + 1) % 2, swap, bands: 0 };
  }
  if (ms < t.arrivalAt) return { phase: "reveal", form: 1, swap: -1,
    bands: ms < t.revealAt ? 0 : Math.min(4, 1 + Math.floor((ms - t.revealAt) / 240)) };
  return { phase: "arrival", form: 1, swap: -1, bands: 4 };
}
