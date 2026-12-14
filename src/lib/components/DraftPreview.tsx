import React, { useEffect, useRef, useState } from 'react';
import { Moon, Pause, Play, Sun } from 'lucide-react';
import { THEME_MODE_EVENT } from '@/lib/themes/runtime';
import { Dialog, DialogContent } from './ui/dialog';

export const widths = { Desktop: 1280, Tablet: 768, Phone: 390 };
type Size = keyof typeof widths;

const isDark = () => typeof document !== 'undefined' && document.documentElement.classList.contains('dark');

export function usePreviewDisplay(open = true) {
  const [dark, setDark] = useState(isDark);
  const [paused, setPaused] = useState(false);
  const [hasMotion, setHasMotion] = useState(false);
  useEffect(() => {
    if (!open) {
      setPaused(false);
      setHasMotion(false);
      return;
    }
    const sync = () => setDark(isDark());
    sync();
    window.addEventListener(THEME_MODE_EVENT, sync);
    return () => window.removeEventListener(THEME_MODE_EVENT, sync);
  }, [open]);
  return {
    dark, paused, hasMotion, setHasMotion,
    toggleMode: () => setDark(current => !current),
    toggleMotion: () => setPaused(current => !current)
  };
}

export type PreviewDisplay = ReturnType<typeof usePreviewDisplay>;

export function PreviewControls({ dark, paused, hasMotion, toggleMode, toggleMotion }: PreviewDisplay) {
  const modeLabel = dark ? 'Preview in light mode' : 'Preview in dark mode';
  const motionLabel = paused ? 'Play preview motion' : 'Pause preview motion';
  const ModeIcon = dark ? Sun : Moon;
  const MotionIcon = paused ? Play : Pause;
  return <>
    <button type="button" className="btn btn-sm btn-outline" aria-label={modeLabel} title={modeLabel} onClick={toggleMode}>
      <ModeIcon size={16} aria-hidden="true" />
    </button>
    {hasMotion && <span className="contents motion-reduce:hidden">
      <button type="button" className="btn btn-sm btn-outline" aria-label={motionLabel} title={motionLabel} onClick={toggleMotion}>
        <MotionIcon size={16} aria-hidden="true" />
      </button>
    </span>}
  </>;
}

// Use the public CSS controls without enabling scripts or interactions in the sandbox.
export function usePreviewFrame({ dark, paused, setHasMotion }: PreviewDisplay) {
  const frame = useRef<HTMLIFrameElement>(null);
  function applyDisplay() {
    const doc = frame.current?.contentDocument;
    if (!doc) return;
    const root = doc.documentElement;
    root.classList.toggle('dark', dark);
    root.dataset.themeMode = dark ? 'dark' : 'light';
    root.style.colorScheme = root.dataset.themeMode;
    const controls = doc.querySelectorAll<HTMLInputElement>('.page-hero > .orbit-control > input[type=checkbox]');
    setHasMotion(controls.length > 0);
    controls.forEach(input => { input.checked = paused; });
  }
  useEffect(applyDisplay, [dark, paused]);
  return { frame, applyDisplay };
}

export async function renderDraft(body: string, signal: AbortSignal, dark = isDark()) {
  const { theme, themePreview } = document.documentElement.dataset;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-AdAstro-Preview-Mode': dark ? 'dark' : 'light'
  };
  if (themePreview === 'true' && theme) headers['X-AdAstro-Preview-Theme'] = theme;
  const response = await fetch('/api/admin/preview', {
    method: 'POST', cache: 'no-store', redirect: 'error',
    headers, body, signal
  });
  if (!response.ok || response.headers.get('X-AdAstro-Preview') !== '1') {
    const failure = await response.json().catch(() => null);
    throw new Error(failure?.error || 'Preview unavailable. Check your sign-in and try again.');
  }
  return response.text();
}

export function DraftPreview({ kind, payload }: {
  kind: 'page' | 'post';
  payload: Record<string, unknown>;
}) {
  const [open, setOpen] = useState(false);
  const display = usePreviewDisplay(open);
  const { frame, applyDisplay } = usePreviewFrame(display);
  const [size, setSize] = useState<Size>('Desktop');
  const [html, setHtml] = useState('');
  const [error, setError] = useState('');
  const [scale, setScale] = useState(1);
  const viewport = useRef<HTMLDivElement>(null);
  const pending = useRef<AbortController | null>(null);

  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    const element = viewport.current;
    if (!open || !element) return;
    const resize = () => setScale(Math.min(1, element.clientWidth / widths[size]) || 1);
    resize();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    return () => observer.disconnect();
  }, [open, size]);

  async function preview() {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setOpen(true);
    setHtml('');
    setError('');
    try {
      const documentHtml = await renderDraft(JSON.stringify({ kind, payload }), controller.signal);
      if (!controller.signal.aborted) setHtml(documentHtml);
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Could not load preview.');
    }
  }

  function close() {
    pending.current?.abort();
    setOpen(false);
    setHtml('');
    setError('');
  }

  return (
    <>
      <button type="button" className="btn btn-outline w-full" onClick={preview}>Preview draft</button>
      <Dialog open={open} onOpenChange={(next) => { if (!next) close(); }}>
        <DialogContent aria-label="Draft preview" className="flex flex-col gap-3" style={{ width: '96vw', maxWidth: 1360, height: '94dvh', padding: 12 }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold">Draft preview</h2>
              <p className="text-xs text-muted-foreground">Unsaved changes included. Scripts and embeds are paused.</p>
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Preview display">
              {(Object.keys(widths) as Size[]).map((label) => (
                <button key={label} type="button" aria-pressed={size === label}
                  className={size === label ? 'btn btn-sm btn-primary ring-2 ring-primary ring-offset-1' : 'btn btn-sm btn-outline'}
                  onClick={() => setSize(label)}>{label}</button>
              ))}
              <PreviewControls {...display} />
            </div>
            <button type="button" className="btn btn-sm btn-outline" onClick={close}>Close</button>
          </div>
          <div ref={viewport} className="relative min-h-0 flex-1 overflow-hidden rounded-lg border bg-muted">
            {error ? <p className="p-4" role="alert">{error}</p> : !html
              ? <p className="p-4" role="status">Rendering draft…</p>
              : <iframe ref={frame} onLoad={applyDisplay} title={size + ' draft preview'} srcDoc={html} sandbox="allow-same-origin"
                  referrerPolicy="no-referrer" className="absolute top-0 border-0"
                  style={{ left: '50%', width: widths[size], maxWidth: 'none', height: (100 / scale) + '%',
                    transform: 'translateX(-50%) scale(' + scale + ')', transformOrigin: 'center top' }} />}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
