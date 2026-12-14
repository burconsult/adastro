import React, { useEffect, useRef, useState } from 'react';
import { renderDraft, usePreviewFrame, widths, type PreviewDisplay } from './DraftPreview';

type Props = {
  display: PreviewDisplay;
  body: string;
  size: keyof typeof widths;
  active: number;
  jump: number;
  onPick: (index: number) => void;
  onInline: (index: number, key: string, text: string) => void;
  onClose: () => void;
};

const fields = new Set(['heading', 'label', 'subheading', 'subtitle', 'body', 'caption', 'ctaLabel', 'primaryCtaLabel', 'secondaryCtaLabel']);

// Selection belongs to the admin document. The draft runs without scripts,
// forms or embeds, just like the read-only preview.
export function VisualCanvas(props: Props) {
  const { body, size, active, jump } = props;
  const latest = useRef(props);
  latest.current = props;
  const { frame, applyDisplay } = usePreviewFrame(props.display);
  const viewport = useRef<HTMLDivElement>(null);
  const scroll = useRef(0);
  const [scale, setScale] = useState(1);
  const [html, setHtml] = useState('');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [updating, setUpdating] = useState(true);
  const [typing, setTyping] = useState(false);
  const initial = useRef(true);
  const jumped = useRef(0);
  const loadedBody = useRef('');
  const width = widths[size];

  useEffect(() => {
    if (typing) return;
    if (loadedBody.current === body) { setUpdating(false); setError(''); return; }
    setUpdating(true);
    const request = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const next = await renderDraft(body, request.signal, latest.current.display.dark);
        if (request.signal.aborted) return;
        scroll.current = frame.current?.contentWindow?.scrollY ?? 0;
        loadedBody.current = body;
        initial.current = false;
        setHtml(next);
        setError('');
      } catch (err) {
        if (!request.signal.aborted) setError(err instanceof Error ? err.message : 'Preview failed');
      } finally {
        if (!request.signal.aborted) setUpdating(false);
      }
    }, initial.current ? 0 : 360);
    return () => { clearTimeout(timer); request.abort(); };
  }, [body, typing, retry]);

  useEffect(() => {
    const host = viewport.current;
    if (!host) return;
    const resize = () => setScale(Math.min(1, host.clientWidth / width) || 1);
    resize();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    return () => observer.disconnect();
  }, [width]);

  function highlight() {
    const doc = frame.current?.contentDocument;
    if (!doc) return;
    const { active: index, jump: target } = latest.current;
    doc.querySelectorAll('[data-highlighted]').forEach(el => el.removeAttribute('data-highlighted'));
    const current = doc.querySelector<HTMLElement>('.page-band[data-section-index="' + index + '"]');
    current?.setAttribute('data-highlighted', '');
    if (current && jumped.current !== target && loadedBody.current === latest.current.body) {
      jumped.current = target;
      const offset = doc.querySelector('header')?.offsetHeight ?? 0;
      doc.defaultView?.scrollBy(0, current.getBoundingClientRect().top - offset);
    }
  }
  useEffect(highlight, [active, jump, size, scale, updating]);

  function bind() {
    const doc = frame.current?.contentDocument;
    if (!doc?.body) return;
    applyDisplay();
    doc.body.inert = false;
    // Keep every non-canvas interaction inert, including keyboard navigation.
    doc.querySelectorAll<HTMLElement>('a,button,input,select,textarea,video,iframe,[tabindex]').forEach(el => {
      el.tabIndex = -1;
      if (el.tagName === 'A') el.removeAttribute('href');
    });
    const style = doc.createElement('style');
    style.textContent = `
      html { scroll-behavior: auto !important; }
      body > :not(main), main > :not(.page-band) { pointer-events: none; }
      .page-band { cursor: pointer; }
      .page-band:hover, .page-band[data-highlighted] { outline: var(--border-width-focus) solid hsl(var(--ring)); outline-offset: calc(-1 * var(--border-width-focus)); }
      .page-band [data-edit] { cursor: text; }
      .page-band [data-edit]:hover, .page-band [contenteditable] { outline: 2px dashed currentColor; outline-offset: 3px; }
      .orbit-control, .page-band iframe, .page-band video { pointer-events: none; }
    `;
    doc.head.appendChild(style);
    doc.addEventListener('click', event => {
      if (loadedBody.current !== latest.current.body) return;
      const target = event.target as Element;
      const field = target.closest<HTMLElement>('[data-edit]');
      if (!field?.isContentEditable) event.preventDefault();
      const band = target.closest<HTMLElement>('.page-band[data-section-index]');
      if (band) latest.current.onPick(Number(band.dataset.sectionIndex));
    }, true);
    doc.addEventListener('dblclick', event => {
      // A previous render's section indices may no longer point to the same content.
      if (loadedBody.current !== latest.current.body) return;
      const field = (event.target as Element).closest<HTMLElement>('[data-edit]');
      const key = field?.dataset.edit;
      const band = field?.closest<HTMLElement>('.page-band[data-section-index]');
      if (!field || !key || !fields.has(key) || !band || field.isContentEditable) return;
      const index = Number(band.dataset.sectionIndex);
      const before = field.textContent || '';
      field.contentEditable = 'plaintext-only';
      setTyping(true);
      field.focus();
      doc.getSelection()?.selectAllChildren(field);
      field.oninput = () => latest.current.onInline(index, key, field.textContent || '');
      field.onkeydown = e => {
        if (e.isComposing) return;
        if (e.key === 'Enter' || e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          if (e.key === 'Escape') {
            field.textContent = before;
            latest.current.onInline(index, key, before);
          }
          field.blur();
        }
      };
      field.onblur = () => {
        field.removeAttribute('contenteditable');
        field.oninput = field.onkeydown = field.onblur = null;
        setTyping(false);
      };
    });
    doc.addEventListener('keydown', e => { if (e.key === 'Escape') latest.current.onClose(); });
    doc.defaultView?.scrollTo(0, scroll.current);
    highlight();
  }

  return <div className="ve-viewport" ref={viewport}>
    {html && <iframe title={size + ' visual canvas'} ref={frame} srcDoc={html} sandbox="allow-same-origin"
      inert={!typing && (updating || Boolean(error))} onLoad={bind} referrerPolicy="no-referrer" style={{
        width, height: (100 / scale) + '%', transform: 'translateX(-50%) scale(' + scale + ')'
      }} />}
    {updating && <div className="ve-loading" role="status">{html ? 'Updating…' : 'Rendering page…'}</div>}
    {error && <div className="ve-alert" role="alert">{error} <button onClick={() => setRetry(n => n + 1)} type="button">Retry</button></div>}
  </div>;
}
