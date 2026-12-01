import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FieldInlineEditor } from '@/components/form-builder/FieldInlineEditor';
import { makeField } from './builderTestUtils';
import type { FormField } from '@/types/form';

function setup(field: FormField) {
  const onUpdate = vi.fn();
  const onUpdateOptions = vi.fn();
  const utils = render(<FieldInlineEditor field={field} onUpdate={onUpdate} onUpdateOptions={onUpdateOptions} />);
  return { onUpdate, onUpdateOptions, ...utils };
}

/** One option of one display setting ("Size" → "Large"). */
const choice = (group: string, name: string) => within(screen.getByRole('radiogroup', { name: group })).getByRole('radio', { name });

describe('FieldInlineEditor: common controls', () => {
  it('editing the label commits on blur, trimmed', async () => {
    const f = makeField('short_text', { label: 'Name' });
    const { onUpdate } = setup(f);
    const input = screen.getByPlaceholderText('Field label');
    await userEvent.clear(input);
    await userEvent.type(input, '  Full name  ');
    expect(onUpdate).not.toHaveBeenCalled();
    await userEvent.tab();
    expect(onUpdate).toHaveBeenCalledWith(f.fieldId, { label: 'Full name' });
  });

  it('the label shows how many of its 100 characters are used, and stops at 100', async () => {
    const f = makeField('short_text', { label: 'Name' });
    setup(f);
    expect(screen.getByText('4/100')).toBeInTheDocument();
    const input = screen.getByPlaceholderText('Field label');
    await userEvent.clear(input);
    await userEvent.type(input, 'x'.repeat(120));
    expect((input as HTMLInputElement).value).toHaveLength(100);
    expect(screen.getByText('100/100')).toBeInTheDocument();
  });

  it('commits shortly after typing stops, without needing a blur (so the edit is not lost on reload)', async () => {
    const f = makeField('short_text', { label: 'Name' });
    const { onUpdate } = setup(f);
    await userEvent.type(screen.getByPlaceholderText('Field label'), ' 2');
    expect(onUpdate).not.toHaveBeenCalled();
    await waitFor(() => expect(onUpdate).toHaveBeenCalledWith(f.fieldId, { label: 'Name 2' }), { timeout: 2000 });
    expect(onUpdate).toHaveBeenCalledTimes(1);
  });

  it('does not commit a cleared label while the user is still typing', async () => {
    const f = makeField('short_text', { label: 'Name' });
    const { onUpdate } = setup(f);
    await userEvent.clear(screen.getByPlaceholderText('Field label'));
    await new Promise((r) => setTimeout(r, 800));
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('Enter commits too', async () => {
    const f = makeField('short_text', { label: 'Name' });
    const { onUpdate } = setup(f);
    await userEvent.type(screen.getByPlaceholderText('Field label'), 'X{Enter}');
    expect(onUpdate).toHaveBeenCalledWith(f.fieldId, { label: 'NameX' });
  });

  it('a blank label is not committed (a label is mandatory)', async () => {
    const f = makeField('short_text', { label: 'Name' });
    const { onUpdate } = setup(f);
    await userEvent.clear(screen.getByPlaceholderText('Field label'));
    await userEvent.tab();
    expect(onUpdate).toHaveBeenCalledWith(f.fieldId, { label: 'Name' });
  });

  it('an unchanged label does not fire an update', async () => {
    const f = makeField('short_text', { label: 'Name' });
    const { onUpdate } = setup(f);
    await userEvent.click(screen.getByPlaceholderText('Field label'));
    await userEvent.tab();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('help text may be cleared to empty', async () => {
    const f = makeField('short_text', { helpText: 'Hint' });
    const { onUpdate } = setup(f);
    await userEvent.clear(screen.getByPlaceholderText('Optional helper copy below the field'));
    await userEvent.tab();
    expect(onUpdate).toHaveBeenCalledWith(f.fieldId, { helpText: '' });
  });

  it('the Required switch reflects and toggles the flag', async () => {
    const f = makeField('short_text', { required: true });
    const { onUpdate } = setup(f);
    const sw = screen.getByRole('switch', { name: 'Required field' });
    expect(sw).toBeChecked();
    await userEvent.click(sw);
    expect(onUpdate).toHaveBeenCalledWith(f.fieldId, { required: false });
  });

  it.each(['rating', 'time', 'datetime', 'address', 'signature'] as const)('%s offers only label, help text and required', (type) => {
    setup(makeField(type));
    expect(screen.getByPlaceholderText('Field label')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Required field' })).toBeInTheDocument();
    expect(screen.queryByText('Placeholder text')).not.toBeInTheDocument();
  });
});

describe('FieldInlineEditor: yes / no button words', () => {
  it('offers label, help text, required and the two button words', () => {
    setup(makeField('yes_no'));
    expect(screen.getByPlaceholderText('Field label')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Required field' })).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Yes')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('No')).toBeInTheDocument();
  });

  it('commits a typed word on blur, and a cleared word goes back to the default', async () => {
    const f = makeField('yes_no', { yesLabel: 'Going' });
    const { onUpdate } = setup(f);
    await userEvent.type(screen.getByPlaceholderText('No'), 'Not going');
    await userEvent.tab();
    expect(onUpdate).toHaveBeenCalledWith(f.fieldId, { noLabel: 'Not going' });
    const yes = screen.getByPlaceholderText('Yes');
    await userEvent.clear(yes);
    await userEvent.tab();
    expect(onUpdate).toHaveBeenCalledWith(f.fieldId, { yesLabel: undefined });
  });
});

describe('FieldInlineEditor: text-like fields', () => {
  it('text fields have a placeholder control', async () => {
    const f = makeField('email');
    const { onUpdate } = setup(f);
    await userEvent.type(screen.getByPlaceholderText('Hint shown inside the field'), 'you@x.com');
    await userEvent.tab();
    expect(onUpdate).toHaveBeenCalledWith(f.fieldId, { placeholder: 'you@x.com' });
  });

  it('short and long text have a max length that is clamped to at least 1 and truncated', async () => {
    const f = makeField('short_text');
    const { onUpdate } = setup(f);
    const input = screen.getByPlaceholderText('No limit');
    await userEvent.type(input, '0');
    await userEvent.tab();
    expect(onUpdate).toHaveBeenLastCalledWith(f.fieldId, { maxLength: 1 });
    await userEvent.clear(input);
    await userEvent.type(input, '12.9');
    await userEvent.tab();
    expect(onUpdate).toHaveBeenLastCalledWith(f.fieldId, { maxLength: 12 });
  });

  it('clearing max length removes the limit', async () => {
    const f = makeField('long_text', { maxLength: 50 } as never);
    const { onUpdate } = setup(f);
    await userEvent.clear(screen.getByPlaceholderText('No limit'));
    await userEvent.tab();
    expect(onUpdate).toHaveBeenCalledWith(f.fieldId, { maxLength: undefined });
  });

  it('email has no max length control', () => {
    setup(makeField('email'));
    expect(screen.queryByPlaceholderText('No limit')).not.toBeInTheDocument();
  });

  it('number fields commit a min/max range on blur', async () => {
    const f = makeField('number');
    const { onUpdate } = setup(f);
    await userEvent.type(screen.getByLabelText('Min'), '1');
    await userEvent.type(screen.getByLabelText('Max'), '10');
    await userEvent.tab();
    expect(onUpdate).toHaveBeenLastCalledWith(f.fieldId, { min: 1, max: 10 });
  });

  it('an inverted range is flagged live and never saved', async () => {
    const f = makeField('number');
    const { onUpdate } = setup(f);
    await userEvent.type(screen.getByLabelText('Min'), '20');
    await userEvent.type(screen.getByLabelText('Max'), '5');
    expect(screen.getByRole('alert')).toHaveTextContent('Min cannot be greater than max. This range is not saved.');
    await userEvent.tab();
    // Leaving Min (while Max was still empty) legitimately saved min only; the inverted pair never is.
    expect(onUpdate).not.toHaveBeenCalledWith(f.fieldId, expect.objectContaining({ max: 5 }));
  });

  it('an emptied range commits undefined bounds', async () => {
    const f = makeField('currency', { min: 1, max: 9 } as never);
    const { onUpdate } = setup(f);
    await userEvent.clear(screen.getByLabelText('Min'));
    await userEvent.clear(screen.getByLabelText('Max'));
    await userEvent.tab();
    expect(onUpdate).toHaveBeenLastCalledWith(f.fieldId, { min: undefined, max: undefined });
  });

  it('currency fields pick a currency', async () => {
    const f = makeField('currency');
    const { onUpdate } = setup(f);
    const select = screen.getByRole('combobox', { name: 'Currency' });
    expect((select as HTMLSelectElement).value).toBe('INR');
    await userEvent.selectOptions(select, 'USD');
    expect(onUpdate).toHaveBeenCalledWith(f.fieldId, { currency: 'USD' });
  });

  it('date fields commit From / To immediately and empty means undefined', () => {
    const f = makeField('date', { minDate: '2026-01-01' } as never);
    const { onUpdate } = setup(f);
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-12-31' } });
    expect(onUpdate).toHaveBeenLastCalledWith(f.fieldId, { maxDate: '2026-12-31' });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '' } });
    expect(onUpdate).toHaveBeenLastCalledWith(f.fieldId, { minDate: undefined });
  });

  it('url fields choose the style and the frame, and the closed section says what is set', async () => {
    const f = makeField('url');
    const { onUpdate } = setup(f);
    expect(screen.getByText('Preview card · With the answer · Original shape · Medium size · Border')).toBeInTheDocument();
    expect(choice('Style', 'Preview card')).toBeChecked();
    await userEvent.click(choice('Style', 'Short link'));
    expect(onUpdate).toHaveBeenLastCalledWith(f.fieldId, { urlPreviewStyle: 'compact' });
    await userEvent.click(choice('Frame', 'No border'));
    expect(onUpdate).toHaveBeenLastCalledWith(f.fieldId, { urlDisplay: 'inline' });
  });

  it('url fields choose position, shape and size like images do', async () => {
    const f = makeField('url');
    const { onUpdate } = setup(f);
    await userEvent.click(choice('Position', 'At the top'));
    expect(onUpdate).toHaveBeenLastCalledWith(f.fieldId, { urlPreviewPosition: 'top' });
    await userEvent.click(choice('Shape', 'Wide'));
    expect(onUpdate).toHaveBeenLastCalledWith(f.fieldId, { urlAspectRatio: '16:9' });
    await userEvent.click(choice('Size', 'Large'));
    expect(onUpdate).toHaveBeenLastCalledWith(f.fieldId, { urlPreviewSize: 'large' });
  });

  it('shape and size only apply to a preview card, so other styles do not show them', () => {
    setup({ ...makeField('url'), urlPreviewStyle: 'compact' } as FormField);
    expect(screen.queryByRole('radiogroup', { name: 'Shape' })).not.toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'Size' })).not.toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Position' })).toBeInTheDocument();
  });
});

