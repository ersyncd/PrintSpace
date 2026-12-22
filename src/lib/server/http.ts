import type { ErrorCode } from '#lib/api.ts';

export const NO_STORE = { 'cache-control': 'no-store' };

export function problem(error: ErrorCode, status: number) {
  return Response.json({ error }, { status, headers: NO_STORE });
}
