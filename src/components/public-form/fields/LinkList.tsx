'use client';

import { useRef } from 'react';
import { Plus, X } from 'lucide-react';

interface LinkListProps {
  /** The first box takes this id, so the question's label points at it. */
  id: string;
  label: string;
  values: string[];
  max: number;
  onChange: (values: string[]) => void;
  onBlur?: () => void;
  placeholder?: string;
  disabled?: boolean;
  inputClassName: string;
  /** Where focus goes when this answer is refused. */
  inputRef?: (el: HTMLInputElement | null) => void;
}

const BUTTON =
  'flex size-10 shrink-0 items-center justify-center rounded-md text-(--text-secondary) transition-colors hover:bg-(--surface-hover) hover:text-(--text-primary) focus-visible:outline-2 focus-visible:outline-(--border-focus) disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:size-11';

/** A link question that takes several links: one box, and a + at its end that adds the next, up to the owner's maximum. */
export function LinkList({ id, label, values, max, onChange, onBlur, placeholder, disabled, inputClassName, inputRef }: LinkListProps) {
  const rows = values.length > 0 ? values : [''];
  // The row to focus once it is on screen: the one + just added, or the neighbour of one just removed.
  const focusRow = useRef<number | null>(null);

  return (
    <div className="flex flex-col gap-2">
      {rows.map((value, i) => {
        const last = i === rows.length - 1;
        return (
          <div key={i} className="flex items-center gap-1">
            <input
              ref={(el) => {
                if (i === 0) inputRef?.(el);
                if (el && focusRow.current === i) {
                  focusRow.current = null;
                  el.focus();
                }
              }}
              type="text"
              inputMode="url"
              autoComplete="url"
              id={i === 0 ? id : `${id}-${i + 1}`}
              aria-label={i === 0 ? undefined : `${label}, link ${i + 1}`}
              placeholder={placeholder}
              maxLength={2048}
              disabled={disabled}
              value={value}
              onChange={(e) => onChange(rows.map((row, n) => (n === i ? e.target.value : row)))}
              onBlur={onBlur}
              className={`min-w-0 flex-1 ${inputClassName}`}
            />
            {rows.length > 1 && (
              <button
                type="button"
                className={BUTTON}
                disabled={disabled}
                aria-label={`Remove link ${i + 1}`}
                onClick={() => {
                  focusRow.current = Math.max(0, i - 1);
                  onChange(rows.filter((_, n) => n !== i));
                }}
              >
                <X size={16} aria-hidden="true" />
              </button>
            )}
            {last && rows.length < max ? (
              <button
                type="button"
                className={`${BUTTON} border border-(--border-default) bg-(--surface-card)`}
                disabled={disabled}
                aria-label="Add another link"
                title="Add another link"
                onClick={() => {
                  focusRow.current = rows.length;
                  onChange([...rows, '']);
                }}
              >
                <Plus size={18} aria-hidden="true" />
              </button>
            ) : (
              // keeps the boxes the same width
              rows.length > 1 && <span aria-hidden="true" className="size-10 shrink-0 pointer-coarse:size-11" />
            )}
          </div>
        );
      })}
      <p className="m-0 bg-caption text-(--text-muted)">
        {rows.length} of {max} links
      </p>
    </div>
  );
}
