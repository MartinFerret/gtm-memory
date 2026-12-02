# gtm-memory: data model

Status: accepted 2026-11-28. Compared with the migrations on 2026-12-02 (`server/migrations/0001` to `0007`). One Postgres database per environment (`demo`, `real`). Jobs live in the schema managed by pg-boss and are not described here.

This document describes the target model. v0.1 creates part of it. A table or a column marked **planned** is not in any migration yet; it is created by the roadmap step that needs it. Everything not marked exists as written.

| Exists in v0.1 | Planned |
|---|---|
| `environment_marker`, `account`, `account_key`, `source`, `source_segment`, `lead_scrape_run`, `fact`, `memory_decision`, `approach`, `proposal`, `proposal_citation`, `action_execution`, `audit_log`, `outcome_check`, the `approach_scoreboard` view | `account_merge`, `contact`, `autonomy_policy`, `erasure_log`, `opposition`, the erasure command |

Conventions:

- Every table has `id uuid`, except `proposal_citation` (its key is the pair it links) and `environment_marker` (one row).
- `created_at timestamptz` is on `account`, `account_key`, `source`, `lead_scrape_run`, `memory_decision`, `approach`, `proposal`, `action_execution` and `outcome_check`. `fact` has `recorded_at` and `audit_log` has `at` instead; `source_segment` and `proposal_citation` carry no date of their own.
- What is written "enum" below is a `text` column with a check constraint, not a Postgres enum type.
- Nothing is deleted by business logic. The only hard deletes will come from the erasure command (planned).

## Overview

```mermaid
erDiagram
  account ||--o{ account_key : "identified by"
  account ||--o{ account_merge : "merged into"
  account ||--o{ contact : has
  account ||--o{ source : "is about"
  source ||--o{ source_segment : "split into"
  source_segment ||--o{ fact : "quoted by"
  account ||--o{ fact : has
  fact ||--o{ memory_decision : "produced by"
  account ||--o{ proposal : receives
  approach ||--o{ proposal : uses
  proposal ||--o{ proposal_citation : cites
  fact ||--o{ proposal_citation : "cited in"
  proposal ||--o{ action_execution : "executed as"
  account ||--o{ outcome_check : "measured by"
  outcome_check ||--o| fact : "written back as evidence"
```

The diagram shows the target model. `account_merge`, `contact` and their relations are planned.

## Environment

### `environment_marker`
One row, written at the first start: `environment` (`demo` or `real`) and `claimed_at`. A later start under the other environment stops (ADR 0019).

## Identity

### `account`
A business we sell to, or might.

| Column | Type | Notes |
|---|---|---|
| `display_name` | text | |
| `arm` | enum `treatment`, `holdout` | Set once at creation from a hash of the first identity key and a fixed salt. Never updated. |
| `merged_into` | uuid null | **Planned** (roadmap step 4). Pointer to the surviving account. Reads follow it. Clearing it reverts the merge. |
| `do_not_contact` | bool | **Planned** (roadmap step 2). Blocks every proposal. |
| `first_outbound_at` | timestamptz null | Start of the outcome clock, in either arm. |
| `crm_company_id` | text null | **Planned**. Identifier in this environment's HubSpot account. Today the CRM is addressed by our own account ID (ADR 0007). |
| `synthetic` | bool | Always true in `demo`. |

### `account_key`
The dedup cascade. `unique (kind, value)`.

| Column | Type | Notes |
|---|---|---|
| `account_id` | uuid | |
| `kind` | enum `place_id`, `domain`, `phone` | Priority in that order. |
| `value` | text | Normalised: registrable domain, E.164 phone. Free mail and social domains are never stored as `domain`. |
| `source_id` | uuid null | Where the key came from. |

### `account_merge` (planned, roadmap step 4)
One row per merge, kept after a revert.

| Column | Type | Notes |
|---|---|---|
| `surviving_account_id`, `merged_account_id` | uuid | |
| `decided_by` | enum `rule`, `model`, `human` | |
| `reason` | text | For a rule: the key that matched. For a model: its justification. |
| `reverted_at`, `revert_reason` | | Null while the merge stands. |

### `contact` (planned)
A person at an account. Until it exists, a speaker is kept on the fact itself as `speaker_role` and `speaker_label`.

| Column | Type | Notes |
|---|---|---|
| `account_id` | uuid | |
| `full_name`, `role`, `email`, `phone` | text null | |
| `do_not_contact` | bool | |
| `crm_contact_id` | text null | |

## Sources

### `source`
One raw input. `unique (content_hash)` makes ingestion idempotent.

| Column | Type | Notes |
|---|---|---|
| `kind` | enum `lead_record`, `call_transcript`, `call_recap`, `email`, `document`, `crm_snapshot`, `human_note`, `outcome_observation` | |
| `account_id` | uuid null | Null until identity is resolved. |
| `external_id` | text null | Gmail message ID, Apify run and item, HubSpot object ID. |
| `occurred_at` | timestamptz | Date of the source in the world. Reference for relative dates. |
| `raw_path` | text null | File under the git-ignored data directory. |
| `language` | text null | |
| `synthetic` | bool | |

