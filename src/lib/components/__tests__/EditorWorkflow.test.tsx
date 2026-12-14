import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PageEditor } from '../PageEditor';
import { PostEditor } from '../PostEditor';
import type { Author, BlogPost, Page } from '@/lib/types';

vi.mock('../EditorJSEditor', () => ({ EditorJSEditor: () => null, default: () => null }));
vi.mock('@/lib/features/ui', () => ({ getPostEditorExtensions: () => [] }));
vi.mock('../DraftPreview', () => ({
  DraftPreview: ({ payload }: { payload: object }) => <output data-testid="preview">{JSON.stringify(payload)}</output>
}));

const created = new Date('2026-05-01T10:00:00Z');
const later = new Date('2026-05-02T10:00:00Z');
const author: Author = { id: 'author', name: 'Editor', createdAt: created, updatedAt: created };
const page: Page = {
  id: 'p1', title: 'Original', slug: 'original', author, template: 'landing', status: 'draft',
  locale: 'en', createdAt: created, updatedAt: created, seoMetadata: { metaTitle: 'Custom title' },
  sections: [{ id: 's1', pageId: 'p1', type: 'hero', content: { heading: 'Hello' }, orderIndex: 0, createdAt: created, updatedAt: created }]
};
const post: BlogPost = { ...page, author, status: 'draft', content: '<p>Original</p>', categories: [], tags: [] };
const options = { authors: [author], mode: 'edit' as const, editorUserId: 'editor-1', supportedLocales: ['en', 'nb'] };
const preview = () => JSON.parse(screen.getByTestId('preview').textContent!);
const leave = () => fireEvent(window, new Event('beforeunload', { cancelable: true }));
const changeTitle = (title: string) => fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: title } });
const savePage = () => fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
const requests: Record<string, any>[] = [];
const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
  if (url.endsWith('/revision')) return Response.json({ revision: null });
  if (url.includes('/media?')) {
    const video = url.includes('mimeType=video');
    const asset = {
      id: 'asset', filename: 'sun', mimeType: video ? 'video/mp4' : 'image/jpeg', fileSize: 1200,
      url: video ? '/sun.mp4' : '/sun.jpg', dimensions: { width: 1280, height: 720 }, altText: 'Sunset'
    };
    return Response.json({ assets: [asset], total: 1 });
  }
  if (init?.method === 'PUT') {
    const body = JSON.parse(String(init.body));
    requests.push(body);
    return Response.json({ ...body, sections: body.sections?.map((s: any, i: number) => ({ ...s, id: s.id ?? 'added-' + i })), updatedAt: later });
  }
  return Response.json(url.includes('validate-slug') ? { available: true } : []);
});

beforeEach(() => {
  localStorage.clear();
  requests.length = 0;
  vi.stubGlobal('fetch', mockFetch);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  localStorage.clear();
});

