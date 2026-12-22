export const TEXT_PREVIEW_BYTES = 256 * 1024;

export async function readPreviewBytes(
  url: string,
  expectedType: string,
  limit: number,
  signal: AbortSignal,
) {
  const response = await fetch(url, {
    headers: { range: `bytes=0-${limit - 1}` },
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal,
  });

  const type = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
  if (!response.ok || type !== expectedType || !response.body) {
    await response.body?.cancel();
    throw new Error('Preview content unavailable');
  }

  const bytes = new Uint8Array(limit);
  let length = 0;
  const reader = response.body.getReader();
  try {
    while (length < limit) {
      const { value, done } = await reader.read();
      if (done) break;
      const chunk = value.subarray(0, limit - length);
      bytes.set(chunk, length);
      length += chunk.length;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }

  return bytes.subarray(0, length);
}

export function decodeText(bytes: Uint8Array) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  return new TextDecoder().decode(bytes);
}
