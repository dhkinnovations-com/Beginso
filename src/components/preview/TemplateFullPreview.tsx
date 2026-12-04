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
}

// A template over the whole screen, drawn exactly like the form editor's preview: the form's page edge to edge, the real form in a see-through
// frame, Desktop / Tablet / Mobile and the X floating over the top corners.
export function TemplateFullPreview({ template, scope, backHref, onClose, action }: TemplateFullPreviewProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [device, setDevice] = useState<PreviewDevice>('desktop');
  useFocusTrap(true, onClose ?? (() => {}), ref);
  if (typeof document === 'undefined') return null;

  const { branding, settings } = templateToPreviewSchema(template);
  const params = new URLSearchParams({ embed: '1', bg: '0', ...(scope ? { scope } : {}) });
  return createPortal(
    <div ref={ref} role="dialog" aria-modal="true" aria-label={`${template.name} preview`} className="fixed inset-0 z-80">
      <FormThemeScope>
        <FormPageWash branding={branding} layout={settings.layout} className="fixed inset-0">
          <PreviewFrame src={`/discover-templates/${template.slug || template._id}/preview?${params}`} device={device} title={`${template.name} form`} />
          <PreviewBar device={device} onDeviceChange={setDevice} backHref={backHref} onClose={onClose} action={action} />
        </FormPageWash>
      </FormThemeScope>
    </div>,
    document.body
  );
}
