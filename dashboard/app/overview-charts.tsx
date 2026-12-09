import { Card, CardContent, CardHeader, CardTitle } from "../components/ui";

export interface TrendPoint {
  run: string;
  passRate: number;
  p50: number;
  p95: number;
  cost: number;
}

const W = 320;
const H = 180;
const PAD_L = 36;
const PAD_R = 10;
const PAD_T = 12;
const PAD_B = 26;
const PLOT_W = W - PAD_L - PAD_R;
const PLOT_H = H - PAD_T - PAD_B;

function xPos(idx: number, count: number): number {
  if (count <= 1) return PAD_L + PLOT_W / 2;
  return PAD_L + (idx / (count - 1)) * PLOT_W;
}

function yPos(val: number, maxVal: number): number {
  const safeMax = maxVal > 0 ? maxVal : 1;
  const clamped = Math.max(0, Math.min(safeMax, val));
  return PAD_T + PLOT_H - (clamped / safeMax) * PLOT_H;
}

function GridAndAxes({
  data,
  maxVal,
  formatY,
}: {
  data: TrendPoint[];
  maxVal: number;
  formatY: (v: number) => string;
}) {
  const ticks = [0, 0.5, 1];
  const step = data.length > 5 ? Math.ceil(data.length / 4) : 1;
  return (
    <>
      {ticks.map((t) => {
        const y = PAD_T + PLOT_H * (1 - t);
        return (
          <g key={t}>
            <line
              x1={PAD_L}
              y1={y}
              x2={W - PAD_R}
              y2={y}
              stroke="var(--border-default)"
              strokeDasharray="3 3"
              strokeWidth={1}
            />
            <text
              x={PAD_L - 6}
              y={y + 3}
              textAnchor="end"
              fill="var(--fg-muted)"
              fontSize={10}
            >
              {formatY(maxVal * t)}
            </text>
          </g>
        );
      })}
      {data.map((d, i) =>
        i % step === 0 || i === data.length - 1 ? (
          <text
            key={d.run}
            x={xPos(i, data.length)}
            y={H - 6}
            textAnchor="middle"
            fill="var(--fg-muted)"
            fontSize={10}
          >
            {d.run}
          </text>
        ) : null,
      )}
    </>
  );
}

export function OverviewCharts({ data }: { data: TrendPoint[] }) {
  if (!data.length) return null;

  const passPts = data.map((d, i) => `${xPos(i, data.length)},${yPos(d.passRate, 100)}`);
  const areaPath =
    `M ${xPos(0, data.length)},${PAD_T + PLOT_H} ` +
    data.map((d, i) => `L ${xPos(i, data.length)},${yPos(d.passRate, 100)}`).join(" ") +
    ` L ${xPos(data.length - 1, data.length)},${PAD_T + PLOT_H} Z`;

  const maxLat = Math.max(10, ...data.map((d) => Math.max(d.p50, d.p95)));
  const p50Pts = data.map((d, i) => `${xPos(i, data.length)},${yPos(d.p50, maxLat)}`).join(" ");
  const p95Pts = data.map((d, i) => `${xPos(i, data.length)},${yPos(d.p95, maxLat)}`).join(" ");

  const maxCost = Math.max(0.001, ...data.map((d) => d.cost));
  const barSlot = PLOT_W / Math.max(1, data.length);
  const barW = Math.max(6, Math.min(24, barSlot * 0.6));

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card>
        <CardHeader>
          <CardTitle>Pass-rate trend (%)</CardTitle>
        </CardHeader>
        <CardContent className="p-4">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="h-52 w-full overflow-visible"
            role="img"
            aria-label="Pass-rate trend percentage chart"
          >
            <GridAndAxes data={data} maxVal={100} formatY={(v) => `${Math.round(v)}`} />
            <path d={areaPath} fill="rgba(99, 102, 241, 0.18)" />
            <polyline
              fill="none"
              stroke="#6366f1"
              strokeWidth={2}
              points={passPts.join(" ")}
            />
            {data.map((d, i) => (
              <circle
                key={d.run}
                cx={xPos(i, data.length)}
                cy={yPos(d.passRate, 100)}
                r={2.5}
                fill="#6366f1"
              >
                <title>{`${d.run}: ${d.passRate}%`}</title>
              </circle>
            ))}
          </svg>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Latency p50 / p95 (ms)</CardTitle>
          <div className="flex items-center gap-3 text-[11px] text-[var(--fg-secondary)]">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#34d399]" /> p50
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#fbbf24]" /> p95
            </span>
          </div>
        </CardHeader>
        <CardContent className="p-4">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="h-52 w-full overflow-visible"
            role="img"
            aria-label="Latency p50 and p95 milliseconds chart"
          >
            <GridAndAxes data={data} maxVal={maxLat} formatY={(v) => `${Math.round(v)}`} />
            <polyline fill="none" stroke="#34d399" strokeWidth={2} points={p50Pts} />
            <polyline fill="none" stroke="#fbbf24" strokeWidth={2} points={p95Pts} />
          </svg>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Cost per run (USD)</CardTitle>
        </CardHeader>
        <CardContent className="p-4">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="h-52 w-full overflow-visible"
            role="img"
            aria-label="Cost per run USD chart"
          >
            <GridAndAxes
              data={data}
              maxVal={maxCost}
              formatY={(v) => (v === 0 ? "0" : v.toFixed(3))}
            />
            {data.map((d, i) => {
              const cx = xPos(i, data.length);
              const y = yPos(d.cost, maxCost);
              const bh = Math.max(1, PAD_T + PLOT_H - y);
              return (
                <rect
                  key={d.run}
                  x={cx - barW / 2}
                  y={y}
                  width={barW}
                  height={bh}
                  rx={3}
                  fill="#6366f1"
                >
                  <title>{`${d.run}: $${d.cost.toFixed(4)}`}</title>
                </rect>
              );
            })}
          </svg>
        </CardContent>
      </Card>
    </div>
  );
}
