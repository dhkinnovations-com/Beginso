'use client';

import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { useForm, type FieldError, type FieldErrors, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import type { FormField } from '@/types/form';
import type { PublicFormSchema, FieldValue, UploadState, FieldRendererProps, Answer } from '@/types/publicForm';
import { evaluateLogicRules, getVisiblePageFields, buildAnswers } from '@/lib/logicEngine';
import { buildPublicFormSchema } from '@/lib/schemas/publicFormSchema';
import { publicFormService, type SubmitFieldError } from '@/services/publicForm';
import { MID_FILL_COPY, reasonFromCode } from '@/lib/formUnavailable';
import { focusFirstInvalidSoon } from '@/lib/focusField';
import { saveDraft, loadDraft, clearDraft, usableDraftValues } from '@/lib/formDraft';
import { Button } from '@/components/ui/Button';
import { normaliseLayout } from '@/lib/layoutPresets';
import { brandButtonStyle, brandLabels, brandProgressStyle, brandShowsProgress, effectiveTheme } from '@/lib/formTheme';
import { LAYOUT_COMPONENTS, fieldsClassFor, isGrouped, isOneAtATime } from './layouts';
import { parseEmbedOptions, carryEmbedSearch } from '@/lib/embed/embedParams';
import { resolvePrefill } from '@/lib/embed/prefill';
import { maxLinksOf } from '@/lib/fieldDisplay';
import { FormProgress } from './FormProgress';
import { ReviewStep } from './ReviewStep';
import { EmailGate, type VerifiedIdentity } from './EmailGate';
import { useAuth } from '@/hooks/useAuth';
import { ShortTextRenderer } from './fields/ShortTextRenderer';
import { LongTextRenderer } from './fields/LongTextRenderer';
import { EmailRenderer } from './fields/EmailRenderer';
import { PhoneRenderer } from './fields/PhoneRenderer';
import { NumberRenderer } from './fields/NumberRenderer';
import { DateRenderer } from './fields/DateRenderer';
import { DropdownRenderer } from './fields/DropdownRenderer';
import { MultipleChoiceRenderer } from './fields/MultipleChoiceRenderer';
import { CheckboxRenderer } from './fields/CheckboxRenderer';
import { FileUploadRenderer } from './fields/FileUploadRenderer';
import { ImageUploadRenderer } from './fields/ImageUploadRenderer';
import { RatingRenderer } from './fields/RatingRenderer';
import { YesNoRenderer } from './fields/YesNoRenderer';
import { UrlRenderer } from './fields/UrlRenderer';
import { TimeRenderer } from './fields/TimeRenderer';
import { DateTimeRenderer } from './fields/DateTimeRenderer';
import { CurrencyRenderer } from './fields/CurrencyRenderer';
import { AddressRenderer } from './fields/AddressRenderer';
import { SignatureRenderer } from './fields/SignatureRenderer';

interface PublicFormShellProps {
  schema: PublicFormSchema;
  slug: string;
  /** User-only "see it as a respondent would" mode — disables the real submit network call. */
  previewMode?: boolean;
  /**
   * Preview only. When given, a secondary "Send a test submission" button appears: it runs the
   * form's own validation and hands the answers to this callback, which posts them as an `isTest` response. The
   * normal Submit still submits nothing. Rejects with a message for a role that may not send one.
   */
  onTestSubmit?: (answers: Answer[]) => Promise<void>;
  /** The request's query string (embed options: cover, progress, title, theme, prefill[...]). Read on the server, so SSR and hydration agree. */
  search?: string;
}

// long_text/choice/file fields need room to wrap or list options — always full-width,
// even in the two-column layout. The rest pair up two-per-row.
const FULL_WIDTH_TYPES = new Set<FormField['type']>(['long_text', 'multiple_choice', 'checkbox', 'file_upload', 'image_upload', 'address', 'signature']);

// file_upload and image_upload are dispatched separately below — they need onFileChange/onFilesChange,
// which the other renderers don't take, so they don't fit this shared prop shape.
const RENDERER_MAP: Record<Exclude<FormField['type'], 'file_upload' | 'image_upload'>, ComponentType<FieldRendererProps>> = {
  short_text: ShortTextRenderer,
  long_text: LongTextRenderer,
  email: EmailRenderer,
  phone: PhoneRenderer,
  number: NumberRenderer,
  date: DateRenderer,
  dropdown: DropdownRenderer,
  multiple_choice: MultipleChoiceRenderer,
  checkbox: CheckboxRenderer,
  rating: RatingRenderer,
  yes_no: YesNoRenderer,
  url: UrlRenderer,
  time: TimeRenderer,
  datetime: DateTimeRenderer,
  currency: CurrencyRenderer,
  address: AddressRenderer,
  signature: SignatureRenderer,
};

// The page, and the form column where a layout scrolls the form inside its card (Split Feature).
function scrollFormToTop() {
  window.scrollTo({ top: 0, behavior: 'smooth' });
  document.querySelector('.split-form')?.scrollTo?.({ top: 0, behavior: 'smooth' });
}

export const FORM_CHANGED_MESSAGE =
  'This form was updated while you were filling it in. It now shows the latest questions, and your answers are kept. Please check them and submit again.';

/**
 * True when the server refused an answer in a way this page could not have caused with the questions it is showing: it names a question
 * the page does not have, requires one the page shows as optional, or refuses a choice the page itself offered.
 */
function formHasChanged(error: SubmitFieldError, fields: FormField[]): boolean {
  if (!error.fieldId) return false;
  const field = fields.find((f) => f.fieldId === error.fieldId);
  if (!field) return true;
  if (!field.required && /" is required\.$/.test(error.message)) return true;
  return /is not a valid option for/.test(error.message);
}

export function PublicFormShell({ schema, slug, previewMode: previewProp, onTestSubmit, search = '' }: PublicFormShellProps) {
  const router = useRouter();
  const embedOpts = useMemo(() => parseEmbedOptions(search), [search]);
  const previewMode = previewProp || embedOpts.preview;
  const sortedPages = useMemo(() => [...schema.pages].sort((a, b) => a.order - b.order), [schema.pages]);
  const layout = normaliseLayout(schema.settings.layout);
  const isGuided = isOneAtATime(layout); // Guided, Chat and Focus ask one question at a time

  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  // One-at-a-time layouts only: which question of the current page is showing. Page-level draft persistence is
  // unchanged; a restored draft resumes at the first question of its page.
  const [questionIndex, setQuestionIndex] = useState(0);
  // Review-before-submit. The review screen replaces the page body; values stay in RHF.
  const [showReview, setShowReview] = useState(false);
  // Access modes. The mode is read from the schema; the SERVER enforces it independently.
  //   tracked → "Anyone, with a verified email": an email gate before the form (a 6-digit code, Google, or a Beginso sign-in).
  // "login" is the old name of the same gate (signed-in accounts only); it now just has more ways in.
  const accessMode = schema.settings.accessMode === 'login' ? 'tracked' : (schema.settings.accessMode ?? 'open');
  const { user: authUser, isLoading: authLoading } = useAuth();
  const [testState, setTestState] = useState<{ status: 'idle' | 'sending' | 'sent' | 'error'; message?: string }>({ status: 'idle' });
  // Who the respondent proved to be, once they got past the email gate ("Anyone, with a verified email").
  const [identity, setIdentity] = useState<VerifiedIdentity | null>(null);
  const [gateNotice, setGateNotice] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [previewSubmitted, setPreviewSubmitted] = useState(false);
  const [uploadStates, setUploadStates] = useState<Record<string, UploadState>>({});
  const [files, setFiles] = useState<Record<string, File[]>>({});

  // Read fresh inside the resolver (called at validation time) — avoids a stale schema
  // if we captured hiddenFieldIds by closure at useForm() call time instead.
  const hiddenFieldIdsRef = useRef<Set<string>>(new Set());

  // Guards the debounced draft-save effect below against a real race: a save scheduled
  // just before Submit is clicked can still be pending when the submission succeeds and
  // clearDraft() runs — without this, that stale timeout fires afterward and resurrects
  // the just-submitted draft. Found via the e2e suite, not by inspection.
  const submittedRef = useRef(false);

  const methods = useForm<Record<string, FieldValue>>({
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    // buildPublicFormSchema's shape is dynamic (keyed by fieldId), so Zod infers its output as
    // Record<string, unknown> rather than our known Record<string, FieldValue> — safe to assert,
    // every branch in buildPublicFormSchema only ever produces a string/string[]/number/undefined.
    resolver: ((values, context, options) =>
      zodResolver(buildPublicFormSchema(schema.fields, hiddenFieldIdsRef.current))(
        values as Record<string, unknown>,
        context,
        options as never
      )) as Resolver<Record<string, FieldValue>>,
  });

  // eslint-disable-next-line react-hooks/incompatible-library -- watch() must return live values every render for real-time logic evaluation; this is inherent to RHF's watch() API, not a bug.
  const watchedValues = methods.watch();
  const hiddenFieldIds = evaluateLogicRules(schema.fields, watchedValues);
  const hiddenFieldIdsKey = Array.from(hiddenFieldIds).sort().join(',');

  useEffect(() => {
    hiddenFieldIdsRef.current = hiddenFieldIds;
  });

  // Count this visit once per tab session so the completion rate on Form Overview has a denominator
  // (the backend also counts one view per visitor per hour, so a reload cannot inflate it).
  // A preview is never a view — the owner opening Preview must
  // not move the completion-rate denominator.
  useEffect(() => {
    if (previewMode) return;
    try {
      const key = `beginso:viewed:${slug}`;
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch {
      // storage blocked (private mode): count it anyway, the backend de-duplicates
    }
    publicFormService.recordView(slug);
  }, [slug, previewMode]);

  // Fields hidden by a logic rule are unmounted from RHF state so they're never submitted
  // and never contribute a required-validation error.
  useEffect(() => {
    hiddenFieldIds.forEach((fieldId) => {
      methods.unregister(fieldId);
      methods.setValue(fieldId, undefined);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the stable string form of the set on purpose
  }, [hiddenFieldIdsKey]);

  // File values are placeholder filenames, not the actual File — there's nothing
  // real to restore for them after a reload, so they're excluded from the saved draft.
  // A drawn signature is a large data URL, so it is kept out of localStorage too.
  const fileFieldIds = useMemo(
    () => new Set(schema.fields.filter((f) => f.type === 'file_upload' || f.type === 'image_upload' || f.type === 'signature').map((f) => f.fieldId)),
    [schema.fields]
  );

  // Restore an in-progress draft once on mount, so a reload or dropped connection
  // mid-fill doesn't force the respondent to re-enter everything from scratch.
  useEffect(() => {
    const draft = loadDraft(slug);
    if (!draft) return;
    methods.reset(usableDraftValues(draft.values, schema.fields));
    setCurrentPageIndex((i) => {
      const restored = draft.pageIndex;
      return restored >= 0 && restored < sortedPages.length ? restored : i;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- restore-on-mount only, deliberately not re-run on every field change
  }, [slug]);

  // Embed/link pre-fill (?prefill[key]=value): only fields that exist, never files, values validated per type, never
  // submitted automatically. Runs after the draft restore so an explicit link wins over a stale draft.
  useEffect(() => {
    const values = resolvePrefill(schema.fields, embedOpts.prefill);
    for (const [fieldId, value] of Object.entries(values)) methods.setValue(fieldId, value, { shouldDirty: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per mount/link, not on every field change
  }, [slug, search]);

  // Save the draft after a short pause in typing — every keystroke would be wasteful.
  useEffect(() => {
    const timeout = setTimeout(() => {
      if (submittedRef.current) return; // see submittedRef's comment above
      const values = Object.fromEntries(
        Object.entries(watchedValues).filter(([fieldId]) => fieldId !== '_hp' && !fileFieldIds.has(fieldId))
      );
      saveDraft(slug, { pageIndex: currentPageIndex, values });
    }, 400);
    return () => clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- watchedValues is a new object every render; JSON below is the real dependency
  }, [JSON.stringify(watchedValues), currentPageIndex, slug]);

  const currentPage = sortedPages[currentPageIndex];
  const currentPageFields = currentPage
    ? getVisiblePageFields(schema.fields, currentPage.id, hiddenFieldIds)
    : [];
  const totalPages = sortedPages.length;
  const isLastPage = currentPageIndex === totalPages - 1;
  const primaryColor = schema.branding.primaryColor ?? '#1D4ED8';

  // One-at-a-time layouts show one question; every other layout shows the whole page.
  const shownFields = isGuided ? currentPageFields.slice(questionIndex, questionIndex + 1) : currentPageFields;
  const isLastStep = isLastPage && (!isGuided || questionIndex >= currentPageFields.length - 1);
  // Review is on for 2+ page forms, off for single-page, and ALWAYS on for one-at-a-time layouts (they hide earlier
  // answers by design, so they owe the respondent a summary).
  const reviewEnabled = totalPages >= 2 || isGuided;

  // One-at-a-time progress: question N of M across every page, counting only fields currently visible.
  const guidedQuestion = isGuided
    ? (() => {
        const perPage = sortedPages.map((p) => getVisiblePageFields(schema.fields, p.id, hiddenFieldIds).length);
        const before = perPage.slice(0, currentPageIndex).reduce((sum, n) => sum + n, 0);
        return { current: before + questionIndex + 1, total: perPage.reduce((sum, n) => sum + n, 0) };
      })()
    : undefined;

  async function handleNext() {
    const fieldIds = shownFields.map((f) => f.fieldId);
    // A preview is for looking around: it never blocks Next on a required question, so every page of the template can be seen.
    const valid = previewMode || (await methods.trigger(fieldIds));
    if (!valid) {
      const firstErrorId = fieldIds.find((id) => methods.formState.errors[id]);
      if (firstErrorId) {
        document.getElementById(firstErrorId)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      // Keyboard and screen-reader users land on the first invalid answer, not on the Next button they just pressed.
      focusFirstInvalidSoon();
      return;
    }
    if (isGuided && questionIndex < currentPageFields.length - 1) {
      setQuestionIndex((i) => i + 1);
      return;
    }
    setCurrentPageIndex((i) => i + 1);
    setQuestionIndex(0);
    scrollFormToTop();
  }

  function handleBack() {
    if (isGuided && questionIndex > 0) {
      setQuestionIndex((i) => i - 1);
      return;
    }
    if (isGuided) {
      // Land on the LAST question of the previous page.
      const prev = sortedPages[currentPageIndex - 1];
      const prevCount = prev ? getVisiblePageFields(schema.fields, prev.id, hiddenFieldIds).length : 0;
      setQuestionIndex(Math.max(0, prevCount - 1));
    }
    setCurrentPageIndex((i) => i - 1);
    scrollFormToTop();
  }

  // Last step of a review-enabled form: validate EVERYTHING (the resolver covers every page), then show
  // the review screen. Invalid → the existing onInvalid jumps back to the earliest page with an error.
  async function handleReview() {
    setSubmitError(null);
    await methods.handleSubmit(() => {
      setShowReview(true);
      scrollFormToTop();
    }, onInvalid)();
  }

  async function onSubmit(values: Record<string, FieldValue>) {
    setSubmitError(null);

    if (previewMode) {
      setPreviewSubmitted(true);
      return;
    }

    setIsSubmitting(true);

    try {
      const answers = buildAnswers(schema.fields, hiddenFieldIds, values);
      // The resolver strips keys the schema does not know, so `values` never carries the hidden `_hp` input: read it from the form state.
      const hp = methods.getValues('_hp');
      const honeypot = typeof hp === 'string' ? hp : '';

      // Verified-email mode. A signed-in account is proven by a one-shot ticket (the browser never holds the session token); an address
      // confirmed with a code is proven by the verification id this browser was given. The server takes the address from either one.
      let ticket: string | undefined;
      let emailVerificationId: string | undefined;
      if (accessMode === 'tracked' && !identity) {
        setSubmitError('Confirm your email first.');
        return;
      }
      if (identity?.kind === 'account') {
        try {
          ticket = (await publicFormService.getSubmitTicket(slug)).ticket;
        } catch (err) {
          // The ticket request runs the same availability check as the submit, so a form that closed while this
          // person was filling it in fails HERE first: say that, not "sign in again".
          const status = (err as { response?: { status?: number } })?.response?.status;
          const code = (err as { response?: { data?: { error?: { code?: string } } } })?.response?.data?.error?.code;
          const closed = reasonFromCode(code, status === 410 ? 410 : undefined);
          setSubmitError(closed ? MID_FILL_COPY[closed] : 'We could not confirm your sign-in. Please sign in again and retry.');
          return;
        }
      } else if (identity?.kind === 'code') {
        emailVerificationId = identity.verificationId;
      }

      const result = await publicFormService.submitForm(slug, { answers }, files, honeypot, { ticket, emailVerificationId });

      if (result.ok) {
        submittedRef.current = true;
        clearDraft(slug);
        const params = new URLSearchParams(carryEmbedSearch(search));
        params.set('title', schema.title);
        if (schema.settings.successMessage) params.set('message', schema.settings.successMessage);
        router.push(`/f/${slug}/success?${params.toString()}`);
        return;
      }

      // The form stopped accepting responses while this person was filling it in: say so (their answers stay on the page,
      // and the draft is still in this browser) instead of "Something went wrong". A bare 403 is only read as closed when
      // its own message says so, because a 403 can mean other things.
      const closedWhileFilling = reasonFromCode(result.code, result.status === 410 ? 410 : undefined) ?? (result.status === 403 && /closed/i.test(result.message ?? '') ? 'closed' : undefined);
      if (closedWhileFilling) {
        setSubmitError(MID_FILL_COPY[closedWhileFilling]);
      } else if (result.status === 404) {
        setSubmitError(MID_FILL_COPY.gone);
      } else if (result.code === 'UNCONFIRMED') {
        setSubmitError('We could not confirm that your response was received. Please check your connection and try again.');
      } else if (result.status === 422 && result.fieldErrors?.some((e) => formHasChanged(e, schema.fields))) {
        // The owner changed the form after this page was opened, so the answers were judged by questions this page does not show. Fetch the
        // latest ones; what was typed stays (it lives in this page, and in the browser's draft).
        router.refresh();
        setShowReview(false);
        setCurrentPageIndex(0);
        setQuestionIndex(0);
        scrollFormToTop();
        setSubmitError(FORM_CHANGED_MESSAGE);
      } else if (result.status === 422 && result.fieldErrors?.length && applyServerFieldErrors(result.fieldErrors)) {
        // handled: each message sits on its own field and focus is moving there
      } else if (accessMode === 'tracked' && (result.code === 'EMAIL_NOT_VERIFIED' || result.code === 'LOGIN_REQUIRED')) {
        // The proof was used up, timed out, or the sign-in ended: back to the gate, with the answers kept on the page.
        setIdentity(null);
        setGateNotice('Your confirmation ran out. Confirm your email again to send your answers; nothing you typed is lost.');
      } else if (result.code === 'LOGIN_REQUIRED') {
        setSubmitError('Your sign-in has expired. Please sign in again to submit.');
      } else if (result.status === 429) {
        setSubmitError('Too many submissions from your connection. Please wait a minute and try again.');
      } else if ((result.status === 422 || result.status === 400) && result.message) {
        // Show the backend's own message: it states the real limit for whichever check actually
        // failed, including Multer errors that have nothing to do with file size at all (e.g. a field
        // value too long). A generic "file too large / too many files" guess would hide that.
        setSubmitError(result.message);
      } else if (result.status === 413) {
        setSubmitError('Your answers are too large. Please shorten them and try again.');
      } else if (result.status === 400) {
        // Fallback only for the rare case the backend sent a 400 with no message at all.
        setSubmitError('An attachment is too large or there are too many files. Please check your files and try again.');
      } else {
        setSubmitError('Something went wrong. Please try again.');
      }
    } catch {
      setSubmitError('Unable to connect. Check your internet connection and try again.');
    } finally {
      if (!submittedRef.current) setIsSubmitting(false);
    }
  }

  // Final-submit validation covers every page's fields (see resolver above), but only the
  // current page's fields are rendered — a stale draft can leave an earlier page's required
  // field (e.g. a file upload, which can't survive a reload) failing invisibly, making Submit
  // look like it does nothing. Jump back to the earliest page with an error instead.
  // The server's field-level messages ("Field \"Phone\" must be ...") name a field by LABEL. Put each on its own field,
  // jump to the earliest page that has one, and focus it. Returns false when none could be matched, so the caller can
  // fall back to showing the message as a banner.
  function applyServerFieldErrors(fieldErrors: SubmitFieldError[]): boolean {
    // The field's id (sent by newer backends) is exact. A label is only trusted when exactly one field has it: with two questions
    // both called "Comment", guessing would put the message on the wrong one, so that message goes to the banner instead.
    const fieldIds = new Set(schema.fields.map((f) => f.fieldId));
    const idsByLabel = new Map<string, string[]>();
    for (const f of schema.fields) idsByLabel.set(f.label, [...(idsByLabel.get(f.label) ?? []), f.fieldId]);
    const mapped: Record<string, { type: string; message: string }> = {};
    const unmatched: string[] = [];
    for (const e of fieldErrors) {
      const sameLabel = idsByLabel.get(e.field);
      const id = e.fieldId && fieldIds.has(e.fieldId) ? e.fieldId : sameLabel?.length === 1 ? sameLabel[0] : undefined;
      if (id) {
        methods.setError(id, { type: 'server', message: e.message });
        mapped[id] = { type: 'server', message: e.message };
      } else {
        unmatched.push(e.message);
      }
    }
    if (Object.keys(mapped).length === 0) return false;
    onInvalid(mapped as FieldErrors<Record<string, FieldValue>>);
    setSubmitError(unmatched.length > 0 ? unmatched.join(' ') : 'Please check the highlighted answers and submit again.');
    return true;
  }

  function onInvalid(errors: FieldErrors<Record<string, FieldValue>>) {
    focusFirstInvalidSoon();
    const erroredFieldIds = new Set(Object.keys(errors));
    const erroredPageIndices = schema.fields
      .filter((f) => erroredFieldIds.has(f.fieldId))
      .map((f) => sortedPages.findIndex((p) => p.id === f.pageId))
      .filter((i) => i >= 0);
    if (erroredPageIndices.length === 0) return;

    const earliestPageIndex = Math.min(...erroredPageIndices);
    if (earliestPageIndex < currentPageIndex || showReview) {
      setShowReview(false);
      setCurrentPageIndex(earliestPageIndex);
      setQuestionIndex(0);
      setSubmitError('Please complete all required fields before submitting.');
      scrollFormToTop();
    }
  }

  function handleFormSubmit(e: React.FormEvent<HTMLFormElement>) {
    // Enter inside the review screen (e.g. in an inline editor) must never submit; the Submit button
    // there is the only way to send.
    if (showReview) {
      e.preventDefault();
      return;
    }
    if (isLastStep && reviewEnabled) {
      e.preventDefault();
      void handleReview();
      return;
    }
    if (!isLastStep) {
      e.preventDefault();
      // One-at-a-time layouts: Enter on a question advances, like Next.
      if (isGuided) void handleNext();
      return;
    }
    methods.handleSubmit(onSubmit, onInvalid)(e);
  }

  const anyUploading = Object.values(uploadStates).some((s) => s.status === 'uploading');
  const submitDisabled = isSubmitting || anyUploading;

  // One field, rendered exactly as the respondent filled it — used by the page body AND by the
  // review screen's inline editor, so there is one renderer and one validation path.
  function renderField(field: FormField) {
      const fieldError = methods.formState.errors[field.fieldId] as FieldError | undefined;
      const spanClass = isGrouped(layout, schema.branding.fieldGrouping) && (FULL_WIDTH_TYPES.has(field.type) || maxLinksOf(field) > 1) ? 'md:col-span-2' : '';

      if (field.uploadsDisabled) {
        return (
          <div key={field.fieldId} className={spanClass}>
            <p className="text-sm text-(--text-muted)">{field.label}: file uploads are unavailable right now. You can still submit the rest of the form.</p>
          </div>
        );
      }

      if (field.type === 'file_upload') {
        return (
          <div key={field.fieldId} className={spanClass}>
            <FileUploadRenderer
              field={field}
              control={methods.control}
              register={methods.register}
              trigger={methods.trigger}
              setValue={methods.setValue}
              error={fieldError}
              disabled={isSubmitting}
              onFileChange={(file) =>
                setFiles((prev) => {
                  const next = { ...prev };
                  if (file) next[field.fieldId] = [file];
                  else delete next[field.fieldId];
                  return next;
                })
              }
              onUploadStateChange={(state) =>
                setUploadStates((prev) => ({ ...prev, [field.fieldId]: state }))
              }
            />
          </div>
        );
      }

      if (field.type === 'image_upload') {
        return (
          <div key={field.fieldId} className={spanClass}>
            <ImageUploadRenderer
              field={field}
              control={methods.control}
              register={methods.register}
              trigger={methods.trigger}
              setValue={methods.setValue}
              error={fieldError}
              disabled={isSubmitting}
              onFilesChange={(list) =>
                setFiles((prev) => {
                  const next = { ...prev };
                  if (list.length) next[field.fieldId] = list;
                  else delete next[field.fieldId];
                  return next;
                })
              }
            />
          </div>
        );
      }

      const Renderer = RENDERER_MAP[field.type];
      return (
        <div key={field.fieldId} className={spanClass}>
          <Renderer
            field={field}
            control={methods.control}
            register={methods.register}
            trigger={methods.trigger}
            setValue={methods.setValue}
            error={fieldError}
            disabled={isSubmitting}
          />
        </div>
      );
  }

  const fieldsContainerClass = fieldsClassFor(layout, schema.branding.spacing, schema.branding.fieldGrouping);
  const buttonTheme = brandButtonStyle(schema.branding);
  const labels = brandLabels(schema.branding);
  const LayoutFrame = LAYOUT_COMPONENTS[layout];
  // The banner already shows the form's name as a large headline, so the in-body <h1> goes screen-reader-only when it
  // would only repeat it (single page, or a page titled like the form).
  const headlineInBanner = layout !== 'split_feature' && embedOpts.cover && (!currentPage?.title || currentPage.title === schema.title);
  const FieldsWrap = layout === 'card_stack' ? 'fieldset' : 'div';

  const frameProps = {
    layout,
    // ?bg=0 (embed): no page background, so the host page shows around the card.
    branding: { ...(embedOpts.background ? schema.branding : { ...schema.branding, backgroundStyle: 'none' as const }), theme: effectiveTheme(layout, schema.branding.theme) },
    title: embedOpts.hideTitle ? '' : schema.title,
    previewMode,
    // An embed on someone's page is resized to its content, so there is no screen height to hold the card to; our own preview frames have one.
    fitScreen: previewProp || !embedOpts.embed,
    hideCover: !embedOpts.cover,
    hideProgress: !embedOpts.progress,
    stepNames: sortedPages.map((p) => p.title ?? ''),
    currentPage: currentPageIndex,
    question: guidedQuestion,
  };

  // Verified-email mode: until the respondent has proven an address (a code, Google, or a Beginso sign-in) they see the email gate INSTEAD of
  // the form. The owner's preview is never gated. The server refuses an unverified submission regardless.
  if (accessMode === 'tracked' && !previewMode && !identity) {
    if (authLoading) {
      return (
        <LayoutFrame {...frameProps}>
          <p role="status" className="p-6 bg-body text-(--text-muted)">One moment…</p>
        </LayoutFrame>
      );
    }
    return (
      <LayoutFrame {...frameProps}>
        <EmailGate
          slug={slug}
          formTitle={schema.title}
          notice={gateNotice}
          onVerified={(who) => {
            setGateNotice(null);
            setIdentity(who);
          }}
        />
      </LayoutFrame>
    );
  }

  // Preview only: send the current answers through the real pipeline as an isTest response. Validation is the
  // form's own (handleSubmit), so a test can never get past a rule a real submission could not.
  async function sendTest(values: Record<string, FieldValue>) {
    if (!onTestSubmit) return;
    setTestState({ status: 'sending' });
    try {
      await onTestSubmit(buildAnswers(schema.fields, hiddenFieldIds, values));
      setTestState({ status: 'sent' });
    } catch (err) {
      setTestState({ status: 'error', message: err instanceof Error ? err.message : 'Could not send the test submission.' });
    }
  }
  const testControls =
    previewMode && onTestSubmit ? (
      <div className="flex flex-col gap-2 rounded-md border border-dashed border-(--border-strong) p-3">
        <Button
          type="button"
          variant="secondary"
          className="h-auto min-h-(--control-md) w-full whitespace-normal py-2 text-center"
          onClick={() => void methods.handleSubmit(sendTest, onInvalid)()}
          isLoading={testState.status === 'sending'}
        >
          Send a test submission
        </Button>
        <p className="bg-caption text-(--text-muted)" role="status">
          {testState.status === 'sent'
            ? "Test submission recorded — it won't count anywhere."
            : testState.status === 'error'
              ? testState.message
              : "Runs your form's real rules and saves a test response. It is never counted."}
        </p>
      </div>
    ) : null;

  // Shown above the submit buttons: the preview's test-submission controls.
  const accessExtra = (
    <>
      {testControls}
    </>
  );
  const hasAccessExtra = !!testControls;
  return (
    <LayoutFrame {...frameProps}>
        <form onSubmit={handleFormSubmit} noValidate className="p-6 md:p-8">
          {/* Verified-email mode: who the response will be recorded for, first thing in the form, before any question. */}
          {identity && (
            <p className="bg-body-sm mb-4 text-(--text-muted)">
              Responding as{' '}
              <strong className="text-(--text-primary)">{identity.kind === 'account' ? authUser?.email : identity.email}</strong>{' '}
              <button type="button" className="font-semibold text-(--accent-soft-text) hover:underline" onClick={() => setIdentity(null)}>
                Change
              </button>
            </p>
          )}
          {!showReview && (
            <>
            {layout !== 'steps' && !isGuided && brandShowsProgress(schema.branding) && embedOpts.progress && (
              <FormProgress currentPage={currentPageIndex + 1} totalPages={totalPages} style={brandProgressStyle(schema.branding)} />
            )}

            <h1 className={embedOpts.hideTitle || headlineInBanner ? 'sr-only' : layout === 'card_stack' ? 'form-heading bg-h4 text-(--form-heading) border-b border-(--border-default) pb-3' : 'form-heading bg-h3 text-(--form-heading)'}>{currentPage?.title ?? schema.title}</h1>
            {currentPage?.description && <p className="bg-body text-(--text-muted) mt-1">{currentPage.description}</p>}

            </>
          )}

          {/* Honeypot: real respondents never see or reach this; a bot's scripted fill-everything
              behavior does, and that value is passed through to the backend as-is. */}
          <input
            type="text"
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            className="absolute left-[-9999px] w-px h-px overflow-hidden"
            {...methods.register('_hp')}
          />

          {showReview ? (
            <ReviewStep
              formTitle={schema.title}
              pages={sortedPages}
              fields={schema.fields}
              hiddenFieldIds={hiddenFieldIds}
              values={watchedValues}
              fileNames={Object.fromEntries(Object.entries(files).map(([id, list]) => [id, list.map((f) => f.name).join(', ')]))}
              renderField={renderField}
              validateField={(id) => methods.trigger(id)}
              restoreField={(id, value) => methods.setValue(id, value)}
              onBack={() => setShowReview(false)}
              onSubmit={() => void methods.handleSubmit(onSubmit, onInvalid)()}
              isSubmitting={isSubmitting}
              submitDisabled={submitDisabled}
              submitError={submitError}
              primaryColor={primaryColor}
              buttonStyle={buttonTheme}
              labels={labels}
              previewSubmitted={previewMode && previewSubmitted}
              extra={accessExtra}
            />
          ) : (
            <>
              {/* Card Stack: each page's group is a <fieldset> with a <legend> so screen readers announce it
                  (wireframe a11y note). The legend is the page title already shown above, so it is sr-only. */}
              <FieldsWrap className={layout === 'card_stack' ? `${fieldsContainerClass} min-w-0 border-0 p-0 mx-0 mb-0` : fieldsContainerClass}>
                {layout === 'card_stack' && <legend className="sr-only">{currentPage?.title ?? schema.title}</legend>}
                {shownFields.map((field) => renderField(field))}
              </FieldsWrap>

              {isLastStep && !reviewEnabled && hasAccessExtra && <div className="mt-6 flex flex-col gap-4">{accessExtra}</div>}

              {submitError && (
                <p role="alert" className="bg-caption text-(--error-text) font-semibold mt-4">
                  {submitError}
                </p>
              )}

              {previewMode && previewSubmitted ? (
                <p className="mt-6 bg-body-sm text-center text-(--text-muted) font-medium">
                  This is a preview — nothing was submitted.
                </p>
              ) : (
                <div className="form-btn-row mt-6 flex gap-3">
                  {(currentPageIndex > 0 || (isGuided && questionIndex > 0)) && (
                    <Button key="back" type="button" variant="secondary" className="form-btn flex-1" onClick={handleBack} disabled={isSubmitting}>
                      {labels.back}
                    </Button>
                  )}
                  {isLastStep ? (
                    <Button
                      key="submit"
                      type={reviewEnabled ? 'button' : 'submit'}
                      onClick={reviewEnabled ? () => void handleReview() : undefined}
                      className="form-btn flex-1"
                      style={buttonTheme}
                      isLoading={isSubmitting}
                      disabled={submitDisabled}
                      aria-label={isSubmitting ? 'Submitting your response...' : undefined}
                    >
                      {reviewEnabled ? 'Review answers' : labels.submit}
                    </Button>
                  ) : (
                    <Button key="next" type="button" className="form-btn flex-1" style={buttonTheme} onClick={handleNext}>
                      {labels.next}
                    </Button>
                  )}
                </div>
              )}
            </>
          )}
        </form>
    </LayoutFrame>
  );
}
