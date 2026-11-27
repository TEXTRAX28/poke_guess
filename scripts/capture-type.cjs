const {chromium} = require("playwright-core");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const assert = require("node:assert/strict");

async function capture() {
  const root = path.resolve(__dirname, "..");
  const browser = await chromium.launch({headless:true, executablePath:process.env.POKEGUESS_CHROME ||
    (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : undefined)});
  try {
    const page = await browser.newPage({viewport:{width:2120,height:1200},deviceScaleFactor:1});
    await page.goto(pathToFileURL(path.join(root,"docs/font-specimen.html")).href);
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator("article").count(),7);
    assert.equal(await page.locator(".size").count(),28);
    assert.equal(await page.locator(".size p").count(),168);
    assert(await page.evaluate(() => [...document.fonts].every(font=>font.status==="loaded")));
    await page.screenshot({path:path.join(root,"docs/font-specimen.png"),fullPage:true});
    console.log("Captured the 24 candidate specimens and four shipped-face comparisons in Chrome.");
  } finally {
    await browser.close();
  }
}
capture().catch(error => { console.error(error); process.exitCode = 1; });
