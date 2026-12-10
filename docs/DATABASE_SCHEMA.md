# Database Schema Design

Status: **Partly implemented.** Phase 1 milestone M1 (2026-12-02) created
the tables listed in §13 in `supabase/migrations/`; everything else is
still the logical design that later migrations will implement and refine. Column lists show the
important fields, not every audit column.

Conventions: `uuid` primary keys (`gen_random_uuid()`), `timestamptz`
everywhere, `created_at`/`updated_at` on every table, snake_case, enums as
Postgres enums only for values that are truly fixed (otherwise lookup
tables), soft-delete only where history matters (`archived_at`).

## 1. Entity-relationship overview

```
auth.users 1─1 profiles 1─* student_track_enrollments *─1 exam_tracks
                                                             │
education_boards 1─* exam_tracks 1─* exam_patterns 1─* pattern_sections
                                       │
            classes ─┐                 └─1 marking_schemes
                     ▼
subjects 1─* chapters 1─* topics 1─* concepts
              │             │
              ├─* chapter_track_map *─1 exam_tracks   (weight, objectives, syllabus_version_id)
              └─────────────┴─* topic_track_map

syllabus_versions *─1 exam_tracks   (source_id, academic_year, status)

sources 1─* knowledge_documents 1─* knowledge_chunks (embedding vector)
   │
   └─* questions 1─* question_options
          │  ├─1 question_answers (correct key / numeric value + tolerance)
          │  ├─* explanations
          │  ├─* question_concepts *─1 concepts
          │  └─* question_track_map *─1 exam_tracks (difficulty per track)
          │
exam_templates 1─* exam_template_sections 1─* exam_template_questions
      │
      └─* exam_attempts 1─* attempt_questions (frozen snapshot)
                │                 │
                └─* attempt_responses (1 per attempt_question)
                └─1 attempt_results

student_concept_stats / student_chapter_stats / student_subject_stats (aggregates)
recommendations
ai_conversations 1─* ai_messages 1─* ai_message_citations *─1 knowledge_chunks
ai_usage · ai_response_cache · embedding_cache
ad_placements · ad_campaigns · feature_flags
subscriptions (designed, not built)
user_roles · audit_log · jobs · guardian_consents
```

## 2. Identity

| Table | Key columns | Notes |
|---|---|---|
| `profiles` | `id` (= `auth.users.id`), `display_name`, `class_level`, `date_of_birth`, `preferred_language`, `onboarding_completed_at` | Created by trigger on sign-up. DOB needed to determine minor status. |
| `student_track_enrollments` | `user_id`, `track_id`, `target_year`, `is_primary` | A student may target JEE Main + JEE Advanced + CBSE together. |
| `user_roles` | `user_id`, `role` (`student`,`contributor`,`reviewer`,`senior_reviewer`,`rights_manager`,`content_admin`,`super_admin`), `subject_ids`, `track_ids` (qualification scope), `granted_by`, `granted_at` | Read by RLS helper `has_role()`. Never editable by the user. Role semantics in `CONTENT_PIPELINE.md` §4.1. |
| `guardian_consents` | `user_id`, `guardian_email`, `status`, `verified_at`, `method` | DPDP verifiable parental consent. |

## 3. Curriculum

| Table | Key columns | Notes |
|---|---|---|
| `education_boards` | `code` (`CBSE`,`NTA`,`IIT_JAB`), `name`, `country` | Board/body that owns the track. International boards later. |
| `exam_tracks` | `code` (`CBSE`,`JEE_MAIN`,`JEE_ADV`,`NEET_UG`), `board_id`, `name` | The four tracks. |
| `classes` | `level` (9–12, `dropper`), `label` | |
| `subjects` | `code`, `name` | Subjects are shared (Physics is Physics). Track relevance lives in maps. |
| `chapters` | `subject_id`, `class_id`, `slug`, `name`, `sort_order` | |
| `topics` | `chapter_id`, `slug`, `name`, `sort_order` | |
| `concepts` | `topic_id`, `slug`, `name`, `summary`, `workflow_state` | Smallest teachable unit; mastery is tracked here. |
| `syllabus_versions` | `track_id`, `academic_year`, `source_id`, `status` | Each official syllabus publication. |
| `chapter_track_map` / `topic_track_map` | `chapter_id`/`topic_id`, `track_id`, `syllabus_version_id`, `weight`, `learning_objectives` (jsonb), `is_deleted_from_syllabus` | Where tracks stay separate: same chapter, different objectives and weight per track. |

