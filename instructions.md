# Foreword

This document is intended to be kept as the original intention. It should not
be edited by an agent. As such it may contain errors typical of the ones made by
humans. Amends into an actionable spec must go elsewhere. Ask questions if
unclear, inconsistent rules or technical difficulties that require a deviation
from this brief.

# Context

We are building a self-sustaining web page that is dedicated to creating reports
of a building « assemblées générales de copropriétaires », on the smaller size,
it's not meant to be sold, typical size is 20-40 appartments. Target is self
managed buildings with "artisanal" organisation. The current approach is to edit
a word document but that proves very time consuming and recording the votes is
error-prone.

The user will open the web site, load voting rights and the current state of the
assemblée générale. They then can edit the résolutions, register the votes, go
through the voting workflow, and finally in the end create a self standing pdf
document through the browser print to PDF and a personalized css to this effect,
ready to be manually signed by the parties.

The rest of the document specifies the various functionalities.

# Functionalities

## General remark

We are more interested in the functionality and the buttons rather than it is 
beautiful.

## Interface Language

Everything is in French (of France). The code should nonetheless use simple
english.

## Physical Architecture

The state is wholly contained in the local storage of the browser. No server
side is needed. The web server if any (as this should ideally be servable 
on the local filesystem) is only responsible for serving the pages
the css and such. There should not be any use of server-side computing or
rendering (this also simplifies the security requirements).

The implementation should aim to run on Firefox. The test suite can use
Marionette to examine and reproduce the flows if needed.

## Internal State

The whole state (voting rights, each resolution workflow, votes, internal
variables, special resolutions & their the special people (syndic, secrétaire,
président, assesseurs), the dates for the special resolutions, times of events
like late arrival departure beginning of the AG, end of the AG, …) is
retrievable as a single json file, through a button, and can be reuploaded.

An upload (through the usual browser API) restore the state.

The state is meant to be reused from one year to another, so that we don't have
to type all the time the same resolutions and the building name and so on. This
means that we need to be able to edit the variables like the date of the AG and
the year that is considered for this assemblée générale.

A button should be present to wipe everything that is not marked as recurrent
(we expect only the voting rights to change and the resolutions past the
special/recurrent ones)

## Voting rights

During an assemblée générale, resolutions are voted, and each voter has a number
of voting rights (expressed as an integer). Depending on the types of voting
(that will depend on what the resolution achieves) the voting right must be more
than x% of the total voting rights (the rules will be exposed later in this
document).

The user can load voting rights as a CSV (semicolon separated) containing the
following fields:

`Nom du copropriétaire;Numéro des lots;Tantièmes Généraux;Tantièmes Ascenseur`

