/* Exercise the real browser, server and a private SQLite database; keep credentials out of evidence. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {createHash} = require("node:crypto");
const {spawn,spawnSync} = require("node:child_process");
const {once} = require("node:events");
const {chromium} = require("playwright-core");
const {root, sizes, resize, delay} = require("./browser-field.cjs");
const {auditPixels} = require("./pixel-audit.cjs");
const {auditOverlap} = require("./ui-audit.cjs");
const field = require("./field-qa.cjs");
const {resultButtons,clipboard} = require("./result-buttons-qa.cjs");
const journeys = require("./round4-journeys.cjs");
const evidence = process.argv.includes("--evidence");
const scratch = fs.mkdtempSync(path.join(os.tmpdir(),"pokeguess-field-"));
const publish = evidence && !process.env.POKEGUESS_QA_OUTPUT;
const out = process.env.POKEGUESS_QA_OUTPUT || (publish ? path.join(scratch,"verified") : path.join(root,".qa/round4/evidence"));
const screens = path.join(out,"screens");
const database = path.join(scratch,"browser.sqlite3");
const testEnv = {...process.env, POKEGUESS_DB:database, DATABASE_URL:"", POKEGUESS_ORIGIN:"", POKEGUESS_ENV:"test"};
const python = process.env.PYTHON || (process.platform==="win32" && fs.existsSync(path.join(root,"var/devtools/Scripts/python.exe"))
  ? path.join(root,"var/devtools/Scripts/python.exe") : "python");
const base = "http://127.0.0.1:" + (process.env.POKEGUESS_QA_PORT || "8891");
const metrics = {screens:[], overlaps:[], keyboard:[], progression:[], primaryActions:[], checks:[]};

async function shot(page, name, options={}) {
  const original = page.viewportSize();
  const visualWidths = options.sizes || sizes;
  if (await page.locator(".typed").isVisible()) {
    await page.waitForFunction(()=>document.querySelector("#typed")?.textContent===document.querySelector(".typed")?.getAttribute("aria-label"));
  }
  for (const [w,h] of visualWidths) {
    if (options.frozen) {
      await page.setViewportSize({width:w,height:h});
      await page.clock.runFor(32);
      await page.evaluate(() => document.fonts.ready);
    } else await resize(page,w,h);
    if (name==="first-partner") await field.checkPickerFrame(page);
    if (options.skipScroll!==true) await page.evaluate(() => {
      for (const pane of document.querySelectorAll(".scroll-pane,.round-panel,dialog[open]")) pane.scrollTop=0;
    });
    if (["wrong-try","last-try"].includes(name)) await page.locator("#try-status").evaluate(el=>el.scrollIntoView({block:"nearest"}));
    const note = name+" "+w+"x"+h;
    await auditPixels(page,note);
    await auditOverlap(page,note);
    if (name==="first-partner" || name==="partner") await field.grid(page);
    if (["home","battle","pokedex-entries"].includes(name)) await field.geometry(page,name,w,h);
    if (["encounter","battle","wrong-try","last-try","miss","accepted","low-hp","escape-warning","timeout"].includes(name) || name.startsWith("battle-partner-")) {
      (metrics.battleActors ||= []).push({screen:note,actors:await field.actors(page,note)});
    }
    if (["xp-tally","result","loss-result"].includes(name)) {
      (metrics.xpVisibility ||= []).push({screen:note,...await field.checkXp(page,name==="xp-tally")});
    }
    assert(await page.evaluate(() => document.documentElement.scrollWidth===innerWidth &&
      document.documentElement.scrollHeight===innerHeight),note+" page overflow");
    metrics.overlaps.push(note);
    const filename=name+"-"+w+"x"+h+".png";
    await page.screenshot({path:path.join(screens,filename),animations:"allow"});
    if (!metrics.screens.includes(filename)) metrics.screens.push(filename);
  }
  if (options.frozen) { await page.setViewportSize(original); await page.clock.runFor(16); }
  else await resize(page,original.width,original.height);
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

function seedXp(player, partner, xp) {
  const made = spawnSync(python, ["-m","devtools.progress","set-xp","--player",player,"--root",String(partner),"--xp",String(xp)],
    {cwd:root, env:{...testEnv,POKEGUESS_ENV:"development"},encoding:"utf8",windowsHide:true});
  assert.equal(made.status,0,made.stderr);
}
function readProfiles(all) {
  const ids=all?[]:[10,25,95,130,149,208].map(String);
  const result=spawnSync(python,["-m","scripts.browser_fixtures",database,...ids],
    {cwd:root,env:testEnv,encoding:"utf8",windowsHide:true});
  assert.equal(result.status,0,result.stderr);
  return JSON.parse(result.stdout);
}
function resultFixtures(count) {
  const result=spawnSync(python,["-m","scripts.browser_fixtures",database,"--results",String(count)],
    {cwd:root,env:testEnv,encoding:"utf8",windowsHide:true});
  assert.equal(result.status,0,result.stderr);
  return JSON.parse(result.stdout);
}
async function tallActors(browser) {
  const fixtures=spawnSync(python,["-m","scripts.browser_fixtures",database,"4","130","149","208","--actors"],
    {cwd:root,env:testEnv,encoding:"utf8",windowsHide:true});
  assert.equal(fixtures.status,0,fixtures.stderr);
  const names={4:"charmander",130:"gyarados",149:"dragonite",208:"steelix"};
  for(const [species,{cookie,run}] of Object.entries(JSON.parse(fixtures.stdout))) {
    const ctx=await browser.newContext({viewport:{width:360,height:640}});
    try {
      await ctx.addCookies([{name:"pokeguess_session",value:cookie,url:base}]);
      const page=await ctx.newPage(); await field.watchActors(page);
      await page.goto(base+"/#battle/"+run);
      await page.locator("#begin").click();
      await page.locator("#answer").waitFor();
      const screen="battle-partner-"+names[species];
      await shot(page,screen);
      const captures=metrics.battleActors.filter(row=>row.screen.startsWith(screen+" "));
      assert.equal(captures.length,sizes.length);
      for(const row of captures) {
        assert.equal(row.actors.find(a=>a.pose==="back").species,Number(species));
        assert.equal(row.actors.find(a=>a.pose==="front").species,131);
      }
    } finally {await ctx.close();}
  }
}
function saveReport() {
  fs.mkdirSync(out,{recursive:true});
  fs.writeFileSync(path.join(out,"checks.json"),JSON.stringify(metrics,null,2)+"\n");
}
async function main() {
  fs.mkdirSync(screens,{recursive:true});
  let source=root;
  if (!process.argv.includes("--workspace")) {
    const zip=path.join(root,"dist/pokeguess.zip");
    assert(fs.existsSync(zip),"Build the release first or choose --workspace.");
    metrics.release={artifact:"pokeguess.zip",bytes:fs.statSync(zip).size,
      sha256:createHash("sha256").update(fs.readFileSync(zip)).digest("hex")};
    source=path.join(scratch,"release");
    const unpack=spawnSync(python,["-m","zipfile","-e",zip,source],{encoding:"utf8",windowsHide:true});
    assert.equal(unpack.status,0,unpack.stderr);
  }
  const service=spawn(python,["run.py","--port",new URL(base).port],{cwd:source,windowsHide:true,
    env:testEnv,
    stdio:["ignore","ignore","pipe"]});
  let log="", browser;
  service.stderr.on("data",chunk=>{log=(log+chunk).slice(-3500);});
  try {
    let ready=false;
    for(let attempt=0;attempt<70&&!ready;attempt++) {
      if(service.exitCode!==null) throw Error(log);
      try {ready=(await fetch(base+"/api/v1/me")).ok;} catch {}
      if(!ready) await delay(150);
    }
    assert(ready,"The disposable game did not start");
    browser=await chromium.launch({headless:true,executablePath:process.env.POKEGUESS_CHROME ||
      (process.platform==="win32"?"C:/Program Files/Google/Chrome/Application/chrome.exe":undefined)});
    const section=process.env.POKEGUESS_E2E_SECTION || (process.argv.includes("--courtyard-evidence")?"courtyard":
      process.argv.includes("--moves-evidence")?"moves":"all");
    const run=async (name,task) => {
      if(section!=="all" && section!==name)return;
      console.log("Checking "+name);
      await task(); saveReport();
    };
    const args={browser,base,shot,metrics,seedXp};
    await run("layout",()=>journeys.layout(args));
    await run("battle-actors",()=>tallActors(browser));
    await run("controls",()=>journeys.controls(args));
    await run("keyboard",()=>journeys.keyboard(args));
    await run("evolution",()=>journeys.evolution(args));
    let results;
    await run("result-buttons",()=>resultButtons(browser,base,metrics,results=resultFixtures(36)));
    await run("clipboard",()=>clipboard(browser,base,metrics,results||resultFixtures(4)));
    await run("navigation",()=>field.guardChecks(browser,base,auditPixels,shot));
    await run("courtyard",async()=>{
      const profiles=readProfiles(section==="all" || process.argv.includes("--all-partners"));
      await require("./courtyard-qa.cjs").courtyard(browser,base,path.join(out,"courtyard"),profiles);
      metrics.courtyard={forms:Object.keys(profiles).length,sizes:5};
    });
    await run("moves",async()=>{
      await field.motionShots(browser,base,sizes,screens,metrics);
    });
    await run("display",async()=>{
      const ctx=await browser.newContext({viewport:{width:390,height:844}});
      try {await require("./browser-field.cjs").enroll(ctx,base);const page=await ctx.newPage();await page.goto(base);
        await page.locator("#companion").waitFor();await contrast(page);await perf(ctx,page);
      } finally {await ctx.close();}
    });
    if (publish) {
      const destination=path.join(root,"docs/round4");
      fs.mkdirSync(destination,{recursive:true});
      for (const folder of ["screens","courtyard"]) {
        const from=path.join(out,folder);
        if (fs.existsSync(from)) fs.cpSync(from,path.join(destination,folder),{recursive:true});
      }
      // Update the certification for a complete release only after every check and image succeeded.
      if (section==="all") fs.copyFileSync(path.join(out,"checks.json"),path.join(destination,"checks.json"));
    }
    console.log("Passed "+section+"; "+metrics.screens.length+" screens.");
  } finally {
    saveReport();
    if(browser)await browser.close();
    const exit=service.exitCode===null?once(service,"exit"):Promise.resolve();
    service.kill(); await exit;
    const target=fs.realpathSync(scratch), parent=fs.realpathSync(os.tmpdir());
    assert.equal(path.dirname(target),parent);
    assert(path.basename(target).startsWith("pokeguess-field-"));
    fs.rmSync(target,{recursive:true,force:true,maxRetries:3,retryDelay:150});
  }
}
main().catch(error=>{ console.error(error); process.exitCode=1; });
