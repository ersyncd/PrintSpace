export const MAX_FILES = 10;
export const MAX_FILE_BYTES = 20_000_000;
export const RETENTION_DAYS = 30;
export const TIME_ZONE = 'Asia/Jakarta';

const formats = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  txt: 'text/plain',
  zip: 'application/zip',
} as const;

export type FileFormat = keyof typeof formats;
export type PreviewKind = 'pdf' | 'image' | 'text';

export function fileExtension(name: string) {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

export function fileFormat(name: string): FileFormat | null {
  const extension = fileExtension(name);
  return Object.hasOwn(formats, extension) ? (extension as FileFormat) : null;
}

export function fileContentType(name: string) {
  const format = fileFormat(name);
  return format ? formats[format] : 'application/octet-stream';
}

export function previewKind(name: string): PreviewKind | null {
  const contentType = fileContentType(name);
  if (contentType === 'application/pdf') return 'pdf';
  if (contentType.startsWith('image/')) return 'image';
  if (contentType === 'text/plain') return 'text';
  return null;
}

export function safeFileName(name: string): string | null {
  let safe = name
    .toWellFormed()
    .normalize('NFC')
    // Drop controls and replace reserved path, URL and filesystem separators.
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/[<>:"/\\|?*#%]/g, '_')
    .trim()
    .replace(/[. ]+$/, '');

  if (/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(safe)) {
    safe = '_' + safe;
  }

  return safe && new TextEncoder().encode(safe).length <= 180 ? safe : null;
}

export const FILE_PREFIX = 'printspace/files/';
const filePathPattern =
  /^printspace\/files\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/([^/]+)$/;

export function nameFromPath(pathname: string): string | null {
  const name = filePathPattern.exec(pathname)?.[1];
  return name && safeFileName(name) === name ? name : null;
}

export function withinRetention(uploadedAt: Date, now = Date.now()) {
  return now - uploadedAt.getTime() < RETENTION_DAYS * 24 * 60 * 60 * 1000;
}

export interface SharedFile {
  pathname: string;
  name: string;
  url: string;
  downloadUrl: string;
  size: number;
  uploadedAt: string;
}

const keyFormatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: TIME_ZONE,
  calendar: 'gregory',
  numberingSystem: 'latn',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function dayKey(date: Date | string) {
  return keyFormatter.format(new Date(date));
}

export function groupFiles(files: SharedFile[]) {
  const groups = new Map<string, SharedFile[]>();
  const sorted = [...files].sort(
    (a, b) =>
      Date.parse(b.uploadedAt) - Date.parse(a.uploadedAt) || a.pathname.localeCompare(b.pathname),
  );

  for (const file of sorted) {
    const date = dayKey(file.uploadedAt);
    const group = groups.get(date);
    if (group) group.push(file);
    else groups.set(date, [file]);
  }

  return Array.from(groups, ([date, files]) => ({ date, files }));
}

export function formatSize(bytes: number, locale: string) {
  const unit = bytes >= 1_000_000 ? 'MB' : bytes >= 1_000 ? 'KB' : 'B';
  const factor = unit === 'MB' ? 1_000_000 : unit === 'KB' ? 1_000 : 1;
  return (
    new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(bytes / factor) + ' ' + unit
  );
}
