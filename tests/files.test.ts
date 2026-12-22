import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFilePages, RequestError } from '../src/lib/api.ts';
import type { FilePage } from '../src/lib/api.ts';
import {
  dayKey,
  fileContentType,
  fileFormat,
  groupFiles,
  nameFromPath,
  previewKind,
  safeFileName,
  withinRetention,
} from '../src/lib/files.ts';
import { sharedFile } from './fixtures.ts';

test('Jakarta midnight and upload time determine the date groups and order', () => {
  const lastNight = sharedFile(1, 'yesterday.pdf', '2026-08-01T16:59:59.999Z');
  const midnight = sharedFile(2, 'midnight.txt', '2026-08-01T17:00:00.000Z');
  const twoAm = sharedFile(3, 'later.png', '2026-08-01T19:00:00.000Z');

  assert.equal(dayKey(lastNight.uploadedAt), '2026-08-01');
  assert.equal(dayKey(midnight.uploadedAt), '2026-08-02');
  assert.deepEqual(groupFiles([lastNight, midnight, twoAm]), [
    { date: '2026-08-02', files: [twoAm, midnight] },
    { date: '2026-08-01', files: [lastNight] },
  ]);
});

test('the file list expires at exactly 30 days from upload', () => {
  const uploadedAt = new Date('2026-07-01T04:42:00.000Z');
  const expiry = Date.parse('2026-07-31T04:42:00.000Z');
  assert.equal(withinRetention(uploadedAt, expiry - 1), true);
  assert.equal(withinRetention(uploadedAt, expiry), false);
  assert.equal(withinRetention(new Date(NaN), expiry), false);
});

test('common formats use the final extension and a canonical MIME type', () => {
  for (const extension of [
    'PDF',
    'DOC',
    'DOCX',
    'XLS',
    'XLSX',
    'PPT',
    'PPTX',
    'JPG',
    'JPEG',
    'PNG',
    'WEBP',
    'TXT',
    'ZIP',
  ]) {
    assert.equal(fileFormat('print.' + extension), extension.toLowerCase());
  }
  assert.equal(fileFormat('print.pdf.svg'), null);
  assert.equal(fileFormat('.pdf'), null);
  assert.equal(fileFormat('print.constructor'), null);
  assert.equal(fileContentType('print.SVG'), 'application/octet-stream');
  assert.equal(fileContentType('print.JPEG'), 'image/jpeg');
  assert.equal(previewKind('notes.TXT'), 'text');
  assert.equal(previewKind('print.PDF'), 'pdf');
  assert.equal(previewKind('print.PNG'), 'image');
  assert.equal(previewKind('files.zip'), null);
});

test('file names preserve readable Unicode and stay inside the app prefix', () => {
  assert.equal(safeFileName('  Re\u0301sume\u0301 #2.PDF '), 'Résumé _2.PDF');
  assert.equal(safeFileName('CON.txt'), '_CON.txt');
  assert.equal(safeFileName('a\u202E/b\\c%.txt'), 'a_b_c_.txt');
  assert.equal(safeFileName(' .. '), null);
  assert.equal(safeFileName('界'.repeat(61)), null);
  const file = sharedFile(1, 'Résumé _2.PDF', '2026-08-02T00:00:00.000Z');
  assert.equal(nameFromPath(file.pathname), file.name);
  assert.equal(nameFromPath(file.pathname + '/other.pdf'), null);
  assert.equal(nameFromPath(file.pathname.replace(file.name, '..')), null);
  assert.equal(nameFromPath(file.pathname.replace(file.name, '%2Fother.pdf')), null);
  assert.equal(nameFromPath(file.pathname.replace('printspace/', 'other/')), null);
});

test('the list follows cursors after empty pages and removes duplicate paths', async () => {
  const file = sharedFile(1, 'print.pdf', '2026-08-02T00:00:00.000Z');
  const next = sharedFile(2, 'image.png', '2026-08-02T00:00:00.000Z');
  const calls: Array<string | null> = [];
  const page = (files: FilePage['files'], cursor: string | null): FilePage => ({
    files,
    cursor,
    writesAvailable: true,
    uploadPinRequired: false,
  });
  const first = 'cursor-1';
  const second = 'cursor-2';
  const pages = new Map([
    [null, page([file], first)],
    [first, page([], second)],
    [second, page([file, next], null)],
  ]);
  const result = await readFilePages(async (cursor) => {
    calls.push(cursor);
    return pages.get(cursor)!;
  });

  assert.deepEqual(calls, [null, first, second]);
  assert.deepEqual(result, {
    files: [file, next],
    writesAvailable: true,
    uploadPinRequired: false,
  });
});

test('a pagination loop or a failed page never returns an incomplete list', async () => {
  const page: FilePage = {
    files: [],
    cursor: 'same',
    writesAvailable: true,
    uploadPinRequired: false,
  };
  await assert.rejects(
    () => readFilePages(async () => page),
    new RequestError('storageUnavailable'),
  );
  await assert.rejects(
    () =>
      readFilePages(async (cursor) => {
        if (cursor) throw new RequestError('storageUnavailable');
        return page;
      }),
    new RequestError('storageUnavailable'),
  );
});
