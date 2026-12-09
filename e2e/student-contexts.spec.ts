import { expect, test } from "@playwright/test";
import { createConfirmedUser, deleteUser } from "../src/test/local-supabase";
import { onboard, signIn } from "./student";

// Study contexts stay separate: work in CBSE Class 11 never appears in JEE Main.
test("study contexts: CBSE practice stays out of JEE Main and the switcher moves between them", async ({
  page,
}) => {
  const user = await createConfirmedUser();
  try {
    await signIn(page, user.email, user.password);
    await onboard(page, /^CBSE/, { classLevel: "11" });

    // CBSE practice is by chapter only.
    await page.goto("/practice");
    await expect(page.getByLabel("Subject")).toHaveCount(0);
    // A Class 11 chapter with synthetic fixture questions (supabase/seed).
    await page.getByLabel("Chapter").selectOption("cbse-che-11-u06-c1");
    await page.getByLabel("Number of questions").fill("2");
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await expect(page).toHaveURL(/\/attempts\/[0-9a-f-]{36}$/);
    const option = page.getByRole("radio").first();
    if (await option.count()) await option.check();
    else await page.getByLabel(/Your answer/).fill("1");
    await page.getByRole("button", { name: "Check answer" }).click();
    await expect(page.getByRole("status").filter({ hasText: /Correct|Not correct/ })).toBeVisible();
    await page.getByRole("button", { name: "Finish", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Finish set" }).click();
    await expect(page).toHaveURL(/\/summary$/);

    await page.goto("/history");
    await expect(page.getByRole("main").getByRole("link", { name: /^Practice · / })).toHaveCount(1);

    // Add JEE Main and make it current: nothing from CBSE shows there.
    await page.goto("/settings/exams");
    await page.getByLabel("Exam", { exact: true }).selectOption({ label: "JEE Main" });
    await page.getByRole("button", { name: "Add exam" }).click();
    await expect(page.getByText("Exam added.")).toBeVisible();
    await page.getByRole("button", { name: /Make current/ }).click();
    await expect(page.getByText(/Your current exam changed/)).toBeVisible();

    await page.goto("/history");
    await expect(page.getByText("No practice sets or tests yet.")).toBeVisible();
    await page.goto("/revise");
    await expect(page.getByRole("main").getByText(/question(s)? still wrong/)).toHaveCount(0);
    await page.goto("/progress");
    await expect(page).toHaveURL(/\/progress\/jee-main$/);

    // Another class's context is not the student's: 404, not someone else's data.
    expect((await page.goto("/progress/cbse-12"))?.status()).toBe(404);

    // The switcher in the top bar goes back to CBSE Class 11, where the set is listed again.
    await page.goto("/history");
    await page.locator("summary[aria-label^='Studying for']").click();
    await page.getByRole("button", { name: /CBSE/ }).click();
    await expect(page).toHaveURL(/\/history$/);
    await expect(page.getByRole("main").getByRole("link", { name: /^Practice · / })).toHaveCount(1);
  } finally {
    await deleteUser(user.id);
  }
});
