# Content Acquisition Strategy

Status: **Strategy approved (CA-1 to CA-5, 2026-12-02); requests drafted,
none sent.** Drafts for owner review: project files
`content-acquisition/EIE-content-acquisition-drafts-v1.md`. Every acquisition step that costs
money or commits EIE to a third party needs the owner's approval
(CLAUDE.md §6). No publisher has been contacted.

The infrastructure that enforces these rules is in `CONTENT_PIPELINE.md`
§6 and ADR-026. The live registry is `content/registry/sources.yaml`
(works) and `content/registry/publishers.yaml` (publishers).

## 1. Findings

All terms below were read on 2026-12-02 on the page cited. They are a
reading of public terms, not legal advice. Where terms are unclear, the
rule in `CONTENT_PIPELINE.md` §0 applies: a lawyer confirms before use.

### 1.1 Open and official resources

| Resource | Terms found | Commercial use by EIE | AI training | Verdict |
|---|---|---|---|---|
| NCERT textbooks (ncert.nic.in/textbook.php) | Copyright asserted; NCERT press release of 24 June 2026 warns that unauthorised reproduction is illegal. Free to read online. No open licence. | Not without written permission | Not addressed | **Restricted.** Request permission from NCERT if wanted. Curriculum mapping already uses the official syllabi instead |
| OpenStax (University Physics, Chemistry 2e, Biology 2e, Calculus) | **CC BY-NC-SA 4.0** (help.openstax.org licensing article). The University Physics Vol. 1 preface says the book "may not be used in the training of large language models" without prior written permission | No (needs OpenStax content-reuse request) | Explicitly prohibited without permission | **Restricted.** Earlier editions were CC BY 4.0; whether older copies can be relied on is a question for a lawyer, not assumed |
| CK-12 FlexBooks | CK-12 Curriculum Materials License: educational, non-commercial; excludes for-profit tutoring businesses; prohibits building or training AI/ML models | No | Prohibited | **Refused** (recorded so nobody imports it) |
| Khan Academy | CC BY-NC-SA; use in a paid or ad-supported product counts as commercial | No | Not addressed | **Refused** |
| DIKSHA | Hosts items under several licences (CC BY 4.0, CC BY-SA 4.0, and NC/ND variants) chosen per item by the uploader | Only the CC BY / CC BY-SA items, item by item | Not addressed | **Possible source**, but each item needs its own licence record and an authorship check (uploaders can only license what they own) |
| NPTEL | Copyright held jointly by the Ministry of Education, IITs/IISc and faculty; FAQ says material is "likely" to be Creative Commons "in the future" | Not established | Not addressed | **Restricted** until terms are confirmed in writing |
| CBSE sample papers and marking schemes | No reuse terms published | Unclear | Not addressed | **Official, pending.** Copyright Act s.52(1)(i) covers reproduction "in the course of instruction" and in examinations; whether that covers a commercial platform is a legal question |
| JEE Main / NEET (NTA) and JEE Advanced papers | No reuse terms published | Unclear | Not addressed | **Official, pending** a written legal check (already required by `CONTENT_PIPELINE.md` §1) |
| Third-party "PYQ databases" (e.g. sites aggregating JEE Advanced papers) | No licence or source statement found | No | — | **Do not use.** Origin and rights unverifiable |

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
| CA-5 | Owner owns independently authored original content without third-party material; commissioned content needs written agreements; provenance for every item | **APPROVED WITH CONDITIONS**; recorded in `CONTENT_PIPELINE.md` §0.1 and registry licence `eie-owner-authored-v1` |
