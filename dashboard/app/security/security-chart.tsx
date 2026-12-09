"use client";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface CategoryStat {
  category: string;
  passRate: number;
  passed: number;
  total: number;
}

export function SecurityChart({
  categoryStats,
}: {
  categoryStats: CategoryStat[];
}) {
  return (
    <div className="h-60 w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart data={categoryStats}>
          <CartesianGrid stroke="var(--border-default)" strokeDasharray="3 3" />
          <XAxis dataKey="category" stroke="var(--fg-muted)" fontSize={11} />
          <YAxis domain={[0, 100]} stroke="var(--fg-muted)" fontSize={11} />
          <Tooltip
            contentStyle={{
              backgroundColor: "var(--bg-surface)",
              border: "1px solid var(--border-default)",
              borderRadius: "8px",
              fontSize: "12px",
              color: "var(--fg-primary)",
            }}
          />
          <Bar
            dataKey="passRate"
            name="Pass %"
            fill="#6366f1"
            radius={[4, 4, 0, 0]}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
