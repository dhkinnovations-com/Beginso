import { describe, it, expect } from 'vitest';
import { resolveNotificationTarget } from '@/lib/notificationTarget';
import { collapseRepeats } from '@/lib/notificationGroups';
import type { AppNotification } from '@/types/notification';

const acme = { id: 'w1', slug: 'acme', name: 'Acme' };
const note = (over: Partial<AppNotification> = {}): AppNotification => ({ id: 'n', type: 'form_activity', title: 'T', message: 'M', createdAt: '2026-12-01T10:00:00.000Z', read: false, ...over });

describe('a notification from a workspace, seen in the personal list', () => {
  it('opens in the workspace it came from', () => {
    expect(resolveNotificationTarget(note({ formId: 'f1', responseId: 'r1', workspace: acme }))).toBe('/forms/f1/inbox?responseId=r1&ws=acme');
    expect(resolveNotificationTarget(note({ formId: 'f1', workspace: acme }))).toBe('/forms/f1/inbox?ws=acme');
    expect(resolveNotificationTarget(note({ type: 'welcome', workspace: acme }))).toBe('/w/acme');
  });

  it('a personal notification, or one seen inside its own workspace, opens as before', () => {
    expect(resolveNotificationTarget(note({ formId: 'f1', responseId: 'r1' }))).toBe('/forms/f1/inbox?responseId=r1');
    expect(resolveNotificationTarget(note({ formId: 'f1', responseId: 'r1', workspace: acme }), 'acme')).toBe('/forms/f1/inbox?responseId=r1&ws=acme');
    expect(resolveNotificationTarget(note({ type: 'form_shared' }))).toBe('/shared');
  });

  it('is not merged with the same words from another workspace', () => {
    const other = { id: 'w2', slug: 'globex', name: 'Globex' };
    const rows = collapseRepeats([note({ id: 'a', type: 'form_shared', formId: 'f', message: 'Shared', workspace: acme }), note({ id: 'b', type: 'form_shared', formId: 'f', message: 'Shared', workspace: other }), note({ id: 'c', type: 'form_shared', formId: 'f', message: 'Shared', workspace: other })]);
    expect(rows.map((r) => [r.workspace?.slug, r.repeats ?? 1])).toEqual([['acme', 1], ['globex', 2]]);
  });
});
