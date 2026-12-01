import { DEFAULT_SETTINGS, STORAGE } from './constants.js';

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function mergeSettings(base, patch) {
  const result = structuredClone(base);
  if (!isPlainObject(patch)) return result;

  for (const [key, value] of Object.entries(patch)) {
    if (isPlainObject(value) && isPlainObject(result[key])) {
      result[key] = mergeSettings(result[key], value);
    } else if (value !== undefined) {
      result[key] = value;
    }
  }
  return result;
}

function migrateStoredSettings(stored) {
  if (!isPlainObject(stored)) return null;
  const version = typeof stored.version === 'number' ? stored.version : 1;
  const next = structuredClone(stored);
  if (version < 2) {
    // v1 shipped with Incognito capture enabled by default. v2 makes it an
    // explicit opt-in. Preserve an explicit "false" choice, but migrate the old
    // default-on state to the new default-off state.
    if (!isPlainObject(next.capture)) next.capture = {};
    if (next.capture.incognito !== false) next.capture.incognito = false;
    next.version = 2;
  }
  if (typeof next.version !== 'number') next.version = DEFAULT_SETTINGS.version;
  return next;
}

export async function getSettings() {
  const stored = (await chrome.storage.local.get(STORAGE.settings))[STORAGE.settings];
  const migrated = migrateStoredSettings(stored);
  if (migrated && JSON.stringify(migrated) !== JSON.stringify(stored)) {
    await chrome.storage.local.set({ [STORAGE.settings]: migrated });
  }
  return mergeSettings(DEFAULT_SETTINGS, migrated || stored);
}

export async function saveSettings(patch) {
  const current = await getSettings();
  const next = mergeSettings(current, patch);
  if (!isPlainObject(next.capture)) next.capture = structuredClone(DEFAULT_SETTINGS.capture);
  next.version = DEFAULT_SETTINGS.version;
  await chrome.storage.local.set({ [STORAGE.settings]: next });
  return next;
}

export async function resetSettings() {
  const next = structuredClone(DEFAULT_SETTINGS);
  await chrome.storage.local.set({ [STORAGE.settings]: next });
  return next;
}
