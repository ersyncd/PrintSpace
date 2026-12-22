import * as env from '$app/env/private';
import { pinPolicy } from '#lib/server/access.ts';
import { listFilePage } from '#lib/server/blob.ts';
import { NO_STORE, problem } from '#lib/server/http.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
  const token = env.BLOB_READ_WRITE_TOKEN;
  if (!token) return problem('configurationUnavailable', 503);

  const cursor = url.searchParams.get('cursor') ?? undefined;
  if (cursor !== undefined && (!cursor || cursor.length > 2048)) {
    return problem('requestInvalid', 400);
  }

  try {
    const page = await listFilePage(token, cursor);
    const policy = pinPolicy(env);
    return Response.json(
      { ...page, writesAvailable: !!policy, uploadPinRequired: !!policy?.uploadPin },
      {
        headers:
          url.searchParams.get('fresh') === '1'
            ? NO_STORE
            : {
                'cache-control': 'public, max-age=0, must-revalidate',
                'vercel-cdn-cache-control': 'public, s-maxage=15',
              },
      },
    );
  } catch {
    console.error('PrintSpace could not read the Blob list.');
    return problem('storageUnavailable', 503);
  }
};
