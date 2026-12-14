import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { createDefaultSection, SECTION_OPTIONS, type SectionDefinition } from './sectionModel';
import './section-library.css';

type Props = {
  onInsert: (items: SectionDefinition[]) => void;
  onCancel?: () => void;
};

type SectionType = SectionDefinition['type'];
type Composition = {
  name: string;
  description: string;
  sections: Pick<SectionDefinition, 'type' | 'content'>[];
};

// These are ordinary editable sections. Only their values travel with a page.
const compositions: Composition[] = [
  {
    name: 'Journal',
    description: 'A quiet introduction and a live magazine of recent articles.',
    sections: [
      { type: 'hero', content: {
        label: 'Journal', heading: 'Field notes', layout: 'centered', motion: 'still',
        subheading: 'Sketches, experiments and stories from the studio.',
        design: { align: 'center', spacing: 'compact', typography: 'editorial' }
      } },
      { type: 'article_feed', content: {
        heading: 'Latest stories', layout: 'magazine', count: 3, showImages: true, showExcerpt: true
      } }
    ]
  },
  {
    name: 'Launch',
    description: 'A cinematic cover with orbital motion and a row of features.',
    sections: [
      { type: 'hero', content: {
        label: 'New edition', heading: 'A guide to the night sky', layout: 'cinematic', motion: 'orbit',
        subheading: 'Find the planets and follow the seasons with a pocket guide to stargazing.',
        imageUrl: '/images/adastro.webp', imageAlt: 'AdAstro space illustration',
        imageWidth: 1774, imageHeight: 887
      } },
      { type: 'feature_grid', content: {
        heading: 'Inside the guide', treatment: 'cards', columns: 3,
        items: [
          { title: 'Sky maps', description: 'Trace the constellations you can see this month.' },
          { title: 'Planet finder', description: 'Learn where to look for each planet after sunset.' },
          { title: 'Observation log', description: 'Keep a record of what you see and where you saw it.' }
        ]
      } }
    ]
  },
  {
    name: 'Profile',
    description: 'A split introduction, a short story and numbered highlights.',
    sections: [
      { type: 'hero', content: {
        label: 'About us', heading: 'A studio for curious minds', layout: 'split', motion: 'still',
        subheading: 'We use illustration to bring the night sky a little closer.',
        imageUrl: '/images/article_image_02.webp', imageAlt: 'A flying saucer weaving between planets',
        imageWidth: 1200, imageHeight: 630, focalPoint: 68, focalPointY: 50,
        design: { surface: 'tint' }
      } },
      { type: 'rich_text', content: {
        heading: 'Our first sky map',
        bodyHtml: '<p>It began with a pencil sketch of the stars above our studio. That drawing grew into a series of maps for anyone who likes to look up.</p>'
      } },
      { type: 'info_blocks', content: {
        heading: 'What we make', treatment: 'numbered', columns: 2,
        items: [
          { title: 'Illustrated guides', description: 'Field books and maps for nights outdoors.' },
          { title: 'Exhibitions', description: 'Large-scale prints that turn a gallery into an observatory.' }
        ]
      } }
    ]
  }
];

// A small diagram of the rendered layout, drawn using the current palette.
const accent = 'hsl(var(--primary))';
const paper = 'hsl(var(--surface-1))';

function Landscape() {
  return <>
    <rect width="100" height="48" rx="3" fill={accent} opacity=".13" />
    <circle cx="68" cy="16" r="8" fill="hsl(var(--accent))" />
    <path d="M0 33 27 11 54 32 77 20 100 35V48H0Z" fill={accent} opacity=".5" />
    <path d="M0 45 20 32 46 39 78 26 100 38V48H0Z" fill={accent} />
  </>;
}

