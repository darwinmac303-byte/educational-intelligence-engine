import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import { createConfirmedUser, deleteUser, grantRole } from "../src/test/local-supabase";

// Owner console security and management journeys, through the real UI with
// synthetic accounts: role-based landing, refusals for students and admins,
// administrator management, student suspension, session expiry, and no
// privileged secret in the browser bundle.

async function signIn(page: Page, email: string, password: string, next: string) {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  const form = page.getByRole("form", { name: "Sign in with email" });
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Password").fill(password);
  await form.getByRole("button", { name: "Sign in" }).click();
}

test("unauthenticated visitors cannot open protected pages", async ({ page }) => {
  for (const p of ["/owner/students", "/owner/admins", "/dashboard", "/settings", "/progress"]) {
    await page.goto(p);
    await expect(page, p).toHaveURL(/\/login\?next=/);
  }
});

test("each role lands on its own experience after sign-in", async ({ page }) => {
  const owner = await createConfirmedUser();
  await grantRole(owner.id, "super_admin");
  const student = await createConfirmedUser();
  try {
    // Staff go to the console even when the link asked for the student app.
    await signIn(page, owner.email, owner.password, "/dashboard");
    await expect(page).toHaveURL(/\/owner$/);
    await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
    // Signed in already: the sign-in page forwards to the console.
    await page.goto("/login");
    await expect(page).toHaveURL(/\/owner$/);

    await page.context().clearCookies();
    // A student who follows a console link lands in the student app instead.
    await signIn(page, student.email, student.password, "/owner/students");
    await expect(page).toHaveURL(/\/dashboard$/);
    for (const p of [
      "/owner",
      "/owner/students",
      "/owner/admins",
      "/owner/settings",
      "/owner/curriculum",
    ]) {
      const res = await page.goto(p);
      expect(res?.status(), p).toBe(404);
      await expect(page.getByRole("navigation", { name: /Owner console/ })).toHaveCount(0);
    }
  } finally {
    await deleteUser(owner.id);
    await deleteUser(student.id);
  }
});

test("the owner grants and revokes an administrator role, and it is audited", async ({
  page,
}, info) => {
  const owner = await createConfirmedUser();
  await grantRole(owner.id, "super_admin");
  const candidate = await createConfirmedUser();
  try {
    await signIn(page, owner.email, owner.password, "/owner/admins");
    await expect(page.getByRole("heading", { level: 1, name: "Administrators" })).toBeVisible();

    const find = page.getByRole("form", { name: "Find an account" });
    await find.getByLabel("Account e-mail (exact)").fill(candidate.email);
    await find.getByRole("button", { name: "Find account" }).click();
    const grant = page.getByRole("form", { name: "Grant a staff role" });
    await expect(grant).toBeVisible();
    // The Owner role is never offered.
    await expect(grant.getByRole("option", { name: /^Owner/ })).toHaveCount(0);
    await grant.getByLabel("Staff role").selectOption("support");
    await grant.getByRole("button", { name: "Grant role" }).click();
    await expect(grant.getByRole("status")).toContainText("Role granted");

    await page.reload();
    const roles = page.getByRole("list", { name: `Roles of ${candidate.email}` });
    await expect(roles).toContainText("Support");
    // The owner's own row offers no change to their own roles.
    await expect(
      page.getByText("Owner accounts are provisioned and removed outside the app.").first(),
    ).toBeVisible();

    await page
      .getByRole("form", { name: `Revoke Support from ${candidate.email}` })
      .getByRole("button", { name: "Revoke" })
      .click();
    await expect(page.getByRole("list", { name: `Roles of ${candidate.email}` })).toHaveCount(0, {
      timeout: 10_000,
    });

    await page.goto("/owner/audit?entity=user_roles");
    await expect(page.getByRole("region", { name: "Audit log entries" })).toContainText(
      "user_roles",
    );
    expect(info.project.name).toBeTruthy();
  } finally {
    await deleteUser(owner.id);
    await deleteUser(candidate.id);
  }
});

