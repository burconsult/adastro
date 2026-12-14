import * as z from 'zod/v4';
import type { PageSectionInput } from '../database/repositories/page-section-repository.js';

export const PAGE_TEMPLATES = ['default', 'home', 'landing', 'blog'] as const;
export type PageTemplate = typeof PAGE_TEMPLATES[number];

export class PageInputError extends Error {}

const text = z.string().optional();
const heading = { heading: text };
const design = z.object({
  spacing: z.enum(['compact', 'standard', 'generous']).optional(),
  surface: z.enum(['plain', 'tint', 'ink']).optional(),
  typography: z.enum(['theme', 'editorial']).optional(),
  align: z.enum(['left', 'center']).optional()
}).strict().optional();
const media = { imageUrl: text, imageAlt: text, imageWidth: z.number().positive().optional(), imageHeight: z.number().positive().optional() };
const grid = {
  ...heading,
  columns: z.union([z.literal(2), z.literal(3), z.literal(4)]).optional(),
  treatment: z.enum(['cards', 'numbered', 'lines']).optional(),
  subtitle: text,
  items: z.array(z.object({ title: text, description: text, badge: text }).passthrough()).optional()
};

function section<T extends string, S extends z.ZodRawShape>(type: T, fields: S) {
  return z.object({
    id: z.string().uuid().optional(),
    type: z.literal(type),
    content: z.object({ ...fields, design }).passthrough().optional(),
    orderIndex: z.number().int().nonnegative().max(2147483647).optional()
  });
}

// The same schema backs admin validation and MCP tool discovery. Keep extra
// content metadata on round trips, including fields the current UI cannot edit.
export const pageSectionInputSchema = z.discriminatedUnion('type', [
  section('hero', {
    layout: z.enum(['cinematic', 'split', 'centered']).optional(),
    motion: z.enum(['orbit', 'still']).optional(),
    focalPoint: z.number().int().min(0).max(100).optional(),
    focalPointY: z.number().int().min(0).max(100).optional(),
    ...heading, ...media, label: text, subheading: text, primaryCtaLabel: text,
    primaryCtaHref: text, secondaryCtaLabel: text, secondaryCtaHref: text
  }),
  section('info_blocks', grid),
  section('feature_grid', grid),
  section('article_feed', {
    ...heading, subtitle: text,
    layout: z.enum(['magazine', 'grid', 'list']).optional(),
    count: z.number().int().min(1).max(6).optional(),
    showExcerpt: z.boolean().optional(),
    showImages: z.boolean().optional()
  }),
  section('rich_text', { ...heading, bodyHtml: text }),
  section('image', { ...heading, ...media, caption: text, linkHref: text }),
  section('video', {
    ...heading, caption: text, sourceType: z.enum(['file', 'embed']).optional(), sourceUrl: text, posterUrl: text
  }),
  section('cta', { ...heading, body: text, ctaLabel: text, ctaHref: text })
]);
export type PageSectionType = z.infer<typeof pageSectionInputSchema>['type'];

function checkUrl(key: string, value: unknown, position: number) {
  if (!value) return;
  if (typeof value === 'string') {
    try {
      const { protocol } = new URL(value.trim(), 'https://example.org/');
      if (protocol === 'https:' || protocol === 'http:') return;
      if (key.endsWith('Href') && (protocol === 'mailto:' || protocol === 'tel:')) return;
    } catch {
      // Report the field without echoing its contents.
    }
  }
  throw new PageInputError(`Invalid URL in section ${position} (${key}).`);
}

export function normalizePageSections(value: unknown): PageSectionInput[] {
  if (value === undefined) return [];
  const result = z.array(pageSectionInputSchema).safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new PageInputError(`Invalid page sections at ${['sections', ...issue.path].join('.')}: ${issue.message}`);
  }

  const ids = new Set<string>();
  return result.data.map(({ id, type, content = {}, orderIndex }, index) => {
    if (id && ids.has(id.toLowerCase())) throw new PageInputError('Duplicate page section ID.');
    if (id) ids.add(id.toLowerCase());
    for (const key of ['primaryCtaHref', 'secondaryCtaHref', 'linkHref', 'ctaHref', 'imageUrl', 'sourceUrl', 'posterUrl']) {
      checkUrl(key, content[key], index + 1);
    }
    return { ...(id ? { id } : {}), type, content, orderIndex: orderIndex ?? index };
  });
}

export function resolvePageTemplate(template: unknown, sections: PageSectionInput[]): PageTemplate {
  if (template === undefined) return sections.length ? 'landing' : 'default';
  const result = z.enum(PAGE_TEMPLATES).safeParse(template);
  if (!result.success) throw new PageInputError(`Page template must be one of ${PAGE_TEMPLATES.join(', ')}.`);
  return result.data;
}

// A patch without a template normally leaves the layout untouched. Inserting
// sections into a classic page must also make those sections visible.
export function pageTemplatePatch(template: unknown, sections: PageSectionInput[] | undefined, current: string) {
  if (template === undefined && !(sections?.length && current === 'default')) return undefined;
  return resolvePageTemplate(template, sections ?? []);
}

export function parseExpectedUpdatedAt(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  const result = z.iso.datetime({ offset: true }).safeParse(value);
  if (!result.success) throw new PageInputError('expectedUpdatedAt must be an ISO timestamp.');
  return result.data;
}
