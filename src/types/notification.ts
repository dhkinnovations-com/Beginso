// Confirmed live 18 Aug 2026 — see docs/backend-contract/api-reference.md §6 for the full
// contract and docs/backend-contract/checklists/sprint-6-settings-checklist.md for the resolved
// issues found along the way. The type is wide because the bell must render mention/assignment
// notifications, and any future unknown
// `type` as a generic row, without crashing — a plain `string` fallback covers both.
export type NotificationType = 'welcome' | 'password_reset' | 'form_activity' | 'mention' | 'assignment' | 'response_edited' | 'form_shared' | 'storage_warning' | (string & {});

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  createdAt: string; // ISO 8601
  read: boolean;
  /** Present on mention/assignment notifications — click routes to `…/inbox?responseId=`. */
  responseId?: string;
  formId?: string;
  /** What the server adds where the reader may still open the form. */
  form?: { title: string };
  response?: { reference?: string | null; name?: string; email?: string; preview?: { question: string; answer: string }[] };
  /** The response was deleted since. */
  responseGone?: boolean;
  /** form_shared: the role given. */
  role?: string;
  /** The workspace it came from, when it came from one (the Personal list mixes them). */
  workspace?: { id: string; slug: string; name: string };
}

// One cursor page of the notifications list. `nextCursor` is additive on the
// wire; null/absent means no more pages.
export interface NotificationPage {
  items: AppNotification[];
  nextCursor: string | null;
}

export type NotificationFilter = 'all' | 'unread' | 'responses' | 'mentions';
