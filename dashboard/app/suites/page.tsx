import { load as parseYaml } from "js-yaml";
import Link from "next/link";
import { PageHeader } from "../../components/shell/page-header";
import {
  Badge,
  Card,
  CardContent,
  EmptyState,
} from "../../components/ui";
import { isDemoMode, suites } from "../../lib/api";
import { YamlEditorClient as YamlEditor } from "./yaml-editor-client";

const STARTER_YAML = `name: custom-check
description: Verify basic support response
defaults:
  trials: 1
cases:
  - id: hello-world
    category: functional
    input: Hello
    tags: [smoke]
    expect:
      output_contains: [Hello]
`;

function summarizeSuite(yamlText: string) {
  try {
    const doc = parseYaml(yamlText) as {
      description?: string;
      cases?: Array<{ tags?: string[] }>;
    };
    const cases = Array.isArray(doc?.cases) ? doc.cases : [];
    const tags = [
      ...new Set(cases.flatMap((c) => (Array.isArray(c.tags) ? c.tags : []))),
    ];
    return {
      description: doc?.description ?? "",
      caseCount: cases.length,
      tags,
    };
  } catch {
    return { description: "", caseCount: 0, tags: [] as string[] };
  }
}

export default async function SuitesPage() {
  const ss = await suites();
  return (
    <div className="grid gap-6">
      <PageHeader
        title="Suites"
        description="Browse registered YAML evaluation suites or create a new version."
      />

      {ss.length ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {ss.map((s) => {
            const info = summarizeSuite(s.yaml_text);
            return (
              <Link
                key={s.id}
                href={`/suites/${s.id}`}
                data-ui="true"
                className="no-underline"
              >
                <Card className="h-full transition-colors hover:border-[var(--border-strong)]">
                  <CardContent className="p-5 grid gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--fg-primary)]">
                        {s.name}
                      </span>
                      <Badge variant="accent">{info.caseCount} cases</Badge>
                    </div>
                    {info.description && (
                      <p className="text-xs text-[var(--fg-secondary)] m-0">
                        {info.description}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="font-mono text-[11px] text-[var(--fg-muted)]">
                        Suite #{s.id}
                      </span>
                      {info.tags.map((t) => (
                        <Badge key={t} variant="neutral">
                          {t}
                        </Badge>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      ) : (
        <EmptyState
          title="No suites registered"
          description="Use the YAML editor below to register your first evaluation suite."
        />
      )}

      <YamlEditor initialYaml={STARTER_YAML} title="Create or update suite" demoMode={isDemoMode()} />
    </div>
  );
}
