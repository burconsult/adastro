import React, { useState } from 'react';
import { ClipboardPaste, Copy, RotateCcw } from 'lucide-react';
import type { SectionDefinition as Section } from './sectionModel';

type Content = Section['content'];
type Change = (data: Content, group?: boolean) => void;
const isGrid = (section: Section) => ['info_blocks', 'feature_grid'].includes(section.type);
const family = (section: Section) => isGrid(section) ? 'grid' : section.type;
const heroLayout = (c: Content, home: boolean) => c.layout || (home ? 'cinematic' : c.imageUrl ? 'split' : 'centered');
const heroMotion = (c: Content, home: boolean) => c.motion || (home && heroLayout(c, home) === 'cinematic' ? 'orbit' : 'still');

function styleOf(section: Section, home: boolean) {
  const c = section.content;
  const layout: Content = {};
  if (section.type === 'hero') {
    layout.layout = heroLayout(c, home);
    layout.motion = heroMotion(c, home);
  } else if (section.type === 'article_feed') {
    layout.layout = c.layout || 'magazine';
  } else if (isGrid(section)) {
    layout.columns = c.columns ?? 3;
    layout.treatment = c.treatment || (section.type === 'feature_grid' ? 'cards' : 'numbered');
  }
  return { family: family(section), design: c.design && { ...c.design }, layout };
}

export type SectionStyle = ReturnType<typeof styleOf>;

function applyStyle(section: Section, source: SectionStyle) {
  const next = { ...section.content };
  if (source.design) next.design = { ...source.design };
  else delete next.design;
  // Heroes and feeds both have a layout key, with different accepted values.
  if (source.family === family(section)) Object.assign(next, source.layout);
  return next;
}

const previewPaths: Record<string, string> = {
  split: 'M5 11H33V16H5Z M5 20H28V22H5Z M5 26H22V31H5Z M39 5H67V35H39Z',
  centered: 'M21 4H51V9H21Z M25 12H47V14H25Z M6 18H66V36H6Z',
  cinematic: 'M4 4H68V36H4Z M9 14H39V19H9Z M9 22H31V24H9Z M9 27H21V31H9Z',
  magazine: 'M4 4H37V24H4Z M41 7H68V12H41Z M41 15H62V17H41Z M41 20H58V22H41Z M4 28H14V36H4Z M16 30H34V33H16Z M38 28H48V36H38Z M50 30H68V33H50Z',
  grid: 'M3 7H23V25H3Z M3 28H18V32H3Z M26 7H46V25H26Z M26 28H41V32H26Z M49 7H69V25H49Z M49 28H64V32H49Z',
  list: 'M6 4H19V12H6Z M23 6H65V10H23Z M6 16H19V24H6Z M23 18H55V22H23Z M6 28H19V36H6Z M23 30H63V34H23Z'
};

function FocusPoint({ content: c, change }: { content: Content; change: Change }) {
  const [failed, setFailed] = useState(false);
  const x = c.focalPoint ?? (c.imageUrl === '/images/adastro.webp' ? 68 : 50);
  const y = c.focalPointY ?? c.focalPoint ?? 50;
  const automatic = c.focalPoint == null && c.focalPointY == null;
  const setPoint = (left: number, top: number) =>
    change({ ...c, focalPoint: left, focalPointY: top }, true);

  function point(event: React.PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const percent = (value: number) => Math.min(100, Math.max(0, Math.round(value * 100)));
    setPoint(percent((event.clientX - rect.left) / rect.width), percent((event.clientY - rect.top) / rect.height));
  }
  return <fieldset className="ve-focus">
    <legend>Image focus</legend>
    {!failed && <div className="ve-photo" aria-hidden="true"
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        point(event);
      }}
      onPointerMove={event => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) point(event);
      }}>
      <img src={c.imageUrl} alt="" draggable={false} onError={() => setFailed(true)} referrerPolicy="no-referrer" />
      <i style={{ left: x + '%', top: y + '%' }} />
    </div>}
    <div className="ve-point">
      <label>X<input type="range" min="0" max="100" value={x} aria-label="Image focus"
        aria-description="Horizontal position" aria-valuetext={automatic ? 'Auto' : x + '%'}
        onChange={event => setPoint(Number(event.target.value), y)} /><span>{x}%</span></label>
      <label>Y<input type="range" min="0" max="100" value={y} aria-label="Vertical focus"
        aria-valuetext={automatic ? 'Auto' : y + '%'}
        onChange={event => setPoint(x, Number(event.target.value))} /><span>{y}%</span></label>
    </div>
    <button type="button" className="ve-auto" aria-label="Use automatic focus" disabled={automatic}
      onClick={() => {
        const next = { ...c };
        delete next.focalPoint;
        delete next.focalPointY;
        change(next);
      }}>{automatic ? 'Auto' : 'Reset to auto'}</button>
  </fieldset>;
}

