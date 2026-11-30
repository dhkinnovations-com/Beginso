'use client';

// Wireframe Screen 06: Workspace Home.
// The loading skeleton, empty state, error card, and the populated two-column
// dashboard split (stat cards + quick actions + recent forms / recent activity).
// Real data wiring (actual form list per workspace) is done via the existing workspaceKeys.forms
// query key factory, scoped to this workspace context.

import { useAuth } from '@/hooks/useAuth';
import { WELCOME_DESCRIPTION, welcomeTitle } from '@/lib/welcome';
import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useCustomDashboard } from '@/components/dashboard-grid/CustomDashboard';
import { workspaceDefaults, workspaceMetrics } from '@/components/dashboard-grid/workspaceHome';
import { Plus, LayoutTemplate, FilePlus, Table, Settings, Download, Clock, BarChart2, Edit3, Share2 } from 'lucide-react';
import { formsService } from '@/services/forms';
import { eventsService } from '@/services/events';
import { activityKeys, dashboardKeys, workspaceKeys } from '@/lib/queryKeys';
import { dashboardService } from '@/services/dashboard';
import { useWorkspaceRole } from '@/hooks/useWorkspaceRole';
import { useEventAvatars } from '@/hooks/useEventAvatars';
import { canManageDashboard, canManageWorkspaceSettings, canViewTemplates } from '@/lib/roles';
import { ActivityFeed } from '@/components/workspaces/ActivityFeed';
import { PageHeader, Button, EmptyState, Card, Badge, Skeleton, QuickActionsBanner } from '@/components/ui';
import { HomeBodySkeleton } from '@/components/ui/PageSkeletons';
import { FormAccessPanel } from '@/components/team/FormAccessPanel';
import { STATUS_LABEL } from '@/components/forms/formsListUtils';
import type { Form } from '@/types/form';

