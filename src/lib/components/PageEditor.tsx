import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ToastProvider, useToast } from '@/lib/components/ui/toast';
import { EditorJSEditor } from '@/lib/components/EditorJSEditor';
import { SEOMetadataEditor } from '@/lib/components/SEOMetadataEditor';
import { DraftPreview } from './DraftPreview';
import { MediaManager } from './MediaManager';
import { useEditorDraft } from './useEditorDraft';
import type { PageSectionType as SectionType, PageTemplate } from '@/lib/pages/sections';
import { normalizeEditorJsData } from '@/lib/editorjs';
import { buildLocalizedPagePath } from '@/lib/routing/articles';
import { generateSlug } from '@/lib/utils/data-transform';
import type { Author, Page, SEOMetadata } from '@/lib/types';
import type { EditorJSData } from '@/lib/editorjs/types';

type PageStatus = 'draft' | 'published' | 'archived';

type SectionDefinition = {
  id?: string;
  type: SectionType;
  content: Record<string, any>;
  orderIndex: number;
};

interface PageEditorProps {
  editorUserId?: string;
  articleBasePath?: string;
  page?: Page;
  authors: Author[];
  mode: 'create' | 'edit';
  defaultLocale?: string;
  supportedLocales?: string[];
  localizedVersions?: Array<{
    id: string;
    locale: string;
    slug: string;
    title: string;
  }>;
  variantSource?: {
    id: string;
    locale: string;
    title: string;
  };
  missingLocaleVariants?: Array<{
    locale: string;
    href: string;
  }>;
}

interface PageFormData {
  title: string;
  slug: string;
  locale: string;
  status: PageStatus;
  template: PageTemplate;
  blocks: EditorJSData;
  excerpt: string;
  authorId?: string;
  seoMetadata: SEOMetadata;
  sections: SectionDefinition[];
}

type ContentVersionSummary = {
  id: string;
  versionNumber: number;
  createdAt: string;
  createdBy?: {
    name?: string;
    email?: string;
  } | null;
  snapshot?: {
    title?: string;
    status?: string;
  };
};

type AlternateLocaleRef = {
  locale: string;
  slug: string;
};

const normalizeAlternateLocales = (value: unknown): AlternateLocaleRef[] => {
  if (!Array.isArray(value)) return [];
  const deduped = new Map<string, AlternateLocaleRef>();
  value.forEach((entry) => {
    if (!entry || typeof entry !== 'object') return;
    const record = entry as { locale?: unknown; slug?: unknown };
    const locale = typeof record.locale === 'string' ? record.locale.trim().toLowerCase() : '';
    const slug = typeof record.slug === 'string' ? generateSlug(record.slug) : '';
    if (!locale || !slug) return;
    deduped.set(locale, { locale, slug });
  });
  return [...deduped.values()];
};

const TEMPLATE_OPTIONS: { value: PageTemplate; label: string; description: string }[] = [
  { value: 'default', label: 'Default', description: 'Rich content blocks and simple layout.' },
  { value: 'home', label: 'Home', description: 'Hero-led layout with reusable sections.' },
  { value: 'landing', label: 'Landing', description: 'CTA-focused marketing layout.' },
  { value: 'blog', label: 'Blog', description: 'Blog index layout with optional hero content.' }
];

const SECTION_OPTIONS: { value: SectionType; label: string; description: string }[] = [
  { value: 'hero', label: 'Hero + CTA', description: 'Headline, subheading, and primary CTA.' },
  { value: 'info_blocks', label: 'Info blocks', description: 'Short highlights in a grid.' },
  { value: 'feature_grid', label: 'Feature grid', description: 'Detailed features with badges.' },
  { value: 'rich_text', label: 'Rich text', description: 'Long-form text block with sanitized HTML.' },
  { value: 'image', label: 'Image', description: 'Single media image with optional caption and link.' },
  { value: 'video', label: 'Video', description: 'Video embed (YouTube/Vimeo) or direct file URL.' },
  { value: 'cta', label: 'CTA banner', description: 'Final call to action.' }
];