describe('Local editor recovery', () => {
  it('keeps the server copy and hand-written SEO untouched, then warns on a stale recovery and clears after save', async () => {
    const view = render(<PageEditor {...options} page={page} />);
    expect(leave()).toBe(true);
    expect(localStorage.length).toBe(0);
    changeTitle('In progress');
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'published' } });
    expect(leave()).toBe(false);
    expect(localStorage.length).toBe(1);
    view.unmount();

    render(<PageEditor {...options} page={{ ...page, title: 'Remote', updatedAt: later }} />);
    expect(screen.getByRole('alert')).toHaveTextContent('server version has changed');
    expect(requests).toHaveLength(0);
    fireEvent.click(screen.getByText('Recover draft'));
    expect(screen.getByLabelText('Title')).toHaveValue('In progress');
    expect(screen.getByLabelText('Meta Title')).toHaveValue('Custom title');
    expect(screen.getByLabelText('Status')).toHaveValue('draft');
    savePage();
    await waitFor(() => expect(localStorage.length).toBe(0));
    expect(requests[0].expectedUpdatedAt).toBe(later.toISOString());
    expect(leave()).toBe(true);
  });

  it('keeps recovery and the leave warning through a conflict, then clears the local copy on successful restore', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    const versions = [{ id: 'latest', versionNumber: 2, createdAt: later }, { id: 'older', versionNumber: 1, createdAt: created }];
    const api = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') return Response.json({ message: 'Page changed.' }, { status: 409 });
      if (init?.method === 'POST') return Response.json(page);
      return Response.json(versions);
    });
    vi.stubGlobal('fetch', api);
    render(<PageEditor {...options} page={page} />);
    await screen.findByText('v1');
    changeTitle('Uncommitted');
    expect(leave()).toBe(false);
    savePage();
    await screen.findByText('Save failed');
    expect(leave()).toBe(false);
    expect(localStorage.length).toBe(1);
    fireEvent.click(screen.getAllByText('Restore')[1]);
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(api).toHaveBeenCalledWith('/api/admin/pages/p1/versions', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ versionId: 'older', expectedUpdatedAt: created.toISOString() })
    }));
    expect(localStorage.length).toBe(0);
    expect(leave()).toBe(true);
  });

  it('retains unsaved-changes protection when the browser blocks storage', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Unavailable'); });
    render(<PageEditor {...options} mode="create" />);
    changeTitle('In memory');
    expect(leave()).toBe(false);
    expect(screen.getByText(/Local recovery unavailable/)).toBeInTheDocument();
    expect(screen.getByLabelText('Title')).toHaveValue('In memory');
  });

  it('keeps saved, custom and recovered permalinks independent of title and SEO changes', () => {
    const props = { ...options, categories: [], tags: [], post, articleBasePath: 'stories' };
    const view = render(<PostEditor {...props} />);
    changeTitle('New title');
    expect(screen.getByLabelText(/^Slug/)).toHaveValue('original');
    expect(screen.getByText('https://yoursite.com/en/stories/original/')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^Slug/), { target: { value: 'custom-path' } });
    changeTitle('Newer title');
    expect(leave()).toBe(false);
    view.unmount();
    const recovered = render(<PostEditor {...props} />);
    fireEvent.click(screen.getByText('Recover draft'));
    changeTitle('Another title');
    expect(preview().slug).toBe('custom-path');
    expect(screen.getByText('https://yoursite.com/en/stories/custom-path/')).toBeInTheDocument();
    recovered.unmount();

    render(<PageEditor {...options} page={page} />);
    changeTitle('Changed page title');
    expect(screen.getByLabelText('Slug')).toHaveValue('original');
    expect(screen.getByText('https://yoursite.com/en/original')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Slug'), { target: { value: '' } });
    changeTitle('Still editing');
    expect(screen.getByLabelText('Slug')).toHaveValue('');
  });

  it('auto-generates a slug on new posts only until the first manual override', () => {
    render(<PostEditor {...options} mode="create" categories={[]} tags={[]} />);
    changeTitle('New post');
    expect(preview().slug).toBe('new-post');
    fireEvent.change(screen.getByLabelText(/^Slug/), { target: { value: 'chosen' } });
    changeTitle('Different post');
    expect(preview().slug).toBe('chosen');
  });

  it('isolates a new local draft by user, source and locale and accepts explicit discard', () => {
    const source = { id: 'source1', title: 'Source', locale: 'es' };
    const newPage = { ...options, mode: 'create' as const, variantSource: source };
    const view = render(<PageEditor {...newPage} />);
    changeTitle('Private translation');
    expect(leave()).toBe(false);
    view.unmount();

    for (const change of [{ editorUserId: 'other' }, { defaultLocale: 'nb' }, { variantSource: { ...source, id: 'other' } }]) {
      const other = render(<PageEditor {...newPage} {...change} />);
      expect(screen.queryByText('Recover draft')).not.toBeInTheDocument();
      other.unmount();
    }
    render(<PageEditor {...newPage} />);
    fireEvent.click(screen.getByText('Discard local draft'));
    expect(screen.getByLabelText('Title')).toHaveValue('');
    expect(localStorage.length).toBe(0);
  });

  it('never imports an unscoped old post, and recovers unsaved HTML without changing its publication state', async () => {
    localStorage.setItem('post-editor-p1', JSON.stringify({ title: 'Previous user' }));
    const props = { ...options, post, categories: [], tags: [] };
    const view = render(<PostEditor {...props} />);
    expect(preview().title).toBe('Original');
    expect(leave()).toBe(true);
    fireEvent.change(screen.getByDisplayValue('<p>Original</p>'), { target: { value: '<p>Still editing</p>' } });
    await waitFor(() => expect(localStorage.length).toBe(2), { timeout: 3000 });
    view.unmount();
    render(<PostEditor {...props} />);
    fireEvent.click(screen.getByText('Recover draft'));
    expect(preview()).toMatchObject({ status: 'draft', editorMode: 'source', content: '<p>Still editing</p>' });
    fireEvent.click(screen.getByRole('button', { name: 'Save Draft' }));
    await waitFor(() => expect(localStorage.length).toBe(1));
    expect(requests[0]).toMatchObject({ expectedUpdatedAt: created.toISOString(), content: '<p>Still editing</p>' });
    expect(leave()).toBe(true);
  });
});

