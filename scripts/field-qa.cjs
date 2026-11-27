const assert = require("node:assert/strict");
const path = require("node:path");
const { auditPixels } = require("./pixel-audit.cjs");
const { families, enroll, answerFor, delay: sleep } = require("./browser-field.cjs");
const ui = (page, selector) => page.locator(selector).first().waitFor({state:"visible", timeout:15000});

// Instrument real image draws. The engine crops each source to its opaque
// pixels, so the measured bounds exclude the transparent PNG margins.
async function watchActors(page) {
  await page.addInitScript(() => {
    const drawImage=CanvasRenderingContext2D.prototype.drawImage;
    window.fieldActors={};
    CanvasRenderingContext2D.prototype.drawImage=function(...args) {
      const [img,,,sw,sh,x,y,w,h]=args;
      if(this.canvas.id==="landscape" && img instanceof HTMLImageElement && args.length===9) {
        const match=/\/sprites\/(front|back)\/(\d+)\.png$/.exec(img.src);
        if(match) {
          const rect=this.canvas.getBoundingClientRect(), transform=this.getTransform();
          const a=transform.transformPoint({x,y}), b=transform.transformPoint({x:x+w,y:y+h});
          const sx=rect.width/this.canvas.width, sy=rect.height/this.canvas.height;
          window.fieldActors[match[1]]={species:Number(match[2]),sw,sh,viewport:[innerWidth,innerHeight],
            left:rect.left+Math.min(a.x,b.x)*sx,top:rect.top+Math.min(a.y,b.y)*sy,
            right:rect.left+Math.max(a.x,b.x)*sx,bottom:rect.top+Math.max(a.y,b.y)*sy};
        }
      }
      return drawImage.apply(this,args);
    };
  });
}
async function actors(page, note) {
  await page.waitForFunction(()=>["front","back"].every(pose=>{
    const a=window.fieldActors?.[pose];
    return a && a.viewport[0]===innerWidth && a.viewport[1]===innerHeight;
  }));
  const observations=await page.evaluate(()=>({
    actors:window.fieldActors,
    blocks:[...document.querySelectorAll(".utilities button,.nameplate,.battle-box")].filter(el=>el.offsetWidth)
      .map(el=>({name:el.id||el.className,...el.getBoundingClientRect().toJSON()})),
    width:innerWidth,height:innerHeight
  }));
  assert(observations.actors.front && observations.actors.back,note+" two opaque actor draws");
  const rows=[];
  for(const [pose,box] of Object.entries(observations.actors)) {
    const scale=(box.right-box.left)/box.sw;
    assert(Math.abs(scale-Math.round(scale))<.001 && Math.abs((box.bottom-box.top)/box.sh-scale)<.001 && scale>=.999,
      note+" integer sprite scale: "+JSON.stringify(box));
    assert(box.top>=0 && box.left>=0 && box.right<=observations.width && box.bottom<=observations.height,
      note+" clipped sprite: "+JSON.stringify(box));
    for(const block of observations.blocks) assert(box.right<=block.left || block.right<=box.left ||
      box.bottom<=block.top || block.bottom<=box.top,note+" "+pose+" overlaps "+block.name+" "+JSON.stringify({box,block}));
    rows.push({pose,...box,scale:Math.round(scale)});
  }
  return rows;
}
async function checkXp(page, filling) {
  const values=await page.locator(".xp-progress").evaluate(el=>{
    const parts=[...el.querySelectorAll("strong,span,progress")];
    const boxes=parts.map(part=>part.getBoundingClientRect());
    const visible=boxes.every((r,i)=>r.top>=0 && r.left>=0 && r.right<=innerWidth && r.bottom<=innerHeight &&
      parts[i].contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)));
    return {visible,gained:el.querySelector("strong").textContent,level:el.querySelector("span").textContent,
      value:el.querySelector("progress").value,tally:!!document.querySelector("#skip-tally")};
  });
  assert(values.visible,"XP award, level and bar must all be visible: "+JSON.stringify(values));
  if(filling) assert(values.tally && values.value>0 && /XP \+[1-9]/.test(values.gained),JSON.stringify(values));
  return values;
}

