import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_FILE_BYTES, MAX_FILES } from '../src/lib/files.ts';
import {
  authorizeFiles,
  pinPolicy,
  validFileRequests,
  verifyPin,
} from '../src/lib/server/access.ts';
import { FIXTURE_ADMIN_PIN, FIXTURE_UPLOAD_PIN } from './fixtures.ts';

const environment = { ADMIN_PIN: FIXTURE_ADMIN_PIN };
const standard = { name: 'print.PDF', size: MAX_FILE_BYTES };
const other = { name: 'design.svg', size: 25 };

test('admin PIN is six ASCII digits and the optional upload PIN must be different', () => {
  assert.equal(pinPolicy({}), null);
  assert.equal(pinPolicy({ ADMIN_PIN: 'abc' }), null);
  assert.equal(pinPolicy({ ...environment, UPLOAD_PIN_REQUIRED: 'maybe' }), null);
  assert.equal(pinPolicy({ ...environment, UPLOAD_PIN_REQUIRED: 'true' }), null);
  assert.equal(
    pinPolicy({ ...environment, UPLOAD_PIN_REQUIRED: 'true', UPLOAD_PIN: FIXTURE_ADMIN_PIN }),
    null,
  );
  assert.deepEqual(pinPolicy({ ...environment, UPLOAD_PIN_REQUIRED: 'false' }), {
    adminPin: FIXTURE_ADMIN_PIN,
    uploadPin: null,
  });
  assert.equal(verifyPin(FIXTURE_ADMIN_PIN, FIXTURE_ADMIN_PIN), true);
  assert.equal(verifyPin(Number(FIXTURE_ADMIN_PIN), FIXTURE_ADMIN_PIN), false);
  assert.equal(verifyPin(FIXTURE_UPLOAD_PIN, FIXTURE_ADMIN_PIN), false);
  assert.equal(verifyPin(FIXTURE_ADMIN_PIN + '\n', FIXTURE_ADMIN_PIN), false);
});

test('incorrect admin PIN denies only restricted files in a public batch', () => {
  const policy = pinPolicy(environment)!;
  assert.deepEqual(authorizeFiles([standard, other], { adminPin: FIXTURE_UPLOAD_PIN }, policy), [
    { ...standard, contentType: 'application/pdf' },
    { error: 'adminPinInvalid' },
  ]);
  assert.deepEqual(authorizeFiles([other], { adminPin: FIXTURE_ADMIN_PIN }, policy), [
    { ...other, contentType: 'application/octet-stream' },
  ]);
});

test('enabled upload PIN applies to every file, including admin uploads', () => {
  const policy = pinPolicy({
    ...environment,
    UPLOAD_PIN_REQUIRED: 'true',
    UPLOAD_PIN: FIXTURE_UPLOAD_PIN,
  })!;
  assert.deepEqual(authorizeFiles([standard, other], { adminPin: FIXTURE_ADMIN_PIN }, policy), [
    { error: 'uploadPinInvalid' },
    { error: 'uploadPinInvalid' },
  ]);
  assert.deepEqual(authorizeFiles([standard, other], { uploadPin: FIXTURE_UPLOAD_PIN }, policy), [
    { ...standard, contentType: 'application/pdf' },
    { error: 'adminPinInvalid' },
  ]);
  assert.deepEqual(
    authorizeFiles([other], { uploadPin: FIXTURE_UPLOAD_PIN, adminPin: FIXTURE_ADMIN_PIN }, policy),
    [{ ...other, contentType: 'application/octet-stream' }],
  );
});

test('server validates count, file names, and exact size boundaries', () => {
  const policy = pinPolicy(environment)!;
  assert.equal(validFileRequests(Array(MAX_FILES).fill(standard)), true);
  assert.equal(validFileRequests(Array(MAX_FILES + 1).fill(standard)), false);
  assert.equal(validFileRequests([]), false);
  assert.equal(validFileRequests([{ name: 'print.pdf', size: '12' }]), false);

  const sizes = [0, -1, 1.5, Infinity, MAX_FILE_BYTES + 1];
  for (const size of sizes) {
    assert.deepEqual(authorizeFiles([{ ...standard, size }], {}, policy), [
      { error: 'sizeInvalid' },
    ]);
  }
  assert.deepEqual(authorizeFiles([{ name: '...', size: 20 }], {}, policy), [
    { error: 'nameInvalid' },
  ]);
  assert.deepEqual(authorizeFiles([standard], {}, policy), [
    { ...standard, contentType: 'application/pdf' },
  ]);
});
