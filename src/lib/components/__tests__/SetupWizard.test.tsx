import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import SetupWizard from '../SetupWizard';

const samplePayload = {
  generatedAt: new Date().toISOString(),
  setupCompleted: false,
  branding: { name: 'AdAstro', tagline: 'The Lightspeed CMS' },
  environment: {
    adapter: 'vercel',
    deploymentTarget: 'vercel' as const,
    siteUrl: 'https://example.com',
    expectedAuthCallbackUrl: 'https://example.com/en/auth/callback',
    expectedInviteRedirectUrl: 'https://example.com/en/auth/callback?redirect=%2Fen%2Fauth%2Freset-password%3Fnext%3D%252Fadmin',
    supabaseDashboardUrl: 'https://supabase.com/dashboard/project/example'
  },
  contentRouting: {
    articleBasePath: 'blog',
    articlePermalinkStyle: 'segment' as const
  },
  contentLocales: {
    defaultLocale: 'en',
    activeLocales: ['en'],
    availableLocales: ['en', 'nb', 'es', 'zh']
  },
  checks: [
    { id: 'env.supabaseUrl', label: 'SUPABASE_URL configured', status: 'ok' as const, detail: 'Configured.' },
    { id: 'env.supabasePublishableKey', label: 'SUPABASE_PUBLISHABLE_KEY configured', status: 'ok' as const, detail: 'Configured.' },
    { id: 'env.supabaseSecretKey', label: 'SUPABASE_SECRET_KEY configured', status: 'ok' as const, detail: 'Configured.' },
    { id: 'env.siteUrl', label: 'SITE_URL configured', status: 'ok' as const, detail: 'Configured.' },
    { id: 'db.coreSchema', label: 'Core schema migrated', status: 'ok' as const, detail: 'Ready.' }
  ],
  requiredEnv: ['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SECRET_KEY'],
  optionalEnv: ['SITE_URL', 'ASTRO_ADAPTER']
};

const createApiResponse = (payload: unknown, ok = true) => ({
  ok,
  json: () => Promise.resolve(payload)
});

const fetchMock = vi.fn();

