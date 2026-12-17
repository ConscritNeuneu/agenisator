# Agenisator

A small browser tool for preparing and recording French copropriété general
meetings: resolutions, attendance, weighted votes, agendas, convocation packs
and printable minutes. It is meant for a single operator in a self-managed
building of roughly 20–40 apartments.

The app is a set of static files: it runs entirely in Firefox, keeps the
dossier in the browser (localStorage) and saves or restores it as a JSON
backup. The interface and reports are in French; the code is in English.
Agendas and minutes are printed to PDF from the browser, with space for
handwritten signatures. Working features and freedom to amend resolutions
come before visual polish.

## Opening the app

- Open `index.html` directly in Firefox (`file://`), or run `npm run serve`
  (needs Python 3) and visit <http://127.0.0.1:8000/>.
- Opening from `file://` is supported and tested on Firefox 153 ESR: the
  dossier is saved, restored from JSON and printed as with the served copy.
- Firefox shares one localStorage between all `file://` pages of a profile,
  and keeps it apart from the served copy. Private browsing, clearing site
  data or changing profile loses the dossier: export a JSON backup regularly.

Details: [Direct file opening](docs/agents/implementation-notes.md#direct-file-opening-file).

## Printing

Agendas and minutes print in EB Garamond (bundled, SIL Open Font License).
The app does not draw page numbers: in Firefox's print dialog, tick
« Imprimer les en-têtes et pieds de page » (header: title and address;
footer: page X sur Y and date). To blank the address, set
`print.print_headerright` to an empty value in `about:config`. For the
liasse de convocation, untick that option instead: it has no browser page
numbers.

## Running the tests

Plain static files and ES modules: no build step and no dependencies to
install. Requirements: Node 20 or newer (checked on Node 20 and 22), and
Firefox (`firefox` on the `PATH`, or set `FIREFOX_BIN`). Tests use Node's built-in runner; workflow tests drive a real
headless Firefox through a small Marionette client in `tests/e2e/firefox.js`
(no geckodriver or Selenium). Some print tests need poppler-utils
(`pdftotext`, `pdfinfo`, `pdffonts`, `pdftoppm`).

- Unit tests: `npm test` (runs `node --test tests/unit/*.test.js`).
- Firefox workflow tests: `npm run test:e2e` (headless, throwaway profile,
  six files at a time; fewer:
  `node --test --test-concurrency=2 tests/e2e/*.test.js`).
- Everything: `npm run test:all`.
- One file: `node --test tests/e2e/ballots.test.js`.
- Browser tests remove their temporary files (PDFs, CSVs, Firefox profiles)
  when they end, even after a failure or Ctrl-C. To inspect them, rerun with
  `KEEP_TEST_FILES=1 node --test tests/e2e/ballots.test.js`: nothing is removed
  and each test process prints the path of its `agenisator-*` directory.
  For the whole suite: `KEEP_TEST_FILES=1 npm run test:all`.

Pass test files, not a folder: since Node 21, `node --test tests/unit/`
fails with « Cannot find module ». Leave the `*.test.js` pattern unquoted
so the shell expands it the same way on every Node version.

## Project documents

- [instructions.md](instructions.md) — the product brief.
- [liasse-convocation.md](liasse-convocation.md) — the brief for the liasse
  de convocation (the pack sent to each co-owner).
- [Voting rules research](docs/research/voting-rules.md) — applicable
  provisions and worked examples.
- [Loi n° 65-557](loi_65-557_regime_copropriete.pdf) and
  [décret n° 67-223](decret_67-223_application_loi_65-557.pdf) — the supplied
  law and its application decree.
- `samples/` — example agendas and minutes, kept locally and deliberately
  excluded from Git because they contain personal information, addresses and
  signatures. They are not in a fresh checkout; their paths are listed in the
  brief.

## Contributing

Contributors and agents: start with [AGENTS.md](AGENTS.md), then find the
right module in the [code map](docs/code-map.md) and read
[docs/agents/implementation-notes.md](docs/agents/implementation-notes.md)
for where each feature lives, its data fields and its tests.

Background: the original
[specification (issue #1)](https://github.com/ConscritNeuneu/agenisator/issues/1),
[spec-readiness-review.txt](spec-readiness-review.txt) and
[technical-review.txt](technical-review.txt) (early reviews, partly
superseded by the brief).