describe('Page sections', () => {
  it('copies image metadata, keeps stable IDs across save and supports duplication, reorder and undo', async () => {
    render(<PageEditor {...options} page={page} />);
    fireEvent.click(screen.getByText('Choose image'));
    fireEvent.click(await screen.findByText('Select File'));
    expect(screen.getByLabelText('Hero image alt')).toHaveValue('Sunset');
    expect(preview().sections[0].content).toMatchObject({ imageUrl: '/sun.jpg', imageWidth: 1280, imageHeight: 720 });
    fireEvent.click(screen.getByText('Duplicate'));
    fireEvent.change(screen.getAllByLabelText('Hero image alt')[1], { target: { value: 'Copy' } });
    fireEvent.click(screen.getByLabelText('Move section 2 up'));
    fireEvent.click(screen.getAllByText('Remove')[0]);
    fireEvent.click(screen.getByText('Undo removal'));
    expect(preview().sections.map((s: any) => s.content.imageAlt)).toEqual(['Copy', 'Sunset']);
    savePage();
    await waitFor(() => expect(preview().sections[0].id).toBe('added-0'));
    expect(requests[0].sections[0]).not.toHaveProperty('id');
    expect(requests[0].sections[1].id).toBe('s1');
    savePage();
    await waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[1].expectedUpdatedAt).toBe(later.toISOString());
    expect(requests[1].sections[0].id).toBe('added-0');
  });

  it('selects video and poster assets separately while retaining manual URL editing', async () => {
    render(<PageEditor {...options} page={page} />);
    fireEvent.change(screen.getByLabelText('Section type'), { target: { value: 'video' } });
    fireEvent.click(screen.getByText('Add section'));
    fireEvent.click(screen.getByText('Choose poster'));
    fireEvent.click(await screen.findByText('Select File'));
    fireEvent.click(screen.getByText('Choose video'));
    fireEvent.click(await screen.findByText('Select File'));
    expect(preview().sections[1].content).toMatchObject({ sourceUrl: '/sun.mp4', sourceType: 'file', posterUrl: '/sun.jpg' });
    fireEvent.change(screen.getByLabelText('Source URL'), { target: { value: '/clip.mp4' } });
    expect(preview().sections[1].content.sourceUrl).toBe('/clip.mp4');
  });
});

const future = new Date().getFullYear() + 1;
const localDate = `${future}-07-06T11:45`;
const scheduledFor = new Date(future, 6, 6, 11, 45).toISOString();
const publication = { ...post, status: 'published' as const, publishedAt: created };
const editor = { ...options, categories: [], tags: [] };

