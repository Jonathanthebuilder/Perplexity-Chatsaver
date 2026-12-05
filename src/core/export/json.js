import { EXPORT_VERSION, GENERATOR } from '../constants.js';

function turnForExport(
  turn,
  { includeRaw = false, includeSources = true, includeSnippets = false, includeThinking = true } = {}
) {
  const copy = { ...turn };
  if (!includeRaw) delete copy.rawBlocks;
  if (!includeThinking) delete copy.thinkingMarkdown;
  if (!includeSources) {
    copy.sources = [];
    copy.citations = [];
  } else {
    if (!includeSnippets) {
      copy.sources = (copy.sources || []).map((source) => {
        const { snippet, ...rest } = source || {};
        return rest;
      });
      copy.citations = (copy.citations || []).map((citation) => {
        if (!citation || typeof citation !== 'object') return citation;
        const { snippet, ...rest } = citation;
        return rest;
      });
    }
  }
  return copy;
}

export function threadToJson(thread, options = {}) {
  const settings = {
    includeRaw: false,
    includeSources: true,
    includeSnippets: false,
    includeThinking: true,
    ...options
  };
  return {
    schemaVersion: EXPORT_VERSION,
    generator: GENERATOR,
    exportedAt: new Date().toISOString(),
    platform: thread.platform || 'perplexity',
    ...thread,
    turns: (thread.turns || []).map((turn) => turnForExport(turn, settings))
  };
}

export function threadsToJson(threads, options = {}) {
  const settings = {
    includeRaw: false,
    includeSources: true,
    includeSnippets: false,
    includeThinking: true,
    ...options
  };
  return {
    schemaVersion: EXPORT_VERSION,
    generator: GENERATOR,
    exportedAt: new Date().toISOString(),
    threads: threads.map((thread) => threadToJson(thread, settings))
  };
}
