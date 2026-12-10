# Content intake (metadata only)

This folder holds metadata about outside material that was surveyed for
EIE. It never holds source files: PDFs and extractions live outside git in
the project files folder (`jee-knowledge-base/`), as `exam-sources/` does.
Nothing here is reviewed, verified or licensed, and nothing here is in the
Knowledge Layer.

| Folder | Source | Registry entry | Status |
|---|---|---|---|
| `jeebooks/` | jeebooks.in, label "Jee Books" (68 posts) | `cat-jeebooks-in` | All pending rights review; nothing downloaded (`docs/EXAM_SOURCE_REGISTRY.md` §7f) |

## Workflow for every new batch of PDFs

The same steps apply to the owner's later uploads; earlier batches are
never rebuilt.

1. **Rights assessment.** Name the actual rights holder and the licence
   text or written permission, with its URL or reference. A mirror's or
   uploader's statement is not a licence. Without a licence the item is
   recorded here as `pending_rights_review` and its file is not fetched.
   Commercial prep books and coaching material are excluded unless the
   owner records a licence decision. Owner uploads are registered under
   `owner_supplied` (awaiting review) and go through the in-app intake
   (`/owner` library: hash, rights step, extraction run, two approvals).
2. **Inventory.** Original filename, SHA-256, size, page count, source
   URL, retrieval date. Same hash means duplicate; same name with a new
   hash is a new version. Originals are never overwritten.
3. **Extraction**, local only (Poppler, Tesseract; no hosted AI while G-2
   is pending): text per page with page numbers, OCR confidence, flags for
   scanned pages and unreadable equations.
4. **Classification and syllabus mapping**: exam (JEE Main and JEE
   Advanced kept apart), subject, chapter, topic, content type (concept,
   formula, solved example, practice question), mapped to the versioned
   official syllabi in `exam_sources.yaml`. Gaps are listed, never filled
   by invention.
5. **Quality checks and knowledge-base preparation.** Everything stays a
   draft. Generated questions or notes need two human approvals of the
   exact version before any student sees them.
