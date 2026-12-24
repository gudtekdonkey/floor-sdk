// Starts the server over stdio, lists its tools and calls the ones given: npm run smoke -- '[["floor_chains",{}]]'
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
const t = new StdioClientTransport({ command: "node", args: [process.env.FLOOR_MCP_ENTRY ?? "src/index.ts"], env: { ...process.env, FLOOR_TRADING: process.env.FLOOR_TRADING ?? "unsigned" } as Record<string, string> });
const c = new Client({ name: "smoke", version: "0" });
await c.connect(t);
console.log((await c.listTools()).tools.map((x) => x.name).join(" "));
const call = async (name: string, args: Record<string, unknown> = {}) => {
  const r = await c.callTool({ name, arguments: args });
  console.log(`--- ${name} ${JSON.stringify(args)}${r.isError ? " [ERROR]" : ""}\n${(r.content as { text: string }[])[0].text.slice(0, 1800)}`);
};
for (const [n, a] of JSON.parse(process.argv[2] ?? "[]")) await call(n, a);
await c.close();
