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
): Promise<{ response: Response; text?: string }> {
  const response = await doFetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
  return response.ok ? { response, text: await response.text() } : { response };
}