Why shared subject/chapter rows + maps rather than per-track copies: avoids
duplicated content and duplicated questions, while the map table carries
everything that differs per track. Chapter rows are only shared when the
content genuinely matches; when a track teaches a chapter differently it
gets its own row.

## 4. Content provenance

Full workflow: `CONTENT_PIPELINE.md`.

| Table | Key columns |
|---|---|
| `sources` | `kind` (`official_syllabus`,`official_bulletin`,`official_paper`,`textbook`,`publisher`,`owner`,`model`), `title`, `publisher`, `url`, `file_hash`, `retrieved_at`, `version` |
| `licences` | `source_id`, `licensor`, `scope` (jsonb: display, derivatives, ai_retrieval, ai_training), `allows_training`, `territory`, `starts_at`, `expires_at`, `document_path`, `status` |
| `contributor_agreements` | `user_id`, `version`, `rights_terms`, `signed_at` |
| `content_versions` | `entity_type`, `entity_id`, `version`, `snapshot` (jsonb), `change_note`, `author_id`, `created_at` — immutable |
| `validation_reports` | `content_version_id`, `checks` (jsonb: name, passed, blocking, detail), `created_at` |
| `review_tasks` | `content_version_id`, `assignee_id`, `stage` (`first_review`,`second_approval`), `status`, `due_at` |
| `review_decisions` | `review_task_id`, `reviewer_id`, `blind_solve` (jsonb; used only if the PROPOSED blind-solve method is approved), `checklist` (jsonb), `decision` (`approve`,`request_changes`,`reject`), `reason_code`, `notes`, `created_at` — immutable |
| `content_reports` | `entity_id`, `reported_by`, `kind` (`student_report`,`stats_flag`), `detail`, `status` |

Every content item (question, explanation, knowledge document) has:
- `origin` (`official_exam`, `licensed`, `owner_authored`, `ai_generated`)
  — set at intake and never updatable (trigger blocks changes);
- `human_edited` boolean; `generation_record` (jsonb: model, prompt
  version, date) required when `origin = 'ai_generated'`;
- `rights_status` (`pending`, `cleared`, `expired`, `withdrawn`);
- `workflow_state` (`draft`, `submitted`, `validating`,
  `validation_failed`, `in_review`, `changes_requested`, `reviewed`,
  `approved`, `published`, `reopened`, `retired`, `rejected`);
- `published_version` pointing at a row in `content_versions`.

Constraints enforced in the database, not only in the app:
- `official_exam_ref` is NULL unless `origin = 'official_exam'`.
- `workflow_state = 'published'` requires `rights_status = 'cleared'`, and
  for `ai_generated` at least two `approve` decisions by two different
  reviewers, neither the author (checked by a trigger).
- Students only read `published` content (RLS), except AI tutor output,
  which is labelled with its confidence class.

## 5. Question bank

| Table | Key columns | Notes |
|---|---|---|
| `questions` | `type` (`mcq_single`,`mcq_multi`,`numerical`,`integer`,`assertion_reason`,`matrix_match`,`subjective`), `stem` (Markdown + LaTeX), `media` (jsonb, Storage paths), `origin` (see §4), `official_exam_ref` (exam/year/shift, only if `origin='official_exam'`), `source_id`, `workflow_state`, `version`, `content_hash`, `stem_embedding vector` | `content_hash` + embedding support duplicate detection. |
| `question_options` | `question_id`, `label`, `body`, `sort_order` | |
| `question_answers` | `question_id`, `correct_option_ids uuid[]` or `numeric_value`, `tolerance`, `unit` | Separate table so RLS can hide answers during an exam. |
| `explanations` | `question_id`, `body`, `method_label`, `source_id`, `workflow_state`, `verification` (jsonb: tool, result) | Multiple methods per question. |
| `question_concepts` | `question_id`, `concept_id`, `is_primary` | |
| `question_track_map` | `question_id`, `track_id`, `difficulty` (1–5), `difficulty_source` (`authored`,`calibrated`) | Difficulty is per track: an easy JEE Adv question may be hard for CBSE. |

## 6. Exams

