import { expect, test } from "@playwright/test";

test("policy retrieval produces a reply and real workflow progress", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Signed in as Alex Morgan")).toBeVisible();

  await page.getByRole("textbox", { name: "Message" }).fill(
    "What is the Demo Store return and refund policy?",
  );
  await page.getByRole("button", { name: "Send message" }).click();
  const assistantMessages = page.locator(".message-row--assistant");
  await expect(assistantMessages.last()).toContainText(/return|refund/i, { timeout: 90_000 });

  await page.getByRole("button", { name: /observability/i }).click();
  await expect(page.getByRole("dialog", { name: "Session observability" })).toContainText(
    "Search policy evidence",
  );
});

test("voice call connects, greets the demo customer, and can be ended", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Signed in as Alex Morgan")).toBeVisible();

  await page.getByRole("button", { name: /connect and call|start voice call/i }).click();
  await expect(page.getByText("Call connected")).toBeVisible({ timeout: 60_000 });
  await expect(page.locator(".message-row--assistant").last()).toContainText(/Alex/i, {
    timeout: 90_000,
  });

  await page.getByRole("button", { name: "End call" }).click();
  await expect(page.getByRole("button", { name: /connect and call|start voice call/i })).toBeVisible();
});
