import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { normalizePageSections } from '@/lib/pages/sections';
import { SectionLibrary } from '../SectionLibrary';
import { createDefaultSection, SECTION_OPTIONS, type SectionDefinition } from '../sectionModel';

const button = (name: RegExp | string) => screen.getByRole('button', { name });

describe('Section library', () => {
  it('inserts the same default content as the classic picker for every section', () => {
    const insert = vi.fn();
    render(<SectionLibrary onInsert={insert} />);
    expect(button('Sections')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    for (const { value, label } of SECTION_OPTIONS) {
      const option = button(label);
      expect(option.querySelector('svg.ve-diagram')).toHaveAttribute('aria-hidden', 'true');
      fireEvent.click(option);
      expect(insert).toHaveBeenLastCalledWith([createDefaultSection(value, 0)]);
    }
  });

  it('changes the view without inserting and cancels with Escape', () => {
    const insert = vi.fn();
    const cancel = vi.fn();
    render(<SectionLibrary onInsert={insert} onCancel={cancel} />);
    expect(button('Sections')).toHaveFocus();
    fireEvent.click(button('Compositions'));
    expect(button('Sections')).toHaveAttribute('aria-pressed', 'false');
    expect(button('Compositions')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: 'Latest articles' })).toBeNull();
    fireEvent.keyDown(button(/^Journal/), { key: 'Escape' });
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(insert).not.toHaveBeenCalled();
  });

  it.each([
    ['Journal', ['hero', 'article_feed']],
    ['Launch', ['hero', 'feature_grid']],
    ['Profile', ['hero', 'rich_text', 'info_blocks']]
  ] as const)('inserts %s as an independent, valid group', (name, types) => {
    const insert = vi.fn<(items: SectionDefinition[]) => void>();
    render(<SectionLibrary onInsert={insert} />);
    fireEvent.click(button('Compositions'));
    const option = button(new RegExp('^' + name));
    expect(within(option).getByText(types.length + ' sections')).toBeVisible();
    fireEvent.click(option);
    expect(insert).toHaveBeenCalledTimes(1);
    const items = insert.mock.calls[0][0];
    expect(items.map(item => item.type)).toEqual(types);
    expect(items.map(item => item.orderIndex)).toEqual(types.map((_, i) => i));
    expect(normalizePageSections(items)).toEqual(items);
    fireEvent.click(option);
    const next = insert.mock.calls[1][0];
    expect(next).toEqual(items);
    items.forEach((item, i) => expect(next[i].content).not.toBe(item.content));
  });
});
