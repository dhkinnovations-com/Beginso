/**
 * PublicFormShell — the respondent-facing form: page navigation, validation, review step, submission
 * outcomes, access modes, preview mode and logic-hidden fields. Services, router and auth are mocked.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const push = vi.fn();
const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn(), refresh }), useSearchParams: () => new URLSearchParams() }));
// The sign-in gate embeds the real login form, which reaches for Firebase.
vi.mock('@/lib/firebase', () => ({ auth: {} }));
vi.mock('firebase/auth', () => ({ signOut: vi.fn(), GoogleAuthProvider: vi.fn(), signInWithPopup: vi.fn() }));

const mockAuth = vi.fn();
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => mockAuth() }));

const svc = vi.hoisted(() => ({
  recordView: vi.fn(),
  submitForm: vi.fn(),
  getSubmitTicket: vi.fn(),
  requestEmailVerification: vi.fn(),
  checkEmailCode: vi.fn(),
}));
vi.mock('@/services/publicForm', () => ({ publicFormService: svc }));

import { PublicFormShell } from '@/components/public-form/PublicFormShell';
import type { PublicFormSchema } from '@/types/publicForm';
import type { FormField } from '@/types/form';
import { makeField } from './fields/harness';

const text = (id: string, label: string, over: Record<string, unknown> = {}): FormField =>
  makeField({ fieldId: id, label, type: 'short_text', ...over });

function schema(over: Partial<PublicFormSchema> = {}, fields?: FormField[], layout?: string): PublicFormSchema {
  return {
    title: 'Contact us',
    pages: [{ id: 'p1', title: 'Contact us', order: 0 }] as PublicFormSchema['pages'],
    fields: fields ?? [text('name', 'Name', { required: true, order: 0 }), text('note', 'Note', { order: 1 })],
    branding: {},
    ...over,
    settings: { ...{ honeypotEnabled: true, layout }, ...(over.settings ?? {}) } as PublicFormSchema['settings'],
  };
}

const twoPage = (): PublicFormSchema =>
  schema({
    pages: [
      { id: 'p1', title: 'Step one', order: 0 },
      { id: 'p2', title: 'Step two', order: 1 },
    ] as PublicFormSchema['pages'],
  }, [
    text('a', 'First', { pageId: 'p1', required: true, order: 0 }),
    text('b', 'Second', { pageId: 'p2', required: true, order: 0 }),
  ]);

beforeEach(() => {
  push.mockReset();
  refresh.mockReset();
  svc.recordView.mockReset();
  svc.submitForm.mockReset().mockResolvedValue({ ok: true, status: 200 });
  svc.getSubmitTicket.mockReset().mockResolvedValue({ ticket: 'tkt', expiresInSeconds: 120 });
  svc.requestEmailVerification.mockReset().mockResolvedValue({ verificationId: 'vid-1234567890123456789012' });
  svc.checkEmailCode.mockReset().mockResolvedValue({ state: 'verified', email: 'a@b.co' });
  mockAuth.mockReset().mockReturnValue({ user: null, isLoading: false });
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  sessionStorage.clear();
});

describe('PublicFormShell single page', () => {
  it('renders the page title, the fields and a Submit button (no review for one page)', () => {
    render(<PublicFormShell schema={schema()} slug="s" />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Contact us');
    expect(screen.getByLabelText(/Name/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Submit' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Review answers' })).not.toBeInTheDocument();
  });

  it('shows the required error and does not submit when a required field is empty', async () => {
    render(<PublicFormShell schema={schema()} slug="s" />);
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This field is required');
    expect(svc.submitForm).not.toHaveBeenCalled();
  });

  it('passes a filled honeypot through to the backend so it can discard the bot submission', async () => {
    const { container } = render(<PublicFormShell schema={schema()} slug="s" />);
    await userEvent.type(screen.getByLabelText(/Name/), 'Bot');
    const trap = container.querySelector('input[name="_hp"]') as HTMLInputElement;
    expect(trap).not.toBeNull();
    await userEvent.type(trap, 'gotcha');
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => expect(svc.submitForm).toHaveBeenCalledTimes(1));
    expect(svc.submitForm.mock.calls[0][3]).toBe('gotcha');
  });

  it('submits answers, a blank honeypot and navigates to the success page with the title', async () => {
    render(<PublicFormShell schema={schema({ settings: { successMessage: 'Thanks!' } as PublicFormSchema['settings'] })} slug="my-form" />);
    await userEvent.type(screen.getByLabelText(/Name/), 'Asha');
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    await waitFor(() => expect(svc.submitForm).toHaveBeenCalledTimes(1));
    const [slug, data, files, honeypot, opts] = svc.submitForm.mock.calls[0];
    expect(slug).toBe('my-form');
    expect(data.answers).toEqual(expect.arrayContaining([expect.objectContaining({ fieldId: 'name', fieldType: 'short_text', fieldLabel: 'Name', value: 'Asha' })]));
    expect(data).not.toHaveProperty('respondentEmail');
    expect(files).toEqual({});
    expect(honeypot).toBe('');
    expect(opts).toEqual({ ticket: undefined });

    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    const url = new URL(push.mock.calls[0][0], 'http://x');
    expect(url.pathname).toBe('/f/my-form/success');
    expect(url.searchParams.get('title')).toBe('Contact us');
    expect(url.searchParams.get('message')).toBe('Thanks!');
  });

  it('records one view per tab session', () => {
    const { unmount } = render(<PublicFormShell schema={schema()} slug="s" />);
    unmount();
    render(<PublicFormShell schema={schema()} slug="s" />);
    expect(svc.recordView).toHaveBeenCalledTimes(1);
    expect(svc.recordView).toHaveBeenCalledWith('s');
  });

});

describe('PublicFormShell submit failures', () => {
  async function submitWith(result: unknown) {
    svc.submitForm.mockResolvedValue(result);
    render(<PublicFormShell schema={schema()} slug="s" />);
    await userEvent.type(screen.getByLabelText(/Name/), 'Asha');
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
  }

  it.each([
    [{ ok: false, status: 429 }, /Too many submissions/],
    [{ ok: false, status: 413 }, /answers are too large/],
    [{ ok: false, status: 422, message: 'Phone is invalid' }, /Phone is invalid/],
    [{ ok: false, status: 400, message: 'Field too long' }, /Field too long/],
    [{ ok: false, status: 400 }, /attachment is too large/],
    [{ ok: false, status: 500 }, /Something went wrong/],
    [{ ok: false, status: 401, code: 'LOGIN_REQUIRED' }, /sign-in has expired/],
  ])('maps %j to a friendly message', async (result, message) => {
    await submitWith(result);
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Submit' })).toBeEnabled();
  });

  it('reports a network failure', async () => {
    svc.submitForm.mockRejectedValue(new Error('offline'));
    render(<PublicFormShell schema={schema()} slug="s" />);
    await userEvent.type(screen.getByLabelText(/Name/), 'Asha');
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to connect');
  });
});

describe("PublicFormShell: the owner's own button text", () => {
  const withLabels = (labels: Record<string, string>) => ({ ...twoPage(), branding: { theme: { v: 1 as const, labels } } });

  it("says Continue and Go back instead of Next and Back, and the review step's Submit button says Send it", async () => {
    render(<PublicFormShell schema={withLabels({ next: 'Continue', back: 'Go back', submit: 'Send it' })} slug="s" />);
    expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/First/), 'one');
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await userEvent.type(await screen.findByLabelText(/Second/), 'two');
    expect(screen.getByRole('button', { name: 'Go back' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Review answers' }));
    expect(await screen.findByRole('button', { name: 'Send it' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Go back' })).toBeInTheDocument();
  });

  it('a single page form says Send it on its submit button', () => {
    render(<PublicFormShell schema={{ ...schema(), branding: { theme: { v: 1, labels: { submit: 'Send it' } } } }} slug="s" />);
    expect(screen.getByRole('button', { name: 'Send it' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Submit' })).not.toBeInTheDocument();
  });

  it('marks the buttons for the form look CSS (so size, width and hover can reach them)', () => {
    render(<PublicFormShell schema={twoPage()} slug="s" />);
    const next = screen.getByRole('button', { name: 'Next' });
    expect(next.classList).toContain('form-btn');
    expect(next.parentElement?.classList).toContain('form-btn-row');
  });
});

describe('PublicFormShell multi-page flow', () => {
  it('Next validates the current page, then advances; Back returns with values kept', async () => {
    render(<PublicFormShell schema={twoPage()} slug="s" />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Step one');
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('required');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Step one');

    await userEvent.type(screen.getByLabelText(/First/), 'one');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Step two' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Review answers' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByLabelText(/First/)).toHaveValue('one');
  });

  it('in preview mode Next moves on without answering a required question, so every page can be seen', async () => {
    render(<PublicFormShell schema={twoPage()} slug="s" previewMode />);
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Step two' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('review shows every page, Back returns to the form, and Submit sends all answers', async () => {
    render(<PublicFormShell schema={twoPage()} slug="s" />);
    await userEvent.type(screen.getByLabelText(/First/), 'one');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await userEvent.type(await screen.findByLabelText(/Second/), 'two');
    await userEvent.click(screen.getByRole('button', { name: 'Review answers' }));

    expect(await screen.findByRole('heading', { name: 'Review your answers' })).toBeInTheDocument();
    expect(screen.getByText('First').nextSibling).toHaveTextContent('one');
    expect(screen.getByText('Second').nextSibling).toHaveTextContent('two');
    expect(svc.submitForm).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByLabelText(/Second/)).toHaveValue('two');

    await userEvent.click(screen.getByRole('button', { name: 'Review answers' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Submit' }));
    await waitFor(() => expect(svc.submitForm).toHaveBeenCalledTimes(1));
    expect(svc.submitForm.mock.calls[0][1].answers.map((a: { fieldId: string }) => a.fieldId)).toEqual(['a', 'b']);
  });

  it('an inline edit on the review screen updates the answer shown', async () => {
    render(<PublicFormShell schema={twoPage()} slug="s" />);
    await userEvent.type(screen.getByLabelText(/First/), 'one');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await userEvent.type(await screen.findByLabelText(/Second/), 'two');
    await userEvent.click(screen.getByRole('button', { name: 'Review answers' }));

    await userEvent.click(await screen.findByRole('button', { name: 'Edit First' }));
    const input = screen.getByLabelText(/First/);
    await userEvent.clear(input);
    await userEvent.type(input, 'changed');
    await userEvent.click(screen.getByRole('button', { name: 'Save answer' }));
    await waitFor(() => expect(screen.getByText('First').nextSibling).toHaveTextContent('changed'));
  });

  it('shows the page description when set', () => {
    const s = twoPage();
    s.pages[0].description = 'Tell us about you';
    render(<PublicFormShell schema={s} slug="s" />);
    expect(screen.getByText('Tell us about you')).toBeInTheDocument();
  });
});

describe('PublicFormShell preview mode', () => {
  it('does not record a view and never submits; shows the preview note', async () => {
    render(<PublicFormShell schema={schema()} slug="s" previewMode />);
    expect(svc.recordView).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText(/Name/), 'Asha');
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(await screen.findByText('This is a preview — nothing was submitted.')).toBeInTheDocument();
    expect(svc.submitForm).not.toHaveBeenCalled();
  });

  it('?preview=1 behaves as preview mode too', () => {
    render(<PublicFormShell schema={schema()} slug="s" search="?preview=1" />);
    expect(svc.recordView).not.toHaveBeenCalled();
  });

  it('onTestSubmit adds a test button that sends validated answers', async () => {
    const onTestSubmit = vi.fn().mockResolvedValue(undefined);
    render(<PublicFormShell schema={schema()} slug="s" previewMode onTestSubmit={onTestSubmit} />);
    await userEvent.click(screen.getByRole('button', { name: 'Send a test submission' }));
    await waitFor(() => expect(screen.getAllByRole('alert').length).toBeGreaterThan(0));
    expect(onTestSubmit).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText(/Name/), 'Asha');
    await userEvent.click(screen.getByRole('button', { name: 'Send a test submission' }));
    await waitFor(() => expect(onTestSubmit).toHaveBeenCalledTimes(1));
    expect(onTestSubmit.mock.calls[0][0][0]).toMatchObject({ fieldId: 'name', value: 'Asha' });
    expect(await screen.findByText(/Test submission recorded/)).toBeInTheDocument();
  });

  it('shows the error from a rejected test submission', async () => {
    const onTestSubmit = vi.fn().mockRejectedValue(new Error('Not allowed'));
    render(<PublicFormShell schema={schema()} slug="s" previewMode onTestSubmit={onTestSubmit} />);
    await userEvent.type(screen.getByLabelText(/Name/), 'Asha');
    await userEvent.click(screen.getByRole('button', { name: 'Send a test submission' }));
    expect(await screen.findByText('Not allowed')).toBeInTheDocument();
  });
});

describe('PublicFormShell access modes', () => {
  const tracked = () => schema({ settings: { accessMode: 'tracked' } as PublicFormSchema['settings'] });
  const login = () => schema({ settings: { accessMode: 'login' } as PublicFormSchema['settings'] }); // the old name of the same gate

  // The respondent types an address, gets a code, types it: the gate opens and the form is shown.
  async function passTheGate(address = 'a@b.co') {
    svc.requestEmailVerification.mockResolvedValue({ verificationId: 'vid-1234567890123456789012' });
    svc.checkEmailCode.mockResolvedValue({ state: 'verified', email: address });
    await userEvent.type(screen.getByLabelText('Email address'), address);
    await userEvent.click(screen.getByRole('button', { name: 'Send code' }));
    await userEvent.click(await screen.findByLabelText('Digit 1 of 6'));
    await userEvent.keyboard('123456');
    await screen.findByLabelText(/Name/);
  }

  it('shows the email gate instead of the form, with the code and Google ways in', () => {
    render(<PublicFormShell schema={tracked()} slug="s" />);
    expect(screen.getByText('Confirm your email to respond')).toBeInTheDocument();
    expect(screen.getByLabelText('Email address')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send code' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Continue with Google/ })).toBeInTheDocument();
    expect(screen.queryByLabelText(/Name/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument(); // no password here
    expect(screen.queryByRole('link', { name: /Create account/ })).not.toBeInTheDocument();
  });

  it('the old "login" mode is the same gate', () => {
    render(<PublicFormShell schema={login()} slug="s" />);
    expect(screen.getByText('Confirm your email to respond')).toBeInTheDocument();
  });

  it('shows a short wait while the sign-in state loads, not the form', () => {
    mockAuth.mockReturnValue({ user: null, isLoading: true });
    render(<PublicFormShell schema={tracked()} slug="s" />);
    expect(screen.getByRole('status')).toHaveTextContent('One moment');
    expect(screen.queryByLabelText(/Name/)).not.toBeInTheDocument();
  });

  it('the owner preview is never gated', () => {
    render(<PublicFormShell schema={tracked()} slug="s" previewMode />);
    expect(screen.getByLabelText(/Name/)).toBeInTheDocument();
    expect(screen.queryByText('Confirm your email to respond')).not.toBeInTheDocument();
  });

  it('after the code the form opens, with "Responding as" first and a way to change it', async () => {
    const { container } = render(<PublicFormShell schema={tracked()} slug="s" />);
    await passTheGate('a@b.co');
    const who = screen.getByText('Responding as', { exact: false });
    expect(container.querySelector('form')!.firstElementChild).toBe(who);
    expect(who).toHaveTextContent('a@b.co');
    await userEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect(screen.getByText('Confirm your email to respond')).toBeInTheDocument();
  });

  it('a code-verified respondent submits with the proof, and no address in the request', async () => {
    render(<PublicFormShell schema={tracked()} slug="s" />);
    await passTheGate();
    await userEvent.type(screen.getByLabelText(/Name/), 'Asha');
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => expect(svc.submitForm).toHaveBeenCalled());
    const [, data, , , opts] = svc.submitForm.mock.calls[0];
    expect(data).not.toHaveProperty('respondentEmail');
    expect(opts).toEqual({ ticket: undefined, emailVerificationId: 'vid-1234567890123456789012' });
  });

  it('a signed-in respondent gets "Continue as ..." with no code, and submits with a one-shot ticket', async () => {
    mockAuth.mockReturnValue({ user: { email: 'me@x.co' }, isLoading: false });
    render(<PublicFormShell schema={tracked()} slug="s" />);
    expect(screen.queryByLabelText('Email address')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Continue as me@x.co' }));
    expect(screen.getByText('Responding as', { exact: false })).toHaveTextContent('me@x.co');
    await userEvent.type(screen.getByLabelText(/Name/), 'Asha');
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => expect(svc.submitForm).toHaveBeenCalled());
    expect(svc.submitForm.mock.calls[0][4]).toEqual({ ticket: 'tkt', emailVerificationId: undefined });
    expect(svc.requestEmailVerification).not.toHaveBeenCalled();
  });

  it('"Use a different email" lets a signed-in respondent use a code instead', async () => {
    mockAuth.mockReturnValue({ user: { email: 'me@x.co' }, isLoading: false });
    render(<PublicFormShell schema={tracked()} slug="s" />);
    await userEvent.click(screen.getByRole('button', { name: 'Use a different email' }));
    expect(screen.getByLabelText('Email address')).toBeInTheDocument();
  });

  it('a failed ticket request stops the submission with a sign-in message', async () => {
    mockAuth.mockReturnValue({ user: { email: 'me@x.co' }, isLoading: false });
    svc.getSubmitTicket.mockRejectedValue(new Error('401'));
    render(<PublicFormShell schema={tracked()} slug="s" />);
    await userEvent.click(screen.getByRole('button', { name: 'Continue as me@x.co' }));
    await userEvent.type(screen.getByLabelText(/Name/), 'Asha');
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('could not confirm your sign-in');
    expect(svc.submitForm).not.toHaveBeenCalled();
  });

  it('a proof the server no longer accepts sends the respondent back to the gate, with their answers kept', async () => {
    svc.submitForm.mockResolvedValue({ ok: false, status: 422, code: 'EMAIL_NOT_VERIFIED', message: 'Verify your email address before submitting' });
    render(<PublicFormShell schema={tracked()} slug="s" />);
    await passTheGate();
    await userEvent.type(screen.getByLabelText(/Name/), 'Asha');
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(await screen.findByText(/Confirm your email again/)).toBeInTheDocument();
    expect(screen.getByText('Confirm your email to respond')).toBeInTheDocument();
    // passing the gate again brings the answer back: nothing was lost
    svc.submitForm.mockResolvedValue({ ok: true, status: 200 });
    await userEvent.type(screen.getByLabelText('Email address'), 'a@b.co');
    await userEvent.click(screen.getByRole('button', { name: 'Send code' }));
    await userEvent.click(await screen.findByLabelText('Digit 1 of 6'));
    await userEvent.keyboard('123456');
    expect(await screen.findByLabelText(/Name/)).toHaveValue('Asha');
  });
});

describe('PublicFormShell logic and drafts', () => {
  it('a field hidden by a logic rule is not shown, not required and not submitted', async () => {
    const fields = [
      text('kind', 'Kind', { order: 0, logicRules: [{ condition: { fieldId: 'kind', operator: 'equals', value: 'other' }, action: 'show', targetFieldId: 'why' }] }),
      text('why', 'Why', { order: 1, required: true }),
    ];
    render(<PublicFormShell schema={schema({}, fields)} slug="s" />);
    expect(screen.queryByLabelText(/Why/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => expect(svc.submitForm).toHaveBeenCalled());
    expect(svc.submitForm.mock.calls[0][1].answers.map((a: { fieldId: string }) => a.fieldId)).not.toContain('why');
  });

  it('a rule that shows a field reveals it once the source matches', async () => {
    const fields = [
      text('kind', 'Kind', { order: 0, logicRules: [{ condition: { fieldId: 'kind', operator: 'equals', value: 'other' }, action: 'show', targetFieldId: 'why' }] }),
      text('why', 'Why', { order: 1 }),
    ];
    render(<PublicFormShell schema={schema({}, fields)} slug="s" />);
    await userEvent.type(screen.getByLabelText('Kind'), 'other');
    expect(await screen.findByLabelText('Why')).toBeInTheDocument();
  });

  it('restores a saved draft on mount', async () => {
    localStorage.setItem('beginso:draft:s', JSON.stringify({ pageIndex: 0, values: { name: 'Saved' } }));
    render(<PublicFormShell schema={schema()} slug="s" />);
    await waitFor(() => expect(screen.getByLabelText(/Name/)).toHaveValue('Saved'));
  });

  it('?prefill[Name]=... fills a matching field', async () => {
    render(<PublicFormShell schema={schema()} slug="s" search="?prefill[Name]=Asha" />);
    await waitFor(() => expect(screen.getByLabelText(/Name/)).toHaveValue('Asha'));
  });

  it('autosaves the draft after a pause in typing', async () => {
    render(<PublicFormShell schema={schema()} slug="s" />);
    await userEvent.type(screen.getByLabelText(/Name/), 'Asha');
    await waitFor(() => expect(localStorage.getItem('beginso:draft:s')).toContain('Asha'), { timeout: 2000 });
  });
});

describe('PublicFormShell layouts', () => {
  it('guided shows one question at a time with a counter and always ends in review', async () => {
    render(<PublicFormShell schema={schema({}, undefined, 'guided')} slug="s" />);
    expect(await screen.findByText('Question 1 of 2')).toBeInTheDocument();
    expect(screen.getByLabelText(/Name/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Note')).not.toBeInTheDocument();

    await userEvent.type(screen.getByLabelText(/Name/), 'Asha');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByLabelText('Note')).toBeInTheDocument();
    expect(screen.getByText('Question 2 of 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Review answers' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByLabelText(/Name/)).toHaveValue('Asha');
  });

  it.each(['chat', 'focus'])('%s asks one question at a time like guided: a counter, Back keeps the answer, and it ends in review', async (layout) => {
    render(<PublicFormShell schema={schema({}, undefined, layout)} slug="s" />);
    expect(await screen.findByText('Question 1 of 2')).toBeInTheDocument();
    expect(screen.queryByLabelText('Note')).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/Name/), 'Asha');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByLabelText('Note')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Review answers' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByLabelText(/Name/)).toHaveValue('Asha');
  });

  it.each(['sidebar', 'open'])('%s shows every question of a page at once (it is not a one-at-a-time layout)', async (layout) => {
    render(<PublicFormShell schema={schema({}, undefined, layout)} slug="s" />);
    expect(await screen.findByLabelText(/Name/)).toBeInTheDocument();
    expect(screen.getByLabelText('Note')).toBeInTheDocument();
    expect(screen.queryByText(/Question 1 of/)).not.toBeInTheDocument();
  });

  it('sidebar lists the pages by name beside the form', async () => {
    render(<PublicFormShell schema={{ ...twoPage(), settings: { honeypotEnabled: true, layout: 'sidebar' } as PublicFormSchema['settings'] }} slug="s" />);
    const nav = await screen.findByRole('navigation', { name: 'Form steps' });
    expect(nav).toHaveTextContent('Step one');
    expect(nav.querySelector('[aria-current="step"]')).not.toBeNull();
  });

  it('steps layout names the steps', async () => {
    render(<PublicFormShell schema={{ ...twoPage(), settings: { honeypotEnabled: true, layout: 'steps' } as PublicFormSchema['settings'] }} slug="s" />);
    expect(await screen.findByRole('status')).toHaveTextContent('Step 1 of 2: Step one');
  });

  it('card_stack wraps the fields in a fieldset with a screen-reader legend', async () => {
    render(<PublicFormShell schema={schema({}, undefined, 'card_stack')} slug="s" />);
    expect(await screen.findByRole('group', { name: 'Contact us' })).toBeInTheDocument();
  });

  it('embed ?title=1 hides the visible heading text but keeps it for screen readers', () => {
    render(<PublicFormShell schema={schema()} slug="s" search="?title=1" />);
    expect(screen.getByRole('heading', { level: 1 }).className).toContain('sr-only');
  });
});

describe('PublicFormShell: the form stops accepting responses while it is being filled in (QA A5-003)', () => {
  async function submitWith(result: unknown) {
    svc.submitForm.mockResolvedValue(result);
    render(<PublicFormShell schema={schema()} slug="s" />);
    await userEvent.type(screen.getByLabelText(/Name/), 'Asha');
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
  }

  it.each([
    [{ ok: false, status: 410, code: 'FORM_CLOSED' }, /form was closed while you were filling it in/],
    [{ ok: false, status: 410, code: 'FORM_CLOSE_DATE_PASSED' }, /closing date passed while you were filling it in/],
    [{ ok: false, status: 410, code: 'FORM_RESPONSE_LIMIT_REACHED' }, /reached its response limit while you were filling it in/],
    [{ ok: false, status: 410 }, /form was closed while you were filling it in/],
    [{ ok: false, status: 403, message: 'Form is closed' }, /form was closed while you were filling it in/],
    [{ ok: false, status: 404 }, /no longer available/],
  ])('maps %j to its own message, never "Something went wrong"', async (result, message) => {
    await submitWith(result);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(message);
    expect(alert).not.toHaveTextContent(/Something went wrong/);
    expect(push).not.toHaveBeenCalled();
  });

  it('keeps what the respondent typed, so nothing is lost', async () => {
    await submitWith({ ok: false, status: 410, code: 'FORM_CLOSED' });
    await screen.findByRole('alert');
    expect(screen.getByLabelText(/Name/)).toHaveValue('Asha');
  });

  it('a verified-email form that closed fails at the sign-in ticket first: the closed message, not "sign in again"', async () => {
    mockAuth.mockReturnValue({ user: { email: 'me@x.co' }, isLoading: false });
    svc.getSubmitTicket.mockRejectedValue({ response: { status: 410, data: { error: { code: 'FORM_CLOSED' } } } });
    render(<PublicFormShell schema={schema({ settings: { accessMode: 'tracked' } as PublicFormSchema['settings'] })} slug="s" />);
    await userEvent.click(screen.getByRole('button', { name: 'Continue as me@x.co' }));
    await userEvent.type(screen.getByLabelText(/Name/), 'Asha');
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/form was closed while you were filling it in/);
    expect(alert).not.toHaveTextContent(/sign-in/);
    expect(svc.submitForm).not.toHaveBeenCalled();
  });

  it('a bare 403 that does not say closed is not guessed to be closed', async () => {
    await submitWith({ ok: false, status: 403, message: 'Forbidden' });
    expect(await screen.findByRole('alert')).toHaveTextContent(/Something went wrong/);
  });

  it('a 200 that could not be confirmed is not shown as a Thank-you', async () => {
    await submitWith({ ok: false, status: 200, code: 'UNCONFIRMED' });
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not confirm that your response was received/);
    expect(push).not.toHaveBeenCalled();
  });
});

describe('PublicFormShell: field errors are shown, announced and focused (QA A5-004, A5-005)', () => {
  it('marks the invalid input, ties it to its message, and moves focus to it', async () => {
    render(<PublicFormShell schema={schema()} slug="s" />);
    const input = screen.getByLabelText(/Name/);
    expect(input).not.toHaveAttribute('aria-invalid');

    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    const message = await screen.findByText('This field is required');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-describedby', message.closest('[id]')!.id);
    await waitFor(() => expect(input).toHaveFocus());
  });

  it('clears the invalid marking once the answer is fixed', async () => {
    render(<PublicFormShell schema={schema()} slug="s" />);
    const input = screen.getByLabelText(/Name/);
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'));
    await userEvent.type(input, 'Asha');
    await waitFor(() => expect(input).not.toHaveAttribute('aria-invalid'));
    expect(input).not.toHaveAttribute('aria-describedby');
  });

  it('on a multi-page form, Next with an empty required answer focuses that answer, not the Next button', async () => {
    render(<PublicFormShell schema={twoPage()} slug="s" />);
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    const first = await screen.findByLabelText(/First/);
    await waitFor(() => expect(first).toHaveFocus());
    expect(first).toHaveAttribute('aria-invalid', 'true');
  });

  it('puts a server 422 message on its own field (matched by label) and focuses it', async () => {
    svc.submitForm.mockResolvedValue({
      ok: false,
      status: 422,
      message: 'Validation failed',
      fieldErrors: [{ field: 'Name', message: 'Field "Name" must be at least 3 characters.' }],
    });
    render(<PublicFormShell schema={schema()} slug="s" />);
    const input = screen.getByLabelText(/Name/);
    await userEvent.type(input, 'Al');
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(await screen.findByText('Field "Name" must be at least 3 characters.')).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(input).toHaveFocus());
    expect(screen.getByRole('button', { name: 'Submit' })).toBeEnabled();
  });

  it('falls back to the server message when a 422 names a field that is not on the form', async () => {
    svc.submitForm.mockResolvedValue({
      ok: false,
      status: 422,
      message: 'Phone is invalid',
      fieldErrors: [{ field: 'A field that was renamed', message: 'Field is bad.' }],
    });
    render(<PublicFormShell schema={schema()} slug="s" />);
    await userEvent.type(screen.getByLabelText(/Name/), 'Asha');
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Phone is invalid/);
  });

  describe('a form changed after the page was opened', () => {
    const refused = (fieldError: { field: string; fieldId: string; message: string }) => ({ ok: false, status: 422, message: 'Validation failed', fieldErrors: [fieldError] });
    const send = async (result: unknown) => {
      svc.submitForm.mockResolvedValue(result);
      render(<PublicFormShell schema={schema()} slug="s" />);
      await userEvent.type(screen.getByLabelText(/Name/), 'Asha');
      await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    };

    it.each([
      ['a question this page does not have', { field: 'City', fieldId: 'new-city', message: 'Field "City" is required.' }],
      ['a question that was made required', { field: 'Note', fieldId: 'note', message: 'Field "Note" is required.' }],
      ['a choice that is no longer offered', { field: 'Note', fieldId: 'note', message: 'Value "A" is not a valid option for field "Note". Valid options: B' }],
    ])('for %s: loads the latest questions, keeps the answers and says what to do', async (_what, fieldError) => {
      await send(refused(fieldError));
      expect(await screen.findByRole('alert')).toHaveTextContent('This form was updated while you were filling it in.');
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(screen.getByLabelText(/Name/)).toHaveValue('Asha');
      expect(screen.getByRole('button', { name: 'Submit' })).toBeEnabled();
    });

    it('is not assumed for an ordinary refused answer, which stays on its question', async () => {
      await send(refused({ field: 'Name', fieldId: 'name', message: 'Field "Name" must be at least 10 characters.' }));
      expect(await screen.findByText('Field "Name" must be at least 10 characters.')).toBeInTheDocument();
      expect(refresh).not.toHaveBeenCalled();
    });
  });

  describe('two questions with the same label', () => {
    const twoComments = () => schema({}, [text('c1', 'Comment', { order: 0 }), text('c2', 'Comment', { order: 1 })]);

    it('puts the 422 on the question the server names by id, not on the first with that label', async () => {
      svc.submitForm.mockResolvedValue({
        ok: false,
        status: 422,
        message: 'Validation failed',
        fieldErrors: [{ field: 'Comment', fieldId: 'c2', message: 'Field "Comment" cannot exceed 5 characters.' }],
      });
      render(<PublicFormShell schema={twoComments()} slug="s" />);
      const [first, second] = screen.getAllByLabelText(/Comment/);
      await userEvent.type(first, 'ok');
      await userEvent.type(second, 'far too long');
      await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

      expect(await screen.findByText('Field "Comment" cannot exceed 5 characters.')).toBeInTheDocument();
      expect(second).toHaveAttribute('aria-invalid', 'true');
      expect(first).not.toHaveAttribute('aria-invalid');
    });

    it('without an id (an older backend) it does not guess: nothing is marked and the message shows as the banner', async () => {
      svc.submitForm.mockResolvedValue({
        ok: false,
        status: 422,
        message: 'Validation failed',
        fieldErrors: [{ field: 'Comment', message: 'Field "Comment" cannot exceed 5 characters.' }],
      });
      render(<PublicFormShell schema={twoComments()} slug="s" />);
      const [first, second] = screen.getAllByLabelText(/Comment/);
      await userEvent.type(first, 'ok');
      await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(/Validation failed|cannot exceed 5 characters/);
      expect(first).not.toHaveAttribute('aria-invalid');
      expect(second).not.toHaveAttribute('aria-invalid');
    });
  });
});
