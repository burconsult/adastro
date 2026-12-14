import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { DraftPreview } from '../DraftPreview';

afterEach(() => vi.unstubAllGlobals());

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

  it('never embeds a sign-in page or other unexpected successful response', async () => {
    open(new Response('<p>Sign in</p>'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Preview unavailable');
    expect(screen.queryByTitle(/draft preview/i)).toBeNull();
  });
});