async function checkPickerFrame(page) {
  const metrics=await page.locator("dialog[open]").evaluate(dialog => {
    const bounds=dialog.getBoundingClientRect();
    const inside=selector=>{
      const node=dialog.querySelector(selector), rect=node.getBoundingClientRect();
      return rect.top>=bounds.top && rect.bottom<=bounds.bottom && rect.left>=bounds.left && rect.right<=bounds.right &&
        node.contains(document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2));
    };
    return {scroll:dialog.scrollTop,title:inside("#dialog-title"),close:inside("#close"),
      confirm:inside("#first-partner"),grid:dialog.querySelector("#roster").getBoundingClientRect().height>=96};
  });
  assert.deepEqual(metrics,{scroll:0,title:true,close:true,confirm:true,grid:true},
    "First picker must show the complete title, close and confirmation on entry: "+JSON.stringify(metrics));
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
  assert.equal(report.count, families.length);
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
      footerControls: Array.from(document.querySelectorAll(".home-footer a, .home-footer button"))
        .filter(el => el.checkVisibility())
        .map(el => el.getBoundingClientRect().toJSON()),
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
    assert(data.footerControls.every(rect => rect.left >= 0 && rect.right <= w),
      "Home footer controls clipped at " + w);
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
      data.box.top >= 0 && data.box.bottom <= h && data.timer.bottom <= data.input.top,
      "Battle panel order or viewport at " + w
    );
    const field = p.locator("#answer");
    await field.scrollIntoViewIfNeeded();
    assert(await field.evaluate(el => {
      const input=el.getBoundingClientRect(), panel=el.closest(".battle-box").getBoundingClientRect();
      return input.top>=panel.top && input.bottom<=panel.bottom;
    }), "The answer must be reachable inside the panel");
    assert(data.util.bottom <= data.box.top, "Home overlaps battle at " + w);
  }
}
const post = (page, url, data) =>
  page.request.post(url, {
    data,
    headers: { "X-Atlas-Request": "1", Origin: new URL(url).origin },
  });
async function guardChecks(browser, base, audit, shot) {
  const ctx = await browser.newContext({
    viewport: { width: 360, height: 640 },
  });
  await enroll(ctx,base);
  const p = await ctx.newPage();
  await watchActors(p);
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
      assert.match(await p.locator("#launch").innerText(), /resume/i);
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
      await shot(p,"timeout");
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
  for (const guess of ["bad guess one","bad guess two","bad guess three"]) {
    await p.locator("#answer").fill(guess);
    await p.locator("#answer-form").evaluate(form => form.requestSubmit());
    await sleep(435);
  }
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
      marks.some(([beat, x]) => [3, 4].includes(beat) && Math.abs(x-zero[1]-5)<0.001) &&
      marks.some(([beat, x]) => [8, 9, 10].includes(beat) && Math.abs(x-zero[1]+4)<0.001),
    "Live opponent sidestep and counterattack " + JSON.stringify(marks),
  );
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
async function motionShots(browser, base, sizes, out, metrics) {
  for (const [move, partner] of [
    ["tackle", 4],
    ["scratch", 4],
    ["slash", 4],
    ["quick-attack", 172],
  ]) {
    for (const [width, height] of sizes) {
      const ctx = await browser.newContext({ viewport: { width, height } });
      try {
        await enroll(ctx,base,partner);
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
        const prompt = await p.locator(".typed").getAttribute("aria-label");
        const hint = await p.locator(".round-panel > .era").first().textContent();
        await p.locator("#answer").fill(answerFor(prompt,"easy",hint));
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
module.exports = { grid, checkPickerFrame, geometry, guardChecks, motionShots,watchActors,actors,checkXp };
