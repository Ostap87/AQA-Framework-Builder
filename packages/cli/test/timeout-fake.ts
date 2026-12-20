/**
 * A fetch whose first `hangs` calls never answer: they reject only when the caller's signal aborts, as a stalled server
 * would behave under `AbortSignal.timeout` (security review RN3-2). Later calls get `answer()`.
 */
export function hangOnce(answer: () => Response, hangs = 1): typeof fetch & { calls: number } {
  const fake = (async (_input: string | URL | Request, init?: RequestInit) => {
    fake.calls++;
    if (fake.calls > hangs) return answer();
    const signal = init?.signal;
    return new Promise<Response>((_resolve, reject) => {
      if (signal === undefined || signal === null) return;
      if (signal.aborted) reject(signal.reason);
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
  }) as typeof fetch & { calls: number };
  fake.calls = 0;
  return fake;
}
