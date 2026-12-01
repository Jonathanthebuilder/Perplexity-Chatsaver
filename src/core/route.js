export function parseRoute(urlValue) {
  let parsed;
  try {
    parsed = new URL(String(urlValue || ''));
  } catch {
    return { threadId: null, url: String(urlValue || '') };
  }

  if (parsed.hostname !== 'www.perplexity.ai' && parsed.hostname !== 'perplexity.ai') {
    return { threadId: null, url: parsed.href };
  }

  const match = parsed.pathname.match(/^\/session\/([^/?#]+)/);
  return {
    threadId: match ? match[1] : null,
    url: parsed.href
  };
}
