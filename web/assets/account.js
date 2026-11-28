import { api, storage, remember, resetPreferences } from "./battle-client.js";
import { legacyDiscoveries, validateName } from "./trainer.js";

export let profile;
export let development = false;
export function acceptProfile(value) {
  profile = value;
  if ("development" in value) development = value.development === true;
  storage.save("profile-cache", {id: value.id, trainerName: value.trainerName,
    activePartner: value.activePartner, activeRootSpeciesId: value.activeRootSpeciesId});
  return value;
}
export async function account(path, body = undefined, method = "POST") {
  return acceptProfile(await api("/api/v1/" + path, body, method));
}
export async function loadAccount() {
  const saved = await account("me");
  const oldPartner = storage.read("legacy-partner", null);
  const name = validateName(storage.read("trainer", null));
  const oldDex = storage.read("pokedex", null);
  const journal = storage.read("journal", null);
  if (!saved.importedAt && (name || oldDex || journal || oldPartner)) {
    const species = journal ? (await api("/api/battle/pokedex")).species : [];
    const ids = legacyDiscoveries(oldDex, journal, species);
    const id = Number(oldPartner);
    await account("me/import", {trainerName: name, discoveries: ids,
      partnerSpeciesId: Number.isInteger(id) && id >= 1 && id <= 151 ? id : null});
  }
  remember();
  for (const key of ["legacy-partner","trainer","pokedex","journal","pokedex-migrated","history","streak"])
    storage.remove(key);
  return profile;
}
export function cachedProfile() {
  profile = storage.read("profile-cache", null);
  return profile;
}
export async function clearClient() {
  profile = undefined;
  storage.clear();
  resetPreferences();
  const jobs = [];
  if (globalThis.indexedDB?.databases) {
    for (const {name} of await indexedDB.databases()) {
      if (name === "pokeguess" || name?.startsWith("pokeguess:"))
        jobs.push(new Promise(resolve => {
          const operation = indexedDB.deleteDatabase(name);
          operation.onsuccess = operation.onerror = operation.onblocked = () => resolve(undefined);
        }));
    }
  }
  if (globalThis.caches) {
    for (const key of await caches.keys())
      if (key.startsWith("pokeguess:")) jobs.push(caches.delete(key));
  }
  await Promise.all(jobs);
}
