import { defineConfig } from '@playwright/test';
import { FIXTURE_ADMIN_PIN, FIXTURE_BLOB_TOKEN, FIXTURE_UPLOAD_PIN } from './tests/fixtures.ts';

const baseURL = 'http://127.0.0.1:4175';

export default defineConfig({
  testDir: './tests/e2e',
  reporter: 'list',
  use: { baseURL, browserName: 'chromium', channel: 'chromium' },
  webServer: {
    command: 'pnpm dev --host 127.0.0.1 --port 4175 --strictPort',
    url: baseURL,
    reuseExistingServer: false,
    env: {
      ADMIN_PIN: FIXTURE_ADMIN_PIN,
      BLOB_READ_WRITE_TOKEN: FIXTURE_BLOB_TOKEN,
      UPLOAD_PIN_REQUIRED: 'true',
      UPLOAD_PIN: FIXTURE_UPLOAD_PIN,
      VERCEL_BLOB_API_URL: baseURL + '/mock-blob',
    },
  },
});
