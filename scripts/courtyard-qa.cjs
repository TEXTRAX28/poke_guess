const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { auditPixels } = require("./pixel-audit.cjs");

const sizes = [[360, 640], [390, 844], [768, 1024], [1440, 900], [2560, 1080]];
const partners = [[10, "Caterpie"], [25, "Pikachu"], [95, "Onix"], [149, "Dragonite"]];
const apart = (a, b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;

async function measurements(page) {
  return page.evaluate(() => {
    const box = (selector) => document.querySelector(selector).getBoundingClientRect().toJSON();
    const landscape = document.querySelector("#landscape"), cs = box("#landscape").width / landscape.width;
    const cameraWidth = landscape.width, horizon = Math.round(landscape.height * .455);
    const hx = Math.round(cameraWidth * (cameraWidth < 180 ? .7 : .53)) * cs;
    const floor = (horizon + 4) * cs;
    const rect = (left, top, right, bottom) => ({left, top, right, bottom});
    const obstacles = Object.fromEntries([".wordmark img", ".subtitle", ".home-stats", "#how",
      "#launch", ".home-row", "#menu", "#settings", "#sound", ".home-footer"].map(s => [s,box(s)]));
    const img = document.querySelector(".sprite-crop img");
    const mark = document.querySelector(".wordmark img");
    const reachable = ["#companion","#change-partner"].every(selector=>{
      const b=box(selector);
      return !!document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.closest(selector);
    });
    const nativeScale = new DOMMatrixReadOnly(getComputedStyle(img).transform);
    return {
      hero: box("#companion"), art: box(".sprite-crop"), swap: box("#change-partner"),
      face: box(".swap-face"), title: box(".wordmark img"), obstacles, cs, k: nativeScale.a,
      ky: nativeScale.d, src: img.getAttribute("src"), pixelated: getComputedStyle(img).imageRendering, reachable,
      logoK: mark.getBoundingClientRect().width / mark.naturalWidth,
      headingWidth: box("h1.wordmark").width,
      emblem: rect(hx-4*cs, floor-30*cs, hx+4*cs, floor-22*cs),
      rightDoor: rect(hx+cs, floor-15*cs, hx+6*cs, floor-cs), floor: floor+2*cs,
    };
  });
}

async function select(page, id) {
  await page.getByRole("button", {name:"Change partner"}).click();
  await page.locator("dialog #partner-search").fill("#"+String(id).padStart(3,"0"));
  await page.locator("dialog [data-pick='"+id+"']").click();
  await page.locator("dialog").waitFor({state:"hidden"});
  await page.locator(".sprite-crop img").evaluate(img => img.decode());
  // Take a neutral frame after the puff and focus return have finished.
  await page.locator("#companion").evaluate(pet =>
    Promise.all(pet.getAnimations({subtree:true}).map(a => a.finished)));
  await page.evaluate(() => document.activeElement.blur());
}

function verify(m, width, height, actualBounds, profile, label) {
  assert(Number.isInteger(m.k) && m.k >= 1 && m.ky === m.k, label+" square scale");
  assert.equal(m.pixelated,"pixelated");
  assert.equal(m.art.width, actualBounds[2]*m.k, label+" cropped width");
  assert.equal(m.art.height, actualBounds[3]*m.k, label+" cropped height");
  assert((actualBounds[4] || actualBounds[3])*m.k >= 47*m.cs,
    label+" below historic height: "+JSON.stringify({k:m.k,actualBounds,cs:m.cs}));
  assert(m.art.height <= height*.38, label+" height cap");
  assert(m.hero.bottom === m.art.bottom && m.hero.bottom >= m.floor, label+" ground baseline");
  assert(m.hero.width >= 44 && m.hero.height >= 44, label+" tap size");
  assert(m.reachable,label+" touch hit testing");
  assert(m.swap.width === 44 && m.swap.height === 44 && m.face.width === 32 && m.face.height === 32);
  assert(apart(m.hero,m.swap), label+" partner and change button");
  for (const b of [m.hero, m.swap, m.title]) {
    assert(b.left >= 0 && b.right <= width && b.top >= 0 && b.bottom <= height,label+" viewport");
  }
  for (const b of [m.hero, m.swap]) {
    for (const [name,other] of Object.entries(m.obstacles)) assert(apart(b,other),label+" overlap "+name);
  }
  // The transparent corners of a trimmed image do not cover the façade.
  const edge = Buffer.from(profile, "base64");
  for (const landmark of [m.emblem, m.rightDoor]) {
    assert(apart(m.swap,landmark),label+" control on house");
    for (let row=0; row<edge.length; row++) {
      const top=m.art.top+row*m.k;
      if (edge[row] && top<landmark.bottom && top+m.k>landmark.top)
        assert(m.art.left+edge[row]*m.k<=landmark.left,label+" art on house");
    }
  }
  assert(Number.isInteger(m.logoK) && m.logoK >= 1, label+" logo scale");
  assert.equal(m.headingWidth,m.title.width,label+" semantic title width");
  if (width === 360) assert(m.title.width >= 280);
}

async function checkRoster(page, manifest) {
  return page.evaluate(async (bounds) => {
    const failures = [];
    const scale = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--s"));
    const controls = Array.from(document.querySelectorAll(
      ".wordmark img,.subtitle,.home-stats,#how,#launch,.home-row,.utilities button:not([hidden]),.home-footer"
    ), el => el.getBoundingClientRect());
    const intersects = (a,b) => a.left<b.right && a.right>b.left && a.top<b.bottom && a.bottom>b.top;
    for (let n = 1; n <= 151; n++) {
      document.querySelector("#change-partner").click();
      const dialog = document.querySelector("dialog");
      const closed = new Promise(resolve => dialog.addEventListener("close", resolve, {once:true}));
      dialog.querySelector('[data-pick="' + n + '"]').click();
      await closed;
      const pet = document.querySelector("#companion");
      const k = Number(getComputedStyle(pet).getPropertyValue("--k"));
      const kind = pet.querySelector("img").getAttribute("src").split("/").at(-2);
      const b = bounds[kind][n];
      const crop = pet.querySelector(".sprite-crop").getBoundingClientRect();
      const swap = document.querySelector("#change-partner");
      const targets = [pet, swap];
      const obstructed = intersects(pet.getBoundingClientRect(),swap.getBoundingClientRect()) ||
        targets.some(button => {
          const box = button.getBoundingClientRect();
          const hit = document.elementFromPoint(box.x+box.width/2, box.y+box.height/2);
          return !button.contains(hit) || controls.some(other => intersects(box,other));
        });
      if (!Number.isInteger(k) || k*(b[4] || b[3]) < 47*scale || crop.height > innerHeight*.38 ||
          crop.left < 0 || crop.right > innerWidth || crop.top < 0 || crop.bottom > innerHeight || obstructed) {
        failures.push({n, kind, k, visible:crop.height, shortest:k*(b[4]||b[3]), old:47*scale});
      }
    }
    return failures;
  },manifest);
}

async function courtyard(browser, base, destination) {
  fs.mkdirSync(destination,{recursive:true});
  const context = await browser.newContext();
  await context.addInitScript(() => localStorage.setItem("pokeguess:trainer",JSON.stringify("Red")));
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror",e=>errors.push(e.message));
  const bounds = await (await context.request.get(base+"/assets/sprites/bounds.json")).json();
  const rows = [], rosterChecks = [];
  try {
    let start;
    const ready = new Promise(resolve => { start = resolve; });
    await page.route("**/api/battle/home",async route=>{
      await ready;
      await route.continue();
    },{times:1});
    await page.goto(base+"/#play");
    const loadingMark = page.getByRole("img",{name:"PokeGuess",exact:true});
    await loadingMark.waitFor();
    assert.equal(await loadingMark.getAttribute("src"),"/assets/pokeguess.png");
    assert.equal(await loadingMark.evaluate(async img=>{await img.decode();return img.clientWidth/img.naturalWidth;}),1);
    assert.equal(await page.locator(".loading .pixel-icon").count(),1);
    start();
    const title = page.getByRole("heading",{name:"PokeGuess",exact:true,level:1});
    await title.waitFor();
    assert.equal(await title.count(),1);
    for (const [width,height] of sizes) {
      await page.setViewportSize({width,height});
      await page.evaluate(()=>document.fonts.ready);
      let previous;
      for (const [id, name] of [...partners,[130,"Gyarados"]]) {
        await select(page,id);
        await auditPixels(page,name+" at "+width);
        const m=await measurements(page);
        const kind=m.src.split("/").at(-2);
        verify(m,width,height,bounds[kind][id],bounds.edge[kind+"/"+id],name+" "+width+"x"+height);
        if (previous) {
          assert.equal(m.art.bottom,previous.art.bottom,"Partner switch moved the feet");
          assert.deepEqual(m.obstacles,previous.obstacles,"Partner switch moved other UI");
        }
        previous=m;
        const file=width+"x"+height+"-"+String(id).padStart(3,"0")+"-"+name.toLowerCase()+".png";
        if (id !== 130) await page.screenshot({path:path.join(destination,file)});
        rows.push({width,height,id,name,k:m.k,visible:m.art.height,
          minimumFrame:(bounds[kind][id][4] || bounds[kind][id][3])*m.k,old:47*m.cs,
          feet:m.art.bottom,logoK:m.logoK,title:m.title,file:id===130?null:file});
      }
      await page.emulateMedia({reducedMotion:"reduce"});
      await page.locator('.sprite-crop img[src*="/front/"]').waitFor();
      const still=await measurements(page);
      verify(still,width,height,bounds.front[130],bounds.edge["front/130"],"Static Gyarados "+width);
      await page.emulateMedia({reducedMotion:"no-preference"});
      if (process.argv.includes("--all-partners")) {
        for (const preference of ["no-preference", "reduce"]) {
          await page.emulateMedia({reducedMotion:preference});
          const failures = await checkRoster(page,bounds);
          rosterChecks.push({width,height,preference,count:151,failures});
          console.log(width+"x"+height+" "+preference+": "+JSON.stringify(failures));
        }
        await page.emulateMedia({reducedMotion:"no-preference"});
      }
    }
    for (const [width,height] of [[568,320], [844,390]]) {
      await page.setViewportSize({width,height});
      await select(page,25);
      const m=await measurements(page);
      assert(m.reachable && m.art.bottom>=m.floor,"Landscape ground and hit targets");
      for (const box of [m.hero,m.swap]) {
        for (const other of Object.values(m.obstacles)) assert(apart(box,other),"Landscape control collision");
      }
    }
    const ratios=await page.evaluate(()=>{
      const cs=getComputedStyle(document.documentElement);
      const luminance=k=>{
        const hex=cs.getPropertyValue("--"+k).trim().slice(1);
        const [r,g,b]=hex.match(/../g).map(s=>parseInt(s,16)/255)
          .map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
        return .2126*r+.7152*g+.0722*b;
      };
      return Object.fromEntries(["cream","gold","sky","mist","pale","haze","sunlight","paper","cloud"]
        .map(key=>[key,Number(((luminance(key)+.05)/(luminance("ink")+.05)).toFixed(2))]));
    });
    assert(Object.values(ratios).every(r=>r>=3));
    assert.deepEqual(errors,[]);
    fs.writeFileSync(path.join(destination,"measurements.json"), JSON.stringify({rows,ratios,rosterChecks},null,2)+"\n");
    assert(rosterChecks.every(test=>!test.failures.length),"Full roster size and containment");
    console.log("Courtyard passed for 20 screenshots, Gyarados in motion and reduced motion, and all daylight bands.");
  } finally { await context.close(); }
}
module.exports = {courtyard};
