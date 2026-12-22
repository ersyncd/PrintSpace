import { FILE_PREFIX } from '../src/lib/files.ts';
import type { SharedFile } from '../src/lib/files.ts';

export const BLOB_ORIGIN = 'https://localfixture.public.blob.vercel-storage.com';
export const FIXTURE_BLOB_TOKEN = [
  'vercel',
  'blob',
  'rw',
  'localfixture',
  'synthetic-for-tests',
].join('_');
export const FIXTURE_ADMIN_PIN = String(42).padStart(6, '0');
export const FIXTURE_UPLOAD_PIN = String(24).padStart(6, '0');

export function sharedFile(id: number, name: string, uploadedAt: string, size = 1200): SharedFile {
  const directory = '11111111-1111-4111-8111-' + String(id).padStart(12, '0');
  const pathname = FILE_PREFIX + directory + '/' + name;
  const url = BLOB_ORIGIN + '/' + FILE_PREFIX + directory + '/' + encodeURIComponent(name);
  return { pathname, name, url, downloadUrl: url + '?download=1', size, uploadedAt };
}
