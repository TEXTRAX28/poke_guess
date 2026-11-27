// One tick is 80 ms. Each tuple is [partner x, partner y, recoil, flash, effect, stage].
// Reusable effect primitives are painted with native grid rectangles, without interpolation.
/** @typedef {[number,number,number,boolean,string,number]} Step */
/** @type {Step} */
const idle = [0, 0, 0, false, "", 0];
/** @returns {Step} */
const frame = (dx, dy, fx = "", stage = 0, recoil = 0, flash = false) => [
  dx,
  dy,
  recoil,
  flash,
  fx,
  stage,
];
/** @type {Record<string,Step[]>} */
export const timelines = {
  tackle: [
    idle,
    frame(2, -1),
    frame(4, -2),
    frame(6, -3, "impact", 1, 2, true),
    frame(6, -3, "impact", 2, 3, true),
    frame(3, -1),
    idle,
  ],
  scratch: [
    idle,
    frame(2, -1),
    frame(3, -2, "claw", 1),
    frame(3, -2, "claw", 2, 1, true),
    frame(3, -2, "claw", 3),
    frame(2, -1, "claw", 3, 0, true),
    frame(1, 0, "claw", 3),
    frame(0, 0, "claw", 4),
    idle,
  ],
  slash: [
    idle,
    frame(2, -1),
    frame(4, -2, "sweep", 1),
    frame(5, -2, "sweep", 2, 1),
    frame(5, -3, "sweep", 3, 3, true),
    frame(2, -1, "sweep", 4, 2, true),
    frame(0, 0, "sweep", 4),
    idle,
  ],
  "quick-attack": [
    idle,
    frame(3, -1, "speed", 1),
    frame(7, -2, "speed", 2),
    frame(13, -4, "speed", 3),
    frame(19, -6, "speed", 3, 2, true),
    frame(19, -6, "impact", 1, 2, true),
    idle,
  ],
  ember: [
    idle,
    frame(1, -1, "spark", 1),
    frame(2, -2, "spark", 2),
    frame(2, -2, "spark", 3),
    frame(1, 0, "spark", 4, 2, true),
    idle,
  ],
  "water-gun": [
    idle,
    frame(-1, 1, "stream", 1),
    frame(-1, 1, "stream", 2),
    frame(0, 0, "stream", 3),
    frame(0, 0, "stream", 4, 2, true),
    idle,
  ],
  "thunder-shock": [
    idle,
    frame(0, -2, "bolt", 1),
    frame(0, -1, "bolt", 2),
    frame(0, -2, "bolt", 3, 1, true),
    frame(0, 0, "bolt", 4, 1, true),
    idle,
  ],
  "vine-whip": [
    idle,
    frame(1, -1, "vine", 1),
    frame(2, -1, "vine", 2),
    frame(3, -2, "vine", 3, 2, true),
    frame(1, 0, "vine", 2),
    idle,
  ],
  gesture: [
    idle,
    frame(1, -1),
    frame(2, -2),
    frame(0, 0, "impact", 1, 0, true),
    idle,
  ],
};
export function pose(key, tick, hit, hadTarget, rare = false) {
  const series = timelines[key] || timelines.gesture;
  const [dx, dy, recoil, flash, effect, stage] = series[tick] || idle;
  const dodge = !hit && hadTarget && tick >= 3 && tick <= 4;
  const counter = !hit && hadTarget && tick >= 8 && tick <= 10;
  return {
    dx,
    dy,
    recoil: hadTarget ? (hit ? recoil : dodge ? 5 : counter ? -4 : 0) : 0,
    lift: dodge ? -2 : counter ? 1 : 0,
    flash: hit && hadTarget && flash,
    effect:
      (hadTarget && (hit || effect !== "impact")) || effect === "speed"
        ? effect
        : "",
    stage,
    rare,
    dodge,
    counter,
    trails: effect === "speed" ? stage : 0,
  };
}
export function paintEffect(c, pose, x, y, px, py, p) {
  const { effect, stage, rare } = pose;
  x = Math.round(x);
  y = Math.round(y);
  px = Math.round(px);
  py = Math.round(py);
  const sq = (a, b, w, h, color) => {
    c.fillStyle = color;
    c.fillRect(a, b, w, h);
  };
  function line(x0, y0, x1, y1, thick, color) {
    const span = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let j = 0; j <= span; j++)
      sq(
        Math.round(x0 + ((x1 - x0) * j) / span),
        Math.round(y0 + ((y1 - y0) * j) / span),
        thick,
        thick,
        color,
      );
  }
  if (effect === "impact") {
    for (const [a, b] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      const xx = x + a * (3 + stage),
        yy = y + b * (3 + stage);
      sq(xx - 1, yy - 1, 4, 4, p.ink);
      sq(xx, yy, 2, 2, p.cream);
    }
  } else if (effect === "claw") {
    for (let i = 0; i < Math.min(stage, 3); i++) {
      const sx = x - 11 + i * 5 + (stage === 4 ? 9 : 0),
        sy = y - 9 + (stage === 4 ? 9 : 0),
        ex = x + 5 + i * 5,
        ey = y + 7;
      line(sx - 1, sy, ex - 1, ey, 3, p.ink);
      line(sx, sy, ex, ey, 1, p.cream);
    }
  } else if (effect === "sweep") {
    const length = Math.min(stage, 3) * 9;
    line(x - 13, y + 12, x - 13 + length, y + 12 - length, 3, p.cyan);
    line(x - 13, y + 12, x - 13 + length, y + 12 - length, 1, p.cream);
    if (rare && stage >= 3) {
      line(x - 9, y - 10, x + 10, y + 9, 3, p.cyan);
      line(x - 9, y - 10, x + 10, y + 9, 1, p.cream);
    }
  } else if (["spark", "stream", "bolt", "vine"].includes(effect)) {
    const ex = Math.round(px + ((x - px) * Math.min(stage, 3)) / 3),
      ey = Math.round(py + ((y - py) * Math.min(stage, 3)) / 3);
    if (effect === "spark") {
      sq(ex - 1, ey - 3, 3, 4, p.coral);
      sq(ex, ey - 1, 2, 2, p.gold);
      sq(ex - 3, ey + 1, 1, 1, p.coral);
    }
    if (effect === "stream") {
      line(px + 4, py, ex, ey, 2, p.mist);
      sq(ex, ey - 2, 2, 2, p.cream);
      sq(ex + 3, ey + 1, 2, 1, p.cyan);
    }
    if (effect === "bolt") {
      const mid = Math.round((ex + px) / 2),
        my = Math.round((ey + py) / 2);
      line(px, py, mid, my - 3, 1, p.gold);
      line(mid, my - 3, mid - 3, my + 3, 1, p.cream);
      line(mid - 3, my + 3, ex, ey, 2, p.gold);
    }
    if (effect === "vine") {
      const mid = Math.round((ex + px) / 2),
        my = Math.round((ey + py) / 2) - 6;
      line(px, py, mid, my, 2, p.forest);
      line(mid, my, ex, ey, 2, p.moss);
      sq(ex - 1, ey - 2, 3, 2, p.reed);
    }
  } else if (effect === "speed") {
    for (let i = 0; i < 3; i++)
      sq(px - 12 + i * 3, py + i * 3, 5 + stage * 2 - i, 1, p.cream);
  }
}
