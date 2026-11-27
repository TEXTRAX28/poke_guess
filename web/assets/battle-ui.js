import { moveRow, controlMoves } from "./move-controls.js";
import { companionMarkup, installCompanion } from "./companion.js";
import { validateName } from "./trainer.js";
import { showPokedex } from "./pokedex.js";
import { frontImage, refreshFronts } from "./front.js";
import { installGlyphs, pixelSwitch, switchState } from "./pixels.js";
import { Field } from "./scene.js";
import { icon } from "./icons.js";
import {
  $,
  esc,
  disclaimer,
  storage,
  settings,
  preference,
  motion,
  remember,
  blip,
  api,
  key,
  action,
  gem,
  help,
  record,
  partnerWins,
} from "./battle-client.js";

const main = $("#main"),
  dialog = $("#dialog"),
  world = $("#world");
const field = new Field($("#landscape"), motion);
let home,
  roster,
  frontBounds,
  run,
  screen = "",
  serial = 0,
  pending = false,
  clock = 0,
  typing = 0,
  ending = 0,
  animation = 0,
  wipeTimer = 0;
let nextState,
  opener,
  deadline = 0,
  lastTick = -1;
let inlineHelp = false;
let movesUI = null;
let homeCompanion;
const rules = () => home.rules;
const path = () => "/api/battle/runs/" + encodeURIComponent(run.id);
let guardId = null;
function installGuard(s) {
  guardId = s.complete ? null : s.id;
  if (guardId && history.state?.battleGuard !== guardId) {
    history.replaceState({ battleBase: guardId }, "", location.href);
    history.pushState({ battleGuard: guardId }, "", location.href);
  }
}
function confirmLeave(destination = "play") {
  if (!guardId) {
    go(destination);
    return;
  }
  const saved = run;
  openDialog(
    "Leave this battle?",
    "<p>" +
      (saved.mode === "daily"
        ? "Your Daily battle is saved. An active round keeps its original timer."
        : "Leaving abandons this Unlimited battle.") +
      '</p><div class="button-row">' +
      key("stay", "STAY", "hot") +
      key("leave", "LEAVE", "quiet") +
      "</div>",
  );
  $("#stay").onclick = () => dialog.close();
  $("#stay").focus();
  $("#leave").onclick = async () => {
    const button = $("#leave");
    button.disabled = true;
    try {
      if (saved.mode === "unlimited")
        await api(
          "/api/battle/runs/" + encodeURIComponent(saved.id) + "/abandon",
          {},
        );
      guardId = null;
      dialog.close();
      history.replaceState(null, "", "#" + destination);
      void route();
    } catch (err) {
      error(err);
      button.disabled = false;
    }
  };
}
const go = (hash) => {
  if (guardId && hash !== "battle/" + guardId) {
    confirmLeave(hash);
    return;
  }
  if (location.hash === "#" + hash) void route();
  else location.hash = hash;
};
const on = (selector, event, handler) =>
  $(selector)?.addEventListener(event, handler);
