import { GENERATOR, platformLabel } from '../constants.js';

function yamlString(value) {
  return JSON.stringify(String(value ?? ''));
}

function linkText(value) {
  return String(value || '').replace(/([\[\]\\])/g, '\\$1');
}

function linkUrl(value) {
  return `<${String(value || '').replace(/>/g, '%3E')}>`;
}

function modeLabel(thread) {
  return thread.isIncognito ? 'Incognito' : 'Normal';
}

function sourceLines(turn, options) {
  const sources = turn.sources || [];
  if (!sources.length || options.includeSources === false) return [];
  const lines = ['', '### Sources', ''];
  for (const source of sources) {
    const suffix = source.domain ? ` — ${source.domain}` : '';
    lines.push(`- [${linkText(source.title || source.url)}](${linkUrl(source.url)})${suffix}`);
    if (options.includeSnippets && source.snippet) {
      lines.push(`  > ${source.snippet.replace(/\n+/g, ' ')}`);
    }
  }
  return lines;
}

function thinkingLines(turn, options) {
  if (options.includeThinking === false || !turn.thinkingMarkdown) return [];
  return [
    '<details>',
    '<summary>Thinking</summary>',
    '',
    turn.thinkingMarkdown,
    '',
    '</details>',
    ''
  ];
}

export function threadToMarkdown(thread, options = {}) {
  const settings = {
    frontmatter: true,
    includeSources: true,
    includeSnippets: false,
    includeThinking: true,
    ...options
  };
  const platform = thread.platform || 'perplexity';
  const lines = [];

  if (settings.frontmatter) {
    lines.push(
      '---',
      `title: ${yamlString(thread.title)}`,
      `platform: ${yamlString(platform)}`,
      `thread_id: ${yamlString(thread.id)}`,
      `url: ${yamlString(thread.url)}`,
      `mode: ${yamlString(modeLabel(thread))}`,
      `model: ${yamlString(thread.model)}`,
      `created_at: ${yamlString(thread.createdAt)}`,
      `updated_at: ${yamlString(thread.updatedAt)}`,
      `expires_at: ${yamlString(thread.expiresAt)}`,
      `turns: ${(thread.turns || []).length}`,
      `generator: ${yamlString(GENERATOR)}`,
      '---',
      ''
    );
  }

  lines.push(`# ${thread.title || 'AI conversation'}`, '');
  lines.push(
    `> ${platformLabel(platform)} · ${modeLabel(thread)}${thread.model ? ` · ${thread.model}` : ''} · saved locally by ${GENERATOR}`,
    ''
  );

  (thread.turns || []).forEach((turn, index) => {
    lines.push(`## Turn ${index + 1}${turn.createdAt ? ` · ${turn.createdAt}` : ''}`, '');
    lines.push(`**Q:** ${turn.query || '_No question captured._'}`, '');
    lines.push(...thinkingLines(turn, settings));
    lines.push(turn.answerMarkdown || '_No answer captured._', '');
    lines.push(...sourceLines(turn, settings));
    lines.push('');
  });

  return `${lines.join('\n').trim()}\n`;
}

export function threadsToMarkdown(threads, options = {}) {
  const body = threads
    .map((thread) => threadToMarkdown(thread, { ...options, frontmatter: false }))
    .join('\n\n---\n\n');
  return `# ${GENERATOR} export\n\nExported ${new Date().toISOString()} · ${threads.length} conversation(s)\n\n---\n\n${body}`;
}
