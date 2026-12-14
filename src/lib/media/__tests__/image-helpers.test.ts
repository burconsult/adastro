import { describe, expect, it } from 'vitest';
import { assetFromUrl, buildImgSrcSet, canTransformImage } from '../image-helpers.js';

describe('section images', () => {
  it('optimizes supported sources and keeps unsupported URLs direct', () => {
    expect(canTransformImage('/images/cover.webp')).toBe(true);
    expect(canTransformImage('https://demo.supabase.co/storage/cover.jpg')).toBe(true);
    for (const src of ['//outside.example/photo.jpg', 'https://outside.example/cover.jpg', '/photo.gif?x', '/logo.svg']) {
      expect(canTransformImage(src)).toBe(false);
    }
  });

  it('uses width descriptors matching the CDN request', () => {
    const candidates = buildImgSrcSet(assetFromUrl('/cover.webp')).split(', ');
    for (const candidate of candidates) {
      const [url, descriptor] = candidate.split(' ');
      const width = new URL(url, 'https://example.org').searchParams.get('w');
      if (width) expect(descriptor).toBe(width + 'w');
    }
  });
});
