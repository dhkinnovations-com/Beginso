import { createElement } from 'react';
import { BarChart3, Building2, Calendar, FileText, Layers, MessageSquare } from 'lucide-react';
import type { KpiData } from '@/components/ui/KpiCard';
import type { ResponseLocation, WorkspaceTotals } from '@/types/dashboard';
import type { LocationMetric, MetricMap, Widget } from './types';

interface Counts { totalForms: number; publishedForms: number; totalResponses: number; responsesThisMonth: number }
interface FormRow { _id: string; title: string; responseCount: number }

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
const icon = (I: typeof FileText) => createElement(I, { 'aria-hidden': true });

/** The last `n` calendar days ending today, as "09 Sep" labels (oldest first). */
function dayLabels(n: number): string[] {
  const fmt = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short' });
  return Array.from({ length: n }, (_, i) => fmt.format(new Date(Date.now() - (n - 1 - i) * 86_400_000)));
}

// What a dashboard can show on the personal Home. Only metrics the data truly supports are present —
// a missing key renders as "unavailable", never as an invented number.
export function personalMetrics(counts: Counts | undefined, dailyResponses: number[] | undefined, forms: FormRow[], locations?: ResponseLocation[], workspaces?: WorkspaceTotals): MetricMap {
  const m: MetricMap = {};
  if (!counts) return m;
  const hasTrend = !!dailyResponses && dailyResponses.some((v) => v > 0);

  m.totalForms = { label: 'Total forms', value: counts.totalForms, icon: icon(FileText), percent: pct(counts.publishedForms, counts.totalForms), sub: `${counts.publishedForms} of ${counts.totalForms} published`, emptyHint: 'No forms yet' } satisfies KpiData;
  m.totalResponses = { label: 'Total responses', value: counts.totalResponses, icon: icon(MessageSquare), trend: hasTrend ? dailyResponses : undefined, emptyHint: 'No responses yet — share a form to get started' };
  m.publishedForms = { label: 'Published forms', value: counts.publishedForms, sub: `/ ${counts.totalForms}`, percent: pct(counts.publishedForms, counts.totalForms), icon: icon(BarChart3), emptyHint: 'No published forms yet' };
  m.responsesThisMonth = { label: 'Responses this month', value: counts.responsesThisMonth, icon: icon(Calendar), ...(counts.totalResponses > 0 ? { percent: pct(counts.responsesThisMonth, counts.totalResponses), sub: 'of all responses' } : {}), emptyHint: 'No responses this month' };
  if (counts.totalForms > 0) {
    m.avgPerForm = { label: 'Avg. responses / form', value: (counts.totalResponses / counts.totalForms).toFixed(1), icon: icon(BarChart3) };
  }
  if (hasTrend) m.responseTrend = { label: 'Responses over time', series: dailyResponses!, labels: dayLabels(dailyResponses!.length) };
  if (counts.totalForms > 0) {
    m.formsByStatus = { label: 'Forms by status', segments: [{ label: 'Published', value: counts.publishedForms }, { label: 'Not published', value: Math.max(counts.totalForms - counts.publishedForms, 0) }] };
  }
  const top = [...forms].filter((f) => f.responseCount > 0).sort((a, b) => b.responseCount - a.responseCount).slice(0, 5);
  if (top.length > 0) m.responsesByForm = { label: 'Responses by form', segments: top.map((f) => ({ label: f.title, value: f.responseCount })) };
  // The map is offered whenever the server sent location data (even an empty list: the card then explains why it is empty).
  if (locations) m.responseMap = responseMapMetric(locations, counts.totalResponses);
  Object.assign(m, workspaceMetrics(workspaces));
  return m;
}

