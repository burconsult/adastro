import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { DraftPreview } from '../DraftPreview';

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.classList.remove('dark');
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.themePreview;
});

function open(response: Response) {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  const fetch = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetch);
  render(<DraftPreview kind="page" payload={{ title: 'Draft' }} />);
  fireEvent.click(screen.getByText('Preview draft'));
  return fetch;
}

describe('preview dialog', () => {
  it('posts current fields once and changes viewport locally in a script-free sandbox', async () => {
    const fetch = open(new Response('<h1>Draft</h1>', { headers: { 'X-AdAstro-Preview': '1' } }));
    const frame = await screen.findByTitle('Desktop draft preview');
    expect(frame).toHaveAttribute('sandbox', 'allow-same-origin');
    expect(frame).toHaveAttribute('srcdoc', '<h1>Draft</h1>');
    expect(fetch).toHaveBeenCalledWith('/api/admin/preview', expect.objectContaining({
      method: 'POST', cache: 'no-store', body: JSON.stringify({ kind: 'page', payload: { title: 'Draft' } })
    }));
    fireEvent.click(screen.getByText('Phone'));
    expect(screen.getByTitle('Phone draft preview')).toHaveStyle({ width: '390px' });
    expect(fetch).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('Close'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('renders the inspected theme and toggles only the sandbox without another request', async () => {
    const root = document.documentElement;
    root.dataset.theme = 'pulse';
    root.dataset.themePreview = 'true';
    root.classList.add('dark');
    const fetch = open(new Response('<h1>Draft</h1>', { headers: { 'X-AdAstro-Preview': '1' } }));
    const frame = await screen.findByTitle<HTMLIFrameElement>('Desktop draft preview');
    expect(fetch.mock.calls[0][1].headers).toMatchObject({
      'X-AdAstro-Preview-Theme': 'pulse', 'X-AdAstro-Preview-Mode': 'dark'
    });
    fireEvent.load(frame);
    const previewRoot = frame.contentDocument!.documentElement;
    expect(previewRoot).toHaveClass('dark');
    fireEvent.click(screen.getByRole('button', { name: 'Preview in light mode' }));
    expect(previewRoot).not.toHaveClass('dark');
    expect(previewRoot.dataset.themeMode).toBe('light');
    expect(root).toHaveClass('dark');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('pauses every orbit in the sandbox without enabling its scripts or posting the draft again', async () => {
    const hero = '<div class="page-hero"><label class="orbit-control"><input type="checkbox"></label></div>';
    const fetch = open(new Response(hero.repeat(2), { headers: { 'X-AdAstro-Preview': '1' } }));
    const frame = await screen.findByTitle<HTMLIFrameElement>('Desktop draft preview');
    // jsdom does not populate iframe documents from srcdoc.
    const doc = frame.contentDocument!;
    doc.body.innerHTML = frame.srcdoc;
    doc.body.inert = true;
    fireEvent.load(frame);
    fireEvent.click(screen.getByRole('button', { name: 'Pause preview motion' }));
    expect(doc.querySelectorAll('input:checked')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Play preview motion' }));
    expect(doc.querySelectorAll('input:checked')).toHaveLength(0);
    expect(frame).toHaveAttribute('sandbox', 'allow-same-origin');
    expect(doc.body.inert).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('never embeds a sign-in page or other unexpected successful response', async () => {
    open(new Response('<p>Sign in</p>'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Preview unavailable');
    expect(screen.queryByTitle(/draft preview/i)).toBeNull();
  });
});
