import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { createConfirmedUser, deleteUser } from "../src/test/local-supabase";
import { onboard, signIn } from "./student";

// JEE short notes (controlled preview): Home → subject → learning options →
// Short Notes → chapter → read / download, for all three subjects. The
// server must run with EIE_STUDY_NOTES_PREVIEW=1 (playwright.config.ts).

type Chapter = { number: number; slug: string; title: string; pages: number; sha256: string };
type Subject = {
  code: string;
  name: string;
  chapters: Chapter[];
  appendix: { sha256: string };
};
const manifest = JSON.parse(readFileSync("content/study-notes/jee/manifest.json", "utf8")) as {
  subjects: Subject[];
};
const subject = (code: string) => manifest.subjects.find((s) => s.code === code)!;
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

async function readerReady(page: Page, pages: number) {
  const frame = page.locator("[data-state]");
  await expect(frame).toHaveAttribute("data-state", "ready", { timeout: 20_000 });
  await expect(page.locator("canvas[data-page]")).toHaveCount(pages);
  // Every page has drawn something (not a blank canvas): at least the red
  // review footer, which is on every page. Some last pages hold only a line.
  const inked = await page.locator("canvas[data-page]").evaluateAll((els) =>
    els.map((el) => {
      const c = el as HTMLCanvasElement;
      const data = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
      let dark = 0;
      for (let i = 0; i < data.length; i += 16)
        if (data[i]! < 235 || data[i + 1]! < 235 || data[i + 2]! < 235) dark++;
      return dark;
    }),
  );
  for (const n of inked) expect(n).toBeGreaterThan(20);
}

