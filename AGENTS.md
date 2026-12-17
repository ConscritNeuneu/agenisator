# Working on Agenisator

## Read first

- Read `instructions.md` before planning or changing behavior. It is the current
  product brief. Newer user decisions take precedence.
- Before planning implementation, read the body and comments of the
  [implementation specification in GitHub issue #1](https://github.com/ConscritNeuneu/agenisator/issues/1).
  Use its delivery sequence and acceptance criteria for the requested scope.
- Read `spec-readiness-review.txt` for the handoff review and `technical-review.txt`
  for earlier technical context. Treat both reviews as advisory.
- Start with [`docs/code-map.md`](docs/code-map.md) to find modules. When you
  add, rename or remove a module in `src/`, update the map in the same change.
- Before changing a feature, read the section of
  [`docs/agents/implementation-notes.md`](docs/agents/implementation-notes.md)
  for that area (modules, data fields, tests, past decisions); you do not need
  the whole file. Each ticket adds or updates its implementation notes in the
  matching section there, not in `README.md`.
- Before changing vote calculations, correspondence handling, or minutes, read
  `docs/research/voting-rules.md` for the applicable French provisions, worked
  examples, and open policy questions.

## Product constraints

- Build for one operator helping a small, self-managed French copropriété.
- Deliver static browser assets, with no server-side computation or rendering.
  Keep application state in browser localStorage as requested, with complete
  JSON export/import and annual reuse. Propose any storage change explicitly.
- Target Firefox. Local-filesystem delivery is desirable; verify its behavior
  before promising support. Marionette is an option for browser flow tests.
- Use French (France) for the interface and reports, and simple English for code.
- Prioritize usable controls, correct results and editable text. Preserve the
  secretary's discretion, nudges and manual outcome override; do not introduce
  rigid restrictions contrary to the brief. The override flag is interface-only.
- Produce agendas and minutes through print CSS and browser print-to-PDF, with
  spaces for handwritten signatures.

## Specification and reference handling

- Resolve routine technical choices with documented assumptions. Surface genuine
  product or voting-policy conflicts rather than silently choosing a meaning.
- Use the rule table and worked examples in issue #1 when implementing voting.
  Record the applied rule version with each ballot and verify any rule changes
  against the applicable provisions.
- `samples/` is deliberately Git-ignored because the documents contain personal
  information, addresses and signatures; they are not included in a fresh
  checkout. Consult the paths in `instructions.md`; report missing references
  when they affect work. Do not commit the samples or copy their personal
  information into tracked fixtures or documentation. Use synthetic data for
  examples and tests.
- Prefer the text-based final report for wording and structure. The scanned
  report remains a secondary visual reference; do not reproduce its signatures.
- Samples contain inconsistent totals. Derive counts from application data and
  use independent examples for calculation tests. Keep meeting date, accounting
  year and budget year separate.

## Implementation and verification

- Keep voting calculations separate from UI and print formatting. Use stable
  owner/resolution IDs, integer voting weights and exact threshold comparisons.
- Preserve the published agenda text and the context of recorded ballots so
  later attendance changes or edits do not silently rewrite earlier results.
- Validate imports before replacing state; handle failed saves and version JSON
  backups. Define which meeting-specific fields annual reset clears.
- Test meaningful voting boundaries, second ballots, attendance/proxy changes,
  correspondence handling, JSON round trips and destructive-operation cancel
  paths. Check the agreed annual-reset behavior.
- Verify Firefox workflows and representative long printed reports, including
  tables, grouped numbering, information points, omitted drafts and signatures.
- Once implementation exists, document actual setup and verification commands
  in `README.md`; do not invent commands before choosing the tooling.
- Run the test suite in the foreground with a long timeout, or wait for a
  background run's completion notification. Never wait with `sleep` loops or
  `pgrep -f` (it matches the waiting shell itself, so the loop never ends).
- Browser tests delete their temporary files, even after a failure. To examine
  them (PDFs, CSVs, Firefox profiles), rerun the failing file with
  `KEEP_TEST_FILES=1`, then delete the printed directories when done.

## Delegation

- When orchestrating ticket work, delegate each ticket's implementation to the
  `ticket-implementer` subagent, which runs on a cheaper model. The orchestrator
  picks the next unblocked ticket, reviews the result against its acceptance
  criteria, and handles commits and issue updates.

## Branches

- `dev` is the integration branch. `main` receives `dev` only when the user
  decides; never commit directly to `main`.
- Implement each ticket on its own feature branch created from an up-to-date
  `dev`, named `ticket/<issue number>-<short-slug>` (e.g.
  `ticket/4-voting-register`).
- When unblocked tickets run in parallel, give each implementer its own git
  worktree on its own ticket branch.
- Once the ticket's acceptance criteria are met and the full test suite passes,
  merge the branch into `dev` with `git merge --no-ff`, delete the
  feature branch, then comment on and close the issue. No pull requests: the
  user is the sole contributor.
- Push only when the user asks.

## Project references

### Issue tracker

Use GitHub Issues for specs and tickets. See `docs/agents/issue-tracker.md`.
Read issues through a browser, the GitHub CLI, or any available GitHub integration.

### Triage labels

Use the repository's [triage labels](docs/agents/triage-labels.md).

### Domain docs

This repo uses a single-context layout. See `docs/agents/domain.md`.
