import { defineEnvVars } from '@sveltejs/kit/env';

const optional = { schema: (value: string | undefined) => value };

export const variables = defineEnvVars({
  BLOB_READ_WRITE_TOKEN: optional,
  ADMIN_PIN: optional,
  UPLOAD_PIN_REQUIRED: optional,
  UPLOAD_PIN: optional,
  VERCEL: optional,
});
