import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { anonClient, createConfirmedUser, deleteUser } from "../src/test/local-supabase";

test("signed-out visitors are sent to sign in", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
  await expect(page.getByRole("heading", { name: "Sign in to EIE" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
});

test("registration is closed: no sign-up form, and Supabase Auth refuses sign-ups", async ({
  page,
}) => {
  await page.goto("/login");
  await expect(page.getByText("Registration is closed.")).toBeVisible();
  await expect(page.getByRole("form", { name: "Create an account with email" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Create account" })).toHaveCount(0);

  // Bypassing the UI does not help: the public auth endpoint refuses too.
  const { data, error } = await anonClient().auth.signUp({
    email: `e2e-${randomUUID()}@example.test`,
    password: "Passw0rd-e2e",
  });
  expect(data.user).toBeNull();
  expect(error?.code).toBe("signup_disabled");
});

test("synthetic account: sign-in, onboarding and sign-out", async ({ page }) => {
  const user = await createConfirmedUser();
  try {
    await page.goto("/login");
    const signIn = page.getByRole("form", { name: "Sign in with email" });
    await signIn.getByLabel("Email").fill(user.email);
    await signIn.getByLabel("Password").fill(user.password);
    await signIn.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { name: "Welcome" })).toBeVisible();
    await expect(page.getByText("You haven't chosen an exam track yet.")).toBeVisible();
    await expect(page.getByText("Not enough attempts yet.")).toBeVisible();

    await page.getByLabel("Add an exam track").selectOption({ label: "NEET (UG)" });
    await page.getByLabel("Target exam year (optional)").fill("2027");
    await page.getByLabel("Make this my main track").check();
    await page.getByRole("button", { name: "Add track" }).click();
    await expect(page.getByRole("main").getByRole("status")).toHaveText("Exam track added.");
    await expect(page.getByRole("listitem").filter({ hasText: "NEET (UG)" })).toContainText(
      "Primary",
    );

    await page.getByLabel("Name").fill("E2E Student");
    await page.getByLabel("Class").selectOption("12");
    await page.getByRole("button", { name: "Save profile" }).click();
    await expect(page.getByRole("heading", { name: "Welcome, E2E Student" })).toBeVisible();

    // Sign out lives in the app shell; on narrow screens behind the Menu disclosure.
    const menu = page.locator("summary", { hasText: "Menu" });
    if (await menu.isVisible()) await menu.click();
    await page.getByRole("button", { name: "Sign out" }).filter({ visible: true }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
  } finally {
    await deleteUser(user.id);
  }
});

test("the auth callback rejects a bad code and an off-site next", async ({ page }) => {
  await page.goto("/auth/callback?code=bogus&next=https://evil.example");
  await expect(page).toHaveURL(/\/login\?error=link$/);
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "expired or was already used",
  );
});

test("Google sign-in starts a PKCE flow at Supabase Auth", async ({ page }) => {
  // Stop at Supabase Auth: reaching Google needs the owner's OAuth client.
  await page.route(/\/auth\/v1\/authorize/, (route) => route.abort());
  await page.goto("/login?next=/dashboard");
  const [authorize] = await Promise.all([
    page.waitForRequest(/\/auth\/v1\/authorize\?/),
    page.getByRole("button", { name: "Continue with Google" }).click(),
  ]);
  const url = new URL(authorize.url());
  expect(url.searchParams.get("provider")).toBe("google");
  expect(url.searchParams.get("code_challenge_method")?.toLowerCase()).toBe("s256");
  expect(url.searchParams.get("redirect_to")).toBe(
    "http://localhost:3000/auth/callback?next=%2Fdashboard",
  );
});
