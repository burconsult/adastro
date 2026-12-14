import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { PageEditor } from '../PageEditor';
import type { Author, Page } from '@/lib/types';
import type { SectionDefinition } from '../sectionModel';

vi.mock('../EditorJSEditor', () => ({ EditorJSEditor: () => null, default: () => null }));

const created = new Date('2026-05-01T10:00:00Z');
const savedAt = new Date('2026-05-02T10:00:00Z');
const dates = { createdAt: created, updatedAt: created };
const author: Author = { id: 'author', name: 'Editor', ...dates };
const page: Page = {
  id: 'p1', title: 'Welcome', slug: 'home', locale: 'en', template: 'home', status: 'draft', author, ...dates,
  sections: [
    { id: 'hero', pageId: 'p1', type: 'hero', orderIndex: 0, ...dates,
      content: { heading: 'Start here', imageUrl: '/sun.jpg', imageAlt: 'Sunrise' } },
    { id: 'grid', pageId: 'p1', type: 'feature_grid', orderIndex: 1, ...dates,
      content: { heading: 'Highlights', items: [{ title: 'First' }] } }
  ]
};
const html = '<main><section class="page-band" data-section-index="0"><a href="/">Home</a></section>' +
  '<section class="page-band" data-section-index="1"><h2 data-edit="heading">Highlights</h2></section></main>';
const save = vi.fn(async (body: { sections: SectionDefinition[] }) => Response.json({
  ...body, updatedAt: savedAt, sections: body.sections.map((s, i) => ({ ...s, id: s.id ?? 'new-' + i }))
}));
const preview = vi.fn(async (_body: unknown) => new Response(html, { headers: { 'X-AdAstro-Preview': '1' } }));

// jsdom emits the iframe load event but does not populate srcdoc or implement scrolling.
function loadCanvas(event: Event) {
  const frame = event.target;
  if (!(frame instanceof HTMLIFrameElement) || !frame.contentWindow || !frame.contentDocument) return;
  frame.contentWindow.scrollTo = vi.fn();
  frame.contentWindow.scrollBy = vi.fn();
  frame.contentDocument.body.innerHTML = frame.srcdoc;
}

beforeEach(() => {
  document.addEventListener('load', loadCanvas, true);
  localStorage.clear();
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/admin/preview' && init?.method === 'POST') return preview(JSON.parse(String(init.body)));
    if (url === '/api/admin/pages/p1' && init?.method === 'PUT') return save(JSON.parse(String(init.body)));
    return Response.json([]);
  });
});

