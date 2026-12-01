import { Controller } from 'react-hook-form';
import { cn } from '@/lib/utils';
import { maxLinksOf } from '@/lib/fieldDisplay';
import { LinkList } from './LinkList';
import type { FieldRendererProps } from '@/types/publicForm';
import { FieldShell, FIELD_INPUT_CLASSES, FIELD_INPUT_ERROR_CLASSES, FIELD_INPUT_DISABLED_CLASSES } from './FieldShell';

export function UrlRenderer({ field, control, register, error, disabled, inline }: FieldRendererProps) {
  const max = maxLinksOf(field);
  const inputClassName = cn(FIELD_INPUT_CLASSES, error && FIELD_INPUT_ERROR_CLASSES, disabled && FIELD_INPUT_DISABLED_CLASSES);
  const placeholder = field.placeholder || 'https://example.com';

  if (max > 1) {
    return (
      <FieldShell fieldId={field.fieldId} label={field.label} required={field.required} helpText={field.helpText} error={error} inline={inline}>
        <Controller
          name={field.fieldId}
          control={control}
          render={({ field: answer }) => (
            <LinkList
              id={field.fieldId}
              label={field.label}
              // a pre-filled link arrives as one text
              values={Array.isArray(answer.value) ? answer.value.map(String) : answer.value ? [String(answer.value)] : []}
              max={max}
              onChange={answer.onChange}
              onBlur={answer.onBlur}
              inputRef={answer.ref}
              placeholder={placeholder}
              disabled={disabled}
              inputClassName={inputClassName}
            />
          )}
        />
      </FieldShell>
    );
  }

  return (
    <FieldShell fieldId={field.fieldId} label={field.label} required={field.required} helpText={field.helpText} error={error} inline={inline}>
      <input
        type="text"
        inputMode="url"
        autoComplete="url"
        id={field.fieldId}
        placeholder={placeholder}
        maxLength={2048}
        disabled={disabled}
        className={inputClassName}
        {...register(field.fieldId)}
      />
    </FieldShell>
  );
}
