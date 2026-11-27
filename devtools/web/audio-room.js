import { sound } from "/assets/audio.js";

const sections = {
  Music: ["home", "setup", "battle", "battle lead", "battle danger", "last five seconds", "result", "silent"],
  Actions: ["encounter", "button", "menu-open", "menu-close", "wrong", "miss", "tally", "xp", "level"],
  Hits: ["Common", "Uncommon", "Rare", "Very Rare", "Legendary"],
  Moves: ["gesture", "tackle", "scratch", "slash", "quick-attack", "ember", "water-gun", "thunder-shock", "vine-whip"],
  Sequences: ["ko", "victory", "loss", "evolution", "evolution-step", "arrival"],
};
for (const [group, names] of Object.entries(sections)) {
  const section = document.createElement("section"), header = document.createElement("h2");
  header.textContent = group; section.append(header);
  const row = document.createElement("div"); row.className = "cues"; section.append(row);
  for (const name of names) {
    const button = document.createElement("button"); button.textContent = name;
    button.onclick = async () => {
      await sound.wake();
      if (group === "Music") {
        const battle = name.startsWith("battle") || name === "last five seconds";
        sound.battle({ hits: name === "battle" ? 0 : 2, hp: name === "battle danger" ? 1 : 3,
          secondsLeft: name === "last five seconds" ? 5 : 25 });
        sound.scene(battle ? "battle" : name);
      } else if (group === "Hits") sound.play("hit", name);
      else if (group === "Moves") sound.play("move", name);
      else sound.play(name);
      document.querySelector("#playing").textContent = name;
    };
    row.append(button);
  }
  document.querySelector("#controls").append(section);
}
