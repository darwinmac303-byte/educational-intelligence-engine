import { expect, test, type Page } from "@playwright/test";
import { createConfirmedUser, deleteUser, grantRole } from "../src/test/local-supabase";

// The owner console (/owner, formerly /admin) is reachable only with
// admin.access, does not reveal itself to students, and both shells are
// navigable. Synthetic users only.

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
  await page.goto("/owner");
  await expect(page).toHaveURL(/\/login\?next=(%2F|\/)owner$/);
});

test("a student gets a 404 at /owner and no staff link", async ({ page }) => {
  const student = await createConfirmedUser();
  try {
    await signIn(page, student.email, student.password, "/dashboard");
    await expect(page).toHaveURL(/\/dashboard$/);
    await openMenuIfCollapsed(page);
    await expect(page.getByRole("navigation", { name: /Student/ }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Owner console" })).toHaveCount(0);
    const res = await page.goto("/owner");
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Overview" })).toHaveCount(0);
  } finally {
    await deleteUser(student.id);
  }
});

test("the owner sees the console with honest module status", async ({ page }) => {
  const owner = await createConfirmedUser();
  await grantRole(owner.id, "super_admin");
  try {
    await signIn(page, owner.email, owner.password, "/owner");
    await expect(page).toHaveURL(/\/owner$/);
    await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Decisions waiting for you" })).toBeVisible();
    await expect(page.getByText("Activating an exam track for students")).toBeVisible();
    await expect(page.getByText("Off", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Owner access")).toBeVisible();

    await openMenuIfCollapsed(page);
    const nav = page.getByRole("navigation", { name: /Owner console/ }).first();
    await expect(nav.getByRole("link", { name: "Overview" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    // Planned modules are listed but are not links.
    await expect(nav.getByText("Review queue")).toBeVisible();
    await expect(nav.getByRole("link", { name: "Review queue" })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Question bank" })).toBeVisible();
  } finally {
    await deleteUser(owner.id);
  }
});

test("support staff do not see the audit log or content modules", async ({ page }) => {
  const support = await createConfirmedUser();
  await grantRole(support.id, "support");
  try {
    await signIn(page, support.email, support.password, "/owner");
    await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
    await openMenuIfCollapsed(page);
    const nav = page.getByRole("navigation", { name: /Owner console/ }).first();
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

    // Practice, Tests and the other main pages are bottom tabs; the menu holds the rest.
    await menu.locator("summary").click();
    await menu.getByRole("link", { name: "History" }).click();
    await expect(page).toHaveURL(/\/history$/);
    await expect(menu).not.toHaveAttribute("open", "");
  } finally {
    await deleteUser(student.id);
  }
});

test("PF-2 read-only pages: the owner sees each one, support is refused", async ({ page }) => {
  const owner = await createConfirmedUser();
  await grantRole(owner.id, "super_admin");
  try {
    await signIn(page, owner.email, owner.password, "/owner");
    await expect(page.getByRole("heading", { name: "Platform figures" })).toBeAttached();
    await expect(page.getByText("Registered students")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Examination tracks" })).toBeVisible();

    await page.goto("/owner/exams");
    await expect(page.getByRole("heading", { level: 1, name: "Examinations" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "JEE Main" })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Configuration/ }).first()).toBeVisible();

    await page.goto("/owner/knowledge");
    await expect(page.getByRole("heading", { level: 1, name: "Knowledge Layer" })).toBeVisible();
    await expect(
      page.getByRole("region", { name: /by store and validation status/ }),
    ).toBeVisible();

    await page.goto("/owner/engine");
    await expect(page.getByRole("heading", { level: 1, name: "Engine" })).toBeVisible();
    await expect(page.getByText("Gate not met").first()).toBeVisible();

    await page.goto("/owner/audit");
    await expect(page.getByRole("heading", { level: 1, name: "Audit log" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Audit log entries" })).toBeVisible();
  } finally {
    await deleteUser(owner.id);
  }

  const support = await createConfirmedUser();
  await grantRole(support.id, "support");
  try {
    await page.context().clearCookies();
    await signIn(page, support.email, support.password, "/owner");
    await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Platform figures" })).toHaveCount(0);
    // Staff without a section's permission get the permission-denied state
    // and no data. (The HTTP status can be 200 here because the shell has
    // already streamed.)
    for (const [path, heading] of [
      ["/owner/exams", "Examinations"],
      ["/owner/knowledge", "Knowledge Layer"],
      ["/owner/audit", "Audit log"],
      ["/owner/admins", "Administrators"],
      ["/owner/settings", "Settings"],
    ] as const) {
      await page.goto(path);
      await expect(
        page.getByText("You do not have permission to open this section"),
        path,
      ).toBeVisible();
      await expect(page.getByRole("heading", { level: 1, name: heading })).toHaveCount(0);
    }
  } finally {
    await deleteUser(support.id);
  }
});

test("exam configuration: versioned, validated, and never activated automatically", async ({
  page,
}, testInfo) => {
  // One track per browser project so parallel runs do not share a draft.
  const [code, name] =
    testInfo.project.name === "mobile" ? ["NEET_UG", "NEET (UG)"] : ["JEE_MAIN", "JEE Main"];
  const owner = await createConfirmedUser();
  await grantRole(owner.id, "super_admin");
  try {
    await signIn(page, owner.email, owner.password, `/owner/exams/${code}`);
    await expect(
      page.getByRole("heading", { level: 1, name: `${name} configuration` }),
    ).toBeVisible();
    const status = page.getByRole("form", { name: "Change track status" });
    await expect(page.getByText("Internal", { exact: true }).first()).toBeVisible();

    // A draft left by an interrupted earlier run is discarded first.
    const leftover = page.getByRole("form", { name: /^Discard draft/ });
    if (await leftover.count()) {
      await leftover.getByRole("button").click();
      await expect(leftover).toHaveCount(0);
    }

    // Each successful action re-renders the page, so the next state is checked.
    await page.getByRole("form", { name: "Start an empty draft" }).getByRole("button").click();
    const editor = page.getByRole("form", { name: /^Edit draft v\d+$/ });
    await expect(editor).toBeVisible();
    await editor.getByLabel("Class 12").check();
    await editor.getByLabel("Single-correct MCQ").check();
    // Validation before save: the database refuses an inverted integer range.
    await editor.getByLabel("Smallest integer answer").fill("10");
    await editor.getByLabel("Largest integer answer").fill("1");
    await editor.getByRole("button", { name: "Save draft" }).click();
    await expect(editor.getByRole("alert")).toContainText(
      "integer_min is greater than integer_max",
    );
    await editor.getByLabel("Smallest integer answer").fill("0");
    await editor.getByLabel("Largest integer answer").fill("99");
    await editor.getByLabel("Syllabus version").selectOption({ index: 1 });
    await editor.getByRole("button", { name: "Save draft" }).click();
    await expect(editor.getByRole("status")).toContainText("Draft saved.");

    await page
      .getByRole("form", { name: /^Publish draft/ })
      .getByRole("button")
      .click();
    await expect(editor).toHaveCount(0);

    // Publishing did not put the version into use or open the track.
    const versions = page.getByRole("region", { name: `Configuration versions for ${name}` });
    await expect(versions.getByText("Published").first()).toBeVisible();
    await expect(page.getByText("Internal", { exact: true }).first()).toBeVisible();

    const adopt = page.getByRole("form", { name: /^Put v\d+ into use$/ }).first();
    const adopted = (await adopt.getAttribute("aria-label"))?.match(/v\d+/)?.[0] ?? "";
    await adopt.getByRole("button").click();
    await expect(versions.getByRole("row", { name: new RegExp(`^${adopted}`) })).toContainText(
      "In use",
    );

    // Opening the track needs a syllabus confirmed by a person; the seeded one is a draft.
    await status.getByLabel("New status").selectOption("active");
    await status.getByLabel("Reason (recorded in the audit log)").fill("end-to-end test attempt");
    await status.getByRole("button", { name: "Change status" }).click();
    await expect(status.getByRole("alert")).toContainText("confirmed by a person");
    await page.reload();
    await expect(page.getByText("Internal", { exact: true }).first()).toBeVisible();
  } finally {
    await deleteUser(owner.id);
  }
});
