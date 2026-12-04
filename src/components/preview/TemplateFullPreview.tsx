'use client';

import { useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { FormThemeScope } from '@/components/public-form/FormThemeScope';
import { templateToPreviewSchema } from '@/lib/templatePreview';
import type { Template } from '@/types/form';
import type { PreviewDevice } from './DeviceToggle';
import { FormPageWash } from './FormPageWash';
import { PreviewBar } from './PreviewBar';
import { PreviewFrame } from './PreviewFrame';

export interface TemplateFullPreviewProps {
  template: Template;
  /** The workspace slug (or 'personal') the template was listed for: a workspace's own template is not in the public list. */
  scope?: string;
  backHref?: string;
  onClose?: () => void;
  action?: ReactNode;
  /** A card over the current page (a click beside it closes) instead of the whole screen. */
  popup?: boolean;
}

// A template drawn exactly like the form editor's preview: the form's page edge to edge, the real form in a see-through
// frame, Desktop / Tablet / Mobile and the X floating over the top corners. Over the whole screen, or as a popup card.
export function TemplateFullPreview({ template, scope, backHref, onClose, action, popup = false }: TemplateFullPreviewProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [device, setDevice] = useState<PreviewDevice>('desktop');
  useFocusTrap(true, onClose ?? (() => {}), ref);
  if (typeof document === 'undefined') return null;

  const { branding, settings } = templateToPreviewSchema(template);
  const params = new URLSearchParams({ embed: '1', bg: '0', ...(scope ? { scope } : {}) });
  const page = (
    <FormPageWash branding={branding} layout={settings.layout} className={popup ? 'relative size-full max-w-7xl rounded-(--bg-radius-lg) shadow-(--shadow-md)' : 'fixed inset-0'}>
      <PreviewFrame src={`/discover-templates/${template.slug || template._id}/preview?${params}`} device={device} title={`${template.name} form`} />
      <PreviewBar device={device} onDeviceChange={setDevice} backHref={backHref} onClose={onClose} action={action} />
    </FormPageWash>
  );
  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label={`${template.name} preview`}
      className={popup ? 'fixed inset-0 z-80 flex items-center justify-center bg-black/60 p-2 md:p-8' : 'fixed inset-0 z-80'}
      onClick={popup ? (e) => e.target === e.currentTarget && onClose?.() : undefined}
    >
      {/* FormThemeScope takes the app theme off the whole document: only right when the form covers all of it. */}
      {popup ? page : <FormThemeScope>{page}</FormThemeScope>}
    </div>,
    document.body
  );
}