More tantièmes types can be introduced, make it generic (a resolution will have
to precise the type of tantièmes used, by default it's the first one).

Numéros des lots are comma separated. If there is a complex ownership structure
the secretary will split the lots.

The system can attribute internal ids to the copropriétaires as there is the
global assumption that a new voting rights list resets the voting.

There is an interface to load voting rights into the state, and also extract the
voting rights from the state (though the internal state should also contain it).

If we are in the middle of a voting / note taking, and the user wants to load
new voting rights they should get a warning that it will wipe the voting records
(the prepared resolutions can be kept as it's only text). The interface to do
that is the simple browser file upload interface.

Before loading the voting rights, the user is presented with an infobox that
says we have that many tantièmes généraux / tantièmes ascenseur and warn that it
will wipe the already recorded votes (if applicable), the user then
confirms/infirms.

After confirmation the voting rights are secured into the internal state.

The user can view at any time the list of voting rights. There is an interface
to view them, and to download them in the form of CSV.

## Resolutions & events

### Resolution

A resolution has a text, which is presented as a text area (with reasonable
wrapping please!) that can be edited at any time the purpose is not to constrain
the secretary, we are building a tool, it can have several types of votes which
must be recorded, voting records (there can be a double one), a workflow, a
temporary numbering, a final numbering (if it is included in the final pdf); and
finally a voting key (ie the column of voting rights that will be used for the
reckoning, note that some co-owners may have a nil voting rights for the
considered category (e.g. the lift serves only part of the building, therefore
voting rights for the lift don't concern the ppl. not using the lift).

Some details are below.

#### Text

The text should be editable in a text area with simple wrapping, of course
the wrapping will not be present in the final text.

It also allows for very simple tables in the style of markdown to be entered.

#### Recurrent

A resolution can be ticked recurrent to avoid being wiped.

#### Types of voting

Types of vote: 
 - unanimity
 - majorité absolue of the whole co-owners (dite Article 25)
 - majorité simple (article 24)
 - double majorité (article 26)
 - no vote (because it's just an information point)

There are some rules for a revote, they need to be implemented.

Details are in the Loi 65-557 du 10 juillet 1965. It will be joined as an
extract here for reference.

#### Votes

The simple cases are everybody votes for (typical for election of president, and
the otherobligatory resolutions of this type).

More complex cases involve somebody going against or abstaining, in that case
the user is presented with a popup to select who's against and who abstains.
Note that being against is rare so the popup must present a UI that is geared
towards most of the voters are for. If too many people are against it is
customary to rewrite the proposition in the other way around, so the ui must not
block this type of thing, I can be allowed to click back, rewrite the text and
re-record the votes.

To pass the votes are considered against the voting rights plus sometimes the
quorum rules. This must be implemented, and exposed by the sub-ui, which is
dynamically updated as the user selects ppl voting against.

The voting total of ppl present are updated as the co-owners arrive or leave.

If a proposal is in draft mode mail-in ballot should automatically be discarded
and marked as abstain. A tickbox will work to that effect, i.e. nudge, do not
force as this tool is only for help.

Manual override can be added if there is a bug in the reckoning, ie force
outcome of a vote (yes,no) with record of voting as usual. Add a flag that
displays in the interface, not in the final document.

#### Attendance type

An owner can be
- present
- absent
- represented (somebody present has their voting rights)
- mail-in-ballot


##### Mail-in-ballots

These owners can submit votes in advance according to the agenda. The system
should allow to prepare those votes (again, as a helping/nudging tool, not to
enforce rules) with a dedicated interface.

They can vote "yes" or "no" only on resolutions that were present in the agenda
(hence the workflow). If a significant change (to the appreciation of the
secretary) then the vote goes back to abstain.

On the recurrent resolutions, the syndic marks some as abstain automatically in
the mail-in-ballot form so we don't need any special rule.

We require though a formatting rule for the four first resolutions pertaining to
the assemblé générale itself: president / secretary / scrutateurs. Mention: les
copropriétaires ayant voté par correspondance sont réputés ne pas avoir
participé au vote. Add a tick-box for this, its effect is only cosmetic.

#### Workflow

The tool is also used during the preparation of the Assemblée Générale

A resolution therefore starts in the draft state. A resolution in this state can
be added at any point, anywhere, as it is customary to rewrite / amend / create
new resolutions during the assemblée générale.

Each resolution has a button record votes, and we can move the workflow. Only
voted (for or against) are included in the final result.

The workflow is as is: 
 - draft(init) <-> agenda
 - draft|agenda -> accepted
 - draft|agenda -> rejected (very very rare, as we'd rewrite the resolution
                             to say the opposite)
 
The agenda mode acts in effect as a flag : published as is in the agenda

if there is an edit while in the agenda mode it reverts to draft, as
mail-in-ballot can only be taken into account if the edit was no more than
"light" edit.

To that effect the resolutions that have been at one point in the agenda state
should contain the text as it was published in the agenda to allow to view the
difference with the current redaction (we rewrite all the time the resolutions)
and let the operator take a decision.

No vote resolutions can move without a vote from draft|agenda to accepted.

#### Numbering

The resolutions have a temporary numbering, and a final one. In some cases some
resolutions are "joined" together which only changes the output, and they are
then numbered XX-A to XX-Z with XX being the integer. In France we count from 1.

In the final output the numbering should start with 1 and leave no gaps.

Find a way in the UI to join resolutions. Note it's a rare event.

I think this can be handled as a separate structure that is adjoined to the
routine that emits the final numbering and the pdf report.

#### Vanilla resolution and special resolutions

The vanilla resolutions are unspecified and start their life as empty.

There are however special resolutions, there should be a button to generate
those automatically with their text. They can be amended, deleted, and if the
user reclicks the button those that were deleted will appear again.

The special / automatic resolutions, in this order are:
 - élection du président (article 24)
 - élection du premier scrutateur (article 24)
 - élection du deuxième scrutateur (article 24)
 - élection du secrétaire (article 24)
 - rapport du conseil syndical (no vote)
 - approbabtion des comptes as joined
   - exercice année xxx (art. 24)
   - fonds travaux (art. 24)
   - répartition des comptes (art. 24)
 - cotisation fonds travaux
 - révision budget prévisionnel
 - examen et approbabtion budget prévisionnel n+1
 - montant des marchés
 - désignation du syndic
 - désignation du conseil syndical, with a special template for the output as
   each people need to be voted for.

These resolutions have a tickbox to resist "wiping".

#### Formatting

Of particular importance to the formatting in the template, please note the
following concerning the record of the votes: it is customary to note only the
abstain (but present, represented, or mail-in) and negative votes (same rules).

### People events.

People can be present at the start until the end or can arrive/leave at the
middle. The user can record those events, there must be a ui to do this (however
the CTA for this should be discreet as it's a somewhat rare event). In that case
it affects the voting quorum for the subsequent resolutions.

These events will appear in the final report.

## Report

### Final report

It is created through print-to-pdf of the browser with a specific css
sytlesheet.

The final report should look like the various samples provided here. Note that
there are texts in addition to the resolutions.

The draft resolutions do not appear. If the user has left a resolution in that
state it must be omitted. The numbering should not include this draft
resolution.

We need to be user entered: date, place, who hosts

it looks like
- HEADER, welcome, who gathered to do what etc
- The resolutions
- Closing text
- Signature pad for the president, scrutateurs, syndic
- legalese
- Closing with the special remark

### Agenda / ordre du jour

An export that looks like the final report can be created as well, it incudes
draft resolutions.

The agenda doesn't expose the votes obviously.

There should be a button to mark all the resolutions in the correct state once
we're happy with the agenda.

## Samples

You will find samples of final reports and the ordre du jour.

- [agenda 2024](samples/0b-odj_ago_2024.pdf)
- [final report 2024](samples/AGO_2024.pdf) (unfortunately this is scanned)
- [agenda 2025](samples/0-odj_ago_2026_de_finitif.pdf)
- [final report 2025](samples/CR_AGO_2025_15_4_2026_19h_30.pdf)
- [loi 65-557](loi_65-557_regime_copropriete.pdf)

### Liasse de convocations

Please consider [liasse de convocation](liasse-convocation.md) additional brief.
