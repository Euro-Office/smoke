/**
 * Raw Chrome DevTools Protocol over Node's built-in WebSocket. The desktop
 * app's CEF (Chrome 109) lists its pages under /json/list only, so
 * Playwright's connectOverCDP can't attach (ws 1006).
 */

export interface PageTarget {
  id: string;
  type: string;
  url: string;
  webSocketDebuggerUrl: string;
}

export const listPages = async (port: number): Promise<PageTarget[]> =>
  (
    (await (
      await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(5_000) })
    ).json()) as PageTarget[]
  ).filter((t) => t.type === 'page');

export class Page {
  private ws!: WebSocket;
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();

  static async connect(target: PageTarget): Promise<Page> {
    const page = new Page();
    page.ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      page.ws.onopen = resolve;
      page.ws.onerror = () => reject(new Error(`CDP connect to ${target.url} failed`));
      setTimeout(() => reject(new Error(`CDP connect to ${target.url} timed out`)), 10_000);
    });
    page.ws.onmessage = (event) => {
      const msg = JSON.parse(String(event.data));
      const call = page.pending.get(msg.id);
      if (!call) return; // an event, none subscribed
      page.pending.delete(msg.id);
      if (msg.error) call.reject(new Error(`${msg.error.message} (${msg.error.code})`));
      else call.resolve(msg.result);
    };
    page.ws.onclose = () => {
      for (const call of page.pending.values()) call.reject(new Error('CDP connection closed'));
      page.pending.clear();
    };
    return page;
  }

  /** A page blocked by a modal dialog never answers: give up after timeout ms. */
  send(method: string, params: object = {}, timeout = 15_000): Promise<any> {
    const id = this.nextId++;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} got no answer within ${timeout} ms`));
      }, timeout);
      this.pending.set(id, {
        resolve: (v) => (clearTimeout(timer), resolve(v)),
        reject: (e) => (clearTimeout(timer), reject(e)),
      });
    });
  }

  /** Evaluates in the page and returns the value; throws on an exception. */
  async evaluate<T = unknown>(expression: string): Promise<T> {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value as T;
  }

  async screenshot(): Promise<Buffer> {
    return Buffer.from((await this.send('Page.captureScreenshot', { format: 'png' })).data, 'base64');
  }

  close(): void {
    this.ws.close();
  }
}
