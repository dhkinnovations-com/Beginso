/**
 * The guest builder's design side: a template opens with the look its card shows, and the left panel offers the same Looks as the form
 * builder, with Undo.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: false, isLoading: false }) }));
vi.mock('@/hooks/usePublicTemplates', () => ({
  usePublicTemplates: () => ({
    isLoading: false,
    error: null,
    data: [{ _id: '1', name: 'Party', description: 'd', category: 'x', settings: { honeypotEnabled: true, layout: 'chat' }, branding: { primaryColor: '#ff0000' }, pages: [{ id: 'p', order: 0 }], fields: [] }],
  }),
}));
vi.mock('@/lib/guest/funnel', () => ({ trackFunnel: vi.fn() }));
vi.mock('@/services/formLooks', () => ({ formLooksService: { list: () => Promise.reject(new Error('offline')) } }));

import TryPage from '@/app/try/page';
import { DesignPanel } from '@/components/guest/DesignDrawer';
import { loadDraft } from '@/lib/guest/guestDraft';
import { GALLERY_STYLES, visibleLooks } from '@/lib/formStyles';
import { ToastProvider } from '@/components/ui/Toast';
import { useBuilderStore } from '@/store/builderStore';
import type { Form } from '@/types/form';

beforeEach(() => {
  localStorage.clear();
  push.mockReset();
  useBuilderStore.getState().initForm({
    _id: '', workspaceId: null, title: 'T', status: 'draft', fields: [], pages: [{ id: 'p', order: 0 }], branding: {}, settings: { honeypotEnabled: true, layout: 'classic' },
    schemaVersion: 1, responseCount: 0, createdAt: '', updatedAt: '',
  } as unknown as Form);
});

describe('guest design', () => {
  it('stores the template layout and branding in the draft', async () => {
    render(<TryPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Party' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/try/build'));
    expect(loadDraft()?.settings.layout).toBe('chat');
    expect(loadDraft()?.branding.primaryColor).toBe('#ff0000');
  });

  it('lists every visible Look, newest first, wears one on click and undoes it', () => {
    const onLook = vi.fn();
    render(<DesignPanel onLook={onLook} />);
    const looks = visibleLooks(GALLERY_STYLES).reverse();
    const uses = screen.getAllByRole('button', { name: /^Use the .+ look$/ });
    expect(uses).toHaveLength(looks.length);
    fireEvent.click(uses[0]);
    expect(useBuilderStore.getState().settings.layout).toBe(looks[0].layout);
    expect(useBuilderStore.getState().branding.primaryColor).toBe(looks[0].branding.primaryColor);
    expect(onLook).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(useBuilderStore.getState().settings.layout).toBe('classic');
    expect(useBuilderStore.getState().branding.primaryColor).toBeUndefined();
  });

  it('keeps the colour and font controls on the Customise tab', () => {
    render(<ToastProvider><DesignPanel /></ToastProvider>);
    fireEvent.click(screen.getByRole('tab', { name: 'Customise' }));
    expect(screen.getByLabelText('Colour code')).toBeInTheDocument();
    expect(screen.getByLabelText('Font')).toBeInTheDocument();
  });
});
