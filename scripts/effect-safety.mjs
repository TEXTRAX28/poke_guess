import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { evolutionFrame, EVOLUTION_SWAP_MAX_HZ, petTiming, terminalFrame, timing } from "../web/assets/effect-timing.js";
import { pose, timelines } from "../web/assets/move-fx.js";

function checkFlashes(times, max = 3) {
  for (const first of times) {
    const window = times.filter(at => at >= first && at < first + 1000);
    assert.ok(window.length <= max, `Flash rate at ${first} ms: ${window}`);
  }
}
function edges(values) {
  return values.flatMap(([at, value], i) => value && !values[i - 1]?.[1] ? [at] : []);
}
for (const effect of Object.values(timing)) {
  checkFlashes(effect.flashes.map(([start]) => start));
  if (!effect.shakes.length) continue;
  assert.ok(effect.shakes.at(-1)[0] - effect.shakes[0][0] <= 400);
  for (const [i, [at, pixels]] of effect.shakes.entries()) {
    assert.ok(Math.abs(pixels) <= 3);
    if (i) assert.ok(at - effect.shakes[i - 1][0] >= 1000 / 6);
  }
}
for (const key of Object.keys(timelines)) {
  const hits = [], counters = [];
  for (let tick = 0; tick < 15; tick++) {
    hits.push([tick * 80, pose(key, tick, true, true, true).flash]);
    counters.push([tick * 80, pose(key, tick, false, true).counter && tick === 9]);
  }
  const knockout = timing.ko.flashes.map(([at]) => timing.attack.duration + at);
  checkFlashes([...edges(hits), ...knockout]);
  checkFlashes([...edges(hits).filter(at => at < 360), ...timing.ko.flashes.map(([at]) => 360 + at)]);
  checkFlashes(edges(counters));
}
const seen = new Set(), swaps = [];
let previousForm = 0;
for (let ms = 0; ms < timing.evolution.duration; ms += 10) {
  const frame = evolutionFrame(ms);
  seen.add(frame.phase);
  if (frame.form !== previousForm) swaps.push(ms);
  previousForm = frame.form;
}
assert.deepEqual([...seen], ["intro", "orbs", "morph", "reveal", "arrival"]);
assert.equal(swaps.length, 5);
checkFlashes(swaps, Math.min(3, EVOLUTION_SWAP_MAX_HZ));
assert.ok(swaps.slice(1).every((at, i) => at - swaps[i] === 500));
assert.equal(evolutionFrame(5050).bands, 0);
assert.equal(evolutionFrame(5880).bands, 4);
assert.ok(timing.evolution.duration >= 6000 && timing.evolution.duration <= 8000);
assert.deepEqual([100, 640, 1600].map(t => terminalFrame("ko", t).phase), ["impact", "faint", "celebrate"]);
assert.deepEqual([100, 720, 1500].map(t => terminalFrame("loss", t).phase), ["turn", "run", "dust"]);
const css = readFileSync(new URL("../web/assets/effects.css", import.meta.url), "utf8");
const periods = [...css.matchAll(/animation:\s*hp-danger\s+([\d.]+)s/g)].map(m => Number(m[1]) * 1000);
assert.deepEqual(periods, [1000, 500]);
for (const period of periods) checkFlashes(Array.from({ length: 10 }, (_, i) => i * period));
const layout = readFileSync(new URL("../web/assets/battle.css", import.meta.url), "utf8");
const blink = layout.split("@keyframes pet-blink {")[1].split("@keyframes")[0];
const dips = [...blink.matchAll(/([\d.]+)%\s*\{\s*opacity:\s*([\d.]+)/g)]
  .filter(m => Number(m[2]) < 1).map(m => petTiming.duration * Number(m[1]) / 100);
assert.equal(dips.length, 1);
checkFlashes(Array.from({ length: 8 }, (_, i) => dips.map(at => at + petTiming.blinkCooldown * i)).flat());
console.log("Validated every move, two terminal sequences, input shake, and five evolution swaps at 2 Hz.");