| Table | Key columns | Notes |
|---|---|---|
| `exam_patterns` | `track_id`, `effective_from`, `duration_minutes`, `source_id` | From official bulletins only. |
| `pattern_sections` | `pattern_id`, `subject_id`, `question_type`, `count`, `attempt_limit` | e.g. "attempt any N of M". |
| `marking_schemes` | `pattern_section_id`, `correct`, `incorrect`, `unattempted`, `partial_rule` (jsonb) | Data, not code. |
| `exam_templates` | `kind` (`full_mock`,`subject`,`chapter`,`custom`), `track_id`, `pattern_id`, `title`, `published_at` | A reusable test definition. |
| `exam_template_sections` / `exam_template_questions` | ordered question selection | |
| `exam_attempts` | `user_id`, `template_id`, `mode` (`exam`,`practice`; default `exam`), `status` (`in_progress`,`submitted`,`expired`), `started_at`, `deadline_at`, `submitted_at`, `client_seq_high` | Partial unique index: one `in_progress` attempt per user per template. `mode` was added to this column list on 2026-11-29 to match the practice design below (it was described but missing). `mode` is **PROPOSED**: the owner approved keeping it documented (2026-11-29) but not its final schema, constraints or implementation, which are resolved in Phase 8. |
| `attempt_questions` | `attempt_id`, `question_id`, `question_version`, `section_id`, `position`, `marking_snapshot` (jsonb) | Frozen at start. |
| `attempt_responses` | `attempt_question_id` (unique), `selected_option_ids`, `numeric_answer`, `status` (`not_visited`,`visited`,`answered`,`marked`,`answered_marked`), `time_spent_ms`, `client_seq`, `answered_at` (answer-submission time on the device), `received_at` (server receipt time), `session_id`, `updated_at` | Idempotent upsert; ignore lower `client_seq`. `answered_at` and `received_at` are stored separately (APPROVED requirement, 2026-11-28); session assignment uses `answered_at` (`AI_ARCHITECTURE.md` §8.1). |
| `attempt_results` | `attempt_id`, `score`, `max_score`, `correct`, `incorrect`, `unattempted`, `per_section` (jsonb), `scored_at`, `scoring_version` | Written once by the submit function. |

Practice attempts reuse `exam_attempts` with `mode='practice'` (no
deadline) so analytics has a single source of truth for responses. A
practice *attempt* is not the same as a study *session*
(`AI_ARCHITECTURE.md` §8.1): one practice attempt can span several
sessions. The constraints that go with `mode` (for example, `deadline_at`
null for practice, whether practice needs a template, and auto-submit
applying only to `mode='exam'`) are PROPOSED and finalised in Phase 8.

`study_sessions` — architectural direction **APPROVED 2026-11-29** (a
separate record for reliable session tracking). The exact schema is
**PROPOSED, NOT APPROVED** and is finalised before Phase 8; no database
implementation is authorised yet. Proposed logical design: `user_id`,
`track_id`, `kind` (`exam`,`practice`), `started_at`, `ended_at`,
`attempt_id` (for exam sessions). It records sessions as defined in
`AI_ARCHITECTURE.md` §8.1 (definition APPROVED 2026-11-28). Sessions are
derived from `answered_at`, so late-arriving offline answers join the
session they were answered in rather than creating, merging or splitting
sessions. To validate before Phase 8: whether practice sessions are kept
per track (proposal) or across tracks, and late offline-answer handling
(proposal: closed sessions are never merged; a late answer joins the
nearer session and the event is logged for the timestamp-validation
review).

### 6.1 Attempts, responses and study sessions (PROPOSED; finalised in Phase 8)

Approved inputs: the session definition (`AI_ARCHITECTURE.md` §8.1,
APPROVED 2026-11-28), separate `answered_at` and `received_at` (APPROVED
2026-11-28) and the `study_sessions` direction (APPROVED 2026-11-29).
Everything else in this subsection is PROPOSED or OPEN, and the exact
schema is not final.

1. **One practice attempt spanning several sessions (PROPOSED).** Session
   membership is decided per response, not per attempt. An answer in a
   practice attempt joins the student's open practice session for that
   track if the previous answer's `answered_at` is no more than 30 minutes
   earlier; otherwise it starts a new session. One practice attempt can
   therefore span several sessions, and one practice session can include
   answers from more than one practice attempt (two short sets done back to
   back). Attempts and sessions are linked only through responses.
2. **One exam attempt is exactly one session (rule APPROVED; mechanism
   PROPOSED).** A `study_sessions` row with `kind='exam'` and a unique
   `attempt_id` is created when the exam attempt starts and closed at
   submission or auto-submission. Every response of that attempt carries
   that session's id, whatever the gaps between answers. Starting or ending
   the exam closes the student's open practice session. Proposed invariant,
   enforced in the database: a response in an exam attempt always points at
   that attempt's exam session.
3. **Late offline answers (PROPOSED; validation method OPEN).** Session
   assignment uses `answered_at`, never `received_at`, so the moment an
   answer reaches the server does not decide its session. A late answer
   joins the session whose time window contains its `answered_at`. Answers
   that were genuinely made offline in a separate burst form their own
   session, because that is what the student did; synchronisation timing
   itself never creates, merges or splits sessions. Closed sessions are
   never merged; a late answer that falls between two closed sessions joins
   the nearer one and the event is logged. OPEN (Phase 8/9): the
   timestamp-validation method, and what happens when `answered_at` is
   implausible (after `received_at`, before the attempt started, or far in
   the past).