function focus(selector) {
  if (!dialog.open) $(selector)?.focus({ preventScroll: true });
}
function tell(message) {
  $("#announce").textContent = message;
}
function error(err) {
  const el = $("#alert");
  el.hidden = false;
  el.textContent = err?.message || "Could not open the field.";
  el.onclick = () => (el.hidden = true);
}
function paintMotion() {
  refreshFronts();
  document.documentElement.classList.toggle("motion", motion());
  homeCompanion?.refresh();
  if (!motion()) {
    finishTyping();
    settle();
    finishWipe();
  }
  field.refreshMotion();
}
function syncSound() {
  const b = $("#sound");
  b.innerHTML = icon(settings.sound ? "on" : "off");
  b.setAttribute("aria-pressed", String(settings.sound));
  b.setAttribute("aria-label", settings.sound ? "Sound on" : "Sound off");
}
function toggleSound() {
  settings.sound = !settings.sound;
  remember();
  syncSound();
  if (settings.sound) blip();
}
function viewport() {
  const v = window.visualViewport;
  if (v && v.height < innerHeight - 2)
    document.documentElement.style.setProperty(
      "--vh",
      Math.round(v.height) + "px",
    );
  else document.documentElement.style.removeProperty("--vh");
  alignBattle();
}
function alignBattle() {
  const box = $(".battle-box") || $(".result-sheet");
  const edge = box
    ? Math.round(
        box.getBoundingClientRect().top - world.getBoundingClientRect().top,
      )
    : null;
  if (field.boxY !== edge) {
    field.boxY = edge;
    field.build();
  }
  field.draw();
}
const boxSize = new ResizeObserver(alignBattle);
function frame(mode, phase, partner, foe) {
  boxSize.disconnect();
  field.boxY = null;
  field.set(mode, phase, partner, foe);
  const box = $(".battle-box") || $(".result-sheet");
  if (box) {
    boxSize.observe(box);
    alignBattle();
  }
  world.dataset.screen = screen;
  $("#home-key").hidden = screen === "home";
}
function openDialog(title, content, drawer = false) {
  if (!dialog.open) opener = document.activeElement;
  dialog.classList.toggle("drawer", drawer);
  $("#dialog-body").innerHTML =
    (drawer || title === "About and credits" ? '<img class="brand-mark" src="/assets/pokeguess.png" alt="PokeGuess">' : "") +
    `<div class="dialog-head"><h2 id="dialog-title">${esc(title)}</h2>
    <button id="close" class="square" aria-label="Close">${icon("close")}</button></div>${content}`;
  if (!dialog.open) dialog.showModal();
  $("#close").onclick = () => dialog.close();
  $("#close").focus();
}
function menu() {
  openDialog(
    "Field menu",
    '<p class="trainer-line" id="menu-trainer"></p><div class="menu-list">' +
      [
        ["daily", "flag", "Daily battle"],
        ["unlimited", "ball", "Unlimited battle"],
        ["pokedex", "book", "Pokédex"],
        ["help", "pack", "How to play"],
        ["settings", "settings", "Settings"],
        ["about", "grass", "About and credits"],
        ["privacy", "lock", "Privacy"],
      ]
        .map(([id, art, title]) => action(id, icon(art) + title))
        .join("") +
      "</div>",
    true,
  );
  $("#menu-trainer").textContent = storage.read("trainer", "Trainer");
}
function nameDialog(first, done) {
  const previous = storage.read("trainer", "Trainer");
  openDialog(
    first ? "Welcome, trainer. What's your name?" : "Trainer name",
    '<form id="trainer-form" novalidate><label for="trainer-input">Trainer name</label><input class="field-input" id="trainer-input" autocomplete="off" aria-describedby="name-hint name-error"><p id="name-hint">1–12 letters, digits, spaces, hyphens or apostrophes.</p><p id="name-error" role="alert"></p><div class="button-row"><button class="key hot" type="submit">OK</button><button class="key quiet" type="button" id="name-skip">' +
      (first ? "Skip" : "Cancel") +
      "</button></div></form>",
  );
  if (!first) $("#trainer-input").value = previous;
  let committed = false;
  const finish = (name) => {
    if (name) storage.save("trainer", name);
    committed = true;
    dialog.close();
  };
  dialog.addEventListener(
    "close",
    () => {
      if (first && !committed) storage.save("trainer", "Trainer");
      done?.();
    },
    { once: true },
  );
  $("#trainer-form").onsubmit = (e) => {
    e.preventDefault();
    const name = validateName($("#trainer-input").value);
    if (!name) {
      $("#name-error").textContent = "Use 1–12 allowed characters.";
      $("#trainer-input").focus();
      return;
    }
    finish(name);
  };
  $("#name-skip").onclick = () => finish(first ? "Trainer" : null);
  $("#trainer-input").focus();
}
function preferences() {
  openDialog(
    "Settings",
    pixelSwitch("music", "SOUND FX", settings.sound) +
      pixelSwitch("reduce", "REDUCE MOTION", !motion(), preference.matches) +
      key("rename", "Edit trainer name", "quiet"),
  );
  $("#rename").onclick = () => nameDialog(false, preferences);
  $("#music").onclick = () => {
    toggleSound();
    switchState($("#music"), settings.sound);
  };
  $("#reduce").onclick = () => {
    settings.reduced = !settings.reduced;
    remember();
    paintMotion();
    switchState($("#reduce"), !motion());
  };
}
function doAction(name) {
  if (name === "menu") {
    menu();
    return;
  }
  if (name === "help") {
    openDialog("How to play", help(rules()));
    return;
  }
  if (name === "settings") {
    preferences();
    return;
  }
  if (name === "about") {
    openDialog(
      "About and credits",
      `<div class="prose"><p>${disclaimer}</p><p>Your trainer name stays in this browser. It is private and is omitted from shared results.</p>
    <p>Battle data and original Black/White sprite files come from <a href="https://pokeapi.co/" rel="noreferrer" target="_blank">PokéAPI</a>. Character and game index selections credit <a href="https://bulbapedia.bulbagarden.net/wiki/Bulbapedia:Copyrights" target="_blank" rel="noreferrer">Bulbapedia contributors</a>. Those selections use <a href="https://creativecommons.org/licenses/by-nc-sa/2.5/" target="_blank" rel="noreferrer">CC BY-NC-SA 2.5</a>.</p>
    <p>Pixelify Sans and Silkscreen use the SIL Open Font License. Missing Unicode characters use locally bundled bitmap artwork from <a href="https://unifoundry.com/unifont/" target="_blank" rel="noreferrer">GNU Unifont</a>. The field scenery and sound effects were made for PokeGuess.</p>
    <p>Starting rarity is an editorial familiarity estimate. After ${rules().OBSERVED_MINIMUM} accepted Daily answers to the same prompt, pick frequency sets each new award.</p></div>`,
    );
    return;
  }
  if (name === "privacy") {
    openDialog(
      "Privacy",
      '<div class="prose"><p>This game uses a guest cookie to recognise daily battles. The local server stores battle results and daily answer counts. Submitted battle text expires after seven days of active use.</p><p>This browser stores your partner, settings, recent results, streak and discoveries. Sharing copies plain text.</p></div>' +
        '<div class="button-row end">' +
        action("dismiss-privacy", "Got it", "hot") +
        "</div>",
    );
    $('dialog [data-action="dismiss-privacy"]').focus();
    return;
  }
  if (name === "dismiss-privacy") {
    storage.save("privacy-notice-dismissed", true);
    const notice = $(".home-footer");
    if (notice) notice.hidden = true;
    if (dialog.open) {
      opener = $("#menu");
      dialog.close();
    } else focus("#menu");
    tell("Privacy notice dismissed. Privacy is available in the field menu.");
    return;
  }
  if (dialog.open) dialog.close();
  if (name === "daily" || name === "unlimited") {
    transition("difficulty/" + name);
    return;
  }
  if (name === "pokedex") {
    go("pokedex");
    return;
  }
  if (name === "home") go("play");
}
function finishWipe() {
  clearTimeout(wipeTimer);
  $("#wipe").hidden = true;
}
function transition(hash) {
  if (motion()) {
    const wipe = $("#wipe");
    wipe.hidden = false;
    wipe.innerHTML = "<i></i>".repeat(9);
    clearTimeout(wipeTimer);
    wipeTimer = window.setTimeout(finishWipe, 680);
  }
  go(hash);
}
function countdown() {
  const ms = Math.max(0, home.reset - (Date.now() + home.offset));
  const s = Math.ceil(ms / 1000);
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
    .map((v) => String(v).padStart(2, "0"))
    .join(":");
}
async function refreshHome() {
  const [h, partners, bounds] = await Promise.all([api("/api/battle/home"),
    roster || api("/api/battle/partners"), frontBounds || api("/assets/sprites/bounds.json")]);
  h.offset = h.now - Date.now();
  home = h;
  field.partnerView = h.rules.BATTLE_PARTNER_VIEW;
  roster = partners;
  frontBounds = bounds;
}
function showHome() {
  screen = "home";
  inlineHelp = false;
  const r = rules(),
    daily = home.daily;
  const active = [settings.difficulty, ...Object.keys(daily)]
    .map((d) => daily[d])
    .find((s) => s && !s.done);
  const finished = [settings.difficulty, ...Object.keys(daily)]
    .map((d) => daily[d])
    .find((s) => s?.done);
  main.innerHTML = `<div class="home-title"><h1 class="wordmark"><span class="visually-hidden">PokeGuess</span><img src="/assets/pokeguess.png" alt=""></h1>
    <div class="subtitle">THE DAILY BATTLE</div><p class="home-stats">${r.ROUNDS} questions · ${r.ROUND_SECONDS} seconds each · rarer answers hit harder</p></div>
    ${companionMarkup()}
    <div class="home-console"><div class="sheet inline-help" id="inline-help" hidden>${help(r)}</div>
    <button id="how" class="how-toggle" aria-controls="inline-help" aria-expanded="false">▸ HOW TO PLAY</button>
    <button class="launch" id="launch">${icon("ball")}<span>${active ? "RESUME BATTLE" : finished ? "SEE TODAY'S RESULT" : esc(r.START_LABEL || "START BATTLE")}</span>${icon("ball")}</button>
    <div class="home-row"><span class="daily-number">DAILY #${home.number}${finished ? '<br><span class="reset-clock"></span>' : ""}</span>
    ${action("unlimited", "UNLIMITED")}${action("pokedex", "POKÉDEX")}</div></div>
    <footer class="home-footer"${storage.read("privacy-notice-dismissed", false) ? " hidden" : ""}><span>${disclaimer}</span><a class="compact-credit" href="#about" data-action="about">Fan project · Credits</a> <a href="#privacy" data-action="privacy" aria-haspopup="dialog">Privacy</a>
    ${action("dismiss-privacy", "Got it", "quiet")}</footer>`;
  $("#launch").onclick = () =>
    active
      ? go("battle/" + active.id)
      : finished
        ? go("result/" + finished.id)
        : transition("difficulty/daily");
  $("#how").onclick = () => {
    inlineHelp = !inlineHelp;
    $("#inline-help").hidden = !inlineHelp;
    $("#how").setAttribute("aria-expanded", String(inlineHelp));
    $("#how").textContent = (inlineHelp ? "▾" : "▸") + " HOW TO PLAY";
  };
  frame("home", "home", null, null);
  homeCompanion = installCompanion(roster, frontBounds, r.DEFAULT_PARTNER, field, homePicker, tell);
  watchReset();
}
function watchReset() {
  const show = () => {
    for (const el of document.querySelectorAll(".reset-clock")) {
      el.textContent = "Next in " + countdown();
      el.setAttribute("aria-label", "Next Daily battle in " + countdown());
    }
    if (Date.now() + home.offset >= home.reset) void route();
  };
  show();
  clock = window.setInterval(show, 1000);
}
const diffArt = { easy: "ball", medium: "ultra", hard: "master" };
function difficulty(mode) {
  screen = "difficulty";
  const entries = Object.entries(rules().DIFFICULTIES);
  let picked = settings.difficulty;
  main.innerHTML = `<section class="screen"><div class="sheet"><div class="sheet-heading"><div><p class="kicker">${mode === "daily" ? "DAILY #" + home.number : "UNLIMITED"}</p><h1>Choose a difficulty</h1></div></div>
    <div class="choices">${entries.map(([id, v]) => `<button class="difficulty-card" data-diff="${id}" aria-pressed="${id === picked}">${icon(diffArt[id])}<strong>${v.label}</strong><span class="desc">${v.description}</span>${home.daily[id]?.done ? "<small>Done today</small>" : ""}</button>`).join("")}</div>
    <div class="button-row end">${action("home", "Back")}${key("choose-difficulty", "Continue " + icon("right"), "hot")}</div></div></section>`;
  function next() {
    settings.difficulty = picked;
    remember();
    const existing = mode === "daily" && home.daily[picked];
    if (existing) {
      go((existing.done ? "result/" : "battle/") + existing.id);
      return;
    }
    go("partner/" + mode + "/" + picked);
  }
  main.querySelectorAll("[data-diff]").forEach(
    (b) =>
      (b.onclick = () => {
        picked = b.dataset.diff;
        next();
      }),
  );
  $("#choose-difficulty").onclick = next;
  frame(picked, "setup", null, null);
  focus(`[data-diff="${picked}"]`);
}
const dex = (id) => "#" + String(id).padStart(3, "0");
function rosterMarkup() {
  const types = [...new Set(roster.flatMap((p) => p.types))].sort();
  return `<div class="partner-controls"><label class="partner-tools">${icon("search")}<input class="field-input" id="partner-search" type="search" aria-label="Search partners" placeholder="Search Pokémon" autocomplete="off"></label>
    <details class="partner-filters"><summary>Types</summary><div class="filters" aria-label="Filter by type">${["", ...types].map((t) => `<button class="chip" data-type="${esc(t)}" aria-pressed="${!t}">${esc(t || "All types")}</button>`).join("")}</div></details></div>
    <div class="partner-layout"><div class="partner-preview" id="pick"></div><div class="roster" id="roster" aria-label="Partner roster"></div></div>`;
}

