'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { Alert } from '@/components/ui/Alert';
import { Wordmark } from '@/components/landing/Wordmark';
import { usePublicTemplates } from '@/hooks/usePublicTemplates';
import { useAuth } from '@/hooks/useAuth';
import { instantiateTemplate, type TemplateInput } from '@/lib/guest/instantiateTemplate';
import { clearDraft, loadDraft, saveDraft, type GuestDraft } from '@/lib/guest/guestDraft';
import { isGalleryTemplate } from '@/lib/guest/galleryFilter';
import { THUMB_ASPECT, TemplateThumb } from '@/components/templates/TemplateThumb';
import { useNearViewport } from '@/components/templates/TemplateGalleryCard';
import { effectiveBranding, templateToPreviewSchema } from '@/lib/templatePreview';
import { trackFunnel } from '@/lib/guest/funnel';
import { cn } from '@/lib/utils';
import type { Template } from '@/types/form';

const FILTER_FROM = 12; // chips only appear when the gallery is big enough to need them

/** The blank card's picture: an empty sheet with a plus, on a dotted ground. Theme colours only. */
function BlankPicture() {
  return (
    <div className="relative flex w-full items-end justify-center overflow-hidden border-b border-(--border-default) bg-(--accent-soft) bg-[radial-gradient(var(--border-strong)_1px,transparent_1px)] bg-size-[16px_16px]" style={{ aspectRatio: THUMB_ASPECT }}>
      <div className="flex h-5/6 w-1/2 flex-col gap-3 rounded-t-xl border border-b-0 border-(--border-default) bg-(--surface-card) p-4 shadow-(--shadow-md)">
        <span className="h-2.5 w-2/3 rounded-full bg-(--border-strong)" />
        <span className="h-6 rounded-md border border-dashed border-(--border-strong)" />
        <span className="flex flex-1 items-center justify-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-(--action-primary) text-white">
            <Plus size={24} />
          </span>
        </span>
      </div>
    </div>
  );
}

/** The real form, drawn by the same layouts the public form uses. Only once the card is near the screen: there are many of them. */
function CardPicture({ template }: { template: Template | null }) {
  const [ref, near] = useNearViewport<HTMLDivElement>();
  return (
    <div ref={ref} aria-hidden="true">
      {!template ? (
        <BlankPicture />
      ) : near ? (
        <TemplateThumb template={template} />
      ) : (
        <div className="w-full border-b border-(--border-default) bg-(--bg-subtle)" style={{ aspectRatio: THUMB_ASPECT }} />
      )}
    </div>
  );
}

