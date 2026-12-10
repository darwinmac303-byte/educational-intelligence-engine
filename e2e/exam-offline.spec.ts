import { expect, test } from "@playwright/test";
import { createConfirmedUser, deleteUser } from "../src/test/local-supabase";
import { onboard, signIn } from "./student";

// TESTING.md §3 scenario 1: an answer made offline is kept on the device
// and reaches the server when the connection returns.
test("timed test: an answer made offline is saved after reconnecting", async ({
  page,
  context,
}) => {
  const user = await createConfirmedUser();
  try {
    await signIn(page, user.email, user.password);
    await onboard(page, /^JEE Main/);
    await page.goto("/tests/custom");
    await page.getByLabel("Number of questions").fill("4");
    await page.getByLabel("I have read the instructions.").check();
    await page.getByRole("button", { name: "Start test" }).click();
    await expect(page.getByRole("timer")).toBeVisible();
    await expect(page.getByText("All answers saved")).toBeVisible();

    await context.setOffline(true);
    const option = page.getByRole("radio").first();
    if (await option.count()) await option.check();
    else await page.getByLabel(/Your answer/).fill("1");
    await expect(page.getByText("Offline · 1 saved on this device")).toBeVisible();
    await expect(page.getByText(/You appear to be offline/)).toBeVisible();

    await context.setOffline(false);
    await expect(page.getByText("All answers saved")).toBeVisible({ timeout: 20_000 });

    // The server has it: after a reload the resume dialog counts it.
    await page.reload();
    const dialog = page.getByRole("dialog", { name: "Welcome back" });
    await expect(dialog).toContainText("1 of 4 answered");
    await dialog.getByRole("button", { name: "Resume test" }).click();
  } finally {
    await deleteUser(user.id);
  }
});
