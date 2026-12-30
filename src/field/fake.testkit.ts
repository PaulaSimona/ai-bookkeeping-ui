// CON-6P — test kit only (never imported by the page): a stand-in for the
// server behind window.fetch. It records every request as the page sent it.

export type Call = {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | null;
  init: RequestInit;
};

export type Reply = { status: number; body?: unknown; raw?: string } | 'network' | 'hang';
type Responder = Reply | ((call: Call) => Reply);
type Route = { method: string; match: (path: string) => boolean; reply: Responder; once: boolean };
type Hold = { method: string; match: (path: string) => boolean; resolve?: (r: Reply) => void; call?: Call };

const matcher = (path: string | RegExp | ((p: string) => boolean)) =>
  typeof path === 'string' ? (p: string) => p === path : path instanceof RegExp ? (p: string) => path.test(p) : path;

export class FakeServer {
  calls: Call[] = [];
  private routes: Route[] = [];
  private holds: Hold[] = [];

  /** The answer for METHOD path; the last matching route that is not used up wins. */
  on(method: string, path: string | RegExp | ((p: string) => boolean), reply: Responder, once = false): this {
    this.routes.push({ method, match: matcher(path), reply, once });
    return this;
  }

  /** The next matching request waits until `release` is called. */
  hold(method: string, path: string | RegExp | ((p: string) => boolean)) {
    const h: Hold = { method, match: matcher(path) };
    this.holds.push(h);
    return {
      get call() {
        return h.call;
      },
      get waiting() {
        return h.resolve !== undefined;
      },
      release: (reply?: Reply) => {
        if (!h.resolve) throw new Error('hold: nothing waiting');
        const r = h.resolve;
        h.resolve = undefined;
        r(reply ?? { status: -1 });
      },
    };
  }

  private answer(call: Call, path: string): Reply {
    for (let i = this.routes.length - 1; i >= 0; i--) {
      const r = this.routes[i];
      if (r.method === call.method && r.match(path)) {
        if (r.once) this.routes.splice(i, 1);
        return typeof r.reply === 'function' ? r.reply(call) : r.reply;
      }
    }
    return { status: 404, body: { code: 'link_not_found' } };
  }

  fetch = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = String(input);
    const headers: Record<string, string> = {};
    new Headers(init.headers).forEach((v, k) => (headers[k] = v));
    const call: Call = {
      url,
      method: (init.method ?? 'GET').toUpperCase(),
      headers,
      body: typeof init.body === 'string' ? init.body : init.body == null ? null : '[not a string]',
      init,
    };
    this.calls.push(call);
    const path = new URL(url, 'https://www.ai-bookkeeping.ai').pathname;
    const hold = this.holds.find((h) => !h.call && h.method === call.method && h.match(path));
    let reply: Reply;
    if (hold) {
      hold.call = call;
      reply = await new Promise<Reply>((resolve) => (hold.resolve = resolve));
      if (typeof reply === 'object' && reply.status === -1) reply = this.answer(call, path);
    } else {
      reply = this.answer(call, path);
    }
    if (reply === 'network') throw new TypeError('Failed to fetch');
    if (reply === 'hang') {
      return new Promise<Response>((_, reject) => {
        const signal = init.signal;
        if (signal) signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      });
    }
    const text = reply.raw ?? (reply.body === undefined ? '' : JSON.stringify(reply.body));
    return new Response(text, { status: reply.status, headers: { 'Content-Type': 'application/json' } });
  };

  paths(): string[] {
    return this.calls.map((c) => `${c.method} ${new URL(c.url, 'https://www.ai-bookkeeping.ai').pathname}`);
  }
}
