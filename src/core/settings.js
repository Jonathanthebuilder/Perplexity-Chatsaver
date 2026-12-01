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

export async function getSettings() {
  const stored = (await chrome.storage.local.get(STORAGE.settings))[STORAGE.settings];
  return mergeSettings(DEFAULT_SETTINGS, stored);
}

export async function saveSettings(patch) {
  const current = await getSettings();
  const next = mergeSettings(current, patch);
  await chrome.storage.local.set({ [STORAGE.settings]: next });
  return next;
}

export async function resetSettings() {
  const next = structuredClone(DEFAULT_SETTINGS);
  await chrome.storage.local.set({ [STORAGE.settings]: next });
  return next;
}
