import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "../../../../components/shell/page-header";
import { trials } from "../../../../lib/api";
import { RunDetailClient } from "../run-detail-client";

export default async function Failures({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const rows = await trials(id, true);

  return (
    <div className="grid gap-6">
      <PageHeader
        title={`Run #${id} failures`}
        description="Failed trials and grader verdicts."
        actions={
          <Link
            href={`/runs/${id}`}
            className="text-xs font-medium text-[var(--accent-text)]"
          >
            Back to run
          </Link>
        }
      />
      <RunDetailClient
        runId={id}
        rows={rows}
        flakyCases={[]}
        caseInputs={{}}
      />
    </div>
  );
}
