# Content Acquisition Strategy

Status: **Strategy approved (CA-1 to CA-5, 2026-12-02); requests drafted,
none sent. All drafts are PENDING OWNER APPROVAL and not authorised to be
sent.** Drafts for owner review: project files
`content-acquisition/EIE-content-acquisition-drafts-v1.md`.

**Legal status of this document:** every statement about what a licence,
statute or set of terms allows is a non-lawyer's reading, marked
**[LEGAL REVIEW]** where it matters, and is for professional legal review.
None is a settled conclusion. AI-use policy: `AI_DATA_GOVERNANCE.md`. Every acquisition step that costs
money or commits EIE to a third party needs the owner's approval
(CLAUDE.md §6). No publisher has been contacted.

The infrastructure that enforces these rules is in `CONTENT_PIPELINE.md`
§6 and ADR-026. The inventory of official exam documents (where they are, SHA-256, versions, gaps) is `content/registry/exam_sources.yaml`, reported in `EXAM_SOURCE_REGISTRY.md`; it grants no use. The live registry is `content/registry/sources.yaml`
(works) and `content/registry/publishers.yaml` (publishers).

## 1. Findings

All terms below were read on 2026-12-02 on the page cited. They are a
reading of public terms, not legal advice, and every verdict is
**[LEGAL REVIEW]**. Where terms are unclear, the
rule in `CONTENT_PIPELINE.md` §0 applies: a lawyer confirms before use.

### 1.1 Open and official resources

| Resource | Terms found | Commercial use by EIE | AI training | Verdict |
|---|---|---|---|---|
| NCERT textbooks (ncert.nic.in/textbook.php) | Copyright asserted; NCERT press release of 24 June 2026 warns that unauthorised reproduction is illegal. Free to read online. No open licence. | Not without written permission | Not addressed | **Restricted.** Request permission from NCERT if wanted. Curriculum mapping already uses the official syllabi instead |
| OpenStax (eight titles, each checked separately: table 1.1a) | CC BY-NC-SA 4.0 on every title checked; each preface also restricts LLM training and ingestion into generative AI offerings without written permission | No (needs OpenStax content-reuse request) | Prohibited without permission, per title | **Restricted.** Whether earlier CC BY editions can be relied on: **[LEGAL REVIEW]** |
| CK-12 FlexBooks | CK-12 Curriculum Materials License: educational, non-commercial; excludes for-profit tutoring businesses; prohibits building or training AI/ML models | No | Prohibited | **Refused** (recorded so nobody imports it) |
| Khan Academy | CC BY-NC-SA; use in a paid or ad-supported product counts as commercial | No | Not addressed | **Refused** |
| DIKSHA | Hosts items under several licences (CC BY 4.0, CC BY-SA 4.0, and NC/ND variants) chosen per item by the uploader | Only the CC BY / CC BY-SA items, item by item | Not addressed | **Possible source**, but each item needs its own licence record and an authorship check (uploaders can only license what they own) |
| NPTEL | Copyright held jointly by the Ministry of Education, IITs/IISc and faculty; FAQ says material is "likely" to be Creative Commons "in the future" | Not established | Not addressed | **Restricted** until terms are confirmed in writing |
| CBSE sample papers and marking schemes | No reuse terms published | Unclear | Not addressed | **Official, pending.** Copyright Act s.52(1)(i) covers reproduction "in the course of instruction" and in examinations; whether that covers a commercial platform: **[LEGAL REVIEW]** (CA-2) |
| JEE Main / NEET (NTA) and JEE Advanced papers | No reuse terms published with the papers. Update 2026-12-04: the NTA sites' copyright policy allows reproduction only after taking permission from NTA; jeeadv.ac.in states "All Rights Reserved" (`EXAM_SOURCE_REGISTRY.md` §4) | Unclear | Not addressed | **Official, pending** a written legal check (already required by `CONTENT_PIPELINE.md` §1). **[LEGAL REVIEW]** (CA-2) |
| Third-party "PYQ databases" (e.g. sites aggregating JEE Advanced papers) | No licence or source statement found | No | — | **Do not use.** Origin and rights unverifiable |

#### 1.1a OpenStax, title by title

Each title's own preface was read on 2026-12-02; terms were not assumed
to be the same across titles. "Same AI clause" means the preface states
the book "may not be used in the training of large language models" or
"otherwise be ingested into large language models or generative AI
offerings without OpenStax's prior written permission".

