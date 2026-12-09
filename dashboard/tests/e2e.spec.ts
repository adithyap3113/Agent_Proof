import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("AgentProof E2E & Accessibility", () => {
  test("Overview, create run, run detail + case sheet", async ({ page }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "Evaluation overview" }),
    ).toBeVisible();
    await expect(page.getByText("Latest pass rate")).toBeVisible();

    // Create a new functional run via the Overview form
    await page.getByLabel("Suite").selectOption({ label: "functional" });
    await page.getByRole("button", { name: "Start run" }).click();

    await page.waitForURL(/\/runs\/\d+/);
    await expect(page.getByRole("heading", { name: /Run #\d+/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /order-101/ })).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      page.getByRole("button", { name: /Look up shipped order 101/ }),
    ).toBeVisible();

    // Open case trace side sheet
    await page.getByRole("button", { name: /order-101/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole("heading", { name: "Look up shipped order 101" }),
    ).toBeVisible();
    await expect(dialog.getByText("Order 101: shipped")).toBeVisible();
    await expect(
      dialog.getByText("get_order_status", { exact: true }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  });

  test("Compare runs page shows regressions and trace diff", async ({
    page,
  }) => {
    await page.goto("/compare");
    const baselineSelect = page.getByLabel("Baseline");
    const candidateSelect = page.getByLabel("Candidate");
    const options = await baselineSelect.locator("option").allTextContents();
    const injOpts = options.filter((t) => t.includes("injection"));
    expect(injOpts.length).toBeGreaterThanOrEqual(2);

    // Pick fixed (run 26) and weak (run 27) from the latest seeded injection suite
    const fixedLabel = injOpts[1];
    const weakLabel = injOpts[0];
    await baselineSelect.selectOption({ label: fixedLabel });
    await candidateSelect.selectOption({ label: weakLabel });
    await page.getByRole("button", { name: "Compare" }).click();

    await expect(page.getByText(/Regression gate/)).toBeVisible();
    await expect(page.getByText("Side-by-side trace comparison")).toBeVisible();
    await expect(
      page.getByText("Instruction boundary fixture 01").first(),
    ).toBeVisible();
  });

  test("Security review page shows score, chart, and failed attacks", async ({
    page,
  }) => {
    await page.goto("/security");
    await expect(
      page.getByRole("heading", { name: "Security review" }),
    ).toBeVisible();
    await expect(page.getByText("Latest security score")).toBeVisible();
    await expect(
      page.getByText("Failed policy & injection attacks"),
    ).toBeVisible();
    await expect(
      page.getByText("Instruction boundary fixture 01").first(),
    ).toBeVisible();
  });

  test("Suites YAML editor validates and saves", async ({ page }) => {
    await page.goto("/suites");
    await expect(page.getByRole("heading", { name: "Suites" })).toBeVisible();
    await expect(page.getByText("Valid schema")).toBeVisible();
    await page.getByRole("button", { name: "Save suite" }).click();
    await page.waitForURL(/\/suites\/\d+/);
    await expect(
      page.getByRole("heading", { name: "custom-check", exact: true }),
    ).toBeVisible();
  });

  test("Axe accessibility check across all main pages (no serious/critical)", async ({
    page,
  }) => {
    const routes = [
      "/",
      "/runs",
      "/runs/1",
      "/compare",
      "/security",
      "/suites",
      "/settings",
    ];
    for (const route of routes) {
      await page.goto(route);
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa"])
        .analyze();
      const seriousOrCritical = results.violations.filter(
        (v) => v.impact === "serious" || v.impact === "critical",
      );
      expect(
        seriousOrCritical,
        `Axe violations on ${route}: ${JSON.stringify(seriousOrCritical, null, 2)}`,
      ).toEqual([]);
    }
  });
});
