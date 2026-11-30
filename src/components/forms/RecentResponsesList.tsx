import Link from 'next/link';
import { Avatar } from '@/components/ui/Avatar';
import { buildAnswerKeyMap } from '@/lib/answerKeys';
import { detectRespondentIdentity, formatRelativeTime, shortId } from '@/lib/formatters';
import type { FormField } from '@/types/form';
import type { IResponse } from '@/types/response';

// Answers that are not words to read: a file, a picture, a signature.
const NOT_TEXT = new Set<FormField['type']>(['file_upload', 'image_upload', 'signature']);

const asText = (value: unknown): string => {
  if (Array.isArray(value)) return value.join(', ');
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value).trim() : '';
};

/** The first question, in the form's own order, that this response has words for (skipping the one already shown as the name). */
function firstAnswered(response: IResponse, fields: FormField[], skip: Array<string | undefined>): { question: string; answer: string } | null {
  const keys = buildAnswerKeyMap(fields); // two questions with one label are stored under different keys
  for (const field of fields) {
    if (field.deleted || NOT_TEXT.has(field.type)) continue;
    const answer = asText(response.answers[keys.get(field) ?? field.label] ?? response.answers[field.fieldId]);
    if (answer && !skip.includes(answer)) return { question: field.label, answer };
  }
  // A response whose questions are no longer on the form still shows what it holds.
  for (const [question, value] of Object.entries(response.answers)) {
    const answer = asText(value);
    if (answer && !answer.startsWith('data:') && !skip.includes(answer) && !fields.some((f) => f.label === question)) return { question, answer };
  }
  return null;
}

/** The overview's latest responses: who sent each one (or its number), one answer to tell it by, and when. Each row opens that response. */
export function RecentResponsesList({ responses, fields, inboxHref }: { responses: IResponse[]; fields: FormField[]; inboxHref: string }) {
  const separator = inboxHref.includes('?') ? '&' : '?';
  return (
    <ul className="m-0 flex list-none flex-col p-0">
      {responses.map((response) => {
        const who = detectRespondentIdentity(response.answers, fields, response.respondentEmail);
        const reference = response.reference ?? `#${shortId(response._id)}`;
        const name = who.label ?? who.email;
        const detail = firstAnswered(response, fields, [who.label, who.email]);
        return (
          <li key={response._id} className="border-b border-(--border-subtle) last:border-b-0">
            <Link
              href={`${inboxHref}${separator}responseId=${response._id}`}
              className="-mx-2 flex items-start gap-3 rounded-md px-2 py-3 hover:bg-(--surface-hover) focus-visible:outline-2 focus-visible:outline-(--border-focus)"
            >
              <Avatar size="sm" name={name} src={response.respondentAvatarUrl ?? undefined} alt="" aria-hidden="true" className="flex-none" />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate bg-body-sm font-semibold text-(--text-primary)">{name ?? `Response ${reference}`}</span>
                {detail && (
                  <span className="line-clamp-2 bg-caption text-(--text-muted)">
                    <span className="font-medium text-(--text-secondary)">{detail.question}:</span> {detail.answer}
                  </span>
                )}
              </span>
              <span className="flex shrink-0 flex-col items-end gap-0.5">
                <time className="bg-caption text-(--text-muted)" dateTime={response.submittedAt}>
                  {formatRelativeTime(response.submittedAt)}
                </time>
                {name && <span className="bg-caption text-(--text-muted)">{reference}</span>}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
