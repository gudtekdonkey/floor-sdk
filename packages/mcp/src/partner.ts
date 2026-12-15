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

  async get(path: string, query: Record<string, string | number | undefined> = {}): Promise<unknown> {
    if (!this.key) throw new Error("this tool reads the FLOOR Partner API: set FLOOR_API_KEY (ask contact@floor.supply for a key)");
    const q = Object.entries(query).filter(([, v]) => v !== undefined && v !== "");
    const url = `${this.base}${path}${q.length ? `?${new URLSearchParams(q.map(([k, v]) => [k, String(v)]))}` : ""}`;
    const r = await fetch(url, { headers: { Authorization: `Bearer ${this.key}`, accept: "application/json" } });
    const text = await r.text();
    if (!r.ok) throw new Error(`Partner API ${r.status} on ${path}${r.status === 429 ? ` (retry after ${r.headers.get("retry-after") ?? "?"} s)` : ""}: ${text.slice(0, 300)}`);
    return JSON.parse(text);
  }
}
