# 0009: A Postgres job queue, used as a scheduler

Status: accepted, 2026-11-28

## Context

Two things wait in this system. A proposal waits for a human, for minutes or days. An outcome check waits 7 and 30 days after first contact. Both must survive a restart. The whole system is one process and one Postgres, run by one person.

## Options

1. **pg-boss**, a job queue on Postgres with cron schedules and delayed jobs ([repository](https://github.com/timgit/pg-boss)).
2. **A durable workflow engine**: Inngest, Trigger.dev or Temporal. Workflows that sleep for 30 days and resume are their core feature. Each adds a service to run or a hosted dependency.
3. **`setInterval`.** Nothing to install. No protection against two processes doing the same work.

## Decision

Option 1, in its smallest form.

- **Waiting for a human is not a job.** A proposal is a row with a status. Approving it is an HTTP request. Nothing is suspended, so nothing needs resuming.
- **A due date is not a job either.** Each outcome check is a row with `due_at`. pg-boss runs one sweep every hour that measures whatever is due, with `FOR UPDATE SKIP LOCKED` so two workers never take the same check.

The first design queued one delayed job per check, 7 and 30 days ahead. It was dropped before being built: the due date would have lived in the queue's tables, out of reach of our own clock in tests, and a lost job would have meant a silently missing measurement. With the date in our table, a missed sweep loses nothing: the next one catches up.

## Consequences

- "Seven days later" is tested by moving a clock, with no queue involved. One integration test covers the queue itself.
- Measurements are up to an hour late. For windows of 7 and 30 days this does not matter.
- pg-boss owns a schema in the same database and migrates it itself.

## How we would know we were wrong

- A workflow needs several durable steps with waits between them, each depending on the previous result. That is what the engines in option 2 are for.
- More than one worker machine is needed.
- The hourly sweep takes longer than an hour.