4. **Track-specific assignment (OPEN; proposal: per track).** Every attempt
   belongs to one track (an exam attempt through its template). Proposal:
   practice sessions are kept per student and track, so practising JEE Main
   and CBSE in the same half hour gives two sessions, and an answer counts
   toward a chapter only for the track of its attempt. OPEN (Phase 8):
   per-track or cross-track sessions (needs owner validation), and where a
   practice attempt without a template records its track (for example a
   `track_id` on `exam_attempts`).
5. **`attempt_responses.session_id` and `study_sessions` (PROPOSED).**
   `session_id` is a foreign key to `study_sessions.id`: each response
   belongs to exactly one session, and a session has many responses. The
   server sets it in the same transaction as the answer upsert; the client
   never supplies it. Once set from a response's first `answered_at`, it
   does not change if the student later edits that answer in the same
   attempt. `study_sessions` is derived data that can be rebuilt from the
   responses; `attempt_responses` remains the source of truth.

Also OPEN for Phase 8:
- An exam answer whose `answered_at` is before the deadline but which
  reaches the server after the deadline plus grace (for example after a
  long network outage). The current design rejects it on server time
  (`SYSTEM_ARCHITECTURE.md` §3.2, `TESTING.md` §3 scenario 4); this must be
  reconciled with the approved zero-lost-answers criterion.
- A practice answer whose `answered_at` falls inside an exam attempt's time
  window (for example from a second device).

## 7. Analytics & recommendations

| Table | Notes |
|---|---|
| `student_concept_stats` | `user_id`, `concept_id`, `track_id`, `items_attempted`, `sessions`, `first_at`, `last_attempt_at`, `correct`, `expected_correct`, `performance_index`, `time_ratio_median`, `session_accuracy_sd`, `trend_slope`, `trend_ci_low`, `trend_ci_high`, `ability_mean`, `ability_ci_low`, `ability_ci_high`, `p_weak`, `confidence_level` (`insufficient`,`low`,`moderate`,`high`), `framework_version` — see `AI_ARCHITECTURE.md` §8 |
| `student_chapter_stats`, `student_subject_stats` | Same shape, rolled up. Updated incrementally on attempt submit. |
| `recommendations` | `user_id`, `kind`, `target_entity`, `reason` (jsonb: evidence), `score`, `expires_at`, `dismissed_at`. Generated from confirmed results only; preliminary results never create recommendations automatically (APPROVED 2026-11-29). |

Raw `attempt_responses` remain the source of truth; stats tables can be
rebuilt from them at any time.

## 8. AI & knowledge

| Table | Notes |
|---|---|
| `knowledge_documents` | `source_id`, `title`, `track_ids`, `subject_id`, `chapter_id`, `content_hash`, `version`, `workflow_state` |
| `knowledge_chunks` | `document_id`, `ordinal`, `content`, `token_count`, `concept_ids uuid[]`, `metadata` (jsonb), `embedding vector(N)`, `embedding_model`, `content_tsv tsvector` |
| `ai_conversations` | `user_id`, `track_id`, `title`, `created_at` |
| `ai_messages` | `conversation_id`, `role`, `content`, `confidence_class`, `model`, `verification` (jsonb), `tokens_in`, `tokens_out` |
| `ai_message_citations` | `message_id`, `chunk_id`, `rank` |
| `ai_usage` | per-call cost/latency metering |
| `ai_response_cache` | `prompt_hash`, `model`, `response`, `expires_at` |
| `embedding_cache` | `content_hash`, `model`, `embedding` — never re-embed unchanged text |

`N` (embedding dimensions) is fixed by the embedding model chosen in Phase 5.
Changing models means a new column/table and a backfill job, not an in-place
edit.

## 9. Platform

`ad_placements` (`slot`, `enabled`, `allowed_contexts`), `ad_campaigns`,
`ad_contexts` (route group → context: `dashboard`, `curriculum_browse`,
`lesson`, `practice`, `pre_test_chapter_subject`, `pre_full_mock`, `exam`,
`other`; only `dashboard` and `curriculum_browse` can ever be enabled by
default, `pre_test_chapter_subject` only by explicit owner decision, the
rest are hard-coded off by a CHECK constraint), `ad_impressions` (aggregate counts only, no
profiling of minors), `feature_flags` (`key`, `enabled`, `rules` jsonb),
`subscriptions` (designed only), `audit_log` (`actor_id`, `action`,
`entity`, `before`, `after`, `request_id`, `prev_hash` (only if the PROPOSED hash chain is approved), `at`; append-only),
`jobs` (queue).

