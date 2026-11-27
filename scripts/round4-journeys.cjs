const assert = require("node:assert/strict");
const {sizes,rules,delay,request,enroll,visibleAnswer,seedWins,tabTo,keyPress,enterText} = require("./browser-field.cjs");
const {firstPointer,auditOverlap} = require("./ui-audit.cjs");
const {watchActors} = require("./field-qa.cjs");

const visible = (page,selector) => page.locator(selector).first().waitFor({state:"visible",timeout:15000});
const closed = page => page.locator("dialog[open]").waitFor({state:"hidden"});

async function context(browser, device="mouse") {
  const touch=device==="touch";
  return browser.newContext({viewport:{width:390,height:844},hasTouch:touch,isMobile:touch,
    permissions:["clipboard-write","clipboard-read"]});
}
async function recording(page) {
  await page.addInitScript(() => {
    window.audioScenes=[];window.audioCues=[];
    import("/assets/audio.js").then(({sound}) => {
      for (const [method,events] of [["scene",window.audioScenes],["play",window.audioCues]]) {
        const original=sound[method].bind(sound);
        sound[method]=(...args) => { events.push(args[0]); return original(...args); };
      }
    });
  });
}
async function choose(page,root,confirm) {
  await enterText(page,"#partner-search","#"+String(root).padStart(3,"0"));
  await keyPress(page,'[data-pick="'+root+'"]');
  await keyPress(page,confirm);
}
async function beginDaily(page,tier,root) {
  await keyPress(page,"#launch");
  await keyPress(page,'[data-diff="'+tier+'"]');
  // The existing active partner is preselected for a returning trainer.
  await keyPress(page,"#confirm");
  await keyPress(page,"#begin");
  await visible(page,"#answer");
}
async function layout({browser,base,shot}) {
  const ctx=await context(browser);
  try {
    const page=await ctx.newPage();
    await watchActors(page);
    await page.goto(base);
    await visible(page,"#trainer-input");await shot(page,"trainer-name");
    await enterText(page,"#trainer-input","***");await page.keyboard.press("Enter");
    assert.match(await page.locator("#name-error").textContent(),/allowed/i);
    await enterText(page,"#trainer-input","Red");await page.keyboard.press("Enter");
    await visible(page,"#first-partner");await shot(page,"first-partner");
    await choose(page,4,"#first-partner");
    await closed(page);
    await visible(page,'#companion[aria-label="React with Charmander"]');await shot(page,"home");
    await keyPress(page,"#settings");await shot(page,"settings");await page.keyboard.press("Escape");
    await keyPress(page,"#menu");await shot(page,"menu");await page.keyboard.press("Escape");
    await keyPress(page,"#launch");await visible(page,".difficulty-card");await shot(page,"difficulty");
    await keyPress(page,"[data-diff=easy]");await visible(page,"#confirm");await shot(page,"partner");
    await keyPress(page,"#confirm");await visible(page,"#begin");await shot(page,"encounter");
    await keyPress(page,"#begin");await visible(page,"#answer");await shot(page,"battle");
    await enterText(page,"#answer","missing one");await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelector("#try-status")?.textContent.includes("2 tries left"));
    assert.equal(await page.locator("#tries .full").count(),2);
    await shot(page,"wrong-try");
    await enterText(page,"#answer","missing one");await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelector("#try-status")?.textContent.includes("Already tried"));
    assert.equal(await page.locator("#tries .full").count(),2);
    await delay(rules.ATTEMPT_INTERVAL_MS+30);
    await enterText(page,"#answer","missing two");await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelector("#try-status")?.textContent.includes("Last try"));
    await shot(page,"last-try");
    await enterText(page,"#answer","missing three");await page.keyboard.press("Enter");
    await visible(page,"#next");await visible(page,".feedback-caption");await shot(page,"miss");
    await keyPress(page,"#next");
    await visible(page,".silhouette-window img");
    await page.locator(".silhouette-window img").evaluate(img=>img.decode());
    await shot(page,"silhouette-clue");
    const name=await visibleAnswer(page,"easy");
    await enterText(page,"#answer",name);await page.keyboard.press("Enter");
    await visible(page,".silhouette-reveal");
    assert.equal(await page.locator(".silhouette-reveal strong").textContent(),name);
    assert.match(await page.locator(".hit-line").textContent(),/Identified.*\+50 pts/);
    await visible(page,".feedback-caption");await shot(page,"silhouette-reveal");
  } finally {await ctx.close();}
}

