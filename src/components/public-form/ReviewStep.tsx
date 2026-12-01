'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pencil } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { getVisiblePageFields } from '@/lib/logicEngine';
import type { FormField, FormPage } from '@/types/form';
import type { FieldValue } from '@/types/publicForm';
import { InlineFieldEdit } from './InlineFieldEdit';
import { addressLines, currencyOf, formatCurrency, formatDateTime, formatTime12, isDrawnSignature } from '@/lib/fieldDisplay';

// Wireframe 36 "Review Before Submit". Every answer from every page on one
// flat screen: one card per page (card header = page title), each row the field label (small) and
// the answer (strong), side by side where the card is wide enough, with a small Edit button. Edit swaps
// just that row for the real input in place (InlineFieldEdit). Pure presentation over the shell's form
// state — it holds no values and runs no validation of its own: the shell supplies `renderField` and
// `validateField`, so "Save answer" re-runs the form's existing per-page rules.
export interface ReviewStepProps {
  formTitle: string;
  pages: FormPage[];
  fields: FormField[];
  hiddenFieldIds: Set<string>;
  values: Record<string, FieldValue>;
  /** Chosen file names, by fieldId — a file answer is shown as its name. */
  fileNames: Record<string, string>;
  /** The shell's own field renderer, so an inline edit is the exact input the respondent filled. */
  renderField: (field: FormField) => ReactNode;
  /** Re-runs the existing validation for one field; resolves true when it passes. */
  validateField: (fieldId: string) => Promise<boolean>;
  /** Puts a field back to the value it had before an edit began (Cancel). */
  restoreField: (fieldId: string, value: FieldValue) => void;
  onBack: () => void;
  onSubmit: () => void;
  isSubmitting: boolean;
  submitDisabled: boolean;
  submitError: string | null;
  primaryColor: string;
  /** The owner's button theme (style + radius) — same helper the live preview uses. */
  buttonStyle?: React.CSSProperties;
  /** The words on the Back and Submit buttons (the owner's own, or the defaults). */
  labels?: { back: string; submit: string };
  /** Preview mode: shows the "nothing was submitted" note instead of the buttons after Submit. */
  previewSubmitted?: boolean;
  /** Extra content above the buttons (the preview's test-submission controls). */
  extra?: ReactNode;
}

function displayValue(field: FormField, value: FieldValue, fileName?: string): string {
  if (field.type === 'file_upload' || field.type === 'image_upload') return fileName ?? '—';
  if (field.type === 'signature') return value ? (isDrawnSignature(value) ? 'Drawn signature' : String(value)) : '—';
  if (field.type === 'rating') return value ? `${value} / 5` : '—';
  if (field.type === 'time' && typeof value === 'string' && value) return formatTime12(value);
  if (field.type === 'datetime' && typeof value === 'string' && value) return formatDateTime(value);
  if (field.type === 'currency' && value !== undefined && value !== '') return formatCurrency(Number(value), currencyOf(field));
  if (field.type === 'address' && typeof value === 'string') return addressLines(value).join(', ') || '—';
  if (Array.isArray(value)) return value.filter(Boolean).join(', ') || '—'; // an empty link box is not an answer
  if (value === undefined || value === null || value === '') return '—';
  return String(value);
}

