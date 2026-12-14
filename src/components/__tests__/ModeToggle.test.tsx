import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ModeToggle from '../ModeToggle';
import { THEME_MODE_STORAGE_KEY, THEME_PREVIEW_MODE_KEY } from '@/lib/themes/runtime';

describe('ModeToggle', () => {
  const root = document.documentElement;
  let media: EventTarget & { matches: boolean };

  beforeEach(() => {
    media = Object.assign(new EventTarget(), { matches: false });
    vi.stubGlobal('matchMedia', () => media);
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    root.classList.remove('dark');
    root.style.colorScheme = '';
    delete root.dataset.themeMode;
    delete root.dataset.themeModeDefault;
    delete root.dataset.themePreview;
  });

  it('uses the pre-paint preview and keeps changes separate from the reader preference', () => {
    localStorage.setItem(THEME_MODE_STORAGE_KEY, 'light');
    localStorage.setItem(THEME_PREVIEW_MODE_KEY, 'dark');
    root.dataset.themeMode = 'dark';
    root.dataset.themePreview = 'true';
    root.classList.add('dark');
    render(<ModeToggle />);
    expect(root).toHaveClass('dark');
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: THEME_MODE_STORAGE_KEY })); });
    expect(root).toHaveClass('dark');

    const button = screen.getByRole('button', { name: 'Toggle theme' });
    fireEvent.click(button);
    expect(root).not.toHaveClass('dark');
    expect(localStorage.getItem(THEME_PREVIEW_MODE_KEY)).toBe('light');
    fireEvent.click(button);
    expect(root).toHaveClass('dark');
    expect(localStorage.getItem(THEME_MODE_STORAGE_KEY)).toBe('light');
  });

  it('follows system changes until an explicit preference is selected', () => {
    root.dataset.themeMode = 'system';
    render(<ModeToggle />);
    media.matches = true;
    act(() => { media.dispatchEvent(new Event('change')); });
    expect(root).toHaveClass('dark');
    expect(root.dataset.themeMode).toBe('system');
    expect(localStorage.getItem(THEME_MODE_STORAGE_KEY)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Toggle theme' }));
    expect(root).not.toHaveClass('dark');
    expect(localStorage.getItem(THEME_MODE_STORAGE_KEY)).toBe('light');
    act(() => { media.dispatchEvent(new Event('change')); });
    expect(root).not.toHaveClass('dark');
  });

  it('applies changes from another tab and restores the site mode when cleared', () => {
    root.dataset.themeModeDefault = 'dark';
    root.dataset.themeMode = 'dark';
    root.classList.add('dark');
    render(<ModeToggle />);
    expect(root).toHaveClass('dark');
    expect(localStorage.getItem(THEME_MODE_STORAGE_KEY)).toBeNull();

    localStorage.setItem(THEME_MODE_STORAGE_KEY, 'light');
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: THEME_MODE_STORAGE_KEY })); });
    expect(root).not.toHaveClass('dark');
    localStorage.clear();
    act(() => { window.dispatchEvent(new StorageEvent('storage')); });
    expect(root).toHaveClass('dark');
    expect(localStorage.getItem(THEME_MODE_STORAGE_KEY)).toBeNull();
  });
});
