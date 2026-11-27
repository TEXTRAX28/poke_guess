import { glyphs } from "./pixel-glyphs.js";
import { extraGlyph, knownGlyph } from "./unicode-ranges.js";

export function pixelSwitch(id, label, checked, disabled = false) {
  return (
    '<button type="button" class="pixel-switch" id="' +
    id +
    '" role="switch" aria-checked="' +
    checked +
    '" ' +
    (disabled ? "disabled" : "") +
    "><span>" +
    label +
    '</span><b aria-hidden="true">' +
    (checked ? "ON" : "OFF") +
    "</b></button>"
  );
}
export function switchState(button, checked) {
  button.setAttribute("aria-checked", String(checked));
  button.querySelector("b").textContent = checked ? "ON" : "OFF";
}

// Built-in input glyphs use the same grid as these SVGs. Other visible text uses inline artwork.
export function installGlyphs(root) {
  const drawn = new Map();
  const needs = (c) => Object.hasOwn(glyphs, c) || extraGlyph.test(c);
  async function bitmap(char) {
    const known = knownGlyph.test(char),
      text = known ? char : char.codePointAt(0).toString(16).toUpperCase();
    const family = known ? "Silkscreen" : "Pixelify Sans";
    await document.fonts.load('16px "' + family + '"', text);
    const canvas = document.createElement("canvas"),
      ctx = canvas.getContext("2d", { willReadFrequently: true });
    const font = '16px "' + family + '"';
    ctx.font = font;
    const w = Math.max(1, Math.ceil(ctx.measureText(text).width));
    canvas.width = w;
    canvas.height = 16;
    ctx.font = font;
    ctx.fillText(text, 0, 14);
    const data = ctx.getImageData(0, 0, w, 16).data;
    let path = "";
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < w; x++)
        if (data[(y * w + x) * 4 + 3] >= 96)
          path += "M" + x + " " + y + "h1v1h-1z";
    return { w, path };
  }
  function shape(part) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "text-glyph");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", part);
    const title = document.createElementNS(svg.namespaceURI, "desc");
    title.textContent = part;
    svg.append(title);
    const path = document.createElementNS(svg.namespaceURI, "path");
    svg.append(path);
    if (glyphs[part]) {
      svg.setAttribute("viewBox", "0 0 10 10");
      path.setAttribute("d", glyphs[part]);
    } else {
      if (!drawn.has(part)) drawn.set(part, bitmap(part));
      drawn.get(part).then(({ w, path: d }) => {
        svg.setAttribute("viewBox", "0 0 " + w + " 16");
        svg.style.width = w / 16 + "em";
        path.setAttribute("d", d);
      });
    }
    return svg;
  }
  function replace(node) {
    if (
      node.nodeType !== Node.TEXT_NODE ||
      node.parentElement?.closest("svg,style,script,textarea,option") ||
      ![...node.data].some(needs)
    )
      return;
    const fragment = document.createDocumentFragment();
    let plain = "";
    for (const c of node.data) {
      if (!needs(c)) {
        plain += c;
        continue;
      }
      if (plain) {
        fragment.append(plain);
        plain = "";
      }
      fragment.append(shape(c));
    }
    if (plain) fragment.append(plain);
    node.replaceWith(fragment);
  }
  function walk(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      replace(node);
      return;
    }
    const tree = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const texts = [];
    while (tree.nextNode()) texts.push(tree.currentNode);
    texts.forEach(replace);
  }
  walk(root);
  new MutationObserver((changes) =>
    changes.forEach((change) => {
      if (change.type === "characterData") replace(change.target);
      else change.addedNodes.forEach(walk);
    }),
  ).observe(root, { subtree: true, childList: true, characterData: true });
}
