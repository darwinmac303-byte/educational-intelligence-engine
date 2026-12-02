import { expect, test } from "@playwright/test";

test.describe("curriculum API", () => {
  test("lists tracks with versions and gaps", async ({ request }) => {
    const res = await request.get("/api/v1/curriculum/tracks");
    expect(res.status()).toBe(200);
    const { data } = (await res.json()) as {
      data: { code: string; versions: { status: string }[]; trackGaps: string[] }[];
    };
    expect(data.map((t) => t.code)).toEqual(["CBSE", "JEE_MAIN", "JEE_ADV", "NEET_UG"]);
    expect(data.find((t) => t.code === "JEE_ADV")?.trackGaps[0]).toContain("not been collected");
    expect(data.find((t) => t.code === "NEET_UG")?.versions[0]?.status).toBe("draft");
  });

  test("returns a syllabus tree and a JSON 404 for unknown tracks", async ({ request }) => {
    const ok = await request.get("/api/v1/curriculum/tracks/JEE_MAIN/syllabus");
    expect(ok.status()).toBe(200);
    const { data } = (await ok.json()) as { data: { counts: { units: number } } };
    expect(data.counts.units).toBe(54);

    const missing = await request.get("/api/v1/curriculum/tracks/NOPE/syllabus");
    expect(missing.status()).toBe(404);
    expect(await missing.json()).toEqual({
      error: { code: "not_found", message: "Unknown exam track." },
    });
  });

  test("shows a chapter and the syllabus that maps it", async ({ request }) => {
    const res = await request.get("/api/v1/curriculum/chapters/cbse-phy-11-c01");
    expect(res.status()).toBe(200);
    const { data } = (await res.json()) as { data: { usedBy: { trackCode: string }[] } };
    expect(data.usedBy.map((u) => u.trackCode)).toEqual(["CBSE"]);
  });
});

test("the curriculum pages show draft status, gaps and official sources", async ({ page }) => {
  await page.goto("/curriculum");
  await expect(page.getByRole("heading", { name: "JEE Advanced" })).toBeVisible();
  await expect(page.getByText("No syllabus version yet")).toBeVisible();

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
