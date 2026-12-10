import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  createConfirmedUser,
  createSignedInUser,
  deleteUser,
  grantRole,
} from "../src/test/local-supabase";

// PF-4: staff upload a synthetic document; it is recorded, classified and
// left awaiting rights. Nothing is approved by uploading.

test("library: upload, duplicate refusal, classify, and nothing approved", async ({ page }) => {
  const staff = await createConfirmedUser();
  await grantRole(staff.id, "content_admin");
  try {
    await page.goto("/login?next=%2Fowner%2Flibrary");
    const form = page.getByRole("form", { name: "Sign in with email" });
    await form.getByLabel("Email").fill(staff.email);
    await form.getByLabel("Password").fill(staff.password);
    await form.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Library" })).toBeVisible();

    const body = Buffer.from(`Synthetic notes ${randomUUID()}\n`);
    const upload = page.getByRole("form", { name: "Upload a document" });
    await upload
      .getByLabel("File")
      .setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: body });
    await upload.getByLabel("Provenance").selectOption("owner_supplied_pending");
    await upload.getByLabel(/Where it came from/).fill("Synthetic e2e source");
    await upload.getByRole("button", { name: "Upload" }).click();

    await expect(page.getByRole("heading", { level: 1, name: "notes.txt" })).toBeVisible();
    await expect(page.getByText("Uploaded", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("this record is not approved material")).toBeVisible();

    const classify = page.getByRole("form", { name: "Classify this document" });
    await classify.getByLabel("Kind of material").selectOption("iit_foundation");
    await classify.getByLabel("Class 8").check();
    // Verified third-party needs a written comparison; the database refuses otherwise.
    await classify.getByLabel("Provenance").selectOption("third_party_verified");
    await classify.getByRole("button", { name: "Save classification" }).click();
    await expect(classify.getByRole("alert")).toContainText("item-by-item comparison");
    // Even with a comparison written out, the uploader cannot verify their own file.
    await classify.getByLabel(/Official document it was compared with/).fill("EIESRC__synthetic");
    await classify
      .getByLabel(/Item-by-item comparison/)
      .fill("Synthetic comparison: every one of the items agrees with the official document.");
    await classify.getByRole("button", { name: "Save classification" }).click();
    await expect(classify.getByRole("alert")).toContainText("Someone other than the uploader");
    await classify.getByLabel(/Official document it was compared with/).fill("");
    await classify.getByLabel(/Item-by-item comparison/).fill("");
    await classify.getByLabel("Provenance").selectOption("owner_supplied_pending");
    await classify.getByRole("button", { name: "Save classification" }).click();
    await expect(classify.getByRole("status")).toContainText("classification version 2");
    await expect(page.getByText("Awaiting rights").first()).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Classification history" }).getByRole("row"),
    ).toHaveCount(3);

    // The same bytes again are recognised, not stored twice.
    await page.goto("/owner/library");
    const again = page.getByRole("form", { name: "Upload a document" });
    await again
      .getByLabel("File")
      .setInputFiles({ name: "copy.txt", mimeType: "text/plain", buffer: body });
    await again.getByLabel("Provenance").selectOption("official");
    await again.getByLabel(/Where it came from/).fill("Same file again");
    await again.getByRole("button", { name: "Upload" }).click();
    await expect(page.getByText("This file had already been uploaded")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "notes.txt" })).toBeVisible();
  } finally {
    await deleteUser(staff.id);
  }
});

// PF-4, second slice: rights against a licence that permits storing, then
// extraction into fixed segments for review. Nothing is approved.
test("library: record rights, extract, and see segments for review", async ({ page }) => {
  const setup = await createSignedInUser("PF4 E2E Rights setup");
  await grantRole(setup.id, "rights_manager");
  const staff = await createConfirmedUser();
  await grantRole(staff.id, "content_admin");
  await grantRole(staff.id, "rights_manager");
  const code = `pf4e2e-${randomUUID().slice(0, 8)}`;
  try {
    const src = await setup.client
      .from("sources")
      .insert({
        code,
        kind: "textbook",
        title: `Synthetic E2E ${code}`,
        publisher: "Synthetic",
        tier: "open",
      })
      .select("id")
      .single();
    if (src.error) throw new Error(src.error.message);
    const lic = await setup.client.from("licences").insert({
      code: `${code}-l`,
      source_id: src.data.id,
      basis: "open_licence",
      status: "active",
      licence_name: "CC BY 4.0",
      licence_url: "https://creativecommons.org/licenses/by/4.0/",
      licensor: "Synthetic",
      permitted_uses: ["store"],
      decided_on: new Date().toISOString().slice(0, 10),
    });
    if (lic.error) throw new Error(lic.error.message);

    await page.goto("/login?next=%2Fowner%2Flibrary");
    const form = page.getByRole("form", { name: "Sign in with email" });
    await form.getByLabel("Email").fill(staff.email);
    await form.getByLabel("Password").fill(staff.password);
    await form.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Library" })).toBeVisible();

    const body = Buffer.from(`Chapter 1 Motion\n\nSynthetic paragraph ${randomUUID()}.\n`);
    const upload = page.getByRole("form", { name: "Upload a document" });
    await upload
      .getByLabel("File")
      .setInputFiles({ name: "motion.txt", mimeType: "text/plain", buffer: body });
    await upload.getByLabel("Provenance").selectOption("owner_supplied_pending");
    await upload.getByLabel(/Where it came from/).fill("Synthetic e2e source");
    await upload.getByRole("button", { name: "Upload" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "motion.txt" })).toBeVisible();

    const classify = page.getByRole("form", { name: "Classify this document" });
    await classify.getByLabel("Kind of material").selectOption("iit_foundation");
    await classify.getByRole("button", { name: "Save classification" }).click();
    await expect(page.getByText("Awaiting rights").first()).toBeVisible();

    const rights = page.getByRole("form", { name: "Record rights" });
    await rights
      .getByLabel(/Registered source/)
      .selectOption({ label: `Synthetic E2E ${code} (${code})` });
    await rights.getByRole("button", { name: "Record rights" }).click();
    await expect(page.getByText("Rights recorded").first()).toBeVisible();

    await page
      .getByRole("form", { name: "Extract text" })
      .getByRole("button", { name: "Extract text" })
      .click();
    await expect(page.getByText("Extracted", { exact: true }).first()).toBeVisible();
    const segments = page.getByRole("region", { name: "Segments" });
    await expect(segments.getByText(/Synthetic paragraph/)).toBeVisible();
    await expect(
      page.getByText("cannot be used until two independent people approve them"),
    ).toBeVisible();
    // Review needs two other people with the reviewer permission.
    await expect(page.getByText("0 of 2")).toBeVisible();
    await expect(page.getByRole("form", { name: "Review this version" })).toHaveCount(0);
  } finally {
    await deleteUser(staff.id);
    await deleteUser(setup.id);
  }
});
