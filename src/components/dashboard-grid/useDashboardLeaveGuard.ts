import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

/** "Where to" when the person pressed the browser's Back button. Not a real address. */
const BACK = '<back>';

/**
 * Asks before the person leaves the dashboard with an unsaved draft: any link to another page of the app (sidebar, top bar),
 * the browser's Back button, and closing or reloading the tab (the browser's own warning). Same approach as the form builder
 * (useBuilderLeaveGuard): a browser gives a page no way to refuse Back, so while there is a draft the page's history entry is
 * doubled and Back only returns to the identical entry underneath, where we can ask.
 */
export function useDashboardLeaveGuard({ dirty, onSave, onDiscard }: { dirty: boolean; onSave: () => Promise<boolean>; onDiscard: () => void }) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const armed = useRef(false);
  const dirtyRef = useRef(dirty);
  useEffect(() => {
    dirtyRef.current = dirty;
  });

  // Closing or reloading the tab.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // Back button: double the history entry once there is a draft.
  useEffect(() => {
    if (dirty && !armed.current) {
      window.history.pushState(window.history.state, '', window.location.href);
      armed.current = true;
    }
  }, [dirty]);
  useEffect(() => {
    const onPop = () => {
      if (!armed.current) return;
      if (dirtyRef.current) setPending(BACK);
      else {
        armed.current = false; // saved or cancelled since: this one press of Back should leave
        window.history.back();
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Links anywhere on the page, caught before the link handles the click.
  useEffect(() => {
    if (!dirty) return;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      e.preventDefault();
      setPending(url.pathname + url.search + url.hash);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [dirty]);

  const goTo = useCallback(
    (url: string) => {
      const doubled = armed.current;
      armed.current = false;
      setPending(null);
      if (url === BACK) window.history.back();
      else if (doubled) router.replace(url);
      else router.push(url);
    },
    [router],
  );

  const stay = useCallback(() => {
    // Back already stepped onto the entry underneath: put the doubled one back.
    if (pending === BACK) window.history.pushState(window.history.state, '', window.location.href);
    setPending(null);
  }, [pending]);

  const discard = useCallback(() => {
    const url = pending;
    onDiscard();
    if (url) goTo(url);
  }, [pending, onDiscard, goTo]);

  const saveAndLeave = useCallback(async () => {
    const url = pending;
    setSaving(true);
    const saved = await onSave();
    setSaving(false);
    if (saved && url) goTo(url);
    else setPending(null); // on failure the person stays, with the reason shown as a message
  }, [pending, onSave, goTo]);

  return { open: pending !== null, saving, stay, discard, saveAndLeave };
}
