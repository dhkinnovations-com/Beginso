/**
 * The one-click link of a form's confirmation email: nothing happens until the person presses the button (a mail scanner that opens
 * links cannot use it up), the code leaves the address bar, and signing in lands on that response.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const login = vi.fn().mockResolvedValue(undefined);
const signInWithLink = vi.fn();
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ login }) }));
vi.mock('@/services/auth', () => ({ authService: { signInWithLink: (...a: unknown[]) => signInWithLink(...a) } }));

import ViewResponsePage from '@/app/view-response/page';

const ID = '0123456789abcdef01234567';
const hash = (over: Record<string, string> = {}) => `#${new URLSearchParams({ response: ID, email: 'filler@example.com', mode: 'signIn', oobCode: 'CODE', apiKey: 'KEY', ...over })}`;

beforeEach(() => {
  login.mockClear();
  signInWithLink.mockReset().mockResolvedValue(undefined);
  window.history.replaceState(null, '', `/view-response${hash()}`);
});

describe('view response from the email', () => {
  it('names the address, takes the code out of the address bar, and does nothing by itself', () => {
    render(<ViewResponsePage />);
    expect(screen.getByText('filler@example.com')).toBeInTheDocument();
    expect(window.location.hash).toBe('');
    expect(signInWithLink).not.toHaveBeenCalled();
  });

  it('signs in with the link and opens that response', async () => {
    render(<ViewResponsePage />);
    await userEvent.click(screen.getByRole('button', { name: 'View my response' }));
    expect(signInWithLink).toHaveBeenCalledWith('filler@example.com', `${window.location.origin}/view-response?mode=signIn&oobCode=CODE&apiKey=KEY`);
    expect(login).toHaveBeenCalledWith(`/my-submissions/${ID}`);
  });

  it('goes to the list when the response id is not one', async () => {
    window.history.replaceState(null, '', `/view-response${hash({ response: '../settings' })}`);
    render(<ViewResponsePage />);
    await userEvent.click(screen.getByRole('button', { name: 'View my response' }));
    expect(login).toHaveBeenCalledWith('/my-submissions');
  });

  it('offers ordinary sign-in when the link has expired or was used', async () => {
    signInWithLink.mockRejectedValue(new Error('auth/invalid-action-code'));
    render(<ViewResponsePage />);
    await userEvent.click(screen.getByRole('button', { name: 'View my response' }));
    expect(await screen.findByText('This link has expired or was already used.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', `/login?next=${encodeURIComponent(`/my-submissions/${ID}`)}`);
    expect(login).not.toHaveBeenCalled();
  });

  it('says where the page comes from when opened without a link', () => {
    window.history.replaceState(null, '', '/view-response');
    render(<ViewResponsePage />);
    expect(screen.getByText('This page opens from the button in your confirmation email.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'View my response' })).not.toBeInTheDocument();
  });
});
