import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useDashboardLeaveGuard } from '@/components/dashboard-grid/useDashboardLeaveGuard';

const push = vi.fn();
const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace }) }));

const setup = (dirty: boolean, over: { onSave?: () => Promise<boolean> } = {}) => {
  const onSave = over.onSave ?? vi.fn().mockResolvedValue(true);
  const onDiscard = vi.fn();
  const hook = renderHook((p: { dirty: boolean }) => useDashboardLeaveGuard({ dirty: p.dirty, onSave, onDiscard }), { initialProps: { dirty } });
  return { ...hook, onSave, onDiscard };
};

const clickLink = (href: string) => {
  const a = document.createElement('a');
  a.href = href;
  document.body.appendChild(a);
  const ev = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
  a.dispatchEvent(ev);
  a.remove();
  return ev;
};

describe('useDashboardLeaveGuard', () => {
  beforeEach(() => {
    push.mockReset();
    replace.mockReset();
  });

  it('lets links through when there is no draft change', () => {
    const { result } = setup(false);
    clickLink('/forms');
    expect(result.current.open).toBe(false);
  });

  it('asks before following a link while there are unsaved changes, and leaves on Discard', () => {
    const { result, onDiscard } = setup(true);
    act(() => { clickLink('/forms'); });
    expect(result.current.open).toBe(true);
    act(() => result.current.discard());
    expect(onDiscard).toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith('/forms'); // the doubled history entry is replaced, not stacked on
  });

  it('Keep editing closes the question and stays', () => {
    const { result } = setup(true);
    act(() => { clickLink('/forms'); });
    act(() => result.current.stay());
    expect(result.current.open).toBe(false);
    expect(replace).not.toHaveBeenCalled();
  });

  it('Save and leave goes only when the save worked', async () => {
    const ok = setup(true);
    act(() => { clickLink('/forms'); });
    await act(() => ok.result.current.saveAndLeave());
    expect(replace).toHaveBeenCalledWith('/forms');

    replace.mockReset();
    const bad = setup(true, { onSave: vi.fn().mockResolvedValue(false) });
    act(() => { clickLink('/forms'); });
    await act(() => bad.result.current.saveAndLeave());
    expect(replace).not.toHaveBeenCalled();
    expect(bad.result.current.open).toBe(false);
  });

  it('asks when the browser Back button is pressed with unsaved changes', () => {
    const { result } = setup(true);
    act(() => { window.dispatchEvent(new PopStateEvent('popstate')); });
    expect(result.current.open).toBe(true);
  });

  it('warns on closing the tab only while there are unsaved changes', () => {
    const { rerender } = setup(true);
    const dirtyEv = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirtyEv);
    expect(dirtyEv.defaultPrevented).toBe(true);
    rerender({ dirty: false });
    const cleanEv = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(cleanEv);
    expect(cleanEv.defaultPrevented).toBe(false);
  });
});
