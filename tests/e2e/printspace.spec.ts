import { expect, test } from '@playwright/test';
import type { FilePage, ManageRequest, UploadGrant } from '../../src/lib/api.ts';
import {
  BLOB_ORIGIN,
  FIXTURE_ADMIN_PIN,
  FIXTURE_BLOB_TOKEN,
  FIXTURE_UPLOAD_PIN,
  sharedFile,
} from '../fixtures.ts';

const today = '2026-08-02T03:00:00.000Z';
const filesApi = /\/api\/files(?:\?|$)/;

function filePage(files: FilePage['files'], options: Partial<FilePage> = {}): FilePage {
  return { files, cursor: null, writesAvailable: true, uploadPinRequired: false, ...options };
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(today));
});

test('all Blob pages contribute to the Jakarta groups and only today opens initially', async ({
  page,
}) => {
  const note = sharedFile(1, 'Print instructions.txt', '2026-08-02T02:00:00.000Z');
  const archive = sharedFile(2, 'Archive.zip', '2026-08-01T17:01:00.000Z');
  const older = sharedFile(3, 'Yesterday.docx', '2026-08-01T16:59:00.000Z');
  const calls: Array<string | null> = [];
  await page.route(filesApi, async (route) => {
    const cursor = new URL(route.request().url()).searchParams.get('cursor');
    calls.push(cursor);
    const response = cursor ? filePage([note, older]) : filePage([archive], { cursor: 'next' });
    await route.fulfill({ json: response });
  });

  await page.goto('/');
  const current = page.getByRole('button', { name: 'Today 2 August 2026 2 files' });
  const previous = page.getByRole('button', { name: '1 August 2026 1 file' });
  await expect(current).toHaveAttribute('aria-expanded', 'true');
  await expect(previous).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.file-row:visible .file-name')).toHaveText([note.name, archive.name]);
  await expect(page.getByRole('button', { name: archive.name, exact: true })).toHaveCount(0);
  await expect(page.getByText('09:00', { exact: true })).toBeVisible();
  await previous.click();
  await expect(page.getByText(older.name)).toBeVisible();
  await current.click();
  await expect(page.getByRole('button', { name: note.name, exact: true })).toBeHidden();
  expect(calls).toEqual([null, 'next']);
});

