'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { DndContext, DragOverlay, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent, type Modifier } from '@dnd-kit/core';
import { SortableContext, horizontalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Plus, X } from 'lucide-react';
import type { FormPage } from '@/types/form';

export interface PageSwitcherProps {
  pages: FormPage[];
  activePageId: string | null;
  fieldCounts: Record<string, number>;
  onSelectPage: (pageId: string) => void;
  onAddPage: () => void;
  onDeletePage: (pageId: string) => void;
  /** Put the first page where the second one is. */
  onMovePage: (pageId: string, overPageId: string) => void;
}

const fieldsText = (n: number) => `${n} ${n === 1 ? 'field' : 'fields'}`;

/** An arrow step: notched where it follows another, pointed where another follows it. The first and last ends stay square. */
function stepShape(first: boolean, last: boolean): string {
  const right = last ? '100% 0, 100% 100%' : 'calc(100% - 12px) 0, 100% 50%, calc(100% - 12px) 100%';
  return `polygon(0 0, ${right}, 0 100%${first ? '' : ', 12px 50%'})`;
}

// A page step is dragged sideways only: it lives in a single row.
const sideways: Modifier = ({ transform }) => ({ ...transform, y: 0 });
const SLIDE = { duration: 220, easing: 'cubic-bezier(0.2, 0, 0, 1)' };
const lessMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

interface PageStepProps {
  page: FormPage;
  index: number;
  total: number;
  active: boolean;
  fieldCount: number;
  onSelect: () => void;
  onDelete: () => void;
  /** One place left (-1) or right (1). */
  onNudge: (by: -1 | 1) => void;
}

function PageStep({ page, index, total, active, fieldCount, onSelect, onDelete, onNudge }: PageStepProps) {
  const movable = total > 1;
  const { listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging, isSorting, newIndex } = useSortable({ id: page.id, disabled: !movable, transition: SLIDE });
  // While a step is being dragged, every step already shows the number and arrow ends of the place it would land in.
  const place = isSorting ? newIndex : index;
  const title = page.title?.trim();
  const first = place === 0;
  const last = place === total - 1;
  const clipPath = stepShape(first, last);
  const ends = `${first ? 'rounded-l-md' : ''} ${last ? 'rounded-r-md' : ''}`;

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!movable || !e.shiftKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    const button = e.currentTarget;
    onNudge(e.key === 'ArrowLeft' ? -1 : 1);
    requestAnimationFrame(() => button.focus()); // moving the step in the row can drop the focus
  };

  return (
    <div
      ref={setNodeRef}
      data-active={active}
      // The element's own colour is the outline; the layer inside, 1px in (2px on keyboard focus), is the fill.
      style={{ clipPath, transform: CSS.Translate.toString(transform), transition }}
      className={`group relative isolate flex shrink-0 select-none items-center bg-body-sm font-semibold has-focus-visible:bg-(--border-focus) ${ends} ${index === 0 ? '' : '-ml-2'} ${isDragging ? 'opacity-30' : ''} ${
        active ? 'bg-(--action-primary-hover) text-(--accent-soft-text)' : 'bg-(--border-default) text-(--text-secondary) hover:bg-(--border-strong)'
      }`}
    >
      <span
        aria-hidden="true"
        style={{ clipPath }}
        className={`absolute inset-px -z-10 group-has-focus-visible:inset-0.5 ${ends} ${active ? 'bg-(--accent-soft)' : 'bg-(--surface-card)'}`}
      />
      <button
        ref={setActivatorNodeRef}
        {...listeners}
        onKeyDown={onKeyDown}
        aria-keyshortcuts={movable ? 'Shift+ArrowLeft Shift+ArrowRight' : undefined}
        type="button"
        onClick={onSelect}
        aria-pressed={active}
        title={`${title || 'Untitled form'} — ${fieldsText(fieldCount)}`}
        className={`flex min-h-11 min-w-11 items-center justify-center gap-1 outline-none lg:min-h-9 ${movable ? 'cursor-grab active:cursor-grabbing' : ''} ${index > 0 ? 'pl-4' : movable ? 'pl-2' : 'pl-3'} ${
          active && total > 1 ? (index === total - 1 ? 'pr-3 lg:pr-1' : 'pr-5 lg:pr-1') : index === total - 1 ? 'pr-3' : 'pr-5'
        }`}
      >
        {/* The dots say "this can be moved" without having to try. */}
        {movable && <GripVertical size={14} aria-hidden="true" className="shrink-0 opacity-40 group-hover:opacity-80" />}
        {title && <span aria-hidden="true">{place + 1}.</span>}
        <span className="max-w-40 truncate">{title || `Page ${place + 1}`}</span>
      </button>
      {active && total > 1 && (
        <span className={`hidden lg:inline-flex ${index === total - 1 ? 'pr-1' : 'pr-3'}`}>
          <button
            type="button"
            onClick={onDelete}
            aria-label={`Delete page ${index + 1}`}
            title="Delete page"
            className="flex size-7 items-center justify-center rounded text-(--accent-soft-text) hover:text-(--error-text) focus-visible:outline-2 focus-visible:outline-(--border-focus)"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </span>
      )}
    </div>
  );
}

