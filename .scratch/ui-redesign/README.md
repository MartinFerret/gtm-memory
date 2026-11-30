# Interface redesign: mockups and captures

Working files of the redesign ("Dossier", direction A). Everything shown is synthetic: the demo's eight invented businesses, each marked "synthetic" on screen.

## Captures (`after/`)

Taken on 2026-11-30 from the one-command demo, on a fresh database, with `capture.mjs`. All 24 were looked at one by one on that day.

| Screen | Files |
|---|---|
| Approvals | `approvals-light`, `approvals-dark`, `approvals-tablet-light`, `approvals-tablet-dark` |
| Approvals, one proposal | `detail-edit-light`, `detail-reject-dark`, `detail-source-open-light`, `detail-source-open-dark` |
| Confirmation before a write to the real CRM | `confirm-real-crm-light`, `confirm-real-crm-dark` |
| Accounts | `accounts-list-light`, `accounts-list-dark`, `accounts-list-filter-holdout-light` |
| One account | `account-light`, `account-dark`, `account-tablet-light`, `account-holdout-light`, `account-holdout-dark` |
| Results | `results-light`, `results-dark`, `results-tablet-light` |
| Evals | `evals-light`, `evals-dark`, `evals-tablet-light` |

The two `confirm-real-crm` captures are staged: the demo's data, with the server's health answer replaced by "real environment, HubSpot" so that the confirmation shows. The server itself refuses that combination, a synthetic account in the real environment (ADR 0019). They show the confirmation, not something that can happen.

## Mockups

- `direction-a.html`, `direction-b.html`: the two directions proposed. A was chosen.
- `evals-mockup.html`, `mockups/evals-light.png`, `mockups/evals-dark.png`: the Evals screen as approved before it was built. The built screen differs: it opens on "How to read these numbers", and both scores carry the same "one fact from failing" mark.

## Removed

The captures of the interface before the redesign (`before/approvals.png`, `before/results.png`) and of the old Results page inside the new shell (`after/results-in-new-shell-light.png`) were removed on 2026-11-30. They are in the git history.
