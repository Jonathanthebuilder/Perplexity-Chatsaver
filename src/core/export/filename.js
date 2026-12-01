export function slugify(value, fallback = 'conversation') {
  const slug = String(value || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .toLowerCase();
  return slug || fallback;
}

function datePart(thread) {
  const raw = thread?.updatedAt || thread?.createdAt || '';
  const match = String(raw).match(/^\d{4}-\d{2}-\d{2}/);
  if (match) return match[0];
  return new Date().toISOString().slice(0, 10);
}

export function buildFilename(thread, extension, { prefix = 'perplexity-memo' } = {}) {
  const ext = String(extension || 'txt').replace(/^\./, '');
  return `${prefix}--${slugify(thread?.title, 'perplexity-conversation')}--${datePart(thread)}.${ext}`;
}

export function buildCombinedFilename(extension, { prefix = 'perplexity-memo' } = {}) {
  const ext = String(extension || 'txt').replace(/^\./, '');
  return `${prefix}--all--${new Date().toISOString().slice(0, 10)}.${ext}`;
}
