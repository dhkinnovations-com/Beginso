import { z } from 'zod';
import type { FormField } from '@/types/form';
import { linkList, maxLinksOf, safeHttpUrl } from '@/lib/fieldDisplay';

import { addressParts } from '@/lib/fieldDisplay';

/**
 * Builds a Zod schema for a subset of fields (visible fields on the current page,
 * or all visible fields at final submit time). Hidden fields are excluded entirely
 * so they can never trigger a validation error.
 */
export function buildPublicFormSchema(
  fields: FormField[],
  hiddenFieldIds: Set<string>
): z.ZodObject<Record<string, z.ZodTypeAny>> {
  const shape: Record<string, z.ZodTypeAny> = {};

  for (const field of fields) {
    if (hiddenFieldIds.has(field.fieldId)) continue;

    let schema: z.ZodTypeAny;

    switch (field.type) {
      case 'short_text':
      case 'long_text': {
        let s = z.string();
        if (field.maxLength) s = s.max(field.maxLength);
        schema = field.required ? s.min(1, 'This field is required') : s.optional();
        break;
      }
      case 'email': {
        // "required" must be checked before "email format" — an empty string fails both,
        // and whichever check is chained first wins the reported error message.
        schema = field.required
          ? z.string().min(1, 'This field is required').email('Please enter a valid email address.')
          : z.string().email('Please enter a valid email address.').optional().or(z.literal(''));
        break;
      }
      case 'phone': {
        schema = field.required
          ? z.string().min(1, 'This field is required').regex(/^[\d\s\-+]+$/, 'Please enter a valid phone number.')
          : z.string().regex(/^[\d\s\-+]+$/, 'Please enter a valid phone number.').optional().or(z.literal(''));
        break;
      }
      case 'number':
      case 'currency': {
        // z.coerce.number() converts '' to 0 (Number('') === 0), so a required field left
        // blank would silently pass as "0" instead of failing — preprocess blank input to
        // undefined first so the required check actually fires.
        let n = field.required
          ? z.coerce.number({ error: 'This field is required' })
          : z.coerce.number();
        if (field.min !== undefined && field.max !== undefined) {
          n = n
            .min(field.min, `Must be between ${field.min} and ${field.max}.`)
            .max(field.max, `Must be between ${field.min} and ${field.max}.`);
        } else if (field.min !== undefined) {
          n = n.min(field.min, `Must be at least ${field.min}.`);
        } else if (field.max !== undefined) {
          n = n.max(field.max, `Must be at most ${field.max}.`);
        }
        const numberSchema = field.required ? n : n.optional();
        schema = z.preprocess(
          (val) => (val === '' || val === null ? undefined : val),
          numberSchema
        );
        break;
      }
      case 'date': {
        // minDate/maxDate are only enforced by the native <input min/max> hint otherwise —
        // unlike number's min/max just above, which is checked here too. Values are ISO
        // 'YYYY-MM-DD' strings, so lexicographic comparison is chronological comparison.
        // .refine() must come after .min(1, ...) — it returns ZodEffects, which drops
        // ZodString's own .min()/.optional(), so "required" has to be applied first.
        const { minDate, maxDate } = field;
        const inRange = (v: string) => v === '' || ((!minDate || v >= minDate) && (!maxDate || v <= maxDate));
        const rangeMessage = minDate && maxDate
          ? `Must be between ${minDate} and ${maxDate}.`
          : minDate
          ? `Must be on or after ${minDate}.`
          : `Must be on or before ${maxDate}.`;

        const base = field.required ? z.string().min(1, 'This field is required') : z.string();
        const withRange = minDate || maxDate ? base.refine(inRange, rangeMessage) : base;
        schema = field.required ? withRange : withRange.optional();
        break;
      }
      case 'dropdown':
      case 'multiple_choice': {
        // Controller-managed fields (no RHF register()) start as `undefined`, not `''`,
        // until touched — z.string() rejects undefined at the base type check before
        // .min(1, ...) ever runs, surfacing Zod's raw "expected string" message instead
        // of ours. Preprocess undefined/null to '' so the intended message actually fires.
        const s = z.string().min(1, 'This field is required');
        schema = field.required
          ? z.preprocess((v) => (v === undefined || v === null ? '' : v), s)
          : z.string().optional();
        break;
      }
      case 'checkbox': {
        // Same issue as dropdown/multiple_choice, for the array base type.
        const s = z.array(z.string()).min(1, 'Please select at least one option.');
        schema = field.required
          ? z.preprocess((v) => (v === undefined || v === null ? [] : v), s)
          : z.array(z.string()).optional();
        break;
      }
      case 'rating': {
        // Stars are Controller-managed, so an untouched field is undefined, not ''.
        const r = z.coerce.number({ error: 'This field is required' }).int().min(1, 'Please choose a rating.').max(5);
        schema = field.required
          ? z.preprocess((v) => (v === '' || v === null ? undefined : v), r)
          : z.preprocess((v) => (v === '' || v === null ? undefined : v), r.optional());
        break;
      }
      case 'yes_no': {
        const s = z.enum(['Yes', 'No'], { error: 'Please choose Yes or No.' });
        schema = field.required
          ? z.preprocess((v) => (v === undefined || v === null ? '' : v), s)
          : z.preprocess((v) => (v === '' || v === null ? undefined : v), s.optional());
        break;
      }
      case 'url': {
        const valid = (v: string) => v === '' || safeHttpUrl(v) !== null;
        const max = maxLinksOf(field);
        if (max > 1) {
          // Several boxes, one answer: the list of what was typed, blank boxes dropped. The message sits on the question, not on one box.
          const list = z
            .array(z.string(), { error: 'This field is required' })
            .max(max, `You can add up to ${max} links.`)
            .refine((links) => links.every(valid), 'Please enter a valid web address starting with http:// or https://.');
          schema = z.preprocess((v) => {
            const links = linkList(v);
            return links.length > 0 ? links : undefined;
          }, field.required ? list : list.optional());
          break;
        }
        const base = (field.required ? z.string().min(1, 'This field is required') : z.string()).refine(valid, 'Please enter a valid web address starting with http:// or https://.');
        schema = field.required ? base : base.optional();
        break;
      }
      case 'time': {
        const base = (field.required ? z.string().min(1, 'This field is required') : z.string()).refine(
          (v) => v === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(v),
          'Please enter a valid time.'
        );
        schema = field.required ? base : base.optional();
        break;
      }
      case 'datetime': {
        const base = (field.required ? z.string().min(1, 'This field is required') : z.string()).refine(
          (v) => v === '' || /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(v),
          'Please enter a valid date and time.'
        );
        schema = field.required ? base : base.optional();
        break;
      }
      case 'address': {
        // Newline-separated lines; "required" means one of them besides the country (which may be pre-selected) is filled in.
        const base = z.string().max(800, 'Address is too long.');
        schema = field.required
          ? z.preprocess((v) => (v === undefined || v === null ? '' : v), base.refine((v) => addressParts(v).slice(0, -1).some((part) => part.trim() !== ''), 'This field is required'))
          : base.optional();
        break;
      }
      case 'signature': {
        const s = z.string().min(1, 'Please sign before submitting.');
        schema = field.required
          ? z.preprocess((v) => (v === undefined || v === null ? '' : v), s)
          : z.string().optional();
        break;
      }
      case 'image_upload':
      case 'file_upload': {
        // Value is the picked file's name (a placeholder); the file itself travels outside the form values.
        // Same undefined-preprocess issue as dropdown/multiple_choice/checkbox above.
        const s = z.string().min(1, 'This field is required');
        schema = field.required
          ? z.preprocess((v) => (v === undefined || v === null ? '' : v), s)
          : z.string().optional();
        break;
      }
    }

    shape[field.fieldId] = schema;
  }

  return z.object(shape);
}