// Workspace Home page — client component so loading/error/empty/populated states are all
// rendered from a real query rather than hardcoded on the server.
export default function WorkspaceHomePage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;

  const context = { type: 'workspace' as const, workspaceId: slug };
  const [formToShare, setFormToShare] = useState<Form | null>(null);
  const role = useWorkspaceRole(slug);
  const { user } = useAuth();
  const avatarOf = useEventAvatars(slug);

  // Same feed as /w/[slug]/activity, first five events.
  const activity = useQuery({
    queryKey: [...activityKeys.all(slug), 'recent', 5],
    queryFn: () => eventsService.listWorkspaceActivity(slug, 1, 5),
    retry: false,
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: [...workspaceKeys.forms(context), 'all'],
    // Real bug found and fixed: context was computed above but never actually passed to
    // getForms(), so this page's "your forms" list silently showed every form the caller can
    // see across every context, not just this workspace's (src/services/forms.ts's own comment
    // has the full root-cause — requirePermission()'s workspace resolution falls back to the
    // caller's default workspace when nothing in the request says otherwise).
    queryFn: () => formsService.getAllForms(context),
    staleTime: 60_000,
  });

  const forms = data?.forms ?? [];
  const isEmpty = !isLoading && !error && forms.length === 0;

  // Where responses came from, for the map widget. Optional: a member without dashboard access, or a server without
  // locations, simply has no map (the query is allowed to fail quietly).
  const { data: wsAnalytics } = useQuery({
    queryKey: dashboardKeys.analytics(slug),
    queryFn: () => dashboardService.getWorkspaceAnalytics(slug),
    enabled: !isLoading && !error && !isEmpty && role !== undefined,
    retry: false,
    staleTime: 60_000,
  });
  const metrics = workspaceMetrics(forms, data?.total ?? forms.length, wsAnalytics?.locations);
  const dashboard = useCustomDashboard({
    scope: slug,
    defaults: workspaceDefaults(metrics, role),
    metrics,
    canEdit: canManageDashboard(role),
    enabled: !isLoading && !error && !isEmpty && role !== undefined,
  });

  // Loading state
  // One skeleton from the first paint to the real page (the route's loading.tsx shows this same one): the forms list, and
  // - when there are forms - the widget layout, are both waited for before anything is swapped in.
  if (isLoading || (!error && !isEmpty && dashboard.loading)) {
    return (
      <div className="flex flex-col gap-4 w-full">
        <PageHeader title={welcomeTitle(user?.name)} description={WELCOME_DESCRIPTION} />
        <HomeBodySkeleton />
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className="flex flex-col gap-4 w-full">
        <PageHeader title={welcomeTitle(user?.name)} description={WELCOME_DESCRIPTION} />
        <Card role="alert" className="flex items-center justify-between gap-4">
          <div>
            <p className="bg-body-sm font-semibold text-(--text-primary)">Unable to load workspace data</p>
            <p className="mt-1 bg-caption text-(--text-muted)">Please try again.</p>
          </div>
          <Button variant="secondary" size="small" onClick={() => void refetch()}>
            Try again
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 w-full">
      <PageHeader
        title={welcomeTitle(user?.name)}
        description={WELCOME_DESCRIPTION}
        actions={
          <div className="flex flex-wrap items-center justify-end gap-2">
            {!isEmpty && dashboard.toolbar}
            {!dashboard.editing && (
              <Link href={`/forms/new?ws=${encodeURIComponent(slug)}`}>
                <Button variant="primary">
                  <Plus size={16} className="mr-2" />
                  Create Form
                </Button>
              </Link>
            )}
          </div>
        }
      />

      {isEmpty ? (
        // Empty state (just-created workspace)
        <EmptyState illustration="onboarding"
          icon={<FilePlus className="bg-icon text-(--text-muted)" size={32} aria-hidden="true" />}
          title="Welcome to your workspace!"
          description="Create your first interactive web form or start from one of our professional, pre-built templates to get started."
          primaryAction={
            <Link href={`/forms/new?ws=${encodeURIComponent(slug)}`}>
              <Button variant="primary">Create Form</Button>
            </Link>
          }
          secondaryAction={
            <Link href={`/w/${slug}/templates`}>
              <Button variant="secondary">Browse Templates</Button>
            </Link>
          }
        />
      ) : (
        // Populated state (Screen 06)
        <div className="flex flex-col gap-5">
          {dashboard.body}

          <QuickActionsBanner
            title="Quick Actions"
            description="Manage your forms and data quickly."
            icon={<Table />}
            actions={[
              { label: 'All responses', href: `/w/${slug}/inbox`, icon: <Table /> },
              ...(canViewTemplates(role) ? [{ label: 'Templates', href: `/w/${slug}/templates`, icon: <LayoutTemplate /> }] : []),
              ...(canManageWorkspaceSettings(role) ? [{ label: 'Branding', href: `/w/${slug}/settings?tab=branding`, icon: <Settings /> }] : []),
              { label: 'Exports', href: `/w/${slug}/exports`, icon: <Download /> },
            ]}
          />

          {/* Two-column: Recent forms (left) + Recent Activity (right). */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card className="flex flex-col gap-4">
              <div className="flex items-center gap-2 pb-2 border-b border-(--border-default)">
                <Clock size={14} className="text-(--text-muted)" />
                <h3 className="bg-h5 text-(--text-primary)">Recent forms</h3>
              </div>
              <div className="flex flex-col gap-3">
                {forms.slice(0, 5).map((f) => (
                  <div key={f._id} className="flex flex-col gap-1.5 pb-3 border-b border-(--border-default) last:border-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="bg-body-sm font-semibold text-(--text-primary)">{f.title}</span>
                      <Badge>{f.status === 'published' ? `Active · ${f.responseCount} responses` : STATUS_LABEL[f.status]}</Badge>
                    </div>
                    <div className="flex items-center gap-3 bg-caption text-(--text-muted)">
                      <Link href={`/forms/${f._id}/inbox?ws=${slug}`} className="hover:text-(--text-primary) flex items-center gap-1">
                        <Table size={12} /> Responses
                      </Link>
                      <Link href={`/forms/${f._id}/insights?ws=${slug}`} className="hover:text-(--text-primary) flex items-center gap-1">
                        <BarChart2 size={12} /> Insights
                      </Link>
                      <Link href={`/forms/${f._id}/edit?ws=${slug}`} className="hover:text-(--text-primary) flex items-center gap-1">
                        <Edit3 size={12} /> Edit
                      </Link>
                      {/* Opens FormAccessPanel for this form: there is no /w/[slug]/share route. */}
                      <button
                        type="button"
                        onClick={() => setFormToShare(f)}
                        className="hover:text-(--text-primary) flex items-center gap-1"
                      >
                        <Share2 size={12} /> Share
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="flex flex-col gap-4">
              <div className="pb-2 border-b border-(--border-default)">
                <h3 className="bg-h5 text-(--text-primary)">Recent Activity</h3>
              </div>
              {activity.isLoading ? (
                <Skeleton variant="text" width="100%" height={44} />
              ) : activity.isError ? (
                <p className="bg-caption text-(--text-muted)">Recent activity could not be loaded.</p>
              ) : (
                <>
                  <ActivityFeed events={activity.data ?? []} avatarOf={avatarOf} />
                  {(activity.data?.length ?? 0) > 0 && (
                    <Link href={`/w/${slug}/activity`} className="bg-body-sm font-semibold text-(--action-primary) hover:underline">
                      View all activity
                    </Link>
                  )}
                </>
              )}
            </Card>
          </div>
        </div>
      )}

      <FormAccessPanel
        isOpen={formToShare !== null}
        formId={formToShare?._id ?? ''}
        formTitle={formToShare?.title ?? ''}
        onClose={() => setFormToShare(null)}
      />
    </div>
  );
}
