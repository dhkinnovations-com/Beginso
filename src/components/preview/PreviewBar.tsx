'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { Eye, Monitor, Smartphone, Tablet, X } from 'lucide-react';
import { SegmentedRadio } from '@/components/ui/SegmentedRadio';
import type { PreviewDevice } from './DeviceToggle';

// The preview's only chrome: two small controls floating over the top corners of the form, so the form has the whole screen.
// Rendered only by the preview route, never by /f/[slug].
export interface PreviewBarProps {
  device: PreviewDevice;
  onDeviceChange: (device: PreviewDevice) => void;
  /** Where the X goes. Without it the X is a button that calls `onClose`. */
  backHref?: string;
  onClose?: () => void;
  /** One more control before the X (a template's "Use template"). */
  action?: ReactNode;
  /** The form on screen includes changes that are not saved yet. */
  unsaved?: boolean;
}

const DEVICES = [
  { id: 'desktop', label: 'Desktop', title: 'Desktop', icon: <Monitor size={16} aria-hidden="true" /> },
  { id: 'tablet', label: 'Tablet', title: 'Tablet', icon: <Tablet size={16} aria-hidden="true" /> },
  { id: 'mobile', label: 'Mobile', title: 'Mobile', icon: <Smartphone size={16} aria-hidden="true" /> },
];

const FLOATING = 'absolute top-3 z-10 flex items-center gap-1 rounded-full border border-(--border-default) bg-(--surface-card) p-1 text-(--text-primary) shadow-(--shadow-md)';

/** The floating control at the right over a preview: this one's and the Branding studio's. */
export const FLOATING_BAR = `${FLOATING} right-3`;

/** Desktop, Tablet, Mobile as icons. */
export function DeviceSwitch({ device, onChange }: { device: PreviewDevice; onChange: (device: PreviewDevice) => void }) {
  // Round all the way through, like the bar around it ("!": the segmented control brings its own, squarer corners).
  return <SegmentedRadio ariaLabel="Preview device" value={device} options={DEVICES} onChange={(id) => onChange(id as PreviewDevice)} iconOnlyBelow="all" className="rounded-full! [&>button]:rounded-full!" />;
}

export function PreviewBar({ device, onDeviceChange, backHref, onClose, action, unsaved = false }: PreviewBarProps) {
  const close = {
    'aria-label': 'Close preview',
    title: 'Close preview',
    className: 'flex size-11 items-center justify-center rounded-full text-(--text-secondary) transition-colors hover:bg-(--surface-hover) hover:text-(--text-primary) md:size-9',
  };
  return (
    <>
      <div className={`${FLOATING} left-3`}>
        <span
          title={unsaved ? 'Only you can see these changes. Save them in the editor to keep them. Nothing is submitted.' : 'Respondents see this exactly as shown. Nothing is submitted.'}
          className="flex min-h-11 items-center gap-1.5 px-3 bg-body-sm font-semibold md:min-h-9"
        >
          <Eye size={14} aria-hidden="true" />
          Preview
          {unsaved && <span className="rounded-full bg-(--warning-surface) px-2 py-0.5 bg-caption font-semibold whitespace-nowrap text-(--warning-text)">Unsaved changes</span>}
        </span>
      </div>
      <div className={FLOATING_BAR}>
        {/* A phone's own screen is the narrow view already. */}
        <div className="hidden md:flex">
          <DeviceSwitch device={device} onChange={onDeviceChange} />
        </div>
        {action}
        {backHref ? (
          <Link href={backHref} {...close}>
            <X size={18} aria-hidden="true" />
          </Link>
        ) : (
          <button type="button" onClick={onClose} {...close}>
            <X size={18} aria-hidden="true" />
          </button>
        )}
      </div>
    </>
  );
}
