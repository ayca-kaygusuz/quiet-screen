# Quiet Screen v0.8.2

Finish watching / Finish rewatch fills only missing known episodes in the current
viewing and marks that viewing complete. Logged episodes retain their dates and
prior viewings remain separate.

- Unassigned legacy episode logs require an explicit review before completion.
- Saving re-reads current progress; a stale dialog cannot finish a replacement run.
- Repeated and concurrent finishes of the same run do not add extra completions.
- Manual logs arriving through sync replace inferred gaps for the same viewing.
- Undated logs remain supported. Future episodes are not marked watched.

Validation: 96 shared tests, including 15 dedicated completion regressions, plus
an Electron UI check for partial third viewings, live edits, ambiguity review and
stale-dialog protection. Existing episode, duplicate and progress UI checks pass.