/** The workspaces the person belongs to. Offered only to someone who is in at least one, so nobody sees a card of zeros they cannot change. */
export function workspaceMetrics(w?: WorkspaceTotals): MetricMap {
  const m: MetricMap = {};
  if (!w || w.total === 0) return m;
  m.totalWorkspaces = { label: 'Total workspaces', value: w.total, icon: icon(Building2), sub: w.owned > 0 ? `${w.owned} owned by you` : 'You are a member of all', emptyHint: 'No workspaces yet' };
  m.workspaceForms = { label: 'Forms in workspaces', value: w.forms, icon: icon(Layers), sub: `across ${w.total} workspace${w.total === 1 ? '' : 's'}`, emptyHint: 'No forms in your workspaces yet' };
  m.workspaceResponses = { label: 'Responses in workspaces', value: w.responses, icon: icon(MessageSquare), sub: `${w.responsesThisMonth} this month`, emptyHint: 'No responses in your workspaces yet' };
  m.workspaceResponsesThisMonth = { label: 'Workspace responses this month', value: w.responsesThisMonth, icon: icon(Calendar), ...(w.responses > 0 ? { percent: pct(w.responsesThisMonth, w.responses), sub: 'of all workspace responses' } : {}), emptyHint: 'No responses this month' };
  const top = w.items.filter((i) => i.responses > 0).slice(0, 5);
  if (top.length > 0) {
    const others = w.responses - top.reduce((n, i) => n + i.responses, 0);
    m.responsesByWorkspace = { label: 'Responses by workspace', segments: [...top.map((i) => ({ label: i.name, value: i.responses })), ...(others > 0 ? [{ label: 'Others', value: others }] : [])] };
  }
  return m;
}

/** Where responses came from, for the map widget. */
export function responseMapMetric(locations: ResponseLocation[], total: number): LocationMetric {
  return { label: 'Where responses come from', points: locations, located: locations.reduce((s, l) => s + l.count, 0), total };
}

/** Layout for users who never customised. Widgets whose metric has no data are left out, not shown empty. */
export function personalDefaults(metrics: MetricMap): Widget[] {
  // Someone with workspaces but no form of their own sees the workspace cards only, not a row of zeros.
  const hasOwnForms = !!metrics.avgPerForm;
  const all: Widget[] = [
    { id: 'd-forms', w: 3, config: { type: 'kpi', variant: 16, metric: 'totalForms' } },
    { id: 'd-responses', w: 3, config: { type: 'kpi', variant: metrics.totalResponses && 'trend' in metrics.totalResponses && metrics.totalResponses.trend ? 1 : 13, metric: 'totalResponses' } },
    { id: 'd-published', w: 3, config: { type: 'kpi', variant: 14, metric: 'publishedForms' } },
    { id: 'd-month', w: 3, config: { type: 'kpi', variant: 16, metric: 'responsesThisMonth' } },
    { id: 'd-ws-count', w: 3, config: { type: 'kpi', variant: 16, metric: 'totalWorkspaces' } },
    { id: 'd-ws-forms', w: 3, config: { type: 'kpi', variant: 16, metric: 'workspaceForms' } },
    { id: 'd-ws-responses', w: 3, config: { type: 'kpi', variant: 16, metric: 'workspaceResponses' } },
    { id: 'd-ws-month', w: 3, config: { type: 'kpi', variant: 14, metric: 'workspaceResponsesThisMonth' } },
    { id: 'd-trend', w: 6, config: { type: 'chart', chart: 'bar', metric: 'responseTrend' } },
    { id: 'd-byform', w: 6, config: { type: 'chart', chart: 'hbar', metric: 'responsesByForm' } },
    { id: 'd-ws-chart', w: 12, config: { type: 'chart', chart: 'hbar', metric: 'responsesByWorkspace' } },
    { id: 'd-map', w: 12, config: { type: 'map', metric: 'responseMap' } },
  ];
  // The map joins a never-customised dashboard only once it has something to show.
  return all.filter((w) => {
    const metric = metrics[w.config.metric];
    if (!hasOwnForms && !w.id.startsWith('d-ws-')) return false;
    return metric && (w.config.type !== 'map' || ('points' in metric && metric.points.length > 0));
  });
}