type Props = {
  section: Section;
  home: boolean;
  change: Change;
  copied: SectionStyle | null;
  onCopy: (value: SectionStyle) => void;
};

export function SectionDesign({ section, home, change, copied, onCopy }: Props) {
  const c = section.content;
  const hero = section.type === 'hero';
  const feed = section.type === 'article_feed';
  const layout = heroLayout(c, home);
  const design = c.design ?? {};
  const choose = (name: string, key: string, options: string[], selected: string, nested = true) => (
    <fieldset>
      <legend>{name}</legend>
      <div className={key === 'layout' ? 've-segment ve-layouts' : 've-segment'}>
        {options.map(item => <button key={item} type="button" aria-pressed={selected === item}
          onClick={() => {
            change(nested ? { ...c, design: { ...design, [key]: item } } :
              { ...c, [key]: key === 'columns' ? Number(item) : item });
          }}>
          {key === 'layout' && <svg viewBox="0 0 72 40" aria-hidden="true">
            <path d={previewPaths[item]} fill="currentColor" fillRule="evenodd" />
          </svg>}
          {key === 'surface' && <i className={'ve-swatch ve-' + item} aria-hidden="true" />}
          {item}
        </button>)}
      </div>
    </fieldset>
  );

  return <div className="ve-design">
    {hero && <>
      {choose('Layout', 'layout', ['cinematic', 'split', 'centered'], layout, false)}
      {choose('Motion', 'motion', ['orbit', 'still'], heroMotion(c, home), false)}
      {c.imageUrl && <>
        <FocusPoint key={c.imageUrl} content={c} change={change} />
        {layout === 'cinematic' && c.imageUrl !== '/images/adastro.webp'
          && Number(c.imageWidth) > 0 && Number(c.imageHeight) > 0
          && (Number(c.imageWidth) < 1600 || Number(c.imageHeight) < 800) && (
          <small>This image is {c.imageWidth} × {c.imageHeight} pixels. A wider image of at least 1600 × 800 or a split layout can keep it sharper on large screens.</small>
        )}
      </>}
    </>}
    {feed && choose('Layout', 'layout', ['magazine', 'grid', 'list'], c.layout || 'magazine', false)}
    {isGrid(section) && <>
      {choose('Grid', 'treatment', ['cards', 'lines', 'numbered'], c.treatment || (section.type === 'feature_grid' ? 'cards' : 'numbered'), false)}
      {choose('Columns', 'columns', ['2', '3', '4'], String(c.columns ?? 3), false)}
    </>}
    {choose('Heading scale', 'typography', ['theme', 'editorial'], design.typography ?? 'theme')}
    {choose('Alignment', 'align', ['left', 'center'], design.align ||
      (section.type === 'cta' || (hero && (layout === 'centered' || (layout === 'split' && !c.imageUrl))) ? 'center' : 'left'))}
    {choose('Spacing', 'spacing', ['compact', 'standard', 'generous'], design.spacing || 'standard')}
    {(!hero || layout !== 'cinematic') && choose('Surface', 'surface', ['plain', 'tint', 'ink'], design.surface || 'plain')}
    <div className="ve-style-actions">
      <button type="button" onClick={() => onCopy(styleOf(section, home))}><Copy />Copy style</button>
      <button type="button" disabled={!copied} onClick={() => {
        if (copied) change(applyStyle(section, copied));
      }}><ClipboardPaste />Paste style</button>
      <button type="button" onClick={() => {
        const next = { ...c };
        for (const key of ['design', ...(hero ? ['layout','motion','focalPoint','focalPointY'] : []),
          ...(isGrid(section) ? ['columns','treatment'] : []), ...(feed ? ['layout'] : [])]) delete next[key];
        change(next);
      }}><RotateCcw />Reset design</button>
    </div>
  </div>;
}
