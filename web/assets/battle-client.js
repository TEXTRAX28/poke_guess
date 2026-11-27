import { recordDiscoveries } from "./trainer.js";
import { icon } from "./icons.js";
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
export const storage = {
  read(key, fallback) {
    if (volatile.has(key)) return volatile.get(key);
    try {
      return JSON.parse(localStorage.getItem("pokeguess:" + key)) ?? fallback;
    } catch {
      return fallback;
    }
  },
  save(key, value) {
    volatile.set(key, value);
    try {
      localStorage.setItem("pokeguess:" + key, JSON.stringify(value));
    } catch {}
  },
};
export const settings = storage.read("settings", {
  sound: false,
  reduced: false,
  difficulty: "easy",
  partner: null,
});
export const preference = matchMedia("(prefers-reduced-motion: reduce)");
export const motion = () => !preference.matches && !settings.reduced;
export const remember = () => storage.save("settings", settings);
let audio;
export function blip(hit = true, rare = false, move = "") {
  if (!settings.sound) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume().catch(() => {});
    const signature = {
      tackle: [220, 330],
      scratch: [349, 466],
      slash: [523, 659],
      "quick-attack": [392, 784],
      ember: [330, 392],
      "water-gun": [392, 294],
      "thunder-shock": [660, 880],
      "vine-whip": [262, 392],
    };
    const tones =
      hit && signature[move]
        ? signature[move]
        : rare
          ? [440, 660, 880]
          : hit
            ? [392, 523]
            : [155, 117];
    tones.forEach((hz, i) => {
      const osc = audio.createOscillator(),
        gain = audio.createGain(),
        at = audio.currentTime + i * 0.075;
      osc.type = "square";
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0.027, at);
      gain.gain.setValueAtTime(0, at + 0.052);
      osc.connect(gain).connect(audio.destination);
      osc.start(at);
      osc.stop(at + 0.055);
    });
  } catch {}
}
export async function api(path, body = undefined) {
  const options =
    body === undefined
      ? {}
      : {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Atlas-Request": "1",
          },
          body: JSON.stringify(body),
        };
  const response = await fetch(path, {
    ...options,
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) {
    let message = "The field connection was interrupted. Try again.";
    try {
      message = (await response.json()).detail || message;
    } catch {}
    throw new Error(
      typeof message === "string" ? message : "Check your entry and try again.",
    );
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
export function help(rules) {
  return `<ol class="help-steps">
    <li>${icon("pack")}Choose a difficulty and a partner.</li>
    <li>${icon("timer")}Name one answer in ${rules.ROUND_SECONDS} seconds.</li>
    <li>${icon("right")}Choose a move with Tab and arrow keys or Alt+1/2/3. Your answer and timer carry on.</li>
    <li>${icon("star")}Rarer answers score more. We estimate familiarity until a question has ${rules.OBSERVED_MINIMUM} accepted Daily answers.</li>
    <li>${icon("flag")}Land ${rules.HITS_TO_KO} hits to win. Play all ${rules.ROUNDS} rounds.</li></ol>${rarity(rules)}`;
}
export function record(state) {
  recordDiscoveries(storage, state.history);
  if (!state.complete) return;
  const history = storage.read("history", {});
  history[state.id] = {
    id: state.id,
    day: state.day,
    mode: state.mode,
    difficulty: state.difficulty,
    score: state.total,
    partner: state.partner.id,
    opponent: state.opponent.name,
    won: state.hp === 0,
    hits: state.hits,
  };
  storage.save("history", history);
  const days = [
    ...new Set(
      Object.values(history)
        .filter((x) => x.mode === "daily")
        .map((x) => x.day),
    ),
  ]
    .sort()
    .reverse();
  let streak = days.length ? 1 : 0;
  for (
    let i = 1;
    i < days.length &&
    Date.parse(days[i - 1]) - Date.parse(days[i]) === 86400000;
    i++
  )
    streak++;
  storage.save("streak", { day: days[0], count: streak });
}
export function partnerWins(id) {
  const history = storage.read("history", {});
  return Object.values(history).filter((r) => r.won && r.partner === id).length;
}
