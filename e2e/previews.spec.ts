import { expect, test } from "@playwright/test";

// The Stage 0 previews run only in development or with EIE_PREVIEWS=1 (see
// src/app/preview/_demo/enabled.ts). A production server started without
// the flag must hide them; with the flag, the demo exam works end to end
// with the keyboard and nothing touches the database.
test("dev-only previews: hidden in production, keyboard-driven demo test when enabled", async ({
  page,
}) => {
  const res = await page.goto("/preview");
  if (res?.status() === 404) {
    expect((await page.goto("/preview/exam"))?.status()).toBe(404);
    test.skip(true, "previews are off on this server (no EIE_PREVIEWS=1)");
  }
  await expect(
    page.getByText("Development preview · synthetic demo data · not real results"),
  ).toBeVisible();

  await page.goto("/preview/exam");
  await expect(page.getByRole("timer")).toBeVisible();
  await expect(page.getByText("Synthetic item · not reviewed")).toBeVisible();
  // B chooses option B; S saves and moves on; M marks the next one for review.
  await page.keyboard.press("b");
  await expect(page.getByRole("radio", { name: /6 m\/s/ })).toBeChecked();
  await page.keyboard.press("s");
  await expect(page.getByText("Question 2 of 6")).toBeVisible();
  await page.keyboard.press("m");
  await expect(page.getByText("Question 3 of 6")).toBeVisible();

  await page.getByRole("button", { name: "Submit", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Submit this test?");
  await dialog.getByRole("button", { name: "Submit test" }).click();
  await expect(page).toHaveURL(/\/preview\/result$/);
  await expect(page.getByText("A fixed demo outcome, not your answers.")).toBeVisible();
  await expect(page.getByText(/rank|percentile/i)).toHaveCount(1);
});