## 10. Indexing strategy (initial)

| Access pattern | Index |
|---|---|
| Student's attempts, newest first | `exam_attempts (user_id, started_at desc)` |
| Live attempt lookup | partial unique `(user_id, template_id) where status='in_progress'` |
| Expired attempts for auto-submit | partial `(deadline_at) where status='in_progress'` |
| Questions by concept/track/difficulty | `question_concepts (concept_id)`, `question_track_map (track_id, difficulty)` |
| Published content only | partial indexes `where workflow_state='published'` |
| Vector search | HNSW on `knowledge_chunks.embedding` (cosine); filter columns `track_ids` (GIN), `subject_id` |
| Keyword search | GIN on `content_tsv`; `pg_trgm` for formula/term fuzzy match |
| Duplicate questions | unique `content_hash`; HNSW on `stem_embedding` |
| Stats lookups | PK `(user_id, concept_id, track_id)` |

All list endpoints use keyset pagination.

## 11. Row Level Security (summary — detail in `SECURITY.md`)

- Student-owned tables (`profiles`, enrollments, attempts, responses,
  results, stats, recommendations, conversations, messages): `user_id =
  auth.uid()` for select/insert/update; no delete by students.
- `attempt_responses`: insert/update only while the parent attempt is
  `in_progress` and before `deadline_at + grace` (grace window: PROPOSED
  30 seconds, NOT APPROVED; finalised in Phase 8).
- `question_answers`, `explanations`: readable by a student only through a
  security-definer function after the relevant attempt is submitted, or in
  practice mode after answering.
- Curriculum/question tables: students read where
  `workflow_state='published'`; contributors write their own drafts;
  reviewers read items assigned to them; state changes only through
  security-definer workflow functions that enforce the approval rules.
- `user_roles`, `audit_log`, `ai_usage`, caches, `jobs`: no student access.

## 12. Data that is deliberately *not* stored

Raw passwords (Supabase Auth handles hashing), payment card data (future
provider handles it), precise location, contacts, device identifiers for
advertising.

## 13. Implemented tables (migrations)

| Migration | Tables and objects | Differences from the design above |
|---|---|---|
| `20261202100000_identity_foundation.sql` (M1) | `education_boards`, `exam_tracks` (the four tracks), `classes`, `profiles` (+ sign-up trigger `private.handle_new_user`, which also grants `student`), `user_roles` (+ enum `app_role`, `private.has_role()`, audit trigger), `student_track_enrollments`, `audit_log` (append-only by trigger, for every role), `feature_flags` (`ads.enabled` = false) | `classes` uses `level` as its primary key, and `profiles.class_level` references it. `audit_log` has no `prev_hash` (the hash chain is still PROPOSED). `guardian_consents` is not created yet: it waits for the age-policy decision (Q5). Students cannot delete enrolments yet. |

