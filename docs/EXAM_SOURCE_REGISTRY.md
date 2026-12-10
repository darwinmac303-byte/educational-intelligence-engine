# Examination Source Registry

Status: **Inventory complete for the first pass (retrieved 2026-12-04;
extended 2026-12-05 with archived copies, coaching-institute sources and four
source classes, §7d). Nothing here is approved content.** Machine-readable registry:
`content/registry/exam_sources.yaml` (checked by `npm run content:check`;
schema and rules in `src/server/content/examSources.ts`).

This registry replaces the long-pending owner task of downloading syllabi,
bulletins, sample papers and marking schemes by hand. It answers four
questions for every official examination document EIE may need: where it is,
what its exact bytes were (SHA-256), whether it is current, and what its
reuse terms appear to be.

**What it is not.** It is not a licence register and it grants no use.
Rights are decided only in `content/registry/sources.yaml`
(`CONTENT_PIPELINE.md` §6). No document listed here is in the Knowledge
Layer, and the schema refuses any other value. Every reading of copyright
terms below is a non-lawyer's reading marked **[LEGAL REVIEW]**. No pending
ADR, Knowledge Layer licence or validation policy is changed by this work.

## 1. Method

- Authorised by the owner on 2026-12-04 (browser research and download of
  publicly accessible official documents; no logins, paywalls or captchas).
- Each document was fetched from the examining authority's own host in a
  browser session and hashed in place: SHA-256 over the exact bytes served,
  with byte size, HTTP `Last-Modified` and, for PDFs, the embedded creation
  and modification dates. `Last-Modified` and PDF dates are **not** the
  official publication date; they are recorded so a later change of file can
  be detected.
- **Quarantine.** Copies are kept outside this repository, in the project
  files folder `exam-sources/quarantine/`, named by each entry's
  `stored_copy`. 115 copies are held (102 `EIESRC__` live official files,
  10 `EIETP__` third-party copies, 3 `EIEARC__` archived official files);
  each was re-hashed after transfer to that folder and all 115 match the
  registry (re-checked 2026-12-05). On 2026-12-10 the JEE Advanced
  archive was completed: Papers 1 and 2 for 2007–2015 were added (18 new
  entries) and the 2018 Paper 2 and 2019 Paper 1 copies, which could not be
  saved on 2026-12-04, were saved with the hashes recorded then, so 140
  copies are now held. The NIFT 2027 FAQ was hashed in the browser but
  could not be saved to disk; its `stored_copy` is empty. They are unverified source material: no pipeline may read them
  until a rights decision exists. Large CBSE board-paper archives
  (about 1.6 GB) were hashed in place but not copied.
