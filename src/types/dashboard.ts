export interface DashboardActivityForm {
  _id: string;
  title: string;
}

export interface DashboardActivity {
  id: string;
  type: 'response_submitted';
  occurredAt: string;
  form: DashboardActivityForm;
  responseId: string;
}

/** One place responses came from: a position rounded to about 1 km, and how many came from it. */
export interface ResponseLocation {
  country: string;
  region: string | null;
  city: string | null;
  lat: number;
  lng: number;
  count: number;
  /** How far off the position may be, in km. Absent for responses located before it was recorded. */
  accuracyKm?: number | null;
}

/** One workspace the person belongs to, with its counts (forms not archived, responses not deleted). */
export interface WorkspaceRow {
  id: string;
  slug: string;
  name: string;
  forms: number;
  responses: number;
  responsesThisMonth: number;
}

/** Totals over every workspace the person belongs to, sent to the personal Home only. `items` lists the busiest ones. */
export interface WorkspaceTotals {
  total: number;
  owned: number;
  forms: number;
  responses: number;
  responsesThisMonth: number;
  items: WorkspaceRow[];
}

export interface DashboardAnalytics {
  totalForms: number;
  publishedForms: number;
  totalResponses: number;
  responsesThisMonth: number;
  recentActivity: DashboardActivity[];
  /** Absent when the server predates locations. */
  locations?: ResponseLocation[];
  /** Absent for a workspace Home and when the server predates it. */
  workspaces?: WorkspaceTotals;
}
