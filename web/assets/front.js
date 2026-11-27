import { motion } from "./battle-client.js";
export const frontUrl = (id, animated = false) =>
  "/assets/sprites/" +
  (animated ? "animated/" : "front/") +
  Number(id) +
  (animated ? ".gif" : ".png");
export function frontImage(id, animated = false, options = {}) {
  const moving = Boolean(animated && motion() && !options.silhouette);
  return (
    '<img class="front-sprite' +
    (options.silhouette ? " silhouette" : "") +
    '" alt="" data-front="' +
    Number(id) +
    '" data-animated="' +
    Boolean(animated && !options.silhouette) +
    '" src="' +
    frontUrl(id, moving) +
    '" ' +
    (options.lazy ? 'loading="lazy" decoding="async"' : "") +
    ">"
  );
}
export function refreshFronts(root = document) {
  root.querySelectorAll("img[data-front]").forEach((img) => {
    if (!(img instanceof HTMLImageElement)) return;
    const url = frontUrl(
      img.dataset.front,
      img.dataset.animated === "true" && motion(),
    );
    if (img.getAttribute("src") !== url) img.src = url;
  });
}
