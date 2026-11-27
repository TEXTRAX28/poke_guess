import { $, api, esc } from "./battle-client.js";
import { icon } from "./icons.js";
import { pixelSwitch, switchState } from "./pixels.js";
import { frontImage } from "./front.js";
import { possessive } from "./trainer.js";

let catalogue;
const number = (id) => "#" + String(id).padStart(3, "0");
const roman = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"];
const fold = (text) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}♀♂]/gu, "");
export async function showPokedex(main, openDialog, current, profile) {
  const data = (catalogue ??= await api("/api/battle/pokedex"));
  if (!current()) return;
  const species = data.species,
    animated = new Set(data.animated);
  const partnerId = profile.activePartner?.currentSpeciesId;
  const found = Object.fromEntries(profile.discoveries.map(entry => [entry.speciesId, entry])),
    types = [...new Set(species.flatMap((e) => e.types))].sort();
  let tab = "entries",
    type = "",
    gen = 0,
    only = false,
    page = 0,
    shown = [];
  const chips = (values, key) =>
    values
      .map(
        ([v, label]) =>
          '<button class="chip" data-' +
          key +
          '="' +
          esc(v) +
          '" aria-pressed="' +
          (v === "" || v === 0) +
          '">' +
          esc(label) +
          "</button>",
      )
      .join("");
  main.innerHTML =
    '<section class="screen dex-screen"><div class="sheet dex-sheet"><header class="dex-head"><i class="lens" aria-hidden="true"></i><h1 id="dex-title"></h1></header>' +
    '<div class="dex-toolbar"><nav aria-label="Pokédex views"><button class="tab" id="dex-entries" aria-pressed="true">Entries</button> <button class="tab" id="dex-lookup" aria-pressed="false">Look up</button></nav>' +
    '<p class="dex-count">Discovered ' +
    species.filter((e) => found[e.id]).length +
    " / " +
    species.length +
    "</p></div>" +
    '<label class="dex-search field-stack"><span>' +
    icon("search") +
    ' Search Pokémon</span><input class="field-input" id="dex-search" type="search" placeholder="Name or Pokédex number" autocomplete="off"></label>' +
    '<div class="dex-scroll scroll-pane" tabindex="0" aria-label="Pokédex contents"><details class="dex-filters"><summary>Filters</summary><fieldset><legend>Type</legend><div class="filters">' +
    chips([["", "All types"], ...types.map((t) => [t, t])], "type") +
    "</div></fieldset>" +
    '<fieldset><legend>Generation</legend><div class="filters">' +
    chips(
      [
        [0, "All"],
        ...[...new Set(species.map((e) => e.generation))].map((g) => [
          g,
          roman[g],
        ]),
      ],
      "gen",
    ) +
    "</div></fieldset>" +
    pixelSwitch("dex-only", "Discovered only", false) +
    '</details><div id="dex-grid" class="dex-grid"></div></div>' +
    '<div id="dex-pages" class="dex-pages"></div></div></section>';
  $("#dex-title").textContent = possessive(profile.trainerName || "Trainer");
  function draw() {
    const q = fold($("#dex-search").value);
    shown = species.filter(
      (e) =>
        (!only || found[e.id]) &&
        (!type || e.types.includes(type)) &&
        (!gen || gen === e.generation) &&
        (!q ||
          String(e.id).padStart(3, "0").includes(q) ||
          ((tab === "lookup" || found[e.id] || e.id === partnerId) && fold(e.name).includes(q))),
    );
    const per = 18,
      slice = shown.slice(per * page, per * (page + 1));
    $("#dex-grid").innerHTML =
      slice
        .map((e) => {
          const known = tab === "lookup" || Boolean(found[e.id]) || e.id === partnerId;
          return (
            '<button class="dex-entry" data-id="' +
            e.id +
            '">' +
            frontImage(e.id, false, { lazy: true, silhouette: !known }) +
            "<small>" +
            number(e.id) +
            "</small><strong>" +
            esc(known ? e.name : "???") +
            "</strong>" + (e.id === partnerId ? '<small class="badge">PARTNER</small>' : "") +
            (known
              ? '<span class="types">' +
                e.types
                  .map((t) => '<span class="badge">' + esc(t) + "</span>")
                  .join("") +
                "</span>"
              : "") +
            "</button>"
          );
        })
        .join("") || "<p>No matching Pokémon.</p>";
    $("#dex-pages").innerHTML =
      '<button class="key quiet" id="dex-prev" ' +
      (page === 0 ? "disabled" : "") +
      ' aria-label="Previous page">' +
      icon("left") +
      "</button><span>" +
      (slice.length
        ? page * per +
          1 +
          "–" +
          (page * per + slice.length) +
          " / " +
          shown.length
        : "0 / 0") +
      '</span><button class="key quiet" id="dex-next" ' +
      ((page + 1) * per >= shown.length ? "disabled" : "") +
      ' aria-label="Next page">' +
      icon("right") +
      "</button>";
    $("#dex-prev").onclick = () => {
      page--;
      draw();
      $(".dex-scroll").scrollTop = 0;
      $("#dex-prev:not(:disabled),#dex-next").focus();
    };
    $("#dex-next").onclick = () => {
      page++;
      draw();
      $(".dex-scroll").scrollTop = 0;
      ($("#dex-next:not(:disabled)") || $("#dex-prev")).focus();
    };
  }
  function reset() {
    page = 0;
    draw();
  }
  for (const mode of ["entries", "lookup"])
    $("#dex-" + mode).onclick = () => {
      tab = mode;
      $("#dex-entries").setAttribute(
        "aria-pressed",
        String(mode === "entries"),
      );
      $("#dex-lookup").setAttribute("aria-pressed", String(mode === "lookup"));
      reset();
    };
  $("#dex-search").oninput = reset;
  $(".dex-filters").onclick = (e) => {
    const b = e.target.closest("[data-type],[data-gen]");
    if (!b) return;
    if (b.hasAttribute("data-type")) type = b.dataset.type;
    else gen = Number(b.dataset.gen);
    $(".dex-filters")
      .querySelectorAll("[data-type],[data-gen]")
      .forEach((c) =>
        c.setAttribute(
          "aria-pressed",
          String(
            c.hasAttribute("data-type")
              ? c.dataset.type === type
              : Number(c.dataset.gen) === gen,
          ),
        ),
      );
    reset();
  };
  $("#dex-only").onclick = () => {
    only = !only;
    switchState($("#dex-only"), only);
    reset();
  };
  $("#dex-grid").onclick = (ev) => {
    const b = ev.target.closest("[data-id]");
    if (!b) return;
    const e = species.find((x) => x.id === Number(b.dataset.id)),
      known = tab === "lookup" || !!found[e.id] || e.id === partnerId;
    if (!known) {
      openDialog(
        number(e.id) + " · ???",
        '<div class="dex-card">' +
          frontImage(e.id, false, { silhouette: true }) +
          "<p>This species is still undiscovered.</p></div>",
      );
      return;
    }
    const discovered = found[e.id];
    openDialog(
      e.name,
      '<div class="dex-card">' +
        frontImage(e.id, animated.has(e.id)) +
        '<p class="kicker">' +
        number(e.id) +
        " · Gen " +
        roman[e.generation] +
        "</p><p>" +
        esc(e.genus) +
        '</p><div class="types">' +
        e.types
          .map((t) => '<span class="badge">' + esc(t) + "</span>")
          .join("") +
        "</div>" +
        "<dl><div><dt>Height</dt><dd>" +
        e.height / 10 +
        " m</dd></div><div><dt>Weight</dt><dd>" +
        e.weight / 10 +
        " kg</dd></div></dl><p>" +
        (e.id === partnerId
          ? '<span class="badge">PARTNER</span>'
          : "Pokédex species record") +
        "</p>" +
        (discovered
          ? "<p>Discovered · " + esc(discovered.source) + "</p>"
          : "") +
        '<p class="dex-sources"><a target="_blank" rel="noreferrer" href="' +
        esc(e.source) +
        '">PokéAPI</a> <a target="_blank" rel="noreferrer" href="' +
        esc(e.bulbapedia) +
        '">Bulbapedia</a></p></div>',
    );
  };
  draw();
  $("#dex-search").focus({ preventScroll: true });
}
