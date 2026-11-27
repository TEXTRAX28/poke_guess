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
export function legacyDiscoveries(recorded, journal, species) {
  const ids = new Set(Object.keys(recorded || {}).map(Number)
    .filter(id => Number.isInteger(id) && id >= 1 && id <= 1025));
  const known = new Set(species.map(item => item.id));
  const names = new Map(species.map(item => [item.name.toLowerCase(), item.id]));
  for (const entry of Object.values(journal || {})) {
    if (!entry || !["species", "pokemon", "pokémon", "pokémon species"].includes(
      String(entry.category || entry.type).toLowerCase())) continue;
    const canonical = /^pokemon-species-(\d+)$/.exec(entry.id || "");
    const id = Number(canonical?.[1] || entry.dex || names.get(String(entry.name).toLowerCase()));
    if (known.has(id)) ids.add(id);
  }
  return [...ids];
}