// The row of page steps above the canvas, drawn as joined arrows in page order. One page is always active; its
// questions are the only ones shown. A step reads its number and the page's name, or "Page N" while it has none. From
// 1024px the active one carries an X that deletes the page (Undo brings it back); below that, renaming and deleting
// stay desktop-only, said so rather than silently missing. A step is dragged to move its page (Shift + arrow keys from
// the keyboard); the others slide out of its way.
export function PageSwitcher({ pages, activePageId, fieldCounts, onSelectPage, onAddPage, onDeletePage, onMovePage }: PageSwitcherProps) {
  const rowRef = useRef<HTMLDivElement>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const draggedIndex = pages.findIndex((p) => p.id === draggedId);
  // A few pixels (or a short hold of a finger) before it is a drag, so a click still selects and a swipe still scrolls.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  );
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setDraggedId(null);
    if (over && over.id !== active.id) onMovePage(String(active.id), String(over.id));
  };

  // A new page, or one picked by undo, may sit outside the visible part of the row. Only the row scrolls, never the page.
  useEffect(() => {
    const row = rowRef.current;
    const active = row?.querySelector<HTMLElement>('[data-active="true"]');
    if (!row || !active) return;
    const end = active.offsetLeft + active.offsetWidth;
    if (active.offsetLeft < row.scrollLeft) row.scrollLeft = active.offsetLeft;
    else if (end > row.scrollLeft + row.clientWidth) row.scrollLeft = end - row.clientWidth;
  }, [activePageId, pages.length]);

  return (
    <div className="mx-auto flex w-full max-w-190 shrink-0 flex-col gap-1 py-2 max-lg:border-b max-lg:border-(--border-default) max-lg:bg-(--surface-card) max-lg:px-3">
      <div className="flex items-center gap-3">
        <div role="group" aria-label="Pages" className="flex min-w-0 flex-1 items-center gap-2">
          {/* Only the steps scroll: "Add page" stays in view however many pages there are. */}
          <div ref={rowRef} className="relative flex min-w-0 items-center overflow-x-auto scrollbar-none">
            <DndContext
              id="builder-pages"
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragStart={({ active }) => setDraggedId(String(active.id))}
              onDragCancel={() => setDraggedId(null)}
              onDragEnd={onDragEnd}
            >
              <SortableContext items={pages.map((p) => p.id)} strategy={horizontalListSortingStrategy}>
                {pages.map((page, index) => (
                  <PageStep
                    key={page.id}
                    page={page}
                    index={index}
                    total={pages.length}
                    active={page.id === activePageId}
                    fieldCount={fieldCounts[page.id] ?? 0}
                    onSelect={() => onSelectPage(page.id)}
                    onDelete={() => onDeletePage(page.id)}
                    onNudge={(by) => pages[index + by] && onMovePage(page.id, pages[index + by].id)}
                  />
                ))}
              </SortableContext>
              {/* The step in the hand: lifted off the row, and it settles into its new place when let go. */}
              <DragOverlay modifiers={[sideways]} dropAnimation={draggedId && lessMotion() ? null : undefined}>
                {draggedIndex >= 0 && (
                  <div className="flex h-full w-full scale-105 cursor-grabbing items-center justify-center gap-1 rounded-md border border-(--border-focus) bg-(--surface-card) px-3 bg-body-sm font-semibold text-(--text-primary) shadow-(--shadow-lg)">
                    <GripVertical size={14} aria-hidden="true" className="shrink-0" />
                    <span className="max-w-40 truncate">{pages[draggedIndex].title?.trim() || `Page ${draggedIndex + 1}`}</span>
                  </div>
                )}
              </DragOverlay>
            </DndContext>
          </div>
          <button
            type="button"
            onClick={onAddPage}
            aria-label="Add page"
            title="Add page"
            className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-md border border-dashed border-(--border-strong) bg-body-sm font-semibold text-(--text-secondary) hover:bg-(--surface-hover) focus-visible:outline-2 focus-visible:outline-(--border-focus) lg:min-h-9 lg:px-3"
          >
            <Plus size={16} aria-hidden="true" />
            <span className="hidden whitespace-nowrap lg:inline">Add page</span>
          </button>
        </div>
        <span className="hidden shrink-0 bg-body-sm text-(--text-muted) lg:inline">{fieldsText(fieldCounts[activePageId ?? ''] ?? 0)}</span>
      </div>
      <p className="bg-caption text-(--text-muted) lg:hidden">Hold a page and drag it to move it. Renaming and deleting pages needs a larger screen.</p>
    </div>
  );
}
