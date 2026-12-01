/**
 * Small pure helpers for the V2 field types — shared by the public form, the field editor preview and
 * the response viewer, so a value is formatted and validated in exactly one way.
 */

import type {
  CurrencyCode,
  FormField,
  ImageAspectRatio,
  ImagePreviewPosition,
  ImagePreviewSize,
  UrlDisplay,
  UrlPreviewStyle,
} from '@/types/form';

// Image upload settings

export const IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const IMAGE_ACCEPT = IMAGE_MIME_TYPES.join(',');
export const MAX_IMAGES_PER_FIELD = 10;
export const DEFAULT_IMAGE_MAX_MB = 10;

export interface ImageSettings {
  allowMultiple: boolean;
  maxImages: number;
  maxSizeMb: number;
  previewPosition: ImagePreviewPosition;
  aspectRatio: ImageAspectRatio;
  previewSize: ImagePreviewSize;
}

export function imageSettings(field?: FormField): ImageSettings {
  const f = field?.type === 'image_upload' ? field : undefined;
  const allowMultiple = f?.allowMultiple ?? false;
  return {
    allowMultiple,
    maxImages: allowMultiple ? f?.maxImages ?? 5 : 1,
    maxSizeMb: f?.maxFileSize ?? DEFAULT_IMAGE_MAX_MB,
    previewPosition: f?.previewPosition ?? 'top',
    aspectRatio: f?.aspectRatio ?? 'original',
    previewSize: f?.previewSize ?? 'large',
  };
}

/** Client-side check for one picked image; the server repeats it (type, size and the file's real bytes). */
export function validateImage(file: File, maxSizeMb: number): string | null {
  if (!IMAGE_MIME_TYPES.includes(file.type) || !/\.(jpe?g|png|webp)$/i.test(file.name)) {
    return 'Only JPG, PNG or WebP images are allowed.';
  }
  if (file.size > maxSizeMb * 1024 * 1024) return `Each image must be ${maxSizeMb} MB or smaller.`;
  return null;
}

// URL

/** The words on a Yes / No question's two buttons. The stored answer is always "Yes" or "No"; only what is shown changes. */
export function yesNoWords(field?: { type?: string; yesLabel?: string; noLabel?: string }): { yes: string; no: string } {
  const f = field?.type === 'yes_no' ? field : undefined;
  return { yes: f?.yesLabel?.trim() || 'Yes', no: f?.noLabel?.trim() || 'No' };
}

export const MAX_LINKS_PER_FIELD = 10;

/** How many links a question takes: one, unless the owner raised a link question's maximum. */
export function maxLinksOf(field?: { type?: string; maxLinks?: number }): number {
  return field?.type === 'url' ? Math.min(MAX_LINKS_PER_FIELD, Math.max(1, field.maxLinks ?? 1)) : 1;
}

/** The links in an answer, whether it was saved as one text or as a list. Blank boxes are left out. */
export function linkList(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value]).map((v) => (typeof v === 'string' ? v.trim() : '')).filter(Boolean);
}

export interface UrlSettings {
  style: UrlPreviewStyle;
  display: UrlDisplay;
  previewPosition: ImagePreviewPosition;
  aspectRatio: ImageAspectRatio;
  previewSize: ImagePreviewSize;
}

export function urlSettings(field?: FormField): UrlSettings {
  const f = field?.type === 'url' ? field : undefined;
  return {
    style: f?.urlPreviewStyle ?? 'rich',
    display: f?.urlDisplay ?? 'card',
    previewPosition: f?.urlPreviewPosition ?? 'inline',
    aspectRatio: f?.urlAspectRatio ?? 'original',
    previewSize: f?.urlPreviewSize ?? 'medium',
  };
}

