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

// The local font contains every game character. For a player-entered symbol with
// no local artwork, display its code point using that same face.
export function installGlyphs(root) {
  const needs = (c) => extraGlyph.test(c) && !knownGlyph.test(c);
  function shape(char) {
    const label = document.createElement("span");
    label.setAttribute("role", "img");
    label.setAttribute("aria-label", char);
    label.textContent = "[U+" + char.codePointAt(0).toString(16).toUpperCase() + "]";
    return label;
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
