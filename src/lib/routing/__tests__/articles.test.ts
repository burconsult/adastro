import { localizeHref } from '../../i18n/locales';
import { describe, expect, it } from 'vitest';
import {
  applyArticleBasePathToHref,
  applyArticleBasePathToHtml,
  buildArticlePostPath,
  buildArticlesIndexPath,
  buildArticlesPagePath,
  buildLocalizedPagePath,
  normalizeArticleBasePath,
  normalizeArticleRoutingConfig,
  resolveArticleNavigationHref,
  resolveLegacyBlogPath
} from '../articles';

describe('article routing helpers', () => {
  it('normalizes base path and blocks reserved values', () => {
    expect(normalizeArticleBasePath('articles')).toBe('articles');
    expect(normalizeArticleBasePath('/posts/')).toBe('posts');
    expect(normalizeArticleBasePath('admin')).toBe('blog');
    expect(normalizeArticleBasePath('bad path')).toBe('blog');
  });

  it('builds index and paginated paths from routing config', () => {
    expect(buildArticlesIndexPath({ basePath: 'posts' })).toBe('/posts');
    expect(buildArticlesPagePath(1, { basePath: 'posts' })).toBe('/posts');
    expect(buildArticlesPagePath(4, { basePath: 'posts' })).toBe('/posts/page/4/');
  });

  it('maps legacy article index slugs to the configured article base path', () => {
    expect(buildLocalizedPagePath('blog', { basePath: 'articles', localePrefix: 'en' })).toBe('/en/articles');
    expect(buildLocalizedPagePath('articles', { basePath: 'articles', localePrefix: 'en' })).toBe('/en/articles');
    expect(buildLocalizedPagePath('about', { basePath: 'articles', localePrefix: 'en' })).toBe('/en/about');
  });

  it('routes the bootstrap archive link to the active archive without taking over real pages or custom URLs', () => {
    const link = { type: 'page' as const, label: 'Artikler', pageSlug: 'articles', href: '/articles' };
    expect(resolveArticleNavigationHref(link, 'blog', new Map())).toBe('/blog');
    expect(resolveArticleNavigationHref(link, 'articles', new Map())).toBe('/articles');
    expect(resolveArticleNavigationHref(link, 'journal', new Map())).toBe('/journal');
    expect(resolveArticleNavigationHref(link, 'blog', new Map([['articles', 'Reading list']]))).toBe('/articles');
    expect(resolveArticleNavigationHref({ type: 'custom', label: 'More', href: '/articles' }, 'blog', new Map())).toBe('/articles');
  });

  it('builds segment post path by default', () => {
    expect(
      buildArticlePostPath('hello-world', '2026-02-14T12:00:00Z', {
        basePath: 'articles',
        permalinkStyle: 'segment'
      })
    ).toBe('/articles/hello-world/');
  });

  it('builds wordpress-style post path when configured and date is valid', () => {
    expect(
      buildArticlePostPath('hello-world', '2026-02-14T12:00:00Z', {
        basePath: 'articles',
        permalinkStyle: 'wordpress'
      })
    ).toBe('/2026/02/14/hello-world/');
  });

  it('falls back to segment path if wordpress style has invalid date', () => {
    expect(
      buildArticlePostPath('hello-world', 'not-a-date', {
        basePath: 'articles',
        permalinkStyle: 'wordpress'
      })
    ).toBe('/articles/hello-world/');
  });

  it('rewrites legacy /blog hrefs for custom base paths', () => {
    expect(applyArticleBasePathToHref('/blog', { basePath: 'posts' })).toBe('/posts');
    expect(applyArticleBasePathToHref('/blog/my-post', { basePath: 'posts' })).toBe('/posts/my-post');
    expect(applyArticleBasePathToHref('/contact', { basePath: 'posts' })).toBe('/contact');
  });

  it('keeps existing locale overrides and URL suffixes when rendering localized archive links', () => {
    const config = { basePath: 'field-notes', localePrefix: 'nb' };
    expect(applyArticleBasePathToHref('/blog?q=one?two#posts', config)).toBe('/nb/field-notes?q=one?two#posts');
    expect(applyArticleBasePathToHref('/en-us/blog/#news', config)).toBe('/en-us/field-notes#news');
    expect(localizeHref('/field-notes?q=one?two#posts', 'nb')).toBe('/nb/field-notes?q=one?two#posts');
    const link = { type: 'page' as const, pageSlug: 'articles', href: '/articles', label: 'Archive' };
    expect(resolveArticleNavigationHref(link, 'field-notes', new Map(), '/nb/blog?sort=recent')).toBe('/nb/field-notes?sort=recent');
    expect(resolveArticleNavigationHref(link, 'field-notes', new Map(), '/news')).toBe('/news');
    for (const href of ['/blogroll', 'https://example.com/blog', '//external.test/blog', '/nested/blog', '/news?key=/blog']) {
      expect(applyArticleBasePathToHref(href, config)).toBe(href);
    }
    const body = '<a href="/blog#recent">News</a> <a href="https://example.org/blog">External</a>';
    expect(applyArticleBasePathToHtml(body, config)).toBe('<a href="/nb/field-notes#recent">News</a> <a href="https://example.org/blog">External</a>');
  });

  it('keeps stale article links working without claiming the single page slug', () => {
    expect(resolveLegacyBlogPath('/articles', { basePath: 'journal' })).toBeNull();
    expect(resolveLegacyBlogPath('/articles/page/3', { basePath: 'journal' })).toBe('/blog/page/3/');
    expect(resolveLegacyBlogPath('/articles/story/', { basePath: 'blog' })).toBe('/blog/story/');
    expect(resolveLegacyBlogPath('/articles-special', { basePath: 'journal' })).toBeNull();
  });

  it('resolves custom base paths back to legacy /blog routes', () => {
    expect(resolveLegacyBlogPath('/posts', { basePath: 'posts', permalinkStyle: 'segment' })).toBe('/blog');
    expect(resolveLegacyBlogPath('/posts/page/2', { basePath: 'posts', permalinkStyle: 'segment' })).toBe('/blog/page/2/');
    expect(resolveLegacyBlogPath('/posts/my-post', { basePath: 'posts', permalinkStyle: 'segment' })).toBe('/blog/my-post/');
    expect(resolveLegacyBlogPath('/2026/02/14/my-post', { basePath: 'posts', permalinkStyle: 'wordpress' })).toBe('/blog/my-post/');
    expect(resolveLegacyBlogPath('/blog/my-post', { basePath: 'blog', permalinkStyle: 'segment' })).toBeNull();
  });

  it('normalizes partial routing config to defaults', () => {
    expect(normalizeArticleRoutingConfig({ basePath: 'articles' })).toEqual({
      basePath: 'articles',
      permalinkStyle: 'segment',
      localePrefix: ''
    });
    expect(normalizeArticleRoutingConfig({ basePath: 'admin', permalinkStyle: 'wordpress' })).toEqual({
      basePath: 'blog',
      permalinkStyle: 'wordpress',
      localePrefix: ''
    });
  });
});
