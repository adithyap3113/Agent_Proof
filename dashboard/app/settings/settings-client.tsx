"use client";
import { KeyRound, Plus, Trash2 } from "lucide-react";
import * as React from "react";
import { useTheme } from "../../components/shell/theme-provider";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CodeBlock,
  Input,
  Switch,
  useToast,
} from "../../components/ui";
import type { ApiKeyView } from "../../lib/api";

export function SettingsClient({
  runnerUrl,
  runnerHealthy,
  initialKeys,
  demoMode = false,
}: {
  runnerUrl: string;
  runnerHealthy: boolean;
  initialKeys: ApiKeyView[];
  demoMode?: boolean;
}) {
  const { theme, toggle } = useTheme();
  const { push } = useToast();
  const [keyList, setKeyList] = React.useState<ApiKeyView[]>(initialKeys);
  const [name, setName] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [createdSecret, setCreatedSecret] = React.useState<string | null>(null);

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() }),
      });
      const data = (await res.json()) as ApiKeyView & {
        api_key?: string;
        error?: string;
      };
      if (!res.ok) {
        push({
          title: "Failed to create key",
          description: data.error ?? `HTTP ${res.status}`,
          variant: "fail",
        });
        return;
      }
      setCreatedSecret(data.api_key ?? null);
      setKeyList((prev) => [data, ...prev]);
      setName("");
      push({ title: "API key created", variant: "pass" });
    } finally {
      setBusy(false);
    }
  }

  async function onRevoke(id: number) {
    const res = await fetch(`/api/keys/${id}`, { method: "DELETE" });
    if (res.ok) {
      const updated = (await res.json()) as ApiKeyView;
      setKeyList((prev) => prev.map((k) => (k.id === id ? updated : k)));
      push({ title: `Revoked key #${id}`, variant: "info" });
    }
  }

  return (
    <div className="grid gap-4 max-w-2xl">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Runner Connection</CardTitle>
            <CardDescription>Server-side evaluation API endpoint</CardDescription>
          </div>
          <Badge variant={demoMode ? "neutral" : runnerHealthy ? "pass" : "fail"}>
            {demoMode ? "Demo mode" : runnerHealthy ? "Connected" : "Unreachable"}
          </Badge>
        </CardHeader>
        <CardContent className="p-5 text-sm">
          {demoMode ? (
            <div className="text-[var(--fg-primary)]">
              Read-only demo with recorded data
            </div>
          ) : (
            <>
              <div className="text-xs text-[var(--fg-secondary)]">RUNNER_URL</div>
              <div className="mt-1 font-mono text-[var(--fg-primary)]">{runnerUrl}</div>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Appearance</CardTitle>
            <CardDescription>Choose dark or light workspace theme</CardDescription>
          </div>
          <Switch
            aria-label="Toggle light mode"
            checked={theme === "light"}
            onCheckedChange={toggle}
          />
        </CardHeader>
        <CardContent className="p-5 text-xs text-[var(--fg-secondary)]">
          Current theme: <strong className="text-[var(--fg-primary)]">{theme}</strong> (persisted in browser storage).
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>API Key Management</CardTitle>
            <CardDescription>
              Create and revoke hashed runner API keys (set RUNNER_API_KEY in dashboard/MCP)
            </CardDescription>
          </div>
          <KeyRound className="h-4 w-4 text-[var(--fg-muted)]" aria-hidden="true" />
        </CardHeader>
        <CardContent className="grid gap-4 p-5">
          {demoMode ? (
            <div className="grid gap-3">
              <p className="text-xs text-[var(--fg-secondary)] m-0">
                Read-only demo with recorded data. Key management is disabled.
              </p>
              <div className="flex gap-2">
                <Input
                  aria-label="New API key name"
                  placeholder="Key label (disabled in demo)"
                  disabled
                />
                <Button
                  type="button"
                  disabled
                  title="Disabled in the read-only demo"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Create</span>
                </Button>
              </div>
            </div>
          ) : (
            <>
              <form onSubmit={onCreate} data-unstyled="true" className="flex gap-2">
                <Input
                  aria-label="New API key name"
                  placeholder="Key label (e.g. ci-runner)"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <Button type="submit" disabled={busy || !name.trim()}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Create</span>
                </Button>
              </form>

              {createdSecret && (
                <div className="grid gap-2">
                  <div className="text-xs font-medium text-[var(--pass-fg)]">
                    Copy this key now — it will not be shown again:
                  </div>
                  <CodeBlock language="secret" code={createdSecret} />
                </div>
              )}

              {keyList.length > 0 ? (
                <ul className="m-0 list-none p-0 grid gap-2">
                  {keyList.map((k) => (
                    <li
                      key={k.id}
                      className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-medium text-[var(--fg-primary)]">
                          {k.name}
                        </span>{" "}
                        <span className="font-mono text-[var(--fg-muted)]">
                          (••••)
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant={k.revoked_at ? "fail" : "pass"}>
                          {k.revoked_at ? "Revoked" : "Active"}
                        </Badge>
                        {!k.revoked_at && (
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Revoke key ${k.name}`}
                            onClick={() => onRevoke(k.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-[var(--fail-fg)]" aria-hidden="true" />
                          </Button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-[var(--fg-muted)] m-0">
                  No API keys created yet.
                </p>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
