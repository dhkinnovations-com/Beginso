import { describe, it, expect } from 'vitest';
import { askedBeforeTheirAnswer } from '@/lib/logicGraph';
import type { FormField } from '@/types/form';

const field = (fieldId: string, pageId: string, over: Partial<FormField> = {}) => ({ fieldId, pageId, label: fieldId.toUpperCase(), type: 'short_text', ...over }) as FormField;
// "show B when A is yes", stored on A
const a = field('a', 'p1', { logicRules: [{ condition: { fieldId: 'a', operator: 'equals', value: 'yes' }, action: 'show', targetFieldId: 'b' }] });
const b = field('b', 'p2');

describe('askedBeforeTheirAnswer', () => {
  it('is quiet while the answer comes first, or on the same page', () => {
    expect(askedBeforeTheirAnswer([a, b], [{ id: 'p1' }, { id: 'p2' }])).toEqual([]);
    expect(askedBeforeTheirAnswer([a, { ...b, pageId: 'p1' } as FormField], [{ id: 'p1' }, { id: 'p2' }])).toEqual([]);
  });

  it('names the question that now comes before the answer it depends on', () => {
    expect(askedBeforeTheirAnswer([a, b], [{ id: 'p2' }, { id: 'p1' }])).toEqual(['B']);
  });

  it('ignores a deleted question', () => {
    expect(askedBeforeTheirAnswer([a, { ...b, deleted: true } as FormField], [{ id: 'p2' }, { id: 'p1' }])).toEqual([]);
  });
});
