# Context

Another time consuming activity in doing an assemblée générale is to
prepare, in addition to the agenda, the convocations, and the various forms:
  1. pouvoir pour assemblée + intentions de vote; and
  2. form for a mail-in ballot

We want to use the same website to prepare them.

# Pre-requisite

## Data collection

From looking at previous correspondance, we need to collect only a few more
information that what we have now:

 - copropriétaire address: this will take the form of an additional column
   in the csv that we already know, we need to find a way to represent
   newlines, figure something out that can be entered by somebody who only
   has a notepad (use $ maybe?). This new column will take place before the
   commentaire column;
 - default address for co-owners and syndic if it's not filled-in for a copropriétaire
 - current syndic name and email: new entries in the immeuble section;
 - address du syndicat: we can infer it to be the same as the building:
   something like "Syndicat des Copropriétaires\n[name of the building]\n[address
   of the building etc.]".
 - address du syndic: by default the default address, but can be tailored
   (typically our building has two numbers in its name but everyone uses one
   or the other, so has to be tailorable); Group this with name and email of
   syndic.
 - limit date of the mail in ballot reception, can be inferred, as it is
   "trois jours francs" and is in the law (article 9bis?)
 - the list of annexes can't be guessed so we need a new text area for that. It
   will sit in the "Assemblée générale" section.

## Samples

You will find a sample of a convocation plus the forms as follows:

- Convocation itself: samples/liasse/0-convocation_ago_2026-sans_nom.pdf
  Please note that this sample i could find is not personalized.
  The address will have to appear at the top right hand side of the 
  document, like if it were a letter. Note that the last line of the pdf
  is the name of the syndic. It says "syndic bénévole" this part should
  be created if a tickbox is ticked in the syndic data box
- Pouvoir form: samples/liasse/1-pouvoir_ago_2026_sans_nom.pdf
  Please note that this sample I could find is not personalized.
  The address will have to be filled-in (stripping the newlines?), the lot numbers as well and the
  représentant xxx tantièmes sur zzzz -> ideally we could improve that
  bit to detail the various lots rather than only the main one.
  Note that the "ordinaire" so ideally we should have a tickbox somewhere in
  the "ag infobox" to specify the type of AG if that is not already the case.
  The time & place of the AG has to be filled-in.
- Intentions de vote form: samples/liasse/2-intentions_de_vote_ag_2026-sans_nom.pdf
  Again, name to be filled-in, address without the newlines, lot numbers, tantièmes, building name, and each resolution
- Formulaire de vote par correspondance sample: samples/liasse/3-vote_par_correspondance-sans_nom.pdf.pdf
  This one has been printed in two in one, if you can't replicate that
  with the liasse, you can ignore that, rather consume a bit of paper instead of the time of the unpaid syndic
  note the personalization bits as well, same as the others. Variable fields in
  addition: adrress of the syndic, email of the syndic, date/place/host of the
  AG. Note that the resolutions that pertain to the AG internal organisation
  itself are striked through as well as the points d'information sans vote.

### Departure from samples

It is obvious from the forms that they were not all created at the same
time. I like the Garamond stylesheed that is in use for the agenda so in
case there is a departure from that (esp. fonts), refer to that stylesheed (i'm
thinking especially the pouvoir form that is clearly different)

#### Even more specific instructions

- keep the pouvoir on a single page
- redo the pouvoir form to have  the same look and feel of the agenda / procès
  verbal
- in the convocation please redo nicely the image that was borrowed from somewhere
  else and recaps the different types of majorities.


# Business rules

The deliverables for a single lot can be generated with a click of a button.
This comprises: the convocation, the mail-in form, the vote-by-proxy form
and the instuctions form for the proxy.

Another button can be used by the the user to create a giant pdf that
collates all the deliverables in a single document. The printout will be
such that a single lot owner has all its pages close to each other and not
spread out throughout the pdf.


# Compatibility with epic #66 and its dependencies (to consider)

Review of 2026-12-08 against #66 (#72 navigation, #73 per-view panels,
#74 phase warnings) and the tickets they build on: #64 (single notified
agenda), #67 (co-owner address), #68 (phase and session opening time),
#69–#71 (register edits and CSV reset). Conclusion: no conflict, and nothing
in #72–#74 needs to change. The points below are decisions for the liasse
tickets.

## Already in line with this brief

- **Co-owner address**: #67 implements exactly the column described above
  (« Adresse » before « Commentaire », `$` between lines). #70 allows the
  address to be edited after notification, which suits fixing a postal
  address before mailing.
- **Syndic**: #66 (owner decision 5) deferred the syndic to this work. It goes
  in the « Immeuble » view from #72. #71's CSV reset keeps building data.
