import { describe, it, expect } from 'vitest';
import { describeNotification } from '@/lib/notificationContent';
import type { AppNotification } from '@/types/notification';

const note = (over: Partial<AppNotification>): AppNotification => ({ id: 'n', type: 'form_activity', title: 'New Response Received', message: 'New response submitted for form "Audit"', createdAt: '2026-12-01T10:00:00.000Z', read: false, formId: 'f', responseId: 'r', ...over });

describe('describeNotification', () => {
  it('keeps the notification’s own words when the server adds nothing', () => {
    expect(describeNotification(note({}))).toEqual({ headline: 'New Response Received', text: 'New response submitted for form "Audit"', reference: undefined });
  });

  it('names who answered, with the form, one answer and the number', () => {
    const preview = [{ question: 'Project', answer: 'Beginso' }, { question: 'Team', answer: 'Web' }];
    expect(describeNotification(note({ form: { title: 'Audit' }, response: { reference: 'A1', name: 'Asha', email: 'a@x.com', preview } }))).toEqual({
      headline: 'Asha', sender: 'Asha', text: 'Audit', answer: preview[0], reference: 'A1',
    });
  });

  it('falls back to the email, then the number, when there is no name', () => {
    expect(describeNotification(note({ form: { title: 'Audit' }, response: { reference: 'A1', email: 'a@x.com' } }))).toMatchObject({ headline: 'a@x.com', sender: 'a@x.com', reference: 'A1' });
    const nameless = describeNotification(note({ form: { title: 'Audit' }, response: { reference: 'A1' } }));
    expect(nameless.headline).toBe('Response A1');
    expect(nameless.sender).toBeUndefined();
    expect(nameless.reference).toBeUndefined(); // already in the headline
  });

  it('keeps the message of a mention and adds who it is about', () => {
    const content = describeNotification(note({ type: 'mention', title: 'You were mentioned in a note', message: 'Hari mentioned you in a note', response: { reference: 'A1', name: 'Asha' } }));
    expect(content).toEqual({ headline: 'You were mentioned in a note', text: 'Hari mentioned you in a note · Asha', reference: 'A1' });
  });

  it('says a response was deleted, and what a share allows', () => {
    expect(describeNotification(note({ form: { title: 'Audit' }, responseGone: true })).text).toContain('This response has since been deleted.');
    expect(describeNotification(note({ type: 'form_shared', message: 'Hari shared it', role: 'viewer' })).text).toBe('Hari shared it · Can review');
  });
});
