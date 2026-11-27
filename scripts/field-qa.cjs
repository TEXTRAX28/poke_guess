const assert = require("node:assert/strict");
const path = require("node:path");
const { auditPixels } = require("./pixel-audit.cjs");
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const seedData = {
  one: {
    id: "pokemon-species-25",
    name: "Pikachu",
    category: "Species",
    dex: 25,
  },
  two: { id: "item-92", name: "Old Amber", category: "Item" },
};
const ui = async (p, id) =>
  p.locator(id).waitFor({ state: "visible", timeout: 12000 });

async function seed(ctx) {
  await ctx.addInitScript((old) => {
    if (!localStorage.getItem("pokeguess:journal"))
      localStorage.setItem("pokeguess:journal", JSON.stringify(old));
  }, seedData);
}
async function welcome(p, shots) {
  await ui(p, "#trainer-input");
  await shots(p, "name-dialog");
  await p.locator("#trainer-input").fill("***");
  await p.keyboard.press("Enter");
  await ui(p, "#name-error");
  await p.locator("#trainer-input").fill("  <b>Lois</b>   ");
  await p.keyboard.press("Enter");
  await p.locator("#dialog").waitFor({ state: "hidden" });
  await ui(p, "#companion");
  assert.equal(
    await p.evaluate(() =>
      JSON.parse(localStorage.getItem("pokeguess:trainer")),
    ),
    "Lois",
  );
  const validation = await p.evaluate(async () => {
    const { validateName, possessive, recordDiscoveries } =
      await import("/assets/trainer.js");
    const bag = {};
    const store = { read: (k, v) => bag[k] || v, save: (k, v) => (bag[k] = v) };
    recordDiscoveries(store, [
      { status: "hit", entry: { id: "item-11" } },
      { status: "miss", entry: { id: "pokemon-species-12" } },
      {
        status: "hit",
        entry: { id: "pokemon-species-37" },
        form: "Alolan Vulpix",
      },
    ]);
    return [
      [
        null,
        "",
        "Jean     Luc",
        "O’Brien",
        "<script>bad()</script>Ada",
        "-",
        "A".repeat(13),
        "Zoë",
        "A\u0007B",
        "田中",
      ].map(validateName),
      possessive("James"),
      bag.pokedex,
    ];
  });
  assert.deepEqual(validation, [
    [null, null, "Jean Luc", "O'Brien", "Ada", "-", null, "Zoë", "AB", "田中"],
    "James's Pokédex",
    { 37: { forms: ["Alolan Vulpix"] } },
  ]);
}
async function grid(p) {
  const report = await p.locator("#roster").evaluate(async (el) => {
    const images = [...el.querySelectorAll("img")];
    images.forEach((i) => (i.loading = "eager"));
    await Promise.all(images.map((i) => i.decode()));
    return {
      count: images.length,
      bad: images
        .filter((i) => {
          const b = i.getBoundingClientRect(),
            cell = i.closest("button").getBoundingClientRect(),
            m = b.width / i.naturalWidth;
          return (
            !i.complete ||
            i.naturalWidth === 0 ||
            !Number.isInteger(m) ||
            m < 1 ||
            b.height !== i.naturalHeight * m ||
            cell.width < 112 ||
            b.left < cell.left - 0.5 ||
            b.right > cell.right + 0.5 ||
            b.top < cell.top - 0.5 ||
            b.bottom > cell.bottom + 0.5 ||
            i.src.includes("/back/")
          );
        })
        .map((i) => i.src),
    };
  });
  assert.equal(report.count, 151);
  assert.deepEqual(report.bad, []);
}
async function geometry(p, screen, w, h) {
  const data = await p.evaluate(() => {
    const box = (s) =>
      document.querySelector(s)?.getBoundingClientRect().toJSON();
    const canvas = box("#landscape");
    return {
      visibleHome: !!document.querySelector("#home-key")?.checkVisibility(),
      screen: document.querySelector("#world").dataset.screen,
      canvas,
      art: box("#companion"),
      title: box(".home-stats"),
      how: box("#how"),
      pick: box("#change-partner"),
      box: box(".battle-box"),
      util: box("#home-key"),
      moves: box(".move-row"),
      input: box("#answer"),
      timer: box(".clock-line"),
    };
  });
  assert.equal(
    data.visibleHome,
    data.screen !== "home",
    "Global HOME " + screen,
  );
  assert(
    data.canvas.x <= 0 &&
      data.canvas.right >= w &&
      data.canvas.y <= 0 &&
      data.canvas.bottom >= h,
    "Field edge coverage " + screen,
  );
  if (screen === "home" || screen === "pokedex-entries") {
    const covered = await p.locator("#landscape").evaluate((el) =>
      [0, el.width - 1].every((x) => {
        const data = el.getContext("2d").getImageData(x, 0, 1, el.height).data,
          colors = new Set();
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] !== 255) return false;
          colors.add(data[i] + "," + data[i + 1] + "," + data[i + 2]);
        }
        return colors.size > 4;
      }),
    );
    assert(covered, "Transparent or solid viewport edge " + screen + " " + w);
  }
  if (screen === "home") {
    assert(data.art.width >= 44 && data.art.height >= 44);
    assert(
      data.title.bottom <= data.art.top + 2,
      "Home title touches partner at " + w + " " + JSON.stringify(data),
    );
    const overlaps = (a, b) =>
      a.left < b.right &&
      a.right > b.left &&
      a.top < b.bottom &&
      a.bottom > b.top;
    assert(
      !overlaps(data.pick, data.how),
      "Home partner overlaps How to play at " + w,
    );
  }
  if (screen === "battle") {
    assert(
      data.input.bottom <= h && data.timer.top >= data.box.top,
      "Battle input/timer cropped at " + w,
    );
    if (data.moves)
      assert(
        data.moves.top >= data.box.top && data.moves.bottom <= data.input.top,
        "Move row cropped at " + w,
      );
    assert(data.util.bottom <= data.box.top, "Home overlaps battle at " + w);
  }
}
async function homeChecks(p, shots) {
  await p.locator("#settings").focus();
  await p.keyboard.press("Tab");
  assert.equal(await p.evaluate(() => document.activeElement.id), "companion");
  assert.equal(await p.locator(".cycle,.companion-label,#pick-home,.ruler,#previous-partner,#next-partner").count(), 0);
  const change = p.getByRole("button", {name: "Change partner", exact: true});
  assert.equal(await change.textContent(), "");
  assert.equal(await change.getAttribute("title"), null);
  const originalRandom = await p.evaluate(() => {
    window.fieldRandom = Math.random;
    return true;
  });
  for (const [i, name] of ["bounce", "wiggle", "blink"].entries()) {
    await p.evaluate((i) => (Math.random = () => i / 3 + 0.01), i);
    await p.keyboard.press(i === 0 ? "Enter" : "Space");
    assert.equal(
      await p.locator("#companion").getAttribute("data-reaction"),
      name,
    );
    await sleep(620);
  }
  if (originalRandom)
    await p.evaluate(() => (Math.random = window.fieldRandom));
  await p.keyboard.press("Tab");
  assert.equal(await p.evaluate(() => document.activeElement.id), "change-partner");
  await p.keyboard.press("Enter");
  await ui(p, "dialog #roster");
  await auditPixels(p, "Home partner modal");
  await p.keyboard.press("Escape");
  assert.equal(await p.evaluate(() => document.activeElement.id), "change-partner");
  await change.click();
  await ui(p, "#roster");
  await p.locator("#partner-search").fill("Mew");
  await p.locator('[data-pick="151"]').click();
  await p.locator("dialog").waitFor({state:"hidden"});
  assert.equal(await p.locator("#companion").getAttribute("aria-label"), "React with Mew");
  assert.equal(await p.locator("#announce").innerText(), "Partner changed to Mew");
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem("pokeguess:settings")).partner), 151);
  assert(await p.locator("#companion").evaluate(el => el.classList.contains("swapping")));
  await p.locator("#settings").click();
  await shots(p, "settings");
  await p.keyboard.press("Escape");
  await p.locator("#menu").click();
  assert.equal(await p.locator("#menu-trainer").innerText(), "Lois");
  const brand = p.locator("dialog .brand-mark");
  assert.equal(await brand.getAttribute("src"), "/assets/pokeguess.png");
  assert.equal(await brand.evaluate(async img => { await img.decode(); return img.clientWidth / img.naturalWidth; }), 2);
  await p.locator('dialog [data-action="help"]').click();
  await auditPixels(p, "How to play dialog");
  await p.keyboard.press("Escape");
  await p.locator("#menu").click();
  await p.locator('dialog [data-action="about"]').click();
  assert.equal(await brand.getAttribute("src"), "/assets/pokeguess.png");
  await auditPixels(p, "About");
  await p.keyboard.press("Escape");
  const notice = p.locator(".home-footer");
  await notice.getByRole("link", { name: "Privacy" }).click();
  await auditPixels(p, "Privacy");
  await p.keyboard.press("Escape");
  assert(await notice.isVisible());
  await notice.getByRole("button", { name: "Got it" }).press("Space");
  await notice.waitFor({ state: "hidden" });
  assert.equal(await p.evaluate(() => document.activeElement.id), "menu");
  await p.reload();
  await ui(p, "#launch");
  assert(await notice.isHidden());
  await p.locator("#menu").click();
  await p.getByRole("button", { name: "Privacy", exact: true }).click();
  assert.equal(await p.locator("dialog :focus").innerText(), "Got it");
  await p.keyboard.press("Enter");
  await p.locator("dialog").waitFor({ state: "hidden" });
  assert.equal(await p.evaluate(() => document.activeElement.id), "menu");
  await p.evaluate(() => (location.hash = "journal"));
  await ui(p, "#dex-search");
  assert(p.url().endsWith("#pokedex"));
  assert.equal(await p.locator("#dex-title").innerText(), "Lois's Pokédex");
  assert.match(
    await p.locator(".dex-count").innerText(),
    /^DISCOVERED 1 \/ \d+$/,
  );
  assert.equal(
    await p.evaluate(() => localStorage.getItem("pokeguess:journal")),
    JSON.stringify(seedData),
  );
  await shots(p, "pokedex-entries");
  await p.locator(".dex-entry").first().click();
  await ui(p, ".dex-card .silhouette");
  await shots(p, "pokedex-silhouette");
  await p.keyboard.press("Escape");
  await p.locator(".dex-filters summary").click();
  await auditPixels(p, "Pokédex filters");
  await p.locator("#dex-only").click();
  assert.equal(await p.locator(".dex-entry").count(), 1);
  await p.locator("#dex-only").click();
  await p.locator(".dex-filters summary").click();
  await p.locator("#dex-lookup").click();
  await p.locator("#dex-search").fill("Raichu");
  await shots(p, "pokedex-lookup");
  await p.locator(".dex-entry").first().click();
  await ui(p, ".dex-card");
  await shots(p, "pokedex-card");
  assert.match(await p.locator(".dex-card").innerText(), /Mouse Pokémon/);
  assert.match(
    await p.locator(".dex-card img").getAttribute("src"),
    /animated/,
  );
  await p.keyboard.press("Escape");
  assert.match(await p.locator(".dex-count").innerText(), /^DISCOVERED 1 \//);
  await p.locator("#home-key").click();
  await ui(p, "#launch");
}
const post = (page, url, data) =>
  page.request.post(url, {
    data,
    headers: { "X-Atlas-Request": "1", Origin: new URL(url).origin },
  });
