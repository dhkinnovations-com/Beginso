import type { KpiData, KpiTone, KpiVariant } from '@/components/ui/KpiCard';

// A dashboard is an ordered flow of widgets on a 12-column grid. `w` is the width in columns.
export const TONES: { value: KpiTone; label: string }[] = [
  { value: 'primary', label: 'Blue' },
  { value: 'success', label: 'Green' },
  { value: 'warning', label: 'Amber' },
  { value: 'error', label: 'Red' },
  { value: 'purple', label: 'Purple' },
];

export const TONE_COLOR: Record<KpiTone, string> = { primary: 'var(--action-primary)', success: 'var(--success)', warning: 'var(--warning)', error: 'var(--error)', purple: '#8B5CF6' };

export const WIDTHS = [3, 4, 6, 12] as const;
export type WidgetWidth = (typeof WIDTHS)[number];

/** The chart looks the Insights pages already use. */
export type ChartKind = 'bar' | 'line' | 'area' | 'hbar' | 'donut' | 'pie' | 'status';

// Widgets name WHAT to show; they never carry a query. Data is resolved by the host page.
export type WidgetConfig =
  | { type: 'kpi'; variant: KpiVariant; metric: string; title?: string; tone?: KpiTone }
  | { type: 'chart'; chart: ChartKind; metric: string; title?: string }
  | { type: 'map'; metric: string; title?: string };

export interface Widget {
  id: string;
  w: WidgetWidth;
  config: WidgetConfig;
}

/** Values over time (oldest first), optionally with an x-axis label per point. */
export interface SeriesMetric { label: string; series: number[]; labels?: string[] }
/** Values per category (form status, answer option, ...). */
export interface SegmentMetric { label: string; segments: { label: string; value: number }[] }

/** Where responses came from: one point per place, busiest first. `located` of `total` responses had a position. */
export interface LocationMetric { label: string; points: { country: string; region: string | null; city: string | null; lat: number; lng: number; count: number; accuracyKm?: number | null }[]; located: number; total: number }

/** Resolved data for the metrics a dashboard can show. Missing key = "unavailable". */
export type MetricMap = Record<string, KpiData | SeriesMetric | SegmentMetric | LocationMetric | undefined>;

export const isSeries = (m: unknown): m is SeriesMetric => !!m && typeof m === 'object' && 'series' in m;
export const isSegments = (m: unknown): m is SegmentMetric => !!m && typeof m === 'object' && 'segments' in m;
export const isLocations = (m: unknown): m is LocationMetric => !!m && typeof m === 'object' && 'points' in m;
export const isKpi = (m: unknown): m is KpiData => !!m && !isSeries(m) && !isSegments(m) && !isLocations(m);

/** Chart looks that make sense for a given dataset. */
export const chartsFor = (m: SeriesMetric | SegmentMetric): ChartKind[] =>
  isSeries(m) ? ['bar', 'line', 'area'] : ['donut', 'pie', 'hbar', 'bar', 'status'];
