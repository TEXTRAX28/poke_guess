import { $, esc, api } from "./battle-client.js";

function chip(move) {
  return (
    '<span class="move-type" data-element="' +
    esc(move.type) +
    '" aria-label="' +
    esc(move.type + " · " + move.damage_class) +
    '">' +
    esc(move.type) +
    "</span>"
  );
}
export function moveRow(partner) {
  const choices = partner.moves || [];
  if (!choices.length) return "";
  if (choices.length === 1)
    return (
      '<div class="single-move">' +
      esc(choices[0].name) +
      '</div><p class="move-detail" id="move-detail">' +
      esc(choices[0].type + " · " + choices[0].damage_class) +
      "</p>"
    );
  return (
    '<div class="move-row" role="radiogroup" aria-label="Choose a move">' +
    choices
      .map(
        (m) =>
          '<button type="button" role="radio" aria-checked="false" tabindex="-1" data-move="' +
          esc(m.key) +
          '">' +
          esc(m.name) +
          chip(m) +
          "</button>",
      )
      .join("") +
    '</div><p class="move-detail" id="move-detail"></p>'
  );
}
export function controlMoves(run, onError) {
  let selection = run.round.move?.key ?? run.partner.moves?.[0]?.key ?? null;
  const group = $(".move-row"),
    choices = run.partner.moves || [];
  let queue = Promise.resolve();
  function paint() {
    if (group) {
      const active = choices.find((m) => m.key === selection);
      $("#move-detail").textContent = active.type + " · " + active.damage_class;
    }
    group?.querySelectorAll("[data-move]").forEach((b) => {
      const picked = b.dataset.move === selection;
      b.setAttribute("aria-checked", String(picked));
      b.tabIndex = picked ? 0 : -1;
    });
  }
  function pick(index, focus = false) {
    const m = choices[index];
    if (!m || !group) return;
    if (focus) group.querySelectorAll("button")[index].focus();
    if (selection === m.key) return;
    selection = m.key;
    paint();
    queue = queue
      .then(async () => {
        if (!group.isConnected) return;
        await api("/api/battle/runs/" + encodeURIComponent(run.id) + "/move", {
          index: run.index,
          token: run.round.token,
          move: m.key,
        });
      })
      .catch((e) => {
        if (group.isConnected) onError(e);
      });
  }
  if (group) {
    group.onclick = (e) => {
      const b = e.target.closest("[data-move]");
      if (b) pick(choices.findIndex((m) => m.key === b.dataset.move));
    };
    group.onkeydown = (e) => {
      if (["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"].includes(e.key)) {
        e.preventDefault();
        const direction = ["ArrowLeft", "ArrowUp"].includes(e.key) ? -1 : 1;
        pick(
          (choices.findIndex((m) => m.key === selection) +
            direction +
            choices.length) %
            choices.length,
          true,
        );
      }
    };
  }
  paint();
  return {
    selection: () => selection,
    shortcut: (e) => {
      if (
        !group ||
        !e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        !/^Digit[123]$/.test(e.code)
      )
        return false;
      const i = Number(e.code.slice(-1)) - 1;
      if (!choices[i]) return false;
      e.preventDefault();
      pick(i);
      return true;
    },
  };
}
