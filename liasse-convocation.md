IGNORE THIS FILE FOR NOW WIP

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
 - current syndic name and email: new entries in the immeuble section;
 - address du syndicat: we can infer it to be the same as the building:
   something like "Syndicat des Copropriétaires\n[name of the building]\n[address
   of the building etc.]".
 - address du syndic: by default the immeuble, but can be tailored
   (typically our building has two numbers in its name but everyone uses one
   or the other, so has to be tailorable); Group this with name and email of
   syndic.
 - limit date of the mail in ballot reception, can be inferred, as it is
   "trois jours francs" and is in the law (article 9bis?)
 - the list of annexes can't be guessed so we need a new text area for that. It
   will sit in the "Assemblée générale" section.

## Samples

You will find a sample of a convocation plus the forms as follows:

- Convocation itself: samples/xxx.pdf
- Pouvoir form: samples/yyy.pdf
- Intentions de vote form: samples/zzz.pdf
- Formulaire de vote par correspondance sample: samples/www.pdf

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
   Suggestion: edit them in « Préparation »; possibly note it on #73.
2. **Source of the liasse.** Convocation and forms should be built from the
   notified snapshot (`publications.notified`), not the working resolutions.
   The snapshot freezes date, place, times and resolutions, but not the
   syndic, the annexes or the register, so a reprint after an edit could
   differ from the letters already sent. Options: add syndic and annexes to
   the snapshot, or accept that reprints may differ. Either way, generating
   the liasse before publishing should at least warn.
3. **"Per lot" or per co-owner.** This brief says "a single lot", but voting
   rights are stored per co-owner (one co-owner can hold several lots), and
   letters go to each co-owner. Suggestion: rephrase as "per co-owner".
4. **Lot split after notification (#70).** The new co-owner created by a split
   has no convocation. Should their liasse be printable on its own? This
   works if the liasse reads the live register (see point 2).
5. **Republish warnings (#64/#74).** They do not mention printed letters. Once
   the liasse exists, add that letters already printed no longer match. Small
   addition to the liasse ticket.
6. **Annual reset.** The project rules require defining what it clears.
   Suggestion: keep syndic name, email and address; clear the annexes list.
7. **Mail-in deadline.** Confirmed in `docs/research/voting-rules.md`: décret
   67-223, art. 9 bis, form received at the latest "trois jours francs"
   before the meeting (meeting on Tuesday 8 → received by Friday 4). Email
   to the address the syndic gave is presumed received the day it is sent.
8. **Old backups.** #64 makes JSON import strict and rejects old shapes.
   Decide whether backups without the syndic and annexes fields load with
   empty defaults (as #67 does for the address) or are rejected.