describe('SetupWizard', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(createApiResponse(samplePayload));
    vi.stubGlobal('navigator', {
      clipboard: {
        writeText: vi.fn().mockResolvedValue(undefined)
      }
    });
  });

  it('loads and renders step-by-step wizard shell', async () => {
    render(<SetupWizard />);

    expect(screen.getByText('AdAstro - The Lightspeed CMS')).toBeInTheDocument();
    await screen.findByText('Step 1 of 5');

    expect(screen.getByRole('heading', { name: 'Environment + Docs' })).toBeInTheDocument();
    expect(screen.getByText(/Guided setup for Supabase \+ Vercel\./)).toBeInTheDocument();
  });

  it('switches provider-specific instructions when target is custom', async () => {
    fetchMock.mockResolvedValueOnce(createApiResponse({
      ...samplePayload,
      environment: {
        ...samplePayload.environment,
        adapter: 'custom',
        deploymentTarget: 'custom'
      }
    }));

    render(<SetupWizard />);
    await screen.findByRole('heading', { name: 'Environment + Docs' });

    fireEvent.click(screen.getByRole('button', { name: 'Netlify' }));
    expect(screen.getByRole('link', { name: 'Open Netlify Env Settings' })).toBeInTheDocument();
  });

  it('keeps target labels aligned with detected deployment target', async () => {
    fetchMock.mockResolvedValueOnce(createApiResponse({
      ...samplePayload,
      environment: {
        ...samplePayload.environment,
        adapter: 'vercel',
        deploymentTarget: 'netlify'
      }
    }));

    render(<SetupWizard />);
    await screen.findByText('Target detected: Netlify');

    expect(screen.getByText(/Guided setup for Supabase \+ Netlify\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Netlify Env Settings' })).toBeInTheDocument();
  });

  it('builds exact Netlify console links for netlify.app sites', async () => {
    fetchMock.mockResolvedValueOnce(createApiResponse({
      ...samplePayload,
      environment: {
        ...samplePayload.environment,
        adapter: 'netlify',
        deploymentTarget: 'netlify',
        siteUrl: 'https://adastro.netlify.app'
      }
    }));

    render(<SetupWizard />);
    await screen.findByText(/Guided setup for Supabase \+ Netlify\./);

    expect(screen.getByRole('link', { name: 'Open Netlify Env Settings' }))
      .toHaveAttribute('href', 'https://app.netlify.com/sites/adastro/configuration/env');
  });

  it('normalizes Netlify preview hosts back to the canonical site slug', async () => {
    fetchMock.mockResolvedValueOnce(createApiResponse({
      ...samplePayload,
      environment: {
        ...samplePayload.environment,
        adapter: 'netlify',
        deploymentTarget: 'netlify',
        siteUrl: 'https://69c2a50effebf12a496f29d4--adastro.netlify.app'
      }
    }));

    render(<SetupWizard />);
    await screen.findByText(/Guided setup for Supabase \+ Netlify\./);

    expect(screen.getByRole('link', { name: 'Open Netlify Env Settings' }))
      .toHaveAttribute('href', 'https://app.netlify.com/sites/adastro/configuration/env');
    expect(screen.getByRole('link', { name: 'Netlify deploys' }))
      .toHaveAttribute('href', 'https://app.netlify.com/sites/adastro/deploys');
  });

  it('derives target provider from adapter when deployment target is custom', async () => {
    fetchMock.mockResolvedValueOnce(createApiResponse({
      ...samplePayload,
      environment: {
        ...samplePayload.environment,
        adapter: 'netlify',
        deploymentTarget: 'custom'
      }
    }));

    render(<SetupWizard />);
    await screen.findByText(/Guided setup for Supabase \+ Netlify\./);
  });

  it('copies required environment template', async () => {
    render(<SetupWizard />);
    await screen.findByText('Step 1 of 5');
    fireEvent.click(screen.getByRole('button', { name: 'Copy Required Env' }));

    await waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expect.stringContaining('SUPABASE_URL='));
    });
  });

  it('applies routing settings through setup API', async () => {
    render(<SetupWizard />);
    await screen.findByText('Step 1 of 5');

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    await screen.findByRole('heading', { name: 'Content URLs' });
    fireEvent.click(screen.getByRole('button', { name: 'Save URL Settings' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/setup/routing',
        expect.objectContaining({ method: 'POST' })
      );
    });
  });

  it('keeps partially typed slugs editable and generates valid routing SQL without rewriting menus', async () => {
    render(<SetupWizard />);
    await screen.findByText('Step 1 of 5');
    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    const path = await screen.findByLabelText('Articles base path');
    fireEvent.change(path, { target: { value: 'field-' } });
    expect(path).toHaveValue('field-');
    expect(screen.getByRole('button', { name: 'Save URL Settings' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Copy SQL Fallback' })).toBeDisabled();
    fireEvent.change(path, { target: { value: 'field-notes' } });
    fireEvent.click(screen.getByRole('button', { name: 'Copy SQL Fallback' }));
    await screen.findByText('content routing sql');
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expect.stringContaining("to_jsonb('field-notes'::text)"));
    expect(navigator.clipboard.writeText).not.toHaveBeenCalledWith(expect.stringContaining('navigation.topLinks'));
    fireEvent.click(screen.getByRole('button', { name: 'Save URL Settings' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/setup/routing', expect.objectContaining({
      body: expect.stringContaining('"articleBasePath":"field-notes"')
    })));
  });

  it('persists locale settings through setup API', async () => {
    render(<SetupWizard />);
    await screen.findByText('Step 1 of 5');

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    await screen.findByRole('heading', { name: 'Content URLs' });

    fireEvent.change(screen.getByLabelText('Default locale'), { target: { value: 'nb' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /español|spanish/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Save URL Settings' }));

    await waitFor(() => {
      const routingCall = fetchMock.mock.calls.find((call) => call[0] === '/api/setup/routing');
      expect(routingCall).toBeTruthy();
      const payload = JSON.parse(String((routingCall?.[1] as RequestInit).body));
      expect(payload).not.toHaveProperty('articleBasePath');
      expect(payload).not.toHaveProperty('articlePermalinkStyle');
      expect(payload.defaultLocale).toBe('nb');
      expect(payload.activeLocales).toEqual(expect.arrayContaining(['nb', 'es']));
    });
  });

  it('runs automated supabase setup from wizard', async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/setup/automate') {
        return Promise.resolve(createApiResponse({
          ok: true,
          status: 'ok',
          actions: [
            { id: 'settings.defaults', label: 'Default settings', status: 'ok', detail: 'Done.' },
            { id: 'storage.buckets', label: 'Storage buckets', status: 'ok', detail: 'Done.' }
          ]
        }));
      }
      if (url === '/api/setup/routing' && init?.method === 'POST') {
        return Promise.resolve(createApiResponse({ ok: true }));
      }
      return Promise.resolve(createApiResponse(samplePayload));
    });

    render(<SetupWizard />);
    await screen.findByText('Step 1 of 5');

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    await screen.findByRole('heading', { name: 'Auth + Email Sender' });
    fireEvent.change(screen.getByPlaceholderText('you@yourdomain.com'), { target: { value: 'admin@example.com' } });
    fireEvent.change(screen.getByPlaceholderText('Set or reset admin password'), { target: { value: 'VeryStrong123!' } });
    fireEvent.change(screen.getByPlaceholderText('Repeat password'), { target: { value: 'VeryStrong123!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run Automated Setup' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/setup/automate',
        expect.objectContaining({ method: 'POST' })
      );
    });

    const automateCall = fetchMock.mock.calls.find((call) => call[0] === '/api/setup/automate');
    expect(automateCall).toBeTruthy();
    const requestBody = JSON.parse(String((automateCall?.[1] as RequestInit).body));
    expect(requestBody.adminPassword).toBe('VeryStrong123!');

    expect(await screen.findByText(/Final result: Completed\./)).toBeInTheDocument();
  });

  it('blocks automation if admin password confirmation does not match', async () => {
    render(<SetupWizard />);
    await screen.findByText('Step 1 of 5');

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    await screen.findByRole('heading', { name: 'Auth + Email Sender' });
    fireEvent.change(screen.getByPlaceholderText('you@yourdomain.com'), { target: { value: 'admin@example.com' } });
    fireEvent.change(screen.getByPlaceholderText('Set or reset admin password'), { target: { value: 'VeryStrong123!' } });
    fireEvent.change(screen.getByPlaceholderText('Repeat password'), { target: { value: 'Mismatch123!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run Automated Setup' }));

    expect(await screen.findByText('Admin password confirmation does not match.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/setup/automate', expect.anything());
  });

  it('navigates to success step after marking setup complete', async () => {
    let statusCalls = 0;
    const completedPayload = {
      ...samplePayload,
      setupCompleted: true
    };

    fetchMock.mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/setup/status') {
        statusCalls += 1;
        return Promise.resolve(createApiResponse(statusCalls > 1 ? completedPayload : samplePayload));
      }
      if (url === '/api/setup/complete' && init?.method === 'POST') {
        return Promise.resolve(createApiResponse({ ok: true }));
      }
      return Promise.resolve(createApiResponse(samplePayload));
    });

    render(<SetupWizard />);
    await screen.findByText('Step 1 of 5');

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    await screen.findByRole('heading', { name: 'Verification' });
    fireEvent.click(screen.getByRole('button', { name: 'Mark Setup Complete' }));

    expect(await screen.findByText('Warp Drive Online.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go To Home' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go To Admin' })).toBeInTheDocument();
  });
});
