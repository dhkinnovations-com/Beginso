'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { FormPageWash } from '@/components/preview/FormPageWash';
import { PreviewBar } from '@/components/preview/PreviewBar';
import { DeviceScreen } from '@/components/preview/PreviewFrame';
import type { PreviewDevice } from '@/components/preview/DeviceToggle';
import type { PublicFormSchema } from '@/types/publicForm';

// Full-screen preview of a draft form, drawn like the form editor's preview. The form is the real respondent renderer (/try/preview) in a
// see-through frame; the draft is posted to it, so nothing about it touches the server. Esc or the X returns to editing.
export function GuestPreviewOverlay({ schema, onClose }: { schema: PublicFormSchema; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [device, setDevice] = useState<PreviewDevice>('desktop');
  useFocusTrap(true, onClose, ref);

  const send = useCallback(() => {
    frameRef.current?.contentWindow?.postMessage({ type: 'beginso-guest-schema', schema }, window.location.origin);
  }, [schema]);
  useEffect(() => {
    send();
    const onReady = (e: MessageEvent) => {
      if (e.source === frameRef.current?.contentWindow && e.data?.type === 'beginso-guest-preview-ready') send();
    };
    window.addEventListener('message', onReady);
    return () => window.removeEventListener('message', onReady);
  }, [send]);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div ref={ref} role="dialog" aria-modal="true" aria-label="Form preview" className="fixed inset-0 z-90">
      <FormPageWash branding={schema.branding} layout={schema.settings.layout} className="fixed inset-0">
        <DeviceScreen device={device}>
          <iframe ref={frameRef} title="Your form, as people will see it" src="/try/preview?embed=1&bg=0" onLoad={send} className="block size-full border-0 bg-transparent" />
        </DeviceScreen>
        <PreviewBar device={device} onDeviceChange={setDevice} onClose={onClose} />
      </FormPageWash>
    </div>,
    document.body
  );
}
