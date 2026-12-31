# Codex CLI fixtures

**These records are synthetic, not real.** No real Codex CLI rollout was at
hand when the adapter was written (Story 2.5). Their input was written by
hand after what Codex CLI 0.180.0 writes, as read from its source, and passed
through `scripts/deidentify-codex.mjs`, which wrote the files here. They have
the shape that script gives real records, but nothing in them has been
checked against a real rollout.

## What is here

- `sessions/2026/01/01/rollout-2026-01-01T00-00-00-00000000-0000-4000-8000-000000000001.jsonl`:
  one thread started from the terminal, 18 lines, two turns.
  1. A plain turn: `turn_context`, `task_started`, the user's message, a
     `reasoning` item, an `exec_command` call with its output about a second
     later, an `apply_patch` call (a `custom_tool_call`) with its output,
     the assistant's message, `token_count` and `task_complete`.
  2. A turn that waits for approval: `task_started`, the user's message, an
     `exec_command` call whose output comes 15 seconds later (the call
     waited for the user to approve it), the assistant's message and
     `task_complete`.
- `session_index.jsonl`: Codex CLI's name index, one line: the thread was
  renamed after its second turn.

`test/main/detection-codex-fixtures.test.ts` reads them.

## Replacing them with real records

Remove `sessions/` and `session_index.jsonl` from this folder first (the
script never overwrites a file). Then run this from the repo's root, with
the rollouts to keep:

```sh
node scripts/deidentify-codex.mjs --out test/fixtures/codex --index ~/.codex/session_index.jsonl ~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl
```

The script only reads what it is given, keeps only what its allowlist names
(see the comment at its top) and prints counts only. Afterwards, update what
the test expects of the fixtures, and this file.
