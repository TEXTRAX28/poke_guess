const assert = require("node:assert/strict");
const {delay, answerFor} = require("./browser-field.cjs");
const {firstPointer} = require("./ui-audit.cjs");

const actions = {
  copy: "#share",
  daily: '[data-action="daily"]',
  unlimited: '[data-action="unlimited"]',
  pokedex: '[data-action="pokedex"]',
};
async function actionWorked(page, name) {
  if (name === "copy") {
    await page.waitForFunction(() => document.querySelector("#share")?.textContent.trim()==="COPIED" ||
      document.querySelector("dialog[open] #copy-caption"));
  } else if (name === "pokedex") await page.locator("#dex-search").waitFor();
  else await page.waitForURL("**/#difficulty/"+name);
}
async function opened(browser,base,entry,device,state,clipboardMode,evolved=false) {
  const touch = device==="touch";
  const ctx = await browser.newContext({
    viewport:touch?{width:390,height:844}:{width:1440,height:900},
    isMobile:touch, hasTouch:touch, permissions:["clipboard-read","clipboard-write"]
  });
  try {
    await ctx.addCookies([{name:"pokeguess_session",value:state.cookie,url:base}]);
    await ctx.addInitScript(mode => {
      window.resultMounts = new Set();
      window.firstGesture = [];
      window.legacyCalls = 0;
      new MutationObserver(() => {
        const button = document.querySelector(".result-sheet #share");
        if (button) window.resultMounts.add(button);
      }).observe(document,{subtree:true,childList:true});
      for (const kind of ["pointerdown","pointerup","click"]) document.addEventListener(kind, event => {
        const target=event.target.closest("button");
        window.firstGesture.push({kind, target:target?.id||target?.dataset.action||event.target.tagName,trusted:event.isTrusted});
      },true);
      if (mode) {
        if (mode === "missing") Object.defineProperty(navigator,"clipboard",{value:undefined,configurable:true});
        else Object.defineProperty(navigator,"clipboard",{value:{writeText:() => Promise.reject(Error("Denied"))},configurable:true});
        const copy = document.execCommand.bind(document);
        document.execCommand = (command,...args) => {
          if (command === "copy") window.legacyCalls++;
          return mode === "manual" ? false : copy(command,...args);
        };
      }
    },clipboardMode);
    const page=await ctx.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(base+"/#"+(entry==="battle"?"battle":"result")+"/"+state.id);
    if (entry==="battle") {
      await page.locator("#next").click();
      const question = page.locator(".typed");
      await question.waitFor();
      await page.locator("#answer").fill(answerFor(await question.getAttribute("aria-label"),"easy",await page.locator(".round-panel > .era").first().textContent()));
      await page.locator("#submit").click();
    }
    if(evolved) {
      await page.locator("[data-evolution-confirm]").waitFor();
      await firstPointer(page,page.locator('label:has(input[value="135"])'),device);
      await firstPointer(page,page.locator("[data-evolution-confirm]"),device,true);
      await page.locator("[data-evolution-skip]").waitFor();
      await firstPointer(page,page.locator("[data-evolution-skip]"),device,true);
      await page.locator("[data-evolution-continue]").waitFor();
      await firstPointer(page,page.locator("[data-evolution-continue]"),device,true);
    }
    await page.locator(".result-sheet #share").waitFor();
    return {ctx,page,state};
  } catch (error) { await ctx.close(); throw error; }
}

async function resultButtons(browser,base,metrics,fixtures) {
  const rows=metrics.firstResultActions=[];
  for (const entry of ["battle","direct"]) for (const device of ["mouse","touch"]) {
    for (const pause of [0,5000]) for (const border of [false,true]) {
      // Independent accounts and tabs keep all four actions genuine first gestures.
      const checks=await Promise.allSettled(Object.entries(actions).map(async ([name,selector]) => {
        const {ctx,page}=await opened(browser,base,entry,device,fixtures[entry].pop());
        try {
          if (pause) await delay(pause);
          const button=page.locator(".result-sheet "+selector);
          await button.evaluate(el => {window.firstGesture=[]; window.resultAction=el;});
          await firstPointer(page,button,device,border);
          await actionWorked(page,name);
          const result=await page.evaluate(() => ({mounts:window.resultMounts.size, events:window.firstGesture}));
          assert.equal(result.mounts,1,"The result actions were remounted");
          assert(result.events.some(event=>event.kind==="click" && event.trusted));
          rows.push({entry,device,delayMs:pause,position:border?"border":"centre",action:name,
            activated:true,buttonMounts:result.mounts,events:result.events.map(e=>e.kind+" "+e.target)});
        } finally {await ctx.close();}
      }));
      for (const check of checks) if (check.status==="rejected") throw check.reason;
    }
  }
  assert.equal(rows.length,64);
  metrics.evolvedFirstActions=[];
  for(const device of ["mouse","touch"]) {
    const checks=await Promise.allSettled(Object.entries(actions).map(async ([name,selector])=>{
      const {ctx,page}=await opened(browser,base,"battle",device,fixtures.evolved.pop(),null,true);
      try {
        await firstPointer(page,page.locator(".result-sheet "+selector),device,true);
        await actionWorked(page,name);
        assert.equal(await page.evaluate(()=>window.resultMounts.size),1);
        metrics.evolvedFirstActions.push({device,action:name,activated:true,buttonMounts:1});
      } finally {await ctx.close();}
    }));
    for(const check of checks)if(check.status==="rejected")throw check.reason;
  }
}
async function clipboard(browser,base,metrics,fixtures) {
  metrics.clipboard=[];
  for (const mode of [null,"denied","missing","manual"]) {
    const {ctx,page,state}=await opened(browser,base,"direct","mouse",fixtures.direct.pop(),mode);
    try {
      const button=page.locator("#share");
      await firstPointer(page,button,"mouse",true);
      await actionWorked(page,"copy");
      if (mode === "manual") {
        const selected=await page.locator("dialog[open] #copy-caption").evaluate(el => ({
          selected:el.selectionStart===0 && el.selectionEnd===el.value.length,
          text:el.value, focused:document.activeElement===el
        }));
        assert(selected.selected && selected.focused);
        assert.equal(selected.text,state.share);
      } else {
        assert.equal(await button.textContent(),"COPIED");
        if (!mode) assert.equal((await page.evaluate(() => navigator.clipboard.readText())).replaceAll("\r\n","\n"),state.share);
        await delay(1050);
        assert.equal(await button.textContent(),"COPIED");
        await page.waitForFunction(() => /Copy result/i.test(document.querySelector("#share")?.textContent),{},{timeout:700});
      }
      assert.equal(await page.evaluate(() => window.legacyCalls),mode?1:0);
      metrics.clipboard.push({mode:mode||"native",passed:true});
    } finally {await ctx.close();}
  }
}
module.exports = {resultButtons, clipboard};
