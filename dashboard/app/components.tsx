import Link from "next/link";
import { Run, Trial, pct } from "../lib/api";
export function RunList({ rows }: { rows: Run[] }) {
  return rows.length ? (
    <table>
      <thead>
        <tr>
          {["Run", "Suite", "Status", "Pass rate", "Baseline"].map((t) => (
            <th key={t}>{t}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <td>
              <Link href={"/runs/" + r.id}>Run {r.id}</Link>
            </td>
            <td>{r.suite_id}</td>
            <td>{r.status}</td>
            <td>{pct(r.metrics_json.pass_rate)}</td>
            <td>{r.is_baseline ? "Yes" : "—"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  ) : (
    <p>No runs match this view.</p>
  );
}
export function TrialTable({ rows }: { rows: Trial[] }) {
  return rows.length ? (
    <table>
      <thead>
        <tr>
          <th>Case / details</th>
          <th>Trial</th>
          <th>Outcome</th>
          <th>Latency</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <td>
              <details>
                <summary>{r.case_id}</summary>
                <p>{r.error ?? r.output}</p>
                <ul>
                  {r.grader_results_json.map((g) => (
                    <li key={g.name}>
                      {g.passed ? "Pass" : "Fail"} · {g.name} · {g.detail}
                    </li>
                  ))}
                </ul>
                <strong>Tool calls</strong>
                <pre>{JSON.stringify(r.tool_calls_json, null, 2)}</pre>
              </details>
            </td>
            <td>{r.trial}</td>
            <td>{r.passed ? "Pass" : "Fail"}</td>
            <td>{r.latency_ms.toFixed(1)} ms</td>
          </tr>
        ))}
      </tbody>
    </table>
  ) : (
    <p>No trials match this view.</p>
  );
}
