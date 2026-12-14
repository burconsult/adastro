import { afterEach, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SettingsManager } from '../SettingsManager';

vi.mock('@/lib/features/admin', () => ({ getFeatureSettingsPanels: () => [] }));
vi.mock('@/lib/components/ThemeCustomizer.tsx', () => ({ default: () => null }));

afterEach(() => { vi.unstubAllGlobals(); });

it('groups menu labels across paginated results and previews the saved archive path in Navigation', async () => {
  const settings = [
    { name: 'navigation', settings: [
      { key: 'navigation.topLinks', value: [{ type: 'page', pageSlug: 'blog', href: '/blog', label: 'Articles' }] }
    ] },
    { name: 'content', settings: [{ key: 'content.articleBasePath', value: 'field-notes' }] }
  ];
  const request = vi.fn(async (url: string) => {
    switch (url) {
      case '/api/admin/settings': return Response.json(settings);
      case '/api/admin/locales': return Response.json({ activeLocales: ['en', 'nb'] });
      case '/api/admin/pages/menu?offset=0':
        return Response.json({ pages: [{ slug: 'about', title: 'About', locale: 'en' }], nextOffset: 1 });
      case '/api/admin/pages/menu?offset=1':
        return Response.json({ pages: [{ slug: 'about', title: 'Om', locale: 'nb' }], nextOffset: null });
      default: throw new Error('Unexpected request');
    }
  });
  vi.stubGlobal('fetch', request);
  render(<SettingsManager />);
  expect(await screen.findByRole('option', { name: 'about (en: About | nb: Om)' })).toBeInTheDocument();
  expect(screen.getByRole('option', { name: 'Articles archive (/field-notes)' })).toHaveProperty('selected', true);
  expect(screen.getByText(/Internal page link path/)).toHaveTextContent('/field-notes');
  expect(request).toHaveBeenCalledTimes(4);
});
