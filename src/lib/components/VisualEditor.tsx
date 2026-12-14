import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, ChevronLeft, Copy, GripVertical, Monitor, Plus, Redo2, Smartphone, Tablet, Trash2, Undo2 } from 'lucide-react';
import { Dialog, DialogContent } from './ui/dialog';
import { VisualCanvas } from './VisualCanvas';
import { PreviewControls, usePreviewDisplay } from './DraftPreview';
import { SECTION_OPTIONS, createDefaultSection, type SectionDefinition } from './sectionModel';
import './visual-editor.css';

type Section = SectionDefinition;
type Content = Section['content'];
type Snapshot = { sections: Section[]; index: number };
type Props = {
  payload: { title: string; status: string; slug: string; [key: string]: unknown };
  sections: Section[];
  renderFields: (section: Section, index: number, update: (index: number, content: Content) => void) => React.ReactNode;
  onChange: (sections: Section[]) => void;
  onClose: () => void;
  onSave: () => Promise<void>;
  saving: boolean;
  savedAt?: string;
  dirty: boolean;
  error: string | null;
};
const devices = { Desktop: Monitor, Tablet, Phone: Smartphone };
const label = (section: Section) => SECTION_OPTIONS.find(option => option.value === section.type)?.label;
const order = (items: Section[]) => items.map((s, orderIndex) => ({ ...s, orderIndex }));

function Design({ section, home, change }: { section: Section; home: boolean; change: (data: Content) => void }) {
  const c = section.content;
  const hero = section.type === 'hero';
  const layout = c.layout || (home ? 'cinematic' : c.imageUrl ? 'split' : 'centered');
  const design = c.design ?? {};
  const focusLabel = c.focalPoint == null ? 'Auto' : c.focalPoint + '%';
  const choose = (name: string, key: string, options: string[], selected: string, nested = true) => (
    <fieldset>
      <legend>{name}</legend>
      <div className="ve-segment">
        {options.map(item => <button key={item} type="button" aria-pressed={selected === item}
          onClick={() => change(nested ? { ...c, design: { ...design, [key]: item } } :
            { ...c, [key]: key === 'columns' ? Number(item) : item })}>{item}</button>)}
      </div>
    </fieldset>
  );
  return <div className="ve-design">
    {hero && <>
      {choose('Layout', 'layout', ['cinematic', 'split', 'centered'], layout, false)}
      {choose('Motion', 'motion', ['orbit', 'still'], c.motion || (home && layout === 'cinematic' ? 'orbit' : 'still'), false)}
      {c.imageUrl && <div>
        <label>Image focus <span className="ve-focus-value" aria-hidden="true">{focusLabel}</span>
          <input type="range" min={0} max={100} value={c.focalPoint ?? 50}
            aria-valuetext={focusLabel}
            onChange={event => change({ ...c, focalPoint: Number(event.target.value) })}/>
        </label>
        {layout === 'cinematic' && c.imageUrl !== '/images/adastro.webp'
          && Number(c.imageWidth) > 0 && Number(c.imageHeight) > 0
          && (Number(c.imageWidth) < 1600 || Number(c.imageHeight) < 800) && (
          <small>This image is {c.imageWidth} × {c.imageHeight} pixels. A wider image of at least 1600 × 800 or a split layout can keep it sharper on large screens.</small>
        )}
        {c.focalPoint != null && <button type="button" onClick={() => {
          const next = { ...c };
          delete next.focalPoint;
          change(next);
        }}>Use automatic focus</button>}
      </div>}
    </>}
    {['info_blocks','feature_grid'].includes(section.type) && <>
      {choose('Grid', 'treatment', ['cards', 'lines', 'numbered'], c.treatment || (section.type === 'feature_grid' ? 'cards' : 'numbered'), false)}
      {choose('Columns', 'columns', ['2', '3', '4'], String(c.columns ?? 3), false)}
    </>}
    {choose('Heading scale', 'typography', ['theme', 'editorial'], design.typography ?? 'theme')}
    {choose('Alignment', 'align', ['left', 'center'], design.align ||
      (section.type === 'cta' || (hero && (layout === 'centered' || (layout === 'split' && !c.imageUrl))) ? 'center' : 'left'))}
    {choose('Spacing', 'spacing', ['compact', 'standard', 'generous'], design.spacing || 'standard')}
    {(!hero || layout !== 'cinematic') && choose('Surface', 'surface', ['plain', 'tint', 'ink'], design.surface || 'plain')}
    <button className="btn btn-outline btn-sm" type="button" onClick={() => {
      const next = { ...c };
      for (const key of ['design', ...(hero ? ['layout','motion','focalPoint'] : []),
        ...(['feature_grid','info_blocks'].includes(section.type) ? ['columns','treatment'] : [])]) delete next[key];
      change(next);
    }}>Reset design</button>
  </div>;
}

