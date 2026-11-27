/* Exercise the shipped app with a real renderer, server clock and disposable guest database. */
const { auditPixels } = require("./pixel-audit.cjs");
const fieldQA = require("./field-qa.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const { once } = require("node:events");
const { gunzipSync } = require("node:zlib");
const { chromium } = require(process.env.PLAYWRIGHT_CORE || "playwright-core");

const root = path.resolve(__dirname, "..");
const evidence = process.argv.includes("--evidence");
const output = path.join(root, evidence ? "verification/field" : ".qa/field");
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "pokeguess-battle-"));
const python = process.env.PYTHON || "python";
const base = "http://127.0.0.1:" + (process.env.POKEGUESS_QA_PORT || "8839");
const sizes = [
  [360, 640],
  [390, 844],
  [768, 1024],
  [1440, 900],
];
const facts = JSON.parse(
  gunzipSync(fs.readFileSync(path.join(root, "battle/data/facts.json.gz"))),
);
const release = JSON.parse(
  gunzipSync(fs.readFileSync(path.join(root, "battle/data/release.json.gz"))),
);
const metrics = {
  screens: [],
  keyboard: [],
  requests: [],
  contrast: {},
  performance: {},
  checks: [],
};
const requests = new Set(),
  errors = [];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const visible = (p, selector) =>
  p.locator(selector).first().waitFor({ state: "visible", timeout: 10000 });

