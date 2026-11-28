import { $ } from "./battle-client.js";
import { sound } from "./audio.js";
import { petTiming } from "./effect-timing.js";
import { frontUrl } from "./front.js";
import { icon } from "./icons.js";
import { houseAnchor } from "./trainer-house.js";

const faces = {
  heart: [".rr.rr.", "rrrrrrr", "rrrrrrr", ".rrrrr.", "..rrr..", "...r..."],
  note: ["..rrrr.", "..r..r.", "..r..r.", "..r.rr.", "rrr.rr.", "rr....."],
  alert: ["..rr...", "..rr...", "..rr...", "..rr...", ".......", "..rr..."],
};
function emote(key) {
  let pixels = "";
  faces[key].forEach((row, y) =>
    [...row].forEach((v, x) => {
      if (v === "r") pixels += "M" + x + " " + y + "h1v1h-1z";
    }),
  );
  return (
    '<svg viewBox="0 0 7 6" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="' +
    pixels +
    '"/></svg>'
  );
}
export const companionMarkup = () =>
  '<section class="companion" aria-label="Your field partner"><button type="button" class="pet" id="companion" aria-label="React with your partner"><span class="companion-art"><span class="sprite-crop"><img alt="" draggable="false"></span><i class="emote" aria-hidden="true"></i><i class="swap-puff" aria-hidden="true"></i></span></button>' +
  '<button type="button" id="change-partner" aria-label="Change partner" aria-haspopup="dialog"><span class="swap-face">' +
  icon("swap") + "</span></button></section>";

const overlaps = (a, b) =>
  a.x < b.right && a.x + a.width > b.left &&
  a.y < b.bottom && a.y + a.height > b.top;

