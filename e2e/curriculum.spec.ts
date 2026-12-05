import { expect, test, type Page } from "@playwright/test";
import { createConfirmedUser, deleteUser } from "../src/test/local-supabase";

// ADR-033: no track is active yet. Visitors see none; synthetic accounts and
// staff see the internal tracks (CBSE, JEE Main, NEET (UG)); JEE Advanced is
// planned and hidden from everyone outside the control centre.

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login?next=%2Fcurriculum");
  const form = page.getByRole("form", { name: "Sign in with email" });
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Password").fill(password);
  await form.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/curriculum$/);
}

test("visitors see no exam track while none is active", async ({ page, request }) => {
  const res = await request.get("/api/v1/curriculum/tracks");
  expect(res.status()).toBe(200);
  expect(((await res.json()) as { data: unknown[] }).data).toEqual([]);
  await page.goto("/curriculum");
  await expect(page.getByText("No exam track is open yet.")).toBeVisible();
});

test.describe("signed in with a synthetic account", () => {
  let user: { id: string; email: string; password: string };
  test.beforeEach(async ({ page }) => {
    user = await createConfirmedUser();
    await signIn(page, user.email, user.password);
  });
  test.afterEach(async () => {
    await deleteUser(user.id);
  });

  test("the curriculum API lists internal tracks, syllabus trees and chapters", async ({
    page,
  }) => {
    const res = await page.request.get("/api/v1/curriculum/tracks");
    expect(res.status()).toBe(200);
    const { data } = (await res.json()) as {
      data: { code: string; versions: { status: string }[] }[];
    };
    expect(data.map((t) => t.code)).toEqual(["CBSE", "JEE_MAIN", "NEET_UG"]);
    expect(data.find((t) => t.code === "NEET_UG")?.versions[0]?.status).toBe("draft");

    const ok = await page.request.get("/api/v1/curriculum/tracks/JEE_MAIN/syllabus");
    expect(ok.status()).toBe(200);
    const tree = (await ok.json()) as { data: { counts: { units: number } } };
    expect(tree.data.counts.units).toBe(54);

    const missing = await page.request.get("/api/v1/curriculum/tracks/NOPE/syllabus");
    expect(missing.status()).toBe(404);
    expect(await missing.json()).toEqual({
      error: { code: "not_found", message: "Unknown exam track." },
    });

    const chapter = await page.request.get("/api/v1/curriculum/chapters/cbse-phy-11-c01");
    expect(chapter.status()).toBe(200);
    const ch = (await chapter.json()) as { data: { usedBy: { trackCode: string }[] } };
    expect(ch.data.usedBy.map((u) => u.trackCode)).toEqual(["CBSE"]);
  });

  test("the curriculum pages show draft status, gaps and official sources", async ({ page }) => {
    await expect(page.getByRole("heading", { name: "JEE Main" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "JEE Advanced" })).toHaveCount(0);

    await page.getByRole("link", { name: "CBSE 2026-27" }).click();
    await expect(page).toHaveURL(/\/curriculum\/CBSE$/);
    await expect(page.getByText("Draft · not yet confirmed")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Known gaps" })).toBeVisible();
    await expect(page.getByText("59 units, 105 chapters, 151 topic entries.")).toBeVisible();

    const physics = page.getByRole("region", { name: "Physics" });
    await physics.getByText("Physical World and Measurements").click();
    await expect(physics.getByText("Units and Measurements")).toBeVisible();
    await expect(page.getByRole("link", { name: /Physics \(042\)/ })).toHaveAttribute(
      "href",
      /^https:\/\/cbseacademic\.nic\.in\//,
    );
  });
});
