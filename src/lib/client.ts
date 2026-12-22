import { isErrorCode, RequestError, readFilePages } from './api';
import type { ErrorCode, FilePage, ManageRequest } from './api';

async function readJson<T>(response: Response, fallback: ErrorCode): Promise<T> {
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    if (response.status === 429) throw new RequestError('rateLimited');
    throw new RequestError(isErrorCode(data?.error) ? data.error : fallback);
  }
  return data;
}

export function listFiles(fresh: boolean) {
  return readFilePages(async (cursor) => {
    const query = new URLSearchParams();
    if (fresh) query.set('fresh', '1');
    if (cursor !== null) query.set('cursor', cursor);
    const url = query.size ? `/api/files?${query}` : '/api/files';
    return readJson<FilePage>(await fetch(url), 'storageUnavailable');
  });
}

export async function manageFiles<T>(input: ManageRequest): Promise<T> {
  const response = await fetch('/api/manage', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });

  return readJson<T>(response, input.action === 'delete' ? 'deleteFailed' : 'storageUnavailable');
}