describe('FieldInlineEditor: the preview of how an answer will look', () => {
  const show = (field: FormField) =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <FieldInlineEditor field={field} onUpdate={vi.fn()} onUpdateOptions={vi.fn()} />
      </QueryClientProvider>
    );
  const preview = () => screen.getByRole('figure');

  it.each([
    ['url', 'How links look in responses'],
    ['image_upload', 'How images look in responses'],
  ] as const)('%s: is drawn once the section is open, and cannot be clicked', async (type, title) => {
    show(makeField(type));
    expect(screen.queryByRole('figure')).not.toBeInTheDocument();
    await userEvent.click(screen.getByText(title));
    await waitFor(() => expect(preview()).toHaveTextContent('Preview in a response'));
    expect(preview().querySelector('img')).toHaveAttribute('src', '/form-pictures/dusk-waves.jpg');
    expect(preview().querySelector('[inert]')).not.toBeNull();
  });

  it('follows the choices: plain text shows the address instead of the card', async () => {
    show({ ...makeField('url'), urlPreviewStyle: 'text' } as FormField);
    await userEvent.click(screen.getByText('How links look in responses'));
    await waitFor(() => expect(preview()).toHaveTextContent('https://example.com/your-page'));
    expect(preview()).not.toHaveTextContent('Your page title');
    expect(preview().querySelector('img')).toBeNull();
  });
});