afterEach(() => {
  document.removeEventListener('load', loadCanvas, true);
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

async function openEditor(overrides: Partial<Page> = {}) {
  render(<PageEditor page={{ ...page, ...overrides }} mode="edit" articleBasePath="articles" authors={[author]} editorUserId="editor" />);
  const name = overrides.template === 'default' ? 'Use sections' : 'Visual editor';
  fireEvent.click(screen.getByRole('button', { name }));
  const editor = within(await screen.findByRole('dialog', { name: 'Visual editor' }));
  const button = (name: string | RegExp) => editor.getByRole('button', { name });
  const click = (name: string | RegExp) => fireEvent.click(button(name));
  const change = (before: string, value: string) => fireEvent.change(editor.getByDisplayValue(before), { target: { value } });
  return { editor, button, click, change };
}

describe('Visual page editor', () => {
  it('renders an isolated draft and switches device widths without changing the page', async () => {
    const { editor, button, click } = await openEditor();
    const frame = await editor.findByTitle('Desktop visual canvas');
    expect(frame).toHaveAttribute('sandbox', 'allow-same-origin');
    expect(frame).toHaveAttribute('srcdoc', html);
    expect(frame).toHaveStyle({ width: '1280px' });
    for (const [device, width] of [['Tablet', '768px'], ['Phone', '390px']]) {
      click(device);
      expect(button(device)).toHaveAttribute('aria-pressed', 'true');
      expect(editor.getByTitle(device + ' visual canvas')).toHaveStyle({ width });
    }
    expect(preview).toHaveBeenCalledOnce();
    expect(button('Save changes')).toBeDisabled();
    expect(button('Undo')).toBeDisabled();
  });

  it('defaults to the theme scale on the home hero and grid, preserving explicit choices until reset', async () => {
    const { button, click, editor } = await openEditor();
    expect(button('theme')).toHaveAttribute('aria-pressed', 'true');
    click('editorial');
    click(/Highlights/);
    expect(button('theme')).toHaveAttribute('aria-pressed', 'true');
    click(/Start here/);
    expect(button('editorial')).toHaveAttribute('aria-pressed', 'true');
    click('Reset design');
    expect(button('theme')).toHaveAttribute('aria-pressed', 'true');
    await editor.findByTitle('Desktop visual canvas');
    expect(save).not.toHaveBeenCalled();
  });

  it('flags a small library image only when it fills the cinematic hero', async () => {
    const sections = page.sections!.map(section => section.type === 'hero' ? {
      ...section, content: { ...section.content, imageWidth: 800, imageHeight: 460 }
    } : section);
    const { click, editor } = await openEditor({ sections });
    expect(editor.getByText(/800 × 460 pixels/)).toBeInTheDocument();
    click('split');
    expect(editor.queryByText(/800 × 460 pixels/)).toBeNull();
    await editor.findByTitle('Desktop visual canvas');
  });

  it('keeps mode changes local to the canvas without dirtying or reloading the draft', async () => {
    const { button, click, editor } = await openEditor();
    const frame = await editor.findByTitle<HTMLIFrameElement>('Desktop visual canvas');
    const root = frame.contentDocument!.documentElement;
    click('Preview in dark mode');
    expect(root).toHaveClass('dark');
    expect(document.documentElement).not.toHaveClass('dark');
    click('Phone');
    expect(root.dataset.themeMode).toBe('dark');
    click('Preview in light mode');
    expect(root).not.toHaveClass('dark');
    expect(button('Save changes')).toBeDisabled();
    expect(button('Undo')).toBeDisabled();
    expect(preview).toHaveBeenCalledOnce();
  });

  it('previews an orbit pause and restores automatic focus without changing other design choices', async () => {
    const hero = '<div class="page-hero"><label class="orbit-control"><input type="checkbox"></label></div>';
    preview.mockResolvedValueOnce(new Response(hero, { headers: { 'X-AdAstro-Preview': '1' } }));
    const { button, click, editor } = await openEditor();
    const frame = await editor.findByTitle<HTMLIFrameElement>('Desktop visual canvas');
    await editor.findByRole('button', { name: 'Pause preview motion' });
    click('Pause preview motion');
    expect(frame.contentDocument!.querySelector('input')).toBeChecked();
    expect(button('Save changes')).toBeDisabled();
    expect(preview).toHaveBeenCalledOnce();
    click('Play preview motion');
    expect(frame.contentDocument!.querySelector('input')).not.toBeChecked();
    click('editorial');
    const focus = editor.getByRole('slider', { name: 'Image focus' });
    expect(focus).toHaveAttribute('aria-valuetext', 'Auto');
    fireEvent.change(focus, { target: { value: '75' } });
    expect(focus).toHaveAttribute('aria-valuetext', '75%');
    click('Use automatic focus');
    expect(focus).toHaveAttribute('aria-valuetext', 'Auto');
    click('Save changes');
    await editor.findByText('No changes');
    expect(save.mock.calls[0][0].sections[0].content).toEqual({
      ...page.sections![0].content, design: { typography: 'editorial' }
    });
  });

  it('rejects non-preview responses and retries with the current unsaved content', async () => {
    preview.mockResolvedValueOnce(new Response('<html>Sign in</html>'));
    const { editor, click, change } = await openEditor();
    expect(await editor.findByRole('alert')).toHaveTextContent('Preview unavailable');
    expect(editor.queryByTitle('Desktop visual canvas')).not.toBeInTheDocument();
    click('Content');
    change('Start here', 'Unpublished');
    click('Retry');
    await editor.findByTitle('Desktop visual canvas');
    expect(preview.mock.calls.at(-1)?.[0]).toMatchObject({
      kind: 'page', payload: { sections: [{ content: { heading: 'Unpublished' } }, { id: 'grid' }] }
    });
    expect(save).not.toHaveBeenCalled();
  });

  it('selects a section and edits its heading in the canvas, keeping the inspector and classic form in sync', async () => {
    const { editor, click } = await openEditor();
    const frame = await editor.findByTitle<HTMLIFrameElement>('Desktop visual canvas');
    const doc = frame.contentDocument!;
    await waitFor(() => expect(doc.querySelector('a')).not.toHaveAttribute('href'));
    const heading = doc.querySelector('h2')!;
    fireEvent.click(heading);
    expect(editor.getByLabelText('Selected section')).toHaveValue('1');
    fireEvent.doubleClick(heading);
    heading.textContent = 'Edited on canvas';
    fireEvent.input(heading);
    fireEvent.blur(heading);
    click('Content');
    expect(editor.getByDisplayValue('Edited on canvas')).toBeInTheDocument();
    click('Page');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByDisplayValue('Edited on canvas')).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
  });

  it('dismisses only the top dialog on Escape and preserves edits when returning to page settings', async () => {
    const { editor, click, change } = await openEditor();
    click('Content');
    change('Start here', 'Unsaved hero');
    click('Choose image');
    const picker = await screen.findByRole('dialog', { name: 'Media Library' });
    fireEvent.keyDown(picker, { key: 'Escape' });
    expect(picker).not.toBeInTheDocument();
    expect(editor.getByDisplayValue('Unsaved hero')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByDisplayValue('Unsaved hero')).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
  });

  it('previews unsaved hero styling, resets it without losing content and saves grid controls as typed values', async () => {
    const { editor, button, click } = await openEditor({ status: 'published' });
    expect(button('cinematic')).toHaveAttribute('aria-pressed', 'true');
    click('split');
    click('still');
    click('ink');
    click('generous');
    click('Undo');
    expect(button('standard')).toHaveAttribute('aria-pressed', 'true');
    expect(button('ink')).toHaveAttribute('aria-pressed', 'true');
    click('Redo');
    fireEvent.change(editor.getByRole('slider', { name: 'Image focus' }), { target: { value: '72' } });
    await waitFor(() => expect(preview.mock.calls.at(-1)?.[0]).toMatchObject({
      kind: 'page', payload: { sections: [
        { content: {
          heading: 'Start here', layout: 'split', motion: 'still', focalPoint: 72,
          design: { surface: 'ink', spacing: 'generous' }
        } }, { id: 'grid' }
      ] }
    }));
    expect(save).not.toHaveBeenCalled();
    click('Reset design');
    click(/Highlights/);
    click('lines');
    click('4');
    click('center');
    click('Update live page');
    await editor.findByText('No changes');
    expect(save.mock.calls[0][0]).toMatchObject({
      expectedUpdatedAt: created.toISOString(), status: 'published',
      sections: [{ id: 'hero' }, { id: 'grid', content: { columns: 4, treatment: 'lines', design: { align: 'center' } } }]
    });
    expect(save.mock.calls[0][0].sections[0].content).toEqual(page.sections![0].content);
    expect(button('Update live page')).toBeDisabled();
    // Clearing the history runs after the new server timestamp is committed.
    await waitFor(() => expect(button('Undo')).toBeDisabled());
  });

  it('moves sections by button and drag, restores selection through history and drops redo after a new edit', async () => {
    const { editor, button, click } = await openEditor();
    const selected = editor.getByLabelText('Selected section');
    expect(button('Move up')).toBeDisabled();
    click('Move down');
    expect(selected).toHaveValue('1');
    expect(button('Move down')).toBeDisabled();
    click('Undo');
    expect(selected).toHaveValue('0');
    expect(button('Save changes')).toBeDisabled();
    click('Redo');
    expect(selected).toHaveValue('1');
    click('Undo');
    const dataTransfer = { setData: vi.fn() };
    fireEvent.dragStart(button(/Highlights/), { dataTransfer });
    fireEvent.drop(button(/Start here/), { dataTransfer });
    expect(button('Redo')).toBeDisabled();
    expect(button(/Highlights/)).toHaveAttribute('aria-pressed', 'true');
    click('Save changes');
    await editor.findByText('No changes');
    expect(save.mock.calls[0][0].sections).toMatchObject([{ id: 'grid', orderIndex: 0 }, { id: 'hero', orderIndex: 1 }]);
  });

  it('duplicates independently, keeps work on conflict and uses the returned section ID on subsequent saves', async () => {
    save.mockResolvedValueOnce(Response.json({ error: 'Page changed.' }, { status: 409 }));
    const { editor, button, click, change } = await openEditor();
    click('Duplicate section');
    change('Start here', 'Second hero');
    click('Save changes');
    expect(await editor.findByRole('alert')).toHaveTextContent('Page changed.');
    expect(editor.getByDisplayValue('Second hero')).toBeInTheDocument();
    expect(button('Undo')).toBeEnabled();
    expect(save.mock.calls[0][0].sections[1]).not.toHaveProperty('id');
    click('Save changes');
    await editor.findByText('No changes');
    change('Second hero', 'Revised copy');
    click('Save changes');
    await editor.findByText('No changes');
    expect(save.mock.calls[2][0]).toMatchObject({
      expectedUpdatedAt: savedAt.toISOString(),
      sections: [
        { id: 'hero', orderIndex: 0, content: { heading: 'Start here' } },
        { id: 'new-1', orderIndex: 1, content: { heading: 'Revised copy', imageAlt: 'Sunrise' } },
        { id: 'grid', orderIndex: 2 }
      ]
    });
  });

  it('inserts into a classic page, removes and restores a section, and retains the original blocks', async () => {
    const blocks = [{ type: 'paragraph', data: { text: 'Keep this paragraph' } }];
    const { editor, click, change } = await openEditor({ template: 'default', sections: [], contentBlocks: { blocks } });
    click(/^Hero \+ CTA/);
    change('Design a hero section', 'New intro');
    fireEvent.click(editor.getAllByRole('button', { name: 'Add section' })[0]);
    click(/^CTA banner/);
    click('Remove section');
    expect(editor.queryByDisplayValue('Ready to continue?')).not.toBeInTheDocument();
    click('Undo');
    expect(editor.getByDisplayValue('Ready to continue?')).toBeInTheDocument();
    click('Save changes');
    await editor.findByText('No changes');
    expect(save.mock.calls[0][0]).toMatchObject({
      template: 'landing', blocks: { blocks },
      sections: [{ type: 'hero', orderIndex: 0, content: { heading: 'New intro' } }, { type: 'cta', orderIndex: 1 }]
    });
  });

  it('resets a custom crop when a hero image changes', async () => {
    const { click, editor, change } = await openEditor();
    fireEvent.change(editor.getByRole('slider', { name: 'Vertical focus' }), { target: { value: '24' } });
    click('Content');
    change('/sun.jpg', '/moon.jpg');
    click('Design');
    expect(editor.getByRole('slider', { name: 'Vertical focus' })).toHaveAttribute('aria-valuetext', 'Auto');
    click('Save changes');
    await editor.findByText('No changes');
    const hero = save.mock.calls[0][0].sections[0].content;
    expect(hero.imageUrl).toBe('/moon.jpg');
    expect(hero).not.toHaveProperty('focalPoint');
    expect(hero).not.toHaveProperty('focalPointY');
  });

  it.each(['blog', 'articles'])('warns about repeated articles on the %s archive regardless of template', async slug => {
    const { editor, click } = await openEditor({ slug, template: 'landing' });
    fireEvent.click(editor.getAllByRole('button', { name: 'Add section' })[0]);
    click(/^Latest articles/);
    expect(editor.getByText(/already has an article archive/)).toBeVisible();
    await editor.findByTitle('Desktop visual canvas');
  });

  it('returns keyboard focus on cancel and inserts an editable composition as one undo step', async () => {
    const { editor, button, click } = await openEditor();
    const add = editor.getAllByRole('button', { name: 'Add section' })[0];
    fireEvent.click(add);
    expect(button('Sections')).toHaveFocus();
    fireEvent.keyDown(button('Sections'), { key: 'Escape' });
    expect(add).toHaveFocus();
    expect(button('Undo')).toBeDisabled();
    fireEvent.click(add);
    click('Compositions');
    click(/^Journal/);
    expect(editor.getByLabelText('Selected section')).toHaveValue('1');
    expect(editor.getByDisplayValue('Field notes')).toBeInTheDocument();
    click('Undo');
    expect(editor.queryByDisplayValue('Field notes')).not.toBeInTheDocument();
    expect(button('Save changes')).toBeDisabled();
    click('Redo');
    click('Save changes');
    await editor.findByText('No changes');
    expect(save.mock.calls[0][0].sections).toMatchObject([
      { id: 'hero', orderIndex: 0 },
      { type: 'hero', orderIndex: 1, content: { heading: 'Field notes' } },
      { type: 'article_feed', orderIndex: 2, content: { layout: 'magazine', count: 3 } },
      { id: 'grid', orderIndex: 3 }
    ]);
  });

  it('copies compatible style settings without replacing the other section’s layout, media or feed settings', async () => {
    const { editor, click, button } = await openEditor();
    expect(button('Paste style')).toBeDisabled();
    click('split');
    click('ink');
    click('editorial');
    fireEvent.change(editor.getByRole('slider', { name: 'Image focus' }), { target: { value: '71' } });
    fireEvent.change(editor.getByRole('slider', { name: 'Vertical focus' }), { target: { value: '34' } });
    click('Copy style');
    fireEvent.click(editor.getAllByRole('button', { name: 'Add section' })[0]);
    click(/^Latest articles/);
    fireEvent.change(editor.getByLabelText(/Articles to show/), { target: { value: '5' } });
    fireEvent.click(editor.getByLabelText('Show images'));
    click('Design');
    click('list');
    click('Paste style');
    expect(button('ink')).toHaveAttribute('aria-pressed', 'true');
    expect(button('list')).toHaveAttribute('aria-pressed', 'true');
    click('Save changes');
    await editor.findByText('No changes');
    const [hero, feed] = save.mock.calls[0][0].sections;
    expect(hero.content).toMatchObject({ imageUrl: '/sun.jpg', focalPoint: 71, focalPointY: 34 });
    expect(feed.content).toMatchObject({
      layout: 'list', count: 5, showImages: false, design: { surface: 'ink', typography: 'editorial' }
    });
    for (const field of ['focalPoint', 'focalPointY', 'imageUrl', 'motion']) expect(feed.content).not.toHaveProperty(field);
  });
});
