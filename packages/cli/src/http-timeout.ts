/** The longest one HTTP request may take, its body included (plan 9i, security review RN3-2). */
export const REQUEST_TIMEOUT_MS = 30_000;

/**
 * One GET whose timeout also covers the body, which is read only for a 2xx answer. A timeout rejects like a network
 * error (`TimeoutError`), so the callers' retry loops retry it.
 */
export async function fetchWithTimeout(
  doFetch: typeof fetch,
  url: string,
  headers: Record<string, string>,
  timeoutMs: number,
  redirect?: 'error',
): Promise<{ response: Response; text?: string }> {
  const response = await doFetch(url, { headers, signal: AbortSignal.timeout(timeoutMs), ...(redirect === undefined ? {} : { redirect }) });
  return response.ok ? { response, text: await response.text() } : { response };
}

/**
 * One GET of a binary body with the same timeout; the body is read as a stream and stops at `maxBytes`, whatever the
 * server announces (plan 10i: a NuGet package). Redirects are refused, so only the host of `url` is ever asked.
 */
export async function fetchBytesWithTimeout(
  doFetch: typeof fetch,
  url: string,
  headers: Record<string, string>,
  timeoutMs: number,
  maxBytes: number,
): Promise<{ response: Response; bytes?: Uint8Array }> {
  const response = await doFetch(url, { headers, signal: AbortSignal.timeout(timeoutMs), redirect: 'error' });
  if (!response.ok) return { response };
  const tooLarge = (): ResponseTooLargeError => new ResponseTooLargeError(url, maxBytes);
  if (Number(response.headers.get('content-length') ?? 0) > maxBytes) {
    await response.body?.cancel();
    throw tooLarge();
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body?.getReader();
  while (reader !== undefined) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }
  return { response, bytes: Buffer.concat(chunks) };
}

/** A body longer than the caller reads; never retried. */
export class ResponseTooLargeError extends Error {
  constructor(url: string, maxBytes: number) {
    super(`GET ${url}: the body is larger than ${maxBytes} bytes`);
    this.name = 'ResponseTooLargeError';
  }
}
