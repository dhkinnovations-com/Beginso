import { describe, it, expect } from 'vitest';
import { describeNotification } from '@/lib/notificationContent';
import type { AppNotification } from '@/types/notification';

const note = (over: Partial<AppNotification>): AppNotification => ({ id: 'n', type: 'form_activity', title: 'New Response Received', message: 'New response submitted for form "Audit"', createdAt: '2026-12-01T10:00:00.000Z', read: false, formId: 'f', responseId: 'r', ...over });

describe('describeNotification', () => {
  it('keeps the notification’s own words when the server adds nothing', () => {
    expect(describeNotification(note({}))).toMatchObject({ headline: 'New Response Received', lines: ['New response submitted for form "Audit"'], preview: [], action: 'View response' });
  });

  it('falls back to the email, then the number, when there is no name', () => {
    expect(describeNotification(note({ form: { title: 'Audit' }, response: { reference: 'A1', email: 'a@x.com' } }))).toMatchObject({ headline: 'New response from a@x.com', lines: ['A1'] });
    expect(describeNotification(note({ form: { title: 'Audit' }, response: { reference: 'A1' } }))).toMatchObject({ headline: 'New response A1', lines: ['A1'] });
  });

  it('keeps the message of a mention and adds which response it is about', () => {
    const content = describeNotification(note({ type: 'mention', title: 'You were mentioned in a note', message: 'Hari mentioned you in a note', response: { reference: 'A1', name: 'Asha' } }));
    expect(content.lines).toEqual(['Hari mentioned you in a note', 'A1 · Asha']);
  });

  it('says a response was deleted', () => {
    const content = describeNotification(note({ form: { title: 'Audit' }, responseGone: true }));
    expect(content.lines).toContain('This response has since been deleted.');
    expect(content.action).toBe('Open responses');
  });

  it('offers nothing to open where there is nowhere to go', () => {
    expect(describeNotification(note({ type: 'password_reset', formId: undefined, responseId: undefined })).action).toBeNull();
  });
});
