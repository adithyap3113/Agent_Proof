"use client";
import { yaml as yamlLang } from "@codemirror/lang-yaml";
import { EditorView } from "@codemirror/view";
import CodeMirror from "@uiw/react-codemirror";
import { load as parseYaml } from "js-yaml";
import { AlertCircle, CheckCircle2, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { useTheme } from "../../components/shell/theme-provider";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  useToast,
} from "../../components/ui";

function validateSuiteYaml(text: string): string | null {
  try {
    const doc = parseYaml(text);
    if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
      return "Suite root must be a YAML mapping.";
    }
    const obj = doc as Record<string, unknown>;
    if (typeof obj.name !== "string" || !obj.name.trim()) {
      return "Missing required string field: name.";
    }
    if (typeof obj.description !== "string") {
      return "Missing required string field: description.";
    }
    if (!Array.isArray(obj.cases) || obj.cases.length === 0) {
      return "Suite must define at least one case under cases.";
    }
    const seen = new Set<string>();
    for (let i = 0; i < obj.cases.length; i++) {
      const c = obj.cases[i] as Record<string, unknown> | undefined;
      if (!c || typeof c !== "object") return `Case #${i + 1} must be an object.`;
      if (typeof c.id !== "string" || !c.id.trim()) {
        return `Case #${i + 1} is missing a valid id.`;
      }
      if (seen.has(c.id)) return `Duplicate case id: ${c.id}`;
      seen.add(c.id);
      if (c.category !== "functional" && c.category !== "injection") {
        return `Case '${c.id}' category must be 'functional' or 'injection'.`;
      }
      if (typeof c.input !== "string") {
        return `Case '${c.id}' must have a string input.`;
      }
    }
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : "Invalid YAML syntax.";
  }
}

export function YamlEditor({
  initialYaml,
  title = "YAML Suite Editor",
  demoMode = false,
}: {
  initialYaml: string;
  title?: string;
  demoMode?: boolean;
}) {
  const { theme } = useTheme();
  const { push } = useToast();
  const router = useRouter();
  const [value, setValue] = React.useState(initialYaml);
  const [saving, setSaving] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);

  const validationError = React.useMemo(() => validateSuiteYaml(value), [value]);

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
      push({
        title: "Suite saved",
        description: `Registered as Suite #${data.id}`,
        variant: "pass",
      });
      if (data.id) router.push(`/suites/${data.id}`);
      router.refresh();
    } catch (err) {
      setServerError(String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <CardTitle>{title}</CardTitle>
          {validationError ? (
            <Badge variant="fail">
              <AlertCircle className="h-3 w-3" aria-hidden="true" />
              Invalid
            </Badge>
          ) : (
            <Badge variant="pass">
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              Valid schema
            </Badge>
          )}
        </div>
        <Button
          size="sm"
          disabled={demoMode || Boolean(validationError) || saving}
          title={demoMode ? "Disabled in the read-only demo" : undefined}
          onClick={onSave}
        >
          <Save className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{saving ? "Saving…" : "Save suite"}</span>
        </Button>
      </CardHeader>
      <CardContent className="grid gap-3 p-4">
        <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-default)]">
          <CodeMirror
            value={value}
            height="340px"
            theme={theme === "dark" ? "dark" : "light"}
            extensions={[
              yamlLang(),
              EditorView.lineWrapping,
              EditorView.contentAttributes.of({
                "aria-label": "YAML suite editor",
              }),
              ...(theme === "dark"
                ? [
                    EditorView.theme({
                      "&": { backgroundColor: "#111114" },
                      ".cm-gutters": { backgroundColor: "#111114" },
                    }),
                  ]
                : []),
            ]}
            onChange={(val) => setValue(val)}
          />
        </div>
        {validationError && (
          <div
            role="alert"
            className="rounded-[var(--radius-md)] border border-[var(--fail-border)] bg-[var(--fail-bg)] px-3 py-2 text-xs text-[var(--fail-fg)]"
          >
            {validationError}
          </div>
        )}
        {serverError && (
          <div
            role="alert"
            className="rounded-[var(--radius-md)] border border-[var(--fail-border)] bg-[var(--fail-bg)] px-3 py-2 text-xs text-[var(--fail-fg)]"
          >
            {serverError}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
