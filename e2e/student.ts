import { expect, type Page } from "@playwright/test";

/** Signs in with email and password and waits for `next`. */
export async function signIn(page: Page, email: string, password: string, next = "/dashboard") {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  const form = page.getByRole("form", { name: "Sign in with email" });
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Password").fill(password);
  await form.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(new RegExp(`${next.replace(/[/?]/g, "\\$&")}$`));
}

/** Completes onboarding: name, class and one exam (by its displayed name), which becomes the current context. */
export async function onboard(
  page: Page,
  exam: RegExp,
  options: { name?: string; classLevel?: string; targetYear?: string } = {},
) {
  await page.goto("/onboarding");
  await page.getByLabel("Your name").fill(options.name ?? "E2E Student");
  await page.getByLabel("Class").selectOption(options.classLevel ?? "12");
  await page.getByRole("radio", { name: exam }).check();
  if (options.targetYear) await page.getByLabel("Target exam year").fill(options.targetYear);
  await page.getByRole("button", { name: "Start studying" }).click();
  await expect(page).toHaveURL(/\/dashboard\?welcome=1$/);
}
