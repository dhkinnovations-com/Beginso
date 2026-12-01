import type { AppNotification } from '@/types/notification';

/**
 * What a notification row says. The server sends the form's title, who answered and a preview where the reader may see them; without those
 * (an older server, or a form the reader can no longer open) the notification's own title and message are shown.
 */
export interface NotificationContent {
  headline: string;
  /** Who answered, for the avatar; without one the kind's picture is shown. */
  sender?: string;
  /** The second line: these words, then one answer. */
  text: string;
  answer?: { question: string; answer: string };
  /** The response's number, shown under the time. */
  reference?: string;
}

const ACCESS: Record<string, string> = { admin: 'Admin access', editor: 'Can edit', member: 'Can edit', reviewer: 'Can review', viewer: 'Can review' };

export function describeNotification(n: AppNotification): NotificationContent {
  const response = n.response;
  const sender = response?.name ?? response?.email;
  const reference = response?.reference ?? undefined;
  const gone = n.responseGone ? 'This response has since been deleted.' : undefined;
  const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' · ');

  // A new response reads like the Recent responses list: who, then the form and one answer.
  if (n.type === 'form_activity' && response) {
    return {
      headline: sender ?? `Response ${reference ?? ''}`.trim(),
      sender,
      text: n.form?.title ?? n.message,
      answer: response.preview?.[0],
      reference: sender ? reference : undefined,
    };
  }
  return {
    headline: n.title,
    text: join(n.message, response?.name ?? response?.email, n.role ? ACCESS[n.role] : undefined, gone),
    reference,
  };
}
