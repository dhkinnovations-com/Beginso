import { resolveNotificationTarget } from '@/lib/notificationTarget';
import type { AppNotification } from '@/types/notification';

/**
 * What a notification row says. The server sends the form's title, who answered and a preview where the reader may see them; without those
 * (an older server, or a form the reader can no longer open) the notification's own title and message are shown.
 */
export interface NotificationContent {
  headline: string;
  /** The lines under the headline, most telling first. */
  lines: string[];
  preview: { question: string; answer: string }[];
  formTitle?: string;
  /** What a shared form lets the reader do. */
  access?: string;
  /** What clicking does, or null when there is nowhere to go. */
  action: string | null;
}

const ACCESS: Record<string, string> = { admin: 'Admin access', editor: 'Can edit', member: 'Can edit', reviewer: 'Can review', viewer: 'Can review' };

function actionFor(n: AppNotification): string | null {
  if (!resolveNotificationTarget(n)) return null;
  if (n.type === 'form_shared') return 'Open shared forms';
  if (n.type === 'storage_warning') return 'Open Trash';
  if (n.type === 'welcome') return 'Go to Home';
  if (n.responseGone) return 'Open responses';
  return n.responseId ? 'View response' : 'Open form';
}

export function describeNotification(n: AppNotification): NotificationContent {
  const response = n.response;
  const sender = response?.name ?? response?.email;
  const isNewResponse = n.type === 'form_activity' && !!response;
  // "DHKAUD0007 · Asha Verma · asha@example.com", leaving out what the headline already says.
  const who = response
    ? [response.reference, response.name, response.email].filter((part): part is string => !!part && !(isNewResponse && part === sender))
    : [];
  const headline = isNewResponse ? (sender ? `New response from ${sender}` : `New response ${response.reference ?? ''}`.trim()) : n.title;
  // A new response with its details needs no "New response submitted for form …": the sender and the form chip say it.
  const message = isNewResponse && n.form ? undefined : n.message;
  const lines = [message, who.join(' · '), n.responseGone ? 'This response has since been deleted.' : undefined].filter((line): line is string => !!line);
  return {
    headline,
    lines,
    preview: response?.preview ?? [],
    formTitle: n.form?.title,
    access: n.role ? ACCESS[n.role] : undefined,
    action: actionFor(n),
  };
}
