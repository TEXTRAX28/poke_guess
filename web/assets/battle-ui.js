import { moveRow, controlMoves } from "./move-controls.js";
import { tally } from "./result-tally.js";
import { bindResultCopy } from "./result-actions.js";
import { companionMarkup, installCompanion } from "./companion.js";
import { validateName } from "./trainer.js";
import { showPokedex } from "./pokedex.js";
import { frontImage, frontUrl } from "./front.js";
import { account, acceptProfile, loadAccount, profile, cachedProfile, clearClient } from "./account.js";
import { progressMarkup, setupProgress, showRecoveryCode } from "./progress.js";
import { sound } from "./audio.js";
import { shakeWrong } from "./effect-timing.js";
import { installGlyphs, pixelSwitch, switchState } from "./pixels.js";
import { Field } from "./scene.js";
import { icon } from "./icons.js";
import {
  $,
  esc,
  disclaimer,
  storage,
  settings,
  UNLIMITED,
  remember,
  api,
  key,
  action,
  gem,
  help,
} from "./battle-client.js";

const main = $("#main"),
  dialog = $("dialog"),
  world = $("#world");
const field = new Field($("#landscape"));
let home,
  roster,
  frontBounds,
  run,
  screen = "",
  serial = 0,
  pending = false,
  clock = 0,
  typing = 0,
  animation = 0,
  wipeTimer = 0;
let nextState,
  opener,
  deadline = 0,
  lastTick = -1;
