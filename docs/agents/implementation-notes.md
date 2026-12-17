# Implementation notes

Notes for contributors and agents: where each feature lives, the data-model
fields it uses, the tests that cover it, and the choices made along the way.
Read the section for the area you are changing; you do not need the whole file.
New tickets add their notes to the matching section here, not to the README.
Ticket and epic numbers refer to GitHub issues.

## Contents

- [Navigation, views and phases](#navigation-views-and-phases)
- [Building and voting register](#building-and-voting-register)
- [Preparation and publication](#preparation-and-publication)
- [Attendance and correspondence](#attendance-and-correspondence)
- [Ballots and rules](#ballots-and-rules)
- [Minutes (PV) and printing](#minutes-pv-and-printing)
- [Liasse de convocation](#liasse-de-convocation)
- [Notification post-AG](#notification-post-ag)
- [Screen styling](#screen-styling)
- [Backup, saving and annual reset](#backup-saving-and-annual-reset)
- [Testing](#testing)
- [Direct file opening (`file://`)](#direct-file-opening-file)

## Navigation, views and phases

**Top menu.** « Immeuble », « Préparation » (default), « Avant l'AG »,
« Assemblée générale », « Après l'AG » (`#apres-ag`, ticket 114: the notification
letters, never blocked, no phase warning), « Sauvegarde ». The current view is the URL hash
(`#immeuble`, `#preparation`, `#avant-ag`, `#assemblee`, `#sauvegarde`; an empty
or unknown hash gives Préparation), so reload and `file://` keep it; the active
entry carries `aria-current="page"`. Each top-level panel in `index.html` lists
its views in `data-views="..."` (no attribute: shown everywhere, as the notice
and the save-problem banner); panels are hidden with the `view-off` class, never
rebuilt, so the same panel can appear in several views and keeps its state.
Placement: Immeuble = building fieldset and voting register; Préparation =
publication panel (top), meeting fieldset, resolution models, resolutions,
agenda preview; Avant l'AG = mail-in forms and attendance; Assemblée générale =
meeting fieldset, attendance, mail-in forms, resolutions (council candidates
live in their card), PV and PV print; Sauvegarde = JSON export/restore (and its
preview) and annual reset. The liasse added the « Syndic » fieldset to Immeuble
and the liasse panel to Préparation (see [Liasse de
convocation](#liasse-de-convocation)). Panels are shown whole in every view they
appear in, except the per-view trimming below; phase warnings are described
further down. An open agenda or PV preview stays open when its view is left and
still prints from any view (`src/print.css`). Pure logic in `src/nav.js`, DOM in
`src/nav-ui.js`; tests in `tests/unit/nav.test.js` and `tests/e2e/nav.test.js`.
For the e2e helpers `ff.view` and `ff.find`, see [Testing](#testing). (Ticket
72, epic #66.)

**Per-view panels.** In Préparation the resolution cards
(`src/resolutions-ui.js`, view read through `getView`, default
`document.body.dataset.view`, re-rendered by `src/app.js` on every view change)
keep title, preamble, text, type, fonds choice, rule, key, passerelle,
competition, group/section tools and an « Avancement » limited to
Brouillon/Prête, plus a « Marquer prête » shortcut button (`.res-mark-ready`,
shown on draft cards in every view; same update as choosing Prête, no
confirmation; ticket 84) (a recorded outcome stays shown); the vote summary and
voting tools, council candidates, session events (rows and « + Événement de
séance ») and « Écarter… » are not rendered there. Assemblée générale shows the
full card. In Assemblée générale the meeting date, place, convened time and host
(`#meeting-date`, `#meeting-place`, `#meeting-opening`, `#meeting-host`) are read-only
(the host is corrected in Préparation; the PV reads the same `meeting.host`; ticket 119); the
session opening time (with « Maintenant ») and the closing time are shown only
there (CSS class `meeting-session-only`). Avant l'AG has no resolution cards.
Tests: `tests/e2e/view-panels.test.js`. (Ticket 73, epic #66.)

**Meeting phase and session opening time.** `meeting.openingTime` is the
convened time (« Heure de convocation », printed on the agenda and frozen in the
notified snapshot); `meeting.sessionOpenedAt` (« Heure d'ouverture de la
séance », `HH:MM` or empty, required in JSON, cleared by the annual reset,
« Maintenant » button) is the actual opening time printed in the PV opening
sentence and used by the ballot time check. `src/phase.js`
`meetingPhase(dossier)` returns `'preparation'` (nothing notified), `'notified'`
(snapshot exists) or `'started'` (`sessionOpenedAt` filled; clearing it goes
back to `'notified'` or `'preparation'`). Tests: `tests/unit/phase.test.js`,
`tests/e2e/fr-date-time.test.js`. (Ticket 68.)

**Phase warnings.** Warnings only, nothing is disabled. `phaseWarnings(dossier,
view, formatDate)` in `src/phase.js` gives the banner lines (« Assemblée
générale » before notification: « L'ordre du jour n'a pas encore été notifié. »;
« Préparation » after notification: the notified date and the replacement
warning, plus the session-open note once `sessionOpenedAt` is filled).
`refreshPhase()` in `src/app.js` fills `#phase-banner` on every view change and
dossier change, and puts the current phase as a badge (`data-phase`, drawn by
CSS, so the link text is unchanged) on « Préparation » / « Avant l'AG » /
« Assemblée générale » for preparation / notified / started. Tests:
`tests/unit/phase.test.js`, `tests/e2e/phase-warnings.test.js`. (Ticket 74.)

**Dates and times.** Native date/time inputs are not used (they follow the
browser locale). `src/datetime-input.js` makes text inputs accept `JJ/MM/AAAA`
and 24 h times (`19:42`, `19h42`, `19h`, `1942`); storage stays ISO. Parsers are
in `src/util.js` (`tests/unit/fr-date-time.test.js`).
`tests/e2e/fr-date-time.test.js` runs in an en-US profile (`Firefox.launch({
locale: 'en-US' })`).

## Building and voting register

**Usual place and host.** The building keeps a usual place and host
(`building.preferredPlace`, `building.preferredHost`) prefilled into an empty
meeting place and host, also after the annual reset.

**Voting register.** Import a semicolon CSV from the "Registre de vote" section
(preview, then confirm). Columns: « Nom du copropriétaire », « Numéro des
lots », optional « Adresse » (`$` separates address lines; stored as
`holder.address` with newlines, exported back with `$`), optional
« Commentaire » (in that order), then the tantièmes keys. Ticket 99 adds two
optional columns: « Pluriel » right after the name and « Nom pour courrier »
right after the lots, so the full order is name, [Pluriel], lots, [Nom pour
courrier], [Adresse], [Commentaire], keys (header errors name the column letter
of the actual position; a misplaced new column is reported). « Pluriel » is `t`,
`f` or blank (case-insensitive; anything else is an error naming row and
column); `formFromCsv` / `formToCsv` in `src/register.js` are the only place that
maps it to the holder field `grammaticalForm` (`'singular'` default or
`'plural'`, listed in `GRAMMATICAL_FORMS`; JSON stores the string so a third
form needs no migration; `validateRegister` rejects other values, defaults to
singular when absent). `holder.mailName` (string, blank = use the short name) is
the formal name for the liasse. Export always writes both columns (`t` or blank;
the text). Neither field affects votes, attendance, ballots, PV or on-screen
names, and the annual reset keeps them. Both are editable in the free edit
(checkbox « Pluriel » after the name, « Nom pour courrier » after the lots) and
in the restricted edit after notification (the split form offers them too; a new
holder defaults to singular / blank). Legal entities are out of scope (their name
prints as written). Tests: `tests/unit/register.test.js`,
`register-edit.test.js`, `register-restricted.test.js`,
`tests/e2e/register-mailname.test.js`. (Ticket 99.)

**Notification fields (ticket 113, spec #111).** Holders carry three
informational fields, driving no behaviour (votes, attendance, ballots, PV
unaffected): `email` (string), `notificationChannel` (`'lre'` default or
`'lrar'`, `NOTIFICATION_CHANNELS`) and `choiceDate` (ISO or `''`; empty means the
regulatory default, LRE). Absent in older data/backups: `validateRegister`
defaults them (no schema bump) and rejects wrong types in French. `notificationFields(src)` in `src/register.js` is the single place applying these defaults (used by register, register-edit, register-restricted, register-ui). Optional CSV
columns « Courriel », « Mode de notification » (LRE/LRAR/blank, any case) and
« Date du choix » (JJ/MM/AAAA or blank), in that order after « Adresse » and
before « Commentaire »; export always writes them (`channelLabel`, `formatFrDate`).
`channelDisplay(holder)` gives the table text, « LRE (par défaut) » while there
is no choice date. Carried by `validateRegister`, `draftRows`/`emptyRow`/
`validateRegisterEdit`, `restrictedDraft`/`applyRestrictedEdit` (including the
split form for the new co-owner; the original keeps its own values). UI: register
table, free edit, restricted edit, split form and read-only view; the date uses
`bindFrDateTime`. The annual reset keeps them (preview line says so). Tests: the
`113:` cases in `tests/unit/register.test.js`, `register-edit.test.js`,
`register-restricted.test.js`, `annual-reset.test.js` and
`tests/e2e/register-edit.test.js`.

Modules: `src/csv.js` and
`src/register.js` hold the pure logic, `src/register-ui.js` the UI.

**CSV import after notification.** When `meetingPhase` (`src/phase.js`) is
`notified` or `started`, confirming an import resets the dossier to preparation
(`resetToPreparation` in `src/register.js`, called by `applyRegister`): besides
the holder-linked data (attendance, proxies, events, ballots, ballot draft,
correspondence, council holder links) it clears `publications.notified` and
`meeting.sessionOpenedAt`, and every resolution goes back to `draft` (dismiss
reason removed). Texts, order, groups, sections, building, other meeting fields,
minutes fields and candidate names are kept. The preview (« Remplacer le
registre » / « Annuler ») adds a line about the notified agenda; cancel changes
nothing. Tests: `tests/unit/register.test.js`, `tests/e2e/register.test.js`.
(Ticket 71, epic #65.)

**Register edit modal.** In the preparation phase (`meetingPhase(dossier) ===
'preparation'`, `src/phase.js`) « Modifier le registre… » opens a modal
(`src/dialog.js`) to add, edit and delete holders (name, lots, address, comment,
one weight per key) with live totals per key. Tantièmes keys stay CSV-only, so
the button is disabled until a CSV has been imported; after notification it
opens the restricted modal below. Pure logic in `src/register-edit.js`
(`validateRegisterEdit` applies the CSV import rules and keeps existing ids; new
holders get an id above every `h<n>` found anywhere in the dossier, so a deleted
id is never reused; `deletionEffects`, `applyRegisterEdit`), modal in
`src/register-ui.js`. Saving with deleted holders asks a confirmation that lists
what is cleared (council candidate links, attendance, mandates given to them,
attendance events, correspondence forms and their treatment). A holder who
appears in a recorded ballot cannot be deleted (the ballot would lose its
holder); delete the ballot first or edit instead. A pending ballot-dialog draft
is dropped when the set of holders changes. Tests:
`tests/unit/register-edit.test.js`, `tests/e2e/register-edit.test.js`. (Ticket
69, epic #65.)

**Register after notification.** `meetingPhase === 'notified'` opens the same
modal restricted to the holder's name, address and a split (« Scinder… », only
for holders with at least two lots). A split picks the lots to transfer (at
least one, not all), the new co-owner's name and optional address, and the
weight transferred per tantièmes key (integer from 0 to the holder's weight; the
secretary decides how rights are spread); the original keeps the rest, so totals
per key never change (a live line shows what the original keeps). The new holder
gets a fresh id (above every `h<n>` in the dossier), no comment, and is listed
right after the original; attendance, mandates, correspondence forms and the
council link stay with the original; the ballot-dialog draft is dropped. Lots,
weights, comments, additions and deletions are not editable here. When
`sessionOpenedAt` is set (`started`) the button reads « Consulter le registre… »
and the modal is read-only with a note that only a CSV import (which resets the
preparation) can change the register. Pure logic in `src/register-restricted.js`
(`restrictedDraft`, `applyRestrictedEdit`, `splitPreview`), DOM in
`src/register-ui.js`. Tests: `tests/unit/register-restricted.test.js`,
`tests/e2e/register-edit.test.js`. (Ticket 70, epic #65.)

### Number formatting on screen (ticket 94)

- `nf()` in `src/vote-wording.js` is the only helper: `Intl` fr-FR grouping with a narrow no-break space (U+202F), « 5 336 ». Use it for every tantième or owner count rendered on screen: attendance table and summary, register preview/table/edit dialogs (totals, split preview), ballot dialog (weights column, calculation lines, history, recorded-ballot text), register replacement effects and annual-reset preview counts.
- Numeric table cells and headers carry the class `num` (right-aligned, `tabular-nums`, one commented block at the end of `style.css`). Editable inputs (`.re-weight`, split weights) keep raw digits so typing and parsing are unaffected.
- Unchanged on purpose: CSV export, JSON backup, `describeEvent` (feeds the PV, so a printout), printouts and error messages that echo raw user input. Tests: `tests/unit/number-format.test.js`, and the attendance summary check in `tests/e2e/attendance.test.js`.

## Preparation and publication

**Standard resolution models.** The "Générer les résolutions types manquantes"
button (no fonds choice needed; the « Cotisation au fonds de travaux » card has
its own selector `.res-fonds-choice`, stored as `fondsChoice`)
(`src/resolution-models.js`, tested in `tests/unit/resolution-models.test.js`
and `tests/e2e/resolution-models.test.js`).

**Section headings (intertitres).** Stored as `resolutions.sections` (`[{ id,
title, beforeId }]`, `items` untouched), cards in the working list, printed in
the agenda only. Pure logic in `src/resolutions.js` (`displaySequence`,
`insertSection`, `moveSection`...) and `src/agenda.js` (`printedHeadings`);
tests in `tests/unit/sections.test.js` and `tests/e2e/sections.test.js`.

**Agenda publication.** A single frozen notified snapshot,
`dossier.publications.notified`; publishing again replaces it after a
confirmation modal that warns with the number of recorded forms and ballots,
which are kept; comparison with the working text; an older backup with several
editions is rejected with a French message, no migration. Code:
`src/publications.js`, `src/publication-ui.js`; tests in
`tests/unit/publications.test.js` and `tests/e2e/publication.test.js`.

**Agenda preview/print.** "Aperçu de l'ordre du jour" opens a read-only A4 print
view (`src/agenda.js` model, `src/agenda-ui.js` DOM, `src/print.css`); tests in
`tests/unit/agenda.test.js` and `tests/e2e/agenda.test.js`. In the agenda, a
heading, its procedure line and the following paragraph are kept together with
`break-inside: avoid` because Firefox ignores `break-after: avoid`.

**Type of AG.** `meeting.type` (frozen as `header.meetingType` in the notified
agenda) is printed under « ORDRE DU JOUR » (« de l'assemblée générale T »), in
the PV title, in the default running title and through the `{type}` placeholder
of the default PV opening text. A stored custom opening text or running title is
never rewritten; dossiers that already store the old default opening text
(« annuelle ») keep it. Tests: `tests/unit/running-title.test.js`,
`tests/unit/pv-structure.test.js`, `tests/unit/agenda.test.js`,
`tests/e2e/pv-structure.test.js`. (Ticket 78.)

## Attendance and correspondence

**Opening attendance and mandates.** `src/attendance.js` (logic) and
`src/attendance-ui.js`; tests in `tests/unit/attendance.test.js` and
`tests/e2e/attendance.test.js`.

**Table layout (ticket 101).** `#attendance-table` and `#register-table` sit in a
`.table-scroll` wrapper (`overflow-x: auto`) in `index.html`, a safety net so a
wide register scrolls inside its card instead of spilling out; `render()` only
replaces the table's children, so the wrapper is untouched. Header cells wrap
(`.num` headers have a min-width) and figures stay right-aligned. The mandataire
cell has class `att-proxy-cell`: select, external-name input and the three flag
labels are stacked (`display: block`). Screen CSS only; `print.css` unchanged.
Test: the 4-key, 1280 px case in `tests/e2e/attendance.test.js`.

**Attendance events (arrivals, departures, proxy changes).** `src/attendance.js`
(`proposeEventChanges`, `recordAttendanceEvent`, `openingEntries`,
`describeEvent`) and `src/attendance-events-ui.js`; tests in
`tests/unit/attendance-events.test.js` and `tests/e2e/attendance.test.js`.

**Correspondence forms (recording, lateness in jours francs).**
`src/correspondence.js` and `src/correspondence-ui.js`; tests in
`tests/unit/correspondence.test.js` and `tests/e2e/correspondence.test.js`.

**Correspondence form entry.** The button « Saisir le formulaire de vote… »
opens a modal for the selected holder with the shared header (tour, canal,
dates, note) and one row per item of the notified agenda except information
points; forms carry no edition id and answer the notified snapshot, and
amendment decisions are keyed by resolution id; the forms list shows one row per
holder and round, with « Modifier… » (reopens the modal prefilled) and
« Supprimer » (confirmation naming the number of forms); saving creates, updates
or deletes (after confirmation) one stored form per row in a single commit, and
re-opening prefills existing choices (rows with duplicate forms are read-only).
The stored model is unchanged; the pure batch logic is in
`src/correspondence-batch.js`, tested in
`tests/unit/correspondence-batch.test.js`; the modal flow, including the Cancel,
Escape and deletion-confirmation paths, in `tests/e2e/correspondence.test.js`.
(Ticket 60.)

## Ballots and rules

**Rules and shared helpers.** `src/rules.js` is the single table of majority
rules (resolution rule ids, voting rule ids, article numbers, passerelle
articles, labels); `src/util.js` holds `isObj`, `clock`, `CHOICES`, `isRealDate` (shared ISO-date check) and `todayIso`. Tests:
`tests/unit/rules.test.js`.

**Ballot recording.** `src/ballots.js` (logic, participation provider seam) and
`src/ballot-ui.js` (vote summary in each resolution card; the vote, corrections
and "marquer comme traité" open in the modal dialog built with the reusable
`src/dialog.js`); tests in `tests/unit/ballots.test.js` and
`tests/e2e/ballots.test.js`.

**Vote result wording.** The lines under each operative ballot on the card,
reusable by the PV: `src/vote-wording.js`, tested in
`tests/unit/vote-wording.test.js` and `tests/e2e/ballots.test.js`.

**Passerelle competition.** Grouping (N-A, N-B) is formatting only; only
resolutions sharing the same "Mise en concurrence" marker (resolution settings,
field `competitionId`) compete for the second ballot, and council candidates
have independent passerelles (`tests/unit/passerelle.test.js`).

**Revotes, ballot draft and snapshots.** Opening the vote on a round that
already has an operative ballot opens the picker prefilled and records a linked
ballot (`tests/unit/revote.test.js`). The vote dialog in progress is stored in
`dossier.ballotDraft` (`tests/unit/ballot-draft.test.js`); snapshots keep the
amendment context (`tests/unit/edition-context.test.js`).

**Council candidates.** `src/council.js` (roster, seat/eligibility review
snapshot) and `src/council-ui.js`; tests in `tests/unit/council.test.js` and
`tests/e2e/council.test.js`.

**Dismissed resolutions.** Completion `dismissed`, « Écartée », optional
`dismissReason`: ballots stay recorded but are ignored by passerelle/competition
and printed in the PV as a withdrawal line; deleting a resolution with ballots
is blocked. Tests: `tests/unit/dismissed.test.js`,
`tests/e2e/dismissed.test.js`.

## Minutes (PV) and printing

**Print frame (running title, footer, paraphe band).** `src/running-title.js`
(default `Assemblée générale {ordinaire|extraordinaire} {exercice} ({date en
toutes lettres})`, overridden by `meeting.runningTitle`), `src/print-frame.js`
(table with a repeating `tfoot` spacer plus a fixed footer, and the help text),
`src/print-url.js` (address shortened to `/` between `beforeprint` and
`afterprint`, restored afterwards) and the `document.title` handling in
`src/print-preview.js`; tests in `tests/unit/running-title.test.js` and
`tests/e2e/print-frame.test.js`. Page numbers are not drawn by the application:
in Firefox's print dialog, tick « Imprimer les en-têtes et pieds de page »
(header: title left, address right; footer: page X sur Y, date). To blank the
address entirely, set `print.print_headerright` to an empty value in
`about:config`. Headless printing does not render these browser headers, so the
header and footer check in the real print dialog is manual.

**Procès-verbal.** Roles, reservations, incidents, legal/closing text are edited
in the "Procès-verbal" section (`src/minutes.js`); `src/pv.js` builds the
printable model from recorded snapshots, `src/pv-ui.js` renders the preview and
`src/print.css` prints it. Tests: `tests/unit/pv.test.js`,
`tests/e2e/pv.test.js` (needs `pdftotext`/`pdfinfo` from poppler-utils; set
`PV_SAMPLE_PDF=path` to keep the PDF).

**Deciding ballot.** `src/deciding-ballot.js` (`decidingBallots(dossier)`,
`operativeSnapshots`) picks, from recorded snapshots only, each agenda point's
deciding ballot: final round of a passerelle, replaced revotes excluded, council
candidates on their last round, dismissed as withdrawal, information, or none.
`buildMinutes` takes its operative snapshots from it so the notification letters
can share the exact selection. Tests: `tests/unit/deciding-ballot.test.js`. (Ticket 112.)

**PV print structure.** Title block, opening paragraph from the editable
`minutes.openingText` template with `{date} {heure} {hôte} {lieu} {adresse}`,
attendance groups including holders who voted by correspondence, events as
prose, closing sentence with `{heure}`, three-column signatures, `Important :`
with article 42 al. 2. Tests: `tests/unit/pv-structure.test.js`,
`tests/e2e/pv-structure.test.js`.

**PV resolution blocks.** Grey band `RÉSOLUTION N°06` once per agenda number,
`06-A – TITRE` sub-headings for group members, vote lines as label column plus
value, bordered requirement/outcome box with thousands separators and the key
named when it is not the general key, information boxes, council `Sont élus :` /
`Ne sont pas élus :`, `Second vote (article 25-1)`; no vote time in print; small
caps are emulated with uppercase because the font's real small-cap glyphs are
not extractable from the PDF. Layout data in `src/pv.js`, DOM in `src/pv-ui.js`,
tests in `tests/unit/pv-blocks.test.js` and `tests/e2e/pv-blocks.test.js`
(`PV_BLOCKS_DUMP=path` keeps the extracted text).

**Printed font.** Agendas and minutes use **EB Garamond** (SIL Open Font License
1.1, licence in `src/fonts/OFL.txt`), version 1.003 (Georg Duffner, Octavio
Pardo; upstream https://github.com/octaviopardo/EBGaramond12), taken from the
Google Fonts release (`ofl/ebgaramond` in https://github.com/google/fonts) and
instanced to static regular (400) and bold (700), roman and italic, and
converted to `woff2`
(`src/fonts/EBGaramond-Regular|Bold|Italic|BoldItalic.woff2`; the variable files
made Firefox print bold text as outlines, not searchable text). Declared in
`src/print.css` with relative URLs (works over `file://`) and the fallback stack
`"EB Garamond", Garamond, "Linux Libertine O", serif`; if the files are missing
the fallback is used. Tests: `tests/unit/print-fonts.test.js`,
`tests/e2e/fonts.test.js` (needs `pdffonts`).

## Liasse de convocation

**Liasse data.** « Immeuble » gains `building.defaultAddress` (multi-line, `\n`
between lines; used for co-owners without an address and as the syndic's default
address) and a « Syndic » fieldset (`dossier.syndic`: `name`, `email`, `address`
(empty means the default address, shown as the placeholder), `volunteer`,
`sentFrom` (« Fait à »). The meeting
details gain `meeting.consultationText` (ticket 91; edited in « Assemblée
générale » next to the annexes, id `meeting-consultation`, prefilled with the sentence
on the 6e jour ouvré: `DEFAULT_CONSULTATION_TEXT` in `src/dossier.js`; empty omits
the liasse section; reset to the default by the annual reset; hidden in the AG
view through the `meeting-preparation-only` class, still printed in the liasse). It used to be `syndic.consultationText`: `validateDossier` copies a legacy
syndic value into the meeting when the meeting has none, and drops the old key (no
schema bump; a non-string value is an error). The meeting details also gain `meeting.type` (`'ordinaire'` default or `'extraordinaire'`) and
`meeting.annexes` (multi-line, one document per line, a line starting with `-`
is a sub-item); the type select is disabled in « Assemblée générale », and
the annexes label (`#meeting-annexes`) is hidden there through the
`meeting-preparation-only` class (ticket 98; still printed in the liasse). The notified snapshot freezes `header.meetingType` and each item's
`kind` (`null` when ordinary); `validatePublications` defaults a missing
`meetingType` to `'ordinaire'` and a missing `kind` to `null` (stored snapshots
keep loading) and rejects wrong types; the syndic and the annexes are live data
and never frozen. Older backups load with `''`, `false`, the default
consultation text and `'ordinaire'`; wrong types are rejected in French. The
annual reset keeps the default address and the syndic, and clears the annexes
and the type (`meeting` is rebuilt from `createEmptyDossier()`); its preview
wording lists both. Ticket 77 added data and controls only; printing came with
the tickets below. Tests: `tests/unit/liasse-data.test.js`,
`tests/e2e/liasse-data.test.js`. (Ticket 77, epic #76.)

**Liasse shell.** « Préparation » gains a « Liasse de convocation » panel (after
the agenda section) with a co-owner selector, « Imprimer la liasse de ce
copropriétaire » and « Imprimer toutes les liasses »; both open a print preview
(`body[data-print-preview="liasse"]`, container `#liasse-preview`,
`src/liasse-ui.js`) whose help tells to untick Firefox's headers and footers (no
browser page numbers). The pure model is `src/liasse.js`: `liasseSource`
(notified snapshot, else the working agenda with `draft: true`),
`holderDocuments(dossier, holderId)` (recipient, lots, `shares` per non-zero
key, meeting header, letter date, syndic and signature, sender, mail-in
deadline, annex tree, `voteRows`), `mailInDeadline` (meeting date minus 4 days),
`voteRows` (information and bureau rows struck; the council resolution has one
row per live candidate, labelled « 12 A », « 12 B » when there are several, the
plain label for one) and `holdersWithoutAddress`. Print order per co-owner:
convocation, agenda, pouvoir, intentions de vote, mail-in form, each on a new
page. The agenda is rendered with `renderAgenda` only, without `wrapInFrame`, so
no fixed running footer is added; the only fixed element is the « PROJET » mark,
shown on every page before notification. Each document is rendered by its own
module (tickets 80–82): `src/liasse-convocation-ui.js`, `liasse-pouvoir-ui.js`,
`liasse-intentions-ui.js`, `liasse-mailin-ui.js`, each exporting a
`render*(target, docs)` hook registered in `LIASSE_DOCUMENTS`
(`src/liasse-ui.js`). All liasse print CSS in `src/print.css` is scoped to the
liasse preview, so the agenda and PV prints are unchanged. The republish
confirmation and the « Préparation » banner add « Les liasses déjà imprimées ne
correspondront plus. ». Tests: `tests/unit/liasse.test.js`,
`tests/e2e/liasse.test.js`. (Ticket 79, epic #76.)

**Liasse selection.** The liasse panel gains a « Documents à imprimer » fieldset
with one checkbox per `LIASSE_DOCUMENTS` entry (« Convocation », « Ordre du
jour », « Pouvoir », « Intentions de vote », « Formulaire de vote par
correspondance », labels in `LIASSE_LABELS`) and « Tout sélectionner »
(indeterminate when only some are ticked). All start ticked; the selection lasts
for the session only and is neither saved in the dossier nor exported.
`renderLiasse(target, dossier, holderIds, docIds)` prints only the given
documents, in `LIASSE_DOCUMENTS` order (`selectDocuments`), each on its own
page, so no blank page is left; without `docIds` everything is printed. Both
print buttons respect the selection; with nothing ticked both are disabled and a
hint says why; an open preview updates on every change. The annexes are not
produced by the app and are unaffected. Tests:
`tests/unit/liasse-selection.test.js`, `tests/e2e/liasse.test.js`. (Ticket 85.)

**Liasse convocation.** `src/liasse-convocation-ui.js` renders the letter from
`holderDocuments`; the wording is pure and tested in `src/liasse-convocation.js`
(`convocationContent`, `weekdayLongDate`, `majorityRecap`). The model gains
`building: { name, address }`. Layout: sender top left, recipient top right,
« Fait à, le \<date de notification\> » (« le ……… » before notification, city
omitted when empty), title, invitation with the AG type, date, time (« 18 h
45 »), host and place, fixed paragraphs (art. 22 loi 1965, mail-in deadline
« trois jours francs » from `mailInDeadline`), annex tree, consultation text,
majority recap, art. 10 reminder, closing and signature; empty parts are
omitted. The majority table is generated from `src/rules.js` (one row per rule
except information; second ballots art. 25-1 and 26-1 read from the rule table;
no « stricte » row; unanimity of all co-owners) and its rows are pinned by
`tests/unit/liasse-convocation.test.js`. Legal sources and verification notes
are in the header comment of `src/liasse-convocation.js`: the décret art. 10
reminder (`ART10_TEXT`, four paragraphs) quotes paragraphs 1 and 3 verbatim from
`decret_67-223_application_loi_65-557.pdf` (en vigueur au 11/12/2026, ticket 83)
and « […] » for the omitted paragraphs 2 and 4; the loi articles 22, 24, 25-1,
26 and 26-1 were checked in `loi_65-557_regime_copropriete.pdf`. Print CSS is
the last block of `src/print.css`, scoped to the liasse. Typical data prints on
two A4 pages (e2e `tests/e2e/liasse-convocation.test.js`). (Ticket 80, epic
#76.)

**Liasse pouvoir and intentions de vote.** `src/liasse-pouvoir-ui.js` and
`src/liasse-intentions-ui.js` render from `holderDocuments()`; the pure wording
(dates, times, shares, identity block, legal note, intention rows) is in
`src/liasse-proxy-text.js`, and `holderDocuments()` gains `building` (`name`,
`address` lines; the building address as notified, else the default postal
address). The pouvoir (« POUVOIR POUR ASSEMBLÉE ») is redone in the agenda look
(EB Garamond) at compact sizes so that it is always exactly one A4 page, even
with a long name, a four-line address and four keys; it has dotted lines for the
mandataire and the substitute, the signature blocks with the handwritten-mention
footnotes, and a Nota (art. 22 of the loi n° 65-557 du 10 juillet 1965, not the
1985 law cited by the old sample; the syndic and his close relations and
employees cannot hold a proxy). The Nota quotes art. 22 I of the loi (version in
force since 01/06/2020, ordonnance n° 2019-1101) verbatim from the Légifrance
export `loi_65-557_regime_copropriete.pdf` (`POUVOIR_LAW` in
`src/liasse-proxy-text.js`; the sentence on syndicats principal and secondaire
is replaced by « [...] »). The intentions de vote list exactly the non-struck
`voteRows` (council candidates one line each, labels as in the agenda), with
« oui ☐ non ☐ abstention ☐ », over as many pages as needed (rows never split),
then the closing sentence. Print CSS is the last block of `src/print.css`.
Tests: `tests/unit/liasse-proxy.test.js`, `tests/e2e/liasse-pouvoir.test.js`
(PDF page count with extreme data, 60-row agenda). (Ticket 82, epic #76.)

**Formal name and holder wording (ticket 99).** `holderDocuments()` gives
`holder.formalName` (`mailName || name`) and `holder.grammaticalForm`; the
convocation recipient uses the formal name; `holder.name` stays the short name
(selector, warnings, PV). Every holder-specific sentence of the pouvoir,
intentions de vote and mail-in form comes from the lookup table `HOLDER_WORDING`
in `src/liasse-proxy-text.js`, read through `holderWording(form)` (unknown form
reads as singular; `identity(docs)` exposes `name` = formal name and `wording`).
Adding a form (legal entity) means one more entry there and in
`GRAMMATICAL_FORMS`, no change in the layouts. Generic and legal text is not in
the table. Tests: `tests/unit/liasse-proxy.test.js`,
`tests/e2e/register-mailname.test.js`.

**Liasse mail-in form.** `src/liasse-mailin-ui.js` renders the « Formulaire de
vote par correspondance » from `holderDocuments` (which gains `building: { name,
address }`). Page 1: title, object / date and place box, where to send the form
(syndic name, address, email) and the deadline (`mailInDeadline`, meeting date
minus 4 days), the co-owner with lots and one « X tantièmes sur Y (clé) » line
per non-zero key, « Fait à … le … » and a signature space. Then a vote table
(one row per `voteRows` entry; information points and AG bureau rows struck
through with « X » in each choice cell, other rows with three empty tick cells)
whose `thead` (building address, co-owner name, meeting date, column header row)
repeats on every printed page, rows are never split, followed by the signature
block. The last page is the legal recap from `src/liasse-mailin-legal.js`: loi
65-557 art. 17-1 A al. 2 is checked word for word against
`loi_65-557_regime_copropriete.pdf` (state of 2026-11-30); décret 67-223 art. 9
al. 2, 9 bis, 14 al. 1-4, 14-1 and 17 al. 3 are quoted verbatim from the
Légifrance export `decret_67-223_application_loi_65-557.pdf` (« en vigueur au
11/12/2026 », ticket 83), all `verified`; the header comment lists each
article's version line. CSS: final block of `src/print.css`, scoped to the
liasse preview. Tests: `tests/unit/liasse.test.js` (building),
`tests/e2e/liasse-mailin.test.js` (content, struck rows, 30-row print with
repeated header and unsplit rows); `tests/e2e/liasse.test.js` now expects three
printed pages for the mail-in form. (Ticket 81, epic #76.)

## Notification post-AG

Spec: issue #111 (from wayfinder #100). Research: [notification-pv-opposants-defaillants.md](../research/notification-pv-opposants-defaillants.md)
(who must be notified, art. 42 al. 2, delays) and [notification-courriel-et-frais.md](../research/notification-courriel-et-frais.md)
(LRE by default, LRAR cost). Ticket 114 is the tracer bullet: ordinary ballots only.

**Modules.** `src/notification.js` (pure model: `notificationDocuments(dossier, holderId, { today })`,
`allNotificationDocuments()` in register order, `holderPosition(snapshot, holderId)`),
`src/notification-wording.js` (pure: fixed text, labels, `ART42_AL2`, `notificationContent()`),
`src/notification-ui.js` (one letter's layout, the convocation letter's classes),
`src/notification-panel-ui.js` (« Liasse de notification » panel and preview in `#apres-ag`).
Tests: `tests/unit/notification.test.js`, `tests/unit/notification-wording.test.js`,
`tests/e2e/notification.test.js`.

**Model.** Reads frozen data only: the notified agenda (`liasseSource()`, working agenda when not
notified), the recorded ballots through `decidingBallots()` (src/deciding-ballot.js) and
`summarize()` / `withdrawalLine()` of the PV, so the letter agrees with the PV. Per point:
`{ id, label, printLabel, title, kind, outcome, vote, status }`. `kind` is `ballot`, `information`,
`dismissed` (with `withdrawal`), `none`, `no-decision` (with `reason`; no vote, no status; the PV's
« sans décision » entry) or `council` (ticket 115: `candidates: [{ candidateId, name, outcome, vote,
status }]`, one per candidate on the last round; `outcome` is `elected` / `not-elected` from the confirmed
review, else `adopted` / `rejected` from the ballot; each holder position follows the candidate's ballot,
not the review; the point `status` is `opposant` if any candidate has it, else `defaillant`, else null).
The letter prints one row per candidate (title « Point – Nom ») and the formal list names only the
candidates concerned. `vote`: `pour`, `contre`, `abstention`, `absent`,
`not-participating` (participating, no choice), `correspondence-defaillant` (the amendment case: frozen treatment `defaillant`, not `overridden`, no `candidateConfirmation`), `correspondence-assimilated` (other `defaillant` treatments: secretary's manual assimilation, candidate ballot the form does not name; neutral label « assimilé à défaillant »), `not-concerned`
(outside the college) or `not-registered` (holder absent from the frozen entries). `status`:
`opposant` (contre on adopted, pour on rejected), `defaillant` (absent and not represented, or the
art. 17-1 A correspondence case) or `null`. Letter-level: `formalRequired` (any status),
`formalForced` (`dossier.notifications[id].forceFormal`, data added by ticket 116), `formal` (either),
`concerned` (points with a status). `today` is the letter date; the panel passes the local printing day.
The register fields `email` / `notificationChannel` are read when present (ticket 113).
`introParagraph` and `formalBlock` both follow the holder's grammatical form. The closing line is `CLOSING` of `src/liasse-convocation.js`.

**Wording.** Titles « Notification du procès-verbal de l'assemblée générale du … » (formal) and
« Résultat des votes de l'assemblée générale du … ». Labels follow the holder's grammatical form
(a small table in the wording module, same principle as `HOLDER_WORDING`). The art. 42 al. 2 text was
checked word for word against `loi_65-557_regime_copropriete.pdf` (see the module header).

**Print.** `#notification-preview` joins the single-open-preview rule (`setPrintPreview('notification')`);
the CSS is scoped to `body[data-print-preview="notification"]`, one letter per page. The letter title is
printed in plain capitals, not small caps, so PDF text extraction (`pdftotext`) stays readable.

**Notification table (ticket 116).** `dossier.notifications` = `{ [holderId]: { notifiedOn: ISO | null, forceFormal } }`,
pure in `src/notification-record.js` (`validateNotifications`, `setNotifiedOn`, `setForceFormal`,
`stampPrintDate`). An entry with no date and no override is dropped. Missing in older data means `{}`
(no schema bump); wrong types and unknown holder ids are rejected in French (as attendance does).
Meeting data, memento only: no warning, no deadline. Table in `notification-panel-ui.js`
(`.notification-rows`, rows kept between refreshes so focus survives a save): name, e-mail, `channelDisplay`,
letter type (`formal` of the letter model), « Notification formelle » checkbox (`forceFormal`; the letter
type stays formal when the law requires it), French date input, « Aujourd'hui », « Imprimer » (opens that
holder's preview). `beforeprint` while a preview is open fills the empty `notifiedOn` of the previewed
holders (`stampPrintDate`), keeps set dates, and does not rebuild the preview mid-print; opening the preview
alone records nothing. Backup: exported and validated with the dossier. Annual reset and the register
import that resets the preparation clear `notifications` (both previews list it); deleting a holder drops the
entry (listed in `deletionEffects`); a split keeps the original's entry and gives the new holder none.
Tests: `tests/unit/notification-record.test.js`, `tests/e2e/notification.test.js`.

**Long letters (ticket 117).** `tests/e2e/printouts-pagination-notification.test.js` prints all 12 letters of
the printouts fixture plus 45 extra information points (agenda republished so they are in the notified
agenda) and checks with `pdftotext` / `pdfinfo`: each letter starts on a new page with no blank page, the
formal block's heading is never the last line of a page apart from its content, and the closing and the
signature share the last page. Print CSS (scoped to `body[data-print-preview="notification"]`): the heading,
lead-in and list of concerned points sit in `.notification-formal-lead` (`break-inside: avoid`); the
art. 42 quotation and the other formal paragraphs do not split. Firefox ignores `break-after: avoid`
between that block and the next paragraph, so the list can end a page with the art. 42 text on the next.

## Screen styling

**Visual foundation (ticket 93, epic #89).** `src/style.css` starts with a
`:root` block of tokens (accent blue `#3a63a8`, success, danger, warning,
greys, radius, spacing); no literal colour may appear outside those
declarations (`tests/unit/style-tokens.test.js` enforces it). The old rules keep
their place, now using tokens. Everything new sits in one `@media screen`
block at the end of the file, because the agenda, minutes and liasse previews
are printed from the same page: never add an unscoped generic rule (`button`,
`h2`, `table`, `body > section`...) to `style.css`; add it to that block.
Printouts are therefore unchanged.

- **Buttons.** Secondary is the default `button`. Add `btn-primary` (one per area: publish, record a vote, « Saisir le formulaire de vote... », export, saves in dialogs) or `btn-danger` (delete, dismiss, annual reset, register replacement) next to the existing class, never instead of it. `btn-arrow` marks the compact up/down buttons: text `↑`/`↓`, with `aria-label` and `title` « Monter »/« Descendre » (tests find them by class). The note after a disabled « Supprimer » is a `p.res-delete-locked.res-hint` on its own line.
- **Forms.** Inputs, selects and textareas share padding and a 2.25 rem minimum height. Textareas are `display: block`, so they sit below their label. Fieldset legends are floated full width to look like `h2`. Short fields go in a `div.field-grid` (two columns); `field-wide` spans both columns, `field-action` is a full-row button, `field-check` aligns a checkbox with its neighbour. The « Assemblée générale » fieldset (including the consultation text moved there by #91) is one grid shared by the Préparation and AG views; the session-only fields are hidden by the existing `.meeting-session-only` rule, which leaves the remaining pairs aligned.
- **Read-only fields (ticket 118).** `input[readonly], textarea[readonly]` get `--disabled-bg` with the muted text colour (readable, unlike the paler disabled colour); the AG view's date, place, convened time and host use it (host: ticket 119). Match the attribute, not `:read-only` (which also hits checkboxes, selects, buttons). The keyboard focus outline is the generic `:focus-visible` rule. Covered by `view-panels.test.js` (computed background, contrast, focus outline).
- **CSV format hint.** `#register-format-hint` is inside `<details id="register-format">`, closed by default; `register.test.js` opens it before checking visibility.
- **Insert rows.** `.res-insert-row` buttons are borderless and transparent but keep AA text colour; they gain a border and accent on hover and keyboard focus.
- **Sticky menu.** `#main-nav` is `position: sticky; top: 0` over the page colour. `html { scroll-padding-top }` keeps hash links and `scrollIntoView` targets below it (test: `tests/e2e/visual-foundation.test.js`).
- **Layout.** Body is 64 rem wide on a light grey page; top-level sections, form fieldsets and `.resolution` cards are white cards. Dialogs reuse the same button and form rules. Focus: `:focus-visible` outline of 3 px accent on every control. Phase badge: white on `--warning-badge` (7:1), inverted on the active tab.
- **Tests.** `Firefox.click` (tests/e2e/firefox.js) centres the element before clicking: Marionette treats an element under the sticky menu as in view and the click would be intercepted.
- Number formatting and numeric column alignment belong to ticket #94.

### Resolution cards (ticket 95)

- **Module.** `src/resolution-status.js` (pure, display only): `resolutionBadges(resolution, ballots, { preparing })` and `ballotBadges(ballot)` return `{ id, label, tone }`. `decidingEntry()` picks the deciding ballot like the minutes do (not replaced by a linked ballot, not a first round shown inside a « sans décision » entry, latest wins, so a second vote overrides the first). `mountResolutions` takes `getBallots()` (wired in `app.js`).
- **Card header.** `.res-header` holds `h3.res-number` (text unchanged: « Résolution N (numéro provisoire) », the provisional part in `.res-provisional`, small and muted), `.res-head-title` (live copy of the title input) and `.res-badges`. Badges are `span.badge.badge-<tone>.res-badge-<id>` with `data-status`. Tones reuse the palette tokens (soft background + strong text, AA contrast); the word is always present.
- **Status mapping.**
  - Préparation: the `completion` label (Brouillon, Prête, Terminée, Écartée), plus « Information (sans vote) » for an information point. No outcome is shown.
  - Assemblée générale: Écartée if dismissed; « Information (sans vote) » for an information point; the deciding entry otherwise: « Sans décision », « Adoptée » or « Rejetée » (a no-expressed-votes rejection is « Rejetée »), followed by « Forcée » when the ballot carries an override and « Corrigée » when it has `revisions`. No ballot yet: the `completion` label.
  - Decision taken (conservative): council resolutions (`kind: 'council'`) have one ballot per candidate and a review, so the card keeps its `completion` label instead of an outcome.
  - The « Forcée » badge is interface-only, like the override flag itself; the minutes are unchanged.
- **Aperçu.** `details.res-preview`, closed by default; the ids of the opened ones are kept in a `Set` of `mountResolutions`, so the state survives `render()`.
- **Vote results.** Each operative ballot line (`.ballot-recorded`) starts with `.ballot-badge` outcome badges. The figures keep the `vote-wording.js` text; each `.ballot-result-line` is split into `.ballot-result-label` (up to the colon) and `.ballot-result-figures` for a two-column grid. Its `textContent` is the same string as before.
- **Frames.** Group head and section heading restyled in the screen block.
- **Tests.** `tests/e2e/resolution-cards.test.js` (badges in both views, aligned figures, Aperçu across re-renders).

## Backup, saving and annual reset

**Save failures.** Save failures and stale-tab conflicts are covered by
`tests/unit/save.test.js` and `tests/e2e/save-failures.test.js`.

**Annual reset.** `src/annual-reset.js` (pure preview/apply, literal-value
flags) and `src/annual-reset-ui.js` ("Réinitialisation annuelle" section,
register review banner via `dossier.registerReviewPending`); tests in
`tests/unit/annual-reset.test.js` and `tests/e2e/annual-reset.test.js`. What the
reset keeps and clears for specific fields is noted with each feature above (for
example the session opening time, the usual place and host, and the liasse
data).

## Testing

**Running the Firefox tests.** `npm run test:e2e` runs headless with a throwaway
profile. Test files run in parallel, six at a time, each with its own Firefox
(Marionette picks a free port and writes it to `MarionetteActivePort` in the
profile). Fewer at once: `node --test --test-concurrency=2 tests/e2e/`. Keep
long-running checks in separate files so they can run side by side.

**Temporary files of browser tests.** Tests never call `fs.mkdtempSync` or
`os.tmpdir()`; they use `tempDir(prefix)` and `tempFile(name)` from
`tests/e2e/tmp.js`. The first call creates one root `agenisator-XXXXXX` under
`os.tmpdir()` (so `TMPDIR` is respected) for the test process (`node --test`
runs one process per file, so a file also works alone). The root is removed in
the `exit` handler and on SIGINT, SIGTERM and SIGHUP. Before removal the
registered stoppers run: `firefox.js` kills its live Firefox processes and waits
until they are gone, and the removal retries for up to 5 s in case a profile is
still being written (ENOTEMPTY). Default Firefox profiles are under the root; a
profile passed to `Firefox.launch({ profile })` is the caller's and survives
`quit()`. `KEEP_TEST_FILES=1` keeps everything, profiles included (Firefox is
still stopped), and prints `KEEP_TEST_FILES: test files kept in <root>` per
process. Output chosen by the user (`PRINTOUTS_DIR`, `PV_SAMPLE_PDF`,
`FINAL_PDF_DIR`) is outside the root and never deleted. SIGKILL or a crash can
still leave the root. Nothing sweeps old directories.

**E2E helpers and views.** In e2e tests, `ff.view('assemblee')` switches view,
and `ff.find` (hence `click`, `type`) opens a view where the element is actually
displayed when the current one does not show it: it tries the views listed for
the element's panel, in order, and falls back to the first one (`ensureView` in
`tests/e2e/firefox.js`); code using `ff.run` on a hidden panel (for example
`.pub-print`) must call `ff.view` first. (Tickets 72 and 73.)

**Final verification.** `tests/e2e/dossier.test.js` runs one complete synthetic
dossier through the Firefox UI (meeting details, CSV register preview and
confirmation, resolution models, drafts and a grouped item, publication of the
notified agenda, a correspondence form, a text amended afterwards and the
amendment qualification, attendance, an arrival event, ballots including a
correction, a manual override, an information point, a second ballot
(passerelle), a council election, a no-decision entry and the minutes roles),
then exports the JSON, clears the browser and restores it (the dossier and the
minutes preview must be identical), then prints the frozen notified agenda and
the minutes to A4 PDF and checks them with poppler (`pdftotext`, `pdfinfo`):
page size, totals, tables spanning pages, numbering after omitting drafts, no
vote in the agenda, no override flag in the minutes, nothing outside the
printable area, signature space. Set `FINAL_PDF_DIR=some/dir` to keep
`final-agenda.pdf` and `final-pv.pdf` for visual review.
`tests/e2e/restart.test.js` checks that a dossier opened from `file://` survives
a full Firefox restart with the same profile. (Ticket 21.)

**Printouts verification.** `tests/e2e/printouts.test.js` loads one long
synthetic dossier (20 numbered resolutions, a named group of three, sections,
preambles, information points, a council election with four candidates, a second
ballot, an arrival event, correspondence voters, a lift-key resolution, a draft,
ballots recorded out of agenda order and a later-edited text after the notified
agenda) over `file://`, prints the agenda, the frozen notified agenda and the
minutes to A4 PDF and checks them with poppler: structure (`pdftotext -layout`),
footer and free paraphe band on every page (`-bbox`), the grey band printed
without backgrounds (`pdftoppm`), embedded font (`pdffonts`), number formatting,
agenda order, drafts omitted, no override flag, and JSON round trip including an
old backup. The dossier and the PDF helpers are in
`tests/e2e/printouts-fixture.js`; the slow « pagination varied » checks (about
20 prints each, with the filler length shifting every page boundary) are in
`tests/e2e/printouts-pagination-pv.test.js`,
`printouts-pagination-pv-notes.test.js`, `printouts-pagination-agenda.test.js`
and `printouts-pagination-agenda-tables.test.js` so that they run in parallel.
Set `PRINTOUTS_DIR=some/dir` to keep the PDFs and text for visual review.
(Ticket 55, epic #42.)

## Direct file opening (`file://`)

Tested on Firefox 153 ESR (headless, Linux).

- Supported. Opening `index.html` directly loads the ES modules, saves to
  localStorage, imports JSON backups through the file input, prints to PDF, and
  the dossier is still there after quitting and restarting Firefox with the same
  profile.
- Firefox shares one localStorage between all `file://` pages of the profile: a
  copy of the application in another folder shows the same dossier, and any
  other local HTML file opened in that profile could read it. It is separate
  from the dossier of the served copy (`http://127.0.0.1:8000/`), so use JSON
  export/import to move a dossier between the two. Private browsing, clearing
  site data or using another Firefox profile loses the dossier: export a JSON
  backup regularly.
- Not tested: other browsers, and desktop (non-headless) Firefox sessions; the
  tests run headless with a throwaway profile.
- Alternative: `npm run serve` serves the folder at <http://127.0.0.1:8000/>
  (needs Python 3); same code, origin `http://127.0.0.1:8000`.