test('mobile dark mode preserves Indonesian and keeps old groups closed without today', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: 'dark' });
  const old = sharedFile(1, 'Dokumen'.repeat(15) + '.pdf', '2026-08-01T10:00:00.000Z');
  await page.route(filesApi, (route) => route.fulfill({ json: filePage([old]) }));

  await page.goto('/');
  await page.getByLabel('Language').selectOption('id');
  await expect(page.getByRole('heading', { name: 'Berkas cetak bersama' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Berkas cetak bersama' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'id');
  const group = page.getByRole('button', { name: '1 Agustus 2026 1 berkas' });
  await expect(group).toHaveAttribute('aria-expanded', 'false');
  await group.click();
  await expect(page.getByRole('button', { name: old.name, exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Unduh ' + old.name })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});

test('a failed later page shows an error and refresh can recover to an empty library', async ({
  page,
}) => {
  const a = sharedFile(1, 'Partially listed.pdf', today);
  await page.route(filesApi, async (route) => {
    const query = new URL(route.request().url()).searchParams;
    if (query.has('fresh')) return route.fulfill({ json: filePage([]) });
    if (query.has('cursor'))
      return route.fulfill({ status: 503, json: { error: 'storageUnavailable' } });
    return route.fulfill({ json: filePage([a], { cursor: 'page-two' }) });
  });

  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('Could not reach file storage');
  await expect(page.getByText(a.name)).toHaveCount(0);
  await page.getByRole('button', { name: 'Refresh files' }).click();
  await expect(page.getByText('No files yet')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('text preview stays literal, closes with Escape, and download leaves the viewer closed', async ({
  page,
}) => {
  const file = sharedFile(1, 'Instructions.txt', today);
  const content = '<b>Print 2 copies</b>';
  await page.route(filesApi, (route) => route.fulfill({ json: filePage([file]) }));
  await page.route(BLOB_ORIGIN + '/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.has('download')) {
      return route.fulfill({
        headers: { 'content-disposition': 'attachment; filename="Instructions.txt"' },
        contentType: 'text/plain',
        body: content,
      });
    }
    expect(route.request().headers()['range']).toBe('bytes=0-262143');
    return route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      contentType: 'text/plain; charset=utf-8',
      body: content,
    });
  });

  await page.goto('/');
  const opener = page.getByRole('button', { name: file.name, exact: true });
  await opener.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: file.name });
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused();
  await expect(dialog.locator('pre')).toHaveText(content);
  await expect(dialog.locator('pre b')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();

  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download ' + file.name }).click();
  expect((await downloadEvent).suggestedFilename()).toBe(file.name);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('images render in the viewer and an unsupported PDF has a download fallback', async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(Navigator.prototype, 'pdfViewerEnabled', { value: false }),
  );
  const image = sharedFile(1, 'Print.png', today);
  const pdf = sharedFile(2, 'Print.pdf', today);
  const pixel = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR3sAAAAASUVORK5CYII=',
    'base64',
  );
  await page.route(filesApi, (route) => route.fulfill({ json: filePage([image, pdf]) }));
  await page.route(image.url, (route) => route.fulfill({ contentType: 'image/png', body: pixel }));

  await page.goto('/');
  await page.getByRole('button', { name: image.name, exact: true }).click();
  const viewer = page.getByRole('dialog');
  const picture = viewer.getByRole('img', { name: image.name });
  await expect(picture).toBeVisible();
  await expect(picture).toHaveJSProperty('naturalWidth', 1);
  await viewer.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: pdf.name, exact: true }).click();
  await expect(
    viewer.getByText('This browser cannot preview PDFs.', { exact: false }),
  ).toBeVisible();
  await expect(viewer.getByRole('link', { name: 'Download' })).toHaveAttribute(
    'href',
    pdf.downloadUrl,
  );
});

test('a PDF is embedded from the Blob origin after its signature is checked', async ({ page }) => {
  const file = sharedFile(1, 'One page.pdf', today);
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 300] /Resources << >> >>',
  ];
  let content = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = content.length;
    content += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return String(offset).padStart(10, '0') + ' 00000 n \n';
  });
  const xref = content.length;
  content += `xref\n0 4\n0000000000 65535 f \n${offsets.join('')}trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  await page.route(filesApi, (route) => route.fulfill({ json: filePage([file]) }));
  await page.route(file.url, (route) => {
    const isRange = route.request().headers()['range'] === 'bytes=0-1023';
    return route.fulfill({
      status: isRange ? 206 : 200,
      contentType: 'application/pdf',
      headers: {
        'access-control-allow-origin': '*',
        ...(isRange ? { 'content-range': `bytes 0-${content.length - 1}/${content.length}` } : {}),
      },
      body: content,
    });
  });

  await page.goto('/');
  expect(await page.evaluate(() => navigator.pdfViewerEnabled)).toBe(true);
  const rangeRequest = page.waitForRequest(
    (request) => request.url() === file.url && request.headers()['range'] === 'bytes=0-1023',
  );
  await page.getByRole('button', { name: file.name, exact: true }).click();
  await rangeRequest;
  const frame = page.getByRole('dialog').locator('iframe');
  await expect(frame).toBeVisible();
  await expect(frame).toHaveAttribute('src', file.url);
});

test('a wrong admin PIN leaves the common upload working with a required upload PIN', async ({
  page,
}) => {
  const uploaded: FilePage['files'] = [];
  await page.route(filesApi, (route) =>
    route.fulfill({
      json: filePage([...uploaded], { uploadPinRequired: true }),
    }),
  );

  const standard = { name: 'Report.PDF', mimeType: 'text/html', buffer: Buffer.from('%PDF-1.4\n') };
  const restricted = {
    name: 'Drawing.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg></svg>'),
  };
  const putPaths: string[] = [];
  await page.route('https://vercel.com/api/blob/**', async (route) => {
    const request = route.request();
    const headers = request.headers();
    if (request.method() === 'OPTIONS') {
      return route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'PUT',
          'access-control-allow-headers': headers['access-control-request-headers'] ?? '*',
        },
      });
    }
    const pathname = new URL(request.url()).searchParams.get('pathname')!;
    expect(pathname.endsWith('/' + standard.name)).toBe(true);
    expect(request.method()).toBe('PUT');
    expect(headers['x-content-length']).toBe(String(standard.buffer.length));
    expect(headers['x-content-type']).toBe('application/pdf');
    expect(headers['authorization']).toMatch(/^Bearer vercel_blob_client_/);
    expect(headers['authorization']).not.toContain(FIXTURE_BLOB_TOKEN);
    putPaths.push(pathname);
    const url = BLOB_ORIGIN + '/' + pathname;
    const result = {
      pathname,
      url,
      downloadUrl: url + '?download=1',
      name: standard.name,
      uploadedAt: today,
      size: standard.buffer.length,
    };
    uploaded.push(result);
    return route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: { ...result, contentType: 'application/pdf' },
    });
  });

  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Choose files' })).toBeEnabled();
  await page.locator('input[type=file]').setInputFiles([standard, restricted]);
  await expect(
    page.getByText('Files marked Admin PIN will stay in the queue', { exact: false }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Upload standard files' })).toBeVisible();
  await page.getByLabel('Upload PIN', { exact: true }).fill(FIXTURE_UPLOAD_PIN);
  await page.getByLabel('Admin PIN', { exact: true }).fill(FIXTURE_UPLOAD_PIN);
  await page.getByRole('button', { name: 'Start upload' }).click();
  await expect(page.getByText('Uploaded', { exact: true })).toBeVisible();
  await expect(page.getByText('Enter the correct six-digit admin PIN.')).toBeVisible();
  await expect(page.getByRole('button', { name: standard.name, exact: true })).toBeVisible();
  await expect(page.getByLabel('Admin PIN', { exact: true })).toHaveValue('');
  expect(putPaths).toHaveLength(1);
});

test('delete asks for an admin PIN and shows a recoverable error before success', async ({
  page,
}) => {
  const file = sharedFile(1, 'Ticket.pdf', today);
  let deleted = false;
  await page.route(filesApi, (route) => route.fulfill({ json: filePage(deleted ? [] : [file]) }));
  await page.route('**/api/manage', async (route) => {
    const request: ManageRequest = route.request().postDataJSON();
    expect(request).toMatchObject({ action: 'delete', pathname: file.pathname });
    if (request.action === 'delete' && request.adminPin === FIXTURE_ADMIN_PIN) {
      deleted = true;
      return route.fulfill({ json: { ok: true } });
    }
    return route.continue();
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Delete ' + file.name }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete file?' });
  const field = dialog.getByLabel('Admin PIN');
  await expect(field).toBeFocused();
  await field.fill(FIXTURE_UPLOAD_PIN);
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Enter the correct six-digit admin PIN.');
  await expect(field).toBeFocused();
  await field.fill(FIXTURE_ADMIN_PIN);
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('File deleted.')).toBeVisible();
  await expect(page.getByText('No files yet')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Refresh files' })).toBeFocused();
});

test('the local permissions endpoint checks the origin, upload limits, and both PINs', async ({
  request,
  baseURL,
}) => {
  const files = [
    { name: 'ticket.pdf', size: 20_000_001 },
    { name: 'draw.svg', size: 42 },
    { name: 'notes.txt', size: 42 },
  ];
  const data = {
    action: 'upload',
    files,
    uploadPin: FIXTURE_UPLOAD_PIN,
    adminPin: FIXTURE_ADMIN_PIN,
  };
  const crossOrigin = await request.post('/api/manage', { headers: { origin: BLOB_ORIGIN }, data });
  expect(crossOrigin.status()).toBe(400);

  const origin = new URL(baseURL!).origin;
  const tooMany = await request.post('/api/manage', {
    headers: { origin },
    data: { ...data, files: Array(11).fill(files[2]) },
  });
  expect(tooMany.status()).toBe(400);
  const denied = await request.post('/api/manage', {
    headers: { origin },
    data: { ...data, uploadPin: FIXTURE_ADMIN_PIN },
  });
  expect(await denied.json()).toEqual({
    grants: [
      { error: 'sizeInvalid' },
      { error: 'uploadPinInvalid' },
      { error: 'uploadPinInvalid' },
    ],
  });

  const permitted = await request.post('/api/manage', { headers: { origin }, data });
  expect(permitted.ok()).toBe(true);
  expect(permitted.headers()['cache-control']).toBe('no-store');
  const { grants }: { grants: UploadGrant[] } = await permitted.json();
  expect(grants).toMatchObject([
    { error: 'sizeInvalid' },
    {
      contentType: 'application/octet-stream',
      clientToken: expect.stringMatching(/^vercel_blob_client_/),
    },
    { contentType: 'text/plain', clientToken: expect.stringMatching(/^vercel_blob_client_/) },
  ]);
  expect(JSON.stringify(grants)).not.toContain(FIXTURE_BLOB_TOKEN);
});
