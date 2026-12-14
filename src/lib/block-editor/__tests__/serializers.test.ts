import { describe, expect, it } from 'vitest';
import { blocksToHtml } from '../serializers.js';

describe('block HTML serialization', () => {
  it('ignores non-string attributes from imported blocks', () => {
    expect(blocksToHtml([
      { id: 'a', type: 'image', attrs: { url: {} } },
      { id: 'b', type: 'embed', attrs: { html: [], url: false } },
      { id: 'c', type: 'paragraph', attrs: { align: 7 }, content: [{ type: 'text', text: 'Body' }] }
    ])).toBe('<p>Body</p>');
  });

  it('escapes string attributes and captions', () => {
    expect(blocksToHtml([{
      id: 'a',
      type: 'image',
      attrs: { url: '/a?b&c', alt: 'Say "hi"', caption: '<i>Caption</i>' }
    }])).toBe('<figure><img src="/a?b&amp;c" alt="Say &quot;hi&quot;" /><figcaption>&lt;i&gt;Caption&lt;/i&gt;</figcaption></figure>');
  });
});
