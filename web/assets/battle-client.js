import { icon } from "./icons.js";
export const UNLIMITED = "Unlimited game";
export const $ = /** @returns {any} */ (selector, root = document) =>
  root.querySelector(selector);
export const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export const disclaimer =
  "PokeGuess is an unofficial fan project. It is not affiliated with or endorsed by Nintendo, Game Freak, Creatures or The Pokémon Company. Pokémon and Pokémon character names are trademarks of their respective owners.";
const volatile = new Map();
const prefix = "pokeguess:";
export const storage = {
  read(key, fallback) {
    if (volatile.has(key)) return volatile.get(key);
    try {
      return JSON.parse(localStorage.getItem(prefix + key)) ?? fallback;
    } catch {
      return fallback;
    }
  },
  save(key, value) {
    volatile.set(key, value);
    try {
      localStorage.setItem(prefix + key, JSON.stringify(value));
    } catch {}
  },
  remove(key) {
    volatile.delete(key);
    try { localStorage.removeItem(prefix + key); } catch {}
  },
  clear() {
    volatile.clear();
    try {
      for (const key of Object.keys(localStorage))
        if (key.startsWith(prefix)) localStorage.removeItem(key);
    } catch {}
  },
};
const defaults = { music: true, fx: true, muted: false, difficulty: "easy" };
const previous = storage.read("settings", null);
if (previous) {
  const oldId = Number(previous.partner);
  if (Number.isInteger(oldId) && oldId >= 1 && oldId <= 151) storage.save("legacy-partner", oldId);
  if (!storage.read("preferences", null)) storage.save("preferences", {...defaults, difficulty:previous.difficulty || "easy"});
  storage.remove("settings");
}
export const settings = { ...defaults, ...storage.read("preferences", {}) };
export const remember = () => storage.save("preferences", settings);
export function resetPreferences() { Object.assign(settings, defaults); }
export async function api(path, body = undefined, method = "POST") {
  const options =
    body === undefined
      ? {}
      : {
          method,
          headers: {
            "Content-Type": "application/json",
            "X-Atlas-Request": "1",
          },
          body: JSON.stringify(body),
        };
  const response = await fetch(path, {
    ...options,
    credentials: "same-origin",
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) {
    let message = "The field connection was interrupted. Try again.";
    try {
      message = (await response.json()).detail || message;
    } catch {}
    const problem = new Error(typeof message === "string" ? message : "Check your entry and try again.");
    throw Object.assign(problem, {status: response.status});
  }
  return response.json();
}
export const key = (id, label, kind = "") =>
  `<button type="button" id="${id}" class="key ${kind}">${label}</button>`;
export const action = (name, label, kind = "quiet") =>
  `<button type="button" data-action="${name}" class="key ${kind}">${label}</button>`;
export function gem(tier) {
  return `<span class="gem-back">${icon(tier?.gem || "cross", tier?.gem || "")}</span>`;
}
export function rarity(rules) {
  return (
    '<ul class="rarity-table" aria-label="Rarity points">' +
    rules.TIERS.map(
      (t) =>
        `<li>${gem(t)}<span>${esc(t.label)}</span><strong>${t.points} pts</strong></li>`,
    ).join("") +
    "</ul>"
  );
}
export function rarityHelp(rules) {
  const modes = rules.COUNT_UNLIMITED_PICKS ? "Daily and Unlimited combined" : "Daily";
  return `After ${rules.OBSERVED_MINIMUM} correct answers to the same question in ${modes}, player picks set the points. Earlier answers use estimated rarity.`;
}
export function help(rules) {
  return `<ol class="help-steps">
    <li>${icon("pack")}Choose a difficulty and a partner. Each family grows with its own XP.</li>
    <li>${icon("timer")}Name one answer in ${rules.ROUND_SECONDS} seconds. You get ${rules.ATTEMPTS_PER_ROUND} tries on the same timer.</li>
    ${rules.SILHOUETTE_POINTS ? `<li>${icon("search")}Identify the Pokémon silhouette in round two for ${rules.SILHOUETTE_POINTS} points. Easy also includes full-color picture clues.</li>` : ""}
    <li>${icon("right")}Choose a move with Tab and arrow keys or Alt+1/2/3. Your answer and timer carry on.</li>
    <li>${icon("star")}Rarer answers score more. ${rarityHelp(rules)}</li>
    <li>${icon("flag")}Land ${rules.HITS_TO_KO} hits to win. Each unused round earns ${rules.SPEED_BONUS_PER_UNUSED_ROUND} points. A first-try, four-round KO earns ${rules.PERFECT_KO_BONUS} more.</li></ol><p>${UNLIMITED} draws random prompts and earns half XP, up to a daily limit.</p>${rarity(rules)}`;
}
