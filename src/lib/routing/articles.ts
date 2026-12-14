import type { NavLink } from '../site-config.js';

export type ArticlePermalinkStyle = 'segment' | 'wordpress';

export interface ArticleRoutingConfig {
  basePath: string;
  permalinkStyle: ArticlePermalinkStyle;
  localePrefix?: string;
}

export const DEFAULT_ARTICLE_ROUTING: ArticleRoutingConfig = {
  basePath: 'blog',
  permalinkStyle: 'segment'
};

const SEGMENT_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const RESERVED_BASE_PATHS = new Set([
  'admin',
  'api',
  'auth',
  'setup',
  'category',
  'tag',
  'author',
  'profile',
  'contact',
  'about',
  'home',
  'search',
  '404',
  '500'
]);

const trimSlashes = (value: string) => value.replace(/^\/+|\/+$/g, '');
const defaultArticlesPrefix = `/${DEFAULT_ARTICLE_ROUTING.basePath}`;
const normalizeLocalePrefix = (value: unknown): string => {
  if (typeof value !== 'string') return '';
  const normalized = trimSlashes(value.trim().toLowerCase());
  return normalized.length > 0 ? normalized : '';
};
const applyLocalePrefix = (pathname: string, localePrefix?: string): string => {
  const normalizedLocale = normalizeLocalePrefix(localePrefix);
  if (!normalizedLocale) return pathname;
  if (pathname === '/') return `/${normalizedLocale}`;
  return `/${normalizedLocale}${pathname}`;
};

const pad = (value: number) => String(value).padStart(2, '0');

const normalizeDate = (value: Date | string | null | undefined): Date | null => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

export const parseArticleBasePath = (value: unknown): string | null => {
  const raw = typeof value === 'string' ? trimSlashes(value.trim().toLowerCase()) : '';
  return SEGMENT_RE.test(raw) && !RESERVED_BASE_PATHS.has(raw) ? raw : null;
};

export const normalizeArticleBasePath = (value: unknown): string =>
  parseArticleBasePath(value) ?? DEFAULT_ARTICLE_ROUTING.basePath;

export const isArticleArchiveSlug = (slug: string, basePath?: string): boolean =>
  slug === DEFAULT_ARTICLE_ROUTING.basePath || slug === normalizeArticleBasePath(basePath);

export const normalizeArticlePermalinkStyle = (value: unknown): ArticlePermalinkStyle =>
  value === 'wordpress' ? 'wordpress' : 'segment';

export const isValidArticleRoutingUpdate = (payload: {
  articleBasePath?: unknown;
  articlePermalinkStyle?: unknown;
}): boolean => (
  Boolean(payload) && typeof payload === 'object' && !Array.isArray(payload)
  && (payload.articleBasePath === undefined || parseArticleBasePath(payload.articleBasePath) !== null)
  && (payload.articlePermalinkStyle === undefined || payload.articlePermalinkStyle === 'segment' || payload.articlePermalinkStyle === 'wordpress')
);

export const normalizeArticleRoutingConfig = (config: Partial<ArticleRoutingConfig> | null | undefined): ArticleRoutingConfig => ({
  basePath: normalizeArticleBasePath(config?.basePath),
  permalinkStyle: normalizeArticlePermalinkStyle(config?.permalinkStyle),
  localePrefix: normalizeLocalePrefix(config?.localePrefix)
});

export const buildArticlesIndexPath = (config: Partial<ArticleRoutingConfig> | null | undefined): string => {
  const normalized = normalizeArticleRoutingConfig(config);
  return applyLocalePrefix(`/${normalized.basePath}`, normalized.localePrefix);
};

// The locale bootstrap stored a page link to "articles" even on sites where
// the archive lives at /blog. A real page or a custom destination takes priority.
export const resolveArticleNavigationHref = (
  link: NavLink,
  basePath: string,
  publishedPageTitles: ReadonlyMap<string, string>,
  localeOverride?: string | null
): string => {
  if (localeOverride) return applyArticleBasePathToHref(localeOverride, { basePath });
  if (link.type === 'page' && link.pageSlug === 'articles' && !publishedPageTitles.has('articles')) {
    return buildArticlesIndexPath({ basePath });
  }
  return applyArticleBasePathToHref(link.href, { basePath });
};

export const buildArticlesPagePath = (page: number, config: Partial<ArticleRoutingConfig> | null | undefined): string => {
  const normalized = normalizeArticleRoutingConfig(config);
  const safePage = Number.isFinite(page) ? Math.max(1, Math.floor(page)) : 1;
  const basePath = safePage <= 1
    ? `/${normalized.basePath}`
    : `/${normalized.basePath}/page/${safePage}/`;
  return applyLocalePrefix(basePath, normalized.localePrefix);
};

