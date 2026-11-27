export function validateName(raw) {
  const name = String(raw ?? "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<[^>]*>/g, "")
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .normalize("NFC")
    .trim()
    .replace(/\s+/gu, " ")
    .replace(/[’‘]/g, "'");
  return [...name].length >= 1 &&
    [...name].length <= 12 &&
    /^[\p{L}\p{N} '\-]+$/u.test(name)
    ? name
    : null;
}
export const possessive = (name) => name + "'s Pokédex";
export function addDiscovery(discoveries, id, form) {
  const key = String(id);
  if (!discoveries[key]) discoveries[key] = { forms: [] };
  if (form && !discoveries[key].forms.includes(form))
    discoveries[key].forms.push(form);
}
export function recordDiscoveries(storage, rounds) {
  const collection = storage.read("pokedex", {});
  for (const round of rounds) {
    const match = /^pokemon-species-(\d+)$/.exec(round.entry?.id || "");
    if (round.status === "hit" && match)
      addDiscovery(collection, Number(match[1]), round.form);
  }
  storage.save("pokedex", collection);
}
export function migrateDiscoveries(storage, species) {
  if (storage.read("pokedex-migrated", false)) return;
  const ids = new Set(species.map((e) => e.id)),
    names = new Map(species.map((e) => [e.name.toLowerCase(), e.id]));
  const collection = storage.read("pokedex", {});
  for (const e of Object.values(storage.read("journal", {}))) {
    if (
      !e ||
      !["species", "pokemon", "pokémon", "pokémon species"].includes(
        String(e.category || e.type).toLowerCase(),
      )
    )
      continue;
    const canonical = /^pokemon-species-(\d+)$/.exec(e.id || "");
    const id = Number(
      canonical?.[1] || e.dex || names.get(String(e.name).toLowerCase()),
    );
    if (ids.has(id)) addDiscovery(collection, id, e.form);
  }
  storage.save("pokedex", collection);
  storage.save("pokedex-migrated", true);
}
