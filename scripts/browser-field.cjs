const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {gunzipSync} = require("node:zlib");

const root = path.resolve(__dirname, "..");
const facts = JSON.parse(gunzipSync(fs.readFileSync(path.join(root, "battle/data/facts.json.gz"))));
const questions = Object.values(JSON.parse(gunzipSync(fs.readFileSync(path.join(root, "battle/data/release.json.gz")))).questions);
const masks = JSON.parse(gunzipSync(fs.readFileSync(path.join(root, "battle/data/silhouettes.json.gz"))));
const maskNames = new Map(Object.entries(masks).map(([id, bits]) => [bits, facts["pokemon-species-" + id].name]));
const rules = require("../battle/rules.json");
const families = require("../battle/data/partner-families.json").families;
const sizes = [[360,640], [390,844], [768,1024], [1440,900]];
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function request(ctx, base, method, endpoint, data) {
  const response = await ctx.request.fetch(base + endpoint, {
    method, data, headers:{Origin:base, "X-Atlas-Request":"1"}
  });
  if (!response.ok()) throw new Error(method + " " + endpoint.replace(/\/runs\/[^/]+/, "/runs/<battle>") +
    " returned " + response.status() + ": " + (await response.text()).slice(0,120));
  return response.json();
}
async function enroll(ctx, base, species=4, name="Red") {
  await request(ctx,base,"GET","/api/v1/me");
  await request(ctx,base,"PUT","/api/v1/me/name",{name});
  return request(ctx,base,"POST","/api/v1/partners",{rootSpeciesId:species});
}
function answerFor(text, difficulty, hint) {
  const variants = questions.filter(prompt => prompt.text===text && prompt.difficulty===difficulty && (!hint || prompt.era===hint));
  assert(variants.length, "Unrecognized "+difficulty+" prompt: "+text);
  const keys = variants[0].answers.filter(key => variants.every(q =>
    q.answers.includes(key) && q.answers.filter(k => facts[k].name===facts[key].name).length===1));
  assert(keys.length,"No independent canonical answer in fixture");
  keys.sort((a,b) => facts[a].fame-facts[b].fame || facts[a].name.length-facts[b].name.length);
  return facts[keys[0]].name;
}
async function silhouetteName(ctx, url) {
  const image = await ctx.request.get(url);
  assert(image.ok(), "The silhouette must load for its player");
  const name = maskNames.get((await image.body()).toString("base64"));
  assert(name, "Unknown silhouette artwork");
  return name;
}
async function visibleAnswer(page, difficulty) {
  const image = page.locator('.silhouette-window img[src$="/silhouette.png"]');
  if (await image.count()) return silhouetteName(page.context(), new URL(await image.getAttribute("src"), page.url()).href);
  return answerFor(await page.locator(".typed").getAttribute("aria-label"), difficulty,
    await page.locator(".round-panel .era").first().textContent());
}
async function seedWins(ctx,base,number,difficulty="easy") {
  let state = await request(ctx,base,"POST","/api/battle/runs",{mode:"unlimited",difficulty});
  const endpoint = "/api/battle/runs/" + state.id;
  for (let i=1;i<=number;i++) {
    const active = await request(ctx,base,"POST",endpoint+"/start",{index:i});
    state = await request(ctx,base,"POST",endpoint+"/answer",{
      index:i,token:active.round.token,text:active.round.silhouette
        ? await silhouetteName(ctx, base + active.round.silhouette) : answerFor(active.round.text,difficulty,active.round.era)
    });
    assert.equal(state.hits,i,"Fixture answer failed for "+active.round.text+" ("+state.status+")");
  }
  return state;
}
async function tabTo(page, selector) {
  const el = page.locator(selector).first();
  await el.waitFor();
  for (let i=0;i<250;i++) {
    if (await el.evaluate(node => node===document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  throw Error("Tab order cannot reach " + selector);
}
async function keyPress(page, selector, key="Enter") {
  await tabTo(page,selector);
  await page.keyboard.press(key);
}
async function enterText(page, selector, text) {
  await tabTo(page,selector);
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText(text);
}
async function resize(page, width, height) {
  await page.setViewportSize({width,height});
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
  });
}
module.exports = {root, facts, rules, families, sizes, delay, request, enroll, answerFor, visibleAnswer, seedWins, tabTo, keyPress, enterText, resize};
