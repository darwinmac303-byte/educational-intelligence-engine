import { expect, test } from "@playwright/test";
import { createConfirmedUser, deleteUser, grantRole } from "../src/test/local-supabase";

// PF-5 first slice: staff browse the question bank read-only.
test("question bank: filter fixtures and open one", async ({ page }) => {
  const staff = await createConfirmedUser();
  await grantRole(staff.id, "reviewer");
  try {
    await page.goto("/login?next=%2Fadmin%2Fquestions");
    const form = page.getByRole("form", { name: "Sign in with email" });
    await form.getByLabel("Email").fill(staff.email);
    await form.getByLabel("Password").fill(staff.password);
    await form.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Question bank" })).toBeVisible();

    const filter = page.getByRole("form", { name: "Filter questions" });
    await filter.getByLabel("Origin").selectOption("synthetic_fixture");
    await filter.getByRole("button", { name: "Apply" }).click();
    await expect(page).toHaveURL(/origin=synthetic_fixture/);
    const table = page.getByRole("region", { name: "Questions" });
    await expect(table.getByRole("row").nth(1)).toBeVisible();

    await table.getByRole("row").nth(1).getByRole("link").click();
    await expect(page.getByText("Synthetic test fixture")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Answer key" })).toBeVisible();

    await page.goto("/admin/questions?q=no-such-question-xyz");
    await expect(page.getByText("No questions match these filters.")).toBeVisible();
  } finally {
    await deleteUser(staff.id);
  }
});
