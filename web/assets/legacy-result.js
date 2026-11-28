// Existing bookmarks refer to pre-battle sessions with their original rules.
import { $, api, esc, key, action } from "./battle-client.js";

export async function legacy(main, id, current) {
  const url = "/api/sessions/" + encodeURIComponent(id);
  let busy = false,
    state,
    timer = 0;
  async function load(endpoint = "", body = undefined) {
    if (busy || !current()) return;
    busy = true;
    clearTimeout(timer);
    try {
      const next = await api(url + endpoint, body);
      if (!current()) return;
      state = next;
      paint();
    } catch (err) {
      if (current())
        main.insertAdjacentHTML(
          "beforeend",
          `<p class="loading" role="alert">${esc(err.message)} ${key("legacy-retry", "Retry")}</p>`,
        );
      if (current()) $("#legacy-retry").onclick = () => load();
    } finally {
      busy = false;
    }
  }
  function paint() {
    const s = state,
      r = s.round,
      active = s.phase === "active";
    const title =
      s.phase === "complete"
        ? s.total + " points"
        : r.prompt || "Ready for round " + s.index + "?";
    const notes = (
      r,
    ) => `<details class="history-line"><summary>${esc(r.canonical || r.status)} · ${r.points} pts</summary><p>${esc(r.prompt)}</p>
      <p>${esc(r.explanation)} <a href="${esc(r.source)}" rel="noreferrer" target="_blank">Source</a></p>
      <ul>${r.valid_answers.map((a) => `<li>${esc(a.name)} · ${a.points} pts</li>`).join("")}</ul></details>`;
    main.innerHTML = `<section class="screen"><div class="sheet result-sheet"><p class="kicker">Earlier expedition</p><h1>${esc(title)}</h1>
      <div class="scroll-pane"><p>${esc(r.scope || "")} · ${s.total} pts</p>${s.history.map(notes).join("")}</div>
      ${
        active
          ? `<form id="legacy-answer" class="answer-row"><label for="old-guess">Your answer</label><input class="field-input" id="old-guess" maxlength="120"><button class="key">Answer</button></form>
      <p aria-live="polite">${esc(s.feedback?.message || "")}</p>`
          : ""
      }
      <div class="button-row">${s.phase === "ready" ? key("old-start", "Start round") : active ? key("old-skip", "Skip") : s.phase === "result" ? key("old-next", "Continue") : ""}
      ${action("home", "Back to PokeGuess")}</div></div></section>`;
    if (s.phase === "ready")
      $("#old-start").onclick = () => load("/start", { index: s.index });
    if (s.phase === "result")
      $("#old-next").onclick = () => load("/advance", { index: s.index });
    if (active) {
      const act = (action, text) =>
        load("/act", {
          index: s.index,
          action,
          text,
          key: crypto.randomUUID(),
        });
      $("#legacy-answer").onsubmit = (e) => {
        e.preventDefault();
        act("submit", $("#old-guess").value);
      };
      $("#old-skip").onclick = () => act("skip", "");
      if (r.deadline)
        timer = window.setTimeout(
          () => load(),
          Math.max(1, r.deadline - s.server_now + 50),
        );
      $("#old-guess").focus({ preventScroll: true });
    }
  }
  await load();
}
