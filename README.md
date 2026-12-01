# Agenisator

A small browser tool for preparing and recording French copropriété general
meetings: resolutions, attendance, weighted votes, agendas and printable minutes.
It is intended for self-managed buildings of roughly 20–40 apartments.

The project is currently at the requirements stage; there is no runnable app yet.

## Start here

- [instructions.md](instructions.md) — the current product brief.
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

The next step is an implementation specification with a short list of remaining
decisions, especially about mail-in votes, agenda publication and annual reset.

The app must be static, keep state in the browser, support JSON backup/restore,
and target Firefox. The interface and reports are in French; code uses English.
Minutes are exported through browser printing to PDF for handwritten signatures.
Functionality and freedom to amend resolutions take priority over visual polish.