export const buildLocalizedPagePath = (
  slug: string,
  config: Partial<ArticleRoutingConfig> | null | undefined
): string => {
  const normalized = normalizeArticleRoutingConfig(config);
  const normalizedSlug = trimSlashes((slug || '').trim());
  const comparableSlug = normalizedSlug.toLowerCase();

  if (!normalizedSlug || comparableSlug === 'home') {
    return applyLocalePrefix('/', normalized.localePrefix);
  }

  if (comparableSlug === normalized.basePath || comparableSlug === DEFAULT_ARTICLE_ROUTING.basePath) {
    return buildArticlesIndexPath(normalized);
  }

  return applyLocalePrefix(`/${normalizedSlug}`, normalized.localePrefix);
};

export const buildArticlePostPath = (
  slug: string,
  publishedAt: Date | string | null | undefined,
  config: Partial<ArticleRoutingConfig> | null | undefined
): string => {
  const normalized = normalizeArticleRoutingConfig(config);
  const safeSlug = trimSlashes((slug || '').trim());
  if (!safeSlug) return buildArticlesIndexPath(normalized);

  if (normalized.permalinkStyle === 'wordpress') {
    const date = normalizeDate(publishedAt);
    if (date) {
      return applyLocalePrefix(
        `/${date.getUTCFullYear()}/${pad(date.getUTCMonth() + 1)}/${pad(date.getUTCDate())}/${safeSlug}/`,
        normalized.localePrefix
      );
    }
  }

  return applyLocalePrefix(`/${normalized.basePath}/${safeSlug}/`, normalized.localePrefix);
};

export const applyArticleBasePathToHref = (
  href: string,
  config: Partial<ArticleRoutingConfig> | null | undefined
): string => {
  const normalized = normalizeArticleRoutingConfig(config);
  // Only replace a full internal path segment. Preserve an explicit locale,
  // query, fragment and post suffix, including links in localized overrides.
  const match = href.match(/^(\/[a-z]{2}(?:-[a-z]{2})?)?\/blog(?=\/|[?#]|$)/);
  if (!match) return href;
  const prefix = match[1] || (normalized.localePrefix ? `/${normalized.localePrefix}` : '');
  const suffix = href.slice(match[0].length).replace(/^\/(?=[?#]|$)/, '');
  return `${prefix}/${normalized.basePath}${suffix}`;
};

export const applyArticleBasePathToHtml = (html: string, config: Partial<ArticleRoutingConfig>): string =>
  html.replace(/(\shref\s*=\s*)(["'])(\/[^"']*)\2/gi, (_match, prefix, quote, href) =>
    `${prefix}${quote}${applyArticleBasePathToHref(href, config)}${quote}`
  );

const escapeRe = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const resolveLegacyBlogPath = (
  pathname: string,
  config: Partial<ArticleRoutingConfig> | null | undefined
): string | null => {
  const normalized = normalizeArticleRoutingConfig(config);

  const wpMatch = pathname.match(/^\/(\d{4})\/(\d{2})\/(\d{2})\/([^/]+)\/?$/);
  if (normalized.permalinkStyle === 'wordpress' && wpMatch) {
    return `${defaultArticlesPrefix}/${wpMatch[4]}/`;
  }

  // Old menus and inline links sometimes used /articles for the archive.
  // Leave the single segment to the page lookup, which can serve a real page.
  if (normalized.basePath !== 'articles' && /^\/articles\/(?:page\/\d+|[^/]+)\/?$/.test(pathname)) {
    return `${defaultArticlesPrefix}${pathname.slice('/articles'.length).replace(/\/?$/, '/')}`;
  }

  if (normalized.basePath === DEFAULT_ARTICLE_ROUTING.basePath) return null;

  const escapedBase = escapeRe(normalized.basePath);
  if (new RegExp(`^/${escapedBase}/?$`).test(pathname)) {
    return defaultArticlesPrefix;
  }

  const pageMatch = pathname.match(new RegExp(`^/${escapedBase}/page/(\\d+)/?$`));
  if (pageMatch) {
    return `${defaultArticlesPrefix}/page/${pageMatch[1]}/`;
  }

  const postMatch = pathname.match(new RegExp(`^/${escapedBase}/([^/]+)/?$`));
  if (postMatch && postMatch[1] !== 'page') {
    return `${defaultArticlesPrefix}/${postMatch[1]}/`;
  }

  return null;
};
