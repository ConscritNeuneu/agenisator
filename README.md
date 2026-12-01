# Agenisator

A small browser tool for preparing and recording French copropriété general
meetings: resolutions, attendance, weighted votes, agendas and printable minutes.
It is intended for self-managed buildings of roughly 20–40 apartments.

The implementation specification is ready. The application is still to be built.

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
