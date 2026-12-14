import dynamic from "next/dynamic";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "../../../components/shell/page-header";
import { Skeleton } from "../../../components/ui";
import { isDemoMode, suite } from "../../../lib/api";

const YamlEditor = dynamic(
  () => import("../yaml-editor").then((m) => m.YamlEditor),
  { loading: () => <Skeleton className="h-96 w-full" /> },
);

export default async function SuiteDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const s = await suite(id);

  return (
    <div className="grid gap-6">
      <PageHeader
        title={s.name}
        description={`Suite #${s.id} · Editing creates a new immutable suite snapshot when saved.`}
        actions={
          <Link
            href="/suites"
            className="text-xs font-medium text-[var(--accent-text)]"
          >
            All suites
          </Link>
        }
      />
      <YamlEditor initialYaml={s.yaml_text} title={`Editing ${s.name}`} demoMode={isDemoMode()} />
    </div>
  );
}
