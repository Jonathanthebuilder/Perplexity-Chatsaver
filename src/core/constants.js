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
    includeRaw: false
  }
};

export const EXPORT_VERSION = 2;
export const GENERATOR = 'Perplexity Memo';
export const PRIVACY_STATES = ['normal', 'incognito', 'unknown'];