// Screen 1 of the logged-out builder: one click on a card opens the editor. No account, no server write; the only
// request is the public template read.
export default function TryPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const { data: templates, isLoading, error } = usePublicTemplates();
  const [category, setCategory] = useState('all');
  const [existing, setExisting] = useState<GuestDraft | null>(null);
  // Waiting on the "Start over" confirmation: either swap in a new template, or just discard the draft.
  const [pending, setPending] = useState<{ template: Template | null; discardOnly?: boolean } | null>(null);

  useEffect(() => {
    if (!authLoading && isAuthenticated) router.replace('/templates'); // signed in: the normal create-form flow
  }, [authLoading, isAuthenticated, router]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads browser-only storage after mount (SSR has none)
    setExisting(loadDraft());
    trackFunnel('guest_start');
  }, []);

  // Internal/demo templates (showInGallery === false) are never offered to a guest.
  const gallery = useMemo(() => (templates ?? []).filter((t) => isGalleryTemplate(t)), [templates]);
  const categories = useMemo(() => [...new Set(gallery.map((t) => t.category))], [gallery]);
  const showChips = gallery.length > FILTER_FROM && categories.length > 1;
  const visible = gallery.filter((t) => category === 'all' || t.category === category);

  const start = async (template: Template | null) => {
    const fresh = template
      ? instantiateTemplate(template as unknown as TemplateInput)
      : { title: 'Untitled form', fields: [], pages: [{ id: crypto.randomUUID(), order: 0 }], settings: { honeypotEnabled: true } };
    await clearDraft();
    // The same look the card shows: the template's own, or its category's.
    const look = template ? templateToPreviewSchema(template) : null;
    await saveDraft({ ...fresh, settings: { ...fresh.settings, ...(look ? { layout: look.settings.layout } : {}) }, branding: template ? effectiveBranding(template) : {}, designed: true });
    trackFunnel('guest_template_chosen', { template: template?.name ?? 'blank' });
    router.push('/try/build');
  };
  // Landing-page template cards link here with ?template=<id>: open the editor with that template once the list is in.
  const wanted = useRef<string | null>(null);
  useEffect(() => {
    wanted.current = new URLSearchParams(window.location.search).get('template');
  }, []);
  useEffect(() => {
    const t = wanted.current ? gallery.find((x) => x._id === wanted.current) : undefined;
    if (t && !authLoading && !loadDraft()) {
      wanted.current = null;
      void start(t);
    }
  });
  const choose = (template: Template | null) => (existing ? setPending({ template }) : void start(template));

  const cards: { id: string; name: string; description: string; template: Template | null }[] = [
    { id: 'blank', name: 'Blank form', description: 'Start empty and add your own questions.', template: null },
    ...visible.map((t) => ({ id: t._id, name: t.name, description: t.description, template: t })),
  ];

  return (
    <main className="flex min-h-screen flex-col bg-(--bg-page)">
      <header className="flex items-center justify-between px-4 py-4 sm:px-8">
        <Link href="/" aria-label="Beginso home"><Wordmark height={36} /></Link>
        <Link href="/login?next=/forms/claim" className="bg-body-sm font-medium text-(--text-secondary) hover:text-(--text-primary)">Log in</Link>
      </header>

      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 pb-6 sm:px-8">
        {existing && (
          <Alert variant="info" title="You have a form in progress">
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="small" onClick={() => router.push('/try/build')}>Continue</Button>
              <Button size="small" variant="secondary" onClick={() => setPending({ template: null, discardOnly: true })}>Start over</Button>
            </div>
          </Alert>
        )}

        <div>
          <h1 className="bg-h2 text-(--text-primary)">What do you want to collect?</h1>
          <p className="mt-1 bg-body-lg text-(--text-secondary)">Pick a starting point. You can change every question and the look in the editor.</p>
        </div>

        {showChips && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Category">
            {['all', ...categories].map((c) => (
              <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)} className={cn('min-h-9 rounded-md border px-3 bg-body-sm font-medium capitalize', category === c ? 'border-(--border-focus) bg-(--accent-soft) text-(--accent-soft-text)' : 'border-(--border-default) text-(--text-secondary) hover:bg-(--surface-hover)')}>
                {c === 'all' ? 'All' : c}
              </button>
            ))}
          </div>
        )}

        {isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} variant="block" width="100%" height={280} />)}</div>
        ) : (
          <>
            {error && <p className="bg-body-sm text-(--text-muted)">Templates did not load. You can still start with a blank form.</p>}
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {cards.map((c) => (
                <li key={c.id} className="relative flex flex-col overflow-hidden rounded-xl border border-(--border-default) bg-(--surface-card) transition-shadow hover:border-(--border-focus) hover:shadow-(--shadow-md) focus-within:ring-2 focus-within:ring-(--border-focus)">
                  <CardPicture template={c.template} />
                  <div className="flex flex-1 flex-col gap-1 p-4">
                    {/* Stretched over the whole card. The picture holds a button of its own (inert), so the card itself cannot be one. */}
                    <button type="button" disabled={authLoading} onClick={() => choose(c.template)} className="text-left after:absolute after:inset-0 after:z-10 after:content-[''] focus-visible:outline-none">
                      <span className="bg-body font-semibold text-(--text-primary)">{c.name}</span>
                    </button>
                    <p className="line-clamp-2 bg-body-sm text-(--text-secondary)">{c.description}</p>
                  </div>
                </li>
              ))}
            </ul>
            <p className="bg-body-sm text-(--text-secondary)">No account needed. You sign up when you save.</p>
          </>
        )}

      </div>

      <Modal isOpen={!!pending} onClose={() => setPending(null)} title="Start over?" description="Delete your draft on this device and start again?">
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setPending(null)}>Keep my draft</Button>
          <Button
            variant="destructive"
            onClick={async () => {
              const { template, discardOnly } = pending!;
              setPending(null);
              if (discardOnly) {
                await clearDraft();
                setExisting(null);
              } else {
                await start(template);
              }
            }}
          >
            Delete and start again
          </Button>
        </div>
      </Modal>
    </main>
  );
}
