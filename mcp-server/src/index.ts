import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js";
import { makeServer } from "./tools.js";

if (process.argv.includes("--http")) {
  const host = process.env.MCP_HOST ?? "127.0.0.1";
  const portIndex = process.argv.indexOf("--port");
  let rawPort: string | undefined;
  if (portIndex >= 0) {
    rawPort = process.argv[portIndex + 1];
    if (!rawPort || rawPort.startsWith("-")) {
      console.error("Invalid --port argument: missing port number");
      process.exit(1);
    }
  } else {
    rawPort = process.env.MCP_PORT ?? "3100";
  }
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error(`Invalid port number: ${rawPort}`);
    process.exit(1);
  }
  const app = createMcpExpressApp({ host });
  app.get("/health", (_, res) => {
    res.json({ status: "ok" });
  });
  app.post("/mcp", async (req, res) => {
    const server = makeServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });
    res.on("close", () => {
      void server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch {
      if (!res.headersSent)
        res
          .status(500)
          .json({
            jsonrpc: "2.0",
            id: null,
            error: { code: -32603, message: "MCP request failed" },
          });
    }
  });
  app.all("/mcp", (_, res) => {
    res.sendStatus(405);
  });
  app.listen(port, host);
} else {
  await makeServer().connect(new StdioServerTransport());
}
