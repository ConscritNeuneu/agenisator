# Agenisator

A small browser tool for preparing and recording French copropriété general
meetings: resolutions, attendance, weighted votes, agendas and printable minutes.
It is intended for self-managed buildings of roughly 20–40 apartments.

The implementation specification is ready. The application is being built ticket by ticket; the walking skeleton (persisted dossier, meeting details, JSON backup/restore) exists.

## Start here

- [GitHub issue #1](https://github.com/ConscritNeuneu/agenisator/issues/1) contains
  the implementation specification, delivery sequence and acceptance criteria.
- [instructions.md](instructions.md) — the current product brief.
- [Voting rules research](docs/research/voting-rules.md) — applicable provisions
  and worked examples.
- [spec-readiness-review.txt](spec-readiness-review.txt) — follow-up review and
  questions to resolve when writing the specification. Some points have since
  been clarified in the brief.
- [technical-review.txt](technical-review.txt) — the initial feasibility review,
  partly superseded by the follow-up and amended brief.
- `samples/` — example agendas and minutes, kept locally and deliberately
  excluded from Git because they contain personal information, addresses and
  signatures. They are not included in a fresh checkout. Their paths are listed
  in the brief.
- [Legal reference](loi_65-557_regime_copropriete.pdf) — the supplied law PDF.

The app must be static, keep state in the browser, support JSON backup/restore,
and target Firefox. The interface and reports are in French; code uses English.
Minutes are exported through browser printing to PDF for handwritten signatures.
Functionality and freedom to amend resolutions take priority over visual polish.

## Running and testing

Tooling: plain static files and ES modules (no build step, no runtime or dev
dependencies). Tests use Node 20's built-in runner. Workflow tests drive a real
headless Firefox through a small Marionette client in `tests/e2e/firefox.js`
(no geckodriver or Selenium needed). Requirements: Node 20, Firefox
(`/usr/bin/firefox`, or set `FIREFOX_BIN`).

- Open the app: open `index.html` in Firefox directly (`file://`), or run
  `npm run serve` and visit <http://127.0.0.1:8000/>.
- Unit tests: `npm test` (runs `node --test tests/unit/`).
- Firefox workflow tests: `npm run test:e2e` (headless, throwaway profile).
- Everything: `npm run test:all`.

Standard resolution models: the "Générer les résolutions types manquantes" button (`src/resolution-models.js`, tested in `tests/unit/resolution-models.test.js` and `tests/e2e/resolution-models.test.js`).

Voting register: import a semicolon CSV from the "Registre de vote" section (preview, then confirm); `src/csv.js` and `src/register.js` hold the pure logic, `src/register-ui.js` the UI.
Agenda publication (frozen notified editions, comparison): `src/publications.js`, `src/publication-ui.js`; tests in `tests/unit/publications.test.js` and `tests/e2e/publication.test.js`.
Ballot recording: `src/ballots.js` (logic, participation provider seam) and `src/ballot-ui.js`; tests in `tests/unit/ballots.test.js` and `tests/e2e/ballots.test.js`.
Council candidates: `src/council.js` (roster, seat/eligibility review snapshot) and `src/council-ui.js`; tests in `tests/unit/council.test.js` and `tests/e2e/council.test.js`.
Agenda preview/print: "Aperçu de l'ordre du jour" opens a read-only A4 print view (`src/agenda.js` model, `src/agenda-ui.js` DOM, `src/print.css`); tests in `tests/unit/agenda.test.js` and `tests/e2e/agenda.test.js`.
Procès-verbal: roles, reservations, incidents, legal/closing text are edited in the "Procès-verbal" section (`src/minutes.js`); `src/pv.js` builds the printable model from recorded snapshots, `src/pv-ui.js` renders the preview and `src/print.css` prints it. Tests: `tests/unit/pv.test.js`, `tests/e2e/pv.test.js` (needs `pdftotext`/`pdfinfo` from poppler-utils; set `PV_SAMPLE_PDF=path` to keep the PDF).
Annual reset: `src/annual-reset.js` (pure preview/apply, literal-value flags) and `src/annual-reset-ui.js` ("Réinitialisation annuelle" section, register review banner via `dossier.registerReviewPending`); tests in `tests/unit/annual-reset.test.js` and `tests/e2e/annual-reset.test.js`.
Opening attendance and mandates: `src/attendance.js` (logic) and `src/attendance-ui.js`; tests in `tests/unit/attendance.test.js` and `tests/e2e/attendance.test.js`.
Correspondence forms (recording, lateness in jours francs): `src/correspondence.js` and `src/correspondence-ui.js`; tests in `tests/unit/correspondence.test.js` and `tests/e2e/correspondence.test.js`.
Save failures and stale-tab conflicts are covered by `tests/unit/save.test.js` and `tests/e2e/save-failures.test.js`.

Local-filesystem check (Firefox 153 ESR, headless): loading `index.html` from
`file://` works, including the ES module scripts; the dossier is written to
localStorage and survives a reload, and JSON import via the file input works.
Not verified: persistence across a full Firefox restart for `file://` pages.
localStorage is per origin, so a `file://` copy and the served copy keep
separate dossiers; use JSON export/import to move between them.
Attendance events (arrivals, departures, proxy changes): `src/attendance.js` (`proposeEventChanges`, `recordAttendanceEvent`, `openingEntries`, `describeEvent`) and `src/attendance-events-ui.js`; tests in `tests/unit/attendance-events.test.js` and `tests/e2e/attendance.test.js`.
