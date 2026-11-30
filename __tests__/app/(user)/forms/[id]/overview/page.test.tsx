/**
 * Every service is mocked.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import FormOverviewPage from '@/app/(user)/forms/[id]/overview/page';

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'f1' }),
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/forms/f1/overview',
}));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));

const mockOverview = vi.fn();
vi.mock('@/services/forms', () => ({ formsService: { getFormOverview: (...a: unknown[]) => mockOverview(...a) } }));
const mockGrants = vi.fn();
vi.mock('@/services/formAccess', () => ({
  formAccessService: { listGrants: (...a: unknown[]) => mockGrants(...a), grant: vi.fn(), revoke: vi.fn() },
}));
const mockEvents = vi.fn();
vi.mock('@/services/events', () => ({ eventsService: { listFormEvents: (...a: unknown[]) => mockEvents(...a) } }));
const mockResponses = vi.fn();
vi.mock('@/services/responses', () => ({ responsesService: { getResponses: (...a: unknown[]) => mockResponses(...a) } }));
const mockMembers = vi.fn();
vi.mock('@/services/team', () => ({ teamService: { listMembers: (...a: unknown[]) => mockMembers(...a) } }));
vi.mock('@/services/analytics', () => ({ analyticsService: { getOverview: () => Promise.resolve({ views: null }) } }));
const mockWorkspaces = vi.fn();
vi.mock('@/services/workspaces', () => ({ workspacesService: { list: (...a: unknown[]) => mockWorkspaces(...a) } }));

const STATS = { responseCount: 4, responseCountThisWeek: 1, completionRate: null };
function form(over: Record<string, unknown> = {}) {
  return { _id: 'f1', title: 'Customer Survey', status: 'published', slug: 'abc123', workspaceId: null, responseCount: 4, ...over };
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <FormOverviewPage />
    </QueryClientProvider>
  );
}

describe('FormOverviewPage', () => {
  beforeEach(() => {
    [mockOverview, mockGrants, mockEvents, mockResponses, mockWorkspaces, mockMembers].forEach((m) => m.mockReset());
    mockMembers.mockResolvedValue([]);
    mockOverview.mockResolvedValue({ form: form(), stats: STATS });
    mockGrants.mockResolvedValue([]);
    mockEvents.mockResolvedValue([]);
    mockResponses.mockResolvedValue({ data: [], total: 0, page: 1, limit: 5, totalPages: 0 });
    mockWorkspaces.mockResolvedValue([]);
  });

  it('renders the title, stats and empty activity state', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Share link' })).toBeInTheDocument();
    expect(await screen.findByText('Just you')).toBeInTheDocument();
    expect(await screen.findByText('Nothing has happened here yet.')).toBeInTheDocument();
    expect(screen.getByLabelText('Completion rate not tracked yet')).toBeInTheDocument();
  });

  // Preview / Share / Edit form now live in the shared form header (FormHeader), not this page.
  it('an unpublished form offers Publish form to an editor, never to a Reviewer', async () => {
    mockOverview.mockResolvedValue({ form: form({ workspaceId: 'w1', status: 'draft' }), stats: STATS });
    mockWorkspaces.mockResolvedValue([{ id: 'w1', name: 'Acme', slug: 'acme', role: 'member' }]);
    const { unmount } = renderPage();
    expect(await screen.findByRole('link', { name: 'Publish form' })).toHaveAttribute('href', '/forms/f1/edit?ws=acme');
    expect(await screen.findByText('Workspace team')).toBeInTheDocument();
    unmount();

    mockWorkspaces.mockResolvedValue([{ id: 'w1', name: 'Acme', slug: 'acme', role: 'viewer' }]);
    renderPage();
    await screen.findByText('Workspace team');
    expect(screen.queryByRole('link', { name: 'Publish form' })).not.toBeInTheDocument();
  });

  it("names who created a workspace form, from the workspace's members", async () => {
    mockOverview.mockResolvedValue({ form: form({ workspaceId: 'w1', createdBy: 'u2' }), stats: STATS });
    mockWorkspaces.mockResolvedValue([{ id: 'w1', name: 'Acme', slug: 'acme', role: 'member' }]);
    mockMembers.mockResolvedValue([{ userId: 'u2', name: 'Hari Pandit' }]);
    renderPage();

    expect(await screen.findByText('Hari Pandit')).toBeInTheDocument();
    expect(mockMembers).toHaveBeenCalledWith('acme');
  });

  it('shows the per-form grant count', async () => {
    mockGrants.mockResolvedValue([{ userId: 'u1', email: 'a@b.c', role: 'member', accessLevel: 'write' }]);
    renderPage();

    expect(await screen.findByText('1 person')).toBeInTheDocument();
  });

  it('lists events and offers View all when more than 5 exist', async () => {
    mockEvents.mockResolvedValue(
      Array.from({ length: 6 }, (_, i) => ({
        id: `e${i}`, actorName: `Actor ${i}`, action: 'form.published', targetType: 'form',
        targetId: 'f1', targetLabel: 'Customer Survey', createdAt: new Date().toISOString(),
      }))
    );
    renderPage();

    expect(await screen.findByText('Actor 0')).toBeInTheDocument();
    expect(screen.queryByText('Actor 5')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'View all' }));
    expect(await screen.findByRole('dialog', { name: 'Form activity' })).toBeInTheDocument();
  });

  it('activity failing to load does not take the rest of the page down', async () => {
    mockEvents.mockRejectedValue(new Error('boom'));
    renderPage();

    expect(await screen.findByText('Could not load activity.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Share link' })).toBeInTheDocument();
  });

  it('shows a permission state on 403 (BE 0.7 — 403 on a just-created own form is an open backend bug)', async () => {
    mockOverview.mockRejectedValue({ response: { status: 403 } });
    renderPage();

    expect(await screen.findByText('You do not have access to this form.')).toBeInTheDocument();
  });

  it('shows a not-found state on 404', async () => {
    mockOverview.mockRejectedValue({ response: { status: 404 } });
    renderPage();

    expect(await screen.findByText('This form could not be found.')).toBeInTheDocument();
  });

  it('shows a generic error with a Retry that refetches', async () => {
    mockOverview.mockRejectedValueOnce({ response: { status: 500 } });
    renderPage();

    await userEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('heading', { name: 'Share link' })).toBeInTheDocument();
  });

  it('shows recent responses with a View all responses link', async () => {
    mockResponses.mockResolvedValue({
      data: [{ _id: 'r1', formId: 'f1', answers: { Name: 'Ada' }, status: 'new', submittedAt: new Date().toISOString() }],
      total: 1, page: 1, limit: 5, totalPages: 1,
    });
    renderPage();

    expect(await screen.findByText('Ada')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /View all responses/ })).toHaveAttribute('href', '/forms/f1/inbox');
  });
});
