import { ConflictError, NotFoundError, ValidationError } from '../database/connection.js';
import { editorJsToHtml, normalizeEditorJsData } from '../editorjs/index.js';
import type { Page } from '../types/index.js';
import { sanitizeHtml } from '../utils/data-transform.js';
import { PageInputError } from './sections.js';

export function pageBodyPatch(input: Record<string, unknown>, existing?: Page) {
  const raw = input.blocks;
  const content = typeof input.content === 'string' ? sanitizeHtml(input.content).trim() : '';
  const html = typeof input.contentHtml === 'string' ? sanitizeHtml(input.contentHtml).trim() : '';
  const explicit = html || content;
  if (raw === undefined) {
    return explicit ? { contentHtml: explicit } : {};
  }
  if (!raw || typeof raw !== 'object' || !('blocks' in raw) || !Array.isArray(raw.blocks)) {
    throw new PageInputError('Page blocks must be an EditorJS document.');
  }
  const contentBlocks = normalizeEditorJsData(raw);
  if (raw.blocks.length && !contentBlocks.blocks.length) {
    throw new PageInputError('Page blocks could not be read.');
  }
  // Older HTML-only pages send an empty EditorJS document on every save.
  // Deleting the last genuine block must also clear its rendered HTML.
  const fallback = existing?.contentBlocks?.blocks?.length ? '' : existing?.contentHtml || '';
  const rendered = contentBlocks.blocks.length ? editorJsToHtml(contentBlocks) : fallback;
  return { contentBlocks, contentHtml: explicit || rendered };
}

export function pageWriteError(error: unknown): Response | undefined {
  const status = error instanceof ConflictError ? 409
    : error instanceof NotFoundError ? 404
    : error instanceof PageInputError || error instanceof ValidationError ? 400
    : undefined;
  if (!status || !(error instanceof Error)) return undefined;
  return new Response(JSON.stringify({ error: error.message, message: error.message }), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}
