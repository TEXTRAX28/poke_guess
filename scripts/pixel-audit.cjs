const assert = require("node:assert/strict");

// Inspect actual computed styles, including scrollbars in the target browser.
async function auditPixels(page, state) {
  const failures = await page.evaluate(() => {
    const bad = [], allowed = new Set(["pokeguess field"]);
    const fonts = (style) =>
      style.fontFamily
        .split(",")
        .map((n) => n.trim().replace(/["']/g, "").toLowerCase())
        .every((n) => allowed.has(n));
    for (const el of document.querySelectorAll("body *")) {
      if (
        !(el instanceof HTMLElement) ||
        !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) ||
        !el.getClientRects().length
      )
        continue;
      const style = getComputedStyle(el),
        name = el.id || el.className || el.localName;
      if (!fonts(style)) bad.push(name + " family " + style.fontFamily);
      if (
        el.matches("input[placeholder],textarea[placeholder]") &&
        !fonts(getComputedStyle(el, "::placeholder"))
      )
        bad.push(name + " placeholder");
      if (el.hasAttribute("title") ||
        (el.matches("select,input[type=checkbox],input[type=radio]") && style.appearance !== "none"))
        bad.push(name + " native widget or tooltip");
      if (el.matches("button,input,textarea") && style.appearance !== "none")
        bad.push(name + " native appearance");
      if (
        [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
      ) {
        const px = parseFloat(style.fontSize);
        const minimum = el.closest(".typed") ? 20 : 16;
        if (!Number.isInteger(px) || px < minimum || parseFloat(style.lineHeight) < 1.5 * px)
          bad.push(name + " reading size " + px + "/" + style.lineHeight);
      }
      for (const axis of ["Y", "X"]) {
        if (!["auto", "scroll"].includes(style["overflow" + axis])) continue;
        if (
          axis === "Y"
            ? el.scrollHeight <= el.clientHeight
            : el.scrollWidth <= el.clientWidth
        )
          continue;
        const thumb = getComputedStyle(
          el,
          "::-webkit-scrollbar-thumb",
        ).backgroundColor;
        if (
          style.scrollbarColor === "auto" &&
          ["rgba(0, 0, 0, 0)", "transparent", ""].includes(thumb)
        )
          bad.push(name + " native scrollbar");
      }
    }
    return bad;
  });
  assert.deepEqual(
    failures,
    [],
    state + " pixel audit: " + failures.join(", "),
  );
  await auditRenderedFonts(page, state);
}

async function auditRenderedFonts(page, state, retries = 2) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    for (const el of document.querySelectorAll("body *")) {
      if (!(el instanceof HTMLElement) || !el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})) continue;
      if ([...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) el.dataset.fontAudit = "";
      if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) continue;
      const value = el.value || el.placeholder;
      if (!value) continue;
      // Native editor contents live in a closed UA shadow root. Shape their exact text and style
      // in a rendered probe so DevTools can report the actual font for every glyph.
      const probe = document.createElement("span");
      const style = getComputedStyle(el, !el.value && el.placeholder ? "::placeholder" : null);
      probe.dataset.fontAudit = "";
      probe.dataset.fontProbe = "";
      probe.style.cssText = "position:fixed;left:0;top:0;pointer-events:none;opacity:.001;white-space:pre";
      probe.style.font = style.font;
      probe.textContent = value;
      document.body.append(probe);
    }
    await document.fonts.ready;
  });
  const session = await page.context().newCDPSession(page);
  let detached = false;
  try {
    await session.send("DOM.enable");
    await session.send("CSS.enable");
    const {root} = await session.send("DOM.getDocument");
    const {nodeIds} = await session.send("DOM.querySelectorAll",{nodeId:root.nodeId,selector:"[data-font-audit]"});
    const other = new Set();
    let glyphs = 0;
    // CSS.getPlatformFontsForNode reports Chromium's shaped glyphs, including system fallbacks.
    // https://chromedevtools.github.io/devtools-protocol/tot/CSS/#method-getPlatformFontsForNode
    for (let i=0;i<nodeIds.length;i+=32) {
      const results = await Promise.all(nodeIds.slice(i,i+32).map(nodeId =>
        session.send("CSS.getPlatformFontsForNode",{nodeId})));
      for (const {fonts} of results) for (const font of fonts) {
        glyphs += font.glyphCount;
        if (!font.isCustomFont || font.familyName !== "PokeGuess Field") other.add(font.familyName);
      }
    }
    assert(glyphs > 0,state+" must have rendered text");
    assert.deepEqual([...other],[],state+" rendered an unapproved font: "+[...other].join(", "));
  } catch (error) {
    // A live status can replace its DOM node between its discovery and the CDP read.
    // Shape the new node on another complete pass. Genuine fallback assertions stay fatal.
    if (retries && error.message.includes("Could not find node with given id")) detached = true;
    else throw error;
  } finally {
    await session.detach();
    await page.evaluate(() => {
      document.querySelectorAll("[data-font-probe]").forEach(el=>el.remove());
      document.querySelectorAll("[data-font-audit]").forEach(el=>el.removeAttribute("data-font-audit"));
    });
  }
  if (detached) await auditRenderedFonts(page,state,retries-1);
}
module.exports = { auditPixels, auditRenderedFonts };