describe('Scheduling from the post editor', () => {
  it('shows a scheduled first publication in local time and preserves its instant on reschedule', async () => {
    const scheduled = { ...post, status: 'scheduled' as const, publishedAt: new Date(scheduledFor) };
    render(<PostEditor {...editor} post={scheduled} />);
    fireEvent.click(screen.getByText('Reschedule'));
    const input = screen.getByLabelText('Publish Date & Time');
    expect(input).toHaveValue(localDate);
    fireEvent.click(screen.getByText('Schedule'));
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]).toMatchObject({ status: 'scheduled', publishedAt: scheduledFor });
  });

  it('does not submit a cleared or past date, and schedules a draft for the selected local time', async () => {
    render(<PostEditor {...editor} post={post} />);
    fireEvent.click(screen.getByText('Schedule'));
    const input = screen.getByLabelText('Publish Date & Time');
    expect((input as HTMLInputElement).value).toMatch(/T09:00$/);
    for (const value of ['', '2000-01-01T10:00']) {
      fireEvent.change(input, { target: { value } });
      fireEvent.click(screen.getByText('Schedule'));
      expect(requests).toHaveLength(0);
    }
    fireEvent.change(input, { target: { value: localDate } });
    fireEvent.click(screen.getByText('Schedule'));
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]).toMatchObject({ status: 'scheduled', publishedAt: scheduledFor });
  });

  it('schedules an independent revision, loads it for review, then confirms replacement and cancellation', async () => {
    let revision: { id: string; scheduledFor: string; error: null } | null = null;
    const edits: any[] = [];
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const api = vi.fn(async (url: string, init?: RequestInit) => {
      if (!url.includes('/revision')) return mockFetch(url, init);
      if (url.includes('?load=')) return Response.json({ revision, post: { ...publication, title: 'Update', editorMode: 'source' } });
      if (init?.body) {
        const body = JSON.parse(String(init.body));
        edits.push(body);
        revision = init.method === 'DELETE' ? null : { id: 'rev-' + edits.length, scheduledFor: body.scheduledFor, error: null };
      }
      return Response.json({ revision });
    });
    vi.stubGlobal('fetch', api);
    render(<PostEditor {...editor} post={publication} />);
    await waitFor(() => expect(screen.getByText('Schedule Update')).toBeEnabled());
    changeTitle('Update');
    expect(leave()).toBe(false);
    fireEvent.click(screen.getByText('Schedule Update'));
    fireEvent.change(screen.getByLabelText('Publish Date & Time'), { target: { value: localDate } });
    fireEvent.click(screen.getByText('Schedule'));
    await screen.findByText('Load scheduled update');
    expect(edits[0]).toMatchObject({
      payload: { title: 'Update', slug: 'original', content: post.content, updatedAt: created.toISOString(), tagIds: [], categoryIds: [] },
      expectedRevisionId: null, scheduledFor
    });
    expect(preview().title).toBe('Original');
    expect(localStorage.length).toBe(0);
    expect(leave()).toBe(true);

    fireEvent.click(screen.getByText('Load scheduled update'));
    await screen.findByText('Editing scheduled update');
    expect(api).toHaveBeenCalledWith('/api/admin/posts/p1/revision?load=1&expectedRevisionId=rev-1', expect.anything());
    expect(preview()).toMatchObject({ title: 'Update', status: 'published', publishedAt: created.toISOString() });
    fireEvent.click(screen.getByText('Reschedule update'));
    expect(screen.getByLabelText('Publish Date & Time')).toHaveValue(localDate);
    confirm.mockReturnValueOnce(false);
    fireEvent.click(screen.getByText('Replace update'));
    expect(edits).toHaveLength(1);
    fireEvent.click(screen.getByText('Replace update'));
    await screen.findByText('Scheduled update');
    expect(edits[1]).toMatchObject({ expectedRevisionId: 'rev-1', payload: { updatedAt: created.toISOString() } });
    fireEvent.click(screen.getByText('Cancel scheduled update'));
    await screen.findByText('Schedule Update');
    expect(edits[2]).toEqual({ expectedRevisionId: 'rev-2' });
    expect(requests).toHaveLength(0);
  });

  it('requires review after an intervening live save even before the worker processes the queue', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (!url.includes('/revision')) return mockFetch(url, init);
      return Response.json({ revision: { id: 'pending', scheduledFor, error: null } });
    });
    render(<PostEditor {...editor} post={publication} />);
    await screen.findByText('Scheduled update');
    changeTitle('Publish instead');
    fireEvent.click(screen.getByText('Update Post'));
    expect(await screen.findByRole('alert')).toHaveTextContent('The live post has changed');
    expect(requests[0].status).toBe('published');
  });

  it('preserves editor contents and local recovery on stale schedule errors', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (!url.includes('/revision')) return mockFetch(url, init);
      if (init?.method === 'PUT') return Response.json({ error: 'Post changed again.' }, { status: 409 });
      return Response.json({ revision: { id: 'old', scheduledFor, error: 'Live post changed.' } });
    });
    render(<PostEditor {...editor} post={publication} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Review needed');
    changeTitle('Unsaved update');
    expect(leave()).toBe(false);
    fireEvent.click(screen.getByText('Reschedule update'));
    fireEvent.click(screen.getByText('Replace update'));
    await screen.findByText('Post changed again.');
    expect(localStorage.length).toBe(1);
    expect(preview().title).toBe('Unsaved update');
    expect(requests).toHaveLength(0);
  });
});
