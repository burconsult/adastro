import { describe, expect, it } from 'vitest';
import {
  buildInvitePasswordSetupPath,
  canRoleAccessAdminPath,
  canUserAccessAdminPath,
  defaultPathForRole,
  resolveRoleSafeRedirect
} from '../access-policy';

describe('auth access policy', () => {
  it('resolves default paths by role', () => {
    expect(defaultPathForRole('admin')).toBe('/admin');
    expect(defaultPathForRole('author')).toBe('/admin/posts');
    expect(defaultPathForRole('reader')).toBe('/profile');
    expect(defaultPathForRole('unknown')).toBe('/profile');
  });

  it('enforces admin route access by role', () => {
    expect(canRoleAccessAdminPath('admin', '/admin/users')).toBe(true);
    expect(canRoleAccessAdminPath('author', '/admin/posts')).toBe(true);
    expect(canRoleAccessAdminPath('author', '/admin/media/upload')).toBe(true);
    expect(canRoleAccessAdminPath('author', '/admin/users')).toBe(false);
    expect(canRoleAccessAdminPath('reader', '/admin/posts')).toBe(false);
    expect(canRoleAccessAdminPath('reader', '/profile')).toBe(true);
  });

  it('requires an assigned author profile before entering the admin workspace', () => {
    for (const path of ['/admin/posts', '/admin/posts/new', '/admin/posts/edit/id', '/admin/pages', '/admin/pages/new', '/admin/pages/edit/id', '/admin/media']) {
      expect(canUserAccessAdminPath({ role: 'author' }, path)).toBe(false);
      expect(canUserAccessAdminPath({ role: 'author', authorId: ' ' }, path)).toBe(false);
      expect(canUserAccessAdminPath({ role: 'admin' }, path)).toBe(true);
      expect(canUserAccessAdminPath({ role: 'reader', authorId: 'a1' }, path)).toBe(false);
    }
    const author = { role: 'author', authorId: 'a1' };
    expect(canUserAccessAdminPath(author, '/admin/posts')).toBe(true);
    expect(canUserAccessAdminPath(author, '/admin/media')).toBe(true);
    expect(canUserAccessAdminPath(author, '/admin/pages')).toBe(false);
    expect(canUserAccessAdminPath({ role: 'author' }, '/profile')).toBe(true);
  });

  it('returns safe role-aware redirect paths', () => {
    expect(resolveRoleSafeRedirect('admin', '/admin/users')).toBe('/admin/users');
    expect(resolveRoleSafeRedirect('author', '/admin/users')).toBe('/admin/posts');
    expect(resolveRoleSafeRedirect('author', '/admin/posts/edit/123')).toBe('/admin/posts/edit/123');
    expect(resolveRoleSafeRedirect('reader', '/admin')).toBe('/profile');
    expect(resolveRoleSafeRedirect('reader', 'https://evil.example')).toBe('/profile');
    expect(resolveRoleSafeRedirect('reader', '/profile?tab=settings', { locale: 'nb' })).toBe('/nb/profile?tab=settings');
  });

  it('builds invite setup path with encoded next destination', () => {
    expect(buildInvitePasswordSetupPath('admin')).toBe('/auth/reset-password?next=%2Fadmin');
    expect(buildInvitePasswordSetupPath('author')).toBe('/auth/reset-password?next=%2Fadmin%2Fposts');
    expect(buildInvitePasswordSetupPath('reader')).toBe('/auth/reset-password?next=%2Fprofile');
    expect(buildInvitePasswordSetupPath('reader', { locale: 'nb' })).toBe('/nb/auth/reset-password?next=%2Fnb%2Fprofile');
  });
});