test("support suspends a student, the student is locked out, and support reactivates", async ({
  browser,
}) => {
  const support = await createConfirmedUser();
  await grantRole(support.id, "support");
  const student = await createConfirmedUser();
  const staffContext = await browser.newContext();
  const studentContext = await browser.newContext();
  try {
    const staffPage = await staffContext.newPage();
    const studentPage = await studentContext.newPage();
    await signIn(studentPage, student.email, student.password, "/dashboard");
    await expect(studentPage).toHaveURL(/\/(dashboard|onboarding)/);

    await signIn(staffPage, support.email, support.password, "/owner/students");
    await expect(staffPage).toHaveURL(/\/owner\/students$/);
    const search = staffPage.getByRole("search", { name: "Search students" });
    await search.getByLabel("Name or e-mail").fill(student.email);
    await search.getByRole("button", { name: "Search" }).click();
    // Wait for the filtered list, then open exactly this student's row (other
    // tests create students in parallel).
    await expect(staffPage).toHaveURL(/[?&]q=/);
    const row = staffPage.getByRole("row").filter({ hasText: student.email });
    await expect(row).toHaveCount(1);
    await row.getByRole("link").click();
    await expect(staffPage.getByText(student.email)).toBeVisible();
    // Private details are not shown.
    await expect(staffPage.getByText(/date of birth/i)).toHaveCount(0);

    const suspend = staffPage.getByRole("form", { name: "Suspend account" });
    await suspend.getByLabel("Reason (required)").fill("End-to-end suspension test");
    await suspend.getByRole("checkbox").check();
    await suspend.getByRole("button", { name: "Suspend account" }).click();
    // The page re-renders with the account suspended and the reason shown.
    await expect(staffPage.getByRole("form", { name: "Reactivate account" })).toBeVisible();
    await expect(staffPage.getByText(/End-to-end suspension test/)).toBeVisible();

    // The student's existing session can no longer use the app.
    await studentPage.goto("/progress");
    await expect(studentPage).toHaveURL(/\/(account-suspended|login\?)/);
    await studentContext.clearCookies();
    await signIn(studentPage, student.email, student.password, "/dashboard");
    await expect(
      studentPage.getByRole("form", { name: "Sign in with email" }).getByRole("alert"),
    ).toContainText("suspended");

    await staffPage.reload();
    await staffPage.getByRole("form", { name: "Reactivate account" }).getByRole("button").click();
    await expect(staffPage.getByRole("form", { name: "Suspend account" })).toBeVisible({
      timeout: 10_000,
    });
    await signIn(studentPage, student.email, student.password, "/dashboard");
    await expect(studentPage).toHaveURL(/\/(dashboard|onboarding)/);
  } finally {
    await staffContext.close();
    await studentContext.close();
    await deleteUser(support.id);
    await deleteUser(student.id);
  }
});

test("a content admin manages curriculum but not owner-only sections", async ({ page }) => {
  const admin = await createConfirmedUser();
  await grantRole(admin.id, "content_admin");
  try {
    await signIn(page, admin.email, admin.password, "/owner");
    await expect(page.getByText("Admin access")).toBeVisible();
    await page.goto("/owner/curriculum?track=CBSE");
    await expect(page.getByRole("heading", { level: 1, name: "Curriculum" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Syllabus versions" })).toBeVisible();
    // Confirming a syllabus is the Owner's decision.
    await expect(page.getByText("Confirm this version…")).toHaveCount(0);

    await page.goto("/owner/content");
    await expect(page.getByRole("heading", { name: "Questions by track and stage" })).toBeVisible();
    await expect(page.getByText("No chapter-notes data model yet")).toBeVisible();

    for (const p of ["/owner/admins", "/owner/settings", "/owner/students"]) {
      await page.goto(p);
      await expect(
        page.getByText("You do not have permission to open this section"),
        p,
      ).toBeVisible();
    }
  } finally {
    await deleteUser(admin.id);
  }
});

test("an expired or ended session is sent to sign in with an explanation", async ({
  page,
  context,
}) => {
  const student = await createConfirmedUser();
  try {
    await signIn(page, student.email, student.password, "/dashboard");
    await expect(page).toHaveURL(/\/(dashboard|onboarding)/);
    // Corrupt the session cookie, as an expired or revoked session would leave it.
    const cookies = await context.cookies();
    const auth = cookies.filter((c) => /^sb-[a-z0-9]+-auth-token/.test(c.name));
    expect(auth.length).toBeGreaterThan(0);
    await context.addCookies(auth.map((c) => ({ ...c, value: "base64-eyJleHBpcmVkIjp0cnVlfQ" })));
    await page.goto("/progress");
    await expect(page).toHaveURL(/\/login\?.*reason=expired/);
    await expect(
      page.getByText("Your session has ended. Sign in again to continue."),
    ).toBeVisible();
  } finally {
    await deleteUser(student.id);
  }
});

test("no service-role key or JWT secret reaches the browser bundle", async ({}, info) => {
  test.skip(info.project.name !== "desktop", "one scan is enough");
  const raw = execFileSync("npx", ["supabase", "status", "-o", "json"], { encoding: "utf8" });
  const status = JSON.parse(raw.slice(raw.indexOf("{"))) as Record<string, string>;
  const secrets = [status.SERVICE_ROLE_KEY, status.SECRET_KEY, status.JWT_SECRET].filter(
    (s): s is string => typeof s === "string" && s.length > 10,
  );
  expect(secrets.length).toBeGreaterThan(0);
  const root = path.resolve(".next/static");
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = path.join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(js|css|html|json)$/.test(name)) files.push(p);
    }
  };
  walk(root);
  expect(files.length).toBeGreaterThan(0);
  for (const f of files) {
    const text = readFileSync(f, "utf8");
    for (const s of secrets) expect(text.includes(s), f).toBe(false);
    expect(/service_role/.test(text), f).toBe(false);
  }
});
