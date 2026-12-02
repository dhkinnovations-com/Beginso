'use client';

import { AtSign, Bell, Building2, FilePenLine, HardDrive, Inbox, KeyRound, PartyPopper, Share2, UserPlus } from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { formatRelativeTime, formatResponseDate } from '@/lib/formatters';
import { describeNotification } from '@/lib/notificationContent';
import type { NotificationItem } from '@/lib/notificationGroups';
import { cn } from '@/lib/utils';

const TONE = {
  accent: 'bg-(--accent-soft) text-(--accent-soft-text)',
  info: 'bg-(--info-surface) text-(--info-text)',
  success: 'bg-(--success-surface) text-(--success-text)',
  warning: 'bg-(--warning-surface) text-(--warning-text)',
  error: 'bg-(--error-surface) text-(--error-text)',
} as const;

// A notification that is not from a person has a picture and colour for its kind. An unknown `type` falls back to a bell.
const KIND: Partial<Record<string, { icon: typeof Bell; tone: keyof typeof TONE }>> = {
  form_activity: { icon: Inbox, tone: 'success' },
  form_shared: { icon: Share2, tone: 'info' },
  assignment: { icon: UserPlus, tone: 'accent' },
  mention: { icon: AtSign, tone: 'accent' },
  response_edited: { icon: FilePenLine, tone: 'warning' },
  storage_warning: { icon: HardDrive, tone: 'error' },
  welcome: { icon: PartyPopper, tone: 'success' },
  password_reset: { icon: KeyRound, tone: 'warning' },
};

interface NotificationRowProps {
  notification: NotificationItem;
  onSelect: (notification: NotificationItem) => void;
  /** The Personal list mixes workspaces, so each row says which one it came from. */
  showWorkspace?: boolean;
}

/** The Recent responses row: avatar, a name over one line about it, and the time over the response's number. Used by the page and the bell. */
export function NotificationRow({ notification, onSelect, showWorkspace = false }: NotificationRowProps) {
  const { icon: Icon, tone } = KIND[notification.type] ?? { icon: Bell, tone: 'accent' as const };
  const { headline, sender, text, answer, reference } = describeNotification(notification);
  const unread = !notification.read;

  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(notification)}
        className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-(--surface-hover) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--border-focus)"
      >
        {sender ? (
          <Avatar size="sm" name={sender} alt="" aria-hidden="true" className="flex-none" />
        ) : (
          <span className={cn('flex size-8 flex-none items-center justify-center rounded-full', TONE[tone])}>
            <Icon size={16} aria-hidden="true" />
          </span>
        )}

        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-2">
            <span className={cn('min-w-0 truncate bg-body-sm text-(--text-primary)', unread ? 'font-semibold' : 'font-medium')}>{headline}</span>
            {showWorkspace && notification.workspace && (
              <span className="inline-flex min-w-0 max-w-32 shrink items-center gap-1 rounded-full bg-(--bg-sunken) px-2 bg-caption font-medium text-(--text-secondary)" title={`Workspace: ${notification.workspace.name}`}>
                <Building2 size={11} aria-hidden="true" className="shrink-0" />
                <span className="truncate">{notification.workspace.name}</span>
              </span>
            )}
            {notification.repeats && (
              <span className="shrink-0 rounded-full bg-(--bg-sunken) px-2 bg-caption font-semibold text-(--text-secondary)">{notification.repeats} times</span>
            )}
            {unread && (
              <>
                <span className="size-2 shrink-0 rounded-full bg-(--action-primary)" aria-hidden="true" />
                <span className="sr-only">Unread</span>
              </>
            )}
          </span>
          <span className="line-clamp-2 bg-caption text-(--text-muted) wrap-anywhere">
            {text}
            {answer && (
              <>
                {' · '}
                <span className="font-medium text-(--text-secondary)">{answer.question}:</span> {answer.answer}
              </>
            )}
          </span>
        </span>

        <span className="flex shrink-0 flex-col items-end gap-0.5">
          <time className="bg-caption text-(--text-muted)" dateTime={notification.createdAt} title={formatResponseDate(notification.createdAt)}>
            {formatRelativeTime(notification.createdAt)}
          </time>
          {reference && <span className="bg-caption text-(--text-muted)">{reference}</span>}
        </span>
      </button>
    </li>
  );
}
