import { PageHeader } from "../../components/shell/page-header";
import { health, keys, runnerBase, type ApiKeyView } from "../../lib/api";
import { SettingsClient } from "./settings-client";

export default async function SettingsPage() {
  let healthy = false;
  let initialKeys: ApiKeyView[] = [];
  try {
    const res = await health();
    healthy = res.status === "ok";
    if (healthy) {
      initialKeys = await keys().catch(() => []);
    }
  } catch {
    healthy = false;
  }
  return (
    <>
      <PageHeader
        title="Settings"
        description="Runner status, workspace appearance, and API key management."
      />
      <SettingsClient
        runnerUrl={runnerBase()}
        runnerHealthy={healthy}
        initialKeys={initialKeys}
      />
    </>
  );
}