/** The parsed URL when `value` is a plain http(s) address, otherwise null. Anything else is shown as text, never as a link. */
export function safeHttpUrl(value: unknown): URL | null {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

export function domainOf(url: URL): string {
  return url.hostname.replace(/^www\./, '');
}

// Hosts that answer an anonymous server-side fetch with a sign-in or "not found" page, so a scraped title would be wrong.
const SIGN_IN_HOSTS: [suffix: string, service: string][] = [
  ['drive.google.com', 'Google Drive'],
  ['docs.google.com', 'Google Docs'],
  ['dropbox.com', 'Dropbox'],
  ['onedrive.live.com', 'OneDrive'],
  ['1drv.ms', 'OneDrive'],
  ['sharepoint.com', 'SharePoint'],
  ['notion.so', 'Notion'],
  ['notion.site', 'Notion'],
  ['figma.com', 'Figma'],
];

/** The service name when the link needs a sign-in to preview (Drive, Docs, Dropbox, ...), else null. */
export function signInService(url: URL): string | null {
  const host = url.hostname;
  return SIGN_IN_HOSTS.find(([suffix]) => host === suffix || host.endsWith(`.${suffix}`))?.[1] ?? null;
}

// Currency

export const CURRENCY_OPTIONS: { code: CurrencyCode; label: string; symbol: string }[] = [
  { code: 'INR', label: 'Indian rupee (₹)', symbol: '₹' },
  { code: 'USD', label: 'US dollar ($)', symbol: '$' },
  { code: 'EUR', label: 'Euro (€)', symbol: '€' },
  { code: 'GBP', label: 'British pound (£)', symbol: '£' },
];

export const currencyOf = (field?: FormField): CurrencyCode => (field?.type === 'currency' ? field.currency : undefined) ?? 'INR';

export const currencySymbol = (code: CurrencyCode): string => CURRENCY_OPTIONS.find((c) => c.code === code)?.symbol ?? code;

/** "₹50,000" — Indian digit grouping for INR, standard grouping otherwise. */
export function formatCurrency(value: number, code: CurrencyCode): string {
  return new Intl.NumberFormat(code === 'INR' ? 'en-IN' : 'en-US', { style: 'currency', currency: code, maximumFractionDigits: 2 }).format(value);
}

// Time & date-time

/** "14:30" → "2:30 PM"; anything that is not HH:MM is returned unchanged. */
export function formatTime12(value: string): string {
  const m = /^(\d{2}):(\d{2})$/.exec(value);
  if (!m) return value;
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-09-25" → "25 Sep 2026"; anything else is returned unchanged. */
export function formatDate(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] ?? m[2]} ${m[1]}` : value;
}

/** "2026-09-25T10:30" → "25 Sep 2026, 10:30 AM"; anything else is returned unchanged. */
export function formatDateTime(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})$/.exec(value);
  if (!m) return value;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] ?? m[2]} ${m[1]}, ${formatTime12(m[4])}`;
}

// Address

export const ADDRESS_PARTS = ['Flat / Shop no.', 'Street', 'City', 'State', 'ZIP / PIN', 'Country'] as const;

/** An address answer line by line, in the order of ADDRESS_PARTS. Answers saved with four lines (street, city, state, ZIP) are read as such. */
export function addressParts(value: unknown): string[] {
  const lines = typeof value === 'string' && value ? value.split('\n') : [];
  const placed = lines.length > 0 && lines.length <= 4 ? ['', ...lines] : lines;
  return ADDRESS_PARTS.map((_, i) => placed[i] ?? '');
}

/** Address answers are stored as newline-separated lines, one per part; empty lines are dropped for display. */
export const addressLines = (value: string): string[] => value.split('\n').map((l) => l.trim()).filter(Boolean);

// Signature

const SIGNATURE_PNG_RE = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;

/** A drawn signature is a PNG data URL; a typed one is plain text. Only the PNG form is ever used as an <img> source. */
export const isDrawnSignature = (value: unknown): value is string => typeof value === 'string' && value.length <= 300_000 && SIGNATURE_PNG_RE.test(value);
