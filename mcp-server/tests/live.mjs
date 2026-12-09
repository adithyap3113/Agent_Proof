import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
const [sid, url, failed] = process.argv.slice(2);
for (const mode of ["stdio", "http"]) {
  const client = new Client({ name: "agentproof-smoke", version: "1" });
  const transport =
    mode === "stdio"
      ? new StdioClientTransport({
          command: process.execPath,
          args: ["dist/index.js"],
          env: { ...process.env },
        })
      : new StreamableHTTPClientTransport(new URL("http://127.0.0.1:3100/mcp"));
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    if (tools.length !== 4) throw Error("Expected four tools");
    for (const [name, args] of [
      ["list_suites", {}],
      ["run_eval", { suite_id: Number(sid), agent_url: url }],
      ["get_report", { run_id: Number(failed), format: "markdown" }],
      ["list_failures", { run_id: Number(failed) }],
    ]) {
      const r = await client.callTool({ name, arguments: args });
      if (r.isError) throw Error(r.content[0].text);
      const t = r.content[0].text;
      if (name === "list_suites" && JSON.parse(t).length < 2)
        throw Error("missing suites");
      if (name === "run_eval" && JSON.parse(t).pass_rate !== 1) throw Error(t);
      if (name === "get_report" && !t.includes("Gate: FAIL"))
        throw Error("missing gate");
      if (name === "list_failures" && JSON.parse(t).length !== 16)
        throw Error("missing traces");
      console.log(mode, name, "OK");
    }
  } finally {
    await client.close();
    console.log(mode, "client closed");
  }
}
process.exit(0);
