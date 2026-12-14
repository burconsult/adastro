import * as z from 'zod/v4';
import { requireAuthor } from '@/lib/auth/auth-helpers';
import { canUserAccessAdminPath } from '@/lib/auth/access-policy';
import { PostRepository } from '@/lib/database/repositories/post-repository';
import { getSiteLocaleConfig, type SiteTheme } from '@/lib/site-config';
import { getThemeModuleById } from '@/lib/themes/registry';
import { pageBodyPatch } from '@/lib/pages/write';
import { normalizePageSections, PageInputError, resolvePageTemplate } from '@/lib/pages/sections';
import { localizeBlogPost } from '@/lib/i18n/content-localizations';
import { hydratePostDraft, postDraftSchema } from './post-draft';
import type { Page } from '@/lib/types';

const input = z.object({
  kind: z.enum(['post', 'page']),
  payload: z.object({
    id: z.string().uuid().optional(), title: z.string(), slug: z.string(), locale: z.string(),
    excerpt: z.string().optional(), contentHtml: z.string().nullish()
  }).passthrough()
});

export async function readPreview(request: Request) {
  const fail = (status: number, error: string) => Response.json({ error }, {
    status, headers: { 'Cache-Control': 'no-store' }
  });
  if (request.method !== 'POST') return fail(405, 'POST required.');
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    return fail(415, 'JSON required.');
  }
  const user = await requireAuthor(request).catch(() => null);
  if (!user) return fail(403, 'Editor access required.');
  const result = input.safeParse(await request.json().catch(() => null));
  if (!result.success) return fail(400, 'Invalid preview data.');
  const { kind, payload } = result.data;
  if (!canUserAccessAdminPath(user, '/admin/' + kind + 's')) return fail(403, 'Forbidden.');
  const { locale, slug, id, title } = payload;
  if (!(await getSiteLocaleConfig()).locales.includes(locale)) return fail(400, 'Select an enabled language.');
  // The sandbox can't run the site's theme script. Resolve only installed
  // presets here, and keep preview-only choices out of the saved draft.
  const theme: Partial<SiteTheme> = {};
  const preset = request.headers.get('X-AdAstro-Preview-Theme');
  const mode = request.headers.get('X-AdAstro-Preview-Mode');
  if (preset && getThemeModuleById(preset)) theme.preset = preset;
  if (mode === 'light' || mode === 'dark') theme.mode = mode;
  try {
    if (kind === 'post') {
      const existing = id ? await new PostRepository(true).findById(id) : undefined;
      if (id && !existing) return fail(404, 'Post unavailable.');
      if (user.role === 'author' && ((existing && existing.author.id !== user.authorId) || payload.authorId !== user.authorId)) {
        return fail(403, 'Forbidden.');
      }
      const parsed = postDraftSchema.safeParse(payload);
      if (!parsed.success) return fail(400, 'Check the selected author, categories and media.');
      const post = await hydratePostDraft(parsed.data, existing ?? undefined);
      return { kind, theme, post: await localizeBlogPost(post, locale), locale } as const;
    }
    const sections = normalizePageSections(payload.sections);
    const template = resolvePageTemplate(payload.template, sections);
    const body = pageBodyPatch(payload);
    const now = new Date();
    const page: Page = {
      id: id || '', title, slug, locale, status: 'draft', template, excerpt: payload.excerpt,
      contentHtml: body.contentHtml || '',
      contentBlocks: body.contentBlocks ?? { blocks: [] }, createdAt: now, updatedAt: now,
      sections: sections.map((item, index) => ({
        id: item.id || '', pageId: id || '', type: item.type, orderIndex: index,
        content: item.content || {}, createdAt: now, updatedAt: now
      }))
    };
    return { kind, theme, page, locale } as const;
  } catch (error) {
    if (error instanceof PageInputError) return fail(400, error.message);
    return fail(422, 'Could not render this draft. Check the content and linked media.');
  }
}
