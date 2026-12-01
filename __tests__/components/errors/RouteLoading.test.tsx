import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RouteLoading } from '@/components/errors/RouteLoading';

const route = vi.hoisted(() => ({ path: '/anything' }));
vi.mock('next/navigation', () => ({ usePathname: () => route.path }));

beforeEach(() => {
  route.path = '/anything';
});

describe('RouteLoading', () => {
  it.each(['/forms', '/inbox', '/trash', '/notifications', '/my-submissions', '/exports', '/w/acme/team', '/w/acme/activity', '/w/acme/settings', '/w/acme/insights', '/w/acme/templates', '/w/acme/audit'])(
    '%s has a skeleton of its own shape, announced once',
    (path) => {
      route.path = path;
      const { container } = render(<RouteLoading />);
      expect(screen.getAllByRole('status')).toHaveLength(1);
      // the general shape has three equal blocks; a page's own does not start that way
      expect(container.querySelector('.sm\\:grid-cols-3')).toBeNull();
    },
  );

  it('a single item under a section, and an unknown page, get the general shape', () => {
    for (const path of ['/inbox/r1', '/w/acme/roles/extra', '/nowhere']) {
      route.path = path;
      const { container, unmount } = render(<RouteLoading />);
      expect(container.querySelector('.sm\\:grid-cols-3')).not.toBeNull();
      unmount();
    }
  });

  it('is a polite busy status with screen-reader text', () => {
    render(<RouteLoading />);
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-busy', 'true');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByText('Loading…')).toHaveClass('sr-only');
  });
});
