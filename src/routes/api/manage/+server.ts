import { isIP } from 'node:net';
import { dev } from '$app/env';
import * as env from '$app/env/private';
import { checkRateLimit } from '@vercel/firewall';
import { nameFromPath } from '#lib/files.ts';
import { authorizeFiles, pinPolicy, validFileRequests, verifyPin } from '#lib/server/access.ts';
import { deleteFile, grantUpload } from '#lib/server/blob.ts';
import { NO_STORE, problem } from '#lib/server/http.ts';
import type { RequestHandler } from './$types';

const MAX_JSON_BYTES = 16_384;

export const POST: RequestHandler = async ({ request, url }) => {
  const contentType = request.headers.get('content-type')?.split(';')[0]?.trim();
  if (request.headers.get('origin') !== url.origin || contentType !== 'application/json') {
    return problem('requestInvalid', 400);
  }

  // Production and built previews require the platform's shared limiter.
  if (!dev) {
    const ip = (
      request.headers.get('x-vercel-forwarded-for') ?? request.headers.get('x-real-ip')
    )?.trim();
    if (
      env.VERCEL !== '1' ||
      process.env.NODE_ENV !== 'production' ||
      url.protocol !== 'https:' ||
      !ip ||
      !isIP(ip)
    ) {
      return problem('configurationUnavailable', 503);
    }
    try {
      const result = await checkRateLimit('printspace-write', {
        headers: { host: url.host, 'x-real-ip': ip, 'x-forwarded-for': ip },
        timeout: 2000,
      });
      if (result.rateLimited) return problem('rateLimited', 429);
      if (result.error) throw new Error('WAF rule unavailable');
    } catch {
      console.error('PrintSpace WAF check failed. Verify the printspace-write rule.');
      return problem('configurationUnavailable', 503);
    }
  }

  const policy = pinPolicy(env);
  const token = env.BLOB_READ_WRITE_TOKEN;
  if (!policy || !token) return problem('configurationUnavailable', 503);

  let input: Record<string, unknown>;
  try {
    if (Number(request.headers.get('content-length')) > MAX_JSON_BYTES) {
      return problem('requestInvalid', 413);
    }
    const raw = await request.text();
    if (Buffer.byteLength(raw) > MAX_JSON_BYTES) return problem('requestInvalid', 413);
    const decoded: unknown = JSON.parse(raw);
    if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded)) {
      return problem('requestInvalid', 400);
    }
    input = decoded as Record<string, unknown>;
  } catch {
    return problem('requestInvalid', 400);
  }

  try {
    if (input.action === 'upload' && validFileRequests(input.files)) {
      const pins = {
        adminPin: typeof input.adminPin === 'string' ? input.adminPin : undefined,
        uploadPin: typeof input.uploadPin === 'string' ? input.uploadPin : undefined,
      };
      const decisions = authorizeFiles(input.files, pins, policy);
      const grants = await Promise.all(
        decisions.map((decision) =>
          'error' in decision ? decision : grantUpload(decision, token),
        ),
      );
      return Response.json({ grants }, { headers: NO_STORE });
    }

    if (
      input.action === 'delete' &&
      typeof input.pathname === 'string' &&
      nameFromPath(input.pathname)
    ) {
      if (!verifyPin(input.adminPin, policy.adminPin)) return problem('adminPinInvalid', 403);
      await deleteFile(token, input.pathname);
      return Response.json({ ok: true }, { headers: NO_STORE });
    }

    return problem('requestInvalid', 400);
  } catch {
    console.error('PrintSpace could not complete a Blob write request.');
    return problem(input.action === 'delete' ? 'deleteFailed' : 'storageUnavailable', 503);
  }
};