function Diagram({ type }: { type: SectionType }) {
  switch (type) {
    case 'hero':
      return <>
        <path d="M40 11h40v3H40z" fill={accent}/>
        <path d="M20 19h80v6H20zM33 28h54v5H33z" />
        <path d="M26 38h68v2H26z" opacity=".4" />
        <rect x="46" y="46" width="28" height="8" rx="4" fill={accent} />
      </>;
    case 'info_blocks':
      return <>
        <path d="M9 10h49v5H9z" />
        {[9, 45, 81].map(x => <g key={x} transform={'translate(' + x + ' 24)'}>
          <circle cx="4" cy="3" r="4" fill={accent} />
          <path d="M0 12h24v4H0z" />
          <path d="M0 20h30v2H0zM0 25h20v2H0z" opacity=".35" />
        </g>)}
      </>;
    case 'feature_grid':
      return <>
        {[9, 45, 81].map((x, i) => <g key={x} transform={'translate(' + x + ' 11)'}>
          <rect width="30" height="42" rx="3" fill={accent} opacity=".12" />
          <path d={['M10 6 16 12 10 18 4 12Z', 'M5 7h11v11H5z', 'M4 18 10 6 16 18Z'][i]} fill={accent} />
          <path d="M5 23h16v4H5z" />
          <path d="M5 31h20v2H5zM5 35h14v2H5z" opacity=".35" />
        </g>)}
      </>;
    case 'article_feed':
      return <>
        <g transform="translate(8 7) scale(.55 .66)"><Landscape /></g>
        <path d="M69 9h16v3H69z" fill={accent} />
        <path d="M69 16h42v5H69zM69 24h30v5H69z" />
        <path d="M69 34h40v2H69zM8 43h104v1H8z" opacity=".4" />
        {[8, 62].map(x => <g key={x} transform={'translate(' + x + ' 48)'}>
          <rect width="13" height="10" rx="1" fill={accent} opacity=".5" />
          <path d="M17 1h31v3H17zM17 7h21v2H17z" />
        </g>)}
      </>;
    case 'rich_text':
      return <>
        <path d="M11 13h38v6H11zM11 22h28v6H11z" />
        <path d="M11 34h13v2H11z" fill={accent} />
        <path d="M57 14h52m-52 6h52m-52 6h46m-46 10h52m-52 6h52m-52 6h31" stroke="currentColor" strokeWidth="2.5" opacity=".5" />
      </>;
    case 'image':
    case 'video':
      return <>
        <g transform="translate(10 8)"><Landscape /></g>
        {type === 'video' && <>
          <rect x="10" y="8" width="100" height="48" rx="3" opacity=".52" />
          <circle cx="60" cy="32" r="12" fill={paper} />
          <path d="M57 26 66 32 57 38Z" />
        </>}
      </>;
    case 'cta':
      return <>
        <rect x="8" y="10" width="104" height="44" rx="4" />
        <path d="M31 20h58v5H31zM39 29h42v2H39z" fill={paper} />
        <rect x="45" y="37" width="30" height="8" rx="4" fill="hsl(var(--accent))" />
      </>;
  }
}

export function SectionThumbnail({ type, className = '' }: { type: SectionType; className?: string }) {
  return (
    <svg className={'ve-diagram ' + className} viewBox="0 0 120 64" fill="currentColor" aria-hidden="true">
      <Diagram type={type} />
    </svg>
  );
}

function CompositionPreview({ sections }: Pick<Composition, 'sections'>) {
  const layout = sections[0].content.layout;
  return (
    <svg className="ve-diagram" viewBox="0 0 120 108" aria-hidden="true">
      {layout === 'centered' && <>
        <path d="M47 8h26v3H47z" fill={accent} />
        <path d="M24 16h72v8H24z" />
        <path d="M32 30h56v2H32zM8 42h104v1H8z" opacity=".4" />
      </>}
      {layout === 'cinematic' && <>
        <rect width="120" height="50" />
        <circle cx="91" cy="24" r="16" fill="hsl(var(--accent))" />
        <ellipse cx="91" cy="24" rx="25" ry="7" fill="none" stroke={paper} transform="rotate(-30 91 24)" />
        <path d="M9 13h45v5H9zM9 21h30v5H9zM9 32h45v2H9zM9 36h34v2H9z" fill={paper} />
      </>}
      {layout === 'split' && <>
        <rect width="120" height="44" fill={accent} opacity=".1" />
        <g transform="translate(62 6) scale(.5 .67)"><Landscape /></g>
        <path d="M9 12h45v5H9zM9 20h29v5H9zM9 30h38v2H9z" />
      </>}
      {sections.slice(1).map(({ type }, i, parts) => (
        <g key={type} transform={'translate(0 ' + (44 + i * 64 / parts.length) + ') scale(1 ' + 1 / parts.length + ')'}>
          <Diagram type={type} />
        </g>
      ))}
    </svg>
  );
}

export function SectionLibrary({ onInsert, onCancel }: Props) {
  const [grouped, setGrouped] = useState(false);
  return (
    <div className="ve-library" onKeyDown={event => {
      if (event.key === 'Escape' && onCancel) {
        event.preventDefault();
        onCancel();
      }
    }}>
      <div className="ve-library-heading">
        <h2>{onCancel ? 'Insert after selection' : 'Add a section'}</h2>
        {onCancel && <button type="button" onClick={onCancel}>Cancel</button>}
      </div>
      <div className="ve-segment" role="group" aria-label="Library view">
        <button type="button" aria-pressed={!grouped} autoFocus={!!onCancel} onClick={() => setGrouped(false)}>Sections</button>
        <button type="button" aria-pressed={grouped} onClick={() => setGrouped(true)}>Compositions</button>
      </div>
      {grouped ? (
        <div className="ve-compositions">
          {compositions.map(({ name, description, sections }) => (
            <button key={name} type="button" onClick={() => onInsert(structuredClone(sections).map((item, orderIndex) => ({ ...item, orderIndex })))}>
              <CompositionPreview sections={sections} />
              <span><strong>{name}</strong><small>{description}</small><span>{sections.length} sections</span></span>
              <Plus aria-hidden="true" />
            </button>
          ))}
        </div>
      ) : (
        <div className="ve-sections">
          {SECTION_OPTIONS.map(({ value, label, description }) => (
            <button key={value} type="button" title={description} onClick={() => onInsert([createDefaultSection(value, 0)])}>
              <SectionThumbnail type={value} />
              <span>{label}</span><Plus aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
