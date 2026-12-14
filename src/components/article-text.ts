// Excerpts may contain composed characters and emoji. Cut at a visible
// character boundary, leaving room for an ellipsis only when needed.
export function articleExcerpt(excerpt: string | undefined, limit: number) {
  const text = excerpt?.trim() ?? '';
  if (text.length <= limit) return text;
  const segments = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  let count = 0;
  let end = 0;
  for (const { index } of segments.segment(text)) {
    if (count === limit) return text.slice(0, end).trimEnd() + '…';
    end = index;
    count++;
  }
  return text;
}

export function articleReadingStats(safeHtml: string, locale: string) {
  const text = safeHtml
    .replace(/<\/?(?:a|b|i|u|s|em|strong|span|code|cite)\b[^>]*>/gi, '')
    .replace(/<[^>]*>|&(?:amp|lt|gt|quot|nbsp);/gi, ' ');
  const words = new Intl.Segmenter(locale, { granularity: 'word' });
  let wordCount = 0;
  for (const segment of words.segment(text)) {
    if (segment.isWordLike) wordCount++;
  }
  return { wordCount, readMinutes: Math.max(1, Math.ceil(wordCount / 200)) };
}
