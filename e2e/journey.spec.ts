import { expect, test, type Page } from "@playwright/test";
import { createConfirmedUser, deleteUser } from "../src/test/local-supabase";

// Student-journey validation with synthetic users only: two students, one
// attempt, and the boundaries between them.

async function signIn(page: Page, email: string, password: string, next = "/practice") {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  const form = page.getByRole("form", { name: "Sign in with email" });
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Password").fill(password);
  await form.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(new RegExp(`${next.replace(/\//g, "\\/")}$`));
}

test("students cannot see each other's attempts, and cross-site writes are refused", async ({
  browser,
}) => {
  const alice = await createConfirmedUser();
  const bob = await createConfirmedUser();
  const aliceCtx = await browser.newContext();
  const bobCtx = await browser.newContext();
  try {
    const a = await aliceCtx.newPage();
    await signIn(a, alice.email, alice.password);

    // Alice starts a practice set through the API (same-origin request).
    const started = await a.request.post("/api/v1/attempts", {
      data: { track: "JEE_MAIN", mode: "practice", subject: "physics", count: 2 },
      headers: { origin: new URL(a.url()).origin },
    });
    expect(started.status()).toBe(201);
    const { data } = (await started.json()) as { data: { attemptId?: string; id?: string } };
    const attemptId = data.attemptId ?? data.id;
    expect(attemptId).toMatch(/^[0-9a-f-]{36}$/);
    expect((await a.request.get(`/api/v1/attempts/${attemptId}`)).status()).toBe(200);

    // A cross-site POST carrying Alice's cookies is refused before it reaches the handler.
    const forged = await a.request.post("/api/v1/attempts", {
      data: { track: "JEE_MAIN", mode: "practice", count: 1 },
      headers: { origin: "https://evil.example" },
    });
    expect(forged.status()).toBe(403);

    // Bob sees neither the attempt page nor the API record, and his list is empty.
    const b = await bobCtx.newPage();
    await signIn(b, bob.email, bob.password);
    expect((await b.request.get(`/api/v1/attempts/${attemptId}`)).status()).toBe(404);
    const bobList = (await (await b.request.get("/api/v1/attempts")).json()) as { data: unknown[] };
    expect(bobList.data).toEqual([]);
    const page = await b.goto(`/attempts/${attemptId}`);
    expect(page?.status()).toBe(404);

    // Bob's analytics for the track are his own: no evidence yet.
    const analytics = await b.request.get("/api/v1/analytics/tracks/JEE_MAIN");
    const body = JSON.stringify(await analytics.json());
    expect(body).not.toContain(alice.id);
  } finally {
    await aliceCtx.close();
    await bobCtx.close();
    await deleteUser(alice.id);
    await deleteUser(bob.id);
  }
});

test("signed-out API calls are refused and protected pages redirect", async ({ page, request }) => {
  expect((await request.get("/api/v1/attempts")).status()).toBe(401);
  expect((await request.get("/api/v1/analytics/tracks/NEET_UG")).status()).toBe(401);
  await page.goto("/attempts/00000000-0000-4000-8000-000000000000");
  await expect(page).toHaveURL(/\/login\?next=/);
});
