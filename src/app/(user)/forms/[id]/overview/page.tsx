'use client';

import { buildPublicFormUrl, publicFormSlug } from '@/lib/publicFormUrl';
import { useContext, useState } from 'react';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Lock, FileQuestion, Link2, Inbox, Share2 } from 'lucide-react';
import { AuthContext } from '@/lib/authContext';
import { formsService } from '@/services/forms';
import { formAccessService } from '@/services/formAccess';
import { eventsService } from '@/services/events';
import { responsesService } from '@/services/responses';
import { analyticsService } from '@/services/analytics';
import { workspacesService } from '@/services/workspaces';
import { formKeys, formAccessKeys, formEventKeys, responseKeys, workspaceKeys, analyticsKeys, teamKeys } from '@/lib/queryKeys';
import { teamService } from '@/services/team';
import { RecentResponsesList } from '@/components/forms/RecentResponsesList';
import { hasCapability } from '@/lib/roles';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import { FormOverviewStats } from '@/components/forms/FormOverviewStats';
import { ShareLinkBanner } from '@/components/forms/ShareLinkBanner';
import { FormDetailsCard } from '@/components/forms/FormDetailsCard';
import { FormActivityCard, FORM_ACTIVITY_FETCH_COUNT } from '@/components/forms/FormActivityCard';
import { FormActivityDrawer } from '@/components/forms/FormActivityDrawer';
import { FormAccessPanel } from '@/components/team/FormAccessPanel';

const RECENT_RESPONSES = 5;


