import type { APIRoute } from 'astro';
import { PageRepository, type UpdatePage } from '@/lib/database/repositories/page-repository';
import { requireAuthor } from '@/lib/auth/auth-helpers';
import { normalizePageSections, pageTemplatePatch, parseExpectedUpdatedAt } from '@/lib/pages/sections';
import { pageBodyPatch, pageWriteError } from '@/lib/pages/write';
import { recordAuditEvent } from '@/lib/audit';

const resolvePageAction = (previousStatus: string, nextStatus: string): string => {
  if (nextStatus === 'published' && previousStatus !== 'published') return 'page.publish';
  if (previousStatus === 'published' && nextStatus !== 'published') return 'page.unpublish';
  return 'page.update';
};

export const GET: APIRoute = async ({ params, request }) => {
  try {
    const user = await requireAuthor(request);
    if (user.role === 'author' && !user.authorId) {
      return new Response(JSON.stringify({ error: 'Author profile not found' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const { id } = params;
    if (!id) {
      return new Response(JSON.stringify({ error: 'Page ID is required' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const pageRepo = new PageRepository(true);
    const page = await pageRepo.findByIdWithRelations(id);
    if (!page) {
      return new Response(JSON.stringify({ error: 'Page not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    if (user.role === 'author' && page.author?.id !== user.authorId) {
      return new Response(JSON.stringify({ error: 'Forbidden' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    return new Response(JSON.stringify(page), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (error) {
    console.error('Error fetching page:', error);
    return new Response(JSON.stringify({
      error: 'Failed to fetch page',
      message: error instanceof Error ? error.message : 'Unknown error'
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
};

export const PUT: APIRoute = async ({ params, request }) => {
  try {
    const user = await requireAuthor(request);
    if (user.role === 'author' && !user.authorId) {
      return new Response(JSON.stringify({ error: 'Author profile not found' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const { id } = params;
    if (!id) {
      return new Response(JSON.stringify({ error: 'Page ID is required' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const data = await request.json();
    const pageRepo = new PageRepository(true);
    const existingPage = await pageRepo.findByIdWithRelations(id);
    if (!existingPage) {
      return new Response(JSON.stringify({ error: 'Page not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    if (user.role === 'author' && existingPage.author?.id !== user.authorId) {
      return new Response(JSON.stringify({ error: 'Forbidden' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const sections = data.sections === undefined ? undefined : normalizePageSections(data.sections);
    const template = pageTemplatePatch(data.template, sections, existingPage.template);

    const nextPublishedAt = data.publishedAt
      ? new Date(data.publishedAt)
      : data.status === 'published' && !existingPage.publishedAt
        ? new Date()
        : undefined;

    const updatePayload: UpdatePage = {
      title: data.title,
      slug: data.slug,
      locale: data.locale,
      status: data.status,
      template,
      ...pageBodyPatch(data, existingPage),
      excerpt: data.excerpt,
      seoMetadata: data.seoMetadata,
      publishedAt: nextPublishedAt,
      authorId: user.role === 'admin' ? data.authorId : user.authorId
    };

    const updated = await pageRepo.updateWithSections(id, updatePayload, sections, {
      actorAuthorId: user.authorId ?? updatePayload.authorId,
      expectedAuthorId: user.role === 'author' ? user.authorId : undefined,
      expectedUpdatedAt: parseExpectedUpdatedAt(data.expectedUpdatedAt) ?? existingPage.updatedAt?.toISOString()
    });
    await recordAuditEvent({
      actor: user,
      action: resolvePageAction(existingPage.status, updated.status),
      entityType: 'page',
      entityId: updated.id,
      entityLabel: updated.title,
      metadata: {
        previousStatus: existingPage.status,
        status: updated.status,
        locale: updated.locale,
        template: updated.template
      }
    });

    return new Response(JSON.stringify(updated), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (error) {
    const response = pageWriteError(error);
    if (response) return response;
    console.error('Error updating page:', error);
    return new Response(JSON.stringify({
      error: 'Failed to update page',
      message: error instanceof Error ? error.message : 'Unknown error'
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
};

export const DELETE: APIRoute = async ({ params, request }) => {
  try {
    const user = await requireAuthor(request);
    if (user.role === 'author' && !user.authorId) {
      return new Response(JSON.stringify({ error: 'Author profile not found' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const { id } = params;
    if (!id) {
      return new Response(JSON.stringify({ error: 'Page ID is required' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const pageRepo = new PageRepository(true);
    const existingPage = await pageRepo.findByIdWithRelations(id);
    if (!existingPage) {
      return new Response(JSON.stringify({ error: 'Page not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    if (user.role === 'author' && existingPage.author?.id !== user.authorId) {
      return new Response(JSON.stringify({ error: 'Forbidden' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    await pageRepo.delete(id);
    await recordAuditEvent({
      actor: user,
      action: 'page.delete',
      entityType: 'page',
      entityId: id,
      entityLabel: existingPage.title,
      metadata: { status: existingPage.status, locale: existingPage.locale }
    });

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (error) {
    console.error('Error deleting page:', error);
    return new Response(JSON.stringify({
      error: 'Failed to delete page',
      message: error instanceof Error ? error.message : 'Unknown error'
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
};
