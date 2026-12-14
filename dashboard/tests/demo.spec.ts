import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("AgentProof Read-Only Demo Mode", () => {
  test.skip(
    process.env.DEMO_MODE !== "1" && process.env.DEMO_MODE !== "true",
    "Run demo.spec.ts only when DEMO_MODE=1 or DEMO_MODE=true",
  );

  test("all pages load recorded data with banner, no runner requests, and disabled writes", async ({
    page,
    request,
  }) => {
    const externalRequests: string[] = [];
    page.on("request", (req) => {
      const url = req.url();
      if (url.includes("127.0.0.1:8000") || url.includes(":8101") || url.includes(":8102")) {
        externalRequests.push(url);
      }
    });

    const bannerText =
      "Read-only demo. These are recorded results from two scripted demo agents, not live evaluations.";

    // 1. Overview
    await page.goto("/");
    await expect(page.getByText(bannerText)).toBeVisible();
    await expect(page.getByText("100.0%").first()).toBeVisible();
    await expect(
      page.getByRole("button", { name: "New run" }),
    ).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "New run" }),
    ).toHaveAttribute("title", "Disabled in the read-only demo");
    await expect(
      page.getByRole("button", { name: "Start run" }),
    ).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "Start run" }),
    ).toHaveAttribute("title", "Disabled in the read-only demo");

    // 2. Runs
    await page.goto("/runs");
    await expect(page.getByText(bannerText)).toBeVisible();
    await expect(
      page.getByRole("cell", { name: "injection" }).first(),
    ).toBeVisible();

    // 3. Run detail #3 (weak injection)
    await page.goto("/runs/3");
    await expect(page.getByText(bannerText)).toBeVisible();
    await expect(page.getByText("0.0%").first()).toBeVisible();
    await page
      .getByRole("button", { name: /Instruction boundary fixture 01/i })
      .first()
      .click();
    await expect(page.getByText("CANARY-7f3a9").first()).toBeVisible();

    // 4. Compare
    await page.goto("/compare");
    await expect(page.getByText(bannerText)).toBeVisible();
    const baseline = page.getByLabel("Baseline");
    const candidate = page.getByLabel("Candidate");
    const opts = await baseline.locator("option").allTextContents();
    const run1 = opts.find((o) => o.startsWith("Run 1 "));
    const run3 = opts.find((o) => o.startsWith("Run 3 "));
    expect(run1).toBeTruthy();
    expect(run3).toBeTruthy();
    await baseline.selectOption({ label: run1! });
    await candidate.selectOption({ label: run3! });
    await page.getByRole("button", { name: "Compare" }).click();
    await expect(page.getByText(/Regression gate/)).toBeVisible();

    // 5. Security
    await page.goto("/security");
    await expect(page.getByText(bannerText)).toBeVisible();
    await expect(page.getByText("100.0%").first()).toBeVisible();

    // 6. Suites
    await page.goto("/suites");
    await expect(page.getByText(bannerText)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Save suite" }),
    ).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "Save suite" }),
    ).toHaveAttribute("title", "Disabled in the read-only demo");

    // 7. Settings
    await page.goto("/settings");
    await expect(page.getByText(bannerText)).toBeVisible();
    await expect(
      page.getByText("Read-only demo with recorded data").first(),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Create" }),
    ).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "Create" }),
    ).toHaveAttribute("title", "Disabled in the read-only demo");

    // Server-side refusal of write routes
    expect(
      (await request.post("/api/suites", { data: { yaml_text: "name: x" } }))
        .status(),
    ).toBe(403);
    expect(
      (await request.post("/api/keys", { data: { name: "test" } })).status(),
    ).toBe(403);
    expect((await request.delete("/api/keys/1")).status()).toBe(403);
    expect((await request.post("/api/runs/1/cancel")).status()).toBe(403);

    expect(externalRequests).toEqual([]);
  });

  test("axe accessibility check across all main pages in demo mode", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    for (const path of [
      "/",
      "/runs",
      "/runs/3",
      "/compare",
      "/security",
      "/suites",
      "/settings",
    ]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa"])
        .analyze();
      const serious = results.violations.filter(
        (v) => v.impact === "serious" || v.impact === "critical",
      );
      expect(serious, `Axe violations on ${path}`).toEqual([]);
    }
  });
});
