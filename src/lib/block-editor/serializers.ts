import type { BaseBlockNode, BlockChild, BlockNode, PostContentBlocks, TextNode } from '../types/block-editor.js';
import { isBlockNode, isTextNode } from '../types/block-editor.js';

const BLOCK_WRAPPERS = {
  bold: ['<strong>', '</strong>'],
  italic: ['<em>', '</em>'],
  underline: ['<u>', '</u>'],
  code: ['<code>', '</code>'],
  link: ['<a href="%s">', '</a>']
} as const;

type MarkTypeKey = keyof typeof BLOCK_WRAPPERS;

type Serializable = PostContentBlocks | BlockNode | BlockChild | TextNode | undefined | null;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeAttribute(value: string): string {
  return escapeHtml(value).replace(/`/g, '&#96;');
}

function wrapWithMarks(node: TextNode): string {
  let output = escapeHtml(node.text);

  for (const mark of node.marks ?? []) {
    const type = mark.type as MarkTypeKey;
    if (!BLOCK_WRAPPERS[type]) continue;

    if (type === 'link') {
      const href = mark.attrs?.href ? escapeAttribute(mark.attrs.href) : '#';
      const [open, close] = BLOCK_WRAPPERS[type];
      output = `${open.replace('%s', href)}${output}${close}`;
      continue;
    }

    const [open, close] = BLOCK_WRAPPERS[type];
    output = `${open}${output}${close}`;
  }

  return output;
}

function renderChildren(children: BlockChild[] | undefined): string {
  if (!children || children.length === 0) return '';
  return children.map((child) => renderNode(child)).join('');
}

function renderListItems(children: BlockChild[] | undefined): string {
  if (!children || children.length === 0) return '';
  return children
    .map((child) => {
      if (isBlockNode(child)) {
        return `<li>${renderChildren(child.content)}</li>`;
      }
      return `<li>${wrapWithMarks(child)}</li>`;
    })
    .join('');
}

function readTextAttribute(node: BaseBlockNode, key: string): string {
  const attrs = node.attrs;
  if (!attrs || typeof attrs !== 'object' || !Object.hasOwn(attrs, key)) return '';
  const value: unknown = Reflect.get(attrs, key);
  return typeof value === 'string' ? value : '';
}

function renderBlock(node: BaseBlockNode): string {
  switch (node.type) {
    case 'paragraph': {
      const content = renderChildren(node.content);
      const align = readTextAttribute(node, 'align');
      const attrs = align ? ` data-align="${escapeAttribute(align)}"` : '';
      return `<p${attrs}>${content}</p>`;
    }
    case 'heading': {
      const level = node.attrs && 'level' in node.attrs ? Number(node.attrs.level) : 2;
      const headingLevel = Number.isInteger(level) && level >= 1 && level <= 6 ? level : 2;
      const content = renderChildren(node.content);
      return `<h${headingLevel}>${content}</h${headingLevel}>`;
    }
    case 'list': {
      const ordered = Boolean(node.attrs && 'ordered' in node.attrs && node.attrs.ordered);
      const start = node.attrs && 'start' in node.attrs && node.attrs.start ? Number(node.attrs.start) : undefined;
      const tag = ordered ? 'ol' : 'ul';
      const startAttr = ordered && start && start > 1 ? ` start="${start}"` : '';
      return `<${tag}${startAttr}>${renderListItems(node.content)}</${tag}>`;
    }
    case 'quote': {
      const content = renderChildren(node.content);
      const source = readTextAttribute(node, 'cite');
      const cite = source ? ` cite="${escapeAttribute(source)}"` : '';
      return `<blockquote${cite}>${content}</blockquote>`;
    }
    case 'image': {
      const url = readTextAttribute(node, 'url');
      if (!url) return '';
      const alt = readTextAttribute(node, 'alt');
      const caption = readTextAttribute(node, 'caption');
      const figcaption = caption ? `<figcaption>${escapeHtml(caption)}</figcaption>` : '';
      return `<figure><img src="${escapeAttribute(url)}" alt="${escapeAttribute(alt)}" />${figcaption}</figure>`;
    }
    case 'embed': {
      const html = readTextAttribute(node, 'html');
      if (html) return html;
      const url = readTextAttribute(node, 'url');
      if (!url) return '';
      const title = readTextAttribute(node, 'title') || 'Embedded content';
      return `<iframe src="${escapeAttribute(url)}" title="${escapeAttribute(title)}" loading="lazy" allowfullscreen></iframe>`;
    }
    case 'callout': {
      const tone = readTextAttribute(node, 'tone');
      const icon = readTextAttribute(node, 'icon');
      const title = readTextAttribute(node, 'title');
      const toneAttr = tone ? ` data-tone="${escapeAttribute(tone)}"` : '';
      const iconHtml = icon ? `<span class="callout-icon">${escapeHtml(icon)}</span>` : '';
      const titleHtml = title ? `<strong class="callout-title">${escapeHtml(title)}</strong>` : '';
      const content = renderChildren(node.content);
      return `<aside class="callout"${toneAttr}>${iconHtml}${titleHtml}${content}</aside>`;
    }
    case 'divider':
      return '<hr />';
    default:
      return `<div data-block-type="${escapeAttribute(node.type)}">${renderChildren(node.content)}</div>`;
  }
}

function renderNode(node: Serializable): string {
  if (!node) return '';
  if (Array.isArray(node)) {
    return node.map((child) => renderNode(child)).join('');
  }
  if (isTextNode(node)) {
    return wrapWithMarks(node);
  }
  if (isBlockNode(node)) {
    return renderBlock(node);
  }
  return '';
}

export function normalizeBlocks(input: unknown): PostContentBlocks {
  if (!Array.isArray(input)) return [];
  return input.filter((node): node is BlockNode => Boolean(node) && typeof node === 'object' && 'type' in node);
}

export function blocksToPlainText(blocks: PostContentBlocks): string {
  const collect = (nodes: Serializable, parts: string[]) => {
    if (!nodes) return;
    if (Array.isArray(nodes)) {
      nodes.forEach((node) => collect(node, parts));
      return;
    }
    if (isTextNode(nodes)) {
      parts.push(nodes.text);
      return;
    }
    if (isBlockNode(nodes)) {
      collect(nodes.content ?? [], parts);
    }
  };

  const parts: string[] = [];
  collect(blocks, parts);
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

export function blocksToHtml(blocks: PostContentBlocks): string {
  if (!Array.isArray(blocks) || blocks.length === 0) return '';
  return blocks.map((block) => renderNode(block)).join('');
}

export function blocksToMarkdown(blocks: PostContentBlocks): string {
  if (!Array.isArray(blocks) || blocks.length === 0) {
    return '';
  }

  const renderMarkdown = (node: BlockNode): string => {
    if (isTextNode(node)) {
      return node.text;
    }

    const inner = (node.content ?? []).map(renderMarkdown).join(node.type === 'list' ? '\n' : '');

    switch (node.type) {
      case 'paragraph':
        return `${inner}\n\n`;
      case 'heading': {
        const level = node.attrs && 'level' in node.attrs ? Number(node.attrs.level) : 2;
        const headingLevel = Number.isInteger(level) && level >= 1 && level <= 6 ? level : 2;
        return `${'#'.repeat(headingLevel)} ${inner}\n\n`;
      }
      case 'list': {
        const ordered = Boolean(node.attrs && 'ordered' in node.attrs && node.attrs.ordered);
        return (node.content ?? [])
          .map((child, index) => {
            const prefix = ordered ? `${index + 1}. ` : '- ';
            return `${prefix}${renderMarkdown(child).trim()}`;
          })
          .join('\n') + '\n\n';
      }
      case 'quote':
        return (node.content ?? [])
          .map((child) => `> ${renderMarkdown(child).trim()}`)
          .join('\n') + '\n\n';
      case 'image': {
        if (!node.attrs || !('url' in node.attrs)) {
          return '';
        }
        const alt = 'alt' in node.attrs ? node.attrs.alt ?? '' : '';
        const title = 'caption' in node.attrs && node.attrs.caption ? ` "${node.attrs.caption}"` : '';
        return `![${alt}](${node.attrs.url}${title})\n\n`;
      }
      case 'callout':
        return `> **${node.attrs && 'title' in node.attrs && node.attrs.title ? node.attrs.title : 'Note'}** ${inner}\n\n`;
      case 'divider':
        return `---\n\n`;
      case 'embed':
        if (!node.attrs || !('url' in node.attrs)) {
          return '';
        }
        return `${node.attrs.url}\n\n`;
      default:
        return `${inner}\n\n`;
    }
  };

  return blocks.map(renderMarkdown).join('').trim();
}

export function markdownToBlocks(markdown: string): PostContentBlocks {
  const trimmed = markdown?.trim();
  if (!trimmed) return [];

  return [
    {
      id: generateBlockId(),
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: trimmed
        }
      ]
    }
  ];
}

export function ensureContentFallback(blocks: PostContentBlocks, fallbackContent: string): string {
  const html = blocksToHtml(blocks);
  if (html.trim()) {
    return html;
  }
  return fallbackContent;
}

export function generateBlockId(): string {
  const maybeCrypto = typeof globalThis !== 'undefined' ? (globalThis as { crypto?: { randomUUID?: () => string } }).crypto : undefined;
  if (maybeCrypto?.randomUUID) {
    return maybeCrypto.randomUUID();
  }
  const random = Math.floor(Math.random() * 1_000_000);
  return `block-${Date.now()}-${random}`;
}
