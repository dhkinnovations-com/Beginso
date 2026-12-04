'use client';

import { TrendingUp } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { LineAreaChart } from '@/components/ui/charts';
import { MIN_TREND_POINTS, NOT_ENOUGH_DATA, toSegments } from '@/lib/chartSegments';
import type { AnalyticsTrendPoint, AnalyticsTrendResult } from '@/types/analytics';

const CHART_HEIGHT = 280;

/** Pure data-transform the trend chart renders from — a property test verifies
 * it preserves length/order and never emits a NaN or negative response count. */
export function mapTrendSeries(points: AnalyticsTrendPoint[]): AnalyticsTrendPoint[] {
  return points.map((p) => ({
    bucketStart: p.bucketStart,
    responses: Number.isFinite(p.responses) && p.responses >= 0 ? p.responses : 0,
  }));
}

// The backend's bucket keys are plain strings, not ISO timestamps: days are "2026-04-06" and weeks are
// ISO weeks "2026-W15" (`new Date("2026-W15")` is Invalid Date). A week is labelled by its Monday.
export function parseBucket(bucketStart: string): Date | null {
  const week = /^(\d{4})-W(\d{2})$/.exec(bucketStart);
  if (week) {
    const jan4 = new Date(Date.UTC(Number(week[1]), 0, 4));
    const monday = Date.UTC(Number(week[1]), 0, 4 - ((jan4.getUTCDay() + 6) % 7));
    return new Date(monday + (Number(week[2]) - 1) * 7 * 86_400_000);
  }
  const d = new Date(bucketStart);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatBucketLabel(bucketStart: string, _bucket: 'day' | 'week'): string {
  const d = parseBucket(bucketStart);
  if (!d) return bucketStart;
  const label = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  // Chart axis labels stay short ("6 Apr") so they never collide; the week is spelled out for screen readers.
  return label;
}

interface TrendChartProps {
  data?: AnalyticsTrendResult;
  isLoading: boolean;
  isError?: boolean;
  onRetry?: () => void;
  /** Whether the current Date_Range is "All time" — changes the empty-state copy between "no
   * responses ever" and "none in this narrower window". */
  isAllTime?: boolean;
}

export function TrendChart({ data, isLoading, isError = false, onRetry, isAllTime = false }: TrendChartProps) {
  if (isLoading) {
    return (
      <Card>
        <div className="animate-pulse rounded bg-(--bg-sunken)" style={{ height: CHART_HEIGHT }} />
      </Card>
    );
  }

  if (isError) {
    return (
      <Card role="alert" className="flex flex-col justify-center">
        <EmptyState
          icon={<TrendingUp />}
          title="Unable to load the response trend"
          description="The rest of the dashboard is still available."
          actions={onRetry && <Button variant="secondary" size="small" onClick={onRetry}>Try again</Button>}
        />
      </Card>
    );
  }

  const points = data?.points ?? [];

  if (points.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={<TrendingUp />}
          title={isAllTime ? 'No responses yet' : 'No responses in this range'}
          description={
            isAllTime
              ? 'Responses will appear here once this form starts receiving submissions.'
              : 'Try a wider date range to see responses outside this window.'
          }
        />
      </Card>
    );
  }

  const mapped = mapTrendSeries(points);
  const totalResponses = mapped.reduce((sum, p) => sum + p.responses, 0);

  // Minimum-data rule: a line through fewer than ten responses implies a trend that is not there.
  if (totalResponses < MIN_TREND_POINTS) {
    return (
      <Card className="flex flex-col">
        <h3 className="bg-h5 text-(--text-primary) font-bold mb-4">Response Trend</h3>
        {/* The card is as tall as the one beside it: the message sits in its middle, so it never looks half drawn. */}
        <EmptyState
          className="flex-1 justify-center"
          icon={<TrendingUp />}
          title={`${totalResponses} ${totalResponses === 1 ? 'response' : 'responses'} in this range`}
          description={NOT_ENOUGH_DATA}
        />
      </Card>
    );
  }

  return (
    <Card>
      <h3 className="bg-h5 text-(--text-primary) font-bold mb-4">Response Trend</h3>
      <LineAreaChart
        area
        data={toSegments(mapped.map((p) => ({ key: p.bucketStart, label: formatBucketLabel(p.bucketStart, data?.bucket ?? 'day'), value: p.responses })))}
        height={CHART_HEIGHT}
        ariaLabel="Response trend over time"
      />
      <div className="sr-only"><table>
        <caption>Responses per {data?.bucket === 'week' ? 'week (labelled by the Monday it starts)' : 'day'}</caption>
        <thead>
          <tr>
            <th>Period</th>
            <th>Responses</th>
          </tr>
        </thead>
        <tbody>
          {mapped.map((p) => (
            <tr key={p.bucketStart}>
              <td>{formatBucketLabel(p.bucketStart, data?.bucket ?? 'day')}</td>
              <td>{p.responses}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </Card>
  );
}
