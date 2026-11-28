import { sound } from "./audio.js";
import { evolutionFrame, timing } from "./effect-timing.js";
import { frontUrl } from "./front.js";

function el(tag, className, text = "") {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}
function button(text, attribute) {
  const control = el("button", "key hot", text);
  control.type = "button"; control.setAttribute(attribute, "");
  return control;
}
function portrait(actor) {
  const image = el("img", "evo-portrait");
  image.src = frontUrl(actor.id); image.alt = ""; image.width = 96; image.height = 96;
  return image;
}
async function pick(panel, event, species, choose) {
  panel.dataset.evolutionPhase = "choice";
  const heading = el("h1", "", species(event.fromSpeciesId).name + " can grow in different ways.");
  heading.id = "evolution-heading";
  const form = el("form", "evo-choice-form"), group = el("div", "evo-choices");
  group.setAttribute("role", "radiogroup"); group.setAttribute("aria-labelledby", heading.id);
  for (const [i, id] of event.options.entries()) {
    const actor = species(id), option = el("label", "evo-option");
    const radio = el("input", "evo-radio"); radio.type = "radio"; radio.name = "evolution-branch";
    radio.value = String(id); radio.checked = i === 0;
    const types = el("span", "evo-types");
    for (const type of actor.types) types.append(el("span", "evo-type", type));
    option.append(radio, portrait(actor), el("strong", "", actor.name), types); group.append(option);
  }
  const status = el("p", "evo-error"); status.setAttribute("role", "alert");
  const confirm = button("Confirm", "data-evolution-confirm"); confirm.type = "submit";
  form.append(group, status, confirm); panel.replaceChildren(heading, form);
  group.querySelector("input").focus();
  return new Promise(resolve => {
    form.onsubmit = async e => {
      e.preventDefault(); if (confirm.disabled) return;
      const id = Number(new FormData(form).get("evolution-branch"));
      confirm.disabled = true; status.textContent = "";
      try {
        const applied = await choose(event.id, id);
        resolve(applied.event || applied);
      } catch (err) {
        confirm.disabled = false;
        status.textContent = err instanceof Error ? err.message : "Could not save this evolution. Try again.";
        confirm.focus();
      }
    };
  });
}
function canvasOf(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  return canvas;
}
async function sprite(id) {
  const img = new Image(); img.src = frontUrl(id); await img.decode();
  const original = canvasOf(img.naturalWidth, img.naturalHeight), ctx = original.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const pixels = ctx.getImageData(0, 0, original.width, original.height).data;
  let left = original.width, top = original.height, right = 0, bottom = 0;
  for (let y = 0; y < original.height; y++) for (let x = 0; x < original.width; x++) {
    if (!pixels[(y * original.width + x) * 4 + 3]) continue;
    left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y);
  }
  const image = canvasOf(right - left + 1, bottom - top + 1);
  image.getContext("2d").drawImage(original, -left, -top);
  const silhouette = canvasOf(image.width, image.height), mask = silhouette.getContext("2d");
  mask.drawImage(image, 0, 0); mask.globalCompositeOperation = "source-in";
  mask.fillStyle = "#ffedbc"; mask.fillRect(0, 0, image.width, image.height);
  return { image, silhouette };
}
function paint(canvas, poses, frame, ms) {
  const c = canvas.getContext("2d"), w = canvas.width, h = canvas.height;
  c.imageSmoothingEnabled = false;
  const base = Math.floor(h * 0.83), center = Math.floor(w / 2);
  const block = (color, x, y, width = 1, height = 1) => {
    c.fillStyle = color; c.fillRect(Math.round(x), Math.round(y), width, height);
  };
  block("#182d45", 0, 0, w, h);
  for (let yy = 0; yy < h; yy += 3) for (let xx = yy % 6; xx < w; xx += 4) {
    const radius = ((xx - center) / (w / 2)) ** 2 + ((yy - base * 0.65) / h) ** 2;
    if (radius > 0.48) block("#11233a", xx, yy, radius > 0.7 ? 3 : 1, 2);
  }
  block("#294a51", center - 38, base, 76, 4); block("#46705f", center - 34, base, 68, 2);
  block("#83b994", center - 25, base - 1, 50, 1);
  const current = poses[frame.form], pic = current.image, x = center - Math.floor(pic.width / 2), y = base - pic.height;
  const active = ["orbs", "morph", "reveal"].includes(frame.phase);
  if (active) {
    const originY = base - Math.floor(pic.height / 2);
    for (let i = 0; i < 3; i++) {
      const radius = Math.floor(((ms - 850 + i * 500) % 1500) / 38);
      for (let j = 0; j < 24; j++) {
        const angle = j * Math.PI / 12;
        block(i % 2 ? "#deb96b" : "#86c3a0", center + radius * Math.cos(angle),
          originY + radius * 0.68 * Math.sin(angle), 2);
      }
    }
    const count = frame.phase === "morph" ? 20 : 10;
    for (let i = 0; i < count; i++) {
      const travel = (Math.floor(ms / 80) + i * 13) % Math.max(14, base);
      block(i % 2 ? "#9ed2a0" : "#e3bd69", center - 36 + (i * 29) % 72, base - travel, 1 + i % 2, 2);
    }
  }
  const ordinary = frame.phase === "intro" || frame.phase === "arrival";
  c.drawImage(ordinary ? pic : current.silhouette, x, y);
  if (frame.phase === "reveal" && frame.bands) {
    const height = Math.ceil(pic.height * frame.bands / 4);
    c.drawImage(pic, 0, pic.height - height, pic.width, height, x, base - height, pic.width, height);
    for (let n = 0; n < 8; n++) {
      const angle = n * Math.PI / 4, radius = 12 + frame.bands * 4;
      block("#ffe4a0", center + radius * Math.cos(angle), base - pic.height / 2 + radius * Math.sin(angle), 2, 2);
    }
  }
}
async function animate(panel, old, next) {
  const title = el("h1", "", old.name + " is changing…"); title.setAttribute("aria-live", "polite");
  const stage = el("div", "evo-stage"), canvas = canvasOf(160, 100);
  canvas.setAttribute("aria-hidden", "true"); stage.append(canvas);
  const skip = button("Skip", "data-evolution-skip");
  panel.replaceChildren(title, stage, skip); panel.dataset.evolutionPhase = "intro";
  skip.focus();
  let skipRequested = false;
  skip.onclick = stage.onclick = () => { skipRequested = true; };
  let poses;
  try { poses = await Promise.all([sprite(old.id), sprite(next.id)]); }
  catch { stage.replaceChildren(portrait(next)); }
  if (!panel.isConnected) return;
  let elapsed = 0, frame = evolutionFrame(0), previousSwap = -1, arrived = false;
  function size() {
    if (!poses) return;
    const box = stage.getBoundingClientRect();
    const wide = Math.max(...poses.map(p => p.image.width)), high = Math.max(...poses.map(p => p.image.height));
    const scale = Math.max(1, Math.floor(Math.min(box.width / (wide + 20), box.height * 0.78 / high)));
    canvas.width = Math.max(1, Math.floor(box.width / scale)); canvas.height = Math.max(1, Math.floor(box.height / scale));
    canvas.style.width = canvas.width * scale + "px"; canvas.style.height = canvas.height * scale + "px";
    paint(canvas, poses, frame, elapsed);
  }
  const observer = new ResizeObserver(size); observer.observe(stage); size();
  sound.scene("silent"); sound.play("evolution");
  await new Promise(resolve => {
    let start = performance.now(), raf = 0;
    const finish = () => {
      cancelAnimationFrame(raf); observer.disconnect(); panel.removeEventListener("keydown", shortcut);
      resolve(undefined);
    };
    const advance = () => {
      if (arrived) { finish(); return; }
      start = performance.now() - timing.evolution.arrivalAt;
      cancelAnimationFrame(raf); draw(performance.now());
    };
    function shortcut(e) {
      if (["Enter", " ", "Escape"].includes(e.key)) { e.preventDefault(); advance(); }
    }
    skip.onclick = advance; stage.onclick = advance; panel.addEventListener("keydown", shortcut);
    function draw(stamp) {
      if (!panel.isConnected) { finish(); return; }
      elapsed = Math.max(0, stamp - start); frame = evolutionFrame(elapsed);
      panel.dataset.evolutionPhase = frame.phase;
      if (frame.swap >= 0 && frame.swap !== previousSwap) { previousSwap = frame.swap; sound.play("evolution-step", frame.swap); }
      if (frame.phase === "arrival" && !arrived) {
        arrived = true; title.textContent = old.name + " became " + next.name + "!";
        sound.play("arrival"); skip.textContent = "Continue";
      }
      if (poses) paint(canvas, poses, frame, elapsed);
      if (elapsed >= timing.evolution.duration) { finish(); return; }
      raf = requestAnimationFrame(draw);
    }
    if (skipRequested) advance(); else draw(start);
  });
}
async function summary(panel, event, old, next, openRecovery) {
  panel.dataset.evolutionPhase = "summary";
  const title = el("h1", "", next.name), level = el("p", "evo-level", "LV " + event.level);
  const pair = el("div", "evo-pair");
  for (const actor of [old, next]) {
    const figure = el("figure", ""); figure.append(portrait(actor), el("figcaption", "", actor.name)); pair.append(figure);
  }
  panel.replaceChildren(title, level, pair);
  for (const move of event.newMoves || []) {
    const text = el("p", "", "New move: " + move.name); text.setAttribute("data-evolution-new-move", ""); panel.append(text);
  }
  if (event.newEntry) panel.append(el("p", "evo-discovery", "New Pokédex entry"));
  const nextButton = button("Continue", "data-evolution-continue");
  const actions = el("div", "button-row evo-actions");
  actions.append(nextButton);
  if (event.offerRecoveryCode) {
    const note = el("p", "evo-recovery", "Your partner is saved. Keep a recovery code to play on another device.");
    const getCode = button("Get recovery code", "data-evolution-recovery");
    getCode.className = "key quiet";
    getCode.onclick = () => openRecovery(nextButton, () => {
      note.remove(); getCode.remove();
    });
    panel.append(note);
    actions.append(getCode);
  }
  panel.append(actions); nextButton.focus({preventScroll: true});
  await new Promise(resolve => { nextButton.onclick = () => { nextButton.disabled = true; resolve(undefined); }; });
}
export async function presentEvolution(container, event, { species, choose, openRecovery }) {
  const panel = el("section", "sheet evo-panel");
  panel.setAttribute("aria-label", "Partner evolution"); container.replaceChildren(panel);
  let applied = event;
  if (applied.status === "pending_choice") applied = await pick(panel, applied, species, choose);
  const old = species(applied.fromSpeciesId), next = species(applied.toSpeciesId);
  await animate(panel, old, next);
  if (!panel.isConnected) throw new DOMException("Evolution interrupted", "AbortError");
  await summary(panel, applied, old, next, openRecovery);
  return applied;
}