- **Single notified agenda (#64)**: one frozen snapshot, which the printed
  mail-in form and the entered forms (#60/#64) both refer to.
- **Phases (#68) and warnings (#74)**: the liasse belongs to the `notified`
  phase; nothing in #72–#74 prevents adding it.
- **Annexes in the "Assemblée générale" section**: today this is the
  meeting-details fieldset, which #72 shows in both « Préparation » and
  « Assemblée générale ».
- **Collated PDF**: a long print document, consistent with the
  print-to-PDF approach.

## Open points

1. **Where annexes are edited.** #73 makes meeting details read-only in the
   « Assemblée générale » view. Annexes are filled in before notification,
   so they should be edited in « Préparation ». (If "Assemblée générale"
   above meant the new AG menu view, that is a mismatch.)
   Suggestion: edit them in « Préparation »; possibly note it on #73. -> note for the inference: yes, preparation is a good fit
2. **Source of the liasse.** Convocation and forms should be built from the
   notified snapshot (`publications.notified`), not the working resolutions.
   The snapshot freezes date, place, times and resolutions, but not the
   syndic, the annexes or the register, so a reprint after an edit could
   differ from the letters already sent. Options: add syndic and annexes to
   the snapshot, or accept that reprints may differ. Either way, generating
   the liasse before publishing should at least warn.
3. **"Per lot" or per co-owner.** This brief says "a single lot", but voting
   rights are stored per co-owner (one co-owner can hold several lots), and
   letters go to each co-owner. Suggestion: rephrase as "per co-owner". -> note for the inference: yes agree
4. **Lot split after notification (#70).** The new co-owner created by a split
   has no convocation. Should their liasse be printable on its own? This
   works if the liasse reads the live register (see point 2). -> note for the inference: I guess, yes, but the main point of allow lot splitting is for a partial sale of a lot between notification and the AG, so the problem is moot. make the code simple, don't bake additional business rules.
5. **Republish warnings (#64/#74).** They do not mention printed letters. Once
   the liasse exists, add that letters already printed no longer match. Small
   addition to the liasse ticket.
6. **Annual reset.** The project rules require defining what it clears.
   Suggestion: keep syndic name, email and address; clear the annexes list. -> note for the inference: yes thank you
7. **Mail-in deadline.** Confirmed in `docs/research/voting-rules.md`: décret
   67-223, art. 9 bis, form received at the latest "trois jours francs"
   before the meeting (meeting on Tuesday 8 → received by Friday 4). Email
   to the address the syndic gave is presumed received the day it is sent. -> note for the inference: yes thank you
8. **Old backups.** #64 makes JSON import strict and rejects old shapes.
   Decide whether backups without the syndic and annexes fields load with
   empty defaults (as #67 does for the address) or are rejected. -> make simple, e.g. a nil/undefined cast as an empty string is fine, dont think it will happen in practice.


# Feasibility (to consider)

Assessment of 2026-12-08. Feasible: a medium epic, smaller than the PV
work, mostly reusing what exists. The open questions concern print layout
and wording, not technique.

## What already exists

- **Print setup**: the agenda and the PV already print to A4 PDF with the
  bundled EB Garamond, page breaks, a repeated footer and a band for initials
  (`src/print.css`, `src/print-frame.js`). The convocation and the forms are
  two or three more layouts of the same kind.
- **Data**: resolutions come from the notified snapshot (#64), co-owner
  addresses from #67, dates from #68. Only the syndic (name, email, address)
  and the annexes list are new: two small form fields plus backup, annual
  reset and validation handling.
- **Rules**: the mail-in deadline ("trois jours francs", décret art. 9 bis)
  is a simple date calculation. The official mail-in form layout (pour /
  contre / abstention per resolution) is fixed by the arrêté of 2 July 2020,
  already cited in `docs/research/voting-rules.md`.
- **Majority recap**: easier to redraw as an HTML table or a small SVG than
  to copy the borrowed image.

## Risks, roughly most serious first

1. **Missing samples.** The paths above are placeholders (`samples/xxx.pdf`,
   etc.); `samples/` holds only the 2024 and 2025 agendas and reports.
   Without the real convocation, pouvoir, intentions de vote and mail-in
   forms, the wording cannot follow the house style. This is the only real
   blocker.
2. **Footers and page numbers in the collated PDF.** The current footer
   repeats the same text on every page, and Firefox's "page X sur Y" counts
   across the whole PDF, not per co-owner. Options: no page numbers; footer
   text written into each page (needs a known page count per document:
   forced breaks, one-page pouvoir); or separate prints. A decision, not new
   technology.
3. **Window envelopes.** If the address must show through a window, its block
   needs an exact position (mm) on the first page. CSS can do it, but only if
   Firefox prints at 100% scale; the print help text must say so.
4. **Pouvoir on one page.** Long names, addresses or handwriting lines could
   overflow. Fixed sizes and a print test with extreme data cover it.
5. **Size of the collated print.** About 30 co-owners × 4–5 pages gives
   120–150 pages; Firefox handles that.

## Rough breakdown

Five or six tickets, each the size of a recent print ticket:

1. Syndic and annexes fields (backup, annual reset, validation).
2. Convocation, with the majority recap and the deadline.
3. Mail-in form, built from the notified snapshot.
4. Pouvoir and intentions de vote (one page).
5. Per-co-owner set and the collated print (with the page-numbering choice).

Start once #64 and #67 are merged, preferably after #72 so the controls land
in the right view. Before writing tickets: provide the samples and settle the
open points above, plus page numbering and window envelopes.
