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
