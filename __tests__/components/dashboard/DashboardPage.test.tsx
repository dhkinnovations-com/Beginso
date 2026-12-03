import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

const mockUseQuery = vi.fn();

vi.mock('@tanstack/react-query', () => ({
  useQuery: (options: unknown) => mockUseQuery(options),
  useMutation: () => ({ mutate: vi.fn(), isPending: false }),
  useQueryClient: () => ({ setQueryData: vi.fn(), invalidateQueries: vi.fn() }),
}));

// CustomDashboard reports save/reset results through the toast provider the app shell supplies.
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    isLoading: false,
    isAuthenticated: true,
    user: { name: 'Dashboard User' },
  }),
}));

import DashboardPage from '@/app/(user)/dashboard/page';
import { dashboardService } from '@/services/dashboard';

describe('DashboardPage analytics integration', () => {
  it('uses the dashboard analytics query and renders its monthly total and activity', () => {
    // The page's analytics and its filtered personal-forms count (which overrides
    // analytics.totalForms) are separate useQuery calls, so the mock branches on queryKey.
    mockUseQuery.mockImplementation((options: { queryKey: unknown[] }) => {
      if (options.queryKey[0] === 'dashboard') {
        return {
          data: {
            totalForms: 4,
            publishedForms: 3,
            totalResponses: 28,
            responsesThisMonth: 9,
            recentActivity: [
              {
                id: 'activity-1',
                type: 'response_submitted',
                occurredAt: '2026-08-08T10:00:00.000Z',
                form: { _id: 'form-1', title: 'Lead intake' },
                responseId: 'response-1',
              },
            ],
          },
          isLoading: false,
          isError: false,
          refetch: vi.fn(),
        };
      }
      return { data: { forms: [], total: 4, page: 1, limit: 5 }, isLoading: false };
    });

    render(<DashboardPage />);

    expect(mockUseQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: ['dashboard', 'analytics'],
        queryFn: dashboardService.getAnalytics,
        enabled: true,
      })
    );
    expect(screen.getByText('Responses this month')).toBeInTheDocument();
    expect(screen.getByText('9')).toBeInTheDocument();
    expect(screen.getByText('Lead intake')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View response for Lead intake' })).toHaveAttribute(
      'href',
      '/inbox?responseId=response-1'
    );
  });

  it('overrides analytics.totalForms/publishedForms with the filtered personal-forms count when they disagree — the real bug: a brand-new invited user\'s analytics endpoint counted a workspace-owned form as personal, so the stat cards showed "1" while /forms correctly showed none', () => {
    mockUseQuery.mockImplementation((options: { queryKey: unknown[] }) => {
      if (options.queryKey[0] === 'dashboard') {
        return {
          data: { totalForms: 1, publishedForms: 1, totalResponses: 0, responsesThisMonth: 0, recentActivity: [] },
          isLoading: false,
          isError: false,
          refetch: vi.fn(),
        };
      }
      // The filtered query correctly found zero genuine personal forms.
      return { data: { forms: [], total: 0, page: 1, limit: 5 }, isLoading: false };
    });

    render(<DashboardPage />);

    // Stat cards are gated on hasForms, which must follow the corrected count (0), not the
    // leaked analytics count (1) — so they don't render at all, and the empty state shows instead.
    expect(screen.queryByText('Total forms')).not.toBeInTheDocument();
    expect(screen.getAllByText('Create your first form').length).toBeGreaterThan(0);
  });

  it('does not flash the stat cards on load for a zero-forms account — the real bug: analyticsLoading resolved before the more reliable forms query, so cards briefly rendered (as a loading skeleton) then vanished once the real answer landed', () => {
    mockUseQuery.mockImplementation((options: { queryKey: unknown[] }) => {
      if (options.queryKey[0] === 'dashboard') {
        // Analytics has already resolved (isLoading: false) — this is the exact gap that used
        // to read a stale fallback and show the cards.
        return {
          data: { totalForms: 0, publishedForms: 0, totalResponses: 0, responsesThisMonth: 0, recentActivity: [] },
          isLoading: false,
          isError: false,
          refetch: vi.fn(),
        };
      }
      // The forms query is still loading — data is undefined.
      return { data: undefined, isLoading: true };
    });

    render(<DashboardPage />);

    expect(screen.queryByText('Total forms')).not.toBeInTheDocument();
  });
  it('welcomes the person by first name, with a one-line description, instead of just "Home"', () => {
    mockUseQuery.mockImplementation(() => ({ data: { forms: [], total: 0, page: 1, limit: 5 }, isLoading: false }));
    render(<DashboardPage />);
    expect(screen.getByRole('heading', { name: 'Welcome back, Dashboard' })).toBeInTheDocument(); // the mocked user is "Dashboard User"
    expect(screen.getByText('Your forms and activity at a glance.')).toBeInTheDocument();
    expect(screen.getByText('Personal space')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Home' })).not.toBeInTheDocument();
  });
  it('Your forms shows each form with the same mark as the Forms page (its logo, its chosen icon, or one that suits its name), not a generic file icon', () => {
    const form = { _id: 'f1', title: 'Customer service', status: 'published', responseCount: 1, updatedAt: '2026-10-22T12:00:00.000Z', branding: { iconName: null, logoUrl: 'https://x.test/logo.png' } };
    mockUseQuery.mockImplementation((opts: { queryKey: unknown[] }) => {
      const key = JSON.stringify(opts.queryKey);
      if (key.includes('forms')) return { data: { forms: [form], total: 1, page: 1, limit: 5 }, isLoading: false };
      return { data: undefined, isLoading: false };
    });
    render(<DashboardPage />);
    const row = screen.getByRole('link', { name: /Customer service/ });
    expect(row.querySelector('img[src="https://x.test/logo.png"]')).not.toBeNull();
    expect(row.querySelector('.bg-stat-icon')).toBeNull();
  });
});
