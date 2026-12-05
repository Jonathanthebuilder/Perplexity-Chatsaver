export const SCHEMA_VERSION = 1;

export const STORAGE = {
  settings: 'ppm:settings:v1',
  index: 'ppm:index:v1',
  threadPrefix: 'ppm:thread:v1:',
  overlay: 'ppm:overlay:v1',
  deleted: 'ppm:deleted:v1'
};

export const DEFAULT_SETTINGS = {
  version: 2,
  capture: {
    normal: true,
    incognito: false
  },
  autoSave: true,
  retentionDays: 0,
  overlay: {
    enabled: true
  },
  export: {
    includeSources: true,
    includeSnippets: false,
    includeThinking: true,
    includeRaw: false
  }
};

export const EXPORT_VERSION = 2;
export const GENERATOR = 'AI Chat Saver';
export const PRIVACY_STATES = ['normal', 'incognito', 'unknown'];

export const PLATFORMS_META = {
  perplexity: { id: 'perplexity', label: 'Perplexity' },
  grok: { id: 'grok', label: 'SuperGrok' }
};

export function platformLabel(platform) {
  return PLATFORMS_META[platform]?.label || PLATFORMS_META.perplexity.label;
}
