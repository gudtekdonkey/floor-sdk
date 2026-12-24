// The FLOOR Partner API (https://floor.supply/api/v1): read-only, needs a key (FLOOR_API_KEY).

export class PartnerApi {
  readonly base: string;
  private readonly key: string | null;

  constructor(base: string, key: string | null) {
    this.base = base;
    this.key = key;
  }

  get enabled(): boolean {
    return this.key !== null;
  }

  /** Throws the missing-key error when no key is set. */
  requireKey(): void {
    if (!this.key) throw new Error("this tool reads the FLOOR Partner API, which needs a key: set FLOOR_API_KEY. On-chain reads, quotes and trades work without one");
  }

  async get(path: string, query: Record<string, string | number | undefined> = {}): Promise<unknown> {
    this.requireKey();
    const q = Object.entries(query).filter(([, v]) => v !== undefined && v !== "");
    const url = `${this.base}${path}${q.length ? `?${new URLSearchParams(q.map(([k, v]) => [k, String(v)]))}` : ""}`;
    let r: Response;
    let text: string;
    try {
      r = await fetch(url, { headers: { Authorization: `Bearer ${this.key}`, accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
      text = await r.text();
    } catch {
      throw new Error(`the Partner API did not answer [${path}]`);
    }
    if (!r.ok) {
      // Errors answer { error: { code, message }, meta: { requestId } }.
      let why = text.slice(0, 300);
      try {
        const e = (JSON.parse(text) as { error?: { code?: string; message?: string } }).error;
        if (e?.code) why = `${e.code}: ${e.message ?? ""}`;
      } catch {
        // not JSON: keep the text
      }
      const retry = r.headers.get("retry-after");
      throw new Error(`Partner API ${r.status} ${why}${retry ? ` (retry after ${retry} s)` : ""} [${path}]`);
    }
    return JSON.parse(text, markCreatorText);
  }
}

/** Put what a launch's creator wrote (name, symbol, description, links, pictures) under a name that says so. */
function markCreatorText(_key: string, v: unknown): unknown {
  if (v === null || typeof v !== "object" || !("launchId" in v) || !("symbol" in v)) return v;
  const { name, symbol, info, ...rest } = v as Record<string, unknown>;
  return { ...rest, untrustedCreatorText: { name, symbol, ...(info as object | null) } };
}
