const assert = require("node:assert/strict");

/** Compare visible, clipped text fragments with controls, including the keyboard focus ring. */
async function auditOverlap(page, state) {
  const failures = await page.evaluate(() => {
    const boxes = [];
    const dialog = document.querySelector("dialog[open]");
    const surface = dialog || document.querySelector("#world");
    if (!surface) return [];
    const within = (a, b) => ({
      left: Math.max(a.left, b.left), top: Math.max(a.top, b.top),
      right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom),
    });
    const viewport = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
    function clipped(rect, el) {
      let visible = within(rect, viewport);
      for (let parent = el; parent; parent = parent.parentElement) {
        const css = getComputedStyle(parent);
        if (["auto", "scroll", "clip", "hidden"].includes(css.overflowY) ||
            ["auto", "scroll", "clip", "hidden"].includes(css.overflowX)) {
          visible = within(visible, parent.getBoundingClientRect());
        }
      }
      return visible.right - visible.left > 1 && visible.bottom - visible.top > 1 ? visible : null;
    }
    function add(el, rect, type, label, clipParent) {
      const box = clipped(rect, clipParent);
      if (box) boxes.push({el, box, type, label});
    }
    function visible(el) {
      return !el.closest(".visually-hidden,.sr-only,script,style,svg") &&
        el.checkVisibility({checkOpacity:true, checkVisibilityCSS:true});
    }
    const control = 'button,input:not([type="hidden"]),textarea,summary,a[href],[role="radio"]';
    for (const el of surface.querySelectorAll(control)) {
      if (!visible(el)) continue;
      const rect = el.getBoundingClientRect();
      const focus = el.matches(":focus-visible");
      const css = getComputedStyle(el);
      const ring = focus && css.outlineStyle !== "none"
        ? Math.max(0, parseFloat(css.outlineWidth) + parseFloat(css.outlineOffset)) : 0;
      const id = el.id || el.dataset.action || el.getAttribute("aria-label") || el.textContent.trim().slice(0,30);
      add(el, {left:rect.left-ring, top:rect.top-ring, right:rect.right+ring, bottom:rect.bottom+ring},
        "control", id, el.parentElement);
    }
    const walker = document.createTreeWalker(surface, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode, el = node.parentElement;
      const str = node.data.trim();
      if (!str || !visible(el)) continue;
      if (["transparent","rgba(0, 0, 0, 0)"].includes(getComputedStyle(el).color)) continue;
      const range = document.createRange();
      const first = node.data.indexOf(str);
      range.setStart(node, first);
      range.setEnd(node, first + str.length);
      for (const rect of range.getClientRects()) add(el,rect,"text",str.slice(0,42),el);
    }
    const issues=[];
    boxes.forEach((a,i) => {
      for (const b of boxes.slice(i+1)) {
        if (a.el === b.el) continue;
        if ((a.type==="control" && a.el.contains(b.el)) || (b.type==="control" && b.el.contains(a.el))) continue;
        const overlap = within(a.box,b.box);
        if (overlap.right-overlap.left>1.1 && overlap.bottom-overlap.top>1.1)
          issues.push({a:a.label,b:b.label,width:Math.round(overlap.right-overlap.left),height:Math.round(overlap.bottom-overlap.top)});
      }
    });
    return issues;
  });
  assert.deepEqual(failures, [], state + " has intersecting text or controls: " + JSON.stringify(failures.slice(0,8)));
}

/** Send a single physical gesture at the centre or the actual border of a visible control. */
async function firstPointer(page, locator, device="mouse", edge=false) {
  await locator.waitFor({state:"visible"});
  await locator.scrollIntoViewIfNeeded();
  const point = await locator.evaluate((button, atEdge) => {
    const r = button.getBoundingClientRect();
    const x = r.x + r.width / 2, y = r.y + (atEdge ? 2 : r.height / 2);
    const hit=document.elementFromPoint(x,y);
    return {x,y,firstHit:button.contains(hit),target:button.id||button.dataset.action||button.tagName,
      covering:hit?.id||hit?.dataset.action||hit?.tagName};
  },edge);
  assert(point.firstHit, point.covering+" covers "+point.target+" at "+point.x+","+point.y);
  if (device==="touch") await page.touchscreen.tap(point.x,point.y);
  else {
    await page.mouse.move(point.x,point.y);
    await page.mouse.down();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.mouse.up();
  }
}

module.exports = {auditOverlap, firstPointer};