let movesUI = null;
let homeCompanion;
let offline = false;
let selectedDex;
let stopPresentation;
let terminalSkip;
const privacy = "A random session cookie connects this browser to your private player ID. The server stores your trainer name, partners and XP, Pokédex, battle history and a hash of any recovery code you generate. Other players cannot see this data. Shared results omit your name. There are no leaderboards.";
const rules = () => home.rules;
const escapingMessage = "It’s getting away… You can still score.";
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
        : "Leaving abandons this " + UNLIMITED + ".") +
      '</p><div class="button-row">' +
      key("stay", "Stay", "hot") +
      key("leave", "Leave", "quiet") +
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
function syncSound() {
  const b = $("#sound");
  const audible = !settings.muted && (settings.music || settings.fx);
  b.innerHTML = icon(audible ? "on" : "off");
  b.setAttribute("aria-pressed", String(audible));
  b.setAttribute("aria-label", settings.muted ? "Unmute sound" : "Mute sound");
  sound.configure(settings);
}
function toggleSound() {
  settings.muted = !settings.muted;
  remember();
  syncSound();
  if (!settings.muted) sound.play("button");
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
  const origin = world.getBoundingClientRect();
  const edge = box ? Math.round(box.getBoundingClientRect().top - origin.top) : null;
  field.hud = [...document.querySelectorAll(".utilities button, .nameplate")].filter(el => el.getClientRects().length)
    .map(el => {
      const r = el.getBoundingClientRect();
      return {left:r.left-origin.left, right:r.right-origin.left, bottom:r.bottom-origin.top};
    });
  if (field.boxY !== edge) {
    field.boxY = edge;
    field.build();
  }
  field.draw();
}
const boxSize = new ResizeObserver(alignBattle);
function frame(mode, phase, partner, foe) {
  homeCompanion?.dispose(); homeCompanion = null;
  boxSize.disconnect();
  field.boxY = null;
  world.dataset.screen = screen;
  $("#home-key").hidden = screen === "home";
  field.set(mode, phase, partner, foe);
  const box = $(".battle-box") || $(".result-sheet");
  if (box) {
    boxSize.observe(box);
    for (const overlay of document.querySelectorAll(".utilities, .nameplate")) boxSize.observe(overlay);
    alignBattle();
  }
  field.danger(screen === "battle" && run?.hp === 1);
  if (phase !== "terminal") sound.scene(phase === "home" ? "home" :
    ["battle","intro"].includes(phase) ? "battle" : phase === "result" ? "result" : "setup");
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
  sound.play("menu-open");
  openDialog(
    "Field menu",
    '<p class="trainer-line" id="menu-trainer"></p><div class="menu-list">' +
      [
        ["daily", "flag", "Daily battle"],
        ["unlimited", "ball", UNLIMITED],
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
  $("#menu-trainer").textContent = profile?.trainerName || "Trainer";
}
function nameDialog(first, done) {
  const previous = profile.trainerName || "";
  openDialog(
    first ? "Welcome, trainer. What's your name?" : "Trainer name",
    '<form id="trainer-form" novalidate><label for="trainer-input">Trainer name</label><input class="field-input" id="trainer-input" autocomplete="off" aria-describedby="name-hint name-error"><p id="name-hint">1–12 letters, digits, spaces, hyphens or apostrophes.</p><p id="name-error" role="alert"></p><div class="button-row"><button class="key hot" type="submit">OK</button><button class="key quiet" type="button" id="name-skip">' +
      (first ? "Skip" : "Cancel") +
      "</button></div></form>",
  );
  if (!first) $("#trainer-input").value = previous;
  let committed = false, saving = false;
  const finish = async (name) => {
    if (saving) return;
    saving = true;
    try {
      if (name) await account("me/name", {name}, "PUT");
      committed = true;
      dialog.close();
    } catch (err) { $("#name-error").textContent = err.message; }
    finally { saving = false; }
  };
  const cancelName = (e) => { e.preventDefault(); void finish(first ? "Trainer" : null); };
  dialog.addEventListener("cancel", cancelName);
  $("#close").onclick = cancelName;
  dialog.addEventListener(
    "close",
    () => {
      dialog.removeEventListener("cancel", cancelName);
      if (committed) done?.();
      else if (first) void route();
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
    pixelSwitch("music", "Music", settings.music) + pixelSwitch("fx", "Sound FX", settings.fx) +
      key("rename", "Edit trainer name", "quiet") + progressMarkup(),
  );
  $("#rename").onclick = () => nameDialog(false, preferences);
  for (const id of ["music","fx"]) $("#" + id).onclick = () => {
    settings[id] = !settings[id]; remember(); syncSound();
    switchState($("#" + id), settings[id]);
  };
  setupProgress(openDialog, preferences, changeAccount, tell);
}
async function changeAccount(kind, updated = null) {
  ++serial;
  stopRound(); stopPresentation?.(); terminalSkip = null; sound.stop(); field.settle();
  guardId = null; run = nextState = null; home = roster = null;
  homeCompanion?.dispose(); homeCompanion = null;
  movesUI = null; deadline = 0; lastTick = -1;
  dialog.close();
  if (kind !== "day") { await clearClient(); if (updated) acceptProfile(updated); }
  syncSound();
  history.replaceState(null, "", "#play");
  if (kind === "deleted") {
    screen = "deleted";
    main.innerHTML = '<section class="screen"><div class="sheet"><h1>Your data was deleted.</h1>' + key("new-trainer","Start fresh","hot") + "</div></section>";
    frame("home", "setup", null, null);
    $("#new-trainer").onclick = route; focus("#new-trainer");
  } else await route();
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
      `<div class="prose"><p>${disclaimer}</p><p>${privacy}</p>
    <p>Battle data and original Black/White sprite files come from <a href="https://pokeapi.co/" rel="noreferrer" target="_blank">PokéAPI</a>. Character and game index selections credit <a href="https://bulbapedia.bulbagarden.net/wiki/Bulbapedia:Copyrights" target="_blank" rel="noreferrer">Bulbapedia contributors</a>. Those selections use <a href="https://creativecommons.org/licenses/by-nc-sa/2.5/" target="_blank" rel="noreferrer">CC BY-NC-SA 2.5</a>.</p>
    <p>The field lettering adapts <a href="https://github.com/fontworks-fonts/DotGothic16" target="_blank" rel="noreferrer">DotGothic16</a> and includes additional characters from <a href="https://unifoundry.com/unifont/" target="_blank" rel="noreferrer">GNU Unifont</a>. Both use the SIL Open Font License. The field scenery and sound effects were made for PokeGuess.</p>
    <p>Starting rarity is an editorial familiarity estimate. After ${rules().OBSERVED_MINIMUM} accepted Daily answers to the same prompt, pick frequency sets each new award.</p></div>`,
    );
    return;
  }
  if (name === "privacy") {
    openDialog(
      "Privacy",
      '<div class="prose"><p>' + privacy + '</p><p>Inactive anonymous accounts expire after 12 months. You can restore, reset, or delete your data in Settings.</p><a href="/api/v1/me/export" download>Export my data</a></div>' +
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
    if (offline) { offlineNotice(); return; }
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
  const wipe = $("#wipe");
  wipe.hidden = false;
  wipe.innerHTML = "<i></i>".repeat(9);
  clearTimeout(wipeTimer);
  wipeTimer = window.setTimeout(finishWipe, 680);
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
  try {
    await loadAccount();
    const [h, partners, bounds] = await Promise.all([api("/api/battle/home"),
      api("/api/battle/partners"), frontBounds || api("/assets/sprites/bounds.json")]);
    h.offset = h.now - Date.now();
    home = h; roster = partners; frontBounds = bounds; offline = false;
    const actor = roster.find(p => p.rootSpeciesId === profile.activeRootSpeciesId);
    storage.save("field-cache", {playerId:profile.id, home: {...h, daily: {}}, actor});
    cacheShell();
  } catch (err) {
    if (err.status && err.status < 500) throw err;
    const cache = storage.read("field-cache", null);
    if (!cache?.actor || cachedProfile()?.id !== cache.playerId) throw err;
    home = cache.home; roster = [cache.actor]; offline = true;
    frontBounds ||= await api("/assets/sprites/bounds.json");
  }
  field.partnerView = home.rules.BATTLE_PARTNER_VIEW;
}
function cacheShell() {
  if (!navigator.serviceWorker) return;
  void navigator.serviceWorker.ready.then(registration => {
    const urls = performance.getEntriesByType("resource").map(e => e.name);
    registration.active?.postMessage({type:"warm", urls});
  }).catch(() => {});
}
function offlineNotice() {
  openDialog("Offline", "<p>Battles need a connection. Reconnect to play with your saved partner.</p>" +
    key("retry-connection","Try again","hot"));
  $("#retry-connection").onclick = route;
}
function showHome() {
  screen = "home";
  const r = rules(),
    daily = home.daily;
  const active = [settings.difficulty, ...Object.keys(daily)]
    .map((d) => daily[d])
    .find((s) => s && !s.done);
  const finished = [settings.difficulty, ...Object.keys(daily)]
    .map((d) => daily[d])
    .find((s) => s?.done && s.id);
  main.innerHTML = `<div class="home-title"><h1 class="wordmark"><span class="visually-hidden">PokeGuess</span><img src="/assets/pokeguess.png" alt=""></h1>
    <div class="subtitle">The daily battle</div><p class="home-stats">${offline ? '<span class="badge">OFFLINE</span> ' : ""}Up to ${r.ROUNDS} questions · ${r.ROUND_SECONDS} seconds each · rarer answers hit harder</p></div>
    ${companionMarkup()}
    <div class="home-console">
    <button type="button" id="how" class="key home-shortcut how-toggle" aria-controls="inline-help" aria-expanded="false">${icon("right", "help-caret")}How to play</button>
    <section class="sheet inline-help" id="inline-help" aria-labelledby="help-title" hidden inert>
      <header class="help-panel-head"><h2 id="help-title">How to play</h2>
        <button type="button" id="close-help" class="help-close" aria-label="Close How to play"><span>${icon("close")}</span></button>
      </header>
      <div class="help-panel-body" tabindex="0">${help(r)}</div>
    </section>
    <button class="launch" id="launch">${icon("ball")}<span>${active ? "Resume battle" : finished ? "See today's result" : esc(r.START_LABEL || "Start battle")}</span>${icon("ball")}</button>
    <div class="home-row"><span class="daily-number">Daily #${home.number}${finished ? '<br><span class="reset-clock"></span>' : ""}</span>
    ${action("unlimited", UNLIMITED, "home-shortcut")}${action("pokedex", "Pokédex", "home-shortcut")}</div></div>
    <footer class="home-footer"${storage.read("privacy-notice-dismissed", false) ? " hidden" : ""}><span>${disclaimer}</span><a class="compact-credit" href="#about" data-action="about">Fan project · Credits</a> <a href="#privacy" data-action="privacy" aria-haspopup="dialog">Privacy</a>
    ${action("dismiss-privacy", "Got it", "quiet")}</footer>`;
  $("#launch").onclick = () =>
    offline ? offlineNotice() : active
      ? go("battle/" + active.id)
      : finished
        ? go("result/" + finished.id)
        : transition("difficulty/daily");
  const how = $("#how"), panel = $("#inline-help");
  function setHelpOpen(open) {
    how.setAttribute("aria-expanded", String(open));
    if (!open) how.focus({ preventScroll: true });
    panel.inert = !open;
    panel.hidden = !open;
    if (open) $(".help-panel-body", panel).scrollTop = 0;
  }
  how.onclick = () => setHelpOpen(panel.hidden);
  $("#close-help").onclick = () => setHelpOpen(false);
  frame("home", "home", null, null);
  homeCompanion = installCompanion(roster, frontBounds, profile?.activePartner?.currentSpeciesId || r.DEFAULT_PARTNER_ROOT, field, offline ? offlineNotice : homePicker, tell);
  if (!offline) watchReset();
  cacheShell();
}
function watchReset() {
  const show = () => {
    for (const el of document.querySelectorAll(".reset-clock")) {
      el.textContent = "Next in " + countdown();
      el.setAttribute("aria-label", "Next Daily battle in " + countdown());
    }
    if (screen === "home" && Date.now() + home.offset >= home.reset) void route();
  };
  show();
  clock = window.setInterval(show, 1000);
}
const diffArt = { easy: "ball", medium: "ultra", hard: "master" };
function difficulty(mode) {
  screen = "difficulty";
  const entries = Object.entries(rules().DIFFICULTIES);
  let picked = settings.difficulty;
  main.innerHTML = `<section class="screen"><div class="sheet"><div class="sheet-heading"><div><p class="kicker">${mode === "daily" ? "Daily #" + home.number : UNLIMITED}</p><h1>Choose a difficulty</h1></div></div>
    <div class="choices">${entries.map(([id, v]) => `<button class="difficulty-card" data-diff="${id}" aria-pressed="${id === picked}">${icon(diffArt[id])}<strong>${v.label}</strong><span class="desc">${v.description}</span>${home.daily[id]?.done ? "<small>Done today</small>" : ""}</button>`).join("")}</div>
    <div class="button-row end">${action("home", "Back")}${key("choose-difficulty", "Continue " + icon("right"), "hot")}</div></div></section>`;
  function next() {
    settings.difficulty = picked;
    remember();
    const existing = mode === "daily" && home.daily[picked];
    if (existing) {
      if (!existing.id) {
        openDialog("Done today", "<p>You finished this difficulty today. Its history has been erased. Choose another difficulty or return after the Daily reset.</p>");
        return;
      }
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
  return `<div class="partner-controls"><label class="partner-tools field-stack"><span>${icon("search")} Search partners</span><input class="field-input" id="partner-search" type="search" placeholder="Name or Pokédex number" autocomplete="off"></label>
    <details class="partner-filters"><summary>Types</summary><div class="filters" aria-label="Filter by type">${["", ...types].map((t) => `<button class="chip" data-type="${esc(t)}" aria-pressed="${!t}">${esc(t || "All types")}</button>`).join("")}</div></details></div>
    <div class="partner-layout"><div class="partner-preview" id="pick"></div><div class="roster" id="roster" aria-label="Partner roster"></div></div>`;
}

function mountRoster(onPick = null) {
  let selected = profile.activeRootSpeciesId || rules().DEFAULT_PARTNER_ROOT, search = "", filter = "";
  function growth(p, preview) {
    const state = profile.partners?.find(row => row.rootSpeciesId === p.rootSpeciesId);
    const stage = state?.stage || 1, depth = p.depth, xp = state?.xpTotal || 0;
    const max = (rules().MAX_LEVEL - 1) * rules().XP_PER_LEVEL;
    const threshold = state ? state.nextThreshold : (rules().EVOLUTION_LEVELS[String(depth)][0] - 1) * rules().XP_PER_LEVEL;
    const target = threshold ?? max;
    const level = state?.level || 1;
    const pips = '<span class="stage-pips" aria-label="Stage ' + stage + ' of ' + depth + '">' +
      "●".repeat(stage) + "○".repeat(depth - stage) + "</span>";
    const bar = '<progress class="family-xp" aria-label="Partner growth" value="' + xp + '" max="' + target + '"></progress>';
    const value = xp >= max ? "MAX" : xp.toLocaleString("en-US") + " / " + target.toLocaleString("en-US") + " XP";
    return '<small class="growth-caption">' + (state || preview ? "LV " + level : "NEW") + " " + pips +
      '</small>' + (state || preview ? bar : "") + (preview ? '<small>' + value + '</small>' : "");
  }
  function preview() {
    const p = roster.find(row => row.rootSpeciesId === selected);
    $("#pick").innerHTML = frontImage(p.id, p.animated) +
      "<div><small>" + dex(p.id) + "</small><strong>" + esc(p.name) + '</strong><div class="types">' +
      p.types.map(t => '<span class="badge">' + esc(t) + '</span>').join("") +
      "</div>" + growth(p, true) + "</div>";
  }
  function grid() {
    const query = search.trim().toLowerCase();
    const matches = roster.filter(
      (p) =>
        (!filter || p.types.includes(filter)) &&
        (p.name.toLowerCase().includes(query) || p.rootName.toLowerCase().includes(query) || dex(p.id).includes(query) || dex(p.rootSpeciesId).includes(query)),
    );
    $("#roster").innerHTML =
      matches
        .map(
          (p) =>
            `<button class="roster-entry" data-pick="${p.rootSpeciesId}" aria-pressed="${p.rootSpeciesId === selected}"><span class="sprite-slot">${frontImage(p.id, p.animated, { lazy: true })}</span><small>${dex(p.id)}</small><strong>${esc(p.name)}</strong>${growth(p, false)}</button>`,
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
    onPick?.(roster.find((p) => p.rootSpeciesId === selected));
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
  let saving = false;
  mountRoster(async (p) => {
    if (saving) return;
    saving = true;
    try {
      await account("partners", {rootSpeciesId:p.rootSpeciesId});
      choose(p); dialog.close();
      storage.save("field-cache", {playerId:profile.id, home:{...home,daily:{}}, actor:p}); cacheShell();
    } catch (err) { error(err); } finally { saving = false; }
  });
  $("#partner-search").focus();
}

function firstPartner() {
  dialog.classList.add("partner-modal");
  openDialog("Choose your first partner", '<div class="partner-sheet">' + rosterMarkup() +
    '<div class="button-row end">' + key("first-partner", "Choose partner", "hot") + "</div></div>");
  const selection = mountRoster();
  let saving = false;
  const save = async (id) => {
    if (saving) return;
    saving = true;
    try {
      await account("partners", {rootSpeciesId:id});
      dialog.close(); void route();
    } catch (err) { error(err); } finally { saving = false; }
  };
  const dismiss = e => { e.preventDefault(); void save(rules().DEFAULT_PARTNER_ROOT); };
  $("#first-partner").onclick = () => save(selection());
  $("#close").onclick = dismiss;
  dialog.addEventListener("cancel", dismiss);
  dialog.addEventListener("close", () => dialog.removeEventListener("cancel",dismiss), {once:true});
  $("#partner-search").focus({preventScroll:true});
  dialog.scrollTop = 0;
}
function partner(mode, tier) {
  screen = "partner";
  main.innerHTML = `<section class="screen"><div class="sheet partner-sheet"><div class="sheet-heading"><div><p class="kicker">${esc(rules().DIFFICULTIES[tier].label)} · ${mode === "daily" ? "Daily" : UNLIMITED}</p><h1>Choose partner</h1></div></div>
    ${rosterMarkup()}
    <div class="button-row end">${key("back", "Back", "quiet")}${key("confirm", "Choose partner " + icon("right"), "hot")}</div></div></section>`;
  const selection = mountRoster();
  $("#back").onclick = () => go("difficulty/" + mode);
  $("#confirm").onclick = async () => {
    const selected = selection();
    if (pending) return;
    pending = true;
    const generation = serial;
    $("#confirm").disabled = true;
    try {
      await account("partners", {rootSpeciesId:selected});
      const s = await api("/api/battle/runs", {
        mode,
        difficulty: tier,
      });
      if (generation !== serial) return;
      settings.difficulty = tier;
      remember();
      nextState = s;
      sound.play("encounter");
      transition((s.complete ? "result/" : "battle/") + s.id);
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
    `<section class="battle-box"><div class="battle-top">${esc(rules().DIFFICULTIES[s.difficulty].label)} · ${s.mode === "daily" ? "Daily #" + s.number : UNLIMITED}</div>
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
  const clueImage = r.picture
    ? `<svg role="img" aria-label="Mystery Pokémon in full color" viewBox="${r.pictureBounds.map(Number).join(" ")}"><image href="${esc(r.picture)}" width="96" height="96"/></svg>`
    : r.silhouette ? `<img src="${esc(r.silhouette)}" alt="Mystery Pokémon silhouette">` : "";
  const prompt = `<h1 class="typed" aria-label="${esc(r.text)}"><span class="reserve" aria-hidden="true">${esc(r.text)}</span><span id="typed" aria-hidden="true"></span></h1>
    <p class="era">${esc(r.era)}</p>`;
  main.innerHTML =
    nameplate(s) +
    `<section class="battle-box round-panel"><div class="battle-top"><span>${esc(r.category)}${r.silhouette ? " · " + rules().SILHOUETTE_POINTS + " pts" : ""}</span>
    <span class="round-number">${s.index}/${rules().ROUNDS}</span>${pips(s)}</div>
    ${clueImage ? `<div class="silhouette-prompt"><div class="silhouette-window">${clueImage}</div><div>${prompt}</div></div>` : prompt}
    <div class="clock-line">${icon("timer")}<span class="time-bar" aria-hidden="true">${"<i></i>".repeat(rules().ROUND_SECONDS)}</span><span id="seconds"></span></div>
    ${moveRow(s.partner)}<form id="answer-form" class="answer-row" autocomplete="off"><label for="answer">Your answer</label><input class="field-input" id="answer" maxlength="120" autocapitalize="none" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="send"><span class="answer-controls"><button class="key" id="submit" type="submit">Answer</button><span id="tries" class="try-pips"></span></span></form><p id="try-status" class="try-status" role="status"></p>
    ${s.escaping ? '<p class="era">' + escapingMessage + '</p>' : ""}</section>`;
  frame(s.difficulty, "battle", s.partner.id, s.opponent.id);
  paintTries(r.triesLeft);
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
      sound.battle({hits:s.hits, hp:s.hp, secondsLeft:sec});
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
      if (!pending) void syncRun();
    }
  }
  clock = window.setInterval(tick, 150);
  tick();
  focus("#answer");
}
function paintTries(count) {
  const pips = $("#tries");
  if (!pips) return;
  pips.setAttribute("role", "img");
  pips.setAttribute("aria-label", count + (count === 1 ? " try left" : " tries left"));
  pips.innerHTML = Array.from({length:rules().ATTEMPTS_PER_ROUND}, (_, i) =>
    '<i aria-hidden="true" class="' + (i < count ? "full" : "") + '"></i>').join("");
}
function tryResponse(response) {
  const {status, triesLeft} = response;
  const input = $("#answer");
  run.round.triesLeft = triesLeft;
  paintTries(triesLeft);
  if (status === "empty" || status === "throttled") { input.focus(); return; }
  const line = $("#try-status");
  if (status === "repeat") line.textContent = "Already tried that.";
  else {
    line.textContent = triesLeft === 1 ? "Last try." : "Not quite. " + triesLeft + " tries left.";
    shakeWrong(input);
    sound.play("wrong");
  }
  input.value = ""; storage.remove("draft:" + run.id + ":" + run.index);
  input.focus({preventScroll:true});
  line.scrollIntoView({block:"nearest"});
}
function stopRound() {
  clearInterval(clock);
  clearInterval(typing);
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
      deadline = Math.min(deadline, performance.now() + s.round.deadline - s.now);
      run.round.triesLeft = s.round.triesLeft;
      paintTries(s.round.triesLeft);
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
    if (endpoint === "/answer") {
      if (!s.phase) {
        tryResponse(s);
        if (button.isConnected) button.disabled = performance.now() >= deadline;
        return;
      }
      storage.remove("draft:" + s.id + ":" + data.index);
    }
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
  if (screen === "battle" && !pending && $("#answer").value.trim() && performance.now() < deadline)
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
function silhouetteReveal(entry) {
  const bounds = entry.bounds || [0, 0, 96, 96];
  return `<figure class="silhouette-reveal feedback-caption"><span class="silhouette-window"><svg aria-hidden="true" viewBox="${bounds.join(" ")}"><image href="${frontUrl(entry.dex)}" width="96" height="96"/></svg></span>
    <figcaption>It was <strong>${esc(entry.name)}</strong>!</figcaption></figure>`;
}
function feedback(s, animate) {
  screen = "feedback";
  const outcome = s.history.at(-1),
    hit = outcome.status === "hit",
    mystery = outcome.silhouetteAnswer,
    tier = mystery ? null : rules().TIERS.find((t) => t.points === outcome.points);
  const attack = hit ? (outcome.move ? s.partner.name + " used " + outcome.move.name + "!" :
    s.partner.name + " attacked!") : s.partner.name + "'s attack missed!";
  const message = hit ? (mystery ? "You recognized the silhouette!" : tier.message) : outcome.status === "timeout" ? "Time ran out." : "Out of tries.";
  const label = mystery && hit ? "Identified" : tier?.label || "Miss";
  const detail = s.escaping ? escapingMessage :
    hit ? s.partner.name + " landed a hit." : s.opponent.name + " struck back.";
  main.innerHTML =
    nameplate(s) +
    `<section class="battle-box round-panel ${animate ? "playing-move" : ""}"><div class="battle-top"><span>${esc(outcome.category)}</span><span class="round-number">${s.index}/${rules().ROUNDS}</span>${pips(s)}</div>
    <div class="hit-line">${gem(mystery && hit ? {gem:"check"} : tier)} ${esc(label)} · +${outcome.points} pts</div>
    <div role="log" aria-live="polite"><h1 class="verdict" tabindex="-1">${esc(attack)}</h1><p id="attack-stage"${mystery && hit ? " hidden" : ""}>${esc(message)}</p>
    ${mystery ? silhouetteReveal(mystery) : `<p class="feedback-caption">${outcome.entry ? esc(outcome.form || outcome.entry.name) + " · " : ""}${esc(detail)}</p>`}</div>
    ${mystery ? "" : `<p class="era">${answerCount(outcome)}${hit ? " · " + (outcome.basis === "observed" ? "Scored from Daily picks" : "Scored by estimated familiarity") : ""}</p>${hit ? "" : acceptedNames(outcome)}`}
    <div class="button-row">${key("next", "Next round" + " " + icon("right"), "hot")}<strong>${s.total} pts</strong></div></section>`;
  frame(s.difficulty, "battle", s.partner.id, s.opponent.id);
  if (animate) {
    field.play(hit, outcome.points, outcome.move?.key, settle);
    if (hit && outcome.move) sound.play("move", outcome.move.key);
    sound.play(hit ? "hit" : "miss", tier?.label);
    animation = window.setTimeout(settle, 1100);
  }
  $("#next").onclick = () => startRound(s.index + 1);
  tell(attack + " " + message + " " + detail);
  focus("#next");
}
function terminal(s) {
  const outcome = s.history.at(-1), win = s.hp === 0;
  const message = "Wild " + s.opponent.name + (win ? " fainted!" : " got away…");
  screen = win ? "ko" : "loss";
  main.innerHTML = nameplate(s) + '<section class="battle-box round-panel terminal-panel"><div class="battle-top">' +
    esc(s.partner.name) + ' · ' + s.history.length + '/' + rules().ROUNDS +
    '</div><h1 class="verdict" role="status">' + esc(message) + '</h1><p class="feedback-caption">' +
    esc(outcome.status === "hit" ? (outcome.entry?.name || "") + " · +" + outcome.points + " pts" :
      s.partner.name + "'s attack missed!") + '</p><div class="button-row">' + key("next","Skip","quiet") + '</div></section>';
  frame(s.difficulty, "terminal", s.partner.id, s.opponent.id);
  const generation = serial;
  let finished = false;
  const finish = () => {
    if (finished || generation !== serial) return;
    finished = true; terminalSkip = null; clearTimeout(animation);
    field.settle(); nextState = s;
    history.replaceState(null, "", "#result/" + s.id);
    void route();
  };
  terminalSkip = finish; $("#next").onclick = finish;
  if (outcome.status === "hit") {
    sound.play("move", outcome.move?.key); sound.play("hit", outcome.tier);
    field.play(true, outcome.points, outcome.move?.key, () => {});
  } else sound.play("miss");
  animation = window.setTimeout(() => {
    if (!finished && serial === generation) field.terminal(win ? "ko" : "loss", finish);
  }, outcome.status === "hit" ? 360 : 60);
  tell(message); focus("#next");
}
function showState(s, animate = false) {
  stopRound();
  clearTimeout(animation);
  field.settle();
  run = s;
  installGuard(s);
  if (s.complete) terminal(s);
  else if (s.phase === "intro") intro(s);
  else if (s.phase === "active") battleRound(s);
  else feedback(s, animate);
}
function answerCount(round) {
  return round.valid_count + (round.valid_count === 1 ? " valid answer" : " valid answers");
}
function acceptedNames(round) {
  return round.acceptedNames?.length ? `<p class="era">${round.acceptedNames.length === 1 ? "Answer" : "Accepted answers"} · ${esc(round.acceptedNames.join(", "))}</p>` : "";
}
function historyRow(r) {
  if (r.silhouetteAnswer) {
    const name = esc(r.silhouetteAnswer.name);
    return `<details class="history-line"><summary>${r.index}. Silhouette · ${name} · ${r.points} pts</summary>
      <p>${r.status === "hit" ? "Identified" : r.status === "timeout" ? "Timed out" : "Out of tries"}. Your guess · ${esc(r.submitted || r.entry?.name || "—")}</p>
      <p>A correct silhouette earns ${rules().SILHOUETTE_POINTS} points. <a href="${esc(r.silhouetteAnswer.source)}" target="_blank" rel="noreferrer">Pokédex source</a></p></details>`;
  }
  const tier = rules().TIERS.find((t) => t.points === r.points);
  const top = r.top
    ? r.top.map((a) => esc(a.name) + " (" + a.count + ")").join(", ")
    : "Not enough trainers yet.";
  return `<details class="history-line"><summary>${r.index}. ${esc(r.form || r.entry?.name || (r.status === "timeout" ? "Timed out" : "Miss"))} · ${esc(tier?.label || "Miss")} · ${r.points} pts</summary>
    <p>${esc(r.prompt)}</p><p>${answerCount(r)} · Your answer · ${esc(r.submitted || r.entry?.name || "—")}</p>${acceptedNames(r)}<p>Common picks · ${top}</p>
    <p><a href="${esc(r.sources[0])}" target="_blank" rel="noreferrer">Prompt source</a>${r.basis ? " · " + (r.basis === "fame" ? "Familiarity estimate" : "Observed Daily picks") : ""}</p></details>`;
}
async function evolutions(container, generation, runId = null) {
  let event = profile.events?.find(e => !runId || e.runId === runId);
  if (!event) return;
  const [{presentEvolution}, data] = await Promise.all([import("./evolution.js"),
    selectedDex || api("/api/battle/pokedex")]);
  selectedDex = data;
  const species = id => data.species.find(item => item.id === id);
  while (event && generation === serial) {
    screen = "evolution"; world.dataset.screen = screen;
    await presentEvolution(container, event, {
      species,
      choose: async (id, toSpeciesId) => {
        const updated = await account("evolutions/" + encodeURIComponent(id) + "/choice", {toSpeciesId});
        return updated.events.find(e => e.id === id);
      },
      openRecovery: (continueButton, issued) => {
        showRecoveryCode(openDialog, () => dialog.close(), tell, () => {
          issued();
          opener = continueButton;
        });
      }
    });
    if (generation !== serial) return;
    await account("evolutions/" + encodeURIComponent(event.id) + "/seen", {});
    event = profile.events.find(e => !runId || e.runId === runId);
  }
  roster = await api("/api/battle/partners");
}
async function result(s, gen) {
  screen = "result";
  run = s; installGuard(s);
  const win = s.hp === 0, who = s.opponent.name;
  const label = s.mode === "daily" ? "Daily #" + s.number : UNLIMITED;
  const tier = rules().DIFFICULTIES[s.difficulty].label;
  const saved = s.result || {}, root = s.partner.rootSpeciesId;
  const form = () => profile.partners?.find(row => row.rootSpeciesId === root)?.currentSpeciesId || s.partner.id;
  const rows = [[s.answerPoints,"Answers +" + s.answerPoints], [s.ko,"KO +" + s.ko],
    [s.speedBonus,"Rounds saved: " + s.roundsSaved + ", +" + s.speedBonus],
    [s.perfectBonus,"Perfect KO +" + s.perfectBonus]];
  if (saved.archived && s.total !== rows.reduce((sum,row) => sum + Number(row[0]),0)) {
    const old = s.total - rows.reduce((sum,row) => sum + Number(row[0]),0);
    rows.push([old, "Historical bonus +" + old]);
  }
  main.innerHTML = `<section class="screen result-main"><div class="sheet result-sheet"><div class="sheet-heading"><div><p class="kicker">${esc(label)} · ${esc(tier)}</p>
    <h1>Wild ${esc(who)} ${win ? "fainted!" : "got away…"}</h1></div>${icon(win ? "flag" : "grass")}</div>
    ${saved.archived ? "" : '<div class="xp-progress" hidden><strong id="xp-award"></strong> <span id="xp-levels"></span><progress aria-label="Partner level progress"></progress></div>'}
    <div class="scroll-pane" tabindex="0" aria-label="Battle result"><div class="result-actor"><span id="result-partner">${frontImage(form(),true)}</span><div class="result-score">0 pts</div></div>
    <div class="score-list">${rows.map(([value,caption]) => '<span data-points="' + value + '" hidden>' + esc(caption) + '</span>').join("")}</div>
    <div class="gem-strip" aria-label="${s.history.length} played rounds">${s.history.map(r => '<span role="img" aria-label="Round ' + r.index + ': ' + esc(r.tier || 'miss') + '">' + gem(rules().TIERS.find(t => t.points === r.points)) + '</span>').join("")}</div>
    ${s.history.map(historyRow).join("")}</div><div class="button-row" id="result-buttons">${key("skip-tally","Skip tally","quiet")}</div>
    <p class="era reset-clock"></p></div></section><div id="evolution-slot" hidden></div>`;
  frame(s.difficulty, "result", null, null);
  const presentation = tally($(".result-sheet"), s, rules());
  stopPresentation = presentation.finish;
  await presentation.completed;
  if (gen !== serial) return;
  stopPresentation = null;
  if (profile.events.some(e => e.runId === s.id)) {
    const slot = $("#evolution-slot");
    $(".result-main").hidden = true; slot.hidden = false;
    await evolutions(slot, gen, s.id);
    if (gen !== serial) return;
    slot.hidden = true; slot.replaceChildren(); $(".result-main").hidden = false;
    $("#result-partner").innerHTML = frontImage(form(), true);
    screen = "result"; frame(s.difficulty, "result", null, null);
  }
  $("#result-buttons").innerHTML = key("share",icon("copy") + " Copy result","hot") +
    action("daily","Other difficulty") + action("unlimited",UNLIMITED) + action("pokedex","Pokédex");
  bindResultCopy($("#share"), s.share, openDialog, tell);
  watchReset(); focus("#share");
}
async function route() {
  const gen = ++serial;
  terminalSkip = null;
  stopPresentation?.(); stopPresentation = null;
  stopRound();
  clearTimeout(animation);

  pending = false;
  $("#alert").hidden = true;
  if (dialog.open) dialog.close();
  field.settle();
  const parts = location.hash.slice(1).split("/"),
    [page, id, tier] = parts;
  try {
    if (!home || !page || page === "play" || page === "difficulty" || offline)
      await refreshHome();
    if (gen !== serial) return;
    if (offline) { guardId = null; showHome(); return; }
    if (!profile.trainerName) {
      showHome(); nameDialog(true, () => void route()); return;
    }
    if (!profile.activePartner) { showHome(); firstPartner(); return; }
    if (page !== "result" && page !== "battle" && profile.events?.length) {
      screen = "evolution"; main.innerHTML = '<div id="evolution-slot"></div>';
      frame("home", "setup", null, null);
      await evolutions($("#evolution-slot"), gen);
      if (gen !== serial) return;
      await refreshHome();
      if (gen !== serial) return;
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
      if (s.complete) {
        await account("me");
        if (gen === serial) await result(s,gen);
      } else showState(s);
    } else if (page === "pokedex") {
      screen = "pokedex";
      frame("home", "setup", null, null);
      await account("me");
      if (gen === serial) await showPokedex(main, openDialog, () => gen === serial, profile);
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
$("#home-key").innerHTML = icon("house") + " Home";
$("#home-key").onclick = () => go("play");
$("#menu").innerHTML = icon("menu");
$("#settings").innerHTML = icon("settings");
syncSound();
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
  if (!dialog.open) {
    dialog.classList.remove("partner-modal");
    $("#dialog-body").replaceChildren();
    sound.play("menu-close");
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  }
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
      $("#close")?.click();
  }
});
document.addEventListener(
  "keydown",
  (e) => {
    if (!$("#wipe").hidden) {
      finishWipe();
    }
    if (dialog.open) return;
    if (terminalSkip && ["Enter"," "].includes(e.key)) { e.preventDefault(); terminalSkip(); return; }
    if (stopPresentation && ["Enter"," "].includes(e.key)) { e.preventDefault(); stopPresentation(); return; }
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
    if (screen === "home" && e.key === "Escape" && $("#how[aria-expanded=true]")) {
      e.preventDefault();
      $("#close-help").click();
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
world.addEventListener("pointerdown", (e) => {
  if (dialog.open) return;
  if (!$("#wipe").hidden) finishWipe();
  if (e.target instanceof Element && !e.target.closest("button,a,input,summary")) {
    if (terminalSkip) terminalSkip();
    if (stopPresentation) stopPresentation();
  }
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
window.visualViewport?.addEventListener("resize", viewport);
window.addEventListener("resize", viewport);
document.addEventListener("click", e => {
  if (e.target instanceof Element && e.target.closest("button")) sound.play("button");
});
window.addEventListener("online", () => { if (offline) void route(); });
window.addEventListener("offline", () => { if (screen === "home") void route(); });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
void route();

installGlyphs(document.body);