async function freeze(page) {
  await page.clock.install();
  await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now())+100));
}
async function advanceTo(page,selector,limit=14000) {
  for(let ms=0;ms<=limit;ms+=64) {
    if(await page.locator(selector).first().isVisible())return;
    await page.clock.runFor(64);
    await delay(8);
  }
  throw Error("Animation did not reach "+selector+"; visible state: "+
    await page.locator("#world").getAttribute("data-screen"));
}
async function frames(page,shot,kind,names,selector) {
  for (const name of names) {
    const marker=selector(name);
    await advanceTo(page,marker);
    if (kind==="ko" || kind==="loss") {
      assert.equal(await page.locator(".nameplate").isVisible(),!["celebrate","dust"].includes(name),
        "Opponent plate visibility in "+kind+" "+name);
    }
    await shot(page,kind+"-"+name,{frozen:true,skipScroll:true});
    assert(await page.locator(marker).first().isVisible(),"Evidence crossed phase "+name);
  }
}
async function submit(page,text) {
  await enterText(page,"#answer",text);await page.keyboard.press("Enter");
}
async function daily(b,tier,winning,photograph) {
  const {browser,base,shot,metrics}=b;
  const ctx=await context(browser);
  try {
    await enroll(ctx,base,4,"Red");const page=await ctx.newPage();await recording(page);
    if(photograph) await watchActors(page);
    await page.goto(base);await beginDaily(page,tier);
    const count=winning?4:7;
    for(let i=1;i<=count;i++) {
      await visible(page,"#answer");assert.equal(await page.locator("#answer").evaluate(el=>el===document.activeElement),true);
      if(photograph && winning && i===4) await shot(page,"low-hp");
      if(photograph && !winning && i===5) await shot(page,"escape-warning");
      if(winning) {
        const text=await visibleAnswer(page,tier);
        if(i===count&&photograph)await freeze(page);
        await submit(page,text);
      } else {
        for(let n=1;n<=3;n++) {
          if(i===count && n===3 && photograph) await freeze(page);
          await submit(page,"off-list "+n);
          if(n<3) {
            await page.waitForFunction(k=>document.querySelectorAll("#tries .full").length===3-k,n);
            await delay(rules.ATTEMPT_INTERVAL_MS+30);
          }
        }
      }
      if(i<count) {
        await visible(page,"#next");
        if(photograph && winning && i===1) {
          await page.locator(".playing-move").waitFor({state:"hidden"});
          await shot(page,"accepted");
        }
        if(!winning && i>=4) assert.match(await page.locator(".feedback-caption").textContent(),/getting away|still alive/i);
        await keyPress(page,"#next");
      }
    }
    if(photograph) {
      const kind=winning?"ko":"loss";
      await frames(page,shot,kind,winning?["impact","faint","celebrate"]:["turn","run","dust"],
        phase=>'canvas[data-terminal="'+kind+'"][data-terminal-phase="'+phase+'"]');
      if(winning) {
        await advanceTo(page,".xp-progress:not([hidden])");
        await page.clock.runFor(280);
        await shot(page,"xp-tally",{frozen:true,skipScroll:true});
      }
      await advanceTo(page,"#share");await page.clock.resume();
    }
    await visible(page,"#share");
    assert.equal(await page.locator(".nameplate,#next").count(),0,"Completed battles offer no opponent plate or next round");
    const sid=new URL(page.url()).hash.split("/").at(-1);
    const state=await request(ctx,base,"GET","/api/battle/runs/"+sid);
    assert.equal(state.complete,true);assert.equal(state.history.length,count);
    assert.equal(state.hits,winning?4:0);assert.equal(state.roundsSaved,winning?3:0);
    assert.equal(state.perfectBonus,winning?100:0);
    assert.equal(await page.locator(".history-line").count(),count);
    assert.match(await page.locator("#xp-award").textContent(),/XP \+\d+/);
    if(photograph)await shot(page,winning?"result":"loss-result");
    const audio=await page.evaluate(()=>({scenes:[...new Set(window.audioScenes)],cues:[...new Set(window.audioCues)]}));
    assert(["home","battle","result"].every(scene=>audio.scenes.includes(scene)),JSON.stringify(audio));
    assert(audio.cues.includes(winning?"victory":"loss"),JSON.stringify(audio));
    metrics.keyboard.push({difficulty:tier,outcome:winning?"victory":"loss",rounds:count,score:state.total,
      xp:state.result.xpAwarded,audio});
  } finally {await ctx.close();}
}
async function keyboard(args) {
  for(const tier of ["easy","medium","hard"]) for(const win of [true,false]) {
    await daily(args,tier,win,tier==="easy");
    console.log(tier,win?"four-hit KO":"seven-round loss");
  }
}

