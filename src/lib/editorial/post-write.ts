import { z } from 'zod';
import type { AuthUser } from '../auth/auth-helpers.js';
import { ConflictError, ValidationError } from '../database/connection.js';

const isoTimestamp = z.iso.datetime({ offset: true });

export function postEditConditions(
  expectedUpdatedAt: unknown,
  currentUpdatedAt: Date | undefined,
  user: Pick<AuthUser, 'role' | 'authorId'>
) {
  const parsed = isoTimestamp.optional().safeParse(expectedUpdatedAt);
  if (!parsed.success) throw new ValidationError('expectedUpdatedAt must be an ISO timestamp.');
  return {
    expectedUpdatedAt: parsed.data ?? currentUpdatedAt?.toISOString(),
    expectedAuthorId: user.role === 'author' ? user.authorId : undefined
  };
}

export function postEditError(error: unknown): Response | undefined {
  if (error instanceof ConflictError || error instanceof ValidationError) {
    return Response.json({ error: error.message, message: error.message }, {
      status: error instanceof ConflictError ? 409 : 400
    });
  }
}
