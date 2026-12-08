# Agenisator

A small browser tool for preparing and recording French copropriété general
meetings: resolutions, attendance, weighted votes, agendas and printable minutes.
It is intended for self-managed buildings of roughly 20–40 apartments.

The application is complete as specified in issue #1 (all feature tickets and the final verification ticket are implemented).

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

Standard resolution models: the "Générer les résolutions types manquantes" button (no fonds choice needed; the « Cotisation au fonds de travaux » card has its own selector `.res-fonds-choice`, stored as `fondsChoice`) (`src/resolution-models.js`, tested in `tests/unit/resolution-models.test.js` and `tests/e2e/resolution-models.test.js`).

Section headings (intertitres): stored as `resolutions.sections` (`[{ id, title, beforeId }]`, `items` untouched), cards in the working list, printed in the agenda only. Pure logic in `src/resolutions.js` (`displaySequence`, `insertSection`, `moveSection`...) and `src/agenda.js` (`printedHeadings`); tests in `tests/unit/sections.test.js` and `tests/e2e/sections.test.js`.

Voting register: import a semicolon CSV from the "Registre de vote" section (preview, then confirm). Columns: « Nom du copropriétaire », « Numéro des lots », optional « Adresse » (`$` separates address lines; stored as `holder.address` with newlines, exported back with `$`), optional « Commentaire » (in that order), then the tantièmes keys; `src/csv.js` and `src/register.js` hold the pure logic, `src/register-ui.js` the UI.
Agenda publication (a single frozen notified snapshot, `dossier.publications.notified`; publishing again replaces it after a confirmation modal that warns with the number of recorded forms and ballots, which are kept; comparison with the working text; an older backup with several editions is rejected with a French message, no migration): `src/publications.js`, `src/publication-ui.js`; tests in `tests/unit/publications.test.js` and `tests/e2e/publication.test.js`.
Ballot recording: `src/ballots.js` (logic, participation provider seam) and `src/ballot-ui.js` (vote summary in each resolution card; the vote, corrections and "marquer comme traité" open in the modal dialog built with the reusable `src/dialog.js`); tests in `tests/unit/ballots.test.js` and `tests/e2e/ballots.test.js`.
Council candidates: `src/council.js` (roster, seat/eligibility review snapshot) and `src/council-ui.js`; tests in `tests/unit/council.test.js` and `tests/e2e/council.test.js`.
Print frame (running title, footer, paraphe band): `src/running-title.js` (default `Assemblée générale {exercice} ({date en toutes lettres})`, overridden by `meeting.runningTitle`), `src/print-frame.js` (table with a repeating `tfoot` spacer plus a fixed footer, and the help text), `src/print-url.js` (address shortened to `/` between `beforeprint` and `afterprint`, restored afterwards) and the `document.title` handling in `src/print-preview.js`; tests in `tests/unit/running-title.test.js` and `tests/e2e/print-frame.test.js`. Page numbers are not drawn by the application: in Firefox's print dialog, tick « Imprimer les en-têtes et pieds de page » (header: title left, address right; footer: page X sur Y, date). To blank the address entirely, set `print.print_headerright` to an empty value in `about:config`. Headless printing does not render these browser headers, so the header and footer check in the real print dialog is manual.
Agenda preview/print: "Aperçu de l'ordre du jour" opens a read-only A4 print view (`src/agenda.js` model, `src/agenda-ui.js` DOM, `src/print.css`); tests in `tests/unit/agenda.test.js` and `tests/e2e/agenda.test.js`.
Procès-verbal: roles, reservations, incidents, legal/closing text are edited in the "Procès-verbal" section (`src/minutes.js`); `src/pv.js` builds the printable model from recorded snapshots, `src/pv-ui.js` renders the preview and `src/print.css` prints it. Print structure (title block, opening paragraph from the editable `minutes.openingText` template with `{date} {heure} {hôte} {lieu} {adresse}`, attendance groups including holders who voted by correspondence, events as prose, closing sentence with `{heure}`, three-column signatures, `Important :` with article 42 al. 2): `tests/unit/pv-structure.test.js`, `tests/e2e/pv-structure.test.js`. Resolution blocks (grey band `RÉSOLUTION N°06` once per agenda number, `06-A – TITRE` sub-headings for group members, vote lines as label column plus value, bordered requirement/outcome box with thousands separators and the key named when it is not the general key, information boxes, council `Sont élus :` / `Ne sont pas élus :`, `Second vote (article 25-1)`; no vote time in print; small caps are emulated with uppercase because the font's real small-cap glyphs are not extractable from the PDF): layout data in `src/pv.js`, DOM in `src/pv-ui.js`, tests in `tests/unit/pv-blocks.test.js` and `tests/e2e/pv-blocks.test.js` (`PV_BLOCKS_DUMP=path` keeps the extracted text). Tests: `tests/unit/pv.test.js`, `tests/e2e/pv.test.js` (needs `pdftotext`/`pdfinfo` from poppler-utils; set `PV_SAMPLE_PDF=path` to keep the PDF).
Annual reset: `src/annual-reset.js` (pure preview/apply, literal-value flags) and `src/annual-reset-ui.js` ("Réinitialisation annuelle" section, register review banner via `dossier.registerReviewPending`); tests in `tests/unit/annual-reset.test.js` and `tests/e2e/annual-reset.test.js`.
Opening attendance and mandates: `src/attendance.js` (logic) and `src/attendance-ui.js`; tests in `tests/unit/attendance.test.js` and `tests/e2e/attendance.test.js`.
Correspondence forms (recording, lateness in jours francs): `src/correspondence.js` and `src/correspondence-ui.js`; tests in `tests/unit/correspondence.test.js` and `tests/e2e/correspondence.test.js`. Entry (ticket 60): the button « Saisir le formulaire de vote… » opens a modal for the selected holder with the shared header (tour, canal, dates, note) and one row per item of the notified agenda except information points; forms carry no edition id and answer the notified snapshot, and amendment decisions are keyed by resolution id; the forms list shows one row per holder and round, with « Modifier… » (reopens the modal prefilled) and « Supprimer » (confirmation naming the number of forms); saving creates, updates or deletes (after confirmation) one stored form per row in a single commit, and re-opening prefills existing choices (rows with duplicate forms are read-only). The stored model is unchanged; the pure batch logic is in `src/correspondence-batch.js`, tested in `tests/unit/correspondence-batch.test.js`; the modal flow, including the Cancel, Escape and deletion-confirmation paths, in `tests/e2e/correspondence.test.js`.
Rules and shared helpers: `src/rules.js` is the single table of majority rules (resolution rule ids, voting rule ids, article numbers, passerelle articles, labels); `src/util.js` holds `isObj`, `clock` and `CHOICES`. Tests: `tests/unit/rules.test.js`.
Vote result wording (lines under each operative ballot on the card; reusable by the PV): `src/vote-wording.js`, tested in `tests/unit/vote-wording.test.js` and `tests/e2e/ballots.test.js`.
Passerelle competition: grouping (N-A, N-B) is formatting only; only resolutions sharing the same "Mise en concurrence" marker (resolution settings, field `competitionId`) compete for the second ballot, and council candidates have independent passerelles (`tests/unit/passerelle.test.js`). Revotes: opening the vote on a round that already has an operative ballot opens the picker prefilled and records a linked ballot (`tests/unit/revote.test.js`). The vote dialog in progress is stored in `dossier.ballotDraft` (`tests/unit/ballot-draft.test.js`); snapshots keep the amendment context (`tests/unit/edition-context.test.js`). The building keeps a usual place and host (`building.preferredPlace`, `building.preferredHost`) prefilled into an empty meeting place and host, also after the annual reset.
Save failures and stale-tab conflicts are covered by `tests/unit/save.test.js` and `tests/e2e/save-failures.test.js`.

Final verification (ticket 21): `tests/e2e/dossier.test.js` runs one complete synthetic dossier through the Firefox UI (meeting details, CSV register preview and confirmation, resolution models, drafts and a grouped item, publication of the notified agenda, a correspondence form, a text amended afterwards and the amendment qualification, attendance, an arrival event, ballots including a correction, a manual override, an information point, a second ballot (passerelle), a council election, a no-decision entry and the minutes roles), then exports the JSON, clears the browser and restores it (the dossier and the minutes preview must be identical), then prints the frozen notified agenda and the minutes to A4 PDF and checks them with poppler (`pdftotext`, `pdfinfo`): page size, totals, tables spanning pages, numbering after omitting drafts, no vote in the agenda, no override flag in the minutes, nothing outside the printable area, signature space. Set `FINAL_PDF_DIR=some/dir` to keep `final-agenda.pdf` and `final-pv.pdf` for visual review. `tests/e2e/restart.test.js` checks that a dossier opened from `file://` survives a full Firefox restart with the same profile.

Printouts verification (ticket 55, epic #42): `tests/e2e/printouts.test.js` loads one long synthetic dossier (20 numbered resolutions, a named group of three, sections, preambles, information points, a council election with four candidates, a second ballot, an arrival event, correspondence voters, a lift-key resolution, a draft, ballots recorded out of agenda order and a later-edited text after the notified agenda) over `file://`, prints the agenda, the frozen notified agenda and the minutes to A4 PDF and checks them with poppler: structure (`pdftotext -layout`), footer and free paraphe band on every page (`-bbox`), the grey band printed without backgrounds (`pdftoppm`), embedded font (`pdffonts`), number formatting, agenda order, drafts omitted, no override flag, and JSON round trip including an old backup. Set `PRINTOUTS_DIR=some/dir` to keep the PDFs and text for visual review. In the agenda, a heading, its procedure line and the following paragraph are kept together with `break-inside: avoid` because Firefox ignores `break-after: avoid`.

Direct file opening (`file://`), tested on Firefox 153 ESR (headless, Linux):
- Supported. Opening `index.html` directly loads the ES modules, saves to localStorage, imports JSON backups through the file input, prints to PDF, and the dossier is still there after quitting and restarting Firefox with the same profile.
- Firefox shares one localStorage between all `file://` pages of the profile: a copy of the application in another folder shows the same dossier, and any other local HTML file opened in that profile could read it. It is separate from the dossier of the served copy (`http://127.0.0.1:8000/`), so use JSON export/import to move a dossier between the two. Private browsing, clearing site data or using another Firefox profile loses the dossier: export a JSON backup regularly.
- Not tested: other browsers, and desktop (non-headless) Firefox sessions; the tests run headless with a throwaway profile.
- Alternative: `npm run serve` serves the folder at <http://127.0.0.1:8000/> (needs Python 3); same code, origin `http://127.0.0.1:8000`.
Attendance events (arrivals, departures, proxy changes): `src/attendance.js` (`proposeEventChanges`, `recordAttendanceEvent`, `openingEntries`, `describeEvent`) and `src/attendance-events-ui.js`; tests in `tests/unit/attendance-events.test.js` and `tests/e2e/attendance.test.js`.

Dismissed resolutions (completion `dismissed`, « Écartée », optional `dismissReason`): ballots stay recorded but are ignored by passerelle/competition and printed in the PV as a withdrawal line; deleting a resolution with ballots is blocked. Tests: `tests/unit/dismissed.test.js`, `tests/e2e/dismissed.test.js`.

Dates and times: native date/time inputs are not used (they follow the browser locale). `src/datetime-input.js` makes text inputs accept `JJ/MM/AAAA` and 24 h times (`19:42`, `19h42`, `19h`, `1942`); storage stays ISO. Parsers are in `src/util.js` (`tests/unit/fr-date-time.test.js`). `tests/e2e/fr-date-time.test.js` runs in an en-US profile (`Firefox.launch({ locale: 'en-US' })`).

Printed font: agendas and minutes use **EB Garamond** (SIL Open Font License 1.1, licence in `src/fonts/OFL.txt`), version 1.003 (Georg Duffner, Octavio Pardo; upstream https://github.com/octaviopardo/EBGaramond12), taken from the Google Fonts release (`ofl/ebgaramond` in https://github.com/google/fonts) and instanced to static regular (400) and bold (700), roman and italic, and converted to `woff2` (`src/fonts/EBGaramond-Regular|Bold|Italic|BoldItalic.woff2`; the variable files made Firefox print bold text as outlines, not searchable text). Declared in `src/print.css` with relative URLs (works over `file://`) and the fallback stack `"EB Garamond", Garamond, "Linux Libertine O", serif`; if the files are missing the fallback is used. Tests: `tests/unit/print-fonts.test.js`, `tests/e2e/fonts.test.js` (needs `pdffonts`).

Meeting phase and session opening time (ticket 68): `meeting.openingTime` is the convened time (« Heure de convocation », printed on the agenda and frozen in the notified snapshot); `meeting.sessionOpenedAt` (« Heure d'ouverture de la séance », `HH:MM` or empty, required in JSON, cleared by the annual reset, « Maintenant » button) is the actual opening time printed in the PV opening sentence and used by the ballot time check. `src/phase.js` `meetingPhase(dossier)` returns `'preparation'` (nothing notified), `'notified'` (snapshot exists) or `'started'` (`sessionOpenedAt` filled; clearing it goes back to `'notified'` or `'preparation'`). Tests: `tests/unit/phase.test.js`, `tests/e2e/fr-date-time.test.js`.
