'use client';

import { Controller } from 'react-hook-form';
import { cn } from '@/lib/utils';
import type { FieldRendererProps } from '@/types/publicForm';
import { FieldShell, FIELD_INPUT_CLASSES, FIELD_INPUT_ERROR_CLASSES, FIELD_INPUT_DISABLED_CLASSES } from './FieldShell';
import { AddressBoxes } from './AddressBoxes';

/** Stored as newline-separated lines (see ADDRESS_PARTS); nothing filled in = no answer (''). */
export function AddressRenderer({ field, control, error, disabled, inline }: FieldRendererProps) {
  return (
    <FieldShell fieldId={field.fieldId} label={field.label} required={field.required} helpText={field.helpText} error={error} inline={inline} asGroup>
      <Controller
        name={field.fieldId}
        control={control}
        render={({ field: c }) => (
          <AddressBoxes
            id={field.fieldId}
            labelledBy={`${field.fieldId}-label`}
            value={c.value}
            onChange={c.onChange}
            onBlur={c.onBlur}
            disabled={disabled}
            inputClassName={cn(FIELD_INPUT_CLASSES, error && FIELD_INPUT_ERROR_CLASSES, disabled && FIELD_INPUT_DISABLED_CLASSES)}
            suggest
          />
        )}
      />
    </FieldShell>
  );
}
