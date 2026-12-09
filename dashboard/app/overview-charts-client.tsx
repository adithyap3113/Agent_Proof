"use client";
import dynamic from "next/dynamic";
import * as React from "react";
import { Skeleton } from "../components/ui";
import type { TrendPoint } from "./overview-charts";

const DynamicOverviewCharts = dynamic(
  () => import("./overview-charts").then((m) => m.OverviewCharts),
  { ssr: false, loading: () => <Skeleton className="h-[287px] w-full" /> },
);

export function OverviewChartsClient({ data }: { data: TrendPoint[] }) {
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    React.startTransition(() => {
      setReady(true);
    });
  }, []);

  if (!ready) {
    return <Skeleton className="h-[287px] w-full" />;
  }

  return <DynamicOverviewCharts data={data} />;
}
