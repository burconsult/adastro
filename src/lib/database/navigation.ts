import { supabase } from '../supabase.js';
import type { NavLink } from '../site-config.js';

export async function getNavigationPageTitles(links: NavLink[], currentLocale: string, defaultLocale: string) {
  const slugs = [...new Set(links.flatMap((link) => link.pageSlug ? [link.pageSlug.toLowerCase()] : []))];
  const defaultLocalePageTitlesBySlug = new Map<string, string>();
  const localized = new Map<string, string>();
  if (slugs.length) {
    try {
      const { data, error } = await supabase.from('pages')
        .select('slug,title,locale')
        .eq('status', 'published')
        .in('locale', [...new Set([currentLocale, defaultLocale])])
        .in('slug', slugs);
      if (error) throw error;
      for (const row of data ?? []) {
        const target = row.locale === defaultLocale ? defaultLocalePageTitlesBySlug : localized;
        target.set(row.slug.toLowerCase(), row.title);
      }
    } catch (error) {
      console.warn('[setup-fallback] Navigation page titles unavailable.', error);
    }
  }
  return {
    defaultLocalePageTitlesBySlug,
    localizedPageTitlesBySlug: new Map([...defaultLocalePageTitlesBySlug, ...localized])
  };
}
