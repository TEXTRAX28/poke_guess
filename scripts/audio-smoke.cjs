const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_CORE || "playwright-core");
const root = path.resolve(__dirname, "..", "web");
async function run() {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.POKEGUESS_CHROME ||
    (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : undefined) });
  try {
    const page = await browser.newPage({hasTouch: true});
    await page.route("http://127.0.0.1:18443/**", async route => {
      const pathname = new URL(route.request().url()).pathname;
      if (pathname === "/") return route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Audio verification</title>" });
      const relative = pathname.slice(1);
      if (/^assets\/(audio|scene|effect-timing|move-fx|trainer-house|companion|battle-client|icons|front|trainer|unicode-ranges)\.js$/.test(relative))
        return route.fulfill({ path: path.join(root, relative), contentType: "text/javascript" });
      if (relative === "assets/sprites/bounds.json") return route.fulfill({path: path.join(root, relative), contentType: "application/json"});
      if (/^assets\/sprites\/(back|front)\/(4|133)\.png$/.test(relative))
        return route.fulfill({ path: path.join(root, relative), contentType: "image/png" });
      return route.abort();
    });
    await page.goto("http://127.0.0.1:18443/");
    const {readings, switchMatrix} = await page.evaluate(async () => {
      const { Instrument } = await import("/assets/audio.js");
      const entries = [];
      const rate = 22050;
      async function measure(label, seconds, schedule) {
        const context = new OfflineAudioContext(1, Math.ceil(rate * seconds), rate), bank = new Instrument(context);
        schedule(bank);
        const result = (await context.startRendering()).getChannelData(0);
        let peak = 0, energy = 0;
        for (const value of result) { peak = Math.max(peak, Math.abs(value)); energy += value * value; }
        entries.push({ label, peak, rms: Math.sqrt(energy / result.length) });
      }
      for (const [label, name, bpm, hits, hp, secondsLeft] of [
        ["home", "home", 126, 0, 4, 25], ["battle opening", "battle", 160, 0, 4, 25],
        ["battle lead", "battle", 160, 2, 2, 10], ["battle danger", "battle", 160, 3, 1, 4],
        ["result", "result", 96, 0, 4, 25],
      ]) {
        const tick = 60 / bpm / 4;
        await measure(label, tick * 64 + 0.5, bank => {
          for (let i = 0; i < 64; i++) bank.step(name, i, 0.02 + i * tick, bank.music, { hits, hp, secondsLeft });
        });
      }
      const cues = [["evolution", "", 7], ["arrival", "", 3.3], ["victory", "", 5.4], ["loss", "", 2.3], ["encounter", "", 1.8]];
      for (const which of ["button","menu-open","menu-close","tally","xp","level","wrong","miss","ko","evolution-step"]) cues.push([which, "", 0.8]);
      for (const tier of ["Common","Uncommon","Rare","Very Rare","Legendary"]) cues.push(["hit", tier, 0.65]);
      for (const move of ["tackle","scratch","slash","quick-attack","ember","water-gun","vine-whip","thunder-shock","gesture"]) cues.push(["move", move, 0.55]);
      for (const [cue, detail, duration] of cues)
        await measure([cue, detail].filter(Boolean).join(" "), duration, bank => bank.cue(cue, detail, 0.02));
      const readings = entries.slice();
      const switchMatrix = [];
      for (const music of [false, true]) for (const fx of [false, true]) {
        for (const cue of ["victory", "loss", "encounter", "evolution", "arrival", "ko", "wrong", "move", "evolution-step"]) {
          await measure(cue, 0.9, bank => {
            bank.configure({ music, fx, muted: false });
            bank.cue(cue, cue === "move" ? "scratch" : 0, 0.20);
          });
          switchMatrix.push({music, fx, cue, peak: entries.at(-1).peak});
        }
      }
      return {readings, switchMatrix};
    });
    for (const row of readings) {
      assert.ok(row.rms > 0.0003 && row.peak < 1 && Number.isFinite(row.rms), JSON.stringify(row));
      console.log(`${row.label.padEnd(23)} peak ${row.peak.toFixed(4)}   RMS ${row.rms.toFixed(5)}`);
    }
    assert.notEqual(readings[1].rms, readings[2].rms);
    console.log(`Rendered ${readings.length} music/cue checks with Chromium OfflineAudioContext.`);
    for (const row of switchMatrix) {
      const music = ["encounter", "victory", "loss", "evolution", "arrival"].includes(row.cue);
      const expected = music ? row.music : row.fx;
      assert.equal(row.peak > 0.001, expected, JSON.stringify(row));
    }
    console.log("All 36 independent Music/FX switch combinations matched their audible output bus.");
    const phases = await page.evaluate(async () => {
      const { Field } = await import("/assets/scene.js");
      const host = document.createElement("div"), canvas = document.createElement("canvas");
      host.style.width = "640px"; host.style.height = "420px"; host.append(canvas); document.body.append(host);
      for (const color of ["ink","cream","paper","sky","mist","pale","haze","sunlight","cloud","hill","moss","pine",
        "forest","deep","reed","brick","coral","gold","slate","dusk","purple","lilac","cyan"])
        document.documentElement.style.setProperty("--" + color, color === "ink" ? "#18202c" : "#96a384");
      const field = new Field(canvas);
      field.set("easy", "terminal", 4, 133);
      await Promise.all(["back/4", "front/133"].map(async id => {
        const image = new Image(); image.src = "/assets/sprites/" + id + ".png"; await image.decode();
      }));
      const recorded = {};
      for (const kind of ["ko", "loss"]) {
        const frames = new Map();
        await new Promise(resolve => {
          field.terminal(kind, () => { resolve(undefined); });
          const sample = () => {
            if (!canvas.dataset.terminalPhase) return;
            const phase = canvas.dataset.terminalPhase;
            if (!frames.has(phase)) frames.set(phase, canvas.toDataURL("image/png"));
            requestAnimationFrame(sample);
          };
          sample();
        });
        if (new Set(frames.values()).size !== frames.size) throw Error("Repeated terminal frame in " + kind);
        recorded[kind] = [...frames.keys()];
      }
      let calls = 0;
      field.terminal("ko", () => calls++); field.settle(); field.settle();
      if (calls !== 1 || canvas.dataset.terminal) throw Error("Terminal skip did not settle exactly once");
      return recorded;
    });
    assert.deepEqual(phases.ko, ["impact", "faint", "celebrate"]);
    assert.deepEqual(phases.loss, ["turn", "run", "dust"]);
    console.log("Distinct KO and escape frames rendered in the game canvas, with one completion callback on skip.");
    await page.evaluate(async () => {
      const {companionMarkup, installCompanion} = await import("/assets/companion.js");
      const bounds = await fetch("/assets/sprites/bounds.json").then(r => r.json());
      document.body.innerHTML = '<main id="main" style="position:fixed;inset:0"><div class="home-title"><span class="wordmark"><img></span><span class="subtitle"></span><span class="home-stats"></span></div><div class="home-console"><button id="how"></button><button id="launch"></button></div><div class="home-footer"><span class="home-row"></span></div><div hidden id="inline-help"></div>' + companionMarkup() + '</main>';
      installCompanion([{id:4, name:"Charmander", animated:false}], bounds, 4,
        {scale:2, w:200, horizon:85}, () => {}, () => {});
      Math.random = () => 0.99;
    });
    const pet = page.locator("#companion");
    await pet.tap();
    assert.equal(await pet.getAttribute("data-reaction"), "blink");
    await pet.press("Enter");
    assert.equal(await pet.getAttribute("data-reaction"), null);
    await pet.press("Space");
    assert.ok(["wiggle", "blink"].includes(await pet.getAttribute("data-reaction")));
    await pet.tap();
    assert.equal(await pet.getAttribute("data-reaction"), null);
    await page.waitForTimeout(610);
    const consecutive = await pet.evaluate(button => {
      const states = [];
      for (let i = 0; i < 4; i++) { button.click(); states.push(button.dataset.reaction || null); }
      return states;
    });
    assert.deepEqual(consecutive, ["blink", null, "wiggle", null]);
    console.log("Touch, Enter and Space settled active companion reactions and kept rapid blinks within the limit.");
  } finally { await browser.close(); }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
