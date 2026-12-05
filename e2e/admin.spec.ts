import { expect, test, type Page } from "@playwright/test";
import { createConfirmedUser, deleteUser, grantRole } from "../src/test/local-supabase";

// PF-1: the control centre is reachable only with admin.access, does not
// reveal itself to students, and both shells are navigable. Synthetic users only.

async function signIn(page: Page, email: string, password: string, next: string) {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  const form = page.getByRole("form", { name: "Sign in with email" });
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Password").fill(password);
  await form.getByRole("button", { name: "Sign in" }).click();
}

/** On narrow screens the navigation sits behind the Menu disclosure. */
async function openMenuIfCollapsed(page: Page) {
  const menu = page.locator("summary", { hasText: "Menu" });
  if (await menu.isVisible()) await menu.click();
}

test("signed-out visitors are sent to sign in", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login\?next=(%2F|\/)admin$/);
});

test("a student gets a 404 at /admin and no staff link", async ({ page }) => {
  const student = await createConfirmedUser();
  try {
    await signIn(page, student.email, student.password, "/dashboard");
    await expect(page).toHaveURL(/\/dashboard$/);
    await openMenuIfCollapsed(page);
    await expect(page.getByRole("navigation", { name: /Student/ }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Control centre" })).toHaveCount(0);
    const res = await page.goto("/admin");
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Overview" })).toHaveCount(0);
  } finally {
    await deleteUser(student.id);
  }
});

test("the owner sees the control centre with honest module status", async ({ page }) => {
  const owner = await createConfirmedUser();
  await grantRole(owner.id, "super_admin");
  try {
    await signIn(page, owner.email, owner.password, "/admin");
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Decisions waiting for you" })).toBeVisible();
    await expect(page.getByText("Activating an exam track for students")).toBeVisible();
    await expect(page.getByText("Off", { exact: true }).first()).toBeVisible();

    await openMenuIfCollapsed(page);
    const nav = page.getByRole("navigation", { name: /Control centre/ }).first();
    await expect(nav.getByRole("link", { name: "Overview" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    // Planned modules are listed but are not links.
    await expect(nav.getByText("Question bank")).toBeVisible();
    await expect(nav.getByRole("link", { name: "Question bank" })).toHaveCount(0);
  } finally {
    await deleteUser(owner.id);
  }
});

test("support staff do not see the audit log or content modules", async ({ page }) => {
  const support = await createConfirmedUser();
  await grantRole(support.id, "support");
  try {
    await signIn(page, support.email, support.password, "/admin");
    await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
    await openMenuIfCollapsed(page);
    const nav = page.getByRole("navigation", { name: /Control centre/ }).first();
    await expect(nav.getByText("Students")).toBeVisible();
    await expect(nav.getByText("Audit log")).toHaveCount(0);
    await expect(nav.getByText("Question bank")).toHaveCount(0);
  } finally {
    await deleteUser(support.id);
  }
});

test("the narrow-screen menu closes after navigation and on Escape", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "the menu exists only on narrow screens");
  const student = await createConfirmedUser();
  try {
    await signIn(page, student.email, student.password, "/dashboard");
    await expect(page).toHaveURL(/\/dashboard$/);
    const menu = page.locator("details", { has: page.locator("summary", { hasText: "Menu" }) });
    await menu.locator("summary").click();
    await expect(menu).toHaveAttribute("open", "");
    await page.keyboard.press("Escape");
    await expect(menu).not.toHaveAttribute("open", "");
    await expect(menu.locator("summary")).toBeFocused();

    await menu.locator("summary").click();
    await menu.getByRole("link", { name: "Practice" }).click();
    await expect(page).toHaveURL(/\/practice$/);
    await expect(menu).not.toHaveAttribute("open", "");
  } finally {
    await deleteUser(student.id);
  }
});

test("PF-2 read-only pages: the owner sees each one, support is refused", async ({ page }) => {
  const owner = await createConfirmedUser();
  await grantRole(owner.id, "super_admin");
  try {
    await signIn(page, owner.email, owner.password, "/admin");
    await expect(page.getByRole("heading", { name: "Platform figures" })).toBeVisible();
    await expect(page.getByText("Synthetic students")).toBeVisible();

    await page.goto("/admin/exams");
    await expect(page.getByRole("heading", { level: 1, name: "Examinations" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "JEE Main" })).toBeVisible();
    await expect(page.getByText("Read-only · configuration editing next")).toBeVisible();

    await page.goto("/admin/knowledge");
    await expect(page.getByRole("heading", { level: 1, name: "Knowledge Layer" })).toBeVisible();
    await expect(
      page.getByRole("region", { name: /by store and validation status/ }),
    ).toBeVisible();

    await page.goto("/admin/engine");
    await expect(page.getByRole("heading", { level: 1, name: "Engine" })).toBeVisible();
    await expect(page.getByText("Gate not met").first()).toBeVisible();

    await page.goto("/admin/audit");
    await expect(page.getByRole("heading", { level: 1, name: "Audit log" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Audit log entries" })).toBeVisible();
  } finally {
    await deleteUser(owner.id);
  }

  const support = await createConfirmedUser();
  await grantRole(support.id, "support");
  try {
    await page.context().clearCookies();
    await signIn(page, support.email, support.password, "/admin");
    await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Platform figures" })).toHaveCount(0);
    // The page-level guard renders the not-found page and no data. (The HTTP
    // status can be 200 here because the shell has already streamed.)
    for (const [path, heading] of [
      ["/admin/exams", "Examinations"],
      ["/admin/knowledge", "Knowledge Layer"],
      ["/admin/audit", "Audit log"],
    ] as const) {
      await page.goto(path);
      await expect(page.getByText("This page could not be found."), path).toBeVisible();
      await expect(page.getByRole("heading", { level: 1, name: heading })).toHaveCount(0);
    }
  } finally {
    await deleteUser(support.id);
  }
});
