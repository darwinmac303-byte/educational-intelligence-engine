import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";

const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

/** Polls the local Mailpit inbox for the confirmation link sent to `email`. */
async function confirmationLink(request: APIRequestContext, email: string): Promise<string> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const search = await request.get(
      `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`,
    );
    const { messages } = (await search.json()) as { messages: { ID: string }[] };
    const first = messages[0];
    if (first) {
      const message = await request.get(`${MAILPIT}/api/v1/message/${first.ID}`);
      const { Text } = (await message.json()) as { Text: string };
      const match = Text.match(/https?:\/\/\S+\/auth\/v1\/verify\S+/);
      if (match) return match[0].replace(/[)\]>]+$/, "");
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`No confirmation email for ${email}`);
}

test("signed-out visitors are sent to sign in", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
  await expect(page.getByRole("heading", { name: "Sign in to EIE" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
});

test("email sign-up, confirmation, onboarding and sign-out", async ({ page, request }) => {
  const email = `e2e-${randomUUID()}@example.test`;
  const password = "Passw0rd-e2e";

  await page.goto("/login");
  const signUp = page.getByRole("form", { name: "Create an account with email" });
  await signUp.getByLabel("Email").fill(email);
  await signUp.getByLabel("Password").fill(password);
  await signUp.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("main").getByRole("status")).toContainText("Check your email");

  // Unconfirmed accounts cannot sign in.
  const signIn = page.getByRole("form", { name: "Sign in with email" });
  await signIn.getByLabel("Email").fill(email);
  await signIn.getByLabel("Password").fill(password);
  await signIn.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Confirm your email address first",
  );

  await page.goto(await confirmationLink(request, email));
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
