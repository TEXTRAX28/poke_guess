import { sound } from "./audio.js";

// The controls live outside these nodes and are inserted only after playback.
export function tally(sheet, battle, rules) {
  const score = sheet.querySelector(".result-score");
  const rows = [...sheet.querySelectorAll("[data-points]")];
  const progress = sheet.querySelector(".xp-progress");
  const amount = sheet.querySelector("#xp-award");
  const levels = sheet.querySelector("#xp-levels");
  const skip = sheet.querySelector("#skip-tally");
  const data = battle.result || {};
  const oldXP = data.xpBefore || 0, xp = data.xpAwarded || 0;
  const cap = (rules.MAX_LEVEL - 1) * rules.XP_PER_LEVEL;
  let frame = 0, row = -1, tick = -1, previousLevel = data.levelBefore || 1;
  let done;
  const completed = new Promise(resolve => { done = resolve; });
  function paint(time, effects) {
    const rowCount = Math.min(rows.length, Math.floor(time / 155) + 1);
    if (rowCount !== row) {
      for (let i = 0; i < rows.length; i++) rows[i].hidden = i >= rowCount;
      const sum = rows.slice(0, rowCount).reduce((total, el) => total + Number(el.dataset.points), 0);
      score.textContent = sum + " pts";
      if (effects) sound.play("tally");
      row = rowCount;
    }
    if (!progress || time < rows.length * 155) return;
    progress.hidden = false;
    const steps = Math.min(12, Math.floor((time - rows.length * 155) / 90));
    if (steps === tick) return;
    tick = steps;
    const gained = Math.floor(xp * steps / 12), current = oldXP + gained;
    const level = Math.min(rules.MAX_LEVEL, 1 + Math.floor(current / rules.XP_PER_LEVEL));
    const bar = progress.querySelector("progress");
    bar.max = rules.XP_PER_LEVEL;
    bar.value = current >= cap ? bar.max : current % bar.max;
    amount.textContent = "XP +" + gained;
    levels.textContent = "LV " + (data.levelBefore || 1) + (level > data.levelBefore ? " → LV " + level : "") +
      (current >= cap ? " · MAX" : "");
    if (effects && gained) {
      if (level > previousLevel) sound.play("level"); else sound.play("xp");
    }
    previousLevel = level;
  }
  let finished = false;
  function finish() {
    if (finished) return;
    finished = true; cancelAnimationFrame(frame); paint(Infinity, false);
    score.textContent = battle.total + " pts";
    skip.remove();
    done();
  }
  const start = performance.now();
  function draw(now) {
    const elapsed = now - start;
    paint(elapsed, true);
    if (elapsed >= rows.length * 155 + (progress ? 1080 : 0)) finish();
    else frame = requestAnimationFrame(draw);
  }
  skip.onclick = finish;
  frame = requestAnimationFrame(draw);
  return {completed, finish};
}
