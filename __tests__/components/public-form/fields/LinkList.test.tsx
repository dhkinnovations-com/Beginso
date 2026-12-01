/**
 * A link question that takes several links: one box, + for the next one up to the maximum, and what is saved, shown and checked.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UrlRenderer } from '@/components/public-form/fields/UrlRenderer';
import { FieldInlineEditor } from '@/components/form-builder/FieldInlineEditor';
import { FieldPreview } from '@/components/form-builder/FieldPreview';
import { SubmissionView } from '@/components/respondent/SubmissionView';
import { buildPublicFormSchema } from '@/lib/schemas/publicFormSchema';
import { usableDraftValues } from '@/lib/formDraft';
import { isTopUrl } from '@/lib/responseAnswers';
import { Harness, makeField, readValues } from './harness';

const several = makeField({ type: 'url', label: 'Website', maxLinks: 3 });
const add = () => screen.queryByRole('button', { name: 'Add another link' });

describe('filling in', () => {
  it('starts with one box; + adds the next, focused, until the maximum', async () => {
    render(<Harness Renderer={UrlRenderer} field={several} />);
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Remove link/ })).not.toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Website'), 'https://a.io');
    await userEvent.click(add()!);
    expect(screen.getByLabelText('Website, link 2')).toHaveFocus();
    await userEvent.type(screen.getByLabelText('Website, link 2'), 'https://b.io');
    await userEvent.click(add()!);

    expect(screen.getAllByRole('textbox')).toHaveLength(3);
    expect(add()).not.toBeInTheDocument();
    expect(screen.getByText('3 of 3 links')).toBeInTheDocument();
    expect(readValues(screen.getByTestId('values'))).toEqual({ f1: ['https://a.io', 'https://b.io', ''] });
  });

  it('a box can be removed, keeping the others', async () => {
    render(<Harness Renderer={UrlRenderer} field={several} defaultValues={{ f1: ['https://a.io', 'https://b.io'] }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Remove link 1' }));
    expect(screen.getByLabelText('Website')).toHaveValue('https://b.io');
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
  });

  it('shows a pre-filled single link, and an ordinary link question has no +', () => {
    const { unmount } = render(<Harness Renderer={UrlRenderer} field={several} defaultValues={{ f1: 'https://a.io' }} />);
    expect(screen.getByLabelText('Website')).toHaveValue('https://a.io');
    unmount();
    render(<Harness Renderer={UrlRenderer} field={makeField({ type: 'url', label: 'Website' })} />);
    expect(add()).not.toBeInTheDocument();
  });
});

describe('checking', () => {
  const check = (value: unknown, required = true) => buildPublicFormSchema([makeField({ type: 'url', maxLinks: 2, required })], new Set()).safeParse({ f1: value });
  const message = (value: unknown) => check(value).error?.issues[0].message;

  it('sends the typed links only', () => {
    expect(check(['https://a.io', ' ', '']).data).toEqual({ f1: ['https://a.io'] });
    expect(check('https://a.io').data).toEqual({ f1: ['https://a.io'] });
    expect(check([''], false).data?.f1).toBeUndefined();
  });

  it('refuses nothing when required, a bad address, and more than the maximum', () => {
    expect(message([''])).toBe('This field is required');
    expect(message(undefined)).toBe('This field is required');
    expect(message(['https://a.io', 'nope'])).toBe('Please enter a valid web address starting with http:// or https://.');
    expect(message(['https://a.io', 'https://b.io', 'https://c.io'])).toBe('You can add up to 2 links.');
  });

  it('a draft keeps the list, but not for a question that takes one link', () => {
    expect(usableDraftValues({ f1: ['https://a.io'] }, [several])).toEqual({ f1: ['https://a.io'] });
    expect(usableDraftValues({ f1: ['https://a.io'] }, [makeField({ type: 'url' })])).toEqual({});
  });

  it('a list of links still goes to the top of a response when the question asks for that', () => {
    const field = makeField({ type: 'url', urlPreviewPosition: 'top', maxLinks: 2 });
    expect(isTopUrl({ key: 'k', number: 1, label: 'Q', field, value: ['https://a.io', 'https://b.io'], files: [] })).toBe(true);
  });
});

describe('building', () => {
  it('Maximum links is saved when the box is left; one link clears it', async () => {
    const onUpdate = vi.fn();
    render(<FieldInlineEditor field={makeField({ type: 'url' })} onUpdate={onUpdate} onUpdateOptions={vi.fn()} />);
    const box = screen.getByLabelText('Maximum links');
    await userEvent.clear(box);
    await userEvent.type(box, '40');
    await userEvent.tab();
    expect(onUpdate).toHaveBeenLastCalledWith('f1', { maxLinks: 10 });
    await userEvent.clear(box);
    await userEvent.type(box, '1');
    await userEvent.tab();
    expect(onUpdate).toHaveBeenLastCalledWith('f1', { maxLinks: undefined });
  });

  it('the preview says how many', () => {
    render(<FieldPreview field={several} />);
    expect(screen.getByText('Up to 3 links')).toBeInTheDocument();
  });
});

describe('My submissions', () => {
  const mine = [{ fieldId: 'f1', label: 'Website', type: 'url', value: ['https://a.io', 'https://b.io'], required: true, maxLinks: 3 }];

  it('shows each link and edits them in their own boxes', async () => {
    const onSave = vi.fn().mockResolvedValue({});
    render(<SubmissionView fields={mine} canEdit onSave={onSave} />);
    expect(within(screen.getByRole('region', { name: 'Your answers' })).getByText(/https:\/\/a\.io/).textContent).toBe('https://a.io\nhttps://b.io');
    await userEvent.click(screen.getByRole('button', { name: 'Edit my answers' }));
    await userEvent.click(add()!);
    await userEvent.type(screen.getByLabelText('Website, link 3'), 'https://c.io/x,y');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ f1: ['https://a.io', 'https://b.io', 'https://c.io/x,y'] }));
  });

  it('a required question cannot be emptied', async () => {
    const onSave = vi.fn();
    render(<SubmissionView fields={mine} canEdit onSave={onSave} />);
    await userEvent.click(screen.getByRole('button', { name: 'Edit my answers' }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove link 2' }));
    await userEvent.clear(screen.getByLabelText('Website'));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(screen.getByRole('alert')).toHaveTextContent('"Website" is required.');
    expect(onSave).not.toHaveBeenCalled();
  });
});