| Title | Preface date | Licence as stated on the preface | Commercial | AI clause | Registry code |
|---|---|---|---|---|---|
| University Physics Vol. 1 | 2016-09-19 | "Creative Commons Attribution-NonCommercial-ShareAlike 4.0 (CC BY-NC-SA) license" | Non-commercial only; commercial entities contact OpenStax | Yes | `openstax-university-physics-v1` |
| University Physics Vol. 2 | 2016-10-06 | Same wording as Vol. 1 | Same | Yes | `openstax-university-physics-v2` |
| University Physics Vol. 3 | 2016-09-29 | Same wording as Vol. 1 | Same | Yes | `openstax-university-physics-v3` |
| Chemistry 2e (2nd edition) | 2019-02-14 | "Chemistry 2e is licensed under a Creative Commons Attribution-NonCommercial-ShareAlike 4.0 (CC BY-NC-SA) license" | Same | Yes | `openstax-chemistry-2e` |
| Biology 2e (2nd edition) | 2018-03-28 | "Biology 2e is licensed under a Creative Commons Attribution-NonCommercial-ShareAlike 4.0 (CC BY-NC-SA) license" | Same | Yes | `openstax-biology-2e` |
| Calculus Vol. 1 | 2016-03-30 | "Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International (CC-BY-NC-SA) license" (different wording) | "do not use the content for commercial purposes" | Yes | `openstax-calculus-v1` |
| Calculus Vol. 2 | 2016-03-30 | Same wording as Calculus Vol. 1 | Same as Vol. 1 | Yes | `openstax-calculus-v2` |
| Calculus Vol. 3 | 2016-03-30 | Same wording as Calculus Vol. 1 | Same as Vol. 1 | Yes | `openstax-calculus-v3` |

**Use by use (applies to each of the eight titles; recorded per title as
`use_assessment` in the registry).** The licence and AI clause do not make
every use prohibited; each use is classified on its own. Statuses: *no
licence needed*, *unclear: legal review*, *needs permission* (from
OpenStax, in writing), *prohibited without permission* (expressly).

| Use | Status | Why (reading of the terms, not legal advice) | Legal review |
|---|---|---|---|
| Commercial reproduction and display | Needs permission | NonCommercial licence; preface says commercial entities contact OpenStax | Not needed for the reading; permission needed to proceed |
| Public linking and bibliographic references | No licence needed | Reproduces no content. No OpenStax/Rice names or logos used to suggest endorsement | No |
| Short quotations | Unclear | The CC licence leaves statutory exceptions intact (CC BY-NC-SA 4.0 §2(a)(2)); whether Copyright Act 1957 s.52 fair dealing covers a commercial platform is open | **[LEGAL REVIEW]** |
| Internal extraction and storage | Unclear | Non-commercial copying is licensed; whether a commercial company's internal copy is "commercial", or "ingestion" under the AI clause, is open | **[LEGAL REVIEW]** |
| Writing our own questions from it | Unclear | Adaptation (NC, ShareAlike) versus use of unprotected ideas | **[LEGAL REVIEW]** |
| AI retrieval | Needs permission | Returns text to paying students, and the preface bars ingestion into generative AI offerings | **[LEGAL REVIEW]** of the AI clause's scope |
| Third-party AI inference | Needs permission | Sending text to an external provider falls within the AI clause | **[LEGAL REVIEW]** of the AI clause's scope |
| AI evaluation (internal) | Unclear | Nothing shown to students, but feeding text to a model may be ingestion | **[LEGAL REVIEW]** |
| AI training and fine-tuning | Prohibited without permission | Preface states it expressly | No |
| Redistribution to third parties | Needs permission | Commercial redistribution is outside NC | No |

Nothing is enabled on the strength of this table: every title still
permits nothing in the system until a licence is recorded (only linking
and citation, which copy no content, need none). The unclear uses are
added to the legal-opinion scope (drafts file, Q10).

All eight exclude OpenStax and Rice names, logos and covers from the
licence. No preface names a separately licensed third-party figure, but
a figure-by-figure check would be needed before any use. The OpenStax
help article on commercial use states CC BY-NC-SA and does not mention
AI. Each title is recorded in the registry as `restricted` with a draft
licence that grants nothing. **[LEGAL REVIEW]**: whether the AI clause
binds beyond the CC licence terms, and whether it covers retrieval and
evaluation as well as training.

