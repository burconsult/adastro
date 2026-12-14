import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

type EditorForm = { locale: string; title: string };
type EditorMode = 'source' | 'editorjs';
type Draft<T> = {
  data: T;
  base?: string;
  savedAt: string;
  editorMode?: EditorMode;
};

interface DraftOptions<T> {
  kind: 'post' | 'page';
  userId?: string;
  id?: string;
  sourceId?: string;
  updatedAt?: Date;
  form: T;
  editorMode?: EditorMode;
  recover: (form: T, previousMode: EditorMode | undefined, stale: boolean) => void;
}

function readDraft<T>(key: string, kind: 'post' | 'page', locale: string): Draft<T> | null {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  const draft = JSON.parse(raw);
  const data = draft?.data;
  if (!data || data.locale !== locale || typeof data.title !== 'string' || typeof data.slug !== 'string'
      || typeof data.excerpt !== 'string' || !data.seoMetadata || !Array.isArray(data.blocks?.blocks)
      || !Number.isFinite(Date.parse(draft.savedAt))) return null;
  if (kind === 'page') {
    if (!Array.isArray(data.sections) || !data.sections.every((section: any) =>
      section && typeof section.type === 'string' && section.content && typeof section.content === 'object'
    )) return null;
  } else if (typeof data.content !== 'string' || !Array.isArray(data.tagIds)
      || !Array.isArray(data.categoryIds) || (data.publishedAt && !Number.isFinite(Date.parse(data.publishedAt)))) {
    return null;
  }
  return draft;
}

export function useEditorDraft<T extends EditorForm>({
  kind, userId, id, sourceId, updatedAt, form, editorMode, recover
}: DraftOptions<T>) {
  // Never import older unscoped entries. They may belong to another user or translation.
  const key = userId ? 'adastro:draft:v1:' + JSON.stringify([kind, userId, id, sourceId, form.locale]) : '';
  const snapshot = useMemo(() => JSON.stringify(form), [form]);
  const [baseline, setBaseline] = useState(snapshot);
  const [base, setBase] = useState(() => updatedAt ? new Date(updatedAt).toISOString() : undefined);
  const [loadedKey, setLoadedKey] = useState<string>();
  const [pending, setPending] = useState<Draft<T> | null>(null);
  const [localTime, setLocalTime] = useState<string>();
  const [unavailable, setUnavailable] = useState(false);
  const written = useRef<{ key: string; raw: string } | null>(null);
  const skipLeave = useRef(false);
  const dirty = snapshot !== baseline;

  const clearLocal = useCallback(() => {
    const previous = written.current;
    if (!previous) return;
    try {
      if (localStorage.getItem(previous.key) === previous.raw) localStorage.removeItem(previous.key);
    } catch {
      setUnavailable(true);
    }
    written.current = null;
    setLocalTime(undefined);
  }, []);

  useEffect(() => {
    setPending(null);
    setUnavailable(false);
    if (key) {
      try {
        const draft = readDraft<T>(key, kind, form.locale);
        if (draft && JSON.stringify(draft.data) !== baseline) setPending(draft);
      } catch {
        setUnavailable(true);
      }
    }
    setLoadedKey(key);
  }, [key, kind, form.locale, baseline]);

  useEffect(() => {
    skipLeave.current = false;
    if (loadedKey !== key || pending) return;
    if (!dirty) {
      clearLocal();
      return;
    }

    function persist() {
      if (!key || skipLeave.current) return;
      try {
        const existing = localStorage.getItem(key);
        if (existing && written.current?.raw !== existing && JSON.stringify(JSON.parse(existing).data) !== baseline) {
          setUnavailable(true);
          return;
        }
        const savedAt = new Date().toISOString();
        const raw = JSON.stringify({ data: form, base, savedAt, editorMode });
        localStorage.setItem(key, raw);
        if (written.current && written.current.key !== key) clearLocal();
        written.current = { key, raw };
        setLocalTime(savedAt);
        setUnavailable(false);
      } catch {
        setUnavailable(true);
      }
    }

    const timer = window.setTimeout(persist, 750);
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (skipLeave.current) return;
      persist();
      event.preventDefault();
      event.returnValue = '';
    };
    const onLink = (event: MouseEvent) => {
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target === '_blank' || anchor.hasAttribute('download')
          || event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey
          || anchor.getAttribute('href')?.startsWith('#') || !/^https?:$/.test(anchor.protocol)) return;
      const confirm = (window as Window & {
        requestConfirm?: (options: { title: string; description: string; confirmLabel: string; cancelLabel: string }) => Promise<boolean>
      }).requestConfirm;
      if (!confirm) return; // The native beforeunload prompt remains active.
      event.preventDefault();
      void confirm({
        title: 'Leave editor?',
        description: 'Your changes have not been saved to the site.',
        confirmLabel: 'Leave page',
        cancelLabel: 'Stay here'
      }).then((leave) => {
        if (!leave) return;
        persist();
        skipLeave.current = true;
        window.location.href = anchor.href;
      });
    };
    window.addEventListener('beforeunload', beforeUnload);
    window.addEventListener('pagehide', persist);
    document.addEventListener('click', onLink);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('beforeunload', beforeUnload);
      window.removeEventListener('pagehide', persist);
      document.removeEventListener('click', onLink);
    };
  }, [key, loadedKey, dirty, pending, form, base, baseline, editorMode, clearLocal]);

  const saved = useCallback((data: T, updatedAt?: string) => {
    skipLeave.current = true;
    clearLocal();
    setBaseline(JSON.stringify(data));
    if (updatedAt) setBase(new Date(updatedAt).toISOString());
  }, [clearLocal]);

  const prompt = pending && (
    <section className="card space-y-3 p-6" aria-labelledby="draft-title">
      <h2 className="text-lg font-semibold" id="draft-title">Recover unsaved changes?</h2>
      <p>“{pending.data.title || 'Untitled'}” ({form.locale}) was saved on this device on {new Date(pending.savedAt).toLocaleString()}.</p>
      {pending.base !== base && (
        <p className="text-sm font-medium text-destructive" role="alert">
          The server version has changed since this draft was started. Review recovered changes before saving.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" onClick={() => {
          clearLocal();
          written.current = { key, raw: JSON.stringify(pending) };
          setLocalTime(pending.savedAt);
          recover(pending.data, pending.editorMode, pending.base !== base);
          setPending(null);
        }}>Recover draft</button>
        <button type="button" className="btn btn-outline" onClick={() => {
          try {
            if (localStorage.getItem(key) === JSON.stringify(pending)) localStorage.removeItem(key);
          } catch {
            setUnavailable(true);
          }
          setPending(null);
        }}>Discard local draft</button>
      </div>
    </section>
  );

  const status = (
    <div className="rounded-md border border-border bg-muted/40 p-3 text-center text-xs text-muted-foreground" role="status">
      {unavailable || !key
        ? 'Local recovery unavailable. Save your changes to the site.'
        : dirty
          ? localTime ? `Saved on this device at ${new Date(localTime).toLocaleTimeString()}` : 'Unsaved changes'
          : id && base && loadedKey ? `Last saved to site at ${new Date(base).toLocaleTimeString()}` : 'Local recovery enabled'}
    </div>
  );
  return { dirty, prompt, status, saved, base, ready: loadedKey === key };
}