export function ReviewStep({
  formTitle,
  pages,
  fields,
  hiddenFieldIds,
  values,
  fileNames,
  renderField,
  validateField,
  restoreField,
  onBack,
  onSubmit,
  isSubmitting,
  submitDisabled,
  submitError,
  buttonStyle,
  labels = { back: 'Back', submit: 'Submit' },
  previewSubmitted,
  extra,
}: ReviewStepProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [original, setOriginal] = useState<FieldValue>(undefined);
  const [saving, setSaving] = useState(false);
  const editButtons = useRef<Record<string, HTMLButtonElement | null>>({});
  const lastEdited = useRef<string | null>(null);

  // Focus returns to the Edit button when the inline editor closes.
  useEffect(() => {
    if (editingId === null && lastEdited.current) {
      editButtons.current[lastEdited.current]?.focus();
      lastEdited.current = null;
    }
  }, [editingId]);

  const groups = pages
    .map((page, index) => ({
      page,
      title: page.title || `Page ${index + 1}`,
      fields: getVisiblePageFields(fields, page.id, hiddenFieldIds),
    }))
    .filter((g) => g.fields.length > 0);

  function startEdit(field: FormField) {
    setOriginal(values[field.fieldId]);
    setEditingId(field.fieldId);
  }

  function cancelEdit(fieldId: string) {
    restoreField(fieldId, original);
    lastEdited.current = fieldId;
    setEditingId(null);
  }

  async function saveEdit(fieldId: string) {
    setSaving(true);
    const valid = await validateField(fieldId);
    setSaving(false);
    if (!valid) return; // stay open — the renderer shows its own error
    lastEdited.current = fieldId;
    setEditingId(null);
  }

  return (
    <div className="flex flex-col gap-4">
      <header>
        <span className="bg-caption font-semibold uppercase tracking-wide text-(--text-muted)">{formTitle}</span>
        <h2 className="bg-h3 text-(--text-primary)">Review your answers</h2>
        <p className="bg-body text-(--text-muted) mt-1">
          Check everything before submitting. Your answers are grouped by page.
        </p>
      </header>

      {groups.map((group) => (
        <section
          key={group.page.id}
          aria-label={group.title}
          className="@container rounded-lg border border-(--border-default) bg-(--surface-card)"
        >
          <h3 className="px-4 py-2 border-b border-(--border-default) bg-body font-semibold text-(--text-primary)">
            {group.title}
          </h3>
          <dl className="divide-y divide-(--border-subtle)">
            {group.fields.map((field) =>
              editingId === field.fieldId ? (
                <div key={field.fieldId} className="p-3">
                  <InlineFieldEdit
                    onSave={() => void saveEdit(field.fieldId)}
                    onCancel={() => cancelEdit(field.fieldId)}
                    isSaving={saving}
                  >
                    {renderField(field)}
                  </InlineFieldEdit>
                </div>
              ) : (
                <div key={field.fieldId} className="flex items-center justify-between gap-3 py-1.5 pl-4 pr-2">
                  <div className="min-w-0 flex-1 @md:grid @md:grid-cols-3 @md:items-baseline @md:gap-3">
                    <dt className="bg-caption text-(--text-muted) break-words">{field.label}</dt>
                    <dd className="bg-body-sm font-semibold text-(--text-primary) break-words @md:col-span-2">
                      {displayValue(field, values[field.fieldId], fileNames[field.fieldId])}
                    </dd>
                  </div>
                  <Button
                    ref={(el) => {
                      editButtons.current[field.fieldId] = el;
                    }}
                    type="button"
                    variant="ghost"
                    size="small"
                    className="shrink-0 pointer-coarse:min-h-11"
                    onClick={() => startEdit(field)}
                    disabled={editingId !== null || isSubmitting}
                    aria-label={`Edit ${field.label}`}
                  >
                    <Pencil size={14} aria-hidden="true" />
                    Edit
                  </Button>
                </div>
              )
            )}
          </dl>
        </section>
      ))}

      {extra}

      {submitError && (
        <p role="alert" className="bg-caption text-(--error-text) font-semibold">
          {submitError}
        </p>
      )}

      {previewSubmitted ? (
        <p className="bg-body-sm text-center text-(--text-muted) font-medium">
          This is a preview — nothing was submitted.
        </p>
      ) : (
        <div className="form-btn-row flex gap-3">
          <Button type="button" variant="secondary" className="form-btn flex-1" onClick={onBack} disabled={isSubmitting || editingId !== null}>
            {labels.back}
          </Button>
          <Button
            type="button"
            className="form-btn flex-1"
            style={buttonStyle}
            onClick={onSubmit}
            isLoading={isSubmitting}
            disabled={submitDisabled || editingId !== null}
            aria-label={isSubmitting ? 'Submitting your response...' : undefined}
          >
            {labels.submit}
          </Button>
        </div>
      )}
    </div>
  );
}
