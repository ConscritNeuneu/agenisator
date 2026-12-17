# Code map

A guided tour of `src/` for someone new to the code. It tells you which module
to open first. For data fields, tests and past decisions, follow the links to
[implementation-notes.md](agents/implementation-notes.md); this file does not
repeat them. Keep this map up to date when you add, rename or remove a module.

## Contents

- [Overview](#overview)
- [Navigation](#navigation)
- [Logic and UI split](#logic-and-ui-split)
- [Module map](#module-map)
- [Data flow](#data-flow)
- [Tests](#tests)
- [Where to look](#where-to-look)

## Overview

- Static ES modules. No build step, no server. Open `index.html` in Firefox.
- Entry point: `index.html` loads `src/app.js`, which wires every panel.
- `src/style.css` styles the screen; `src/print.css` styles agendas and
  minutes for browser print-to-PDF.
- All state is one `dossier` object, kept in localStorage under the key
  `agenisator.dossier`. Its shape and defaults live in `src/dossier.js`.
- Where it moves:
  - **Load**: `loadDossier()` in `src/storage.js`, called from `src/app.js` at
    start-up (and when another tab changed the data).
  - **Save**: every UI module calls `commit(next)`. `src/app.js` turns it into
    `commitDossier()` in `src/save.js` (refuses to overwrite a newer save from
    another tab), which calls `saveDossier()` in `src/storage.js` (one
    `setItem`, all or nothing). A failure shows the panel of `src/save-ui.js`.
  - **Export / import**: `exportDossier()` and `parseBackup()` in
    `src/backup.js` (import is validated before it replaces anything). The
    buttons are in `index.html`, handled in `src/app.js`.
- Modules never change a dossier in place: they return a new one, and the UI
  commits it.

See [Backup, saving and annual reset](agents/implementation-notes.md#backup-saving-and-annual-reset).

## Navigation

Six top-level views, chosen by the URL hash: « Immeuble » (`#immeuble`),
« Préparation » (`#preparation`, the default), « Avant l'AG » (`#avant-ag`),
« Assemblée générale » (`#assemblee`), « Après l'AG » (`#apres-ag`), « Sauvegarde » (`#sauvegarde`).

Each top-level panel of `index.html` lists the views it appears in with
`data-views="..."`. A panel without that attribute is shown everywhere. The
panels are hidden with the class `view-off`, never rebuilt, so their state
survives a view change. `src/nav.js` has the pure helpers and `src/nav-ui.js`
the DOM wiring. Some cards (resolutions) show less in Préparation than in
Assemblée générale; they re-render on a view change.

See [Navigation, views and phases](agents/implementation-notes.md#navigation-views-and-phases).

## Logic and UI split

Most features have two files:

- `foo.js`: pure logic. No DOM, no storage. Functions take a dossier and
  return a new one or a result. These are the ones unit tests cover.
- `foo-ui.js`: builds the DOM, reads the form, calls `commit(next)`. Text typed
  by the user is only inserted with `textContent`.

Voting calculations are only in pure modules: `src/voting.js` (majorities,
integer weights, exact threshold comparisons), `src/rules.js` (the one table of
rules, with the rule version), `src/ballots.js`, `src/passerelle.js` (second
ballots), `src/correspondence-treatment.js`, `src/corrections.js` and
`src/pv.js` (reads recorded ballots only), `src/notification.js` (same). Never put voting maths in a `-ui`
file or in print code.

## Module map

### State and storage

- `src/dossier.js`: dossier shape, defaults, validation, venue prefill.
- `src/storage.js`: load and save in localStorage (storage object is a parameter, so it is testable).
- `src/save.js`: guarded save; detects a stale tab or unusable stored data.
- `src/save-ui.js`: panel shown when a save fails or the tab is stale.
- `src/backup.js`: JSON export and validated import.
- `src/app.js`: entry point; loads the dossier, mounts every UI, owns `commit`.

### Navigation

- `src/nav.js`: pure view list and `data-views` matching.
- `src/nav-ui.js`: top menu, URL hash, shows and hides panels.
- `src/phase.js`: meeting phase (preparation, notified, started) used for nudges.

### Building and voting register

- `src/register.js`: register CSV import and export, validation.
- `src/register-ui.js`: import preview, register view, CSV export.
- `src/register-edit.js`: free editing of the register before notification.
- `src/register-restricted.js`: edits still allowed after notification (rename, address, lot split).
- `src/csv.js`: small CSV reader and writer.

### Meeting and shared text

- `src/minutes.js`: PV fields typed by the secretary (chair, reservations, incidents).
- `src/running-title.js`: footer title of printouts, also `document.title`.

### Resolutions and models

- `src/resolutions.js`: the working resolution list (stable `r<n>` ids, groups, sections, completion).
- `src/resolutions-ui.js`: resolution cards, differs by view.
- `src/resolution-status.js`: status and outcome badges of a card (pure, display only).
- `src/resolution-models.js`: standard resolution models and their generation.
- `src/resolution-models-ui.js`: the generation panel.
- `src/richtext.js`: parser for plain text, line breaks and pipe tables (data only).

### Attendance and correspondence

- `src/attendance.js`: opening attendance, mandates (proxies), arrivals and departures, warnings.
- `src/attendance-ui.js`: attendance panel.
- `src/attendance-events-ui.js`: dialog and rows for arrivals, departures and proxy changes during the meeting.
- `src/correspondence.js`: received mail-in forms, stored as input only.
- `src/correspondence-batch.js`: entering one holder's whole form at once.
- `src/correspondence-treatment.js`: decides per ballot whether a received form counts.
- `src/correspondence-ui.js`: correspondence panel.

### Ballots, rules and result wording

- `src/rules.js`: table of majority rules.
- `src/voting.js`: the voting calculations.
- `src/ballots.js`: records a ballot as a frozen snapshot (with the rule version and attendance context).
- `src/passerelle.js`: second ballots (art. 25-1, 26-1).
- `src/corrections.js`: corrections, manual outcome override, linked new ballots, no-decision entries.
- `src/ballot-ui.js`: vote dialog and the summary in each resolution card.
- `src/competition-ui.js`: competing quotes (passerelle) control and badge.
- `src/vote-wording.js`: wording of a vote result, shared by the card and the PV.

### Council

- `src/council.js`: council candidates and seats.
- `src/council-ui.js`: candidate roster and ballots, shown inside the council resolution card.

### Agenda publication and print

- `src/agenda.js`: pure model of the printed agenda (drafts left out).
- `src/agenda-ui.js`: agenda preview and print.
- `src/publications.js`: the single notified agenda snapshot, and comparison with the working text.
- `src/publication-ui.js`: publication panel and notified editions.
- `src/print-frame.js`: shared print layout (running footer, band for initials).
- `src/print-preview.js`: only one preview (agenda, PV, liasse or notification letters) is open at a time.
- `src/print-url.js`: shortens the address Firefox prints in the page header.
- `src/print.css`: print styles.
- `src/style.css`: screen styles (colour tokens, then an `@media screen` block; see "Screen styling" in the implementation notes).
- `src/fonts/`: EB Garamond woff2 files and their licence (`OFL.txt`), used by the printouts.

### PV (minutes)

- `src/pv.js`: pure model of the printed PV; reads recorded snapshots only.
- `src/deciding-ballot.js`: pure choice of each agenda point's deciding ballot (final round, revotes excluded, council per candidate, withdrawals); used by `pv.js` and `notification.js`.
- `src/pv-ui.js`: PV edit form and read-only preview.

### Liasse de convocation

- `src/liasse.js`: pure model, one `holderDocuments()` result per co-owner.
- `src/liasse-ui.js`: liasse panel and the combined print document.
- `src/liasse-convocation.js`: convocation letter content.
- `src/liasse-convocation-ui.js`: its layout.
- `src/liasse-proxy-text.js`: wording of the pouvoir and the intentions de vote.
- `src/liasse-pouvoir-ui.js`: pouvoir layout.
- `src/liasse-intentions-ui.js`: intentions de vote layout.
- `src/liasse-mailin-legal.js`: legal recap data on the mail-in form, with its verification status.
- `src/liasse-mailin-ui.js`: mail-in form layout.

### Notification post-AG

- `src/notification.js`: pure model, one `notificationDocuments()` letter per co-owner (reads recorded ballots through `deciding-ballot.js`).
- `src/notification-wording.js`: pure fixed wording, labels and the art. 42 al. 2 constant.
- `src/notification-record.js`: pure `dossier.notifications` (validation, `setNotifiedOn`, `setForceFormal`, `stampPrintDate`).
- `src/notification-ui.js`: one letter's layout (convocation letter classes).
- `src/notification-panel-ui.js`: « Après l'AG » panel and print preview.

### Annual reset

- `src/annual-reset.js`: pure; what is kept and what is cleared for next year.
- `src/annual-reset-ui.js`: preview, optional backup, confirmation.

### Shared helpers

- `src/util.js`: clock and date formatting, `isRealDate`, `todayIso`, the three vote choices.
- `src/datetime-input.js`: French date (`JJ/MM/AAAA`) and 24 h time inputs.
- `src/dialog.js`: reusable modal dialog.

See the matching sections of the implementation notes for each area:
[register](agents/implementation-notes.md#building-and-voting-register),
[preparation](agents/implementation-notes.md#preparation-and-publication),
[attendance](agents/implementation-notes.md#attendance-and-correspondence),
[ballots](agents/implementation-notes.md#ballots-and-rules),
[PV and printing](agents/implementation-notes.md#minutes-pv-and-printing),
[liasse](agents/implementation-notes.md#liasse-de-convocation),
[notification post-AG](agents/implementation-notes.md#notification-post-ag).

## Data flow

One path, from preparation to minutes:

1. **Preparation.** The register is imported (`register.js`, `register-ui.js`).
   Resolutions are written (`resolutions.js`, `resolutions-ui.js`, models from
   `resolution-models.js`) and given a rule from `rules.js`.
2. **Agenda.** `agenda.js` builds the agenda from non-draft resolutions;
   `agenda-ui.js` previews and prints it.
3. **Publication.** `publications.js` freezes a notified snapshot (text, rule,
   groups). Later edits to the working resolutions do not change it.
   `liasse.js` builds the per-owner documents from it.
4. **Attendance and mail-in forms.** `attendance.js` records who is present or
   represented; `correspondence.js` and `correspondence-treatment.js` handle
   forms received.
5. **Ballots.** `ballot-ui.js` calls `ballots.js`, which calls `voting.js` with
   the rule from `rules.js`. The result is stored as a frozen snapshot, so
   later attendance changes do not rewrite it. `passerelle.js` and
   `corrections.js` add second ballots and corrections.
6. **PV.** `pv.js` reads the snapshots (never current attendance), `vote-wording.js`
   words the results, `pv-ui.js` shows and prints it through `print-frame.js`.

```
register -> resolutions -> agenda -> publications (snapshot)
                                          |
        attendance + correspondence -> ballots (voting + rules) -> pv
```

## Tests

- `tests/unit/`: one file per pure module or feature, run with `node --test`
  (`npm test`). No browser needed.
- `tests/e2e/`: Firefox flow tests (`npm run test:e2e`). They use the small
  Marionette client in `tests/e2e/firefox.js`, which starts headless Firefox
  with a throwaway profile. Files run in parallel.
- `tests/e2e/tmp.js`: the only place that creates temporary files for browser
  tests (`tempDir`, `tempFile`). One `agenisator-*` root per test process under
  `os.tmpdir()`, removed on exit and on SIGINT/SIGTERM/SIGHUP; `KEEP_TEST_FILES=1`
  keeps it.
- Long end-to-end checks live in `tests/e2e/dossier.test.js` (full dossier
  round trips) and `tests/e2e/printouts.test.js` (printed reports), with
  `tests/e2e/printouts-fixture.js` and the `printouts-pagination-*.test.js`
  files for long printouts.
- `npm run test:all` runs both. The commands are in [README.md](../README.md).

See [Testing](agents/implementation-notes.md#testing).

## Where to look

- [instructions.md](../instructions.md): the product brief (newer user decisions win).
- [docs/research/voting-rules.md](research/voting-rules.md): French voting provisions, worked examples, open policy questions. Read before changing votes, correspondence or minutes.
- [liasse-convocation.md](../liasse-convocation.md): brief for the liasse de convocation.
- [implementation-notes.md](agents/implementation-notes.md): per-area notes.
- [spec-readiness-review.txt](../spec-readiness-review.txt) and [technical-review.txt](../technical-review.txt): early reviews, advisory.
- [Specification (issue #1)](https://github.com/ConscritNeuneu/agenisator/issues/1).
