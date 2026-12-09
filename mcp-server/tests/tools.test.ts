import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { makeServer } from "../src/tools.js";

let client: Client;
const fetcher = vi.fn();
const json = (v: unknown, status = 200) => Response.json(v, { status });
beforeEach(async () => {
  vi.stubGlobal("fetch", fetcher.mockReset());
  client = new Client({ name: "test", version: "1" });
  const [left, right] = InMemoryTransport.createLinkedPair();
  await makeServer().connect(right);
  await client.connect(left);
});
afterEach(async () => {
  await client.close();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
async function call(name: string, args: Record<string, unknown> = {}) {
  const reply = await client.callTool({ name, arguments: args });
  return {
    error: reply.isError,
    text: (reply.content as { text: string }[])[0].text,
  };
}
it("lists suites", async () => {
  fetcher.mockResolvedValue(json([{ id: 7 }]));
  expect((await call("list_suites")).text).toContain('"id":7');
});
it("reads markdown", async () => {
  fetcher.mockResolvedValue(new Response("# report"));
  expect((await call("get_report", { run_id: 1 })).text).toBe("# report");
});
it("collects each failures page", async () => {
  fetcher
    .mockResolvedValueOnce(json(Array(100).fill({ passed: false })))
    .mockResolvedValueOnce(json([]));
  expect(
    JSON.parse((await call("list_failures", { run_id: 1 })).text),
  ).toHaveLength(100);
  expect(fetcher).toHaveBeenCalledTimes(2);
});
it("waits for a run", async () => {
  fetcher
    .mockResolvedValueOnce(json({ id: 1, status: "queued" }))
    .mockResolvedValueOnce(
      json({
        id: 1,
        status: "completed",
        metrics_json: { pass_rate: 1, gate_passed: true },
      }),
    );
  expect(
    JSON.parse(
      (
        await call("run_eval", {
          suite_id: 1,
          agent_url: "http://localhost/agent",
        })
      ).text,
    ).gate_passed,
  ).toBe(true);
});
it("reports missing IDs", async () => {
  fetcher.mockResolvedValue(json({ error: "missing" }, 404));
  expect((await call("get_report", { run_id: 9 })).text).toContain("404");
});
it("reports network errors with cause and target URL", async () => {
  const err = Object.assign(new TypeError("fetch failed"), {
    cause: { code: "ECONNREFUSED" },
  });
  fetcher.mockRejectedValue(err);
  const res = await call("list_suites");
  expect(res.error).toBe(true);
  expect(res.text).toContain("Runner unreachable");
  expect(res.text).toContain("ECONNREFUSED");
});
it("omits Content-Type header on GET requests", async () => {
  fetcher.mockResolvedValue(json([]));
  await call("list_suites");
  const init = fetcher.mock.calls[0]?.[1] as RequestInit | undefined;
  expect(init?.headers).toBeUndefined();
});
it("enforces a deadline", async () => {
  vi.stubEnv("MCP_TIMEOUT_MS", "5");
  fetcher.mockImplementation(() =>
    Promise.resolve(json({ id: 1, status: "queued" })),
  );
  expect(
    (
      await call("run_eval", {
        suite_id: 1,
        agent_url: "http://localhost/agent",
      })
    ).text,
  ).toContain("Timed out");
});
it("compares two runs via get_run_comparison", async () => {
  fetcher.mockResolvedValue(
    json({ baseline_id: 1, run_id: 2, regressed: ["c1"], gate_passed: false }),
  );
  const res = await call("get_run_comparison", { baseline_id: 1, run_id: 2 });
  expect(JSON.parse(res.text).regressed).toEqual(["c1"]);
});
it("cancels a run via cancel_run", async () => {
  fetcher.mockResolvedValue(json({ id: 5, status: "cancelled" }));
  const res = await call("cancel_run", { run_id: 5 });
  expect(JSON.parse(res.text).status).toBe("cancelled");
});
