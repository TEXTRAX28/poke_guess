// Run against a disposable local database and two independent real browser profiles.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { gunzipSync } = require("node:zlib");
const { chromium } = require(process.env.PLAYWRIGHT_CORE || "playwright-core");
const root = path.resolve(__dirname, "..");
const unpack = name => JSON.parse(gunzipSync(fs.readFileSync(path.join(root, "battle/data", name + ".json.gz"))));
const facts = unpack("facts"), questions = Object.values(unpack("release").questions);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const visible = (page, selector) => page.locator(selector).waitFor({state:"visible", timeout:12000});
async function click(page, selector) {
  try { await page.locator(selector).click({timeout:10000}); }
  catch (err) {
    const state = await page.evaluate(() => ({
      title: document.querySelector("dialog[open] h2")?.textContent,
      buttons: [...document.querySelectorAll("dialog[open] button")].map(item => item.id)
    }));
    throw Error("Could not activate " + selector + " " + JSON.stringify(state), {cause:err});
  }
}
const me = page => page.evaluate(async () => (await fetch("/api/v1/me")).json());
async function finishEscapingBattle(page) {
  const escape = "It’s getting away… You can still score.";
  await click(page,"[data-action=unlimited]"); await click(page,"[data-diff=easy]");
  await click(page,"#confirm"); await click(page,"#begin");
  for (let i = 1; i <= 7; i++) {
    await visible(page,"#answer"); await visible(page,".nameplate");
    if (i <= 4) {
      for (let attempt = 1; attempt <= 3; attempt++) {
        await page.locator("#answer").fill("no such answer " + attempt);
        await click(page,"#submit");
        if (attempt < 3) {
          await page.waitForFunction(count => document.querySelector("#tries")?.getAttribute("aria-label")?.startsWith(String(count)), 3-attempt);
          await pause(420);
        }
      }
    } else {
      assert((await page.locator(".round-panel").textContent()).includes(escape));
      const prompt = await page.locator(".typed").getAttribute("aria-label");
      const q = questions.find(question => question.text === prompt);
      await page.locator("#answer").fill(facts[q.answers[0]].name); await click(page,"#submit");
    }
    if (i < 7) {
      await visible(page,".verdict");
      if (i >= 4) assert((await page.locator(".feedback-caption").textContent()).includes(escape));
      await click(page,"#next");
    }
  }
  await visible(page,".terminal-panel");
  assert((await page.locator(".terminal-panel").textContent()).includes("got away"));
  await click(page,"#next"); await visible(page,"#share");
  assert.equal(await page.locator(".history-line").count(),7);
  assert(Number((await page.locator("#xp-award").textContent()).match(/\d+/)[0]) > 0);
}
async function exercise(origin, browser) {
  const device = await browser.newContext({viewport:{width:390,height:844}});
  const errors = [];
  const observe = page => page.on("pageerror", err => { errors.push(err.message); console.error(err.message); });
  const page = await device.newPage(); observe(page);
  await page.goto(origin);
  await page.locator("#trainer-input").fill("Fern");
  await page.keyboard.press("Enter");
  await visible(page, "#first-partner");
  assert.equal(await page.locator("[data-pick='172']").getAttribute("aria-pressed"), "true");
  await click(page, "#close");
  await page.waitForFunction(() => !document.querySelector("dialog").open);
  assert.equal((await me(page)).activePartner.currentSpeciesId, 172);
  await click(page, "#change-partner");
  await page.locator("#partner-search").fill("Eevee");
  await click(page, "[data-pick='133']");
  await page.waitForFunction(() => !document.querySelector("dialog").open);
  let server = await me(page);
  assert.equal(server.activePartner.currentSpeciesId, 133);
  assert.equal(server.partners.length, 2);
  const seeded = await device.request.post(origin + "/api/v1/dev/seed-xp", {
    headers:{origin, "X-Atlas-Request":"1"}, data:{rootSpeciesId:133, xpTotal:1899}});
  assert.equal(seeded.status(), 200);
  await click(page, "#launch");
  await click(page, "[data-diff='hard']"); await click(page, "#confirm"); await click(page, "#begin");
  for (let index = 1; index <= 4; index++) {
    await visible(page, "#answer");
    const text = await page.locator(".typed").getAttribute("aria-label");
    const q = questions.find(q => q.text === text);
    assert(q, "The prompt must belong to the authoritative release");
    if (index === 1) {
      await page.locator("#answer").fill("zzz absent");
      await click(page, "#submit");
      await page.waitForFunction(() => document.querySelector("#try-status")?.textContent === "Not quite. 2 tries left.");
      assert.equal(await page.locator("#tries").getAttribute("aria-label"), "2 tries left");
      assert(await page.locator("#answer").evaluate(el => el === document.activeElement));
      await page.locator("#answer").fill("ZZZ ABSENT");
      await click(page, "#submit");
      await page.waitForFunction(() => document.querySelector("#try-status")?.textContent === "Already tried that.");
      assert.equal(await page.locator("#tries").getAttribute("aria-label"), "2 tries left");
      await pause(425);
    }
    await page.locator("#answer").fill(facts[q.answers[0]].name);
    await click(page, "#submit");
    if (index < 4) {
      await visible(page, ".verdict"); await click(page, "#next");
    }
  }
  await visible(page, ".terminal-panel"); await click(page, "#next");
  await visible(page, "#skip-tally"); await click(page, "#skip-tally");
  await visible(page, "[data-evolution-confirm]");
  assert.equal(await page.locator("#share").count(), 0);
  const runId = new URL(page.url()).hash.split("/").pop();
  await page.goto(origin);
  await visible(page, "[data-evolution-confirm]");
  assert.equal(await page.locator(".evo-radio").count(), 7);
  await page.locator('.evo-radio[value="135"]').check();
  await click(page, "[data-evolution-confirm]");
  await visible(page, "[data-evolution-skip]"); await click(page, "[data-evolution-skip]");
  await click(page, "[data-evolution-skip]"); await click(page, "[data-evolution-continue]");
  await visible(page, "#change-partner");
  server = await me(page);
  assert.equal(server.activePartner.currentSpeciesId,135);
  assert.equal(server.events.length,0);
  assert(server.discoveries.some(d => d.speciesId === 135 && d.source === "evolution"));
  await page.goto(origin + "/#result/" + runId);
  await visible(page, "#share");
  assert.equal(await page.locator(".history-line").count(), 4);
  assert.match(await page.locator(".score-list").textContent(), /Rounds saved: 3, \+150/);
  assert.match(await page.locator("#xp-award").textContent(), /XP \+\d+/);
  await finishEscapingBattle(page);
  await click(page,"#settings"); await click(page,"#save-progress"); await click(page,"#confirm-progress");
  const code = await page.locator("#save-code").inputValue();
  assert.match(code,/^[A-Z2-7]{4}(-[A-Z2-7]{4}){4}$/);
  const second = await browser.newContext();
  const restored = await second.newPage(); observe(restored);
  await restored.goto(origin); await click(restored,"#name-skip"); await click(restored,"#first-partner");
  await restored.waitForFunction(() => !document.querySelector("dialog").open);
  await click(restored,"#settings"); await click(restored,"#restore-progress");
  assert.match(await restored.locator("#dialog-body").textContent(), /current progress will be replaced/);
  await click(restored,"#confirm-progress"); await restored.locator("#restore-code").fill(code);
  await click(restored,"#confirm-progress");
  await restored.waitForFunction(() => !document.querySelector("dialog").open &&
    document.querySelector("#companion")?.getAttribute("aria-label") === "React with Jolteon");
  assert.equal((await me(restored)).id,server.id);
  await click(restored,"#settings"); await click(restored,"#reset-progress");
  assert.equal(await restored.locator("#cancel-progress").evaluate(el => el===document.activeElement),true);
  await click(restored,"#confirm-progress"); await visible(restored,"#trainer-input");
  assert.equal((await me(restored)).partners.length,0);
  await click(restored,"#name-skip"); await click(restored,"#first-partner");
  await restored.waitForFunction(() => !document.querySelector("dialog").open);
  await click(restored,"#settings"); await click(restored,"#delete-progress");
  await click(restored,"#confirm-progress");
  assert.equal(await restored.locator("#confirm-progress").isDisabled(),true);
  await restored.locator("#delete-confirmation").fill("DELETE");
  await click(restored,"#confirm-progress"); await visible(restored,"#new-trainer");
  await click(restored,"#new-trainer"); await visible(restored,"#trainer-input");
  assert.notEqual((await me(restored)).id,server.id);
  assert.deepEqual(errors,[]);
  await second.close(); await device.close();
}
async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "pokeguess-journey-"));
  const socket = net.createServer(); socket.listen(0,"127.0.0.1"); await once(socket,"listening");
  const port = socket.address().port; await new Promise(resolve => socket.close(resolve));
  const origin = "http://127.0.0.1:" + port;
  const server = spawn(process.env.PYTHON || "python", ["run.py","--port",String(port)], {
    cwd:root, windowsHide:true, env:{...process.env, POKEGUESS_DB:path.join(temp,"test.db"), DATABASE_URL:"",
      POKEGUESS_ORIGIN:origin, POKEGUESS_ENV:"development"}, stdio:["ignore","ignore","pipe"]});
  let log = "", browser;
  server.stderr.on("data", data => { log += data; });
  try {
    let ready = false;
    for (let i=0; i<100 && !ready; i++) {
      if (server.exitCode !== null) throw new Error(log);
      try { ready = (await fetch(origin + "/health")).ok; } catch {}
      if (!ready) await pause(150);
    }
    assert(ready, "Test server failed to start: " + log);
    browser = await chromium.launch({headless:true, executablePath:process.env.POKEGUESS_CHROME ||
      (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : undefined)});
    await exercise(origin,browser);
    console.log("Passed: onboarding, saved families, retries, four-turn KO, XP, interrupted branch choice, scoring through a seven-round loss, two-device recovery, reset and typed deletion.");
  } finally {
    await browser?.close();
    if (server.exitCode === null) { const exit = once(server,"exit"); server.kill(); await exit; }
    fs.rmSync(temp,{recursive:true,force:true});
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