### `source_segment`
A span of a source attributed to one speaker. A document without speakers has segments with `speaker_role = unknown`.

| Column | Type | Notes |
|---|---|---|
| `source_id`, `ordinal` | | |
| `speaker_role` | enum `prospect`, `us`, `unknown` | |
| `speaker_contact_id` | uuid null | **Planned**, with `contact`. |
| `speaker_label` | text null | Label as found in the file. |
| `text` | text | |
| `start_char`, `end_char` | int | Position in the raw source. |
| `start_ms` | int null | **Planned**. For audio. |

### `lead_scrape_run`
The Apify cache and credit ledger. `unique (input_hash)`.

| Column | Type | Notes |
|---|---|---|
| `input_hash` | text | Hash of actor and normalised input. |
| `actor` | text | The scraper that was run. |
| `provider_run_id` | text | |
| `cost_usd` | numeric | As reported by Apify, unrounded. |
| `item_count` | int | |
| `dataset_path` | text | Local copy under the data directory. Apify keeps only the 10 most recent runs on the free plan. |

## Memory

### `fact`
An immutable statement about an account. Only `superseded_at` and `superseded_by` are ever set after insert, once; a trigger rejects any other update.

| Column | Type | Notes |
|---|---|---|
| `account_id` | uuid | |
| `contact_id` | uuid null | **Planned**, with `contact`. When the fact is about a person. |
| `type` | enum `icp_attribute`, `objection`, `buying_reason`, `decision_maker`, `budget`, `next_step`, `status`, `approach_outcome` | |
| `attribute` | text | Key inside the type, e.g. `sector`, `has_website`. |
| `value` | jsonb | Shape validated by the Zod schema of the type. |
| `value_text` | text | Canonical sentence, used for search. |
| `authority` | enum, ordered: `model_extraction` < `third_party_data` < `human_note` < `crm_human_field`; `measured_outcome` for evidence | A CRM value that matches our own write log is an echo and creates no fact. |
| `confidence` | real | 0 to 1. Fixed at 1 for non-model authorities. |
| `source_id`, `segment_id` | uuid | Provenance. `segment_id` is null for a fact that quotes nothing, such as a lead record's attribute. |
| `quote` | text null | Exact substring of the segment. Mandatory for `model_extraction`: a check constraint refuses the row without a quote and a segment. |
| `quote_start`, `quote_end` | int null | Offsets in the segment. |
| `speaker_role`, `speaker_label` | text null | Who said it, copied from the segment. |
| `speaker_contact_id` | uuid null | **Planned**, with `contact`. |
| `valid_from`, `valid_to` | timestamptz | True in the world. `valid_to` null means still true as far as we know. |
| `recorded_at`, `superseded_at` | timestamptz | Known to the system. `superseded_at` null means this is our current record. |
| `superseded_by` | uuid null | |
| `stale_after` | timestamptz null | **Planned** (roadmap step 4). `valid_from` plus the type's time to live. Past it, reads label the fact stale. |
| `trace_id` | text null | Run that produced it. |
| `model`, `prompt_version` | text null | For `model_extraction`. |

How changes are written:

| Situation | What is written |
|---|---|
| New information | Insert a fact. |
| The world changed (budget went from 5 k to 8 k) | Supersede the old row. Insert its copy with `valid_to` set to the new fact's `valid_from`. Insert the new fact. |
| We were wrong (correction) | Supersede the old row. Insert the corrected fact with the same `valid_from`. |
| Lower authority contradicts higher | Nothing changes in `fact`. A `memory_decision` with `ignore` and `conflict = true` is recorded. |

Current view: `superseded_at is null and valid_to is null`. As known on date T: `recorded_at <= T and (superseded_at is null or superseded_at > T)`.

### `memory_decision`
The explicit update step. One row per candidate, including ignored ones.

| Column | Type | Notes |
|---|---|---|
| `account_id` | uuid | |
| `source_id` | uuid null | The source the candidate came from. |
| `seq` | bigserial | Order of decisions, finer than `created_at`. |
| `candidate` | jsonb | The candidate as extracted. |
| `operation` | enum `add`, `complete`, `invalidate`, `ignore` | |
| `compared_fact_ids` | uuid[] | Near facts that were considered. |
| `result_fact_id` | uuid null | Fact created, if any. |
| `decided_by` | enum `rule`, `model`, `human` | |
| `reason` | text | |
| `conflict` | bool | True when a lower authority contradicted a higher one. Recorded today; showing it to the operator is planned (roadmap step 4). |
| `trace_id` | text | |

### Fact type policy (configuration, not a table)
Per type: an eval error weight, in `server/src/evals/extraction-score.ts`. A time to live per type is **planned** with `stale_after`; for example a budget ages in months, a sector does not age.

## Decision and execution

