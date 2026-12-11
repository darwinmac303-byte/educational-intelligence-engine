# Study notes (preview)

`jee/` holds the JEE short notes split into one PDF per chapter, with
`manifest.json` (chapter-to-source-page mapping, sizes, SHA-256, status).
They are built by `scripts/build-study-notes.ts` from the owner's
"Final Review Draft v2" subject PDFs, which are kept unchanged in the project
files (`jee-knowledge-base/notes-drafts/`).

**Status: AI-drafted, not reviewed by a teacher or subject expert (0 of 2
human approvals).** Not Knowledge Layer content, not published. The student
site shows them only as a controlled preview (ADR-037). The source's running
page footer is cropped off each page at the owner's request; the status stays
on the cover page that opens every file. Do not edit these PDFs
by hand: change the source and rebuild.

    node scripts/build-study-notes.ts /path/to/notes-drafts          # rebuild
    node scripts/build-study-notes.ts /path/to/notes-drafts --check  # verify
