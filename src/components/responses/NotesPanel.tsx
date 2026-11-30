'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowDown, Lock } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/Toast';
import { NoteItem } from './NoteItem';
import { NoteComposer } from './NoteComposer';
import { notesService, MentionAccessError } from '@/services/notes';
import { allResponseActivity, noteKeys } from '@/lib/queryKeys';
import { useMembers } from '@/hooks/useMembers';
import type { Note } from '@/types/note';

export interface NotesPanelProps {
  responseId: string;
  scope: string;
  workspaceName: string;
  currentUserId: string;
  /** Admin+ may delete any note; everyone may edit/delete their own. */
  canDeleteAny: boolean;
}

/** How often an open notes panel checks for a teammate's new notes. One's own changes refetch at once. */
const NOTES_POLL_MS = 20_000;

/**
 * Owns the
 * notes query, composer state, edit/delete/undo. Oldest-first (the wireframe's own order — a
 * conversation reads top to bottom, newest at the bottom next to the composer).
 */
export function NotesPanel({ responseId, scope, workspaceName, currentUserId, canDeleteAny }: NotesPanelProps) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data: members = [] } = useMembers(scope === 'personal' ? undefined : scope);
  const listKey = noteKeys.list(scope, responseId);

  // Live: a note a teammate posts shows up without a reload. There is no push channel, so this
  // polls while the tab is visible (TanStack pauses it in a background tab) and refetches stale
  // notes when the tab regains focus. The app-wide default turns focus-refetch off, which is why
  // notes used to need a page reload.
  const { data: notes, isLoading, isError, refetch } = useQuery({
    queryKey: listKey,
    queryFn: () => notesService.list(responseId, scope),
    refetchInterval: NOTES_POLL_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });

  const scrollRef = useRef<HTMLDivElement>(null);
  // Chat behaviour: stay glued to the newest note while the reader is at the bottom, but never yank
  // someone who scrolled up to read earlier notes — show a "New notes" pill instead.
  const atBottomRef = useRef(true);
  const [atBottom, setAtBottom] = useState(true);
  const [countWhenLeft, setCountWhenLeft] = useState(0);
  const noteCount = notes?.length ?? 0;
  const hasUnseen = !atBottom && noteCount > countWhenLeft;

  useEffect(() => {
    const el = scrollRef.current;
    if (el && atBottomRef.current) el.scrollTop = el.scrollHeight;
  }, [notes]);

  function handleScroll() {
    const el = scrollRef.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
    if (near === atBottomRef.current) return;
    atBottomRef.current = near;
    setAtBottom(near);
    if (!near) setCountWhenLeft(noteCount);
  }

  function jumpToLatest() {
    const el = scrollRef.current;
    if (!el) return;
    atBottomRef.current = true;
    setAtBottom(true);
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: listKey });
    // A new note is also a line in the activity timeline.
    queryClient.invalidateQueries(allResponseActivity);
  }

  const createMutation = useMutation({
    mutationFn: (payload: { body: string; mentionIds: string[] }) => notesService.create(responseId, payload, scope),
    onSuccess: () => {
      atBottomRef.current = true; // your own message always scrolls into view
      setAtBottom(true);
      invalidate();
    },
    onError: (err) => toast(err instanceof MentionAccessError ? err.message : 'Failed to post note. Please try again.', 'error'),
  });

  const updateMutation = useMutation({
    mutationFn: ({ noteId, body, mentionIds }: { noteId: string; body: string; mentionIds: string[] }) =>
      notesService.update(responseId, noteId, { body, mentionIds }, scope),
    onSuccess: invalidate,
    onError: (err) => toast(err instanceof MentionAccessError ? err.message : 'Failed to save note. Please try again.', 'error'),
  });

  const deleteMutation = useMutation({
    mutationFn: (noteId: string) => notesService.remove(responseId, noteId, scope),
    onSuccess: invalidate,
    onError: () => toast('Failed to delete note. Please try again.', 'error'),
  });

  function handleDelete(note: Note) {
    // Undo re-creates the note via the Toast action slot — the same pattern
    // as SaveViewModal's delete-Undo (useSavedViews.deleteView), since there is no dedicated
    // restore endpoint for a single note.
    deleteMutation.mutate(note.id, {
      onSuccess: () => {
        toast('Note deleted.', 'success', undefined, {
          label: 'Undo',
          onClick: () =>
            notesService
              .create(responseId, { body: note.body, mentionIds: note.mentions.map((m) => m.id) }, scope)
              .then(invalidate)
              .catch(() => toast('Failed to restore the note.', 'error')),
        });
      },
    });
  }

  return (
    // max-h-125 = 500px (Tailwind's 4px spacing scale, not an arbitrary value) — header and
    // composer stay put; only the message list below scrolls once it outgrows the space between
    // them, same as any chat window.
    <Card className="flex max-h-125 flex-col gap-3">
      <div className="flex items-start gap-2">
        <Lock size={15} className="mt-0.5 shrink-0 text-(--text-muted)" aria-hidden="true" />
        <div>
          <h3 className="bg-h5 text-(--text-primary)">Internal notes</h3>
          {/* No max-w cap — this is a short caption, not long-form prose, and the 65ch cap was
              forcing an unnecessarily narrow wrap on what should read as one flowing sentence
              across the card's actual width. */}
          <p className="mt-0.5 bg-caption text-(--text-muted)">
            {scope === 'personal' ? 'Only you and the people this form is shared with can see these.' : `Only members of ${workspaceName} can see these.`}{' '}
            The respondent never does, and notes are never included in exports or copies.
          </p>
        </div>
      </div>

      <hr className="border-(--border-default)" />

      {/* min-h-0 is required for a flex child to actually shrink and scroll instead of
          stretching the flex container past its own max-h. */}
      <div ref={scrollRef} onScroll={handleScroll} className="relative min-h-0 flex-1 overflow-y-auto">
        {isLoading ? (
          <div className="flex flex-col gap-2" aria-busy="true">
            <Skeleton variant="text" width="40%" />
            <Skeleton variant="text" width="90%" />
            <Skeleton variant="text" width="70%" />
          </div>
        ) : isError ? (
          <div role="alert" className="flex flex-col items-start gap-2 py-2">
            <p className="bg-body-sm text-(--text-muted)">Couldn&apos;t load notes.</p>
            <Button variant="secondary" size="small" onClick={() => void refetch()}>
              Retry
            </Button>
          </div>
        ) : notes && notes.length > 0 ? (
          // Chat-style list, no divider line between messages — a bubble per message already
          // separates them visually.
          <ul className="flex flex-col">
            {notes.map((note) => (
              <NoteItem
                key={note.id}
                note={note}
                members={members}
                isOwn={note.authorId === currentUserId}
                canDeleteAny={canDeleteAny}
                isSaving={updateMutation.isPending && updateMutation.variables?.noteId === note.id}
                onEdit={(body, mentionIds) => updateMutation.mutate({ noteId: note.id, body, mentionIds })}
                onDelete={() => handleDelete(note)}
              />
            ))}
          </ul>
        ) : (
          <div className="py-2 max-w-[42ch]">
            <p className="bg-body-sm font-medium text-(--text-primary)">No internal notes yet</p>
            <p className="mt-0.5 bg-caption text-(--text-muted)">
              Leave context for whoever picks this up next. Use @ to notify a teammate.
            </p>
          </div>
        )}
      </div>

      {hasUnseen && (
        <Button
          variant="secondary"
          size="small"
          onClick={jumpToLatest}
          className="self-center shadow-(--shadow-md)"
        >
          <ArrowDown size={14} className="mr-1.5" aria-hidden="true" />
          New notes
        </Button>
      )}

      <NoteComposer
        members={members}
        isSubmitting={createMutation.isPending}
        onSubmit={(body, mentionIds) => createMutation.mutate({ body, mentionIds })}
      />
    </Card>
  );
}
