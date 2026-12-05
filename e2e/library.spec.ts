import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createConfirmedUser, deleteUser, grantRole } from "../src/test/local-supabase";

// PF-4: staff upload a synthetic document; it is recorded, classified and
// left awaiting rights. Nothing is approved by uploading.

test("library: upload, duplicate refusal, classify, and nothing approved", async ({ page }) => {
  const staff = await createConfirmedUser();
  await grantRole(staff.id, "content_admin");
  try {
    await page.goto("/login?next=%2Fadmin%2Flibrary");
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
    await page.goto("/admin/library");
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
