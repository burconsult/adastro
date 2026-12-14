import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, ChevronLeft, Copy, GripVertical, Monitor, Plus, Redo2, Smartphone, Tablet, Trash2, Undo2 } from 'lucide-react';
import { Dialog, DialogContent } from './ui/dialog';
import { VisualCanvas } from './VisualCanvas';
import { PreviewControls, usePreviewDisplay } from './DraftPreview';
import { SectionDesign, type SectionStyle } from './SectionDesign';
import { SectionLibrary, SectionThumbnail } from './SectionLibrary';
import { SECTION_OPTIONS, type SectionDefinition } from './sectionModel';
import './visual-editor.css';

type Section = SectionDefinition;
type Content = Section['content'];
type Snapshot = { sections: Section[]; index: number };
type Props = {
  isArchive: boolean;
  payload: { title: string; status: string; slug: string; [key: string]: unknown };
  sections: Section[];
  renderFields: (section: Section, index: number, update: (index: number, content: Content) => void, visual?: boolean) => React.ReactNode;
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

export default function VisualEditor({ sections, payload, isArchive, onChange, onClose, renderFields, saving, savedAt, dirty, onSave, error }: Props) {
  const [active, setActive] = useState(0);
  const [jump, setJump] = useState(0);
  const [tab, setTab] = useState<'Content' | 'Design'>('Design');
  const [size, setSize] = useState<keyof typeof devices>('Desktop');
  const display = usePreviewDisplay();
  const [copied, setCopied] = useState<SectionStyle | null>(null);
  const [notice, setNotice] = useState('');
  const panel = useRef<HTMLElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const newSelection = useRef(false);
  const inspectorTitle = useRef<HTMLHeadingElement>(null);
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
  useEffect(() => {
    if (inspector.current) inspector.current.scrollTop = 0;
    if (panel.current) panel.current.scrollTop = 0;
    if (newSelection.current) {
      inspectorTitle.current?.focus({ preventScroll: true });
      newSelection.current = false;
    }
  }, [index, tab, picker, sections.length]);
  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(''), 2400);
    return () => window.clearTimeout(id);
  }, [notice]);

  function cancelPicker() {
    setPicker(false);
    opener.current?.focus({ preventScroll: true });
  }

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
  function insert(items: Section[]) {
    const position = current ? index + 1 : 0;
    const next = [...sections];
    next.splice(position, 0, ...items);
    newSelection.current = true;
    commit(order(next), position);
    setTab('Content');
  }
  function update(i: number, content: Content, group = true) {
    commit(sections.map((section, pos) => pos === i ? { ...section, content } : section), i, group);
  }
  const controls = <div className="ve-tools">
    <button type="button" title="Move up" aria-label="Move up" disabled={!index} onClick={() => move(index,index-1)}><ArrowUp /></button>
    <button type="button" title="Move down" aria-label="Move down" disabled={index === sections.length-1} onClick={() => move(index,index+1)}><ArrowDown /></button>
    <button type="button" title="Duplicate section" aria-label="Duplicate section" onClick={() => insert([{
      type: current.type, orderIndex: index+1, content: structuredClone(current.content)
    }])}><Copy /></button>
    <button type="button" title="Remove section" aria-label="Remove section" onClick={() => {
      const next = order(sections.filter((_, i) => i !== index));
      commit(next, Math.min(index, next.length - 1));
    }}><Trash2 /></button>
  </div>;
  const close = () => { if (!saving) onClose(); };
  const add = <button type="button" className="ve-add" onClick={event => { opener.current = event.currentTarget; setPicker(true); }}><Plus /> Add section</button>;
  return <Dialog open onOpenChange={open => {
    if (open) return;
    if (picker && current) cancelPicker();
    else close();
  }}>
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
              <GripVertical /><SectionThumbnail type={section.type} /><span><strong>{label(section)}</strong><small>{section.content.heading || section.content.caption || 'Section ' + (i+1)}</small></span>
            </button>)}
            {add}
          </aside>
          <div className="ve-stage">
            {error && <p className="ve-alert" role="alert">{error}</p>}
            <VisualCanvas display={display} body={JSON.stringify({ kind:'page', payload })} size={size} active={index} jump={jump}
              onPick={i => select(i, false)} onClose={close}
              onInline={(i, key, text) => { if (sections[i]) update(i, { ...sections[i].content, [key]: text }); }} />
            <p className="ve-hint">
              {isArchive
                ? 'The site adds the article list below these sections.'
                : 'Select a section or double-click a headline to edit it. Links and embeds are paused.'}
            </p>
          </div>
          <span role="status" className="ve-notice">{notice}</span>
          <aside ref={panel} className="ve-panel">
            <div className="ve-picker-small">
              <select aria-label="Selected section" value={index} onChange={e => select(Number(e.target.value))}>
                {sections.map((s,i) => <option key={i} value={i}>{i+1}. {label(s)}</option>)}
              </select>{add}
            </div>
            {picker || !current ? (
              <SectionLibrary onInsert={insert} onCancel={current ? cancelPicker : undefined} />
            ) : <>
              <div className="ve-head"><h2 ref={inspectorTitle} tabIndex={-1}>{label(current)}</h2>{controls}</div>
              <div className="ve-segment ve-tabs">
                {(['Content','Design'] as const).map(name => <button key={name} type="button" aria-pressed={name===tab} onClick={() => setTab(name)}>{name}</button>)}
              </div>
              <div ref={inspector} className="ve-fields" key={current.id || current.type + index}>
                {current.type === 'article_feed' && isArchive && (
                  <p className="ve-archive-note">This page already has an article archive below the sections. A feed can repeat those stories.</p>
                )}
                {tab === 'Content' ? renderFields(current,index,update,true) :
                  <SectionDesign section={current} home={payload.slug === 'home' && index === 0 && current.type === 'hero'}
                    copied={copied} onCopy={style => { setCopied(style); setNotice('Style copied'); }}
                    change={(content, group = false) => update(index, content, group)} />}
              </div>
            </>}
          </aside>
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}
