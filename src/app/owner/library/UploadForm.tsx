"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { finishUploadAction, startUploadAction } from "./actions";
import { PROVENANCE_LABEL } from "./labels";

const MAX_BYTES = 50 * 1024 * 1024;
const SELECT = "min-h-11 rounded-md border border-line bg-surface px-3 py-2 text-base";

/** The type the bucket is told; the server decides the real type from the bytes. */
function declaredType(name: string): string {
  if (/\.pdf$/i.test(name)) return "application/pdf";
  if (/\.md$/i.test(name)) return "text/markdown";
  return "text/plain";
}

async function sha256Hex(file: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Sends the file straight to the private bucket with a one-time signed URL,
 * then asks the server to verify and record it. Large files never pass
 * through the app server.
 */
export function UploadForm() {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    const data = new FormData(event.currentTarget);
    const file = data.get("file");
    if (!(file instanceof File) || file.size === 0) return setMessage("Choose a file.");
    if (file.size > MAX_BYTES) return setMessage("Files can be at most 50 MB.");
    const meta = {
      provenance: data.get("provenance")?.toString() ?? "",
      claimedSource: data.get("claimedSource")?.toString() ?? "",
      publicationDate: data.get("publicationDate")?.toString() ?? "",
      claimedLicence: data.get("claimedLicence")?.toString() ?? "",
    };
    try {
      setBusy("Checking the file…");
      const start = await startUploadAction(await sha256Hex(file), file.size);
      if (!start.ok) return setMessage(start.message);
      if (start.value.kind === "duplicate") {
        router.push(`/owner/library/${start.value.id}?duplicate=1`);
        return;
      }
      setBusy("Uploading…");
      const put = await fetch(start.value.signedUrl, {
        method: "PUT",
        headers: { "content-type": declaredType(file.name), "x-upsert": "false" },
        body: file,
      });
      if (!put.ok) return setMessage("The upload failed. Try again.");
      setBusy("Verifying…");
      const done = await finishUploadAction(start.value.path, file.name, meta);
      if (!done.ok) return setMessage(done.message);
      router.push(`/owner/library/${done.value.id}${done.value.duplicate ? "?duplicate=1" : ""}`);
    } catch {
      setMessage("The upload failed. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <form onSubmit={onSubmit} aria-label="Upload a document" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <label htmlFor="file" className="text-sm font-medium">
          File
        </label>
        <input
          id="file"
          name="file"
          type="file"
          required
          accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
          className="text-sm"
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label htmlFor="provenance" className="text-sm font-medium">
            Provenance
          </label>
          <select id="provenance" name="provenance" className={SELECT} defaultValue="" required>
            <option value="" disabled>
              Choose one
            </option>
            <option value="official">{PROVENANCE_LABEL.official}</option>
            <option value="third_party_unverified">
              {PROVENANCE_LABEL.third_party_unverified}
            </option>
            <option value="owner_supplied_pending">
              {PROVENANCE_LABEL.owner_supplied_pending}
            </option>
          </select>
        </div>
        <Field
          label="Where it came from (publisher, URL or person)"
          name="claimedSource"
          id="claimedSource"
          maxLength={500}
          required
        />
        <Field
          label="Publication date (optional)"
          name="publicationDate"
          id="publicationDate"
          type="date"
        />
        <Field
          label="Licence or terms as stated (optional)"
          name="claimedLicence"
          id="claimedLicence"
          maxLength={2000}
        />
      </div>
      <p className="text-sm text-ink-muted">
        Verified third-party is set later, during classification, by someone other than the uploader
        and only with an item-by-item comparison against a named official document. Publicly
        available does not mean free to reuse.
      </p>
      {message ? <Notice tone="error">{message}</Notice> : null}
      {busy ? <Notice tone="info">{busy}</Notice> : null}
      <div>
        <Button type="submit" disabled={busy !== null}>
          Upload
        </Button>
      </div>
    </form>
  );
}