test("short notes: subject → options → chapters → read, download, previous/next", async ({
  page,
}, info) => {
  const user = await createConfirmedUser();
  try {
    await signIn(page, user.email, user.password);
    await onboard(page, /^JEE Main/);

    // Home offers the three subjects.
    const study = page.getByRole("region", { name: "Study by subject" });
    await expect(study.getByRole("link")).toHaveCount(4);
    await expect(study.getByText("AI-drafted · not reviewed")).toBeVisible();
    await study.getByRole("link", { name: /Physics/ }).click();
    await expect(page).toHaveURL(/\/study\/physics$/);

    // Learning options: three, only Short Notes is a link; no chapter list yet.
    const options = page.getByRole("list", { name: "Learning options" });
    await expect(options.getByRole("listitem")).toHaveCount(3);
    await expect(options.getByRole("link")).toHaveCount(1);
    for (const label of ["Chapter-wise Quiz", "Overall Quiz"]) {
      const card = options.getByRole("listitem").filter({ hasText: label });
      await expect(card.getByText("Coming soon")).toBeVisible();
      await expect(card.getByRole("link")).toHaveCount(0);
      await expect(card.locator("[aria-disabled='true']")).toHaveCount(1);
    }
    await expect(page.getByText("Kinematics")).toHaveCount(0);
    // The quiz routes do not exist yet: a typed URL is a plain 404, not a fake quiz.
    expect((await page.request.get("/study/physics/chapter-quiz")).status()).toBe(404);
    expect((await page.request.get("/study/physics/overall-quiz")).status()).toBe(404);

    await options.getByRole("link", { name: /Short Notes/ }).click();
    await expect(page).toHaveURL(/\/study\/physics\/notes$/);

    // Every subject's chapter list matches the manifest, in order.
    for (const code of ["physics", "chemistry", "mathematics"]) {
      const s = subject(code);
      await page.goto(`/study/${code}/notes`);
      await expect(page.getByRole("heading", { level: 1, name: "Choose a chapter" })).toBeVisible();
      const links = page.getByRole("list", { name: "Chapter list" }).getByRole("link");
      await expect(links).toHaveCount(s.chapters.length);
      for (const [i, c] of s.chapters.entries()) {
        await expect(links.nth(i)).toHaveAttribute("href", `/study/${code}/notes/${c.slug}`);
        await expect(links.nth(i)).toContainText(c.title);
      }
      await expect(page.getByRole("complementary", { name: "Review status" })).toContainText(
        "not yet reviewed",
      );
    }

    // Read chapter 2 of each subject; previous/next and the way back.
    for (const code of ["physics", "chemistry", "mathematics"]) {
      const s = subject(code);
      const [first, second, third] = s.chapters;
      await page.goto(`/study/${code}/notes`);
      await page
        .getByRole("link", { name: new RegExp(second!.title.replace(/[()]/g, ".")) })
        .click();
      await expect(page).toHaveURL(new RegExp(`/study/${code}/notes/${second!.slug}$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(second!.title);
      await readerReady(page, second!.pages);

      const nav = page.getByRole("navigation", { name: "Chapters" });
      await nav.getByRole("link", { name: /Next chapter/ }).click();
      await expect(page).toHaveURL(new RegExp(`/notes/${third!.slug}$`));
      await readerReady(page, third!.pages);
      await nav.getByRole("link", { name: /Previous chapter/ }).click();
      await expect(page).toHaveURL(new RegExp(`/notes/${second!.slug}$`));
      await nav.getByRole("link", { name: /Previous chapter/ }).click();
      await expect(page).toHaveURL(new RegExp(`/notes/${first!.slug}$`));
      await expect(nav.getByRole("link", { name: /Previous chapter/ })).toHaveCount(0);

      // Download gives exactly the chapter file.
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.getByRole("link", { name: "Download PDF" }).click(),
      ]);
      expect(download.suggestedFilename()).toMatch(/^EIE-JEE-.+-AI-draft\.pdf$/);
      const saved = readFileSync(await download.path());
      expect(saved.subarray(0, 5).toString()).toBe("%PDF-");
      expect(sha(saved)).toBe(first!.sha256);

      await page.getByRole("link", { name: "All chapters" }).click();
      await expect(page).toHaveURL(new RegExp(`/study/${code}/notes$`));
    }

    // The last chapter leads back to the list instead of a next chapter.
    const maths = subject("mathematics");
    const last = maths.chapters.at(-1)!;
    await page.goto(`/study/mathematics/notes/${last.slug}`);
    const nav = page.getByRole("navigation", { name: "Chapters" });
    await expect(nav.getByRole("link", { name: /Next chapter/ })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: /Back to the chapter list/ })).toBeVisible();

    // Mobile: nothing overflows the viewport sideways at fit-to-width.
    if (info.project.name === "mobile") {
      await readerReady(page, last.pages);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);
    }
  } finally {
    await deleteUser(user.id);
  }
});

test("short notes: every chapter file and appendix is served intact to a JEE student", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "file checks run once");
  test.setTimeout(300_000);
  const user = await createConfirmedUser();
  try {
    await signIn(page, user.email, user.password);
    await onboard(page, /^JEE Main/);
    for (const s of manifest.subjects) {
      for (const c of s.chapters) {
        const res = await page.request.get(`/api/v1/study-notes/${s.code}/${c.slug}/file`);
        expect(res.status(), c.slug).toBe(200);
        expect(res.headers()["content-type"]).toBe("application/pdf");
        expect(res.headers()["content-disposition"]).toMatch(/^inline;/);
        expect(res.headers()["cache-control"]).toMatch(/^private/);
        expect(sha(await res.body()), c.slug).toBe(c.sha256);
      }
      const appendix = await page.request.get(`/api/v1/study-notes/${s.code}/review-appendix/file`);
      expect(sha(await appendix.body())).toBe(s.appendix.sha256);
      const dl = await page.request.get(
        `/api/v1/study-notes/${s.code}/${s.chapters[0]!.slug}/file?download=1`,
      );
      expect(dl.headers()["content-disposition"]).toMatch(/^attachment; filename="EIE-JEE-/);
    }
    // Every chapter renders in the reader.
    for (const s of manifest.subjects)
      for (const c of s.chapters) {
        await page.goto(`/study/${s.code}/notes/${c.slug}`);
        await readerReady(page, c.pages);
      }
    // Unknown subjects, chapters and path tricks are 404s.
    for (const path of [
      "/api/v1/study-notes/biology/kinematics/file",
      "/api/v1/study-notes/physics/no-such-chapter/file",
      "/api/v1/study-notes/physics/..%2F..%2Fmanifest.json/file",
      "/api/v1/study-notes/physics/..%2Fchemistry%2F01-some-basic-concepts-of-chemistry/file",
    ])
      expect((await page.request.get(path)).status(), path).toBe(404);
    expect((await page.goto("/study/biology"))?.status()).toBe(404);
    expect((await page.goto("/study/physics/notes/no-such-chapter"))?.status()).toBe(404);
  } finally {
    await deleteUser(user.id);
  }
});

test("short notes: signed-out visitors and non-JEE students cannot open them", async ({ page }) => {
  const file = "/api/v1/study-notes/physics/kinematics/file";
  // Signed out: the PDF is refused and the pages ask for sign-in.
  const anon = await page.request.get(file);
  expect(anon.status()).toBe(401);
  expect((await anon.body()).subarray(0, 5).toString()).not.toBe("%PDF-");
  await page.goto("/study/physics/notes/kinematics");
  await expect(page).toHaveURL(/\/login\?next=%2Fstudy%2Fphysics%2Fnotes%2Fkinematics$/);

  // A NEET student: no Home entry, an explanation on /study, no PDF.
  const user = await createConfirmedUser();
  try {
    await signIn(page, user.email, user.password);
    await onboard(page, /^NEET \(UG\)/);
    await expect(page.getByRole("region", { name: "Study by subject" })).toHaveCount(0);
    await page.goto("/study");
    await expect(page.getByText("Short notes are for JEE students")).toBeVisible();
    await page.goto("/study/physics/notes/kinematics");
    await expect(page).toHaveURL(/\/study$/);
    expect((await page.request.get(file)).status()).toBe(403);
  } finally {
    await deleteUser(user.id);
  }
});
