'use client';

import { ArrowRight, AtSign, Bell, FilePenLine, FileText, HardDrive, Inbox, KeyRound, PartyPopper, Share2, UserPlus } from 'lucide-react';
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

// Each kind has its own picture and colour, so the list can be read at a glance. An unknown `type` falls back to a bell.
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

/** Within a week "3 hours ago" is clearest; after that the date and time are. */
function when(iso: string): string {
  return Date.now() - new Date(iso).getTime() < 7 * 86_400_000 ? formatRelativeTime(iso) : formatResponseDate(iso);
}

interface NotificationRowProps {
  notification: NotificationItem;
  onSelect: (notification: NotificationItem) => void;
  /** The bell dropdown: the headline and one line. */
  compact?: boolean;
}

export function NotificationRow({ notification, onSelect, compact = false }: NotificationRowProps) {
  const { icon: Icon, tone } = KIND[notification.type] ?? { icon: Bell, tone: 'accent' as const };
  const { headline, lines, preview, formTitle, access, action } = describeNotification(notification);
  const unread = !notification.read;
  const time = (
    <time className="whitespace-nowrap bg-caption text-(--text-muted)" dateTime={notification.createdAt} title={formatResponseDate(notification.createdAt)}>
      {when(notification.createdAt)}
    </time>
  );

  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(notification)}
        className={cn(
          'flex min-h-10 w-full items-start gap-3 border-l-3 text-left transition-colors hover:bg-(--surface-hover) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--border-focus)',
          compact ? 'px-3 py-3' : 'px-4 py-3.5',
          unread ? 'border-l-(--action-primary) bg-(--accent-soft)/40' : 'border-l-transparent',
        )}
      >
        <span className={cn('flex shrink-0 items-center justify-center rounded-lg', compact ? 'size-8' : 'size-10', TONE[tone])}>
          <Icon size={compact ? 16 : 18} aria-hidden="true" />
        </span>

        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex items-center gap-2">
            <span className={cn('min-w-0 truncate text-(--text-primary)', compact ? 'bg-body-sm' : 'bg-body', unread ? 'font-semibold' : 'font-medium')}>{headline}</span>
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

          {compact ? (
            <>
              <span className="truncate bg-caption text-(--text-secondary)">{[formTitle, lines[0]].filter(Boolean).join(' · ')}</span>
              {time}
            </>
          ) : (
            <>
              {lines.map((line) => (
                <span key={line} className="bg-body-sm text-(--text-secondary) wrap-anywhere">{line}</span>
              ))}
              {preview.length > 0 && (
                <span className="mt-0.5 flex flex-col gap-0.5 border-l-2 border-(--border-default) pl-3">
                  {preview.map((p) => (
                    <span key={p.question} className="line-clamp-1 bg-body-sm text-(--text-primary) wrap-anywhere">
                      <span className="text-(--text-muted)">{p.question}:</span> {p.answer}
                    </span>
                  ))}
                </span>
              )}
              {(formTitle || access) && (
                <span className="mt-1 flex flex-wrap items-center gap-2">
                  {formTitle && (
                    <span className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-(--border-default) bg-(--surface-card) px-2 py-0.5 bg-caption font-medium text-(--text-secondary)">
                      <FileText size={12} aria-hidden="true" className="shrink-0" />
                      <span className="truncate">{formTitle}</span>
                    </span>
                  )}
                  {access && <span className="rounded-md bg-(--info-surface) px-2 py-0.5 bg-caption font-medium text-(--info-text)">{access}</span>}
                </span>
              )}
              {/* On a phone the time and the action sit under the text; wider, at the right. */}
              <span className="mt-1 flex items-center justify-between gap-3 sm:hidden">
                {time}
                {action && <span className="bg-body-sm font-semibold text-(--text-link)">{action}</span>}
              </span>
            </>
          )}
        </span>

        {!compact && (
          <span className="hidden shrink-0 flex-col items-end gap-3 self-stretch sm:flex">
            {time}
            {action && (
              <span className="mt-auto inline-flex items-center gap-1 bg-body-sm font-semibold text-(--text-link)">
                {action}
                <ArrowRight size={14} aria-hidden="true" />
              </span>
            )}
          </span>
        )}
      </button>
    </li>
  );
}