// One flat route for personal and workspace forms alike
// — only the breadcrumb differs. No form-level sidebar: the
// breadcrumb plus the header/card links are the only cross-navigation.
export default function FormOverviewPage() {
  const { id: formId } = useParams<{ id: string }>();
  const [isAccessOpen, setIsAccessOpen] = useState(false);
  const [isActivityOpen, setIsActivityOpen] = useState(false);
  const currentUser = useContext(AuthContext)?.user;

  const overviewQuery = useQuery({
    queryKey: formKeys.overview(formId),
    queryFn: () => formsService.getFormOverview(formId),
  });
  const form = overviewQuery.data?.form;
  const stats = overviewQuery.data?.stats;

  // Same key FormAccessPanel reads, so opening the panel from this page is a cache hit.
  const grantsQuery = useQuery({
    queryKey: formAccessKeys.grants(formId),
    queryFn: () => formAccessService.listGrants(formId),
  });

  // One row over the preview count, so the card can tell "View all" is warranted (FormActivityCard).
  const eventsQuery = useQuery({
    queryKey: formEventKeys.list(formId, 1, FORM_ACTIVITY_FETCH_COUNT),
    queryFn: () => eventsService.listFormEvents(formId, 1, FORM_ACTIVITY_FETCH_COUNT),
  });

  // `stats.responseCount` is overridden with the response list's `total` wherever that is loaded, so
  // the KPI and the "Recent responses" card next to it (which queries /api/responses directly) can
  // never disagree. Without the /overview reply, `stats.responseCount` falls back to the form's own
  // `responseCount` field, which is not trusted over the real list.
  const workspaceId = form?.workspaceId ?? null;
  const workspacesQuery = useQuery({
    queryKey: workspaceKeys.list(),
    queryFn: workspacesService.list,
    enabled: workspaceId !== null,
  });
  const workspace = workspacesQuery.data?.find((w) => w.id === workspaceId);

  // Workspace forms must be queried under their own slug; undefined until it resolves.
  const scope = !form ? undefined : workspaceId === null ? 'personal' : workspace?.slug;
  const responsesQuery = useQuery({
    queryKey: responseKeys.list(scope ?? 'pending', formId, { limit: RECENT_RESPONSES }),
    queryFn: () => responsesService.getResponses({ formId, limit: RECENT_RESPONSES }, scope),
    enabled: !!scope,
  });
  const responseCount = responsesQuery.data?.total;

  // Real view count (nullable: null until the form has a counted view); the Views KPI is omitted when null.
  const viewsQuery = useQuery({
    queryKey: analyticsKeys.overview(formId, {}),
    queryFn: () => analyticsService.getOverview({ formId }, scope),
    enabled: !!scope,
  });

  // "Created by" on a workspace form: the form carries its creator's id, and the member list has the name.
  const creatorId = form?.createdBy;
  const membersQuery = useQuery({
    queryKey: teamKeys.members(scope ?? 'pending'),
    queryFn: () => teamService.listMembers(scope as string),
    enabled: !!scope && workspaceId !== null && !!creatorId && !form?.owner?.name,
  });
  const creatorName = membersQuery.data?.find((m) => m.userId === creatorId)?.name;

  if (overviewQuery.isLoading) {
    return (
      <div className="flex flex-col gap-4" aria-label="Loading form overview">
        <Skeleton variant="title" width="40%" />
        <Skeleton variant="text" width="100%" height={96} />
      </div>
    );
  }

  if (overviewQuery.isError || !form || !stats) {
    const status = (overviewQuery.error as { response?: { status?: number } } | null)?.response?.status;
    if (status === 403) {
      return <EmptyState illustration="no-access" icon={<Lock className="bg-icon" aria-hidden="true" />} title="You do not have access to this form." />;
    }
    if (status === 404) {
      return <EmptyState illustration="not-found" icon={<FileQuestion className="bg-icon" aria-hidden="true" />} title="This form could not be found." />;
    }
    return (
      <Alert variant="error" title="We could not load this form.">
        <Button variant="secondary" size="small" onClick={() => void overviewQuery.refetch()}>
          Retry
        </Button>
      </Alert>
    );
  }

  const effectiveStats = { ...stats, responseCount: responseCount ?? stats.responseCount };

  // Personal form: the caller owns it. Workspace form: their membership role, fail-closed while
  // unknown — Reviewer (or an unresolved role) sees Preview only. A
  // convenience only; the server enforces every one of these (CLAUDE.md).
  const role = form.myRole ?? (workspaceId === null ? 'owner' : workspace?.role);
  const canEdit = role !== undefined && hasCapability(role, 'forms:edit');

  const grantCount = grantsQuery.data?.length;
  const accessLabel =
    grantCount === undefined
      ? grantsQuery.isError ? '—' : '…'
      : workspaceId === null
        ? grantCount === 0 ? 'Just you' : `${grantCount} ${grantCount === 1 ? 'person' : 'people'}`
        : // The grants list holds explicit grants only (not members covered by their role),
          // so no total is claimed.
          grantCount === 0 ? 'Workspace team' : `Workspace team + ${grantCount} other${grantCount === 1 ? '' : 's'}`;

  // Real bug found and fixed: this only checked `form.slug` truthy, so a never-published draft
  // (which already has a slug reserved at creation, per the backend) showed a live-looking,
  // copyable public URL here — while the builder's own Share tab, for the exact same form,
  // correctly says "Publish your form first to get a shareable link." Gated on status too, so
  // the two surfaces agree.
  const publicUrl =
    form.status === 'published' ? buildPublicFormUrl(publicFormSlug(form)) : '';
  const editHref = workspace?.slug ? `/forms/${formId}/edit?ws=${workspace.slug}` : `/forms/${formId}/edit`;
  const inboxHref = workspace?.slug ? `/forms/${formId}/inbox?ws=${workspace.slug}` : `/forms/${formId}/inbox`;

  return (
    <div className="flex flex-col gap-4 animate-fade-in">
      <h1 className="sr-only">Overview</h1>
      <FormOverviewStats
        stats={effectiveStats}
        accessLabel={accessLabel}
        onOpenAccess={() => setIsAccessOpen(true)}
        views={viewsQuery.data?.views}
      />

      {publicUrl ? (
        <ShareLinkBanner url={publicUrl} formTitle={form.title} />
      ) : (
        // Draft / closed: the one next step, in the page's most prominent spot.
        <section
          aria-labelledby="publish-banner-heading"
          className="flex flex-col gap-4 rounded-xl border border-(--warning-border,var(--border-default)) bg-(--warning-bg,var(--surface-hover)) p-5 md:flex-row md:items-center"
        >
          <span className="inline-flex size-12 flex-none items-center justify-center rounded-xl bg-(--surface-card) text-(--action-primary)">
            <Link2 className="size-6" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="publish-banner-heading" className="bg-h4">Publish your form</h2>
            <p className="bg-body-sm m-0 text-(--text-secondary)">
              {form.status === 'closed'
                ? 'This form is closed and no longer accepts responses. Re-publish it to start collecting again.'
                : 'Your form is still a draft and does not have a public link. Publish it to start collecting responses.'}
            </p>
          </div>
          {canEdit && (
            <ButtonLink variant="primary" href={editHref} className="flex-none self-start md:self-center">
              {form.status === 'closed' ? 'Re-publish form' : 'Publish form'}
            </ButtonLink>
          )}
        </section>
      )}

      {/* Both cards take the height of the taller one, so neither leaves a hole beside the other. */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          {/* No "Response sources" card: the backend records no referrer/channel per response. */}
          <section aria-labelledby="recent-responses-heading" className="flex h-full flex-col gap-3 rounded-xl border border-(--border-default) bg-(--surface-card) p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="recent-responses-heading" className="bg-h4">Recent responses</h2>
              <ButtonLink variant="ghost" size="small" href={inboxHref}>
                View all responses →
              </ButtonLink>
            </div>
            {responsesQuery.isLoading ? (
              <Skeleton variant="text" width="100%" height={64} />
            ) : responsesQuery.isError ? (
              <Alert variant="error" title="Could not load responses." />
            ) : !responsesQuery.data || responsesQuery.data.data.length === 0 ? (
              <div className="flex flex-col items-center gap-3">
                <EmptyState
                  icon={<Inbox className="bg-icon" aria-hidden="true" />}
                  title="No responses yet"
                  description="Once someone submits this form, their responses will appear here."
                />
                {canEdit && (
                  <Button variant="secondary" onClick={() => setIsAccessOpen(true)}>
                    <Share2 size={16} className="mr-1.5" aria-hidden="true" />
                    Share form
                  </Button>
                )}
              </div>
            ) : (
              <RecentResponsesList responses={responsesQuery.data.data} fields={form.fields ?? []} inboxHref={inboxHref} />
            )}
          </section>
        </div>

        <FormDetailsCard
          form={form}
          createdBy={form.owner?.name ?? (workspaceId === null ? currentUser?.name : creatorName)}
          editHref={canEdit ? editHref : undefined}
        />
      </div>

      <FormActivityCard
        events={eventsQuery.data}
        isLoading={eventsQuery.isLoading}
        isError={eventsQuery.isError}
        onRetry={() => void eventsQuery.refetch()}
        onViewAll={() => setIsActivityOpen(true)}
      />

      <FormActivityDrawer formId={formId} isOpen={isActivityOpen} onClose={() => setIsActivityOpen(false)} />

      {/* Opened from the "Who can see it" card; the shared header's Share button has its own instance. */}
      <FormAccessPanel formId={formId} formTitle={form.title} isOpen={isAccessOpen} onClose={() => setIsAccessOpen(false)} />
    </div>
  );
}
