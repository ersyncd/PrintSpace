import { timingSafeEqual } from 'node:crypto';
import { fileContentType, fileFormat, MAX_FILE_BYTES, MAX_FILES, safeFileName } from '../files.ts';
import type { ErrorCode, FileRequest, PinInput } from '../api.ts';

interface PinPolicy {
  adminPin: string;
  uploadPin: string | null;
}

const pinPattern = /^[0-9]{6}$/;

export function pinPolicy(environment: Record<string, string | undefined>): PinPolicy | null {
  const { ADMIN_PIN, UPLOAD_PIN_REQUIRED, UPLOAD_PIN } = environment;
  if (!ADMIN_PIN || !pinPattern.test(ADMIN_PIN)) return null;
  if (UPLOAD_PIN_REQUIRED === undefined || UPLOAD_PIN_REQUIRED === 'false') {
    return { adminPin: ADMIN_PIN, uploadPin: null };
  }
  if (
    UPLOAD_PIN_REQUIRED !== 'true' ||
    !UPLOAD_PIN ||
    !pinPattern.test(UPLOAD_PIN) ||
    UPLOAD_PIN === ADMIN_PIN
  ) {
    return null;
  }
  return { adminPin: ADMIN_PIN, uploadPin: UPLOAD_PIN };
}

export function verifyPin(provided: unknown, expected: string) {
  return (
    typeof provided === 'string' &&
    pinPattern.test(provided) &&
    timingSafeEqual(Buffer.from(provided), Buffer.from(expected))
  );
}

export function validFileRequests(files: unknown): files is FileRequest[] {
  return (
    Array.isArray(files) &&
    files.length > 0 &&
    files.length <= MAX_FILES &&
    files.every(
      (file) =>
        file &&
        typeof file === 'object' &&
        typeof file.name === 'string' &&
        typeof file.size === 'number',
    )
  );
}

type UploadDecision = { error: ErrorCode } | { name: string; size: number; contentType: string };

export function authorizeFiles(
  files: FileRequest[],
  pins: PinInput,
  policy: PinPolicy,
): UploadDecision[] {
  const canUpload = policy.uploadPin === null || verifyPin(pins.uploadPin, policy.uploadPin);
  const isAdmin = verifyPin(pins.adminPin, policy.adminPin);

  return files.map(({ name: input, size }) => {
    const name = safeFileName(input);
    if (!name) return { error: 'nameInvalid' };
    if (!Number.isSafeInteger(size) || size < 1 || size > MAX_FILE_BYTES)
      return { error: 'sizeInvalid' };
    if (!canUpload) return { error: 'uploadPinInvalid' };
    if (!fileFormat(name) && !isAdmin) return { error: 'adminPinInvalid' };
    return { name, size, contentType: fileContentType(name) };
  });
}