The main conclusion: **there is no large, openly licensed, commercially
usable body of Indian exam-preparation content.** The best-known open
textbooks have moved to non-commercial terms and now restrict AI
training. EIE's content moat therefore has to come from owner-authored
and commissioned content, plus licences bought deliberately.

### 1.2 Commercial publishers and coaching institutes

| Publisher | Public terms | Permission route (verified) |
|---|---|---|
| Cengage India (Cengage Group) | No open licence; reuse via Cengage Global IP Optimization | cengagegroup.com/permissions; Copyright Clearance Center named as the fastest route |
| McGraw Hill Education India | Excerpt permission by written request (title, edition, pages, purpose, distribution) | mheducation.co.in/copyright-permissions |
| Physics Wallah | Site terms: personal, non-commercial use only; derivatives prohibited | Support contact on pw.live terms page |
| ALLEN Career Institute | Public copyright and trademark notice warning against unauthorised use of study material | Legal department contact in the notice |
| Arihant, Narayana, Aakash, MTG, Disha | No rights page found | Not verified |

None publishes terms covering AI retrieval or training. PW, ALLEN,
Narayana and Aakash are direct competitors; licensing their material
is possible in principle but unlikely on good terms. Book publishers
(Cengage, McGraw Hill, Arihant, MTG, Disha) sell content and are the
realistic licensing partners.

## 2. Strategy (PROPOSED, NOT APPROVED)

In priority order, consistent with the owner's 2026-11-27 content
strategy (`CONTENT_PIPELINE.md` §0):

1. **Owner-authored and commissioned originals (₹0 now; staffing cost
   later).** The only content EIE fully controls for display, retrieval
   and training. The registry entry `eie-owner-authored` is a draft until
   the owner confirms rights; contributors need agreements first.
2. **Official documents (₹0; legal review needed).** Syllabi are in use.
   Past papers and sample papers need one written legal opinion covering
   CBSE, NTA and JEE Advanced reuse. One opinion unlocks four tracks.
3. **Item-level open content (₹0; slow).** DIKSHA CC BY / CC BY-SA items,
   each recorded with its own licence and checked for authorship. Useful
   for explanations and diagrams; unlikely to be exam-grade questions.
4. **Permission requests to public bodies (₹0; external contact).** NCERT
   (textbooks), OpenStax (commercial and AI use), NPTEL. Each request is
   an external communication and needs the owner's go-ahead.
5. **Commercial licences (cost unknown; needs approval and budget).**
   Ask Cengage and McGraw Hill India, then Arihant/MTG/Disha, for
   quotations covering: display, derivative questions, AI retrieval,
   offline evaluation, and (separately priced) AI training; territory
   India; term; withdrawal and expiry handling. No figures exist yet; any
   number would be invented.

What a licence must contain for the infrastructure to use it is listed in
`CONTENT_PIPELINE.md` §6.2: each use is granted separately, so a licence
that allows display but not AI training is recorded and enforced as such.

## 3. Owner decisions (2026-12-02)

| # | Decision | Status |
|---|---|---|
| CA-1 | Sourcing priority: originals with documented rights, then official papers after legal review, then explicitly licensed third-party content | **APPROVED** |
| CA-2 | Legal opinion on CBSE, NTA/JEE Main, JEE Advanced and NEET papers (storage, extraction, transformation, display, derivation, commercial use); shortlist lawyers and obtain non-binding fee quotations | **APPROVED**; quotation requests drafted, not sent. Engaging a lawyer or spending needs separate approval |
| CA-3 | Permission requests to NCERT, OpenStax, NPTEL | **APPROVED** to draft; owner reviews before anything is sent |
| CA-4 | Licensing enquiries to Cengage India and McGraw Hill India (platform licensing, extraction, derivation, AI retrieval, evaluation, commercial use) | **APPROVED** to draft; not sent without approval |
| CA-5 | Owner owns independently authored original content without third-party material; commissioned content needs written agreements; provenance for every item | **APPROVED WITH CONDITIONS**; recorded in `CONTENT_PIPELINE.md` §0.1 and registry licence `eie-owner-authored-v1`. Ownership does not grant third-party AI processing or training (`AI_DATA_GOVERNANCE.md` §3.1, decisions G-2, G-3) |

All external communication drafts remain **pending the owner's approval**
(owner, 2026-12-02: "nothing is authorised to be sent yet"). Nothing has
been sent to any publisher, institution or lawyer.
