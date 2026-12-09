import { expect, test } from "@playwright/test";
import { createConfirmedUser, deleteUser } from "../src/test/local-supabase";
import { onboard, signIn } from "./student";

test("practice: answer a question, see the stored answer, and honest progress", async ({
  page,
}) => {
  const user = await createConfirmedUser();
  try {
    await signIn(page, user.email, user.password);
    await onboard(page, /^NEET \(UG\)/);
    await page.goto("/practice");
    await expect(page.getByText("synthetic development items")).toBeVisible();
    await page.getByLabel("Subject").selectOption("biology");
    await page.getByLabel("Number of questions").fill("3");
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await expect(page).toHaveURL(/\/attempts\/[0-9a-f-]{36}$/);
    // NEET MCQs carry +4/-1; its numerical items use the labelled practice marking.
    await expect(
      page.getByText(/\+4 correct, -1 wrong|\(unofficial practice marking\)/),
    ).toBeVisible();
    // Synthetic items are labelled as such, never as verified.
    await expect(page.getByText("Synthetic item · not reviewed")).toBeVisible();
    await expect(page.getByText(/verified/i)).toHaveCount(0);

    const firstOption = page.getByRole("radio").first();
    if (await firstOption.count()) await firstOption.check();
    else await page.getByLabel(/Your answer/).fill("1");
    await page.getByRole("button", { name: "Check answer" }).click();
    await expect(page.getByRole("status").filter({ hasText: /Correct|Not correct/ })).toBeVisible();
    await expect(page.getByText(/^Answer: /)).toBeVisible();

    await page.getByRole("button", { name: "Finish", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Finish set" }).click();
    await expect(page).toHaveURL(/\/summary$/);

    // Progress shows the evidence honestly: one answer is not enough.
    await page.goto("/progress");
    await expect(page).toHaveURL(/\/progress\/neet-ug$/);
    await expect(page.getByText(/^[01] of 1 question right over 1 session\.$/)).toBeVisible();
    await expect(page.getByText("Not enough evidence yet to name weak chapters.")).toBeVisible();
  } finally {
    await deleteUser(user.id);
  }
});

test("timed test: CBSE has no exam mode yet and says so", async ({ page }) => {
  const user = await createConfirmedUser();
  try {
    await signIn(page, user.email, user.password);
    await onboard(page, /^CBSE/, { classLevel: "11" });
    await page.goto("/tests");
    await expect(page.getByRole("main").getByText(/No official exam pattern/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Start test" })).toHaveCount(0);
  } finally {
    await deleteUser(user.id);
  }
});

test("timed test: JEE Main shows a timer and scores on submission", async ({ page }) => {
  const user = await createConfirmedUser();
  try {
    await signIn(page, user.email, user.password);
    await onboard(page, /^JEE Main/);
    await page.goto("/tests/custom");
    await page.getByLabel("Number of questions").fill("4");
    await page.getByLabel("I have read the instructions.").check();
    await page.getByRole("button", { name: "Start test" }).click();
    await expect(page.getByRole("timer")).toBeVisible();
    await expect(page.getByRole("button", { name: "Check answer" })).toHaveCount(0);
    await page.getByRole("button", { name: "Submit", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Submit test" }).click();
    await expect(page).toHaveURL(/\/result$/);
    await expect(page.getByRole("heading", { name: "Result" })).toBeVisible();
    await expect(page.getByText("0 / 16")).toBeVisible();
  } finally {
    await deleteUser(user.id);
  }
});
