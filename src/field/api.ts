// CON-6P — the one way to the server: the field lane, with the secret in
// "Authorization: FieldLink <secret>" and nowhere else (AM-542 B 1; CON-T2 5a).
// No cookie goes along (credentials omit), no Referer, nothing cached, no
// redirect followed. An answer is one of five kinds; nothing is thrown, and
// nothing here writes to the console.

export const TIMEOUT_MS = 30_000;

export type Answer =
  | { kind: 'ok'; status: number; body: any }
  | { kind: 'refused'; status: number; body: any }
  | { kind: 'gone' }
  | { kind: 'tooMany' }
  | { kind: 'offline' };

export type Caller = (method: 'GET' | 'POST', path: string, body?: unknown) => Promise<Answer>;

export function callerFor(secret: string): Caller {
  return async (method, path, body) => {
    if (!path.startsWith('/api/field/')) return { kind: 'offline' };
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
    try {
      const headers: Record<string, string> = { Accept: 'application/json', Authorization: `FieldLink ${secret}` };
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      const response = await fetch(path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
        signal: abort.signal,
      });
      const status = response.status;
      if (status === 404) return { kind: 'gone' };
      if (status === 429) return { kind: 'tooMany' };
      if (status >= 500) return { kind: 'offline' };
      let parsed: unknown;
      try {
        parsed = JSON.parse(await response.text());
      } catch {
        return { kind: 'offline' };
      }
      if (status >= 200 && status < 300) return { kind: 'ok', status, body: parsed };
      if (status === 400 || status === 409) return { kind: 'refused', status, body: parsed };
      return { kind: 'offline' };
    } catch {
      return { kind: 'offline' };
    } finally {
      clearTimeout(timer);
    }
  };
}