export function installCompanion(pool, bounds, defaultId, field, openPicker, tell) {
  const group = $(".companion");
  const pet = $("#companion");
  const change = $("#change-partner");
  const crop = $(".sprite-crop", pet);
  const image = $("img", crop);
  let partner = pool.find((p) => p.id === defaultId) || pool[0];
  let lastBlink = -Infinity, reactionTimer = 0;

  function layout() {
    if (!group.isConnected) return;
    const area = $("#main").getBoundingClientRect();
    const how = $("#how").getBoundingClientRect();
    const launch = $("#launch").getBoundingClientRect();
    const stats = $(".home-stats").getBoundingClientRect();
    const wide = area.width >= 900;
    const shortLandscape = area.height <= 500 && area.width > area.height;
    const gap = 8, s = field.scale;
    const houseX = houseAnchor(field.w) * s, base = (field.horizon + 4) * s;
    const landmarks = [
      { left: houseX - 4 * s, right: houseX + 4 * s, top: base - 30 * s, bottom: base - 22 * s },
      { left: houseX, right: houseX + 6 * s, top: base - 17 * s, bottom: base + s },
    ];
    const foot = Math.floor(shortLandscape ? Math.min(launch.top - 3, area.height * 0.74) : wide
      ? Math.min(area.height * 0.74, launch.top - gap)
      : Math.min(area.height * 0.78, how.top - 4));
    const obstacles = [
      how, launch, stats, $(".home-row").getBoundingClientRect(),
      $(".wordmark img").getBoundingClientRect(), $(".subtitle").getBoundingClientRect(),
      ...Array.from(document.querySelectorAll(".utilities button:not([hidden])"),
        (el) => el.getBoundingClientRect()),
    ];
    const preferredPose = partner.animated
      ? (bounds.grounded[partner.id] ? "grounded" : "animated") : "front";
    function place(pose) {
      const source = bounds[pose][partner.id];
      const edge = atob(bounds.edge[pose + "/" + partner.id]);
      const [, , w, h, shortest = h] = source;
      // The pre-courtyard Pikachu was 47 opaque rows at the field's integer scale.
      const target = Math.max(Math.ceil(47 * s / shortest), Math.round(area.height * 0.26 / h));
      const topLimit = shortLandscape ? gap : stats.bottom + gap;
      const ceiling = Math.floor(Math.min(area.height * 0.38, foot - topLimit) / h);
      for (let k = Math.max(1, Math.min(target, ceiling)); k >= 1; k--) {
        const width = Math.max(44, w * k), height = Math.max(44, h * k);
        const y = foot - height;
        let lastLeft = area.width - width - gap;
        // A broad wing can pass below the door while the head rises beside it.
        // Only occupied pixels can obscure a landmark.
        for (const landmark of landmarks) {
          const first = Math.max(0, Math.floor((landmark.top - (foot - h * k)) / k));
          const end = Math.min(h, Math.ceil((landmark.bottom - (foot - h * k)) / k));
          for (let row = first; row < end; row++) {
            const ink = edge.charCodeAt(row);
            if (ink) lastLeft = Math.min(lastLeft, landmark.left - ink * k - 1);
          }
        }
        if (lastLeft < gap && k > 1) continue;
        const preferred = shortLandscape ? area.width * 0.13 : wide
          ? Math.min(area.width * 0.26, launch.left - 2 * gap - 44 - width / 2)
          : area.width * 0.235;
        const x = Math.round(Math.max(gap, Math.min(preferred - width / 2, lastLeft)));
        const hero = { x, y, width, height };
        if (k > 1 && obstacles.some((o) => overlaps(hero, o))) continue;
        const spots = [
          [x + width + gap, foot - 44],
          [x + width + gap, y],
          [x + width - 44, y - 44 - gap],
        ];
        const spot = spots.find(([bx, by]) =>
          bx >= gap && bx + 44 <= area.width - gap && by >= topLimit && by + 44 <= area.height &&
          ![...obstacles, ...landmarks].some((o) => overlaps({ x: bx, y: by, width: 44, height: 44 }, o)));
        if (!spot && k > 1) continue;
        const [bx, by] = spot || spots[0];
        return { k, x, y, width, height, bx, by, smallest: k * shortest };
      }
    }
    let pose = preferredPose;
    let fit = place(pose);
    for (const alternate of ["front", "compact"]) {
      if (fit.smallest >= 47 * s) break;
      if (alternate === pose || !bounds[alternate][partner.id]) continue;
      const candidate = place(alternate);
      if (candidate.smallest > fit.smallest) {
        pose = alternate;
        fit = candidate;
      }
    }
    const [cx, cy, w, h] = bounds[pose][partner.id];
    const { k, x, y, width, height, bx, by } = fit;
    const url = pose === "grounded" ? "/assets/sprites/grounded/" + partner.id + ".webp"
      : pose === "compact" ? "/assets/sprites/compact/" + partner.id + ".png" : frontUrl(partner.id, pose === "animated");
    if (image.getAttribute("src") !== url) image.src = url;
    group.style.setProperty("--k", String(k));
    group.style.setProperty("--dot", k + "px");
    Object.assign(pet.style, {
      left: x + "px", top: y + "px",
      width: width + "px", height: height + "px",
    });
    Object.assign(crop.style, { width: w * k + "px", height: h * k + "px" });
    Object.assign(image.style, { left: -cx * k + "px", top: -cy * k + "px" });
    Object.assign(change.style, { left: bx + "px", top: by + "px" });
    const help = $("#inline-help");
    const helpBox = help.getBoundingClientRect();
    group.hidden = !help.hidden && (overlaps(fit, helpBox) ||
      overlaps({ x: bx, y: by, width: 44, height: 44 }, helpBox));
  }
  function refresh() {
    pet.setAttribute("aria-label", "React with " + partner.name);
    layout();
  }
  change.onclick = () => openPicker((next) => {
    partner = next;
    refresh();
    pet.classList.remove("swapping");
    void pet.offsetWidth;
    pet.classList.add("swapping");
    tell("Partner changed to " + next.name);
  });
  pet.onclick = () => {
    if (pet.dataset.reaction) {
      clearTimeout(reactionTimer); delete pet.dataset.reaction;
      tell(partner.name + " settled down.");
      return;
    }
    const now = performance.now();
    const choices = now - lastBlink >= petTiming.blinkCooldown ? ["bounce", "wiggle", "blink"] : ["bounce", "wiggle"];
    const reaction = choices[Math.floor(Math.random() * choices.length)];
    if (reaction === "blink") lastBlink = now;
    $(".emote", pet).innerHTML = emote(["heart", "note", "alert"][Math.floor(Math.random() * 3)]);
    pet.dataset.reaction = "";
    void pet.offsetWidth;
    pet.dataset.reaction = reaction;
    reactionTimer = window.setTimeout(() => { delete pet.dataset.reaction; }, petTiming.duration);
    sound.play("button");
    tell(partner.name + { bounce: " bounced twice.", wiggle: " wiggled.", blink: " blinked at you." }[reaction]);
  };
  refresh();
  const observer = new ResizeObserver(layout);
  for (const selector of ["#main", ".home-title", ".home-console", ".home-footer", "#inline-help"]) {
    observer.observe($(selector));
  }
  return { refresh, dispose: () => { observer.disconnect(); clearTimeout(reactionTimer); } };
}