async function guardChecks(browser, base, audit) {
  const ctx = await browser.newContext({
    viewport: { width: 360, height: 640 },
  });
  await ctx.addInitScript(() =>
    localStorage.setItem("pokeguess:trainer", JSON.stringify("Trainer")),
  );
  const p = await ctx.newPage();
  await p.goto(base);
  await ui(p, "#launch");
  for (const mode of ["daily", "unlimited"]) {
    await p
      .locator(mode === "daily" ? "#launch" : '[data-action="unlimited"]')
      .click();
    await p.locator("[data-diff=easy]").click();
    await p.locator("#confirm").click();
    await ui(p, "#begin");
    await p.locator("#begin").click();
    await ui(p, "#answer");
    const id = p.url().split("/").at(-1);
    await p.locator("#answer").fill("saved");
    await p.evaluate(() => history.back());
    await ui(p, "#stay");
    assert.equal(await p.evaluate(() => document.activeElement.id), "stay");
    await audit(p, "Browser Back confirm " + mode);
    await p.keyboard.press("Escape");
    assert.equal(await p.locator("#answer").inputValue(), "saved");
    await p.locator("#home-key").click();
    await ui(p, "#leave");
    assert.match(
      await p.locator("#dialog-body").innerText(),
      mode === "daily" ? /saved/ : /abandons/,
    );
    await p.locator("#leave").click();
    await ui(p, "#launch");
    if (mode === "daily") {
      assert.match(await p.locator("#launch").innerText(), /RESUME/);
      await sleep(26400);
      await p.locator("#launch").click();
      await ui(p, "#next");
      const s = await (
        await p.request.get(base + "/api/battle/runs/" + id)
      ).json();
      assert.equal(s.history[0].status, "timeout");
      assert.equal(s.total, 0);
      assert.match(await p.locator(".verdict").innerText(), /attack missed/);
      await audit(p, "Expired Daily resume");
      await p.locator("#home-key").click();
      await p.locator("#leave").click();
      await ui(p, "#launch");
    } else
      assert.equal(
        (await p.request.get(base + "/api/battle/runs/" + id)).status(),
        410,
      );
  }
  const fixture = await (
    await post(p, base + "/api/battle/runs", {
      mode: "unlimited",
      difficulty: "medium",
      partner: 4,
    })
  ).json();
  await p.goto(base + "/#battle/" + fixture.id);
  await ui(p, "#begin");
  await p.locator("#begin").click();
  await ui(p, "#answer");
  await p.evaluate(() => {
    const native = CanvasRenderingContext2D.prototype.drawImage;
    window.opponentFootprints = [];
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      if (
        this.canvas.id === "landscape" &&
        args[0] instanceof HTMLImageElement &&
        args[0].src.includes("/sprites/front/")
      )
        window.opponentFootprints.push([
          Number(this.canvas.dataset.beat || 0),
          args[5],
        ]);
      return native.apply(this, args);
    };
  });
  await p.locator("#answer").fill("unlisted answer");
  await p.locator("#answer-form").evaluate((f) => f.requestSubmit());
  await ui(p, "#next");
  await sleep(1100);
  assert.match(
    await p.locator(".verdict").innerText(),
    /Charmander's attack missed!/,
  );
  await audit(p, "Miss and counterattack");
  const marks = await p.evaluate(() => window.opponentFootprints),
    zero = marks.find(([beat]) => beat === 0);
  assert(
    zero &&
      marks.some(([beat, x]) => [3, 4].includes(beat) && x === zero[1] + 5) &&
      marks.some(([beat, x]) => [8, 9, 10].includes(beat) && x === zero[1] - 4),
    "Live opponent sidestep and counterattack " + JSON.stringify(marks),
  );
  await p.emulateMedia({ reducedMotion: "reduce" });
  await p.locator("#next").click();
  await ui(p, "#answer");
  await p.evaluate(() => (window.opponentFootprints = []));
  await p.locator("#answer-form").evaluate((f) => f.requestSubmit());
  await ui(p, "#next");
  await sleep(250);
  assert.equal(
    new Set(
      (await p.evaluate(() => window.opponentFootprints)).map((r) => r[1]),
    ).size,
    1,
  );
  await audit(p, "Reduced motion feedback");
  await p.locator("#home-key").click();
  await p.locator("#leave").click();
  await ui(p, "#launch");
  const old = await (
    await post(p, base + "/api/sessions", { mode: "unlimited", seconds: 0 })
  ).json();
  await p.goto(base + "/#run/" + old.id);
  await ui(p, "#old-start");
  await audit(p, "Legacy ready");
  await p.locator("#old-start").click();
  await ui(p, "#old-guess");
  await audit(p, "Legacy active");
  await p.locator("#old-skip").click();
  await ui(p, "#old-next");
  await audit(p, "Legacy round result");
  await p.goto(base + "/#battle/missing-run");
  await ui(p, "#retry");
  await audit(p, "Unavailable field");
  await p.locator("#home-key").click();
  await ui(p, "#launch");
  await ctx.close();
}
async function motionShots(browser, base, sizes, out, metrics, release, facts) {
  for (const [move, partner] of [
    ["tackle", 4],
    ["scratch", 4],
    ["slash", 4],
    ["quick-attack", 25],
  ]) {
    for (const [width, height] of sizes) {
      const ctx = await browser.newContext({ viewport: { width, height } });
      try {
        await ctx.addInitScript(() =>
          localStorage.setItem("pokeguess:trainer", JSON.stringify("Trainer")),
        );
        const p = await ctx.newPage();
        await p.goto(base);
        await ui(p, "#launch");
        const s = await (
          await post(p, base + "/api/battle/runs", {
            mode: "unlimited",
            difficulty: "easy",
            partner,
          })
        ).json();
        assert(s.id, JSON.stringify(s));
        await p.goto(base + "/#battle/" + s.id);
        await ui(p, "#begin");
        await p.locator("#begin").click();
        await ui(p, "#answer");
        if (await p.locator("[role=radio]").count())
          await p.locator('[role=radio][data-move="' + move + '"]').click();
        const prompt = await p.locator(".typed").getAttribute("aria-label"),
          q = Object.values(release.questions).find(
            (q) => q.text === prompt && q.difficulty === "easy",
          );
        const k = q.answers.find(
          (k) =>
            q.answers.filter((a) => facts[a].name === facts[k].name).length ===
            1,
        );
        await p.locator("#answer").fill(facts[k].name);
        await p.evaluate(() => document.fonts.ready);
        await p.clock.install();
        await p.clock.pauseAt(
          new Date((await p.evaluate(() => Date.now())) + 1000),
        );
        await p.locator("#answer-form").evaluate((f) => f.requestSubmit());
        for (let i = 0; i < 100 && !(await p.locator("#next").count()); i++)
          await sleep(30);
        assert.equal(await p.locator("#next").count(), 1);
        await p.clock.runFor(320);
        for (
          let step = 0;
          step < 5 &&
          Number(await p.locator("#landscape").getAttribute("data-beat")) < 4;
          step++
        )
          await p.clock.runFor(16);
        assert.equal(
          await p.locator("#landscape").getAttribute("data-move"),
          move,
        );
        assert.equal(
          await p.locator("#landscape").getAttribute("data-beat"),
          "4",
        );
        assert.match(await p.locator(".verdict").innerText(), / used /);
        await auditPixels(p, "Mid-frame " + move);
        const name = "move-" + move + "-" + width + "x" + height + ".png";
        await p.screenshot({ path: path.join(out, name), animations: "allow" });
        metrics.screens.push(name);
      } finally {
        await ctx.close();
      }
    }
  }
}
module.exports = {
  seed,
  welcome,
  grid,
  geometry,
  homeChecks,
  guardChecks,
  motionShots,
};