async function tabTo(page, selector) {
  for (let i = 0; i < 230; i++) {
    if (
      await page.evaluate((s) => document.activeElement?.matches(s), selector)
    )
      return;
    await page.keyboard.press("Tab");
  }
  throw Error("Keyboard could not reach " + selector + " at " + page.url());
}
async function use(page, selector) {
  await visible(page, selector);
  await tabTo(page, selector);
  await page.keyboard.press("Enter");
}
async function dimensions(page, w, h) {
  await page.setViewportSize({ width: w, height: h });
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
}
async function shots(page, screen, wide = false) {
  const initial = page.viewportSize();
  if (screen === "menu")
    await page
      .locator("dialog[open]")
      .evaluate((el) =>
        Promise.all(el.getAnimations().map((animation) => animation.finished)),
      );
  if (screen === "ko" || screen === "loss") {
    await wait(1300);
    const poses = await page.evaluate(async () => {
      const draws = new Set(),
        original = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (...args) {
        if (
          this.canvas.id === "landscape" &&
          args[0] instanceof HTMLImageElement
        )
          draws.add(args[0].src.split("/").at(-2));
        return original.apply(this, args);
      };
      try {
        await new Promise((resolve) => setTimeout(resolve, 420));
      } finally {
        CanvasRenderingContext2D.prototype.drawImage = original;
      }
      return [...draws];
    });
    assert.deepEqual(
      poses,
      ["back"],
      "Only the partner should remain after a faint or escape",
    );
  }
  for (const [w, h] of wide ? [...sizes, [2560, 1080], [2560, 1440]] : sizes) {
    await dimensions(page, w, h);
    await page.evaluate(() => document.fonts.ready);
    await auditPixels(page, screen + " " + w);
    if (screen === "partner") await fieldQA.grid(page);
    await fieldQA.geometry(page, screen, w, h);
    const raster = await page.locator("#landscape").evaluate((c) => ({
      scale: parseFloat(c.style.width) / c.width,
      height: c.height,
    }));
    assert(
      Number.isInteger(raster.scale) &&
        raster.scale >= 2 &&
        raster.height >= 160 &&
        raster.height <= 270,
      `Unexpected scene raster at ${w}x${h} on ${screen}: ${JSON.stringify(raster)}`,
    );
    if (screen === "partner") {
      await page
        .locator(".roster-entry img")
        .first()
        .evaluate((img) => img.decode());
      await page
        .locator(".partner-preview img")
        .evaluate((img) => img.decode());
    }
    assert(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth === innerWidth &&
          document.documentElement.scrollHeight === innerHeight,
      ),
      "Viewport overflow on " + screen + " " + w,
    );
    if (screen === "home") {
      const layout = await page.evaluate(() => {
        const box = (s) =>
          document.querySelector(s).getBoundingClientRect().toJSON();
        const selectors = [
          "#menu",
          "#sound",
          "#settings",
          ".wordmark",
          ".subtitle",
          ".home-stats",
          "#how",
          "#launch",
          ".home-row",
          "footer",
        ];
        return Object.fromEntries(selectors.map((s) => [s, box(s)]));
      });
      for (const [selector, b] of Object.entries(layout))
        assert(
          b.x >= -1 && b.y >= -1 && b.right <= w + 1 && b.bottom <= h + 1,
          `Home cropping ${selector} at ${w}: ${JSON.stringify(b)}`,
        );
      for (const [above, below] of [
        [".wordmark", ".subtitle"],
        [".subtitle", ".home-stats"],
        ["#how", "#launch"],
        ["#launch", ".home-row"],
        [".home-row", "footer"],
      ])
        assert(
          layout[above].bottom <= layout[below].top + 1,
          above + " overlaps " + below + " at " + w,
        );
    }
    if (screen === "menu")
      assert(
        await page.locator("dialog[open]").evaluate((el) => {
          const b = el.getBoundingClientRect();
          return b.x >= 0 && b.right <= innerWidth && b.bottom <= innerHeight;
        }),
        "Open drawer is clipped at " + w,
      );
    if (screen === "battle")
      assert(
        await page
          .locator("#answer")
          .evaluate(
            (el) => el.getBoundingClientRect().bottom <= visualViewport.height,
          ),
        "Keyboard input outside viewport",
      );
    const name = screen + "-" + w + "x" + h + ".png";
    await page.screenshot({
      path: path.join(output, name),
      animations: "allow",
    });
    metrics.screens.push(name);
  }
  if (screen === "home") {
    await dimensions(page, 802, 810);
    await page.evaluate(() => document.fonts.ready);
    await auditPixels(page, "Footer caption at preview width");
    const filename = "footer-802x810.png";
    await page
      .locator("footer")
      .screenshot({ path: path.join(output, filename) });
    metrics.screens.push(filename);
  }
  await dimensions(page, initial.width, initial.height);
}
function observe(page) {
  page.on("request", (req) => {
    requests.add(req.url());
    assert(
      !((req.postData() || "") + req.url()).includes("Lois"),
      "Private trainer name sent to server",
    );
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
}
async function perf(context, page) {
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const sample = await page.evaluate(async () => {
    const native = CanvasRenderingContext2D.prototype.drawImage,
      times = [];
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      if (
        this.canvas.id === "landscape" &&
        args[0] instanceof HTMLCanvasElement &&
        args.length === 3
      ) {
        const now = performance.now();
        if (!times.length || now - times.at(-1) > 20) times.push(now);
      }
      return native.apply(this, args);
    };
    try {
      await new Promise((resolve) => setTimeout(resolve, 3600));
    } finally {
      CanvasRenderingContext2D.prototype.drawImage = native;
    }
    const gaps = times
      .slice(1)
      .map((t, i) => t - times[i])
      .sort((a, b) => a - b);
    return {
      frames: times.length,
      fps:
        Math.round(((times.length - 1) * 100000) / (times.at(-1) - times[0])) /
        100,
      medianMs: Math.round(gaps[Math.floor(gaps.length * 0.5)]),
      p95Ms: Math.round(gaps[Math.floor(gaps.length * 0.95)]),
    };
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  await cdp.detach();
  const paused = await page.evaluate(async () => {
    // Headless tabs stay visible. Exercise the same Page Visibility event used on devices.
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
    try {
      const canvas = document.querySelector("#landscape");
      const still = canvas.toDataURL();
      await new Promise((resolve) => setTimeout(resolve, 500));
      return (
        document.documentElement.classList.contains("paused") &&
        canvas.toDataURL() === still
      );
    } finally {
      delete document.hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    }
  });
  assert(paused, "The field must pause on a hidden-tab event");
  metrics.checks.push(
    "Page Visibility handler froze the field during a simulated hidden-tab event.",
  );
  assert(
    sample.fps >= 9.5 && sample.fps <= 12.7 && sample.p95Ms <= 150,
    JSON.stringify(sample),
  );
  metrics.performance = {
    ...sample,
    cpuSlowdown: 4,
    viewport: "390x844",
    engine: "Chrome",
    hardware: "desktop mobile emulation",
  };
}
async function contrast(page) {
  const pairs = await page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    const lum = (n) => {
      const rgb = style
        .getPropertyValue("--" + n)
        .trim()
        .slice(1)
        .match(/../g)
        .map((x) => parseInt(x, 16) / 255)
        .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
      return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
    };
    return Object.fromEntries(
      [
        ["ink", "cloud"],
        ["ink", "paper"],
        ["ink", "cream"],
        ["ink", "gold"],
        ["forest", "cream"],
        ["cream", "deep"],
        ["cream", "forest"],
        ["cream", "ink"],
        ["paper", "deep"],
        ["ink", "haze"],
        ["ink", "mist"],
      ].map(([a, b]) => {
        const x = lum(a),
          y = lum(b);
        return [
          a + "/" + b,
          Math.round(
            ((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100,
          ) / 100,
        ];
      }),
    );
  });
  for (const n of Object.values(pairs)) assert(n >= 4.5);
  metrics.contrast = pairs;
}
async function keyboardRun(page, tier, details) {
  if (details) {
    await use(page, "#launch");
    await visible(page, "#wipe");
    await page.keyboard.press("Shift");
  } else {
    await use(page, "#menu");
    await use(page, 'dialog [data-action="daily"]');
  }
  await visible(page, ".difficulty-card");
  await page.locator("#wipe").waitFor({ state: "hidden" });
  if (details) await shots(page, "difficulty");
  await use(page, '[data-diff="' + tier + '"]');
  await visible(page, "#confirm");
  if (details) {
    await shots(page, "partner");
    await tabTo(page, "#partner-search");
    await page.keyboard.type("Onix");
    await use(page, ".roster-entry");
    await dimensions(page, 360, 640);
    assert(
      await page.evaluate(() => {
        const box = (s) => document.querySelector(s).getBoundingClientRect();
        const p = box("#pick img"),
          sheet = box(".partner-sheet"),
          grid = box("#roster");
        return (
          p.x >= sheet.x &&
          p.right <= sheet.right &&
          p.bottom <= grid.top + 1 &&
          grid.height > 44
        );
      }),
      "Large partner portrait must fit above its scrollable roster",
    );
    await dimensions(page, 390, 844);
    await tabTo(page, "#partner-search");
    await page.keyboard.press("Control+a");
    await page.keyboard.type("charmander");
    assert.equal(await page.locator(".roster-entry").count(), 1);
    await use(page, ".roster-entry");
    assert.match(await page.locator("#pick").innerText(), /Fire/);
  }
  await use(page, "#confirm");
  await visible(page, "#begin");
  if (details) await shots(page, "intro");
  await use(page, "#begin");
  let total,
    hits = 0;
  for (let i = 1; i <= 7; i++) {
    await visible(page, "#answer");
    assert.equal(
      await page.evaluate(() => document.activeElement.id),
      "answer",
    );
    const prompt = await page.locator(".typed").getAttribute("aria-label");
    const q = Object.values(release.questions).find(
      (q) => q.text === prompt && q.difficulty === tier,
    );
    assert(q, "Unidentified question " + prompt);
    const hit = tier !== "hard" || [1, 3, 5].includes(i);
    assert(parseInt(await page.locator("#seconds").innerText()) <= 25);
    if (details && i === 1) {
      await page.keyboard.press("Shift");
      await shots(page, "battle");
      await dimensions(page, 390, 390);
      assert(
        await page
          .locator("#submit")
          .evaluate(
            (e) => e.getBoundingClientRect().bottom <= visualViewport.height,
          ),
      );
      await dimensions(page, 390, 844);
    }
    if (details && i <= 3) {
      await tabTo(page, "[role=radio][aria-checked=true]");
      await page.keyboard.press("ArrowRight");
      await tabTo(page, "#answer");
      await page.keyboard.insertText("kept");
      await page.keyboard.press("Alt+Digit" + i);
      assert.equal(await page.locator("#answer").inputValue(), "kept");
      assert.equal(
        await page
          .locator("[role=radio][aria-checked=true]")
          .getAttribute("data-move"),
        ["tackle", "scratch", "slash"][i - 1],
      );
      await page.keyboard.press("Control+a");
      await page.keyboard.press("Backspace");
    }
    if (hit) {
      const valid = q.answers
        .slice()
        .sort(
          (a, b) =>
            facts[a].fame - facts[b].fame ||
            facts[a].name.length - facts[b].name.length,
        );
      const k = valid.find(
        (k) =>
          /^[A-Za-z][A-Za-z -]+$/.test(facts[k].name) &&
          valid.filter((x) => facts[x].name === facts[k].name).length === 1,
      );
      const name = facts[k || valid[0]].name;
      await page.keyboard.insertText(name);
      hits++;
    } else if (i % 2 === 0) {
      await page.keyboard.type("unlisted answer");
    }
    await page.keyboard.press("Enter");
    await visible(page, "#next");
    const sid = new URL(page.url()).hash.split("/").at(-1);
    const s = await (
      await page.request.get(base + "/api/battle/runs/" + sid)
    ).json();
    assert.equal(s.hits, hits);
    assert.equal(s.hp, Math.max(0, 4 - hits));
    total = s.total;
    if (details && i === 1) await shots(page, "hit");
    if (details && i === 4) {
      await visible(page, ".round-panel:not(.playing-move) .feedback-caption");
      assert.match(
        await page.locator(".feedback-caption").innerText(),
        /fainted/,
      );
      await shots(page, "ko");
    }
    if (details && i === 5) {
      await visible(page, ".round-panel:not(.playing-move) #attack-stage");
      assert.match(
        await page.locator("#attack-stage").innerText(),
        /Bonus answer scored/,
      );
    }
    if (tier === "hard" && i === 7) {
      assert(s.escaping);
      await shots(page, "loss");
    }
    await use(page, "#next");
  }
  await visible(page, "#share");
  if (details) await shots(page, "result");
  if (tier === "hard") await shots(page, "escaped-result");
  await use(page, "#share");
  const caption = await page.evaluate(() => navigator.clipboard.readText());
  assert(caption.startsWith("PokeGuess Daily #"));
  assert(caption.includes(total + " pts"));
  assert(!caption.includes("Lois"), "Trainer name leaked in share");
  assert.equal(Array.from(caption.split("\n")[1]).length, 7);
  metrics.keyboard.push({
    tier,
    hits,
    score: total,
    result: hits >= 4 ? "victory" : "escape",
  });
  await use(page, '#main [data-action="pokedex"]');
  await visible(page, "#dex-search");
  await auditPixels(page, "Pokédex after a battle");
  await use(page, "#home-key");
  await visible(page, "#launch");
  assert.equal(
    await page.locator("#launch span").innerText(),
    "SEE TODAY'S RESULT",
  );
}
async function additional(page, browser) {
  await use(page, "#how");
  await auditPixels(page, "Expanded home help");
  assert(await page.locator("#inline-help").isVisible());
  await page.keyboard.press("Escape");
  await use(page, "#settings");
  await tabTo(page, "#reduce");
  await page.keyboard.press("Space");
  await page.keyboard.press("Escape");
  assert(
    await page.evaluate(
      () => !document.documentElement.classList.contains("motion"),
    ),
  );
  const stableScene = () =>
    page.evaluate(async () => {
      const c = document.querySelector("#landscape"),
        first = c.toDataURL();
      await new Promise((resolve) => setTimeout(resolve, 450));
      return c.toDataURL() === first;
    });
  assert(await stableScene(), "Manual motion override must freeze the field");
  assert.equal(
    await page.evaluate(() => document.activeElement.id),
    "settings",
  );
  await page.reload();
  await visible(page, "#launch");
  assert(
    await page.evaluate(
      () => !document.documentElement.classList.contains("motion"),
    ),
  );
  await use(page, "#settings");
  await tabTo(page, "#reduce");
  await page.keyboard.press("Space");
  await page.keyboard.press("Escape");
  await page.emulateMedia({ reducedMotion: "reduce" });
  // Observe this with a wall clock: the condition itself turns animation frames off.
  try {
    await page.waitForFunction(
      () =>
        matchMedia("(prefers-reduced-motion: reduce)").matches &&
        !document.documentElement.classList.contains("motion"),
      undefined,
      { polling: 100, timeout: 5000 },
    );
  } catch (error) {
    const state = await page.evaluate(() => ({
      media: matchMedia("(prefers-reduced-motion: reduce)").matches,
      classes: document.documentElement.className,
      visibility: document.visibilityState,
    }));
    throw new Error("Reduced-motion emulation: " + JSON.stringify(state), {
      cause: error,
    });
  }
  assert(await stableScene(), "System reduced motion must freeze the field");
  await use(page, "#settings");
  assert(await page.locator("#reduce").isDisabled());
  await page.keyboard.press("Escape");
  await use(page, '#main [data-action="unlimited"]');
  await use(page, '[data-diff="easy"]');
  await use(page, "#confirm");
  await use(page, "#begin");
  await visible(page, "#answer");
  assert.equal(
    await page.locator("#typed").innerText(),
    await page.locator(".typed").getAttribute("aria-label"),
  );
  const sid = page.url().split("/").at(-1);
  await page.keyboard.insertText("saved draft");
  await page.reload();
  await visible(page, "#answer");
  assert.equal(await page.locator("#answer").inputValue(), "saved draft");
  await page.locator("#next").waitFor({ timeout: 30000 });
  assert.match(await page.locator("#attack-stage").innerText(), /Time ran out/);
  const s = await (
    await page.request.get(base + "/api/battle/runs/" + sid)
  ).json();
  assert.equal(s.history[0].status, "timeout");
  const locked = await browser.newContext();
  await locked.addInitScript(() =>
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new Error("Storage disabled");
      },
    }),
  );
  const other = await locked.newPage();
  observe(other);
  await other.goto(base);
  await visible(other, "#name-skip");
  await use(other, "#name-skip");
  await visible(other, "#launch");
  await use(other, "#sound");
  assert.equal(
    await other.locator("#sound").getAttribute("aria-pressed"),
    "true",
  );
  await locked.close();
  metrics.checks.push(
    "Both reduced-motion preferences, inline help, dialog focus return, storage blocked, persisted partner, restored draft, real 25-second timeout, all three independent dailies, Unlimited and Pokédex lookup.",
  );
}
async function main() {
  fs.mkdirSync(output, { recursive: true });
  const zip = path.join(root, "dist/pokeguess.zip");
  assert(
    fs.existsSync(zip),
    "Run the production build before browser verification.",
  );
  const compiled = process.argv.includes("--workspace")
    ? root
    : path.join(scratch, "release");
  if (compiled !== root) {
    const extracted = spawnSync(
      python,
      ["-m", "zipfile", "-e", zip, compiled],
      {
        windowsHide: true,
        encoding: "utf8",
      },
    );
    assert.equal(extracted.status, 0, extracted.stderr);
  }
  const server = spawn(python, ["run.py", "--port", new URL(base).port], {
    cwd: compiled,
    env: { ...process.env, POKEGUESS_DB: path.join(scratch, "guest.db") },
    windowsHide: true,
    stdio: ["ignore", "ignore", "pipe"],
  });
  let serverLog = "",
    browser;
  server.stderr.on("data", (c) => (serverLog += c));
  try {
    let ready = false;
    for (let i = 0; i < 60 && !ready; i++) {
      if (server.exitCode !== null) throw Error(serverLog);
      try {
        ready = (await fetch(base + "/api/battle/home")).ok;
      } catch {}
      if (!ready) await wait(200);
    }
    assert(ready, serverLog);
    browser = await chromium.launch({
      headless: true,
      executablePath:
        process.env.POKEGUESS_CHROME ||
        process.env.ATLAS_CHROME ||
        (process.platform === "win32"
          ? "C:/Program Files/Google/Chrome/Application/chrome.exe"
          : undefined),
    });
    if (process.env.POKEGUESS_E2E_SECTION === "navigation") {
      await fieldQA.guardChecks(browser, base, auditPixels);
      console.log("Navigation, miss, and legacy routes passed");
      return;
    }
    if (process.argv.includes("--courtyard-evidence")) {
      await require("./courtyard-qa.cjs").courtyard(browser, base, path.join(root, "docs", "courtyard"));
      return;
    }
    if (process.env.POKEGUESS_E2E_SECTION === "moves") {
      await fieldQA.motionShots(
        browser,
        base,
        sizes,
        output,
        metrics,
        release,
        facts,
      );
      console.log("Captured", metrics.screens.length, "move frames");
      return;
    }
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      permissions: ["clipboard-read", "clipboard-write"],
    });
    await fieldQA.seed(context);
    const page = await context.newPage();
    observe(page);
    await page.goto(base);
    await fieldQA.welcome(page, shots);
    await visible(page, "#launch");
    await shots(page, "home", true);
    await contrast(page);
    await perf(context, page);
    await fieldQA.homeChecks(page, shots);
    await use(page, "#menu");
    await shots(page, "menu");
    await page.keyboard.press("Escape");
    assert.equal(await page.evaluate(() => document.activeElement.id), "menu");
    for (const tier of ["easy", "medium", "hard"]) {
      await keyboardRun(page, tier, tier === "easy");
      console.log("Keyboard run passed:", tier);
    }
    await additional(page, browser);
    await fieldQA.guardChecks(browser, base, auditPixels);
    await fieldQA.motionShots(
      browser,
      base,
      sizes,
      output,
      metrics,
      release,
      facts,
    );
    metrics.checks.push(
      "All 151 partner cells fit their front image at every requested viewport.",
      "Name validation and private local storage, species-only discovery and migration, lookup, filters, all home reactions and the accessible partner modal.",
      "Browser Back and Home confirmation, real elapsed Daily expiry, Unlimited abandonment, actual canvas sidestep and counterattack, reduced motion, previous collection and legacy battle routes.",
      "Four distinct move contact frames captured at all four viewports using the real server and the browser clock.",
    );
    metrics.requests = [
      ...new Set([...requests].map((u) => new URL(u).origin)),
    ];
    assert.deepEqual(metrics.requests, [base]);
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      path.join(output, "checks.json"),
      JSON.stringify(metrics, null, 2) + "\n",
    );
    console.log(
      JSON.stringify({
        screens: metrics.screens.length,
        keyboard: metrics.keyboard,
        performance: metrics.performance,
        origins: metrics.requests,
        errors,
      }),
    );
  } finally {
    if (browser) await browser.close();
    const exited = server.exitCode === null ? once(server, "exit") : null;
    server.kill();
    if (exited) await exited;
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