| `20261202120000_curriculum.sql` (M2) | `sources`, `subjects`, `chapters`, `topics` (shared catalogue); `syllabus_versions` (+ `syllabus_status`, one current per track, `known_gaps`, `notes`), `syllabus_version_sources`, `syllabus_units` (class level, subject, source page), `chapter_track_map`, `topic_track_map`; write policies via `private.can_manage_curriculum()` (content_admin, super_admin); audit trigger for signed-in writers; confirmed versions frozen by trigger | Units are per syllabus version (`syllabus_units`) rather than shared: tracks group chapters differently. `classes` stay as in M1. `concepts`, `licences` and the content-pipeline tables are not created yet. `topic_track_map` is per version, so a version can include part of a shared chapter. Seed: `supabase/seed/curriculum.sql`, generated by `scripts/build-curriculum-seed.ts` from `eval/syllabus/*.yaml`. |
| `20261202140000_question_bank.sql` (M3) | `questions` (+ enums `question_type`, `content_origin`, `rights_status`, `workflow_state`; origin immutable by trigger; `content_hash` unique), `question_options`, `question_answers` (engine `AnswerKey` as jsonb + `verification_status`), `explanations` (+ executable `reference_solution`), `question_topics`, `question_track_map` (per-track difficulty + `difficulty_source`); `public.ingest_question(jsonb)` (security invoker, one transaction); `private.can_manage_content()`, `private.is_content_staff()`, `private.flag_enabled()`; flag `content.fixtures_visible` (off) | `question_answers.key` is the engine's AnswerKey jsonb rather than option ids. Origin `synthetic_fixture` added for non-production fixtures; fixtures can never be published. AI-generated questions cannot be published at all until the review tables exist. Students cannot read answers or explanations. `question_concepts`, `stem_embedding`, `content_versions` and the review tables are not created yet. Seed: `supabase/seed/questions.sql`, generated by `scripts/build-question-seed.ts`. |
| `20261202160000_attempts.sql` (M5) | `marking_schemes` (official rows cite their bulletin; `practice-default` +1/0/0 is labelled unofficial), `exam_attempts` (+ enums `attempt_mode`, `attempt_status`), `attempt_questions` (marking frozen at start, `answer_unit`), `attempt_responses` (+ `response_status`; `answered_at` and `received_at` separate; `normalized`, `is_correct`, `score`, `locked`), `attempt_results`; functions `start_attempt`, `save_response`, `submit_attempt`, `attempt_review` (security definer), `private.grade()`, `private.track_question_pool()` | Students only read these tables; every write goes through the functions, which check ownership, deadlines (server time, 60 s grace) and `client_seq`. Grading is in SQL against the hidden key, from a normalised answer computed by the server. `exam_templates`, `pattern_sections`, the one-in-progress-attempt index and `study_sessions` are not created (sessions are derived from `answered_at` in analytics; their table is still PROPOSED). Marking seed: `supabase/seed/marking.sql`. |
| `20261202180000_analytics.sql` (M6) | `public.my_response_events(track)` (security definer, caller's own attempts only: chapter placement in that track and per-track difficulty), `public.my_attempt_windows(track)` | No stats tables (`student_*_stats`, `recommendations`) yet: the engine computes the analysis on request from raw responses, which stay the source of truth. |
| `20261202200000_knowledge_sources.sql` | `content_tier`, `content_use`, `licence_basis`, `licence_status`, `material_type`, `segment_kind`, `extraction_status`, `mapping_status`; `sources` gains `tier` (rights managers only), `material`, `authors`, `edition`, `publication_year`, `isbn`, `language`, `subject_codes`, `track_codes`; `licences` (per-use grants, immutable terms once decided, no delete; `ai_decision_ref` required when `ai_training` or `third_party_ai_processing` is granted); `source_documents` (private-store path, SHA-256, extractor); `source_segments` (kind, content, hash, pages, chapter label/suggested chapter, metadata); `questions.derived_from_segment_id`; functions `tier_allows`, `source_permits`, `segments_for_use` (with `via_external_ai`, default true), `retire_questions_without_rights`; triggers gating storage, derivation and publication | Design: `CONTENT_PIPELINE.md` §6, ADR-025. Embeddings for segments are not added (no embedding model approved). Existing official sources were placed in `official_public`; none has a licence row yet, so they permit nothing until a rights decision is recorded. |
| `20261202220000_rights_hardening.sql` | Stabilisation fixes to the rights gates: a stored document's `source_id`/`sha256` and a segment's `document_id` are immutable; a decided licence cannot return to `draft`; a published question's rights are re-checked whenever its `source_id` or `derived_from_segment_id` changes; a stem reproducing 40+ normalised characters of a stored segment must name that segment (`private.norm_text`). Tests: `08_rights_bypass.test.sql` |
| `20261202230000_exam_integrity.sql` | Stabilisation: helpers `private.running_exam_questions`, `private.key_seen`, `private.visible_explanation`; `start_attempt` caps open attempts at 5, keeps running-exam questions out of practice and serves unseen questions first; `save_response` refuses practice grading of a running-exam question; `submit_attempt` idempotent; `attempt_review` hides running-exam questions and unpublished explanations; integer answers must be whole numbers | Tests `09_exam_integrity` |
| `20261202240000_publication_review.sql` | `question_reviews` (+ enum `review_decision`; insert-only, reviewer = caller, audited); publishing needs independent approvals (1, or 2 for AI-generated), only rights managers change `rights_status`, no direct insert as published; `private.assert_not_copied` checks questions, explanations and options against stored segments | Tests `10_publication_review` |
| `20261202250000_source_visibility.sql` | `sources` read policy split: `official_public` rows readable by everyone, all rows by content staff and rights managers | Tests `11_source_visibility` |
| `20261203100000_knowledge_layer.sql` (P1-M1) | Enums `knowledge_store`, `knowledge_status`; `knowledge_entries` (envelope columns + store-specific `payload` jsonb, `permitted_uses`/`effective_uses`, `reviews`, `knowledge_version`; checks: effective ⊆ permitted, reviewed statuses need ≥2 reviews, an unreviewed agent-drafted entry is never displayable), `knowledge_track_map` (explicit entry → track → chapter; trigger `private.guard_knowledge_track_map` refuses a chapter outside that track's syllabus), `concept_edges` (prerequisite / explains), `question_concepts` (role tests / uses / distractor_targets; the engine only suggests; confirmed needs `confirmed_by`; audited) | Canonical copy in `knowledge/*.yaml` (ADR-031); seed `supabase/seed/knowledge.sql` generated by `scripts/build-knowledge-seed.ts`. Entries are read-only to every signed-in role: anon and students see approved displayable entries only, content staff see all. Concepts stay in code (`src/server/engine/concepts/library.ts`), so concept ids are checked, not foreign keys. Tests `12_knowledge_layer` |
| `20261205100000_platform_roles.sql`, `20261205100100_admin_access.sql` (PF-1) | `app_role` gains `support` and `analyst`; `private.role_permissions(role)` (role → named permissions, mirrored in `src/server/authz/permissions.ts` and compared by a unit test), `private.has_permission(text)`, `public.my_access()` (caller's own roles and permissions), `public.admin_audit_log(limit, before_id, entity)` (audit log for `audit.read` holders, newest first, page ≤ 200) | No new table. The audit log table itself stays closed to every client role; reads go through the function. Design: `docs/architecture/PLATFORM_ARCHITECTURE.md` §3, ADR-034 (Proposed). Tests `13_admin_access` |
| `20261205110000_admin_overview.sql` (PF-2) | `profiles.is_synthetic` (set at sign-up from the reserved domains `synthetic.eie.invalid` and `example.test` by `private.handle_new_user`; not client-writable); `private.small_count` (1–4 → null), `private.suppress_cells` (complementary suppression), `private.student_ids(synthetic)` (confirmed accounts only); index `exam_attempts_started_at_idx`; `public.admin_overview()` (`overview.read`: accounts, per-track real students enrolled and active in 7 days, synthetic figures apart, question and Knowledge Layer counts, sources), `public.admin_exam_tracks()` (`exams.read`: syllabus versions with gaps, chapters, questions, marking schemes), `public.admin_knowledge_coverage()` (`knowledge.read`: entries by store and status, per-track mapping) | Aggregates only: no function returns a student's row. Real-student figures count students, never attempts; cells of 1–4 are null, with complementary suppression and the total hidden while a cell is; synthetic accounts are always counted separately. Tests `14_admin_overview` |
| `20261205130000_exam_configuration.sql` (ADR-033) | Enum `exam_track_status` and `exam_tracks.status` replacing `is_active` (CBSE, JEE_MAIN, NEET_UG `internal`; JEE_ADV `planned`; none `active`); `exam_tracks.current_configuration_id`; `private.track_open_to_me(status)` (active → everyone; internal/beta → staff and synthetic accounts) used by the track read policy, the enrolment policy and `start_attempt`; enum `exam_configuration_state` and table `exam_configurations` (track, version, class levels, question formats, syllabus version, marking scheme codes, closed-set answer rules, notes); `private.exam_configuration_problems()` (validation), immutability and always-on audit triggers; functions `admin_exam_configurations` (`exams.read`), `create_exam_configuration_draft`, `update_exam_configuration_draft`, `discard_exam_configuration_draft`, `publish_exam_configuration`, `adopt_exam_configuration`, `retire_exam_configuration`, `set_exam_track_status` (all `exams.configure`) | Visitors and real accounts see no track until one is `active`. The table is closed to clients; every write is a function. Publishing does not adopt; adopting does not activate; beta/active need an adopted configuration whose syllabus is `confirmed`, and a reason. Audit rows are written even for the service role. CBSE may configure classes 8–12 (the `classes` table is unchanged: no class 8 for profiles). Tests `15_exam_configuration` |
| `20261205140000_material_intake.sql` (PF-4, first slice) | Private Storage bucket `intake` (PDF, text, Markdown; 50 MB) with insert for `uploads.create` (only at `<sha256>/<uuid>`) and read for intake staff (`private.can_see_intake()`), no update or delete; enums `provenance_class`, `intake_status`, `curriculum_kind`; tables `material_uploads` (path, sha256 unique among open uploads so a rejected or withdrawn file can be uploaded again, size, sniffed MIME, display filename, claimed source/date/licence, `supersedes_id`, status) and `material_upload_classifications` (append-only versions: provenance, kind, document type, tracks, class levels 6–12, subjects, verification evidence, `verified_against`); functions `material_upload_by_sha`, `register_material_upload` (name must start with the hash; object must exist, belong to the caller and match the size), `classify_material_upload` (`uploads.classify`), `close_material_upload` (withdraw by uploader or classifier, reject by reviewer), `admin_material_uploads`, `admin_material_upload` | Tables closed to clients. No intake status means "approved" or "in the Knowledge Layer"; classifying moves an upload only to `awaiting_rights`. Registering as `third_party_verified` is refused; reclassifying to it needs a written item-by-item comparison and the official document compared with, recorded by someone other than the uploader. The stored file of an upload never changes. Audited for every writer. The design's `source_document_versions`, `extraction_runs`, `segment_duplicates` and `content_approvals` come in later slices. Tests `16_material_intake` |
| `20261205150000_material_rights_extraction.sql` (PF-4, second slice) | `material_uploads` gains `source_id`, `document_id` (both fixed once set), `rights_recorded_by/at`; table `material_extraction_runs` (append-only: run number, status, extractor, pages, pages needing OCR, segment and exact-duplicate counts, error); trigger `source_segments_guard_intake` (segments of an uploaded document cannot be added or deleted, and their text, structure, chapter label and metadata cannot change; only the chapter mapping can); `private.intake_store_licensed()` (active in-date licence row listing `store`, synthetic tier not enough); `private.segment_usable()` used by `segments_for_use` and a new questions trigger; functions `admin_intake_sources`, `record_material_rights` (`rights.manage`; licence must list `store`), `record_material_extraction` (`uploads.classify` and `curriculum.manage`; creates the `source_documents` row and segments, hashes computed in SQL, once per upload), `admin_material_segments` | Unreviewed uploaded segments are never usable or derivable. No licence is created and nothing writes to `knowledge_entries`. Tests `17_material_rights_extraction` |
| `20261205160000_material_review.sql` (PF-4, third slice) | `private.owner_accounts` (service role only), `private.intake_version_hash()` (hash of every segment's order, kind, text hash and metadata), table `material_upload_reviews` (append-only approve/reject with notes and the version hash, one per reviewer; no grants, insert trigger sets the reviewer to the signed-in user and re-checks permission, independence, status and hash), `private.counting_approvals()` (current version; not the uploader, the extractor or an owner account; reviewer still holds `uploads.review`; none if rejected), trigger `material_uploads_guard_reviewed` (`reviewed` needs two counting approvals; inserts start as `uploaded`), trigger `source_segments_guard_reviewed_mapping` (mapping frozen once review starts), `admin_material_segments` returns full text, function `review_material_upload` (`uploads.review`), `admin_material_upload` gains the review state | `reviewed` makes segments usable only within their licence; no Knowledge Layer writes. Tests `18_material_review` |
| `20261205170000_admin_questions.sql` (PF-5, first slice) | `private.can_see_questions()` (= `private.is_content_staff()`, the same people who already read questions and keys under RLS), functions `admin_questions` (filters by state, origin, track, literal text search; keyset paging) and `admin_question` (options, key, explanations, placements, source, review decisions without reviewer ids on screen) | Read-only; no table or policy changes, and no reader beyond the existing RLS. Tests `19_admin_questions` |
| `20261210100000_owner_console.sql` (owner console, ADR-036 Proposed) | Enum `account_status`; `profiles.account_status`, `status_changed_at`, `status_reason` (not client-writable); `public.my_account_status()`; `private.is_student_only`, `private.staff_account_json`, `private.check_staff_role_change`; functions `admin_students`, `admin_student` (audited view), `admin_set_student_status` (also bans the auth user and deletes their sessions), `admin_staff`, `admin_find_account` (exact e-mail only), `admin_grant_role`/`admin_revoke_role` (never `super_admin` or `student`, never one's own), `admin_set_feature_flag`, `admin_curriculum`, `admin_confirm_syllabus_version` (typed code; `curriculum.manage` + `exams.configure`), `admin_content_inventory` | No new table, role or permission. Tests `20_owner_console` (53 checks) |
| `20261210110000_suspension_enforcement.sql` (ADR-036 Proposed) | `private.is_suspended()`; RESTRICTIVE policy "Suspended accounts have no access" (`for all to authenticated`) on every table in `public`; `private.reject_suspended_request()` set as PostgREST `db_pre_request` on role `authenticator`. A suspended account's existing token reads and writes nothing and calls no function. **Every new `public` table must add the same policy** | Tests `21_suspension` (31 checks) |

RLS is enabled on every table in the same migration; `anon` and
`authenticated` get explicit grants only, including column-level `update`
grants on `profiles` and `student_track_enrollments`. Helper functions live
in schema `private`, which the Data API does not expose. Tests:
`supabase/tests/database/*.test.sql`.