export default function VisualEditor({ sections, payload, onChange, onClose, renderFields, saving, savedAt, dirty, onSave, error }: Props) {
  const [active, setActive] = useState(0);
  const [jump, setJump] = useState(0);
  const [tab, setTab] = useState<'Content' | 'Design'>('Design');
  const [size, setSize] = useState<keyof typeof devices>('Desktop');
  const display = usePreviewDisplay();
  const [picker, setPicker] = useState(false);
  const [past, setPast] = useState<Snapshot[]>([]);
  const [future, setFuture] = useState<Snapshot[]>([]);
  const last = useRef({ index: -1, time: 0 });
  const index = Math.min(active, Math.max(sections.length - 1, 0));
  const current = sections[index];
  const drag = useRef<number | null>(null);
  const inspector = useRef<HTMLDivElement>(null);
  const title = payload.title || 'Untitled page';
  const save = payload.status === 'published' ? 'Update live page' : payload.id ? 'Save changes' : 'Create page';

  useEffect(() => {
    const scroll = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = scroll; };
  }, []);
  useEffect(() => {
    setPast([]); setFuture([]); last.current.time = 0;
  }, [savedAt]);
  useEffect(() => { if (inspector.current) inspector.current.scrollTop = 0; }, [index, tab, picker]);

  function select(i: number, scroll = true) {
    setActive(Math.max(i, 0));
    setPicker(false);
    if (scroll) setJump(n => n + 1);
  }
  function commit(items: Section[], i: number, group = false) {
    const now = Date.now();
    if (!group || last.current.index !== i || now - last.current.time > 600) {
      setPast(prev => [...prev.slice(-39), { sections, index }]);
    }
    last.current = { index: i, time: group ? now : 0 };
    setFuture([]);
    onChange(items);
    select(i, !group);
  }
  function travel(redo: boolean) {
    const source = redo ? future : past;
    const snapshot = source.at(-1);
    if (!snapshot) return;
    (redo ? setFuture : setPast)(source.slice(0, -1));
    (redo ? setPast : setFuture)(prev => [...prev, { sections, index }]);
    last.current.time = 0;
    onChange(snapshot.sections);
    select(snapshot.index);
  }
  function move(from: number, to: number) {
    if (from === to || !sections[from] || !sections[to]) return;
    const items = [...sections];
    items.splice(to, 0, ...items.splice(from, 1));
    commit(order(items), to);
  }
  function insert(item: Section) {
    const position = current ? index + 1 : 0;
    const next = [...sections];
    next.splice(position, 0, item);
    commit(order(next), position);
    setTab('Content');
  }
  function update(i: number, content: Content, group = true) {
    commit(sections.map((section, pos) => pos === i ? { ...section, content } : section), i, group);
  }
  const controls = <div className="ve-tools">
    <button type="button" title="Move up" aria-label="Move up" disabled={!index} onClick={() => move(index,index-1)}><ArrowUp /></button>
    <button type="button" title="Move down" aria-label="Move down" disabled={index === sections.length-1} onClick={() => move(index,index+1)}><ArrowDown /></button>
    <button type="button" title="Duplicate section" aria-label="Duplicate section" onClick={() => insert({
      type: current.type, orderIndex: index+1, content: structuredClone(current.content)
    })}><Copy /></button>
    <button type="button" title="Remove section" aria-label="Remove section" onClick={() => {
      const next = order(sections.filter((_, i) => i !== index));
      commit(next, Math.min(index, next.length - 1));
    }}><Trash2 /></button>
  </div>;
  const close = () => { if (!saving) onClose(); };
  const add = <button type="button" className="ve-add" onClick={() => setPicker(true)}><Plus /> Add section</button>;
  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent aria-label="Visual editor" className="ve-shell">
      <div className="ve-workspace" inert={saving}>
        <div className="ve-toolbar">
          <button type="button" onClick={close} className="ve-exit" title="Back to page settings"><ChevronLeft/> Page</button>
          <div className="ve-name"><strong>{title}</strong><small>{dirty ? 'Unsaved changes' : 'No changes'}</small></div>
          <div className="ve-segment ve-devices" role="group" aria-label="Canvas display">
            {(Object.keys(devices) as (keyof typeof devices)[]).map(device => {
              const Icon = devices[device];
              return <button type="button" aria-label={device} title={device} key={device} aria-pressed={size === device} onClick={() => setSize(device)}><Icon /></button>;
            })}
            <PreviewControls {...display} />
          </div>
          <div className="ve-tools">
            <button type="button" title="Undo" aria-label="Undo" disabled={!past.length} onClick={() => travel(false)}><Undo2 /></button>
            <button type="button" title="Redo" aria-label="Redo" disabled={!future.length} onClick={() => travel(true)}><Redo2 /></button>
          </div>
          <button type="button" className="btn btn-primary ve-save" disabled={!dirty && !!payload.id} onClick={onSave}><Check />{saving ? 'Saving…' : save}</button>
        </div>
        <div className="ve-body">
          <aside className="ve-layers">
            <h2>Sections <small>{sections.length}</small></h2>
            {sections.map((section,i) => <button key={section.id || i} type="button" draggable
              aria-pressed={i === index && !picker} onClick={() => select(i)}
              onDragStart={e => { drag.current = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); }}
              onDragOver={e => e.preventDefault()} onDragEnd={() => { drag.current = null; }}
              onDrop={e => { e.preventDefault(); if (drag.current !== null) move(drag.current,i); drag.current = null; }}>
              <GripVertical /><span><strong>{label(section)}</strong><small>{section.content.heading || section.content.caption || 'Section ' + (i+1)}</small></span>
            </button>)}
            {add}
          </aside>
          <div className="ve-stage">
            {error && <p className="ve-alert" role="alert">{error}</p>}
            <VisualCanvas display={display} body={JSON.stringify({ kind:'page', payload })} size={size} active={index} jump={jump}
              onPick={i => select(i, false)} onClose={close}
              onInline={(i, key, text) => { if (sections[i]) update(i, { ...sections[i].content, [key]: text }); }} />
            <p className="ve-hint">
              {payload.template === 'blog'
                ? 'The site adds the article list below these sections.'
                : 'Select a section or double-click a headline to edit it. Links and embeds are paused.'}
            </p>
          </div>
          <aside className="ve-panel">
            <div className="ve-picker-small">
              <select aria-label="Selected section" value={index} onChange={e => select(Number(e.target.value))}>
                {sections.map((s,i) => <option key={i} value={i}>{i+1}. {label(s)}</option>)}
              </select>{add}
            </div>
            {picker || !current ? (
              <div className="ve-catalog">
                <h2>{current ? 'Insert after this section' : 'Add a section'}</h2>
                {SECTION_OPTIONS.map(option => <button key={option.value} type="button" onClick={() => insert(createDefaultSection(option.value,index+1))}>
                  <strong>{option.label}</strong><small>{option.description}</small>
                </button>)}
                {current && <button type="button" onClick={() => setPicker(false)}>Cancel</button>}
              </div>
            ) : <>
              <div className="ve-head"><h2>{label(current)}</h2>{controls}</div>
              <div className="ve-segment ve-tabs">
                {(['Content','Design'] as const).map(name => <button key={name} type="button" aria-pressed={name===tab} onClick={() => setTab(name)}>{name}</button>)}
              </div>
              <div ref={inspector} className="ve-fields" key={current.id || current.type + index}>
                {tab === 'Content' ? renderFields(current,index,update) :
                  <Design section={current} home={payload.slug === 'home' && index === 0 && current.type === 'hero'}
                    change={c => update(index, c, c.focalPoint !== current.content.focalPoint && c.focalPoint !== undefined)} />}
              </div>
            </>}
          </aside>
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}