function mountRoster(onPick) {
  let selected = settings.partner || rules().DEFAULT_PARTNER, search = "", filter = "";
  function preview() {
    const p = roster.find((p) => p.id === selected);
    $("#pick").innerHTML =
      frontImage(p.id, p.animated) +
      "<div><small>" +
      dex(p.id) +
      "</small><strong>" +
      esc(p.name) +
      '</strong><div class="types">' +
      p.types.map((t) => '<span class="badge">' + esc(t) + "</span>").join("") +
      "</div><small>" +
      partnerWins(p.id) +
      " battles won</small></div>";
  }
  function grid() {
    const query = search.trim().toLowerCase();
    const matches = roster.filter(
      (p) =>
        (!filter || p.types.includes(filter)) &&
        (p.name.toLowerCase().includes(query) || dex(p.id).includes(query)),
    );
    $("#roster").innerHTML =
      matches
        .map(
          (p) =>
            `<button class="roster-entry" data-pick="${p.id}" aria-pressed="${p.id === selected}"><span class="sprite-slot">${frontImage(p.id, p.animated, { lazy: true })}</span><small>${dex(p.id)}</small><strong>${esc(p.name)}</strong></button>`,
        )
        .join("") || "<p>No partners match.</p>";
    $("#roster").scrollTop = 0;
  }
  $("#roster").onclick = (e) => {
    const b = e.target.closest("[data-pick]");
    if (!b) return;
    $("#roster [aria-pressed=true]")?.setAttribute("aria-pressed", "false");
    selected = Number(b.dataset.pick);
    b.setAttribute("aria-pressed", "true");
    preview();
    onPick(roster.find((p) => p.id === selected));
  };
  $("#partner-search").oninput = (e) => {
    search = e.currentTarget.value;
    grid();
  };
  $(".filters").onclick = (e) => {
    const b = e.target.closest("[data-type]");
    if (!b) return;
    filter = b.dataset.type;
    $(".filters [aria-pressed=true]").setAttribute("aria-pressed", "false");
    b.setAttribute("aria-pressed", "true");
    grid();
  };
  preview();
  grid();
  return () => selected;
}