async function evolution(args) {
  const {browser,base,shot,metrics,seedXp}=args;
  for (const test of [
    {root:129,xp:1890,to:130,name:"Gyarados",move:"Water Gun"},
    {root:133,xp:1890,to:135,name:"Jolteon",branch:true},
    {root:4,xp:1490,to:5,name:"Charmeleon",reopen:true}
  ]) {
    const ctx=await context(browser,test.branch?"touch":"mouse");
    try {
      const owner=await enroll(ctx,base,test.root);seedXp(owner.id,test.root,test.xp);
      let page=await ctx.newPage();await recording(page);await watchActors(page);
      await page.goto(base);await beginDaily(page,"easy");
      let sid;
      for(let i=1;i<=4;i++) {
        await visible(page,"#answer");
        sid=new URL(page.url()).hash.split("/").at(-1);
        const answer=await visibleAnswer(page,"easy");
        if(i===4)await freeze(page);
        await submit(page,answer);
        if(i<4)await keyPress(page,"#next");
      }
      if(test.branch) {
        await advanceTo(page,'[data-evolution-phase="choice"]');
        await shot(page,"evolution-branches",{frozen:true});
        assert.equal(await page.locator('input[name="evolution-branch"]').count(),7);
        await page.clock.resume();
        const option=page.locator('input[value="'+test.to+'"]').locator("..");
        await firstPointer(page,option,"touch");
        assert(await page.locator('input[value="'+test.to+'"]').isChecked());
        await firstPointer(page,page.locator("[data-evolution-confirm]"),"touch");
        await visible(page,"[data-evolution-skip]");await firstPointer(page,page.locator("[data-evolution-skip]"),"touch");
      } else if(test.reopen) {
        await advanceTo(page,'[data-evolution-phase="orbs"]');await page.clock.resume();await page.close();
        page=await ctx.newPage();await recording(page);await page.goto(base);
        await visible(page,"[data-evolution-skip]");await keyPress(page,"[data-evolution-skip]");
      } else {
        await frames(page,shot,"evolution",["intro","orbs","morph","reveal","arrival"],
          phase=>'[data-evolution-phase="'+phase+'"]');
        await advanceTo(page,'[data-evolution-phase="summary"]');await page.clock.resume();
      }
      await visible(page,"[data-evolution-continue]");
      const cues=await page.evaluate(()=>[...new Set(window.audioCues)]);
      assert(cues.includes("evolution") && cues.includes("arrival"),"Missing evolution music transition: "+cues);
      if(!test.branch && !test.reopen) assert(cues.includes("evolution-step"),"Missing morph note");
      if(test.move)assert.match(await page.locator("[data-evolution-new-move]").textContent(),new RegExp(test.move));
      assert.match(await page.locator('[data-evolution-phase="summary"]').textContent(),new RegExp(test.name));
      if(!test.branch&&!test.reopen)await shot(page,"evolution-summary");
      if(test.branch)await firstPointer(page,page.locator("[data-evolution-continue]"),"touch",true);
      else await keyPress(page,"[data-evolution-continue]");
      if(test.reopen) {await visible(page,"#launch");await page.goto(base+"/#result/"+sid);}
      await visible(page,"#share");
      const stats=await request(ctx,base,"GET","/api/battle/runs/"+sid);
      const profile=await request(ctx,base,"GET","/api/v1/me");
      assert.equal(profile.activePartner.currentSpeciesId,test.to);
      assert(profile.discoveries.some(item=>item.speciesId===test.to));
      assert.equal(profile.events.length,0);assert(stats.result.xpAwarded>0);
      assert.equal(profile.activePartner.xpTotal,test.xp+stats.result.xpAwarded);
      assert.equal((await page.locator("#xp-award").textContent()).trim(),"XP +"+stats.result.xpAwarded);
      const device=test.branch?"touch":"mouse";
      await firstPointer(page,page.locator("#share"),device,true);await page.getByText("COPIED",{exact:true}).waitFor();
      await firstPointer(page,page.locator('.result-sheet [data-action="pokedex"]'),device,true);await visible(page,"#dex-search");
      await page.locator("#dex-search").fill(test.name);await visible(page,".dex-entry");
      assert.match(await page.locator(".dex-entry").first().textContent(),new RegExp(test.name));
      await keyPress(page,"#home-key");await visible(page,"#companion");
      await page.waitForFunction(id=>new RegExp("/"+id+"[.]").test(document.querySelector(".sprite-crop img")?.src),test.to);
      if(test.move) {
        await shot(page,"home-gyarados");
        await firstPointer(page,page.locator('#main [data-action="unlimited"]'),device);
        await keyPress(page,"[data-diff=easy]");await keyPress(page,"#confirm");await keyPress(page,"#begin");
        await visible(page,"#answer");assert.match(await page.locator(".round-panel").textContent(),/Water Gun/);
        await page.waitForFunction(id=>window.fieldActors?.back?.species===id,test.to);
      }
      metrics.progression.push({family:test.root,form:test.to,xpBefore:test.xp,xpAfter:profile.activePartner.xpTotal,
        levels:profile.activePartner.level,newMove:test.move||null,branch:!!test.branch,reopened:!!test.reopen,
        nextBattleBack:test.move?test.to:null,resultAction:true,discovery:true,audioCues:cues});
    } finally {await ctx.close();}
  }
}
async function controls({browser,base,metrics,seedXp}) {
  for(const device of ["mouse","touch"]) {
    const ctx=await context(browser,device);
    try {
      const original=await enroll(ctx,base,4,"Red");
      seedXp(original.id,4,520);
      const page=await ctx.newPage();
      const goHome=async()=>{await page.goto("about:blank");await page.goto(base);await visible(page,"#launch");};
      const tap=async(screen,selector,check,edge=true)=>{
        const node=typeof selector==="string"?page.locator(selector).first():selector;
        const label=await node.evaluate(el=>el.id||el.dataset.action||el.dataset.diff||el.dataset.move||
          el.getAttribute("aria-label")||el.textContent.trim().slice(0,34));
        await firstPointer(page,node,device,edge);
        if(typeof check==="string")await visible(page,check);
        else await check();
        metrics.primaryActions.push({device,screen,action:label,activated:true});
      };
      const switchOn=async(id,screen)=>{
        const selector="#"+id,before=await page.locator(selector).getAttribute("aria-checked");
        await tap(screen,selector,()=>page.waitForFunction(([s,previous])=>
          document.querySelector(s)?.getAttribute("aria-checked")!==previous,[selector,before]));
      };
      const settings=async()=>{await tap("Home","#settings","#music");};
      const leave=()=>tap("Dialog","#close",()=>closed(page));
      await goHome();
      const helpClosed=()=>page.locator("#inline-help").waitFor({state:"hidden"});
      await tap("Home","#how","#inline-help");await tap("How to play","#how",helpClosed);
      const usualViewport=page.viewportSize();
      for(const viewport of [{width:320,height:568},{width:568,height:320}]) {
        await page.setViewportSize(viewport);
        await tap("Home","#how","#close-help");
        const closeHelp=page.locator("#close-help"), closeBox=await closeHelp.boundingBox();
        assert(closeBox.width>=44 && closeBox.height>=44);
        await page.locator(".help-panel-body").evaluate(el=>{el.scrollTop=el.scrollHeight;});
        assert.deepEqual(await closeHelp.boundingBox(),closeBox);
        await tap("How to play","#close-help",helpClosed);
        assert.equal(await page.locator(":focus").getAttribute("id"),"how");
      }
      await page.setViewportSize(usualViewport);
      await page.keyboard.press("Enter");await page.keyboard.press("Tab");
      assert.equal(await page.locator(":focus").getAttribute("id"),"close-help");
      await page.keyboard.press("Escape");await helpClosed();
      assert.equal(await page.locator("#how").getAttribute("aria-expanded"),"false");
      assert.equal(await page.locator(":focus").getAttribute("id"),"how");
      await tap("Home","#companion",()=>page.waitForFunction(()=>Boolean(document.querySelector("#companion")?.dataset.reaction)));
      await tap("Home","#change-partner","#partner-search");await leave();
      const muted=await page.locator("#sound").getAttribute("aria-pressed");
      await tap("Utilities","#sound",()=>page.waitForFunction(m=>document.querySelector("#sound").getAttribute("aria-pressed")!==m,muted));
      await tap("Utilities","#sound",()=>page.waitForFunction(m=>document.querySelector("#sound").getAttribute("aria-pressed")===m,muted));
      for(const [action,marker] of [["help","dialog[open] .help-steps"],["about","dialog[open] .prose"],["privacy","dialog[open] .prose"],
        ["settings","#music"],["daily","[data-diff=easy]"],["unlimited","[data-diff=easy]"],["pokedex","#dex-search"]]) {
        await tap("Home","#menu",'dialog .menu-list');
        await tap("Menu",'dialog [data-action="'+action+'"]',marker);
        if (await page.locator("dialog[open]").count())await leave();
        else await tap("Utilities","#home-key","#launch");
      }
      await tap("Home","#launch","[data-diff=easy]");
      for(const tier of ["easy","medium","hard"]) {
        await tap("Difficulty",'[data-diff="'+tier+'"]',"#confirm");
        await tap("Partner setup","#back","[data-diff=easy]");
      }
      await tap("Difficulty","#choose-difficulty","#partner-search");
      await tap("Partner setup",".partner-filters summary",".partner-filters[open] [data-type]");
      await tap("Partner filter",'[data-type="Fire"]',()=>page.waitForFunction(()=>document.querySelector('[data-type="Fire"]')?.getAttribute("aria-pressed")==="true"));
      await tap("Partner filters",".partner-filters summary",()=>page.locator(".partner-filters[open]").waitFor({state:"hidden"}));
      await page.locator("#partner-search").fill("Charmander");
      await tap("Partner setup",'[data-pick="4"]',()=>page.waitForFunction(()=>document.querySelector('[data-pick="4"]')?.getAttribute("aria-pressed")==="true"));
      await tap("Partner setup","#confirm","#begin");await tap("Encounter","#begin","#answer");
      for(const move of ["scratch","slash","tackle"])await tap("Move selection",'[data-move="'+move+'"]',()=>
        page.waitForFunction(m=>document.querySelector('[data-move="'+m+'"]')?.getAttribute("aria-checked")==="true",move));
      await page.locator("#answer").fill("some wrong name");await tap("Battle","#submit",()=>
        page.waitForFunction(()=>document.querySelectorAll("#tries .full").length===2));
      await tap("Battle","#home-key","#stay");await tap("Leave battle","#stay",()=>closed(page));
      await tap("Battle","#home-key","#leave");await tap("Leave battle","#leave","#launch");
      await tap("Home",'#main [data-action="pokedex"]',"#dex-search");
      await tap("Pokédex","#dex-next","#dex-prev:not([disabled])");await tap("Pokédex","#dex-prev","#dex-prev[disabled]");
      await tap("Pokédex",".dex-filters summary","#dex-only");await switchOn("dex-only","Pokédex filters");
      await switchOn("dex-only","Pokédex filters");await tap("Pokédex",".dex-filters summary",()=>page.locator(".dex-filters[open]").waitFor({state:"hidden"}));
      await tap("Pokédex","#dex-lookup",()=>page.waitForFunction(()=>document.querySelector("#dex-lookup").getAttribute("aria-selected")==="true" ||
        document.querySelector("#dex-lookup").getAttribute("aria-pressed")==="true"));
      await page.locator("#dex-search").fill("Gyarados");await tap("Pokédex",".dex-entry",".dex-card");await leave();
      await tap("Pokédex","#home-key","#launch");
      await settings();await switchOn("music","Settings");await switchOn("fx","Settings");
      const prefs=await page.locator("#music,#fx").evaluateAll(els=>els.map(el=>el.getAttribute("aria-checked")));
      await page.reload();await visible(page,"#launch");await settings();
      assert.deepEqual(await page.locator("#music,#fx").evaluateAll(els=>els.map(el=>el.getAttribute("aria-checked"))),prefs);
      await tap("Settings","#rename","#trainer-input");await tap("Rename","#name-skip","#music");
      for(const name of ["save","restore","reset","delete"]) {
        await tap("Settings","#"+name+"-progress","#cancel-progress");
        assert.equal(await page.locator("#cancel-progress").evaluate(el=>document.activeElement===el),true);
        await tap("Confirm "+name,"#cancel-progress","#music");
      }
      await tap("Settings","#save-progress","#confirm-progress");await tap("Save progress","#confirm-progress","#save-code");
      const code=await page.locator("#save-code").inputValue();
      assert.match(code,/^[A-Z2-7]{4}(?:-[A-Z2-7]{4}){4}$/);
      await tap("Recovery code","#copy-code",async()=>{assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),code);});
      await tap("Recovery code","#code-done","#music");
      await ctx.clearCookies();
      // Re-enter via Settings from a fresh first-run account. Local trainer data is scoped to its server identity.
      await goHome();
      if(await page.locator("#trainer-input").isVisible()) {
        await tap("Welcome","#name-skip","#first-partner");await tap("First partner","#first-partner",()=>closed(page));
      }
      await settings();await tap("Settings","#restore-progress","#confirm-progress");
      await tap("Restore progress","#confirm-progress","#restore-code");await page.locator("#restore-code").fill(code);
      await tap("Restore code","#confirm-progress",()=>closed(page));await visible(page,"#launch");
      const recovered=await request(ctx,base,"GET","/api/v1/me");
      assert.equal(recovered.id,original.id);assert.equal(recovered.activePartner.xpTotal,520);
      assert.equal(recovered.activePartner.level,6);assert.equal(recovered.trainerName,"Red");
      await settings();await tap("Settings","#reset-progress","#confirm-progress");
      await tap("Reset game","#confirm-progress","#trainer-input");
      await page.locator("#trainer-input").fill("Blue");await tap("Welcome",'#trainer-form [type=submit]',"#first-partner");
      await tap("First partner","#first-partner",()=>closed(page));
      await settings();await tap("Settings","#delete-progress","#confirm-progress");
      await tap("Delete data","#confirm-progress","#delete-confirmation");await page.locator("#delete-confirmation").fill("DELETE");
      await tap("Delete confirmation","#confirm-progress",()=>page.waitForFunction(()=>!document.querySelector("#delete-confirmation")));
      metrics.checks.push(device+" saved, cleared cookies and restored level 6; sound switches persisted and the disposable account was reset/deleted.");
    } finally {await ctx.close();}
  }
}
module.exports={layout,keyboard,evolution,controls};