const createDefaultSection = (type: SectionType, orderIndex: number): SectionDefinition => {
  switch (type) {
    case 'hero':
      return {
        type,
        orderIndex,
        content: {
          label: 'Hero',
          heading: 'Design a hero section',
          subheading: 'Add a short supporting message.',
          primaryCtaLabel: 'Get started',
          primaryCtaHref: '/',
          secondaryCtaLabel: 'Learn more',
          secondaryCtaHref: '/',
          imageUrl: '',
          imageAlt: ''
        }
      };
    case 'info_blocks':
      return {
        type,
        orderIndex,
        content: {
          heading: 'Info blocks',
          items: [
            { title: 'Highlight one', description: 'Add a short detail.' },
            { title: 'Highlight two', description: 'Add a short detail.' },
            { title: 'Highlight three', description: 'Add a short detail.' }
          ]
        }
      };
    case 'feature_grid':
      return {
        type,
        orderIndex,
        content: {
          heading: 'Feature grid',
          items: [
            { title: 'Feature one', description: 'Explain the benefit.', badge: 'New' },
            { title: 'Feature two', description: 'Explain the benefit.', badge: 'Core' }
          ]
        }
      };
    case 'rich_text':
      return {
        type,
        orderIndex,
        content: {
          heading: 'Rich text section',
          bodyHtml: '<p>Add long-form content here.</p>'
        }
      };
    case 'image':
      return {
        type,
        orderIndex,
        content: {
          heading: 'Image section',
          imageUrl: '',
          imageAlt: '',
          caption: '',
          linkHref: ''
        }
      };
    case 'video':
      return {
        type,
        orderIndex,
        content: {
          heading: 'Video section',
          sourceType: 'embed',
          sourceUrl: '',
          posterUrl: '',
          caption: ''
        }
      };
    case 'cta':
    default:
      return {
        type: 'cta',
        orderIndex,
        content: {
          heading: 'Ready to continue?',
          body: 'Add a CTA that closes the page.',
          ctaLabel: 'Contact us',
          ctaHref: '/contact'
        }
      };
  }
};

