/**
 * The overview's recent responses: a row names its sender (or the response's number), shows one answer with its question,
 * and opens that response. It used to show only the first stored value, with nothing to say what it answered.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RecentResponsesList } from '@/components/forms/RecentResponsesList';
import type { FormField } from '@/types/form';
import type { IResponse } from '@/types/response';

const field = (fieldId: string, label: string, type: FormField['type'] = 'short_text', order = 0) => ({ fieldId, label, type, order }) as FormField;
const FIELDS = [field('f0', 'Screenshot', 'image_upload'), field('f1', 'Full name', 'short_text', 1), field('f2', 'What is still open?', 'long_text', 2), field('f3', 'Email', 'email', 3)];
const response = (over: Partial<IResponse>) => ({ _id: '507f1f77bcf86cd799439011', reference: '#7', answers: {}, submittedAt: new Date().toISOString(), ...over }) as IResponse;
const draw = (answers: IResponse['answers'], inboxHref = '/forms/f1/inbox') => render(<RecentResponsesList responses={[response({ answers })]} fields={FIELDS} inboxHref={inboxHref} />);

describe('RecentResponsesList', () => {
  it('names the sender, shows an answer with its question, and the number', () => {
    draw({ Screenshot: ['a.png'], 'Full name': 'Asha Verma', 'What is still open?': 'Nothing is open', Email: 'asha@example.com' });
    const row = screen.getByRole('link');
    expect(row).toHaveTextContent('Asha Verma');
    expect(row).toHaveTextContent('What is still open?: Nothing is open');
    expect(row).toHaveTextContent('#7');
    expect(row).not.toHaveTextContent('a.png');
  });

  it('shows the signed-in sender’s picture, and their initials without one', () => {
    const picture = 'https://lh3.googleusercontent.com/a/respondent';
    const answers = { 'Full name': 'Asha Verma' };
    const { container, rerender } = render(<RecentResponsesList responses={[response({ answers, respondentAvatarUrl: picture })]} fields={FIELDS} inboxHref="/i" />);
    expect(container.querySelector('img')).toHaveAttribute('src', picture);
    rerender(<RecentResponsesList responses={[response({ _id: 'other', answers })]} fields={FIELDS} inboxHref="/i" />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('AV')).toBeInTheDocument();
  });

  it('is called by its number when nothing says who sent it', () => {
    draw({ 'What is still open?': 'Nothing is open' });
    expect(screen.getByRole('link')).toHaveTextContent('Response #7');
    expect(screen.getByRole('link')).toHaveTextContent('What is still open?: Nothing is open');
  });

  it('still shows a row for a response with no readable answer', () => {
    draw({});
    expect(screen.getByRole('link')).toHaveTextContent('Response #7');
  });

  it.each([
    ['/forms/f1/inbox', '/forms/f1/inbox?responseId=507f1f77bcf86cd799439011'],
    ['/forms/f1/inbox?ws=acme', '/forms/f1/inbox?ws=acme&responseId=507f1f77bcf86cd799439011'],
  ])('opens that response from %s', (inbox, href) => {
    draw({}, inbox);
    expect(screen.getByRole('link')).toHaveAttribute('href', href);
  });
});
