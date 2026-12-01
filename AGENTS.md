# Working on Agenisator

## Read first

- Read `instructions.md` before planning or changing behavior. It is the current
  product brief; newer user decisions take precedence.
- Read `spec-readiness-review.txt` for the latest review and handoff suggestions.
  Read `technical-review.txt` for earlier technical context. Both are advisory
  reviews, not approved specifications, and may lag behind the brief.
- Before writing the implementation specification or changing vote calculations,
  correspondence handling, or minutes, read `docs/research/voting-rules.md` for
  the applicable French provisions, worked examples, and open policy questions.
- The repository is at the requirements stage. There is no application, selected
  framework, build command or test suite yet. The next planned deliverable is an
  implementation specification; follow the user's requested scope.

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
- Check the current brief before repeating review findings: Firefox is now the
  target browser, and the light-edit sentence has already been corrected.
- Remaining topics include publication snapshots versus ballot status,
  correspondence abstention versus non-participation, second ballots,
  corrections after voting, proxy attendance changes, annual reset contents,
  vote-summary formatting and signature roles.
- Translate the applicable voting provisions into an explicit rule table with
  worked examples. Identify the versions used; the supplied law PDF also
  contains repealed provisions. Do not equate example report wording with a
  verified voting rule.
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

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues. See `docs/agents/issue-tracker.md`.

### Triage labels

Use the default Matt Pocock triage labels. See `docs/agents/triage-labels.md`.

### Domain docs

This repo uses a single-context layout. See `docs/agents/domain.md`.
