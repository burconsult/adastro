import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { ProfileManager } from '../ProfileManager';

vi.mock('@/lib/features/ui', () => ({
  getProfileExtensions: () => []
}));

describe('ProfileManager', () => {
  const replace = vi.fn();

  afterEach(() => { vi.unstubAllGlobals(); });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('location', { ...window.location, replace });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      status: 401,
      ok: false,
      json: async () => ({ error: 'Authentication required' })
    }));
  });

  it('shows redirect notice when user is unauthenticated', async () => {
    render(<ProfileManager />);

    await waitFor(() => {
      expect(screen.getByText('Redirecting to sign in...')).toBeInTheDocument();
      expect(replace).toHaveBeenCalledWith('/auth/login?redirect=%2Fprofile');
    });
  });

  it('renders localized redirect notice when translations are provided', async () => {
    render(<ProfileManager messages={{ 'core.profile.redirecting': 'Videresender til innlogging...' }} />);

    await waitFor(() => {
      expect(screen.getByText('Videresender til innlogging...')).toBeInTheDocument();
    });
  });
});
