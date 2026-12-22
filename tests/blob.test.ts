import assert from 'node:assert/strict';
import { test } from 'node:test';
import { put } from '@vercel/blob/client';
import { FILE_PREFIX, nameFromPath, RETENTION_DAYS } from '../src/lib/files.ts';
import { deleteFile, grantUpload, listFilePage } from '../src/lib/server/blob.ts';
import { BLOB_ORIGIN, FIXTURE_BLOB_TOKEN, sharedFile } from './fixtures.ts';

test('browser upload sends a scoped token carrying the 30-day Blob TTL', async (t) => {
  const now = Date.now();
  const file = { name: 'Résumé Jilid.pdf', size: 9, contentType: 'application/pdf' };
  const grant = await grantUpload(file, FIXTURE_BLOB_TOKEN);
  const duplicate = await grantUpload(file, FIXTURE_BLOB_TOKEN);
  assert.equal(nameFromPath(grant.pathname), file.name);
  assert.equal(nameFromPath(duplicate.pathname), file.name);
  assert.notEqual(grant.pathname, duplicate.pathname);

  const transport = t.mock.method(
    globalThis,
    'fetch',
    async (input: RequestInfo | URL, init: RequestInit) => {
      const url = new URL(String(input));
      const headers = new Headers(init.headers);
      assert.equal(init.method, 'PUT');
      assert.equal(url.searchParams.get('pathname'), grant.pathname);
      assert.equal(headers.get('x-content-type'), file.contentType);
      assert.equal(headers.get('x-vercel-blob-access'), 'public');
      assert.equal(headers.get('x-ttl-days'), null);
      assert.equal(headers.get('authorization'), 'Bearer ' + grant.clientToken);
      assert.notEqual(headers.get('authorization'), 'Bearer ' + FIXTURE_BLOB_TOKEN);
      assert.equal(await new Response(init.body).text(), '%PDF-1.4\n');

      // Read the claims of this synthetic token issued by the installed SDK.
      const [, encoded] = Buffer.from(grant.clientToken.split('_').at(-1)!, 'base64')
        .toString('utf8')
        .split('.');
      const claims = JSON.parse(Buffer.from(encoded!, 'base64').toString('utf8'));
      assert.deepEqual(claims, {
        pathname: grant.pathname,
        maximumSizeInBytes: file.size,
        allowedContentTypes: [file.contentType],
        validUntil: claims.validUntil,
        addRandomSuffix: false,
        allowOverwrite: false,
        cacheControlMaxAge: 60,
        ttlDays: RETENTION_DAYS,
      });
      assert.ok(claims.validUntil >= now + 600_000 && claims.validUntil <= Date.now() + 600_000);

      return Response.json({
        pathname: grant.pathname,
        url: BLOB_ORIGIN + '/' + grant.pathname,
        expiresAt: '2026-09-01T00:00:00.000Z',
      });
    },
  );

  const result = await put(grant.pathname, new Blob(['%PDF-1.4\n']), {
    access: 'public',
    token: grant.clientToken,
    contentType: grant.contentType,
  });
  assert.equal(transport.mock.callCount(), 1);
  assert.equal(result.expiresAt?.toISOString(), '2026-09-01T00:00:00.000Z');
});

test('Blob listing preserves pagination when a page contains expired or foreign objects', async (t) => {
  const active = sharedFile(1, 'aktivé.txt', new Date().toISOString());
  const expired = sharedFile(2, 'old.txt', '2021-01-01T00:00:00.000Z');
  const foreign = { ...active, pathname: 'other-project/print.pdf' };
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init: RequestInit) => {
    const { searchParams } = new URL(String(input));
    assert.equal(init.method, 'GET');
    assert.equal(searchParams.get('prefix'), FILE_PREFIX);
    assert.equal(searchParams.get('limit'), '1000');
    if (!searchParams.has('cursor')) {
      return Response.json({ blobs: [expired, foreign], hasMore: true, cursor: 'next' });
    }
    assert.equal(searchParams.get('cursor'), 'next');
    return Response.json({ blobs: [active], hasMore: false });
  });

  assert.deepEqual(await listFilePage(FIXTURE_BLOB_TOKEN), { files: [], cursor: 'next' });
  assert.deepEqual(await listFilePage(FIXTURE_BLOB_TOKEN, 'next'), {
    files: [active],
    cursor: null,
  });
});

test('deletion sends the exact object pathname to the Blob SDK', async (t) => {
  const { pathname } = sharedFile(1, 'print.pdf', '2026-08-02T00:00:00.000Z');
  const transport = t.mock.method(
    globalThis,
    'fetch',
    async (input: RequestInfo | URL, init: RequestInit) => {
      assert.ok(new URL(String(input)).pathname.endsWith('/delete'));
      assert.equal(init.method, 'POST');
      assert.deepEqual(JSON.parse(String(init.body)), { urls: [pathname] });
      return Response.json({});
    },
  );

  await deleteFile(FIXTURE_BLOB_TOKEN, pathname);
  assert.equal(transport.mock.callCount(), 1);
});