### `approach`
Operator-defined. `unique (segment, angle, channel)`.

| Column | Type | Notes |
|---|---|---|
| `segment`, `angle`, `channel` | text | e.g. "restaurant without website", "unused Google reviews", "email". |
| `applies_to` | jsonb | The condition on an account's facts that puts it in the segment. |
| `active` | bool | |

### `proposal`
An action waiting for, or past, a human decision.

| Column | Type | Notes |
|---|---|---|
| `account_id` | uuid | Never a holdout account: a trigger refuses the insert. The same refusal for a do-not-contact account is **planned**, with `account.do_not_contact`. |
| `origin` | enum `qualify_lead`, `update_deal_after_call`, `account_advisor` | |
| `action_type` | enum `create_company`, `create_contact`, `create_deal`, `change_deal_stage`, `add_note`, `create_task`, `suggested_email` | |
| `approach_id` | uuid null | |
| `payload` | jsonb | What would be written. |
| `preview` | jsonb | Before and after, computed from live CRM state. |
| `idempotency_key` | text unique | Hash of account, action type and payload. |
| `status` | enum `pending`, `approved`, `rejected`, `executing`, `verified`, `failed`, `expired` | |
| `autonomy_mode` | enum `approval_required`, `automatic` | **Planned** (roadmap step 7). Mode in force when created. Today every proposal needs approval. |
| `decided_by`, `decided_at`, `decision_reason` | | The operator's edit or rejection reason. |
| `edited_payload` | jsonb null | When the operator edited before approving. |
| `trace_id` | text | |

### `proposal_citation`
Why the proposal was made. `(proposal_id, fact_id)`, with `role` enum `supports`, `evidence_for`, `evidence_against`.

### `action_execution`
One row per attempt.

| Column | Type | Notes |
|---|---|---|
| `proposal_id`, `attempt` | | |
| `crm_object_type`, `crm_object_id` | text | |
| `write_status` | enum `written`, `error` | |
| `verification` | jsonb | Expected and observed state, and the done-gate outcome `done` or `not_done`. |
| `verified_at` | timestamptz null | |
| `trace_id` | text | Also written in the CRM activity. |

### `autonomy_policy` (planned, roadmap step 7)
`unique (action_type)` per database.

| Column | Type | Notes |
|---|---|---|
| `action_type` | enum | |
| `mode` | enum `approval_required`, `automatic` | Default `approval_required`. |
| `changed_by`, `changed_at`, `reason` | | Only a human changes it. |

Eligibility will be a view over `proposal` and `action_execution`: executed count, share approved without edit, share verified, last failure. Planned with the table.

### `audit_log`
Append-only: a trigger refuses any update. `at`, `seq`, `actor` (`human`, `system`, `advisor`), `event`, `entity_type`, `entity_id`, `detail jsonb`.

## Measurement

### `outcome_check`
Created when `first_outbound_at` is set; an hourly sweep run by pg-boss measures the ones that are due (ADR 0009). `unique (account_id, window_days)`.

| Column | Type | Notes |
|---|---|---|
| `account_id` | uuid | Both arms. |
| `window_days` | int | 7 or 30. |
| `due_at`, `checked_at` | timestamptz | |
| `replied`, `meeting_booked`, `deal_advanced` | bool null | |
| `opened` | bool null | Debug only. Never shown as a result. |
| `approach_id` | uuid null | The approach used on the account, if any. |
| `proposal_id` | uuid null | Proposal executed before the window, if any. |
| `simulated` | bool | True in the demo: no mailbox is read yet. |
| `evidence_fact_id` | uuid null | The `approach_outcome` fact written back. |

### `approach_scoreboard` (view)
One row per approach, arm and window (7 or 30 days): accounts measured, replies, meetings, deals advanced, and how many of those outcomes are simulated. The view holds counts only. Whether the sample is large enough (30 accounts per arm) is computed by the code that reads it, `server/src/measurement/scoreboard.ts`, which also labels simulated outcomes. Excluding simulated outcomes outside `demo` is **planned** with the first real measurement (roadmap step 7).

## Erasure (planned, roadmap step 2)

Nothing in this section exists yet: no table, no command (ADR 0013 is a direction with no file).

### `erasure_log`
`at`, `subject_kind` (`contact`, `account`), `rows_deleted jsonb` (count per table), `files_deleted int`, `crm_delete_requested bool`. No name, no identifier, no hash.

### `opposition`
The only data kept after an erasure. Single use: never import again, never contact. `unique (kind, value_hash)`.

| Column | Type | Notes |
|---|---|---|
| `kind` | enum `domain`, `email` | |
| `value_hash` | text | HMAC of the normalised value with a secret salt kept outside the database. |

No link to `erasure_log`, no date finer than the month, no other column.

The erasure command deletes, for the subject: `fact`, `memory_decision`, `source`, `source_segment`, raw files, matching items in cached scrape datasets, `contact`, `account_key`, `proposal` and its children, `outcome_check`, and redacts `audit_log.detail` for those entities.
