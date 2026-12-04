'use client';

import { useCallback, useState, type ReactNode } from 'react';
import { DEVICE_WIDTH, type PreviewDevice } from '@/components/preview/DeviceToggle';
import { DeviceScreen } from '@/components/preview/PreviewFrame';
import { FormPageWash } from '@/components/preview/FormPageWash';
import type { PublicFormBranding } from '@/types/publicForm';

/** A desktop form is drawn at this width and scaled to the box, as the Branding studio draws it. */
const DESKTOP_WIDTH = 1100;

function useWidth(): [(node: HTMLElement | null) => void, number] {
  const [width, setWidth] = useState(0);
  const ref = useCallback((node: HTMLElement | null) => {
    if (!node) return;
    const measure = () => setWidth(Math.round(node.clientWidth));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

export interface TemplatePreviewFrameProps {
  slug: string;
  device: PreviewDevice;
  title: string;
  /** The form's own branding and layout: the page drawn behind it, over the whole box. */
  branding?: PublicFormBranding;
  layout?: string;
  /** Controls floating over the box. */
  children?: ReactNode;
}

export function TemplatePreviewFrame({ slug, device, title, branding, layout, children }: TemplatePreviewFrameProps) {
  const [boxRef, width] = useWidth();
  const desktop = device === 'desktop';
  // Desktop is the whole box, scaled down when the box is narrower than a laptop; a tablet or phone is a device, shrunk if the box is narrower.
  const scale = desktop && width > 0 ? Math.min(1, width / DESKTOP_WIDTH) : 1;
  const fit = !desktop && width > 0 ? Math.min(1, (width - 48) / DEVICE_WIDTH[device]) : 1;
  const zoom = desktop ? scale : fit;

  return (
    <div ref={boxRef} className="relative h-full min-h-96 w-full overflow-hidden rounded-2xl border border-(--border-default)">
      <FormPageWash branding={branding} layout={layout} className="relative size-full">
        <DeviceScreen device={device} fit={fit}>
          <iframe
            title={title}
            src={`/discover-templates/${slug}/preview?embed=1&bg=0`}
            className="block origin-top-left border-0 bg-transparent"
            style={{ width: `${100 / zoom}%`, height: `${100 / zoom}%`, transform: `scale(${zoom})` }}
          />
        </DeviceScreen>
      </FormPageWash>
      {children}
    </div>
  );
}
