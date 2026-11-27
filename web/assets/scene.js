import { pose, paintEffect } from "./move-fx.js";
import { trainerHouse, houseIdle } from "./trainer-house.js";
import { terminalFrame, timing } from "./effect-timing.js";
import { sound } from "./audio.js";
// All positions are integer pixels in a small world. Clouds and grasses tile
// past the camera edges. The static land is painted only when the view changes.
const css = getComputedStyle(document.documentElement);
const pigment = (name) => css.getPropertyValue("--" + name).trim();
const colors = (names) => names.split(" ").map(pigment);
const daylight = colors(
  "sky mist pale haze sunlight paper cloud hill moss pine pine forest deep ink moss reed",
);
const themes = {
  home: daylight,
  easy: daylight,
  medium: colors(
    "slate sky mist pale hill haze sunlight hill pine forest moss forest deep ink moss reed",
  ),
  hard: colors(
    "ink deep dusk purple lilac coral gold purple dusk slate dusk deep ink deep purple lilac",
  ),
};
const [ink, cream, paper, reed, brick, coral, gold] = colors(
  "ink cream paper reed brick coral gold",
);
const rect = (c, x, y, w, h, color) => {
  c.fillStyle = color;
  c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
};
function noise(x, n = 0) {
  let k = Math.imul(x + 1777, 374761393) + Math.imul(n + 19, 668265263);
  k = Math.imul(k ^ (k >>> 13), 1274126177);
  return ((k ^ (k >>> 16)) >>> 0) / 4294967296;
}
const mod = (v, m) => ((v % m) + m) % m;
function surface(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
function cloud(c, x, y, size, shade, light) {
  const blocks = [
    [0, 5, 29, 3],
    [3, 3, 21, 4],
    [7, 1, 7, 4],
    [13, 0, 7, 4],
    [19, 2, 6, 4],
    [25, 4, 5, 3],
  ];
  for (const [a, b, w, h] of blocks)
    rect(c, x + a * size, y + b * size, w * size, h * size, shade);
  rect(c, x + 6 * size, y + 3 * size, 11 * size, size, light);
  rect(c, x + 14 * size, y, 6 * size, size, light);
}
function pine(c, x, y, height, base, edge, lit) {
  const w = Math.max(3, Math.floor(height * 0.4));
  rect(c, x - 1, y - 6, 3, 7, base);
  for (let j = 0; j < height - 3; j += 2) {
    const depth = j / (height - 3),
      radius = Math.floor((0.14 + 0.86 * depth) * w);
    const cut = j % 8 === 0 ? 2 : 0;
    rect(
      c,
      x - radius + cut,
      y - height + j,
      Math.max(1, 2 * radius - 2 * cut + 1),
      2,
      edge,
    );
    if (lit && radius > 2)
      rect(
        c,
        x - radius + cut,
        y - height + j,
        Math.ceil(radius * 0.75),
        1,
        lit,
      );
  }
}
function roof(c, x, y, w, h, color, light) {
  for (let i = 0; i < h; i++)
    rect(c, x + h - i, y + i, w - 2 * h + 2 * i, 1, i === 0 ? light : color);
  rect(c, x, y + h, w, 2, ink);
  for (let i = 3; i < h; i += 3)
    rect(c, x + h - i + 1, y + i, w - 2 * h + i, 1, light);
}
function house(c, x, y, w, h, p) {
  const roofH = Math.max(4, Math.floor(w / 4));
  rect(c, x + 2, y - h, w - 4, h, ink);
  rect(c, x + 3, y - h + 1, w - 6, h - 2, pigment("paper"));
  rect(c, x + w - 7, y - h + 1, 4, h - 2, pigment("reed"));
  rect(c, x + w - 7, y - h - roofH, 3, 6, p[9]);
  roof(c, x, y - h - roofH, w, roofH, pigment("brick"), pigment("coral"));
  for (let dx = 5; dx < w - 5; dx += 7) {
    rect(c, x + dx, y - h + 4, 4, 4, ink);
    rect(c, x + dx + 1, y - h + 4, 2, 2, pigment("mist"));
  }
  rect(c, x + (w >> 1) - 1, y - 5, 4, 5, ink);
}
function fence(c, x, y, posts, p) {
  rect(c, x, y - 5, (posts - 1) * 7, 2, p[9]);
  rect(c, x, y - 2, (posts - 1) * 7, 1, p[9]);
  for (let a = 0; a < posts; a++) {
    rect(c, x + a * 7, y - 7, 2, 8, ink);
    rect(c, x + a * 7, y - 7, 1, 1, p[15]);
  }
}
function tuft(c, x, y, s, variant, p, light) {
  const a = (variant % 3) - 1;
  rect(c, x, y - s, 1, s, p);
  rect(c, x - 1 + a, y - s, 1, Math.max(1, s - 2), p);
  rect(c, x - 3, y - 2, 2, 2, p);
  rect(c, x - 4 + a, y - 4, 1, 2, p);
  rect(c, x + 2, y - 3, 2, 3, p);
  rect(c, x + 4 + a, y - 5, 1, 3, p);
  if (light) rect(c, x - 1 + a, y - s, 1, 2, light);
}
const fxPalette = Object.fromEntries(
  "ink cream cyan coral gold mist moss reed forest"
    .split(" ")
    .map((k) => [k, pigment(k)]),
);
const housePalette = Object.fromEntries(
  "ink paper cream reed brick coral gold mist moss pine forest deep hill"
    .split(" ")
    .map((k) => [k, pigment(k)]),
);
function bank(c, w, h, hy, p, mode, home) {
  // Rolling foothills have stepped outlines, small summit shelves and pine silhouettes.
  for (let x = 0; x < w; x += 2) {
    const ridge = Math.round(
      9 +
        9 * Math.sin(x / 36 + 1.2) +
        4 * Math.sin(x / 13) +
        2 * Math.sin(x / 5.7),
    );
    rect(c, x, hy - 17 - ridge, 2, h, p[7]);
    const middle = Math.round(
      6 + 5 * Math.sin(x / 24 - 1) + 3 * Math.sin(x / 9),
    );
    rect(c, x, hy - 10 - middle, 2, h, p[8]);
  }
  for (let x = -5, i = 0; x < w + 9; x += 5, i++)
    pine(c, x, hy - 2, 6 + noise(i) * 11, p[9], p[8], null);
  const town = Math.round(w * (w < 180 ? 0.68 : 0.26));
  if (!home && (mode === "home" || mode === "easy")) {
    for (const [dx, dy, sw, sh] of [
      [-32, 0, 14, 6],
      [-19, 2, 20, 8],
      [-1, 0, 16, 8],
      [14, 3, 20, 9],
      [33, 3, 13, 6],
    ])
      house(c, town + dx, hy + dy, sw, sh, p);
    // The tall red-roofed tower echoes the old starter village.
    rect(c, town - 10, hy - 16, 7, 14, paper);
    rect(c, town - 9, hy - 16, 2, 14, reed);
    roof(c, town - 12, hy - 23, 11, 5, brick, coral);
    rect(c, town - 8, hy - 14, 2, 3, ink);
  } else if (!home) {
    for (let x = -3, i = 0; x < w + 12; x += 8, i++)
      pine(c, x, hy + 2, 11 + noise(i, 9) * 16, p[9], p[9], p[8]);
  }
  rect(c, 0, hy + 3, w, h, p[10]);
  rect(c, 0, hy + 4, w, 1, p[14]);
  for (let x = 0; x < w; x++) {
    const b = Math.round(4 + 3 * Math.sin(x / 22) + 2 * Math.sin(x / 9));
    rect(c, x, hy + b + 7, 1, h, p[11]);
    rect(c, x, hy + 19 + Math.round(5 * Math.sin(x / 31)), 1, h, p[12]);
  }
  // A winding lane links the settlement to the fence and dissolves into grass.
  for (let dy = 0; !home && dy < 16; dy++) {
    const lx = town + Math.round(9 * Math.sin(dy / 4) - dy * 0.85);
    rect(c, lx, hy + 3 + dy, 2 + Math.floor(dy / 3), 1, dy < 7 ? p[15] : p[14]);
    if (dy % 3 === 0) rect(c, lx + 1, hy + 3 + dy, 2, 1, p[9]);
  }
  for (let i = 0; i < w * 0.65; i++) {
    const x = noise(i, 19) * w,
      y = hy + 4 + noise(i, 8) * 13;
    rect(c, x, y, 1 + noise(i, 11) * 3, 1, noise(i, 22) > 0.5 ? p[14] : p[9]);
  }
  if (!home) fence(c, Math.floor(w * 0.06), hy + 5, w < 170 ? 4 : 7, p);
  if (!home) fence(c, Math.floor(w * 0.78), hy + 7, w < 170 ? 4 : 8, p);
  for (let y = hy + 25; y < h; y += 6)
    for (let x = -4, i = 0; x < w + 6; x += 8, i++) {
      const px = x + noise(i, y) * 6,
        py = y + noise(i + 2, y) * 4;
      if (noise(i, y) > 0.38)
        tuft(
          c,
          Math.round(px),
          Math.round(py),
          Math.round(2 + noise(i + 4, y) * 4),
          i,
          p[13],
          noise(i, y) > 0.68 ? p[11] : null,
        );
    }
  // Crops of larger leaves frame the foreground; keep the middle clear for controls.
  for (let side = 0; side < 2; side++)
    for (let j = 0; j < Math.min(w * 0.19, 42); j += 2) {
      const x = side ? w - 1 - j : j,
        foot = h - Math.round(noise(j, 77) * 4);
      const size =
        Math.round((1 - j / Math.min(w * 0.19, 42)) * (8 + noise(j, 67) * 14)) +
        3;
      for (let k = 0; k < size; k++) {
        const bend = Math.floor((k * k) / (size * 3)) * (side ? -1 : 1);
        rect(
          c,
          x + bend,
          foot - k,
          Math.max(1, Math.ceil((size - k) / 5)),
          1,
          k > size * 0.8 ? p[11] : p[13],
        );
      }
    }
  if (home) trainerHouse(c, w, h, hy, housePalette);
}
const sprites = new Map();
const isBattle = phase => ["intro", "battle", "terminal"].includes(phase);
function getSprite(id, pose, ready) {
  if (!id) return null;
  const key = pose + "/" + id;
  if (!sprites.has(key)) {
    sprites.set(key, null);
    const image = new Image();
    image.onload = () => {
      const bmp = surface(image.width, image.height),
        g = bmp.getContext("2d");
      g.drawImage(image, 0, 0);
      const rgba = g.getImageData(0, 0, bmp.width, bmp.height).data;
      let x0 = bmp.width,
        y0 = bmp.height,
        x1 = 0,
        y1 = 0;
      for (let y = 0; y < bmp.height; y++)
        for (let x = 0; x < bmp.width; x++)
          if (rgba[(y * bmp.width + x) * 4 + 3]) {
            x0 = Math.min(x0, x);
            x1 = Math.max(x1, x);
            y0 = Math.min(y0, y);
            y1 = Math.max(y1, y);
          }
      const white = surface(bmp.width, bmp.height),
        whiteCtx = white.getContext("2d");
      whiteCtx.drawImage(image, 0, 0);
      whiteCtx.globalCompositeOperation = "source-in";
      whiteCtx.fillStyle = cream;
      whiteCtx.fillRect(0, 0, bmp.width, bmp.height);
      const trail = surface(bmp.width, bmp.height),
        trailCtx = trail.getContext("2d");
      const pixels = g.getImageData(0, 0, bmp.width, bmp.height);
      for (let yy = 0; yy < bmp.height; yy++)
        for (let xx = yy % 2; xx < bmp.width; xx += 2)
          pixels.data[(yy * bmp.width + xx) * 4 + 3] = 0;
      trailCtx.putImageData(pixels, 0, 0);
      sprites.set(key, {
        image,
        white,
        trail,
        x0,
        y0,
        w: x1 - x0 + 1,
        h: y1 - y0 + 1,
      });
      ready();
    };
    image.src = "/assets/sprites/" + key + ".png";
  }
  return sprites.get(key);
}
function platform(c, x, y, r, p) {
  for (let j = -4; j <= 3; j++) {
    const width = r * (1 - Math.abs(j + 0.5) / 6);
    rect(
      c,
      x - width,
      y + j,
      width * 2,
      1,
      j >= 2 ? p[9] : j === -4 ? p[15] : p[14],
    );
  }
  rect(c, x - r * 0.45, y + 1, r * 0.6, 1, p[10]);
}
export class Field {
  constructor(canvas) {
    this.canvas = canvas;
    this.mode = "home";
    this.partnerView = "back";
    this.partner = 0;
    this.opponent = 0;
    this.phase = "home";
    this.effect = null;
    this.ending = null;
    this.finished = null;
    this.effectTimer = 0;
    this.isDanger = false;
    this.tick = 0;
    this.frame = 0;
    this.last = 0;
    this.boxY = null;
    this.hud = [];
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(canvas.parentElement);
    document.addEventListener("visibilitychange", () => this.refreshMotion());
    window.addEventListener("orientationchange", () => this.fit());
    this.fit();
  }
  fit() {
    const box = this.canvas.parentElement.getBoundingClientRect();
    this.scale = Math.max(2, Math.round(box.height / 210));
    if (this.phase === "partner") {
      const slotWidth = box.width <= 950 ? box.width - 52 : 412;
      this.scale = Math.max(
        Math.ceil(box.height / 270),
        Math.min(this.scale, Math.max(2, Math.floor(slotWidth / 96))),
      );
    }
    this.w = Math.ceil(box.width / this.scale);
    this.h = Math.ceil(box.height / this.scale);
    if (!this.w || !this.h) return;
    const root = document.documentElement.style;
    root.setProperty("--s", this.scale + "px");
    const word = Math.max(
      32,
      Math.floor(
        Math.min((box.width * 0.89) / 4.7, box.height * 0.13, 144) / 16,
      ) * 16,
    );
    root.setProperty("--title-band", word * 1.5 + "px");
    root.setProperty("--logo-scale", String(Math.max(1, Math.floor(
      Math.min(box.width - 24, box.height * 0.78, 800) / 104
    ))));
    // Keep the scenery on its pixel grid while letting each battle actor use
    // the largest whole number of screen pixels that fits its own lane.
    this.density = isBattle(this.phase) ? this.scale : 1;
    this.canvas.width = this.w * this.density;
    this.canvas.height = this.h * this.density;
    this.canvas.style.width = this.w * this.scale + "px";
    this.canvas.style.height = this.h * this.scale + "px";
    this.build();
    this.refreshMotion();
  }
  set(mode, phase, partner, opponent) {
    const change = this.mode !== mode || this.phase !== phase;
    const refit = (this.phase === "partner") !== (phase === "partner") ||
      isBattle(this.phase) !== isBattle(phase);
    this.mode = mode;
    this.phase = phase;
    this.partner = partner;
    this.opponent = opponent;
    if (refit) this.fit();
    else if (change) this.build();
    this.draw();
  }
  build() {
    const { w, h } = this,
      p = themes[this.mode] || themes.home;
    const fighting = ["intro", "battle", "terminal", "result"].includes(this.phase);
    this.horizon = Math.round(
      fighting
        ? Math.max(
            12,
            (this.boxY == null ? h * 0.67 : this.boxY / this.scale) * 0.44,
          )
        : h * (this.phase === "home" ? 0.455 : 0.565),
    );
    this.sky = surface(w, h);
    const sky = this.sky.getContext("2d");
    for (let i = 0; i < 7; i++) {
      const y = Math.floor((this.horizon * i) / 7),
        end = Math.ceil((this.horizon * (i + 1)) / 7);
      rect(sky, 0, y, w, end - y + 1, p[i]);
      if (i) for (let x = 0; x < w; x += 2) rect(sky, x, y, 1, 1, p[i - 1]);
    }
    this.land = surface(w, h);
    bank(
      this.land.getContext("2d"),
      w,
      h,
      this.horizon,
      p,
      this.mode,
      this.phase === "home",
    );
  }
  refreshMotion() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    if (document.hidden) return;
    const loop = (stamp) => {
      if (stamp - this.last >= 1000 / 12 - 1) {
        this.last = stamp;
        this.tick++;
        this.draw();
      } else if (
        this.effect &&
        Math.floor((stamp - this.effect.start) / 80) !==
          Number(this.canvas.dataset.beat)
      ) {
        this.draw();
      }
      this.frame = requestAnimationFrame(loop);
    };
    this.last = 0;
    this.frame = requestAnimationFrame(loop);
  }
  play(hit, points, move, finished) {
    clearTimeout(this.effectTimer);
    this.ending = null;
    this.finished = finished;
    this.effect = {
      hit,
      points,
      move: move || "gesture",
      start: performance.now(),
    };
    this.draw();
    this.effectTimer = window.setTimeout(() => this.settle(), timing.attack.duration);
  }
  danger(active) {
    this.isDanger = Boolean(active);
    this.draw();
  }
  terminal(kind, finished) {
    clearTimeout(this.effectTimer);
    this.effect = null;
    this.isDanger = false;
    this.ending = { kind, start: performance.now(), fanfare: false };
    this.finished = finished;
    this.canvas.dataset.terminal = kind;
    sound.scene("silent"); sound.play(kind);
    this.draw();
    this.effectTimer = window.setTimeout(() => this.settle(), timing[kind].duration);
  }
  settle() {
    clearTimeout(this.effectTimer);
    const done = this.finished;
    this.finished = null;
    if (this.ending?.kind === "ko" && !this.ending.fanfare) sound.play("victory");
    this.effect = null;
    this.ending = null;
    delete this.canvas.dataset.terminal;
    delete this.canvas.dataset.terminalPhase;
    this.draw();
    done?.();
  }
  draw() {
    if (!this.sky) return;
    const { w, h, horizon: y } = this,
      p = themes[this.mode] || themes.home;
    const c = this.canvas.getContext("2d");
    c.setTransform(this.density, 0, 0, this.density, 0, 0);
    c.imageSmoothingEnabled = false;
    const t = this.tick;
    c.drawImage(this.sky, 0, 0);
    for (let layer = 0; layer < 2; layer++) {
      const spacing = layer ? 138 : 96,
        shift = Math.floor(t / (layer ? 2 : 5));
      for (let i = -1; i <= Math.ceil(w / spacing) + 1; i++) {
        const x = i * spacing + mod(shift + layer * 47, spacing) - 35;
        cloud(
          c,
          x,
          Math.floor(y * (layer ? 0.27 : 0.13)),
          layer ? 2 : 1,
          this.mode === "hard" ? p[4] : p[3],
          this.mode === "hard" ? p[5] : p[6],
        );
      }
    }
    for (let row = 0; row < y; row += 2)
      rect(c, 0, row, w, 1, "rgba(55,88,88,.035)");
    c.drawImage(this.land, 0, 0);
    if (this.phase === "home") houseIdle(c, w, y, t, housePalette);
    const flagX = Math.round(w * (w < 170 ? 0.2 : 0.16));
    if (this.phase !== "home") {
      rect(c, flagX, y - 12, 1, 15, ink);
      rect(c, flagX + 1, y - 12, 6, 3, coral);
      rect(c, flagX + 6, y - 12 + (Math.floor(t / 5) % 2), 3, 2, gold);
    }
    for (let i = -1; i < w / 7 + 1; i++) {
      const x = i * 7,
        py = y + 9 + Math.round(noise(i, 3) * 7);
      if (
        this.phase === "home" &&
        Math.abs(x - w * (w < 180 ? 0.7 : 0.53) + 10) < 32
      )
        continue;
      const rustle = mod(i * 17 - Math.floor(t / 28), 43) < 3;
      tuft(
        c,
        x,
        py,
        rustle ? 5 : 3,
        Math.floor(t / (rustle ? 2 : 6)) + i,
        p[11],
        p[14],
      );
    }
    const e = this.effect,
      age = e ? performance.now() - e.start : 0;
    const beat = e ? Math.min(14, Math.floor(age / 80)) : 0;
    const movePose = pose(e?.move, beat, e?.hit, e?.points >= 75);
    if (e) {
      this.canvas.dataset.move = e.move;
      this.canvas.dataset.beat = String(beat);
    } else {
      delete this.canvas.dataset.move;
      delete this.canvas.dataset.beat;
    }
    if (!isBattle(this.phase)) return;
    const ground = Math.min(h - 8, this.boxY == null ? h * 0.66 : this.boxY / this.scale);
    const lane = (sprite, near) => {
      const margin = 3, left = w * (near ? 0.02 : 0.51), right = w * (near ? 0.49 : 0.98);
      const x = Math.round((left + right) / 2);
      const ceiling = Math.max(margin, ...this.hud.filter(r =>
        r.right > left * this.scale && r.left < right * this.scale
      ).map(r => r.bottom / this.scale + margin));
      const floor = ground - (near ? 5 : 9);
      const k = Math.max(1, Math.min(this.scale,
        Math.floor((right - left - margin * 2) * this.scale / (sprite?.w || 40)),
        Math.floor((floor - ceiling - 2) * this.scale / (sprite?.h || 40))));
      const ratio = k / this.scale;
      const height = (sprite?.h || 40) * ratio;
      return {x, y: near ? floor : Math.min(floor, Math.max(ceiling + height + 1, ground * .62)), ratio, height};
    };
    const foe = getSprite(this.opponent, "front", () => this.draw());
    const player = getSprite(this.partner, this.partnerView, () => this.draw());
    const far = lane(foe, false), near = lane(player, true);
    const draw = (
      s,
      spot,
      alpha = true,
      shift = 0,
      drop = 0,
      variant = "image",
      portion = 1,
      turned = false,
    ) => {
      if (!s || !alpha) return;
      const width = s.w * spot.ratio;
      const snap = value => Math.round(value * this.scale) / this.scale;
      const x = snap(spot.x - width / 2 + shift);
      const top = snap(spot.y - spot.height + drop - (t % 18 >= 9 ? 1 : 0));
      const rows = Math.ceil(s.h * portion);
      if (!rows) return;
      c.save();
      if (turned) { c.translate(x * 2 + width, 0); c.scale(-1, 1); }
      c.drawImage(s[variant], s.x0, s.y0, s.w, rows, x, top, width, rows * spot.ratio);
      c.restore();
    };
    const {x:fx, y:enemyY} = far, {x:px, y:playerY} = near;
    if (this.opponent) platform(c, fx, enemyY + 1, Math.min(32, w * 0.2), p);
    platform(c, px, playerY + 1, Math.min(40, w * 0.25), p);
    const elapsed = this.ending ? performance.now() - this.ending.start : 0;
    const end = this.ending && terminalFrame(this.ending.kind, elapsed);
    if (end) this.canvas.dataset.terminalPhase = end.phase;
    if (this.ending?.kind === "ko" && !this.ending.fanfare && end.phase === "celebrate") {
      this.ending.fanfare = true; sound.play("victory");
    }
    c.save();
    const [shakeOn, shakeOff] = timing.attack.shakes;
    if (e?.hit && e.points >= 75 && age >= shakeOn[0] && age < shakeOff[0])
      c.translate(e.points === 100 ? 2 : 1, 0);
    const actorY = playerY - near.height / 2;
    if (e && movePose.trails)
      for (let i = 1; i <= Math.min(3, movePose.trails); i++) {
        draw(
          player,
          near,
          true,
          movePose.dx - i * 4,
          movePose.dy + i,
          "trail",
        );
      }
    draw(
      foe,
      far,
      Boolean(this.opponent),
      end ? Math.round(end.travel * (w - fx + (foe?.w || 36))) : movePose.recoil,
      end ? end.drop : movePose.lift,
      (end?.flash || movePose.flash) ? "white" : "image",
      end ? end.remaining : 1,
      end ? end.turn : false,
    );
    draw(
      player,
      near,
      true,
      movePose.dx,
      (end?.hop || 0) + movePose.dy,
      movePose.counter && beat === 9 ? "white" : "image",
    );
    if (e) {
      paintEffect(
        c,
        movePose,
        fx +
          (e.hit
            ? movePose.effect === "impact"
              ? -Math.round((foe?.w || 24) * far.ratio * 0.36)
              : 0
            : -7),
        enemyY - far.height / 2,
        px + movePose.dx,
        actorY + movePose.dy,
        fxPalette,
      );
      if (movePose.counter && beat === 9)
        paintEffect(
          c,
          { effect: "impact", stage: 1 },
          px,
          actorY,
          px,
          actorY,
          fxPalette,
        );
      if (e.hit && e.points === 100 && beat >= 8 && beat <= 10)
        for (let j = 0; j < 8; j++) {
          const a = (j * Math.PI) / 4,
            r = 9 + (beat - 8) * 3;
          rect(
            c,
            fx + Math.cos(a) * r,
            enemyY - far.height / 2 + Math.sin(a) * r,
            2,
            2,
            j % 2 ? cream : gold,
          );
        }
    }
    if (end?.phase === "celebrate") {
      const progress = (elapsed - 1200) / 1000;
      for (let j = 0; j < 12; j++) {
        const angle = j * Math.PI / 6, radius = 5 + Math.floor(progress * 30);
        rect(c, fx + radius * Math.cos(angle), enemyY - 12 + radius * Math.sin(angle), 2, 1, j % 2 ? gold : cream);
      }
      for (let j = 0; j < 18; j++)
        rect(c, px - 27 + (j * 13) % 54, playerY - 48 + ((progress * 23 + j * 7) % 42),
          2, 2, [cream, reed, fxPalette.cyan, p[9], gold][j % 5]);
    }
    if (end?.phase === "run" || end?.phase === "dust") {
      for (let i = 0; i < 10; i++)
        rect(c, fx - 12 + ((elapsed / 32 + i * 7) % 46), enemyY - 2 - ((elapsed / 120 + i) % 4),
          2 + i % 3, 2, i % 2 ? p[15] : p[9]);
    }
    c.restore();
    if (this.isDanger && this.phase === "battle") {
      for (let row = 0; row < h; row += 4) {
        const width = Math.floor(3 + 6 * Math.abs(row / h - 0.5));
        for (let x = row % 8 ? 2 : 0; x < width; x += 3) {
          rect(c, x, row, 2, 2, ink); rect(c, w - 2 - x, row, 2, 2, ink);
        }
      }
    }
  }
}
