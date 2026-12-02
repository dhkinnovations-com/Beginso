import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/axios', () => ({
  default: {
    get: vi.fn(),
    interceptors: { response: { use: vi.fn() } },
  },
}));

import axiosInstance from '@/lib/axios';
import { dashboardService } from '@/services/dashboard';

const mockGet = axiosInstance.get as ReturnType<typeof vi.fn>;

function activity(index: number) {
  return {
    id: `activity-${index}`,
    type: 'response_submitted',
    occurredAt: `2026-08-0${index + 1}T12:00:00.000Z`,
    form: { _id: `form-${index}`, title: `Form ${index}` },
    responseId: `response-${index}`,
  };
}

describe('dashboardService', () => {
  beforeEach(() => {
    mockGet.mockReset();
  });

  it('unwraps the analytics envelope and keeps at most five activities', async () => {
    mockGet.mockResolvedValueOnce({
      data: {
        success: true,
        analytics: {
          totalForms: 12,
          publishedForms: 8,
          totalResponses: 154,
          responsesThisMonth: 42,
          recentActivity: Array.from({ length: 6 }, (_, index) => activity(index)),
          formsBreakdown: [{ ignored: true }],
        },
      },
    });

    const result = await dashboardService.getAnalytics();

    expect(mockGet).toHaveBeenCalledWith('/api/dashboard/analytics', { headers: { 'x-workspace-slug': 'personal' } });
    expect(result).toEqual({
      totalForms: 12,
      publishedForms: 8,
      totalResponses: 154,
      responsesThisMonth: 42,
      recentActivity: Array.from({ length: 5 }, (_, index) => activity(index)),
    });
  });

  it('rejects a missing or malformed analytics payload', async () => {
    mockGet.mockResolvedValueOnce({
      data: {
        success: true,
        analytics: {
          totalForms: 1,
          publishedForms: 1,
          totalResponses: 1,
          responsesThisMonth: null,
          recentActivity: [],
        },
      },
    });

    await expect(dashboardService.getAnalytics()).rejects.toThrow('Invalid dashboard analytics response');
  });
});

describe('dashboardService workspace totals', () => {
  const base = { totalForms: 1, publishedForms: 1, totalResponses: 2, responsesThisMonth: 1, recentActivity: [] as unknown[] };
  const row = { id: 'w1', slug: 'acme', name: 'Acme', forms: 2, responses: 5, responsesThisMonth: 1 };
  const send = (workspaces: unknown) => {
    mockGet.mockReset();
    mockGet.mockResolvedValueOnce({ data: { success: true, analytics: { ...base, workspaces } } });
    return dashboardService.getAnalytics();
  };

  it('keeps a well-formed block and drops malformed rows', async () => {
    const r = await send({ total: 2, owned: 1, forms: 2, responses: 5, responsesThisMonth: 1, items: [row, { id: 'bad' }] });
    expect(r.workspaces).toEqual({ total: 2, owned: 1, forms: 2, responses: 5, responsesThisMonth: 1, items: [row] });
  });

  it('treats a missing or malformed block as no workspace data, never an error', async () => {
    expect((await send(undefined)).workspaces).toBeUndefined();
    expect((await send({ total: -1, items: [] })).workspaces).toBeUndefined();
    expect((await send('x')).workspaces).toBeUndefined();
  });
});