- Only hosts of the examining authorities count as official:
  `cbseacademic.nic.in`, `www.cbse.gov.in`, `jeemain.nta.nic.in`,
  `neet.nta.nic.in`, `cdnbbsr.s3waas.gov.in` (the Government of India CDN that
  serves NTA's files), `jeeadv.ac.in`, `nift.ac.in`,
  `olympiads.hbcse.tifr.res.in`, and `ncert.nic.in` (NCERT, whose textbooks CBSE
  prescribes for Class VIII; added 2026-12-05). The check fails if any other host is marked
  official.
- Independent cross-check: seven files hashed today are byte-identical to the
  files the owner uploaded on 2026-12-01 (CBSE Physics, Chemistry,
  Mathematics and Biology XI-XII 2026-27; JEE (Main) 2027 syllabus and
  bulletin; NEET (UG)-2026 syllabus). The draft syllabus maps in
  `eval/syllabus/` therefore cite current official files.

## 2. Summary

| Exam | Obtained and hashed | Not available (see §5) |
|---|---|---|
| CBSE | 13 curricula (IX-XII, 2026-27); 8 SQPs + 8 marking schemes (X, XII, 2026-27); 31 board question-paper sets and 27 marking-scheme sets (2024-2026, PCMB XII and Science/Maths X, incl. 2026 compartment and Class X second board exam) | Class X Maths Basic 2026 question paper; Class IX/XI SQPs (not issued by CBSE); Class VIII curriculum (NCERT, not CBSE); older years not hashed |
| JEE Main | 2027 syllabus, bulletin, FAQ; 2026 syllabus and bulletin; 2025 bulletin; 9 Paper-1 shifts of April 2026; 11 Paper-1 shifts of 2025 | 2026 January-session papers; rest of the 2025 shifts; answer keys matched to papers |
| JEE Advanced | 2027 press release; Paper 1 and 2 (English), 2016-2025; **2026 syllabus and AAT syllabus; 2026 Paper 1 and 2 (English and Hindi) and both provisional answer keys** (all still served at unlinked URLs, found 2026-12-05) | 2027 syllabus and brochure ("coming soon"); 2026 final answer keys (not found); 2026 brochure (removed; recovered from the Wayback Machine, §7b) |
| NEET (UG) | 2026 syllabus; 2026 and 2025 bulletins; 2026 provisional and final keys; re-examination notice | Question papers (never published by NTA on the NEET site); 2027 syllabus and bulletin (not yet published) |
| NIFT | NIFTEE 2027 bulletin (NTA), prospectus, admission guidelines, FAQs, 3 notices | Detailed GAT/CAT syllabus not yet extracted; no official past papers; 2026 bulletin now 404 |
| Olympiads | HBCSE Mathematical and Science Olympiad brochures 2026-27, RMO 2026 paper and solutions, IOQM-to-RMO criteria; syllabus statement read | IOQM papers (MTAI) and NSE/NSEJS papers (IAPT) not collected; earlier brochure uploads now 404 |
| IIT Foundation | Not an examination: no authority exists | See §5 for the authoritative references to use instead |

Totals: 159 document records (155 hashed, 4 confirmed unavailable),
16 recorded gaps, 9 discrepancies (8 open).

## 3. Current versions to use

| Need | Document (registry id) | Version evidence |
|---|---|---|
| CBSE XI-XII subject curricula 2026-27 | `cbse-2627-{physics,chemistry,maths,biology,applied-mathematics}-secp2-2026-27` | Last-Modified 13 Mar-29 Apr 2026; four match owner uploads |
| CBSE IX-X curricula 2026-27 | `cbse-2627-*-secp1*` (Maths IX, Maths Advanced IX, Science IX, Science Advanced IX, Maths X, Science X, full Part 1 volume) | Last-Modified 31 Mar-7 Aug 2026 |
| CBSE question-paper design 2026-27 | SQPs and MS, Classes X and XII (`cbse-2627-*-sqp`, `*-ms`) | Released 21-24 Sep 2026; Class X Science MS and Maths Basic revised in Nov 2026 |
| JEE (Main) 2027 | `jeemain-2027-syllabus`, `jeemain-2027-information-bulletin` | Uploaded 24 Oct 2026 |
| JEE (Advanced) | `jeeadv-2026-syllabus`, `jeeadv-2026-aat-syllabus` (2027 not yet out) | Served by jeeadv.ac.in; byte-identical to Wayback captures of Dec 2025 and Jan 2026 |
| NEET (UG) | `neet-2026-syllabus`, `neet-2026-information-bulletin` (2027 not yet out) | Uploaded 8 Jan and 23 Feb 2026 |
| NIFT 2027 | `nift-2027-information-bulletin`, `nift-2027-admission-prospectus`, `nift-2027-admissions-guidelines` | 16-21 Oct 2026 |

## 4. Copyright and usage restrictions **[LEGAL REVIEW]**

| Authority | Terms found (read 2026-12-04) | Reading |
|---|---|---|
| CBSE (cbseacademic.nic.in, cbse.gov.in) | No reuse licence found on the pages or PDFs checked | Treat as all rights reserved. Copyright Act s.52(1)(i) (reproduction in the course of instruction and in examinations): application to a commercial platform is a legal question (unchanged from `CONTENT_ACQUISITION.md` §1.1) |
| NTA (JEE Main, NEET, NIFTEE) | Site copyright policy: material may be reproduced free of charge **after taking permission from NTA**, accurately, not misleadingly, with the source acknowledged; NTA- or third-party-identified material needs separate authorisation | Reproduction needs NTA's prior permission. This is new since the 2026-12-02 finding "no published reuse terms" and narrows that finding |
| JEE (Advanced), JAB/IITs | "All Rights Reserved" on the site; the 2026 brochure said no modification in any form | No reuse without permission |
| NIFT | Copyright policy: NIFT property; no reproduction in whole or part without prior permission; acknowledge NIFT | No reuse without permission |
| HBCSE (Olympiads) | "(c) 2026 Olympiads, HBCSE" | No reuse without permission |

Consequences for EIE, unchanged policy restated: these documents may be
cited and linked, and used internally to build EIE's own syllabus maps from
facts (topic lists), subject to the legal review already scoped as CA-2. No
official question, solution or marking-scheme text may enter a question
bank, benchmark, retrieval index or student-facing page without a recorded
licence in `sources.yaml`. The registry changes no licence classification.

## 5. Missing subjects, years and documents

All gaps are in the YAML `gaps:` list with the URL checked. The material ones:

1. **JEE Advanced 2027 syllabus is not yet published** ("Coming soon").
   **Correction (2026-12-05):** the 2026-12-04 version of this report said
   no official JEE Advanced syllabus of any year was online. That was
   wrong: `jeeadv.ac.in/documents/jee-advanced-2026-syllabus.pdf` and
   `aat-syllabus.pdf` are still served, just not linked from any page; the
   first pass did not try those URLs. The 2026 brochure is withdrawn (404)
   and was recovered from the Wayback Machine (§7b).
2. **JEE Advanced 2026 final answer keys** were not found.
   **Correction (2026-12-05):** the 2026-12-04 report said the 2026 papers
   and keys were unavailable. Both papers (English and Hindi) and both
   provisional keys are still served at unlinked URLs
   (`jeeadv.ac.in/documents/p1_english.pdf` and similar); the first pass
   only tried the archive's naming pattern. They are now registered.
3. **JEE Main 2026 January papers** are not on the official site; the 2025
   set is partial (11 shifts).
4. **NEET question papers** are not published on the NEET site in any year;
   only answer keys by booklet code.
5. **CBSE**: no 2026 Class X Mathematics Basic question paper on the list
   (its marking scheme is present); CBSE issues no SQPs for Classes IX and
   XI; CBSE issues no Class VIII Mathematics or Science syllabus (Circular
   Acad-48/2025 prescribes the new NCERT Class 8 textbooks; see §7c).
6. **NIFT**: detailed GAT/CAT syllabus must be read from the prospectus and
   guidelines (obtained, not yet extracted); no official past papers.
7. **Olympiads**: first-stage bodies (MTAI for IOQM; IAPT for NSEs and
   NSEJS) not yet visited.
8. **IIT Foundation**: a coaching label, not an examination. Use instead:
   CBSE Secondary Curriculum Part 1 and the new Class IX "Advanced Level"
   Mathematics and Science curricula (obtained); NCERT Classes 6-10 under
   NCF-SE 2023 (copyright-restricted); NSEJS scope (HBCSE: broadly CBSE up to
   Class 10).

## 6. Discrepancies for review (not resolved silently)

| Id | Finding | Action recommended |
|---|---|---|
| `disc-neet-2025-syllabus-link` | Two different files labelled "Syllabus" on the NEET site; the one uploaded 2 Jan 2026 is titled "NEET (UG) - 2025" | Use only `neet-2026-syllabus` for 2026; diff the two |
| `disc-neet-2026-cancelled-exam` | NEET (UG) 2026 of 3 May was cancelled and re-held on 21 June 2026 (press reports cite a paper leak; NTA notice is a scanned image) | Mark 3 May material withdrawn; never use any 3 May paper |
| `disc-jeemain-2027-syllabus-age` | 2027 syllabus PDF embedded creation date is 26 Oct 2024 | Diff 2026 vs 2027 unit by unit before claiming change or no change |
| `disc-jeeadv-no-current-syllabus` (resolved 2026-12-05) | Reported no official JEE Advanced syllabus online; the 2026 syllabus is in fact still served at an unlinked URL | Use `jeeadv-2026-syllabus` until 2027 is published |
| `disc-cbse-ix-two-levels` | Class IX 2026-27 has standard and Advanced Level Maths/Science; Class X 2026-27 still Standard/Basic | Keep as separate schemes |
| `disc-cbse-sqp-revised-after-release` | Class X Science MS and Maths Basic SQP/MS changed on the server in Nov 2026 | Look for the CBSE corrigendum; hashes are the version of record |
| `disc-cbse-2025-x-maths-ms-shared` | 2025 Class X Maths Standard and Basic marking schemes link to one file | Check archive contents |
| `disc-jeeadv-2017-paper1-signature` | `2017_1.pdf` starts with two stray bytes (CR LF) before `%PDF-1.3` (checked in quarantine) | Readers must tolerate the prefix; keep the served bytes unchanged |
| `disc-owner-uploads-match` (resolved) | Seven owner uploads match today's official files byte for byte | None |

## 7. Third-party resources (recorded, not used)

Coaching and news sites carry copies of papers, keys and syllabus
compilations. Popularity is not endorsement: none is an official source,
and their own content is copyright. The 2026-12-05 survey of coaching
institutes, publishers and edtech sites, with the answer-key comparisons, is
in §7d. Press reports on the NEET 2026 cancellation are recorded as context
only.

## 7a. Copies found on non-official sites (owner request, 2026-12-04)

The owner asked for missing syllabi to be looked for on other public
sites, Reddit included. They are recorded in the YAML `unverified_copies:`
list, apart from `documents`. The schema fixes `official: false` and
`knowledge_layer: excluded` for every entry and rejects any authority host.
A copy can be assessed "consistent" only with a recorded cross-check, and a
prediction is always "unreliable". The six files obtained are in the same
quarantine folder, named `EIETP__…`, and were re-hashed after transfer; all
six match.

| Copy | What it is | Cross-check | Assessment |
|---|---|---|---|
| JEE (Advanced) 2026 Information Brochure, re-upload on adarshbarnwal.com (personal site) | Brochure version 1 (PDF created 30 Dec 2025, same timestamps as the archived official v1) re-compressed with iLovePDF | Against the official syllabus (2026-12-05): Chemistry and Physics identical, Mathematics identical but for one text-extraction spacing artefact | Consistent |
| JEE Advanced 2026 syllabus, CollegeDekho | The official `jee-advanced-2026-syllabus.pdf` (same PDF creation timestamp) with a "Visit CollegeDekho" watermark added | Against the official syllabus (2026-12-05): all three subjects identical word for word | Consistent. **Correction:** the "same as 2025" note is in the official file, not added by CollegeDekho |
| "JEE Advanced 2026 Syllabus", Collegedunia | A LaTeX document written in September 2025 "based on the expected" syllabus | Its own text says it predates the official release | Unreliable, do not use |
| Selfstudys, AglaSem Docs | Claimed 2026 syllabus copies | Not fetched (HTML viewer; download page) | Unconfirmed |
| Class VIII 2026-27 Mathematics and Science syllabi, Directorate of Education, Delhi | The Directorate's own schemes for NCERT Ganita Prakash and Curiosity | Chapter lists match the AEES plan, an independent body | Consistent |
| Class VIII 2026-27 month-wise plan, Atomic Energy Education Society | Teaching plan for all subjects (revised 10 July 2026) | Textbooks match CBSE Circular Acad-48/2025; chapters match Delhi | Consistent (Science table dated "April 2025", likely a typo, not resolved) |
| "CBSE Class 8 Syllabus 2026-27", eSaral | 7 KB machine-generated list | None | Unconfirmed; not copied |

Not found or not used:

- **Reddit**: searches turned up no Reddit post carrying a syllabus file;
  nothing from Reddit is recorded.
- **Wayback Machine (web.archive.org)**: used on 2026-12-05 after the
  owner's permission; see §7b.
- **2027**: no copy of a JEE Advanced 2027 syllabus exists anywhere found;
  news sites say it is not yet released.

The brochure's notice reserves all rights and forbids modification; the
re-upload is itself a modified (re-compressed) copy. These files are kept
as evidence only. **[LEGAL REVIEW]**

## 7b. Archived official documents (Wayback Machine, owner permission 2026-12-05)

Kept in the YAML `archived_official:` list, apart from `documents` (which
lists only files the authority serves now). Each entry records the original
URL, the raw archive URL, the archive capture time, the retrieval date and
the original server and PDF dates separately. The official publication date
is not stated in any of these files, so it is recorded as unknown with its
bounds. The checks refuse an entry whose URL is still live (it belongs in
`documents`), whose host is not the authority's, or which claims
attribution without a matching archive digest and a complete capture.

How attribution was established, for every entry: the archive's own
content digest (base32 SHA-1 of the stored bytes) equals the SHA-1 of the
bytes retrieved; the original URL is on `jeeadv.ac.in`; the capture ends
with a PDF end-of-file marker. For the brochures, the title page names IIT
Roorkee as Organizing Institute and every page carries the JEE (Advanced)
2026 footer; the archived jeeadv.ac.in home page of 2 Jan 2026 links the
brochure. The files are preserved byte for byte. No digital signature
exists, so attribution rests on the archive's record of what jeeadv.ac.in
served.

| Entry | Original URL | Capture (UTC) | PDF created | Stored |
|---|---|---|---|---|
| Brochure v1 | `IBEnglish_2026.pdf` | 2026-01-02 01:37 | 2025-12-30 | Hashed only (download failed) |
| Brochure v2 | `IBEnglish_2026_1.pdf` | 2026-01-29 08:35 | 2026-01-11 | Yes |
| Brochure v3 (last complete) | `IBEnglish_2026.pdf` | 2026-02-09 14:39 | 2026-01-30 | Yes |
| JEE Advanced 2025 syllabus (IIT Kanpur) | `jee-advanced-2025-syllabus.pdf` | 2024-12-24 01:07 | 2024-11-05 | Yes |

Two captures (17 Jan and 15 May 2026) are cut off at exactly 5 MiB and were
not used. The 15 May one had a newer Last-Modified (11 May 2026), so a
later brochure version may have existed that cannot be recovered.

**Syllabus comparison, subject by subject, against the official
`jee-advanced-2026-syllabus.pdf`:**

| Copy | Chemistry | Mathematics | Physics |
|---|---|---|---|
| Brochure v2, Annexure I | match (1 extraction artefact: ZnCl2 subscript) | match (1 artefact: L'Hospital spacing) | match |
| Brochure v3, Annexure I | match | match (same artefact) | match |
| CollegeDekho file | identical | identical | identical |
| adarshbarnwal re-upload, Annexure I | match | match (same artefact) | match |
| Archived 2025 syllabus | spelling only (sulfur/sulphur, vapourization) | spelling only (Bayes') | spelling only (calipers, micrometer) |

The "artefacts" are differences in how the PDF text layer spaces a
subscript or an apostrophe, not differences in wording. Agreement between
the two third-party sites was not treated as verification; every
third-party copy was checked against the official file.

## 7c. CBSE Class VIII: what is the applicable requirement?

- CBSE publishes curricula only for Classes IX-XII. For Class VIII it
  prescribes the NCERT textbooks (Circular Acad-48/2025: Ganita Prakash,
  Curiosity, Poorvi and others). Its 2026 circulars for the middle stage
  cover languages (Acad-17/2026, Acad-49/2026), Computational Thinking and
  AI for Classes III-VIII (Acad-15/2026) and skill education; none sets a
  Mathematics or Science syllabus.
- The applicable reference for Class VIII Mathematics and Science is
  therefore the NCERT textbooks themselves. Their front matter is now
  registered as official NCERT documents (`ncert-viii-*`; `ncert.nic.in`
  added to the authority hosts): Ganita Prakash Part I (7 chapters, reprint
  2026-27), Part II (7 chapters) and Curiosity (13 chapters).
- The Delhi Directorate of Education and AEES chapter lists match the NCERT
  contents exactly, in order. That shows these institutions follow the
  prescribed books. It does **not** make their term splits, month plans or
  competency tables CBSE requirements; they stay `unverified_copies`.

## 7d. Coaching institutes, publishers and edtech (owner request, 2026-12-05)

The owner asked for unofficial educational sources to be searched as well,
with four source classes kept strictly apart. The registry now records the
class of every entry, and `npm run content:check` enforces the rules.

| Class | Where in the YAML | Count | Rule enforced by the check |
|---|---|---|---|
| Official | `documents`, `archived_official` | 174 | Authority host only; legal review; never in the Knowledge Layer |
| Verified third-party | `unverified_copies` with `source_class: verified_third_party` | 5 | A recorded item-by-item comparison with an official document in this registry, every item agreeing, and a stated scope |
| Unverified third-party | other `unverified_copies`; all of `third_party_catalogue` | 23 | Nothing behind a form, login or paywall is retrieved; a gated source can have no stored copies |
| Owner-supplied, awaiting review | `owner_supplied` | 7 | Review status is always "awaiting review" on entry; never in the Knowledge Layer, even when the bytes equal an official file |

**What "verified" means here, and what it does not.** Only the part named
in the comparison's scope (an answer key, a syllabus text, or a chapter
list) was checked, question by question or subject by subject, against an
official file in this registry. Worked solutions, explanations and the
reproduced question text are never covered: checking those is educational
review by people. Verified does not mean reusable either: every entry stays
`all_rights_reserved` or `no_terms_found` pending legal review. The five
verified entries are the CollegeDekho syllabus copy, the brochure
re-upload's syllabus annex, the Delhi DoE Mathematics and Science chapter
lists, and Sri Chaitanya's JEE Advanced 2026 Paper 1 key.

**Sources surveyed** (`third_party_catalogue`; checked in a browser on
2026-12-05):

| Source | Exams | What it offers | Access | Retrieved |
|---|---|---|---|---|
| Aakash | NEET | Question papers and answers/solutions per booklet code, 3 May and 21 June 2026 | Direct PDF links (lead forms on the page are not needed) | 2 keys, hashed and stored |
| Sri Chaitanya | JEE Adv | 2026 Paper 1 and 2 with key and solutions | Direct PDFs | Both, hashed and stored |
| ALLEN | JEE Adv, JEE Main | Subject-wise answer keys and solutions | Mobile-number OTP login | No |
| Resonance | JEE Adv | 2026 solutions and analysis | Lead form | No |
| Resonance | JEE Main | Per-shift solutions, labelled "memory-based" | Direct PDFs | No (memory-based reconstructions) |
| Narayana | JEE Adv | Answer key and solutions | Lead form with phone number | No |
| PW (Physics Wallah) | JEE Adv | 2026 papers with solutions | Mobile-number OTP | No |
| PW | CBSE VIII | "Class 8 Maths syllabus" page | Free page | Not stored; **outdated** (old 13-chapter NCERT book) |
| Vedantu | CBSE VIII, JEE Adv | Syllabus page; 2026 paper page | Free pages; no PDF link found | Not stored; Class 8 page internally inconsistent |
| Extramarks | CBSE VIII | Syllabus page | Free page | Not stored; chapter titles match NCERT |
| FIITJEE | JEE | Nothing for 2026 linked from its site | Not found | No |
| Cengage India, Arihant | JEE, NEET, CBSE | Books (chapterwise solved papers, question banks) | Paid only | No. Copyrighted books are never downloaded without permission |
| News and aggregator sites | All | Rehosted papers and coaching keys | Free pages | No: two steps from the source |

**Answer keys compared with the official keys** (final answers only):

| Coaching file | Official key | Agree | Differences |
|---|---|---|---|
| Sri Chaitanya, JEE Adv 2026 Paper 1 | IIT provisional key, Paper 1 | 48 of 48 | None |
| Sri Chaitanya, JEE Adv 2026 Paper 2 | IIT provisional key, Paper 2 | 52 of 54 | Physics Q6 (A vs A, C); Chemistry Q12 range 33.16-33.34 vs 33.00-33.33 |
| Aakash, NEET re-exam 21 June 2026, code 60 | NTA **final** key, code 60 | 176 of 180 | Q36 (4 vs 1 or 4); Q43 (no option correct vs dropped); Q147 (none correct vs 2); Q177 (1 or 3 vs 1) |
| Aakash, NEET 3 May 2026 (cancelled), code 13 | NTA provisional key, code 13 (scanned; read by OCR and by eye) | 178 of 180 | Q42 (2 vs 4); Q63 (1 or 2 vs 2) |

Two points for anyone tempted to use coaching keys. First, even the best of
them disagrees with the official key on some questions, so a coaching key
can never stand in for the official one. Second, the JEE Advanced 2026 key
is only provisional (the final key was not found), so agreement with it is
agreement with a provisional key.

**Class VIII syllabus pages on edtech sites.** Measured against NCERT's own
contents pages: Extramarks matches all 14 Ganita Prakash chapters; Vedantu's
chapter table matches, but other text on the same page still names the old
textbook's chapters; PW still lists the old 13-chapter book as the "updated"
2025-26 syllabus. A site's claim to be current is not evidence that it is.

**Owner uploads.** The seven educational files uploaded on 2026-12-01 are
now in `owner_supplied`, each linked to the official file it equals byte
for byte. Their class stays "owner-supplied, awaiting review": a manual
upload never becomes approved content on its own. (Two other uploads, an
EIE plan PDF and an unidentified data file, are not educational material
and are not registered.)

## 7e. JEE Main January 2026 and NEET papers: provenance pass (owner request, 2026-12-05)

Owner instruction: keep searching public sources for the JEE Main January
2026 and NEET paper gaps and report provenance; no OTP-restricted material,
no access workarounds, no purchases; official documents stay the reference.

**Rule recorded here: a coaching answer key never overrides an official
key.** The registry has no override field. Where a coaching key differs from
NTA's or the IITs' key, the difference is recorded under `verification` or
`cross_checks` and the official key stands, unless a documented
investigation (cited source plus computation) is written up as a
discrepancy for the owner.

**JEE Main January 2026 papers.** NTA never published them. Its notice of
4 February 2026 (`jeemain-2026-s1-provisional-key-display-notice`, hashed)
shows that the papers were displayed only to candidates, behind their
login, with their own responses. What NTA did publish, in the 2026
public-notices archive (page 2, not the home page), is the **final key for
all 10 January shifts** (`jeemain-2026-s1-paper1-final-key`, plus the
option-ID form) and the **Session 2 final key** (`jeemain-2026-s2-paper1-final-key`).
The Session 2 key matches the official April papers by NTA question ID
(2 April Shift 1: all 60 IDs parsed from the key occur in the paper), so
the April papers can now be keyed question by question.

Public copies of the January papers fall into two kinds:

| Source | What it is | Provenance | Registered as |
|---|---|---|---|
| Aakash | "Memory Based" answers and solutions, 21 and 22 Jan only (other dates 404) | Uploaded 21 Jan 2026 10:04 GMT, hours after the shift; no NTA question IDs | `tp-jeemain-2026-01-21-s1-aakash-memory` (stored), `cat-aakash-jeemain-2026` |
| Matrix Academy | Memory-based subject PDFs, all 10 shifts | Uploaded Feb 2026; page says memory-based | `cat-matrix-jeemain-2026-jan` (not retrieved) |
| Resonance | Memory-based | Not retrieved | (noted only) |
| Collegedunia | A candidate's printed response sheet from NTA's exam site | Posted 4 Feb 2026; question IDs match NTA's final key, so it is the real paper | `tp-jeemain-2026-01-21-s1-collegedunia-response-sheet`, **hash only, never stored**: it shows the candidate's name, roll number and answers |

Memory-based copies cannot be checked against the official key because
they carry no question IDs. The only public copies that are the real paper
carry a candidate's personal data, so EIE does not keep them. The gap
`gap-jeemain-2026-session1-papers` is now `not_published_officially`.

**NEET.** NTA publishes keys by booklet code, never papers. Aakash's
"Questions & Answers" files present themselves as the booklet (code,
series, official instructions; not labelled memory-based). Re-exam codes
50, 60 and 80 and 3 May codes 11 to 14 were hashed; code 70 returned 403.
Code 60 is stored (`tp-neet-2026-reexam-aakash-code60-questions`). Its
numbering is the same as Aakash's code-60 answers file, whose answers
agree with NTA's final key on 176 of 180 questions. That supports the
numbering, not the wording: with no official paper there is nothing to
compare the text with, so these stay unverified. The NEET 2025 final key is
not linked from the NEET archive (only 2021 and 2022): new gap
`gap-neet-2025-final-key`.

## 7f. jeebooks.in "Jee Books" (owner request, 2026-12-10)

The owner asked for the JEE PDFs listed at
`https://www.jeebooks.in/search/label/Jee%20Books` to become a subject- and
chapter-wise knowledge base. The 68 posts were read from the site's public
Blogger feed in a browser; **nothing was downloaded**. Registry entry:
`cat-jeebooks-in` (`third_party_catalogue`); per-post metadata (title,
author, inferred rights holder, subjects, exam scope claimed, content type,
edition, file host, link count, status): `content/intake/jeebooks/inventory.csv`.

| Inferred rights holder | Posts |
|---|---|
| Commercial publishers (Disha, GRB, Wiley, Pearson, McGraw Hill, Cengage, Universal, Pradeep, Dhanpat Rai, OUP, Prabhat and others) | 44 |
| Coaching institutes (FIITJEE, Resonance, Bansal, Motion, Career Point, Vedantu, ATP Star) | 14 |
| Individual teachers' or students' notes | 3 |
| Individual author compilations | 2 |
| NTA papers re-hosted with Allen or Reliable solutions | 2 |
| Origin not stated | 3 |

The site's Disclaimer says it "does not own any Materials or Books" and
collects them from internet sources; it keeps a takedown form and a "Link
Removed" page citing a copyright strike. No post carries a licence from an
author or publisher, and the host's own statement is not one. Result:
**0 authorised, 68 pending rights review, 0 downloaded or extracted.**
Single-subject posts: Physics 15, Chemistry 15, Mathematics 11; 27 cover
several subjects. Posts 11, 12 and 14 link the same three files. For the
two official-paper posts the authority copies are already in this
registry. Non-lawyer reading [LEGAL REVIEW].

## 8. Missing-material report (2026-12-05)

What is still missing after the official, archived and third-party passes,
and what would close each gap. "Owner could supply" means a copy the owner
holds or buys could be registered under `owner_supplied`; it would still
wait for review.

| Missing | Why | What would close it |
|---|---|---|
| JEE Advanced 2027 syllabus and brochure | Not published ("coming soon") | Monthly re-check of jeeadv.ac.in |
| JEE Advanced 2026 final answer keys | Not found on jeeadv.ac.in (22 file names probed) | The owner could supply a saved copy; until then use the provisional keys, labelled provisional |
| JEE Advanced 2026 brochure, final version (May 2026) | Only a truncated 5 MiB capture exists in the Wayback Machine | Owner-supplied copy, if anyone saved it |
| JEE Main 2026 January papers | Never published: shown only to candidates behind login (§7e) | Nothing public closes it. Coaching copies are memory-based; real copies carry a candidate's personal data. The owner could supply a clean copy |
| JEE Main 2025 papers (most shifts) | Not on jeemain.nta.nic.in | NTA notices archive for 2025 (not yet searched) |
| JEE Main answer keys | 2026 Session 1 and 2 final keys registered (§7e); Paper 2 keys and 2025 keys not collected | Next pass of the NTA notices archive |
| NEET (UG) 2025 final answer key | Not linked from neet.nta.nic.in/archive | Search NTA notices; owner-supplied copy |
| NEET question papers (any year) | NTA publishes keys only | Aakash publishes papers per booklet code (third-party, unverified); the owner could supply a candidate's test booklet |
| NEET (UG) 2027 syllabus and bulletin | Not published | Re-check neet.nta.nic.in |
| CBSE 2026 Class X Maths Basic question paper | Not in the official list | Owner-supplied copy |
| CBSE Class IX and XI sample papers | CBSE does not issue them | None official; any copy is a third-party paper |
| NIFT detailed GAT/CAT syllabus; past papers | Not extracted; no official past papers | Extract from the prospectus already held |
| Olympiad first-stage papers (IOQM, NSEs, NSEJS) | MTAI and IAPT sites not yet visited | Next pass |
| Coaching keys and solutions behind forms (ALLEN, PW, Narayana, Resonance JEE Advanced) | Need a phone number, OTP login or lead form | Only if the owner decides to obtain them; EIE does not fill these forms |
| Publishers' chapterwise question banks and solved papers (Cengage, Arihant and others) | Paid, copyrighted books | Owner purchase plus a recorded licence decision before any use |
| Formula sheets and worked explanations | Every source found is coaching or edtech material under all rights reserved | EIE-authored material reviewed by people (CA-5), not third-party copies |
| ALLEN's material copyright notice | The PDF could not be fetched from here | Read it in a normal browser |

## 9. Recommended next steps

1. Owner: confirm that the official-document reuse question (CA-2) should
   now include NTA's written-permission requirement; no request is sent
   without approval.
2. Engineering (no approval needed): diff JEE Main 2026 vs 2027 syllabi and
   the two NEET syllabus files; extract the NIFT GAT/CAT syllabus into a
   draft map; update the CBSE draft map with the Class IX Advanced Level
   scheme as a separate track scheme (draft, unconfirmed).
3. Re-run the hash pass monthly (JEE Advanced 2027 syllabus and brochure,
   NEET 2027 bulletin, JEE Main 2027 notices) and record any file whose
   hash changes as a new version, never an overwrite.
4. Visit the first-stage Olympiad bodies (MTAI, IAPT) and the NTA NIFTEE
   portal in a later pass.
5. Keep all quarantine copies out of every pipeline until `sources.yaml`
   records a licence for the intended use.
