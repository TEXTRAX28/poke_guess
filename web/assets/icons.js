// Each silhouette is drawn on the same sixteen-square grid.
const paths = {
  house: "M1 7h2V5h2V3h2V1h2v2h2v2h2v2h2v2h-2v6H3V9H1zM6 9v4h2V9zM10 8v2h2V8z",
  menu: "M2 3h12v2H2zM2 7h12v2H2zM2 11h12v2H2z",
  lock: "M5 6V3h1V2h4v1h1v3h2v8H3V6zM6 6h4V4H9V3H7v1H6zM7 9v3h2V9z",
  close:
    "M2 2h2v2h2v2h4V4h2V2h2v2h-2v2h-2v4h2v2h2v2h-2v-2h-2v-2H6v2H4v2H2v-2h2v-2h2V6H4V4H2z",
  speaker: "M1 6h3V5h2V3h2v10H6v-2H4v-1H1z",
  on: "M10 5h2v6h-2zM12 2h2v2h1v8h-1v2h-2v-2h1V4h-1z",
  off: "M10 5h2v2h1V5h2v2h-2v2h2v2h-2V9h-1v2h-2V9h2V7h-2z",
  settings:
    "M6 1h4v2h2V2h2v2h-1v2h2v4h-2v2h1v2h-2v-1h-2v2H6v-2H4v1H2v-2h1v-2H1V6h2V4H2V2h2v1h2zM6 5v1H5v4h1v1h4v-1h1V6h-1V5z",
  timer:
    "M5 0h6v2H9v1h2v1h2v2h1v6h-1v2h-2v1H5v-1H3v-2H2V6h1V4h2V3h2V2H5zM5 6H4v6h2v1h4v-1h2V6h-2V5H6v1zM7 6h2v3h2v2H7z",
  check: "M1 8h2V6h2v2h2v2h2V8h2V6h2V4h2v3h-2v2h-2v2H9v2H6v-2H4V9H1z",
  cross:
    "M3 2h2v2h2v2h2V4h2V2h2v3h-2v2H9v2h2v2h2v3h-2v-2H9v-2H7v2H5v2H3v-3h2V9h2V7H5V5H3z",
  share:
    "M9 1h2v2h2v2h2v2h-2v2h-2v2H9V8H6v1H4v2H2V8h2V6h2V5h3zM1 11h2v2h10v-2h2v4H1z",
  copy: "M5 1h9v10h-2V3H5zM2 4h9v11H2zM4 6v7h5V6z",
  search:
    "M4 1h6v1h2v2h1v5h-1v2h1v1h2v3h-3v-2h-1v-2H9v1H4v-1H2V9H1V4h1V2h2zM4 4v5h2v1h3V9h1V4H9V3H5v1z",
  left: "M9 2h3v2h-2v2H8v2H6v1h2v2h2v2h2v2H9v-2H7v-2H5V9H3V7h2V5h2V3h2z",
  right: "M4 2h3v2h2v2h2v2h2v2h-2v2H9v2H7v1H4v-2h2v-2h2V9h2V8H8V6H6V4H4z",
  book: "M1 2h5v1h2v1h1V3h2V2h4v11h-4v1H9v1H7v-1H5v-1H1zM3 4v7h3v1h1V5H5V4zM10 5v7h1v-1h2V4h-2v1z",
  pack: "M5 1h6v2h2v2h1v8h-2v2H4v-2H2V5h1V3h2zM6 3v1h4V3zM4 7v2h8V7zM6 11v2h4v-2z",
  stone: "M4 4h7v1h2v5h-2v2H4v-1H2V6h2z",
  leaf: "M8 2h6v5h-1v3h-2v2H8v1H5v2H3v-3H2V7h2V5h2V3h2z",
  drop: "M7 1h2v3h2v2h1v2h2v4h-2v2h-2v1H6v-1H4v-2H2V8h2V6h1V4h2z",
  star: "M7 0h2v4h2v2h4v3h-3v2h-2v4H7v-4H5V9H1V6h4V4h2z",
  crown: "M1 3h2v2h2v2h1V5h1V2h2v3h1v2h1V5h2V3h2v7h-1v3H2v-3H1zM3 14h10v1H3z",
  grass: "M1 12h2V7h2V4h2v4h1V2h2v6h1V6h2V4h2v5h-2v3h-2v2H4v-1H1z",
  flag: "M3 1h2v1h8v2h-2v1H9v1h2v1h2v1H5v7H3z",
};
const ball = (name) => {
  const fill =
    name === "master"
      ? "var(--purple)"
      : name === "ultra"
        ? "var(--slate)"
        : "var(--coral)";
  return (
    '<path fill="var(--ink)" d="M5 1h6v1h2v2h1v1h1v6h-1v1h-1v2h-2v1H5v-1H3v-2H2v-1H1V5h1V4h1V2h2z"/>' +
    '<path fill="' +
    fill +
    '" d="M5 3h6v1h2v3H3V5h2z"/><path fill="var(--cream)" d="M3 9h10v2h-2v2H5v-2H3z"/>' +
    (name === "ultra"
      ? '<path fill="var(--gold)" d="M4 4h2v2h4V4h2v3H4z"/>'
      : name === "master"
        ? '<path fill="var(--cream)" d="M5 4h2v1h2V4h2v3H9V6H7v1H5z"/>'
        : "") +
    '<path fill="var(--ink)" d="M6 6h4v1h1v3h-1v1H6v-1H5V7h1z"/><path fill="var(--cream)" d="M7 7h2v2H7z"/>'
  );
};
export function icon(name, className = "") {
  const shape = name === "swap"
    ? '<path fill="var(--ink)" d="M3 1h5v1h2v2h1v5h-1v2H8v1H3v-1H1V9H0V4h1V2h2z"/><path fill="var(--coral)" d="M3 2h5v1h2v2H1V4h2z"/><path fill="var(--cream)" d="M1 7h9v2H8v2H3V9H1z"/><path fill="var(--ink)" d="M4 4h3v1h1v3H7v1H4V8H3V5h1z"/><path fill="var(--cream)" d="M4 5h3v2H4z"/><path fill="var(--gold)" d="M12 5h1v1h1v1h1v1h1v1h-1v1h-1v1h-1v1h-1V10H8V8h4zM9 10v2h5v2H9v2H8v-1H7v-1H6v-1H5v-1h1v-1h1v-1h1v-1h1z"/>'
    : ["ball", "ultra", "master"].includes(name)
    ? ball(name)
    : ["on", "off"].includes(name)
      ? '<path d="' + paths.speaker + paths[name] + '"/>'
      : '<path fill-rule="evenodd" d="' + paths[name] + '"/>';
  return (
    '<svg class="pixel-icon ' +
    className +
    '" viewBox="0 0 16 16" shape-rendering="crispEdges" fill="currentColor" focusable="false" aria-hidden="true">' +
    shape +
    "</svg>"
  );
}
