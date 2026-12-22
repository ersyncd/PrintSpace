import type { SharedFile } from './files.ts';

const errorCodes = [
  'requestInvalid',
  'configurationUnavailable',
  'storageUnavailable',
  'rateLimited',
  'nameInvalid',
  'sizeInvalid',
  'uploadPinInvalid',
  'adminPinInvalid',
  'uploadFailed',
  'deleteFailed',
  'previewFailed',
  'pdfUnavailable',
] as const;

export type ErrorCode = (typeof errorCodes)[number];

export function isErrorCode(value: unknown): value is ErrorCode {
  return errorCodes.some((code) => code === value);
}

export interface FileRequest {
  name: string;
  size: number;
}

export type UploadGrant =
  { error: ErrorCode } | { pathname: string; clientToken: string; contentType: string };

export interface FilePage {
  files: SharedFile[];
  cursor: string | null;
  writesAvailable: boolean;
  uploadPinRequired: boolean;
}

export interface PinInput {
  adminPin?: string;
  uploadPin?: string;
}

export type ManageRequest =
  | ({ action: 'upload'; files: FileRequest[] } & PinInput)
  | { action: 'delete'; pathname: string; adminPin: string };

export class RequestError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode) {
    super(code);
    this.code = code;
  }
}

export async function readFilePages(readPage: (cursor: string | null) => Promise<FilePage>) {
  const files = new Map<string, SharedFile>();
  const seen = new Set<string>();
  let cursor: string | null = null;
  let page: FilePage;

  do {
    page = await readPage(cursor);
    for (const file of page.files) files.set(file.pathname, file);

    cursor = page.cursor;
    if (cursor !== null) {
      if (!cursor || seen.has(cursor)) throw new RequestError('storageUnavailable');
      seen.add(cursor);
    }
  } while (cursor !== null);

  return {
    files: Array.from(files.values()),
    writesAvailable: page.writesAvailable,
    uploadPinRequired: page.uploadPinRequired,
  };
}