describe('FieldInlineEditor: choice fields', () => {
  it('shows the options editor and routes changes to onUpdateOptions', async () => {
    const f = makeField('dropdown', { options: ['A', 'B'] } as never);
    const { onUpdateOptions, onUpdate } = setup(f);
    expect(screen.getByDisplayValue('A')).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole('button', { name: /delete option/i })[0]);
    expect(onUpdateOptions).toHaveBeenCalledWith(f.fieldId, ['B']);
    expect(onUpdate).not.toHaveBeenCalled();
  });
});

describe('FieldInlineEditor: image upload', () => {
  it('shows defaults: top, original shape, large, single image, 10 MB', () => {
    setup(makeField('image_upload'));
    expect(screen.getByText('At the top · Original shape · Large size')).toBeInTheDocument();
    expect(choice('Position', 'At the top')).toBeChecked();
    expect(choice('Shape', 'Original')).toBeChecked();
    expect(choice('Size', 'Large')).toBeChecked();
    expect(screen.getByText('JPG, PNG or WebP · up to 10 MB each.')).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'Maximum images' })).toHaveValue(1);
  });

  it('the display choices start closed, behind one line that opens them', async () => {
    const { container } = setup(makeField('image_upload')) as unknown as { container?: HTMLElement };
    const details = (container ?? document.body).querySelector('details')!;
    expect(details).not.toHaveAttribute('open');
    await userEvent.click(screen.getByText('How images look in responses'));
    expect(details).toHaveAttribute('open');
  });

  it('each choice writes its own key', async () => {
    const f = makeField('image_upload');
    const { onUpdate } = setup(f);
    await userEvent.click(choice('Position', 'With the answer'));
    expect(onUpdate).toHaveBeenLastCalledWith(f.fieldId, { previewPosition: 'inline' });
    await userEvent.click(choice('Shape', 'Square'));
    expect(onUpdate).toHaveBeenLastCalledWith(f.fieldId, { aspectRatio: '1:1' });
    await userEvent.click(choice('Size', 'Small'));
    expect(onUpdate).toHaveBeenLastCalledWith(f.fieldId, { previewSize: 'small' });
  });

  it('lets the form owner type the image limit and saves the number on blur', async () => {
    const f = makeField('image_upload', { allowMultiple: true } as never);
    const { onUpdate } = setup(f);
    const input = screen.getByRole('spinbutton', { name: 'Maximum images' });
    expect(input).toHaveValue(5);
    await userEvent.clear(input);
    await userEvent.type(input, '3');
    await userEvent.tab();
    expect(onUpdate).toHaveBeenLastCalledWith(f.fieldId, { allowMultiple: true, maxImages: 3 });
  });
});

