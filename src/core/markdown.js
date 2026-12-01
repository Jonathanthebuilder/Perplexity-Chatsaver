import DOMPurify from 'dompurify';
import { marked } from 'marked';

marked.setOptions({
  gfm: true,
  breaks: false
});

export function renderMarkdown(markdown) {
  const html = marked.parse(String(markdown || ''), { async: false });
  return DOMPurify.sanitize(String(html), {
    USE_PROFILES: { html: true },
    FORBID_TAGS: [
      'script',
      'style',
      'iframe',
      'object',
      'embed',
      'form',
      'input',
      'button',
      'img',
      'video',
      'audio',
      'source',
      'track'
    ],
    FORBID_ATTR: ['style']
  });
}
