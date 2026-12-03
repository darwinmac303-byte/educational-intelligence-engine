# EIE-Bench rights register

Status: **Schema, template and checks implemented and tested.** The register
itself lives only in the owner's private store (B4); this repository holds its
template (`eval/templates/rights-register-template.yaml`) and the code that
checks it (`eval/eie_eval/schema/rights.py`), never the register.

Each item records where it came from (`provenance`) and cites a register entry
(`rights.register_id`). The item carries only an author id; names,
agreements and evidence stay in the register.

## Fields of an entry

| Field | What it records |
|---|---|
| `id`, `version` | `RR-0001` and its version. A change adds the next version; the highest is in force. |
| `covers_authors` | Author ids whose items this entry covers |
| `covers_sources` | Sources of adapted items (none in the pilot, B3) |
| `rights_holder` | Who owns the items |
| `basis` | `authored_by_owner`, `contributor_agreement`, `licence`, `public_domain` (`synthetic` for test registers only) |
| `status` | `owned`, `licensed`, `public_domain`, `permission_pending`, `refused` |
| `evidence`, `evidence_sha256` | The agreement or licence file inside the store, with its hash. Required for a contributor agreement or a licence. |
| `allowed_uses` | For the pilot: internal evaluation of models. Not student-facing use, not publication of item text. |
| `conditions` | Confidentiality, attribution, expiry and any other terms |
| `third_party_material` | Any figure, table or data not written by the author (none in the pilot) |
| `decided_by`, `decided_on`, `next_check`, `notes` | Who settled it, when, when to look again |

## Rules

1. **No entry, no item.** A real item needs `rights.register_id` from
   submission, and `bench check` refuses an id the register does not have.
2. **The entry must cover the item**: the item's author id is in
   `covers_authors`.
3. **The item's rights status follows the entry**: `owned` → `owned`,
   `licensed` → `licensed`, `public_domain` → `public_domain`,
   `permission_pending` → `permission_pending` (a warning; the item cannot be
   frozen), `refused` → an error.
4. **Freezing needs settled rights**: `owned`, `licensed` or `public_domain`.
5. **The owner's own items** are covered by one entry with basis
   `authored_by_owner`.
6. **Anyone else** who writes items signs a contributor agreement before their
   first item. It must cover originality, no AI assistance, ownership of the
   items, the allowed uses and confidentiality. This document lists what the
   agreement must cover; it is not the legal text, which the owner may want a
   lawyer to check. Nothing here commits anyone to paying anyone.
7. **No past papers, coaching material or NCERT text in the pilot** (B3). Their
   copyright position is not assumed either way.
8. **Official documents are cited, not copied.** The syllabus maps hold names,
   ids and page references with the source URL and hash, not the documents.
9. **The register only grows.** Versions of an entry run 1, 2, 3 … in order;
   nothing is edited in place or deleted, so every past decision can be traced.
   `bench check` refuses a register that breaks this.
10. **A synthetic store has a synthetic register**, and a real store a real one.