describe('FieldInlineEditor: file upload', () => {
  it('shows the platform-enforced 25 MB limit and allowed types as read-only information', () => {
    setup(makeField('file_upload'));
    expect(screen.getByText('25 MB maximum file size')).toBeInTheDocument();
    expect(screen.getByText('Platform-enforced — cannot be changed.')).toBeInTheDocument();
    ['PDF', 'Word', 'Excel', 'Images', 'Video (MP4)', 'ZIP', 'Plain text'].forEach((t) => expect(screen.getByText(t)).toBeInTheDocument());
  });

  it('has no per-field size or type controls', () => {
    setup(makeField('file_upload'));
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /PDF|Word|Excel|ZIP/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/max.*size/i)).not.toBeInTheDocument();
  });

  it('still lets the label, help text and required flag be edited', async () => {
    const f = makeField('file_upload');
    const { onUpdate } = setup(f);
    await userEvent.click(screen.getByRole('switch', { name: 'Required field' }));
    expect(onUpdate).toHaveBeenCalledWith(f.fieldId, { required: true });
  });
});

describe('FieldInlineEditor: date range', () => {
  it('flags a reversed range inline and does not save it; a valid range is saved (QA A4-002)', () => {
    const f = makeField('date', { minDate: '2026-01-01' });
    const { onUpdate } = setup(f);
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-06-30' } });
    expect(onUpdate).toHaveBeenLastCalledWith(f.fieldId, { maxDate: '2026-06-30' });

    onUpdate.mockClear();
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-31' } }); // after To
    expect(onUpdate).not.toHaveBeenCalled();
    expect(screen.getByText('From cannot be after To. This range is not saved.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-02-01' } });
    expect(onUpdate).toHaveBeenLastCalledWith(f.fieldId, { minDate: '2026-02-01' });
    expect(screen.queryByText(/This range is not saved/)).not.toBeInTheDocument();
  });
});
