import { randomUUID } from 'node:crypto';
import { del, list } from '@vercel/blob';
import { generateClientTokenFromReadWriteToken } from '@vercel/blob/client';
import { FILE_PREFIX, nameFromPath, RETENTION_DAYS, withinRetention } from '../files.ts';
import type { SharedFile } from '../files.ts';

type UploadTarget = { name: string; size: number; contentType: string };

function publicBlobOrigin(value: string) {
  const url = new URL(value);
  return url.protocol === 'https:' && url.hostname.endsWith('.public.blob.vercel-storage.com')
    ? url.origin
    : null;
}

export async function grantUpload(file: UploadTarget, token: string) {
  const pathname = `${FILE_PREFIX}${randomUUID()}/${file.name}`;
  const clientToken = await generateClientTokenFromReadWriteToken({
    token,
    pathname,
    maximumSizeInBytes: file.size,
    allowedContentTypes: [file.contentType],
    validUntil: Date.now() + 10 * 60 * 1000,
    addRandomSuffix: false,
    allowOverwrite: false,
    cacheControlMaxAge: 60,
    ttlDays: RETENTION_DAYS,
  });
  return { pathname, clientToken, contentType: file.contentType };
}

export async function listFilePage(token: string, cursor?: string) {
  const page = await list({ token, prefix: FILE_PREFIX, limit: 1000, cursor });
  if (page.hasMore && !page.cursor) throw new Error('Missing Blob cursor');
  const files: SharedFile[] = [];
  const now = Date.now();

  for (const blob of page.blobs) {
    const name = nameFromPath(blob.pathname);
    if (!name || !withinRetention(blob.uploadedAt, now)) continue;
    const origin = publicBlobOrigin(blob.url);
    if (!origin || origin !== publicBlobOrigin(blob.downloadUrl)) {
      throw new Error('Expected URLs from a public Vercel Blob store');
    }
    files.push({
      pathname: blob.pathname,
      name,
      size: blob.size,
      url: blob.url,
      downloadUrl: blob.downloadUrl,
      uploadedAt: blob.uploadedAt.toISOString(),
    });
  }

  return { files, cursor: page.hasMore ? page.cursor! : null };
}

export async function deleteFile(token: string, pathname: string) {
  await del(pathname, { token });
}
