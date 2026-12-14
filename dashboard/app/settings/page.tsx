import { PageHeader } from "../../components/shell/page-header";
import { health, isDemoMode, keys, runnerBase, type ApiKeyView } from "../../lib/api";
import { SettingsClient } from "./settings-client";

export default async function SettingsPage() {
  const demoMode = isDemoMode();
  let healthy = false;
  let initialKeys: ApiKeyView[] = [];
  if (!demoMode) {
    try {
      const res = await health();
      healthy = res.status === "ok";
      if (healthy) {
        initialKeys = await keys().catch(() => []);
      }
    } catch {
      healthy = false;
    }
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
        demoMode={demoMode}
      />
    </>
  );
}
