/* Render the production stylesheet, every shipped text character and real form values before packaging. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { gunzipSync } = require("node:zlib");
const { chromium } = require("playwright-core");
const { auditPixels, auditRenderedFonts } = require("./pixel-audit.cjs");

const root = path.resolve(__dirname, "..");
const assets = path.join(root, "web", "assets");
const escape = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

async function check() {
  const points = new Set("Coastal species Poni Copy Il1 O0 5S 8B 7T é♀♂'.:-·/# 日本語 𓀀");
  for (const filename of ["facts.json.gz", "release.json.gz"]) {
    const text = gunzipSync(fs.readFileSync(path.join(root, "battle/data", filename))).toString("utf8");
    JSON.parse(text, (_, value) => {
      if (typeof value === "string") for (const c of value) points.add(c);
      return value;
    });
  }
  for (const filename of fs.readdirSync(assets).filter(name => name.endsWith(".js") && name !== "pixel-glyphs.js")) {
    const js = fs.readFileSync(path.join(assets, filename), "utf8");
    for (const c of js) points.add(c);
  }
  const chars = [...points].filter(c => c.codePointAt(0) >= 32).join("");
  const html = '<!doctype html><html lang="en"><meta charset="utf-8"><link rel="stylesheet" href="/assets/battle.css">' +
    '<main><h1 class="typed">Coastal species</h1><p id="characters">' + escape(chars) + '</p>' +
    '<label class="field-stack">Trainer name<input class="field-input" value="Pokémon 太郎"></label>' +
    '<label class="field-stack">Your answer<input class="field-input" placeholder="Pokémon or Pokédex number"></label></main></html>';
  const serve = http.createServer((req,res) => {
    const uri = new URL(req.url, "http://localhost").pathname;
    if (uri === "/") {
      res.writeHead(200, {"content-type":"text/html; charset=utf-8"}).end(html);
      return;
    }
    if (!/^\/assets\/(?:[a-z_0-9-]+\.css|fonts\/[a-z_0-9.-]+\.(?:css|woff))$/.test(uri)) {
      res.writeHead(404).end();
      return;
    }
    const filename = path.join(root, "web", uri);
    if (!fs.existsSync(filename)) { res.writeHead(404).end(); return; }
    res.writeHead(200, {"content-type": filename.endsWith(".css") ? "text/css" : "font/woff"});
    fs.createReadStream(filename).pipe(res);
  });
  await new Promise(resolve => serve.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({headless:true, executablePath:process.env.POKEGUESS_CHROME ||
      (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : undefined)});
    const page = await browser.newPage();
    await page.goto("http://127.0.0.1:" + serve.address().port);
    await auditPixels(page, "Shipped text and controls");
    // This deliberately invalid rendering must trip the CDP check even if the CSS spelling is unchanged.
    await page.route("**/*.woff", route => route.abort());
    await page.reload();
    await assert.rejects(auditRenderedFonts(page, "Missing bundled files"), /unapproved font/);
    console.log("Verified one locally rendered family for " + chars.length + " distinct source characters and form text; the missing-font control failed as expected.");
  } finally {
    if (browser) await browser.close();
    serve.closeAllConnections();
    await new Promise(resolve => serve.close(resolve));
  }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
