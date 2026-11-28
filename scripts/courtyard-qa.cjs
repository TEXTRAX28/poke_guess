const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { auditPixels } = require("./pixel-audit.cjs");

const sizes = [[360, 640], [390, 844], [768, 1024], [1440, 900], [2560, 1080]];
const heroes = new Map([[10, "Caterpie"], [25, "Pikachu"], [95, "Onix"], [130, "Gyarados"], [149, "Dragonite"], [208, "Steelix"]]);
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

async function courtyard(browser, base, destination, profiles) {
  fs.mkdirSync(destination, {recursive:true});
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const bounds = await (await ctx.request.get(base+"/assets/sprites/bounds.json")).json();
  const rows = [], errors = [];
  page.on("pageerror", error => errors.push(error.message));
  try {
    for (const [species, token] of Object.entries(profiles)) {
      const id = Number(species), name = heroes.get(id) || species;
      await ctx.addCookies([{name:"pokeguess_session", value:token, url:base}]);
      await page.goto(base + "/?courtyard=" + id + "#play");
      const image = page.locator(".sprite-crop img");
      await image.waitFor();
      await page.waitForFunction(n => new RegExp("/"+n+"[.]").test(document.querySelector(".sprite-crop img")?.src), id);
      await image.evaluate(img => img.decode());
      for (const [width,height] of sizes) {
        await page.setViewportSize({width,height});
        await page.evaluate(async () => { await document.fonts.ready; await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok))); });
        const m = await measurements(page);
        const kind = m.src.split("/").at(-2);
        const label = name + " at " + width + "x" + height;
        verify(m,width,height,bounds[kind][id],bounds.edge[kind+"/"+id],label);
        let file = null;
        if (heroes.has(id)) {
          await auditPixels(page,label);
          file = width + "x" + height + "-" + id + "-" + name.toLowerCase() + ".png";
          await page.screenshot({path:path.join(destination,file)});
        }
        rows.push({id, width, height, k:m.k, pose:kind, minimumFrame:m.k*(bounds[kind][id][4]||bounds[kind][id][3]),
          visible:m.art.height, previousMinimum:47*m.cs, feet:m.art.bottom, file});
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
    fs.writeFileSync(path.join(destination,"measurements.json"), JSON.stringify({rows,ratios},null,2)+"\n");
    assert.equal(rows.length,Object.keys(profiles).length*sizes.length);
    console.log("Verified", Object.keys(profiles).length, "server-owned forms at", sizes.length, "courtyard sizes.");
  } finally { await ctx.close(); }
}
module.exports = {courtyard};
