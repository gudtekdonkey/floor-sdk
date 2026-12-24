// What the server remembers between two calls, in memory only: the previews that wait for a confirm, and the sends
// whose end was not seen. Together they keep one approved trade from being sent twice, whatever the agent does.

import { randomUUID } from "node:crypto";

/** How long a preview can be confirmed. */
export const PREVIEW_MS = 5 * 60_000;

interface Preview {
  kind: string;
  at: number;
  what: unknown;
  /** Set once confirmed: the one send this preview is good for. */
  result?: Promise<object>;
}

interface OpenSend {
  ids: string[];
  /** Whether the chain has settled it (landed, failed, or can no longer land). Null while it is being sent. */
  settled: (() => Promise<boolean>) | null;
}

/** Run `f`, and give up at `by` with `message`. */
export async function inTime<T>(by: number, message: string, f: () => Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_r, no) => {
    timer = setTimeout(() => no(new Error(message)), Math.max(0, by - Date.now()));
  });
  return Promise.race([f(), late]).finally(() => clearTimeout(timer));
}
export const TOO_SLOW = "the RPC is too slow, so nothing was sent: ask for a new preview, or set your own RPC (FLOOR_RPC_<CHAIN>)";

export class Trades {
  private readonly previews = new Map<string, Preview>();
  private readonly open = new Map<string, OpenSend>();

  /** Remember what a preview showed; answers its id. */
  add(kind: string, what: unknown): string {
    for (const [id, p] of this.previews) if (!p.result && Date.now() - p.at > PREVIEW_MS) this.previews.delete(id);
    const id = randomUUID().slice(0, 8);
    this.previews.set(id, { kind, at: Date.now(), what });
    return id;
  }

  /**
   * Send what a preview showed, once. `differs` names an argument of the confirm call that is not the preview's. A
   * second confirm with the same id sends nothing: it answers what became of the first.
   */
  async confirm<T>(kind: string, id: string | undefined, differs: (what: T) => string | null, send: (what: T) => Promise<object>): Promise<object> {
    if (!id) throw new Error(`confirm: true needs a previewId. Call ${kind} without confirm first, show the preview to the user, and pass its previewId once they agree. Nothing was sent`);
    const p = this.previews.get(id);
    if (!p || p.kind !== kind || (!p.result && Date.now() - p.at > PREVIEW_MS)) throw new Error(`no ${kind} preview ${id} waits for a confirm (a preview lasts 5 minutes). Nothing was sent: ask for a new preview`);
    const other = differs(p.what as T);
    if (other) throw new Error(`${other} is not what preview ${id} showed. Nothing was sent: ask for a new preview`);
    if (p.result) {
      const first = await p.result.catch((e: Error) => {
        throw new Error(`preview ${id} was already used, and that send ended in: ${e.message}. Nothing new was sent`);
      });
      return { ...first, note: `preview ${id} was already used: this is what became of that one send, and nothing new was sent` };
    }
    p.result = send(p.what as T);
    return p.result;
  }

  /** Throw while an earlier send under this key can still land. */
  async refuseOpen(key: string): Promise<void> {
    const o = this.open.get(key);
    if (!o) return;
    if (o.settled && (await o.settled().catch(() => false))) {
      this.open.delete(key);
      return;
    }
    throw new Error(o.settled
      ? `an earlier trade like this one was sent and its end was not seen: ${o.ids.join(", ")}. Do not send it again: check floor_tx_status. A new one is refused until the chain shows that it landed or that it no longer can`
      : "a trade like this one is being sent right now: wait for its answer. Nothing new was sent");
  }

  /** Run one send under a key; `unsure` reads from its answer what the chain has not settled yet. */
  async track<R extends object>(key: string, send: () => Promise<R>, unsure: (r: R) => OpenSend | null): Promise<R> {
    while (this.open.has(key)) await this.refuseOpen(key);
    this.open.set(key, { ids: [], settled: null });
    try {
      const r = await send();
      const o = unsure(r);
      if (o) this.open.set(key, o);
      else this.open.delete(key);
      return r;
    } catch (e) {
      this.open.delete(key); // refused before it was sent, or failed on chain
      throw e;
    }
  }
}
