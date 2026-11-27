export const frontUrl = (id, animated = false) =>
  "/assets/sprites/" +
  (animated ? "animated/" : "front/") +
  Number(id) +
  (animated ? ".gif" : ".png");
export function frontImage(id, animated = false, options = {}) {
  const className = options.silhouette ? "front-sprite silhouette" : "front-sprite";
  const src = frontUrl(id, animated && !options.silhouette);
  const loading = options.lazy ? ' loading="lazy" decoding="async"' : "";
  return `<img class="${className}" alt="" src="${src}"${loading}>`;
}
