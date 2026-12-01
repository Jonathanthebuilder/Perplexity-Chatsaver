import { EXPORT_VERSION, GENERATOR } from '../constants.js';

function turnForExport(turn, includeRaw) {
  const copy = { ...turn };
  if (!includeRaw) delete copy.rawBlocks;
  return copy;
}

export function threadToJson(thread, { includeRaw = false } = {}) {
  return {
    schemaVersion: EXPORT_VERSION,
    generator: GENERATOR,
    exportedAt: new Date().toISOString(),
    ...thread,
    turns: (thread.turns || []).map((turn) => turnForExport(turn, includeRaw))
  };
}

export function threadsToJson(threads, { includeRaw = false } = {}) {
  return {
    schemaVersion: EXPORT_VERSION,
    generator: GENERATOR,
    exportedAt: new Date().toISOString(),
    threads: threads.map((thread) => threadToJson(thread, { includeRaw }))
  };
}
