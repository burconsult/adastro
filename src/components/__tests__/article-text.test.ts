import { describe, expect, it } from 'vitest';
import { articleExcerpt, articleReadingStats } from '../article-text';

describe('article excerpts', () => {
  it('preserves exact-length excerpts, including multi-codepoint characters', () => {
    expect(articleExcerpt('  A👩🏽‍💻é  ', 3)).toBe('A👩🏽‍💻é');
    expect(articleExcerpt(undefined, 3)).toBe('');
  });

  it('truncates without clipping an emoji or accent', () => {
    expect(articleExcerpt('A👩🏽‍💻BCD', 3)).toBe('A👩🏽‍💻…');
    expect(articleExcerpt('Cafe\u0301 con leche', 5)).toBe('Cafe\u0301…');
  });
});

describe('article reading time', () => {
  it('counts words across markup without counting punctuation or escaped symbols', () => {
    expect(articleReadingStats('<p>A &amp; B</p><p>One <strong>mo</strong>re!</p>', 'en'))
      .toEqual({ wordCount: 4, readMinutes: 1 });
  });

  it('segments text without spaces and rounds reading time up', () => {
    expect(articleReadingStats('<p>今天是星期一。</p>', 'zh').wordCount).toBeGreaterThan(1);
    expect(articleReadingStats('ord '.repeat(201), 'nb-NO')).toEqual({ wordCount: 201, readMinutes: 2 });
  });
});
