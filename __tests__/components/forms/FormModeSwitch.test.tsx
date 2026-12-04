import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FormModeSwitch } from '@/components/forms/FormModeSwitch';

const nav = vi.hoisted(() => ({ pathname: '/forms/f1/inbox', push: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.pathname, useRouter: () => ({ push: nav.push }) }));

describe('FormModeSwitch', () => {
  beforeEach(() => {
    nav.pathname = '/forms/f1/inbox';
    nav.push.mockReset();
  });

  it('marks Responses on the Responses page and Insights on the Insights page (trailing slash tolerated)', () => {
    const { unmount } = render(<FormModeSwitch formId="f1" ws={null} />);
    expect(screen.getByRole('button', { name: 'Responses' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Insights' })).toHaveAttribute('aria-pressed', 'false');
    unmount();
    nav.pathname = '/forms/f1/insights/';
    render(<FormModeSwitch formId="f1" ws={null} />);
    expect(screen.getByRole('button', { name: 'Insights' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('offers Responses first, then Insights', () => {
    render(<FormModeSwitch formId="f1" ws={null} />);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Responses', 'Insights']);
  });

  it('goes to the other page, and keeps the workspace in the address', async () => {
    render(<FormModeSwitch formId="f1" ws="acme" />);
    await userEvent.click(screen.getByRole('button', { name: 'Insights' }));
    expect(nav.push).toHaveBeenCalledWith('/forms/f1/insights?ws=acme');
  });
});
