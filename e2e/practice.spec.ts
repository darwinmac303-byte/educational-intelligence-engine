import { expect, test, type Page } from "@playwright/test";
import { createConfirmedUser, deleteUser } from "../src/test/local-supabase";

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login?next=/practice");
  const form = page.getByRole("form", { name: "Sign in with email" });
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Password").fill(password);
  await form.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/practice$/);
}

test("practice: answer a question and see the verified answer", async ({ page }) => {
  const user = await createConfirmedUser();
  try {
    await signIn(page, user.email, user.password);
    await expect(page.getByText("synthetic development items")).toBeVisible();
    await page.getByLabel("Exam track").selectOption("NEET_UG");
    await page.getByLabel("Subject").selectOption("biology");
    await page.getByLabel("Number of questions").fill("3");
    await page.getByRole("button", { name: "Start" }).click();
    await expect(page).toHaveURL(/\/attempts\/[0-9a-f-]{36}$/);
    // NEET MCQs carry +4/-1; its numerical items use the labelled practice marking.
    await expect(
      page.getByText(/\+4 correct, -1 wrong|\(unofficial practice marking\)/),
    ).toBeVisible();

    const firstOption = page.getByRole("radio").first();
    if (await firstOption.count()) await firstOption.check();
    else await page.getByLabel(/Your answer/).fill("1");
    await page.getByRole("button", { name: "Check answer" }).click();
    await expect(page.getByRole("status").filter({ hasText: /Correct|Not correct/ })).toBeVisible();
    await expect(page.getByText(/^Answer: /)).toBeVisible();

    await page.getByRole("button", { name: "Finish and submit" }).click();
    await page.getByRole("button", { name: "Yes, submit" }).click();
    await expect(page.getByRole("heading", { name: "Result" })).toBeVisible();

    // The dashboard shows the evidence honestly: one answer is not enough.
    await page.goto("/dashboard");
    await page.getByLabel("Add an exam track").selectOption({ label: "NEET (UG)" });
    await page.getByRole("button", { name: "Add track" }).click();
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
    await page.getByLabel("Exam track").selectOption("CBSE");
    await page.getByLabel(/Timed test/).check();
    await page.getByRole("button", { name: "Start" }).click();
    await expect(page.getByRole("main").getByText(/No official exam pattern/)).toBeVisible();
  } finally {
    await deleteUser(user.id);
  }
});

test("timed test: JEE Main shows a timer and scores on submission", async ({ page }) => {
  const user = await createConfirmedUser();
  try {
    await signIn(page, user.email, user.password);
    await page.getByLabel("Exam track").selectOption("JEE_MAIN");
    await page.getByLabel(/Timed test/).check();
    await page.getByLabel("Number of questions").fill("4");
    await page.getByRole("button", { name: "Start" }).click();
    await expect(page.getByRole("timer")).toBeVisible();
    await expect(page.getByRole("button", { name: "Check answer" })).toHaveCount(0);
    await page.getByRole("button", { name: "Finish and submit" }).click();
    await page.getByRole("button", { name: "Yes, submit" }).click();
    await expect(page.getByRole("heading", { name: "Result" })).toBeVisible();
    await expect(page.getByText("0 / 16")).toBeVisible();
  } finally {
    await deleteUser(user.id);
  }
});
