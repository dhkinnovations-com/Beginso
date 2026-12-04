/** A template's full-screen preview: the same chrome as the form editor's preview, for the signed-in and the public pages. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TemplateFullPreview } from '@/components/preview/TemplateFullPreview';
import type { Template } from '@/types/form';

const template = { _id: 't1', slug: 'peer-feedback', name: 'Peer Feedback', description: '', category: 'HR', fields: [], settings: {}, isActive: true } as unknown as Template;

describe('TemplateFullPreview', () => {
  it('shows the real form in a frame, switches devices, closes with the X or Escape, and carries its action', async () => {
    const onClose = vi.fn();
    render(<TemplateFullPreview template={template} scope="acme" onClose={onClose} action={<button type="button">Use template</button>} />);
    const dialog = screen.getByRole('dialog', { name: 'Peer Feedback preview' });
    expect(dialog.querySelector('iframe')).toHaveAttribute('src', '/discover-templates/peer-feedback/preview?embed=1&bg=0&scope=acme');
    await userEvent.click(screen.getByRole('radio', { name: 'Tablet' }));
    expect(dialog.querySelector('[data-device="tablet"] iframe')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Use template' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Close preview' }));
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('closes with a link when it is a page of its own', () => {
    render(<TemplateFullPreview template={template} backHref="/discover-templates/peer-feedback" />);
    expect(screen.getByRole('link', { name: 'Close preview' })).toHaveAttribute('href', '/discover-templates/peer-feedback');
  });
});
