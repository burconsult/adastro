import type { PageSectionType as SectionType } from '../pages/sections';

export type SectionDefinition = {
  id?: string;
  type: SectionType;
  content: Record<string, any>;
  orderIndex: number;
};

export const SECTION_OPTIONS: { value: SectionType; label: string; description: string }[] = [
  { value: 'hero', label: 'Hero + CTA', description: 'Headline, subheading, and primary CTA.' },
  { value: 'info_blocks', label: 'Info blocks', description: 'Short highlights in a grid.' },
  { value: 'feature_grid', label: 'Feature grid', description: 'Detailed features with badges.' },
  { value: 'article_feed', label: 'Latest articles', description: 'Published stories in this page’s language.' },
  { value: 'rich_text', label: 'Rich text', description: 'Long-form text block with sanitized HTML.' },
  { value: 'image', label: 'Image', description: 'Single media image with optional caption and link.' },
  { value: 'video', label: 'Video', description: 'Video embed (YouTube/Vimeo) or direct file URL.' },
  { value: 'cta', label: 'CTA banner', description: 'Final call to action.' }
];

export const createDefaultSection = (type: SectionType, orderIndex: number): SectionDefinition => {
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
    case 'article_feed':
      return {
        type,
        orderIndex,
        content: { heading: 'Latest articles', layout: 'magazine', count: 3, showImages: true, showExcerpt: true }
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
