const assert = require("node:assert/strict");

// Inspect actual computed styles, including scrollbars in the target browser.
async function auditPixels(page, state) {
  const failures = await page.evaluate(() => {
    const bad = [],
      allowed = new Set(["pixelify sans", "silkscreen"]);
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
      if (el.matches("select,input[type=checkbox],input[type=radio],[title]"))
        bad.push(name + " native widget or tooltip");
      if (el.matches("button,input,textarea") && style.appearance !== "none")
        bad.push(name + " native appearance");
      if (
        [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
      ) {
        const px = parseFloat(style.fontSize);
        const caption = el.closest(".home-footer");
        const grid = caption
          ? 12
          : style.fontFamily.startsWith("Silkscreen")
            ? 8
            : 16;
        if (caption && (px !== 12 || style.fontWeight !== "350"))
          bad.push(name + " footer caption");
        if (px % grid || px < 12 || parseFloat(style.lineHeight) < 1.4 * px)
          bad.push(name + " type grid " + px + "/" + style.lineHeight);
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
}
module.exports = { auditPixels };
