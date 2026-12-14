"use client";
import { load as parseYaml } from "js-yaml";
import { AlertCircle, CheckCircle2, Save } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import * as React from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Skeleton,
} from "../../components/ui";

const DynamicYamlEditor = dynamic(
  () => import("./yaml-editor").then((m) => m.YamlEditor),
  { ssr: false, loading: () => <Skeleton className="h-96 w-full" /> },
);

function hasValidBasicYaml(text: string): string | null {
  try {
    const doc = parseYaml(text) as Record<string, unknown> | null;
    if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
      return "Suite root must be a YAML mapping.";
    }
    if (typeof doc.name !== "string" || !doc.name.trim()) {
      return "Missing required string field: name.";
    }
    if (!Array.isArray(doc.cases) || doc.cases.length === 0) {
      return "Suite must define at least one case under cases.";
    }
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : "Invalid YAML syntax.";
  }
}

export function YamlEditorClient(props: {
  initialYaml: string;
  title?: string;
  demoMode?: boolean;
}) {
  const router = useRouter();
  const [opened, setOpened] = React.useState(false);
  const [value, setValue] = React.useState(props.initialYaml);
  const [saving, setSaving] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const validationError = React.useMemo(() => hasValidBasicYaml(value), [value]);

  if (opened) {
    return <DynamicYamlEditor initialYaml={value} title={props.title} />;
  }

  async function onSave() {
    if (validationError) return;
    setSaving(true);
    setServerError(null);
    try {
      const res = await fetch("/api/suites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ yaml_text: value }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        id?: number;
        error?: string;
      };
      if (!res.ok) {
        setServerError(data.error ?? `Save failed (${res.status})`);
        return;
      }
      if (data.id) {
        router.push(`/suites/${data.id}`);
        router.refresh();
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{props.title ?? "YAML Suite Editor"}</CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          {validationError ? (
            <Badge variant="fail" className="gap-1">
              <AlertCircle className="h-3 w-3" />
              Invalid YAML
            </Badge>
          ) : (
            <Badge variant="pass" className="gap-1">
              <CheckCircle2 className="h-3 w-3" />
              Valid schema
            </Badge>
          )}
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setOpened(true)}
          >
            Syntax editor
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={props.demoMode || Boolean(validationError) || saving}
            title={props.demoMode ? "Disabled in the read-only demo" : undefined}
            onClick={onSave}
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Saving…" : "Save suite"}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="grid gap-3 p-4">
        <textarea
          aria-label="Suite YAML"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onFocus={() => setOpened(true)}
          rows={11}
          className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-elevated)] p-3 font-mono text-xs text-[var(--fg-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
        />
        {(validationError || serverError) && (
          <p className="m-0 text-xs text-[var(--fail)]">
            {serverError ?? validationError}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
