'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  CardGridSkeleton,
  InsightsBodySkeleton,
  ListBodySkeleton,
  PageHeaderSkeleton,
  RowListSkeleton,
  SettingsBodySkeleton,
  SkeletonRegion,
  TableBlockSkeleton,
  ToolbarSkeleton,
} from '@/components/ui/PageSkeletons';

const page = (body: ReactNode, header: { description?: boolean; action?: boolean } = {}) => (
  <div className="flex flex-col gap-4">
    <PageHeaderSkeleton {...header} />
    {body}
  </div>
);
const table = (
  <SkeletonRegion>
    <TableBlockSkeleton />
  </SkeletonRegion>
);

// The shape of each page while its code is on the way, the same in a workspace (/w/:slug/...) as in the personal space, so one skeleton
// is not swapped for a differently shaped one.
const SHAPES: Record<string, () => ReactNode> = {
  forms: () => page(<ListBodySkeleton />, { action: true }),
  'form-responses': () =>
    page(
      <>
        <ToolbarSkeleton />
        <CardGridSkeleton count={8} columns={4} />
      </>,
      { description: true },
    ),
  inbox: () => page(<ListBodySkeleton />, { action: true }),
  insights: () => page(<InsightsBodySkeleton />, { description: true }),
  templates: () => page(<CardGridSkeleton count={8} columns="wide" media />, { description: true }),
  shared: () => page(<CardGridSkeleton count={4} columns="wide" />),
  workspaces: () => page(<CardGridSkeleton count={3} columns="wide" />, { action: true }),
  'my-submissions': () => page(<CardGridSkeleton count={3} columns="wide" />, { description: true }),
  notifications: () => page(<RowListSkeleton />, { description: true, action: true }),
  trash: () => page(<RowListSkeleton rows={4} />),
  activity: () => page(<RowListSkeleton rows={8} />, { description: true }),
  exports: () => page(<RowListSkeleton rows={4} />),
  team: () => page(table, { action: true }),
  audit: () => page(table),
  roles: () => page(table, { description: true }),
  settings: () => page(<SettingsBodySkeleton />, { description: true }),
};

/** The route-level loading screen: shaped like the page being opened, or a general shape for any other. */
export function RouteLoading() {
  const path = (usePathname() ?? '').replace(/^\/w\/[^/]+/, '');
  const shape = SHAPES[path.split('/')[1] ?? ''];
  // A single item under a section (/inbox/:id) has its own shape: the general one.
  if (shape && path.split('/').filter(Boolean).length === 1) return <>{shape()}</>;
  return (
    <div aria-busy="true" aria-live="polite" role="status" className="flex flex-col gap-4">
      <span className="sr-only">Loading…</span>
      <div className="flex flex-col gap-2">
        <Skeleton variant="title" width="30%" />
        <Skeleton variant="text" width="50%" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Skeleton variant="block" height={96} />
        <Skeleton variant="block" height={96} />
        <Skeleton variant="block" height={96} />
      </div>
      <Skeleton variant="block" height={280} />
    </div>
  );
}