function homePicker(choose) {
  dialog.classList.add("partner-modal");
  openDialog("Change partner", '<div class="partner-sheet">' + rosterMarkup() + "</div>");
  opener = $("#change-partner");
  mountRoster((p) => {
    dialog.close();
    choose(p);
  });
  $("#partner-search").focus();
}

function partner(mode, tier) {
  screen = "partner";
  main.innerHTML = `<section class="screen"><div class="sheet partner-sheet"><div class="sheet-heading"><div><p class="kicker">${esc(rules().DIFFICULTIES[tier].label)} · ${esc(mode)}</p><h1>Choose partner</h1></div></div>
    ${rosterMarkup()}
    <div class="button-row end">${key("back", "Back", "quiet")}${key("confirm", "Choose partner " + icon("right"), "hot")}</div></div></section>`;
  const selection = mountRoster((p) => {
    settings.partner = p.id;
    remember();
  });
  $("#back").onclick = () => go("difficulty/" + mode);
  $("#confirm").onclick = async () => {
    const selected = selection();
    if (pending) return;
    pending = true;
    const generation = serial;
    $("#confirm").disabled = true;
    try {
      const s = await api("/api/battle/runs", {
        mode,
        difficulty: tier,
        partner: selected,
      });
      if (generation !== serial) return;
      settings.partner = selected;
      settings.difficulty = tier;
      remember();
      nextState = s;
      go((s.complete ? "result/" : "battle/") + s.id);
    } catch (err) {
      if (generation === serial) {
        error(err);
        $("#confirm").disabled = false;
      }
    } finally {
      if (generation === serial) pending = false;
    }
  };
  frame(tier, "partner", null, null);
  focus("#confirm");
}
function pips(s) {
  return (
    '<span class="pips" aria-hidden="true">' +
    Array.from(
      { length: rules().ROUNDS },
      (_, i) =>
        `<i class="${i < s.history.length ? "past" : i === s.index - 1 ? "now" : ""}"></i>`,
    ).join("") +
    "</span>"
  );
}
function nameplate(s, hp = s.hp) {
  return `<div class="nameplate"><div class="nameplate-top"><strong>${esc(s.opponent.name)}</strong>${icon("grass")}</div>
    <div class="hp-row"><small>HP</small><span class="hp" aria-label="${hp} of ${rules().HITS_TO_KO} HP">${Array.from({ length: rules().HITS_TO_KO }, (_, i) => `<i class="${i < hp ? "alive" : ""}"></i>`).join("")}</span></div></div>`;
}
function intro(s) {
  screen = "intro";
  main.innerHTML =
    nameplate(s) +
    `<section class="battle-box"><div class="battle-top">${esc(rules().DIFFICULTIES[s.difficulty].label)} · ${s.mode === "daily" ? "Daily #" + s.number : "Unlimited"}</div>
    <h1>A wild ${esc(s.opponent.name)} appeared!</h1><p class="feedback-caption">${esc(s.partner.name)} is ready.</p><div class="actions button-row">${key("begin", "Begin battle " + icon("right"), "hot")}</div></section>`;
  frame(s.difficulty, "intro", s.partner.id, s.opponent.id);
  $("#begin").onclick = () => startRound(1);
  focus("#begin");
}
function finishTyping() {
  clearInterval(typing);
  const text = $("#typed");
  if (text) text.textContent = text.dataset.full;
}
function writePrompt(text) {
  const el = $("#typed");
  el.dataset.full = text;
  if (!motion()) {
    finishTyping();
    return;
  }
  let length = 0;
  const chunk = Math.max(2, Math.ceil(text.length / 15));
  const step = () => {
    length += chunk;
    el.textContent = text.slice(0, length);
    if (length >= text.length) clearInterval(typing);
  };
  typing = window.setInterval(step, 32);
  step();
}
function battleRound(s) {
  screen = "battle";
  const r = s.round;
  main.innerHTML =
    nameplate(s) +
    `<section class="battle-box round-panel"><div class="battle-top"><span>${esc(r.category)}</span>
    <span class="round-number">${s.hp === 0 ? "Bonus round · " : ""}${s.index}/${rules().ROUNDS}</span>${pips(s)}</div>
    <h1 class="typed" aria-label="${esc(r.text)}"><span class="reserve" aria-hidden="true">${esc(r.text)}</span><span id="typed" aria-hidden="true"></span></h1>
    <p class="era">${esc(r.era)}</p><div class="clock-line">${icon("timer")}<span class="time-bar" aria-hidden="true">${"<i></i>".repeat(rules().ROUND_SECONDS)}</span><span id="seconds"></span></div>
    ${moveRow(s.partner)}<form id="answer-form" class="answer-row" autocomplete="off"><input class="field-input" id="answer" aria-label="Your answer" placeholder="Your answer…" maxlength="120" autocapitalize="none" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="send"><button class="key" id="submit" type="submit">Answer</button></form>
    ${s.escaping ? '<p class="era">It’s getting away…</p>' : ""}</section>`;
  frame(s.difficulty, "battle", s.partner.id, s.hp ? s.opponent.id : null);
  movesUI = controlMoves(s, error);
  writePrompt(r.text);
  $("#answer").value = storage.read("draft:" + s.id + ":" + s.index, "");
  $("#answer").oninput = (e) => {
    finishTyping();
    storage.save("draft:" + s.id + ":" + s.index, e.currentTarget.value);
  };
  $("#answer-form").onsubmit = (e) => {
    e.preventDefault();
    commitAnswer();
  };
  deadline = performance.now() + r.deadline - s.now;
  lastTick = -1;
  function tick() {
    const ms = deadline - performance.now(),
      sec = Math.min(rules().ROUND_SECONDS, Math.max(0, Math.ceil(ms / 1000)));
    if (sec !== lastTick) {
      lastTick = sec;
      $("#seconds").textContent = sec + "s";
      const bar = $(".time-bar");
      bar.className =
        "time-bar" + (sec <= 5 ? " urgent" : sec <= 10 ? " low" : "");
      Array.from(bar.children).forEach((el, i) =>
        el.classList.toggle("full", i < sec),
      );
    }
    if (ms <= 0) {
      $("#submit").disabled = true;
      if (ms < -(rules().GRACE_SECONDS * 1000 + 25) && !pending) syncRun();
    }
  }
  clock = window.setInterval(tick, 150);
  tick();
  focus("#answer");
}
function stopRound() {
  clearInterval(clock);
  clearInterval(typing);
  clearTimeout(ending);
}
async function syncRun() {
  if (pending || !run) return;
  const g = serial;
  pending = true;
  try {
    const s = await api(path());
    if (g !== serial) return;
    if (
      run.phase === "active" &&
      s.phase === "active" &&
      s.index === run.index
    ) {
      deadline = performance.now() + s.round.deadline - s.now;
      return;
    }
    showState(
      s,
      run.phase === "active" && s.history.at(-1)?.status === "timeout",
    );
  } catch (err) {
    if (g === serial) {
      error(err);
      clearInterval(clock);
      clock = window.setTimeout(syncRun, 2400);
    }
  } finally {
    if (g === serial) pending = false;
  }
}
async function operation(endpoint, data, animate) {
  if (pending) return;
  pending = true;
  const g = serial;
  const button = $("#submit") || $("#next") || $("#begin");
  if (button) button.disabled = true;
  try {
    const s = await api(path() + endpoint, data);
    if (g !== serial) return;
    if (endpoint === "/answer")
      storage.save("draft:" + s.id + ":" + data.index, "");
    showState(s, animate);
  } catch (err) {
    if (g === serial) {
      error(err);
      if (button) button.disabled = false;
    }
  } finally {
    if (g === serial) pending = false;
  }
}
function startRound(i) {
  settle();
  return operation("/start", { index: i }, false);
}
function commitAnswer() {
  if (screen === "battle" && !pending && performance.now() < deadline)
    void operation(
      "/answer",
      {
        index: run.index,
        token: run.round.token,
        text: $("#answer").value,
        move: movesUI?.selection() ?? null,
      },
      true,
    );
}
function settle() {
  clearTimeout(animation);
  field.settle();
  const effectLine = $("#attack-stage");
  if (effectLine)
    effectLine.closest(".battle-box").classList.remove("playing-move");
  if (screen === "feedback" && run)
    field.set(
      run.difficulty,
      "battle",
      run.partner.id,
      run.hp && !run.complete ? run.opponent.id : null,
    );
}
function feedback(s, animate) {
  const previousHeight =
    screen === "battle" ? $(".battle-box")?.offsetHeight : 0;
  screen = "feedback";
  const outcome = s.history.at(-1),
    hit = outcome.status === "hit",
    tier = rules().TIERS.find((t) => t.points === outcome.points);
  const ko = hit && s.hits === rules().HITS_TO_KO,
    bonus = s.hits > rules().HITS_TO_KO || (!hit && s.hp === 0);
  const attack = hit
    ? outcome.move
      ? s.partner.name + " used " + outcome.move.name + "!"
      : s.partner.name + " attacked!"
    : s.partner.name + "'s attack missed!";
  const message = hit
    ? bonus
      ? "Bonus answer scored."
      : tier.message
    : outcome.status === "timeout"
      ? "Time ran out."
      : outcome.submitted?.trim()
        ? "That answer missed."
        : "No answer this round.";
  const detail = ko
    ? `Wild ${s.opponent.name} fainted! +${s.ko} KO bonus.`
    : s.complete && s.hp
      ? `Wild ${s.opponent.name} got away…`
      : s.escaping
        ? "It’s getting away…"
        : hit
          ? bonus
            ? `Wild ${s.opponent.name} already fainted.`
            : `${s.partner.name} landed a hit.`
          : s.hp
            ? `${s.opponent.name} struck back.`
            : `${s.partner.name} holds the field.`;
  main.innerHTML =
    nameplate(s) +
    `<section class="battle-box round-panel ${animate && motion() ? "playing-move" : ""}"><div class="battle-top"><span>${esc(outcome.category)}</span><span class="round-number">${bonus ? "Bonus round · " : ""}${s.index}/${rules().ROUNDS}</span>${pips(s)}</div>
    <div class="hit-line">${gem(tier)} ${esc(tier?.label || "Miss")} · +${outcome.points} pts</div>
    <div role="log" aria-live="polite"><h1 class="verdict" tabindex="-1">${esc(attack)}</h1><p id="attack-stage">${esc(message)}</p><p class="feedback-caption">${outcome.entry ? esc(outcome.entry.name) + " · " : ""}${esc(detail)}</p></div>
    <p class="era">${outcome.valid_count} valid answers${hit ? " · " + (outcome.basis === "observed" ? "Scored from Daily picks" : "Scored by estimated familiarity") : ""}</p>
    <div class="button-row">${key("next", (s.complete ? "See result" : "Next round") + " " + icon("right"), "hot")}<strong>${s.total} pts</strong></div></section>`;
  if (previousHeight)
    $(".round-panel").style.minHeight =
      `min(${previousHeight}px, calc(100% - 72px))`;
  const target =
    (s.hp > 0 && !s.complete) || (animate && !bonus && (ko || s.hp > 0));
  frame(s.difficulty, "battle", s.partner.id, target ? s.opponent.id : null);
  if (animate) {
    field.play(
      hit,
      outcome.points,
      ko,
      !bonus,
      s.complete && s.hp > 0,
      outcome.move?.key,
      settle,
    );
    if (motion()) {
      const stage = $("#attack-stage");
      ending = window.setTimeout(() => {
        stage.closest(".battle-box")?.classList.remove("playing-move");
      }, 600);
    }
    blip(hit, outcome.points >= 75, outcome.move?.key);
    animation = window.setTimeout(settle, 1150);
  }
  $("#next").onclick = () =>
    s.complete ? go("result/" + s.id) : startRound(s.index + 1);
  tell(attack + " " + message + " " + detail);
  focus("#next");
}
function showState(s, animate = false) {
  stopRound();
  clearTimeout(animation);
  field.settle();
  run = s;
  installGuard(s);
  record(s);
  if (s.phase === "intro") intro(s);
  else if (s.phase === "active") battleRound(s);
  else feedback(s, animate);
}
function historyRow(r) {
  const tier = rules().TIERS.find((t) => t.points === r.points);
  const top = r.top
    ? r.top.map((a) => esc(a.name) + " (" + a.count + ")").join(", ")
    : "Not enough trainers yet.";
  return `<details class="history-line"><summary>${r.index}. ${esc(r.entry?.name || (r.status === "timeout" ? "Timed out" : "Miss"))} · ${esc(tier?.label || "Miss")} · ${r.points} pts</summary>
    <p>${esc(r.prompt)}</p><p>${r.valid_count} valid answers · Your answer · ${esc(r.submitted || r.entry?.name || "—")}</p><p>Common picks · ${top}</p>
    <p><a href="${esc(r.sources[0])}" target="_blank" rel="noreferrer">Prompt source</a>${r.basis ? " · " + (r.basis === "fame" ? "Familiarity estimate" : "Observed Daily picks") : ""}</p></details>`;
}
function result(s) {
  screen = "result";
  run = s;
  installGuard(s);
  record(s);
  const win = s.hp === 0,
    who = s.opponent.name;
  const label = s.mode === "daily" ? "Daily #" + s.number : "Unlimited";
  const tier = rules().DIFFICULTIES[s.difficulty].label;
  main.innerHTML = `<section class="screen"><div class="sheet result-sheet"><div class="sheet-heading"><div><p class="kicker">${esc(label)} · ${esc(tier)}</p>
    <h1>Wild ${esc(who)} ${win ? "fainted!" : "got away…"}</h1></div>${icon(win ? "flag" : "grass")}</div>
    <div class="scroll-pane" tabindex="0" aria-label="Battle result"><div class="result-actor">${frontImage(s.partner.id, s.partner.animated)}<div class="result-score">${s.total} pts</div></div>
    <div class="score-list"><span>Answers +${s.total - s.ko - s.flawless}</span><span>KO +${s.ko}</span><span>Flawless +${s.flawless}</span></div>
    <div class="gem-strip" aria-label="Seven round results">${s.history.map((r) => `<span role="img" aria-label="Round ${r.index}: ${esc(r.tier || "miss")}">${gem(rules().TIERS.find((t) => t.points === r.points))}</span>`).join("")}</div>
    ${s.history.map(historyRow).join("")}</div>
    <div class="button-row">${key("share", icon("copy") + " Copy result", "hot")}${action("daily", "Other difficulty")}${action("unlimited", "Unlimited")}${action("pokedex", "POKÉDEX")}</div>
    <p class="era reset-clock"></p></div></section>`;
  $("#share").onclick = async () => {
    const text =
      `PokeGuess ${label} · ${tier} · ${win ? "Victory" : "Escape"} ${s.hits}/${rules().ROUNDS} · ${s.total} pts\n` +
      s.history
        .map(
          (r) =>
            rules().TIERS.find((t) => t.points === r.points)?.square || "⬛",
        )
        .join("");
    try {
      await navigator.clipboard.writeText(text);
      $("#share").textContent = "Copied";
      tell("Result copied.");
    } catch {
      openDialog(
        "Copy result",
        '<textarea id="copy-caption" class="field-input" readonly></textarea>',
      );
      $("#copy-caption").value = text;
      $("#copy-caption").select();
    }
  };
  frame(s.difficulty, "result", s.partner.id, null);
  watchReset();
  focus("#share");
}
async function route() {
  const gen = ++serial;
  homeCompanion?.dispose();
  homeCompanion = null;
  stopRound();
  clearTimeout(animation);

  pending = false;
  $("#alert").hidden = true;
  if (dialog.open) dialog.close();
  field.settle();
  const parts = location.hash.slice(1).split("/"),
    [page, id, tier] = parts;
  try {
    if (!home || !page || page === "play" || page === "difficulty")
      await refreshHome();
    if (gen !== serial) return;
    if (!storage.read("trainer", null)) {
      showHome();
      nameDialog(true, () => void route());
      return;
    }
    if (page !== "battle") guardId = null;
    if (page === "journal") {
      history.replaceState(history.state, "", "#pokedex");
      void route();
      return;
    }
    if (page === "difficulty" && ["daily", "unlimited"].includes(id))
      difficulty(id);
    else if (
      page === "partner" &&
      ["home", "daily", "unlimited"].includes(id) &&
      rules().DIFFICULTIES[tier]
    ) {
      if (!roster) roster = await api("/api/battle/partners");
      if (gen !== serial) return;
      if (id === "home") {
        history.replaceState(history.state, "", "#play");
        showHome();
        $("#change-partner").click();
      } else partner(id, tier);
    } else if (["battle", "result"].includes(page) && id) {
      const s =
        nextState?.id === id
          ? nextState
          : await api("/api/battle/runs/" + encodeURIComponent(id));
      nextState = null;
      if (gen !== serial) return;
      if (s.complete) result(s);
      else showState(s);
    } else if (page === "pokedex") {
      screen = "pokedex";
      frame("home", "setup", null, null);
      await showPokedex(main, openDialog, () => gen === serial);
    } else if (page === "run" && id) {
      const { legacy } = await import("./legacy-result.js");
      if (gen === serial) {
        screen = "legacy";
        frame("home", "setup", null, null);
        await legacy(main, id, () => gen === serial);
      }
    } else showHome();
  } catch (err) {
    if (gen !== serial) return;
    screen = "error";
    main.innerHTML = `<div class="screen"><section class="sheet"><h1>Field unavailable</h1><p class="era">${esc(err.message)}</p>${key("retry", "Try again")} ${action("home", "Home")}</section></div>`;
    $("#retry").onclick = route;
    frame("home", "setup", null, null);
  }
}
$("#home-key").innerHTML = icon("house") + " HOME";
$("#home-key").onclick = () => go("play");
$("#menu").innerHTML = icon("menu");
$("#settings").innerHTML = icon("settings");
syncSound();
paintMotion();
viewport();
$(".loading").insertAdjacentHTML("afterbegin", icon("ball"));
$("#menu").onclick = menu;
$("#settings").onclick = preferences;
$("#sound").onclick = toggleSound;
document.addEventListener("click", (e) => {
  const a =
    e.target instanceof Element ? e.target.closest("[data-action]") : null;
  if (a) {
    e.preventDefault();
    doAction(a.getAttribute("data-action"));
  }
});
dialog.addEventListener("close", () => {
  if (!dialog.open && dialog.classList.contains("partner-modal")) {
    dialog.classList.remove("partner-modal");
    $("#dialog-body").replaceChildren();
  }
  if (opener?.isConnected) opener.focus({ preventScroll: true });
});
dialog.addEventListener("click", (e) => {
  if (e.target === dialog) {
    const b = dialog.getBoundingClientRect();
    if (
      e.clientX < b.left ||
      e.clientX > b.right ||
      e.clientY < b.top ||
      e.clientY > b.bottom
    )
      dialog.close();
  }
});
$("#wipe").onclick = finishWipe;
document.addEventListener(
  "keydown",
  (e) => {
    if (!$("#wipe").hidden) {
      e.preventDefault();
      finishWipe();
      return;
    }
    if (dialog.open) return;
    if (
      screen === "home" &&
      e.key === "Enter" &&
      (document.activeElement === document.body ||
        document.activeElement === main)
    ) {
      e.preventDefault();
      $("#launch").click();
      return;
    }
    if (screen === "home" && e.key === "Escape" && inlineHelp) {
      $("#how").click();
      $("#how").focus();
      return;
    }
    if (screen === "battle") {
      finishTyping();
      if (movesUI?.shortcut(e)) return;
    }
    if (screen === "feedback" && field.effect) settle();
  },
  true,
);
world.addEventListener("pointerdown", () => {
  if (screen === "battle") finishTyping();
  if (screen === "feedback") settle();
});
window.addEventListener("popstate", () => {
  if (!guardId) return;
  history.pushState({ battleGuard: guardId }, "", "#battle/" + guardId);
  confirmLeave("play");
});
window.addEventListener("hashchange", () => {
  if (guardId) {
    if (location.hash !== "#battle/" + guardId) {
      history.replaceState({ battleGuard: guardId }, "", "#battle/" + guardId);
      confirmLeave("play");
    }
    return;
  }
  void route();
});
document.addEventListener("visibilitychange", () => {
  document.documentElement.classList.toggle("paused", document.hidden);
  if (!document.hidden && screen === "battle") syncRun();
});
preference.addEventListener("change", paintMotion);
window.visualViewport?.addEventListener("resize", viewport);
window.addEventListener("resize", viewport);
void route();

installGlyphs(document.body);