function SectionMediaField({ field, label, content, onChange }: {
  field: 'imageUrl' | 'posterUrl' | 'sourceUrl';
  label: string;
  content: SectionDefinition['content'];
  onChange: (content: SectionDefinition['content']) => void;
}) {
  const [open, setOpen] = useState(false);
  const video = field === 'sourceUrl';
  return (
    <>
      <label className="block">
        <span className="block text-xs font-semibold uppercase text-muted-foreground">{label}</span>
        <input
          type="text"
          className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"
          placeholder={video ? 'Video file URL or embed link' : '/images/example.jpg'}
          value={content[field] || ''}
          onChange={(event) => onChange({
            ...content,
            [field]: event.target.value,
            ...(field === 'imageUrl' ? { imageWidth: undefined, imageHeight: undefined } : {})
          })}
        />
      </label>
      <button type="button" className="btn btn-outline btn-sm mt-2" onClick={() => setOpen(true)}>
        {video ? 'Choose video' : field === 'posterUrl' ? 'Choose poster' : 'Choose image'}
      </button>
      {open && (
        <MediaManager
          mediaType={video ? 'video' : 'image'}
          onClose={() => setOpen(false)}
          onSelect={(asset) => {
            onChange({
              ...content,
              [field]: asset.url,
              ...(video ? { sourceType: 'file' } : {}),
              ...(field === 'imageUrl' ? {
                imageAlt: asset.altText || '',
                imageWidth: asset.dimensions?.width || undefined,
                imageHeight: asset.dimensions?.height || undefined
              } : {})
            });
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

export const PageEditor: React.FC<PageEditorProps> = (props) => (
  <ToastProvider>
    <PageEditorInner {...props} />
  </ToastProvider>
);

const PageEditorInner: React.FC<PageEditorProps> = ({
  page,
  editorUserId,
  articleBasePath,
  authors,
  mode,
  defaultLocale = 'en',
  supportedLocales = ['en'],
  localizedVersions = [],
  variantSource,
  missingLocaleVariants = []
}) => {
  const { toast } = useToast();
  const normalizedPage = useMemo(() => {
    if (!page) return undefined;
    return {
      ...page,
      blocks: normalizeEditorJsData(page.contentBlocks ?? {})
    };
  }, [page]);

  const [formData, setFormData] = useState<PageFormData>(() => ({
    title: normalizedPage?.title || '',
    slug: normalizedPage?.slug || '',
    locale: normalizedPage?.locale || defaultLocale,
    status: normalizedPage?.status || 'draft',
    template: (normalizedPage?.template as PageTemplate) || 'default',
    blocks: normalizedPage?.blocks ?? { blocks: [] },
    excerpt: normalizedPage?.excerpt || '',
    authorId: normalizedPage?.author?.id || authors[0]?.id,
    seoMetadata: normalizedPage?.seoMetadata || {},
    sections: (normalizedPage?.sections || []).map((section, index) => ({
      id: mode === 'edit' ? section.id : undefined,
      type: section.type as SectionType,
      content: section.content || {},
      orderIndex: section.orderIndex ?? index
    }))
  }));

  const [slugDirty, setSlugDirty] = useState(Boolean(normalizedPage?.slug));
  const draft = useEditorDraft({
    kind: 'page',
    userId: editorUserId,
    id: mode === 'edit' ? page?.id : undefined,
    sourceId: variantSource?.id,
    updatedAt: page?.updatedAt,
    form: formData,
    recover: (data, _mode, stale) => {
      setFormData({
        ...data,
        blocks: normalizeEditorJsData(data.blocks),
        status: stale ? formData.status : data.status
      });
      setSlugDirty(true);
    }
  });
  const { saved: markSaved, base } = draft;
  const [legacyHtml, setLegacyHtml] = useState(normalizedPage?.blocks.blocks.length ? undefined : page?.contentHtml);
  const contentHtml = formData.blocks.blocks.length ? undefined : legacyHtml;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [versions, setVersions] = useState<ContentVersionSummary[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [restoringVersionId, setRestoringVersionId] = useState<string | null>(null);
  const [removed, setRemoved] = useState<{ section: SectionDefinition; index: number } | null>(null);
  const [sectionType, setSectionType] = useState<SectionType>('hero');
  const localeOptions = useMemo(() => {
    const normalized = Array.isArray(supportedLocales)
      ? supportedLocales.filter((locale) => typeof locale === 'string' && locale.trim().length > 0)
      : [];
    const deduped = Array.from(new Set(normalized));
    return deduped.length > 0 ? deduped : [defaultLocale];
  }, [defaultLocale, supportedLocales]);
  const alternateLocales = useMemo(
    () => normalizeAlternateLocales((formData.seoMetadata as any)?.alternateLocales),
    [formData.seoMetadata]
  );

  const updateField = useCallback((key: keyof PageFormData, value: any) => {
    setFormData((prev) => ({
      ...prev,
      [key]: value
    }));
  }, []);

  const fetchVersions = useCallback(async () => {
    if (mode !== 'edit' || !normalizedPage?.id) return;
    setVersionsLoading(true);
    try {
      const response = await fetch(`/api/admin/pages/${normalizedPage.id}/versions`);
      if (!response.ok) {
        throw new Error('Failed to load versions');
      }
      const payload = await response.json();
      setVersions(Array.isArray(payload) ? payload : []);
    } catch (fetchError) {
      console.warn('Failed to load page versions', fetchError);
    } finally {
      setVersionsLoading(false);
    }
  }, [mode, normalizedPage?.id]);

  const restoreVersion = useCallback(async (versionId: string) => {
    if (mode !== 'edit' || !normalizedPage?.id) return;
    const confirmed = window.confirm('Restore this saved version? Current editor changes will be replaced.');
    if (!confirmed) return;

    setRestoringVersionId(versionId);
    try {
      const response = await fetch(`/api/admin/pages/${normalizedPage.id}/versions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ versionId, expectedUpdatedAt: base })
      });
      if (!response.ok) {
        const errorPayload = await response.json().catch(() => null);
        throw new Error(errorPayload?.message || 'Failed to restore version');
      }
      toast({
        variant: 'success',
        title: 'Version restored',
        description: 'The restored page has been saved as the latest version.'
      });
      markSaved(formData);
      window.location.reload();
    } catch (restoreError) {
      toast({
        variant: 'destructive',
        title: 'Restore failed',
        description: restoreError instanceof Error ? restoreError.message : 'Please try again.'
      });
    } finally {
      setRestoringVersionId(null);
    }
  }, [base, formData, markSaved, mode, normalizedPage?.id, toast]);

  const setAlternateLocales = useCallback((next: AlternateLocaleRef[]) => {
    const normalized = normalizeAlternateLocales(next);
    updateField('seoMetadata', {
      ...(formData.seoMetadata || {}),
      alternateLocales: normalized.length > 0 ? normalized : undefined
    });
  }, [formData.seoMetadata, updateField]);

  const updateSection = useCallback((index: number, content: Record<string, any>) => {
    setFormData((prev) => {
      const next = [...prev.sections];
      next[index] = { ...next[index], content };
      return { ...prev, sections: next };
    });
  }, []);

  const addSection = () => {
    setFormData((prev) => {
      const next = [
        ...prev.sections,
        createDefaultSection(sectionType, prev.sections.length)
      ];
      return { ...prev, sections: next };
    });
  };

  const insertSection = (index: number, section: SectionDefinition) => {
    setFormData((prev) => {
      const next = [...prev.sections];
      next.splice(index, 0, section);
      return { ...prev, sections: next.map((item, orderIndex) => ({ ...item, orderIndex })) };
    });
  };

  const removeSection = (index: number) => {
    setRemoved({ section: formData.sections[index], index });
    setFormData((prev) => {
      const next = prev.sections.filter((_, idx) => idx !== index);
      return { ...prev, sections: next.map((section, idx) => ({ ...section, orderIndex: idx })) };
    });
  };

  const moveSection = (index: number, direction: -1 | 1) => {
    setFormData((prev) => {
      const next = [...prev.sections];
      const targetIndex = index + direction;
      if (targetIndex < 0 || targetIndex >= next.length) return prev;
      const [item] = next.splice(index, 1);
      next.splice(targetIndex, 0, item);
      return { ...prev, sections: next.map((section, idx) => ({ ...section, orderIndex: idx })) };
    });
  };

  const handleTitleChange = (value: string) => {
    updateField('title', value);
    if (mode === 'create' && !slugDirty) {
      updateField('slug', generateSlug(value));
    }
  };

  const handleSlugChange = (value: string) => {
    setSlugDirty(true);
    updateField('slug', generateSlug(value));
  };

  useEffect(() => {
    if (localeOptions.includes(formData.locale)) return;
    updateField('locale', localeOptions[0]);
  }, [formData.locale, localeOptions, updateField]);

  useEffect(() => {
    void fetchVersions();
  }, [fetchVersions]);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      if (!formData.title.trim() || !formData.slug.trim() || !formData.locale.trim()) {
        throw new Error('Title, slug, and locale are required.');
      }

      const normalizedAlternateLocales = normalizeAlternateLocales((formData.seoMetadata as any)?.alternateLocales)
        .filter((entry) => entry.locale !== formData.locale.trim().toLowerCase());
      const seoMetadataToPersist: SEOMetadata = {
        ...(formData.seoMetadata || {}),
        alternateLocales: normalizedAlternateLocales.length > 0 ? normalizedAlternateLocales : undefined
      };

      const payload = {
        title: formData.title.trim(),
        slug: formData.slug.trim(),
        locale: formData.locale.trim(),
        status: formData.status,
        template: formData.template,
        blocks: formData.blocks,
        contentHtml,
        expectedUpdatedAt: mode === 'edit' ? base : undefined,
        excerpt: formData.excerpt,
        authorId: formData.authorId,
        seoMetadata: seoMetadataToPersist,
        sections: formData.sections.map((section, index) => ({
          id: section.id,
          type: section.type,
          content: section.content,
          orderIndex: index
        }))
      };

      const response = await fetch(
        mode === 'edit' && page ? `/api/admin/pages/${page.id}` : '/api/admin/pages',
        {
          method: mode === 'edit' ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        }
      );

      if (!response.ok) {
        const errorPayload = await response.json().catch(() => null);
        throw new Error(errorPayload?.message || 'Failed to save page');
      }

      const saved = await response.json();
      const next = {
        ...formData,
        sections: formData.sections.map((section, index) => ({
          ...section, id: saved.sections?.[index]?.id ?? section.id
        }))
      };
      setFormData(next);
      markSaved(next, saved.updatedAt);
      if (formData.blocks.blocks.length) setLegacyHtml(undefined);
      setRemoved(null);
      toast({
        variant: 'success',
        title: mode === 'edit' ? 'Page updated' : 'Page created',
        description: `${saved.title} is saved.`
      });
      void fetchVersions();

      if (mode === 'create' && saved?.id) {
        window.location.href = `/admin/pages/edit/${saved.id}`;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to save page';
      setError(message);
      toast({
        variant: 'destructive',
        title: 'Save failed',
        description: message
      });
    } finally {
      setSaving(false);
    }
  };

  if (draft.prompt) return draft.prompt;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]" inert={saving || Boolean(restoringVersionId)}>
      <div className="space-y-6">
        {error && (
          <div className="rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {error}
          </div>
        )}

        <div className="card p-6 space-y-4">
          <div>
            <label className="block text-sm font-medium text-foreground" htmlFor="page-title">
              Title
            </label>
            <input
              id="page-title"
              type="text"
              className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"
              value={formData.title}
              onChange={(e) => handleTitleChange(e.target.value)}
              placeholder="Page title"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-foreground" htmlFor="page-slug">
              Slug
            </label>
            <input
              id="page-slug"
              type="text"
              className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"
              value={formData.slug}
              onChange={(e) => handleSlugChange(e.target.value)}
              placeholder="page-slug"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-foreground" htmlFor="page-locale">
              Locale
            </label>
            <select
              id="page-locale"
              className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"
              value={formData.locale}
              onChange={(e) => updateField('locale', e.target.value)}
            >
              {localeOptions.map((locale) => (
                <option key={locale} value={locale}>
                  {locale}
                </option>
              ))}
            </select>
          </div>

          {(alternateLocales.length > 0 || localeOptions.length > 1) && (
            <div className="rounded-md border border-border/70 bg-muted/20 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Localized Versions</p>
              {variantSource && (
                <p className="mt-2 text-xs text-muted-foreground">
                  This draft was seeded from the <span className="font-medium text-foreground">{variantSource.locale}</span> version
                  {' '}<a className="font-medium text-foreground underline underline-offset-2" href={`/admin/pages/edit/${variantSource.id}`}>{variantSource.title}</a>.
                </p>
              )}
              {localizedVersions.length > 0 ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  This page also has version{localizedVersions.length === 1 ? '' : 's'} in{' '}
                  {localizedVersions.map((version, index) => (
                    <React.Fragment key={version.id}>
                      {index > 0 ? ', ' : ''}
                      <a className="font-medium text-foreground underline underline-offset-2" href={`/admin/pages/edit/${version.id}`}>
                        {version.locale}
                      </a>
                    </React.Fragment>
                  ))}
                  .
                </p>
              ) : (
                <p className="mt-2 text-xs text-muted-foreground">No linked localized versions found yet.</p>
              )}
              {missingLocaleVariants.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {missingLocaleVariants.map((variant) => (
                    <a key={variant.locale} href={variant.href} className="btn btn-outline btn-sm">
                      Create {variant.locale} variant
                    </a>
                  ))}
                </div>
              )}
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Localized URL variants</p>
              <div className="mt-2 space-y-2">
                {alternateLocales.length > 0 ? alternateLocales.map((entry, index) => (
                  <div key={`${entry.locale}-${index}`} className="grid gap-2 sm:grid-cols-[140px_1fr_auto]">
                    <select
                      className="rounded-md border border-input px-3 py-2 text-sm"
                      value={entry.locale}
                      onChange={(event) => {
                        const next = [...alternateLocales];
                        next[index] = { ...next[index], locale: event.target.value };
                        setAlternateLocales(next);
                      }}
                    >
                      {localeOptions
                        .filter((locale) => locale !== formData.locale || locale === entry.locale)
                        .map((locale) => (
                          <option key={locale} value={locale}>
                            {locale}
                          </option>
                        ))}
                    </select>
                    <input
                      type="text"
                      className="rounded-md border border-input px-3 py-2 text-sm"
                      placeholder="localized-slug"
                      value={entry.slug}
                      onChange={(event) => {
                        const next = [...alternateLocales];
                        next[index] = { ...next[index], slug: event.target.value };
                        setAlternateLocales(next);
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-outline btn-sm text-destructive"
                      onClick={() => {
                        const next = alternateLocales.filter((_, itemIndex) => itemIndex !== index);
                        setAlternateLocales(next);
                      }}
                    >
                      Remove
                    </button>
                  </div>
                )) : (
                  <p className="text-xs text-muted-foreground">No localized slug variants configured yet.</p>
                )}
              </div>
              {localeOptions.filter((locale) => locale !== formData.locale).length > 0 && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm mt-3"
                  onClick={() => {
                    const preferredLocale = localeOptions.find((locale) => (
                      locale !== formData.locale
                      && !alternateLocales.some((entry) => entry.locale === locale)
                    )) || localeOptions.find((locale) => locale !== formData.locale) || '';
                    if (!preferredLocale) return;
                    setAlternateLocales([
                      ...alternateLocales,
                      { locale: preferredLocale, slug: '' }
                    ]);
                  }}
                >
                  Add locale variant
                </button>
              )}
              <p className="mt-2 text-[11px] text-muted-foreground">
                Use this when a translated page has a different slug, so canonical and hreflang links stay correct.
              </p>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-foreground" htmlFor="page-template">
              Template
            </label>
            <select
              id="page-template"
              className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"
              value={formData.template}
              onChange={(e) => updateField('template', e.target.value as PageTemplate)}
            >
              {TEMPLATE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <p className="mt-2 text-xs text-muted-foreground">
              {TEMPLATE_OPTIONS.find((option) => option.value === formData.template)?.description}
            </p>
          </div>
        </div>

        {formData.template === 'default' ? (
          <div className="card p-6 space-y-4">
            <h2 className="text-base font-semibold">Content</h2>
            <EditorJSEditor data={formData.blocks} onChange={(data) => updateField('blocks', data)} />
          </div>
        ) : (
          <div className="card p-6 space-y-6">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-semibold">Page Sections</h2>
                <p className="text-xs text-muted-foreground">
                  Build the layout using reusable sections.
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <select
                  aria-label="Section type"
                  value={sectionType}
                  onChange={(e) => setSectionType(e.target.value as SectionType)}
                  className="rounded-md border border-input px-3 py-2 text-sm"
                >
                  {SECTION_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn btn-outline" onClick={addSection}>
                  Add section
                </button>
              </div>
            </div>

            <div className="space-y-4">
              {removed && (
                <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted p-3 text-sm">
                  Section removed.
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => {
                    insertSection(removed.index, removed.section);
                    setRemoved(null);
                  }}>Undo removal</button>
                </div>
              )}
              {formData.sections.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  Add a section to start building this page.
                </p>
              )}

              {formData.sections.map((section, index) => (
                <div key={section.id ?? `${section.type}-${index}`} className="rounded-2xl border border-border p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">
                        {SECTION_OPTIONS.find((option) => option.value === section.type)?.label}
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        {SECTION_OPTIONS.find((option) => option.value === section.type)?.description}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => insertSection(index + 1, {
                        type: section.type, content: structuredClone(section.content), orderIndex: index + 1
                      })}>Duplicate</button>
                      <button type="button" className="btn btn-outline btn-sm" aria-label={`Move section ${index + 1} up`} disabled={index === 0} onClick={() => moveSection(index, -1)}>
                        ↑
                      </button>
                      <button type="button" className="btn btn-outline btn-sm" aria-label={`Move section ${index + 1} down`} disabled={index === formData.sections.length - 1} onClick={() => moveSection(index, 1)}>
                        ↓
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm text-destructive"
                        onClick={() => removeSection(index)}
                      >
                        Remove
                      </button>
                    </div>
                  </div>

                  {section.type === 'hero' && (
                    <div className="grid gap-4 md:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold uppercase text-muted-foreground">Label</label>
                        <input
                          type="text"
                          className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"
                          value={section.content.label || ''}
                          onChange={(e) => updateSection(index, { ...section.content, label: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold uppercase text-muted-foreground">Heading</label>
                        <input
                          type="text"
                          className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"
                          value={section.content.heading || ''}
                          onChange={(e) => updateSection(index, { ...section.content, heading: e.target.value })}
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-xs font-semibold uppercase text-muted-foreground">Subheading</label>
                        <textarea
                          rows={3}
                          className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"
                          value={section.content.subheading || ''}
                          onChange={(e) => updateSection(index, { ...section.content, subheading: e.target.value })}
                        />
                      </div>
                      <div>
                        <SectionMediaField field="imageUrl" label="Hero image URL" content={section.content}
                          onChange={(content) => updateSection(index, content)} />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold uppercase text-muted-foreground">Hero image alt</label>
                        <input
                          aria-label="Hero image alt" type="text"
                          className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"
                          placeholder="Describe the image"
                          value={section.content.imageAlt || ''}
                          onChange={(e) => updateSection(index, { ...section.content, imageAlt: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold uppercase text-muted-foreground">Primary CTA</label>
                        <input
                          type="text"
                          className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"
                          placeholder="Label"
                          value={section.content.primaryCtaLabel || ''}
                          onChange={(e) => updateSection(index, { ...section.content, primaryCtaLabel: e.target.value })}
                        />
                        <input
                          type="text"
                          className="mt-2 w-full rounded-md border border-input px-3 py-2 text-sm"
                          placeholder="URL"
                          value={section.content.primaryCtaHref || ''}
                          onChange={(e) => updateSection(index, { ...section.content, primaryCtaHref: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold uppercase text-muted-foreground">Secondary CTA</label>
                        <input
                          type="text"
                          className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"
                          placeholder="Label"
                          value={section.content.secondaryCtaLabel || ''}
                          onChange={(e) => updateSection(index, { ...section.content, secondaryCtaLabel: e.target.value })}
                        />
                        <input
                          type="text"
                          className="mt-2 w-full rounded-md border border-input px-3 py-2 text-sm"
                          placeholder="URL"
                          value={section.content.secondaryCtaHref || ''}
                          onChange={(e) => updateSection(index, { ...section.content, secondaryCtaHref: e.target.value })}
                        />
                      </div>
                    </div>
                  )}

                  {section.type === 'info_blocks' && (
                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold uppercase text-muted-foreground">Heading</label>
                        <input
                          type="text"
                          className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"
                          value={section.content.heading || ''}
                          onChange={(e) => updateSection(index, { ...section.content, heading: e.target.value })}
                        />
                      </div>
                      <div className="space-y-3">
                        {(section.content.items || []).map((item: any, itemIndex: number) => (
                          <div key={itemIndex} className="rounded-lg border border-border/60 p-3">
                            <input
                              type="text"
                              className="w-full rounded-md border border-input px-3 py-2 text-sm"
                              placeholder="Title"
                              value={item.title || ''}
                              onChange={(e) => {
                                const items = [...(section.content.items || [])];
                                items[itemIndex] = { ...items[itemIndex], title: e.target.value };
                                updateSection(index, { ...section.content, items });
                              }}
                            />
                            <textarea
                              rows={2}
                              className="mt-2 w-full rounded-md border border-input px-3 py-2 text-sm"
                              placeholder="Description"
                              value={item.description || ''}
                              onChange={(e) => {
                                const items = [...(section.content.items || [])];
                                items[itemIndex] = { ...items[itemIndex], description: e.target.value };
                                updateSection(index, { ...section.content, items });
                              }}
                            />
                            <button
                              type="button"
                              className="mt-2 text-xs text-destructive"
                              onClick={() => {
                                const items = [...(section.content.items || [])].filter((_: any, idx: number) => idx !== itemIndex);
                                updateSection(index, { ...section.content, items });
                              }}
                            >
                              Remove item
                            </button>
                          </div>
                        ))}
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => {
                            const items = [...(section.content.items || [])];
                            items.push({ title: '', description: '' });
                            updateSection(index, { ...section.content, items });
                          }}
                        >
                          Add block
                        </button>
                      </div>
                    </div>
                  )}

                  {section.type === 'feature_grid' && (
                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold uppercase text-muted-foreground">Heading</label>
                        <input
                          type="text"
                          className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"
                          value={section.content.heading || ''}
                          onChange={(e) => updateSection(index, { ...section.content, heading: e.target.value })}
                        />
                      </div>
                      <div className="space-y-3">
                        {(section.content.items || []).map((item: any, itemIndex: number) => (
                          <div key={itemIndex} className="rounded-lg border border-border/60 p-3">
                            <input
                              type="text"
                              className="w-full rounded-md border border-input px-3 py-2 text-sm"
                              placeholder="Title"
                              value={item.title || ''}
                              onChange={(e) => {
                                const items = [...(section.content.items || [])];
                                items[itemIndex] = { ...items[itemIndex], title: e.target.value };
                                updateSection(index, { ...section.content, items });
                              }}
                            />
                            <textarea
                              rows={2}
                              className="mt-2 w-full rounded-md border border-input px-3 py-2 text-sm"
                              placeholder="Description"
                              value={item.description || ''}
                              onChange={(e) => {
                                const items = [...(section.content.items || [])];
                                items[itemIndex] = { ...items[itemIndex], description: e.target.value };
                                updateSection(index, { ...section.content, items });
                              }}
                            />
                            <input
                              type="text"
                              className="mt-2 w-full rounded-md border border-input px-3 py-2 text-sm"
                              placeholder="Badge"
                              value={item.badge || ''}
                              onChange={(e) => {
                                const items = [...(section.content.items || [])];
                                items[itemIndex] = { ...items[itemIndex], badge: e.target.value };
                                updateSection(index, { ...section.content, items });
                              }}
                            />
                            <button
                              type="button"
                              className="mt-2 text-xs text-destructive"
                              onClick={() => {
                                const items = [...(section.content.items || [])].filter((_: any, idx: number) => idx !== itemIndex);
                                updateSection(index, { ...section.content, items });
                              }}
                            >
                              Remove item
                            </button>
                          </div>
                        ))}
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => {
                            const items = [...(section.content.items || [])];
                            items.push({ title: '', description: '', badge: '' });
                            updateSection(index, { ...section.content, items });
                          }}
                        >
                          Add feature
                        </button>
                      </div>
                    </div>
                  )}

                  {section.type === 'cta' && (
                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold uppercase text-muted-foreground">Heading</label>
                        <input
                          type="text"
                          className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"
                          value={section.content.heading || ''}
                          onChange={(e) => updateSection(index, { ...section.content, heading: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold uppercase text-muted-foreground">Body</label>
                        <textarea
                          rows={3}
                          className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"
                          value={section.content.body || ''}
                          onChange={(e) => updateSection(index, { ...section.content, body: e.target.value })}
                        />
                      </div>
                      <div className="grid gap-2 md:grid-cols-2">
                        <input
                          type="text"
                          className="rounded-md border border-input px-3 py-2 text-sm"
                          placeholder="CTA label"
                          value={section.content.ctaLabel || ''}
                          onChange={(e) => updateSection(index, { ...section.content, ctaLabel: e.target.value })}
                        />
                        <input
                          type="text"
                          className="rounded-md border border-input px-3 py-2 text-sm"
                          placeholder="CTA URL"
                          value={section.content.ctaHref || ''}
                          onChange={(e) => updateSection(index, { ...section.content, ctaHref: e.target.value })}
                        />
                      </div>
                    </div>
                  )}

                  {section.type === 'rich_text' && (
                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold uppercase text-muted-foreground">Heading</label>
                        <input
                          type="text"
                          className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"
                          value={section.content.heading || ''}
                          onChange={(e) => updateSection(index, { ...section.content, heading: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold uppercase text-muted-foreground">Body (HTML)</label>
                        <textarea
                          rows={8}
                          className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm font-mono"
                          placeholder="<p>Add text content</p>"
                          value={section.content.bodyHtml || ''}
                          onChange={(e) => updateSection(index, { ...section.content, bodyHtml: e.target.value })}
                        />
                        <p className="mt-2 text-xs text-muted-foreground">
                          Safe HTML only. Scripts and unsafe embeds are stripped at render time.
                        </p>
                      </div>
                    </div>
                  )}

                  {section.type === 'image' && (
                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold uppercase text-muted-foreground">Heading</label>
                        <input
                          type="text"
                          className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"
                          value={section.content.heading || ''}
                          onChange={(e) => updateSection(index, { ...section.content, heading: e.target.value })}
                        />
                      </div>
                      <div className="grid gap-3 md:grid-cols-2">
                        <div className="md:col-span-2">
                          <SectionMediaField field="imageUrl" label="Image URL" content={section.content}
                            onChange={(content) => updateSection(index, content)} />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold uppercase text-muted-foreground">Alt text</label>
                          <input
                            aria-label="Alt text" type="text"
                            className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"
                            value={section.content.imageAlt || ''}
                            onChange={(e) => updateSection(index, { ...section.content, imageAlt: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold uppercase text-muted-foreground">Link URL (optional)</label>
                          <input
                            type="text"
                            className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"
                            value={section.content.linkHref || ''}
                            onChange={(e) => updateSection(index, { ...section.content, linkHref: e.target.value })}
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold uppercase text-muted-foreground">Caption</label>
                        <textarea
                          rows={2}
                          className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"
                          value={section.content.caption || ''}
                          onChange={(e) => updateSection(index, { ...section.content, caption: e.target.value })}
                        />
                      </div>
                    </div>
                  )}

                  {section.type === 'video' && (
                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold uppercase text-muted-foreground">Heading</label>
                        <input
                          type="text"
                          className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"
                          value={section.content.heading || ''}
                          onChange={(e) => updateSection(index, { ...section.content, heading: e.target.value })}
                        />
                      </div>
                      <div className="grid gap-3 md:grid-cols-2">
                        <div>
                          <label className="block text-xs font-semibold uppercase text-muted-foreground">Source type</label>
                          <select
                            className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"
                            value={section.content.sourceType || 'embed'}
                            onChange={(e) => updateSection(index, { ...section.content, sourceType: e.target.value })}
                          >
                            <option value="embed">Embed (YouTube/Vimeo)</option>
                            <option value="file">Video file URL</option>
                          </select>
                        </div>
                        <div>
                          <SectionMediaField field="posterUrl" label="Poster URL (optional)" content={section.content}
                            onChange={(content) => updateSection(index, content)} />
                        </div>
                        <div className="md:col-span-2">
                          <SectionMediaField field="sourceUrl" label="Source URL" content={section.content}
                            onChange={(content) => updateSection(index, content)} />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold uppercase text-muted-foreground">Caption</label>
                        <textarea
                          rows={2}
                          className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"
                          value={section.content.caption || ''}
                          onChange={(e) => updateSection(index, { ...section.content, caption: e.target.value })}
                        />
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="card p-6 space-y-4">
          <h2 className="text-base font-semibold">SEO Metadata</h2>
          <SEOMetadataEditor
            metadata={formData.seoMetadata}
            onChange={(metadata) => updateField('seoMetadata', metadata)}
            postTitle={formData.title}
            postExcerpt={formData.excerpt}
            postContent=""
            previewPath={buildLocalizedPagePath(formData.slug || 'page-slug', {
              basePath: articleBasePath, localePrefix: formData.locale || defaultLocale
            })}
          />
        </div>
      </div>

      <div className="space-y-4">
        <div className="card p-4 space-y-4">
          <div>
            <label htmlFor="page-status" className="block text-sm font-medium text-foreground">Status</label>
            <select
              id="page-status"
              className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"
              value={formData.status}
              onChange={(e) => updateField('status', e.target.value as PageStatus)}
            >
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="archived">Archived</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-foreground">Author</label>
            <select
              className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"
              value={formData.authorId || ''}
              onChange={(e) => updateField('authorId', e.target.value)}
            >
              {authors.map((author) => (
                <option key={author.id} value={author.id}>
                  {author.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-foreground">Excerpt</label>
            <textarea
              rows={3}
              className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"
              value={formData.excerpt}
              onChange={(e) => updateField('excerpt', e.target.value)}
              placeholder="Short summary for listings"
            />
          </div>

          <DraftPreview kind="page" payload={{ ...formData, id: mode === 'edit' ? page?.id : undefined, contentHtml }} />
          <button type="button" className="btn btn-primary w-full" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving...' : mode === 'edit' ? 'Save changes' : 'Create page'}
          </button>
          {draft.status}
        </div>

        {mode === 'edit' && (
          <div className="card p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold">Version History</h2>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => void fetchVersions()} disabled={versionsLoading}>
                Refresh
              </button>
            </div>
            {versionsLoading ? (
              <p className="text-sm text-muted-foreground">Loading versions...</p>
            ) : versions.length === 0 ? (
              <p className="text-sm text-muted-foreground">No saved versions yet.</p>
            ) : (
              <div className="space-y-3">
                {versions.slice(0, 8).map((version, index) => {
                  const createdAt = new Date(version.createdAt);
                  const isLatest = index === 0;
                  return (
                    <div key={version.id} className="rounded-md border border-border/70 p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium">
                            v{version.versionNumber}{isLatest ? ' · current' : ''}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {Number.isNaN(createdAt.getTime()) ? 'Unknown time' : createdAt.toLocaleString()}
                          </p>
                          {version.createdBy?.name && (
                            <p className="text-xs text-muted-foreground">By {version.createdBy.name}</p>
                          )}
                        </div>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={isLatest || restoringVersionId === version.id}
                          onClick={() => void restoreVersion(version.id)}
                        >
                          {restoringVersionId === version.id ? 'Restoring...' : 'Restore'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
