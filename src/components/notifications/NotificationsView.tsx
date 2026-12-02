'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, Bell } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { OfflineBanner } from '@/components/ui/OfflineBanner';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Tabs } from '@/components/ui/Tabs';
import { useToast } from '@/components/ui/Toast';
import { NotificationRow } from './NotificationRow';
import { useNotifications } from '@/hooks/useNotifications';
import { useNotificationActions } from '@/hooks/useNotificationActions';
import { useWorkspaceList } from '@/hooks/useWorkspaceDestinations';
import { useUnreadCount } from '@/hooks/useUnreadCount';
import { useWorkspaceTimezone } from '@/hooks/useWorkspaceTimezone';
import { collapseRepeats, groupNotifications, type NotificationItem } from '@/lib/notificationGroups';
import { resolveNotificationTarget } from '@/lib/notificationTarget';
import type { NotificationFilter } from '@/types/notification';

const TABS = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'responses', label: 'New responses' },
  { id: 'mentions', label: 'Mentions' },
];

// `tab` is validated against the allowed set; anything else falls back to All.
function parseTab(raw: string | null): NotificationFilter {
  return raw === 'unread' || raw === 'responses' || raw === 'mentions' ? raw : 'all';
}

const EMPTY_COPY: Record<NotificationFilter, { title: string; description: string }> = {
  all: { title: 'You are all caught up', description: 'New submissions, team activity, and system alerts will show up here.' },
  unread: { title: 'Nothing unread.', description: 'New notifications will appear here until you read them.' },
  responses: { title: 'No new responses.', description: 'You are told here when someone answers one of your forms.' },
  mentions: { title: 'No mentions yet.', description: 'Mentions of you in notes appear here.' },
};

interface NotificationsViewProps {
  /** 'personal' or a workspace slug. */
  scope: string;
}

// Wireframe 19: header with Mark all as
// read, tabs, Today / This week / Earlier cards. All / Unread / New responses / Mentions (the wireframe's Team / System filters are
// deliberately not built).
export function NotificationsView({ scope }: NotificationsViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filter = parseTab(searchParams.get('tab'));
  const timeZone = useWorkspaceTimezone(scope);
  const [announcement, setAnnouncement] = useState('');
  const { toast } = useToast();

  // Personal only: narrow the list to one workspace (or to the notifications that belong to none). Kept in the address so it survives a reload.
  const isPersonal = scope === 'personal';
  const workspaces = useWorkspaceList(isPersonal).data ?? [];
  const picked = isPersonal ? searchParams.get('workspace') : null;
  const workspace = picked && (picked === 'personal' || workspaces.some((w) => w.slug === picked)) ? picked : undefined;

  const listQuery = useNotifications(scope, filter, { workspace });
  const { data: unreadCount = 0 } = useUnreadCount(scope);
  const { markAllRead, markRead } = useNotificationActions(scope);

  const items = useMemo(() => listQuery.data?.pages.flatMap((p) => p.items) ?? [], [listQuery.data]);
  const groups = useMemo(() => groupNotifications(items, timeZone), [items, timeZone]);

  function changeTab(id: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (id === 'all') params.delete('tab');
    else params.set('tab', id);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname);
  }

  function changeWorkspace(value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set('workspace', value);
    else params.delete('workspace');
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname);
  }

  function handleSelect(notification: NotificationItem) {
    notification.unreadIds?.forEach((id) => markRead.mutate(id));
    const target = resolveNotificationTarget(notification, scope);
    if (target) router.push(target);
  }

  function handleMarkAll() {
    markAllRead.mutate(undefined, {
      onSuccess: () => setAnnouncement('All notifications marked as read.'),
      // The optimistic change was already rolled back by the hook; tell the user.
      onError: () => toast('Could not mark notifications as read. Please try again.', 'error'),
    });
  }

  const home = scope === 'personal' ? '/dashboard' : `/w/${scope}`;
  const settings = scope === 'personal' ? '/settings' : `/w/${scope}/settings`;
  const empty = EMPTY_COPY[filter];

  return (
    <div className="flex flex-col gap-4 animate-fade-in">
      <PageHeader
        title="Notifications"
        description={unreadCount > 0 ? `${unreadCount} unread` : 'Nothing unread'}
        actionsAlign="center"
        actions={
          <div className="flex flex-wrap items-center justify-end gap-2">
            {isPersonal && workspaces.length > 0 && (
              <Select id="notifications-workspace" aria-label="Workspace" value={workspace ?? ''} onChange={(e) => changeWorkspace(e.target.value)}>
                <option value="">All workspaces</option>
                <option value="personal">Personal</option>
                {workspaces.map((w) => (
                  <option key={w.slug} value={w.slug}>{w.name}</option>
                ))}
              </Select>
            )}
            <Button variant="ghost" onClick={handleMarkAll} isLoading={markAllRead.isPending} disabled={unreadCount === 0}>
              Mark all as read
            </Button>
          </div>
        }
      />
      <OfflineBanner />
      <p role="status" aria-live="polite" className="sr-only">{announcement}</p>

      <Tabs tabs={TABS} activeId={filter} onChange={changeTab} ariaLabel="Notification filters" panelId="notifications-panel" />

      {/* The one list every tab filters: the panel the tabs control. */}
      <div role="tabpanel" id="notifications-panel" aria-labelledby={`tab-${filter}`} className="flex flex-col gap-4">
      {listQuery.isLoading ? (
        <Card padded={false} aria-busy="true" aria-label="Loading notifications">
          <ul className="divide-y divide-(--border-default)">
            {Array.from({ length: 5 }).map((_, i) => (
              <li key={i} className="flex animate-pulse items-start gap-3 px-5 py-3">
                <span className="h-8 w-8 shrink-0 rounded-full bg-(--bg-sunken)" />
                <span className="flex flex-1 flex-col gap-1.5">
                  <span className="h-3.5 w-1/3 rounded bg-(--border-default)" />
                  <span className="h-3 w-2/3 rounded bg-(--bg-sunken)" />
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : listQuery.isError ? (
        <EmptyState
          illustration="error"
          icon={<AlertCircle />}
          title="We could not load your notifications."
          actions={<Button onClick={() => void listQuery.refetch()}>Try again</Button>}
        />
      ) : items.length === 0 ? (
        <EmptyState
          illustration="notifications"
          icon={<Bell />}
          title={empty.title}
          description={empty.description}
          actions={
            filter === 'all' ? (
              <>
                <Link href={home}><Button variant="primary">Go to Home</Button></Link>
                <Link href={settings}><Button variant="secondary">Settings</Button></Link>
              </>
            ) : undefined
          }
        />
      ) : (
        <>
          {groups.map((group) => (
            <section key={group.label} aria-labelledby={`notif-group-${group.label}`} className="flex flex-col gap-2">
              <h2 id={`notif-group-${group.label}`} className="bg-overline text-(--text-muted)">{group.label}</h2>
              <Card padded={false} className="overflow-hidden">
                <ul className="divide-y divide-(--border-subtle)">
                  {collapseRepeats(group.items).map((n) => (
                    <NotificationRow key={n.id} notification={n} onSelect={handleSelect} showWorkspace={scope === 'personal'} />
                  ))}
                </ul>
              </Card>
            </section>
          ))}
          {listQuery.hasNextPage && (
            <div className="flex justify-center">
              <Button variant="secondary" onClick={() => void listQuery.fetchNextPage()} isLoading={listQuery.isFetchingNextPage}>
                Load more
              </Button>
            </div>
          )}
        </>
      )}
      </div>
    </div>
  );
}
