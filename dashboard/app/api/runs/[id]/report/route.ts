import { NextRequest, NextResponse } from "next/server";
import { authHeaders, isDemoMode, run, runnerBase, trials, type Run, type Trial } from "../../../../../lib/api";

function escapeHtml(s: string) {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderHtmlReport(data: { run: Run; results: Trial[] }) {
  const { run, results } = data;
  const m = run.metrics_json ?? {};
  const rows = results
    .map(
      (r) => `<tr>
        <td><code>${escapeHtml(r.case_id)}</code></td>
        <td>${r.trial}</td>
        <td><span class="badge ${r.passed ? "pass" : "fail"}">${r.passed ? "PASS" : "FAIL"}</span></td>
        <td>${r.latency_ms.toFixed(1)} ms</td>
        <td>${escapeHtml(r.error ?? r.output)}</td>
      </tr>`,
    )
    .join("");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>AgentProof Run ${run.id} Report</title>
<style>
  body { font-family: system-ui, sans-serif; background: #09090b; color: #f4f4f5; margin: 2rem auto; max-width: 960px; padding: 0 1rem; }
  h1 { font-size: 1.5rem; margin-bottom: 0.25rem; }
  .meta { color: #a1a1aa; font-size: 0.875rem; margin-bottom: 1.5rem; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 1rem; margin-bottom: 1.5rem; }
  .card { background: #111114; border: 1px solid #27272a; border-radius: 0.75rem; padding: 1rem; }
  .label { color: #a1a1aa; font-size: 0.75rem; }
  .val { font-size: 1.35rem; font-weight: 600; margin-top: 0.25rem; }
  table { width: 100%; border-collapse: collapse; background: #111114; border: 1px solid #27272a; }
  th, td { padding: 0.6rem 0.75rem; text-align: left; border-bottom: 1px solid #27272a; font-size: 0.875rem; }
  th { color: #a1a1aa; font-size: 0.75rem; text-transform: uppercase; }
  .badge { padding: 0.15rem 0.5rem; border-radius: 999px; font-size: 0.75rem; font-weight: 600; }
  .pass { background: rgba(16,185,129,0.14); color: #34d399; }
  .fail { background: rgba(239,68,68,0.14); color: #f87171; }
</style>
</head>
<body>
  <h1>AgentProof Run #${run.id}</h1>
  <div class="meta">Status: ${escapeHtml(run.status)} · Agent: ${escapeHtml(run.agent_url)}</div>
  <div class="grid">
    <div class="card"><div class="label">Pass rate</div><div class="val">${m.pass_rate !== undefined ? (m.pass_rate * 100).toFixed(1) + "%" : "—"}</div></div>
    <div class="card"><div class="label">Gate</div><div class="val">${m.gate_passed === undefined ? "Pending" : m.gate_passed ? "PASS" : "FAIL"}</div></div>
    <div class="card"><div class="label">P95 latency</div><div class="val">${m.p95_latency_ms != null ? m.p95_latency_ms.toFixed(1) + " ms" : "—"}</div></div>
    <div class="card"><div class="label">Total tokens</div><div class="val">${m.total_tokens ?? "—"}</div></div>
  </div>
  <table>
    <thead><tr><th>Case</th><th>Trial</th><th>Outcome</th><th>Latency</th><th>Output / Error</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
</body>
</html>`;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const format = req.nextUrl.searchParams.get("format") ?? "json";
  const runnerFmt = format === "markdown" ? "markdown" : "json";
  try {
    if (isDemoMode()) {
      const runRow = await run(Number(id));
      const results = await trials(Number(id));
      if (format === "markdown") {
        const m = runRow.metrics_json ?? {};
        const lines = [
          `# AgentProof run ${runRow.id}`,
          `Status: ${runRow.status}`,
          `Pass rate: ${m.pass_rate !== undefined ? (m.pass_rate * 100).toFixed(1) + "%" : "—"}`,
          `Gate: ${m.gate_passed ? "PASS" : "FAIL"}`,
          ...results.map((r) => `- ${r.case_id} / trial ${r.trial}: ${r.passed ? "PASS" : "FAIL"}`),
        ];
        return new NextResponse(lines.join("\n\n") + "\n", {
          headers: {
            "Content-Type": "text/markdown; charset=utf-8",
            "Content-Disposition": `attachment; filename="agentproof-run-${id}.md"`,
          },
        });
      }
      const data = { run: runRow, results };
      if (format === "html") {
        return new NextResponse(renderHtmlReport(data), {
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Content-Disposition": `attachment; filename="agentproof-run-${id}.html"`,
          },
        });
      }
      return new NextResponse(JSON.stringify(data, null, 2), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="agentproof-run-${id}.json"`,
        },
      });
    }
    const res = await fetch(`${runnerBase()}/runs/${id}/report?format=${runnerFmt}`, {
      cache: "no-store",
      headers: authHeaders(),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      return NextResponse.json({ error: await res.text() }, { status: res.status });
    }
    if (format === "markdown") {
      const md = await res.text();
      return new NextResponse(md, {
        headers: {
          "Content-Type": "text/markdown; charset=utf-8",
          "Content-Disposition": `attachment; filename="agentproof-run-${id}.md"`,
        },
      });
    }
    const data = (await res.json()) as { run: Run; results: Trial[] };
    if (format === "html") {
      return new NextResponse(renderHtmlReport(data), {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Disposition": `attachment; filename="agentproof-run-${id}.html"`,
        },
      });
    }
    return new NextResponse(JSON.stringify(data, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="agentproof-run-${id}.json"`,
      },
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 502 });
  }
}
