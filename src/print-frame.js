// Shared print frame for the agenda and the minutes.
// The content sits in a table whose <tfoot> is a spacer repeated on every printed page; a fixed
// footer (running title) is laid over that spacer, above which a blank band is kept for initials.
// Negative `bottom` and @page margin boxes do not work in Firefox, so they are not used.

// Moves the children of `target` into the frame and adds the footer.
export function wrapInFrame(target, title) {
  const body = document.createElement('td');
  body.className = 'print-frame-body';
  body.append(...target.childNodes);
  const spacer = document.createElement('td');
  spacer.className = 'print-frame-spacer';
  const table = document.createElement('table');
  table.className = 'print-frame';
  const tbody = table.createTBody();
  tbody.insertRow().append(body);
  table.createTFoot().insertRow().append(spacer);
  const footer = document.createElement('div');
  footer.className = 'print-footer';
  footer.textContent = title;
  target.replaceChildren(table, footer);
}

export const PRINT_HELP = 'Pour numéroter les pages, cochez l\'option « Imprimer les en-têtes et pieds de page » de la fenêtre d\'impression de Firefox (en-tête : titre à gauche, adresse à droite ; pied de page : page X sur Y, date). Pour supprimer complètement l\'adresse, videz le réglage print.print_headerright dans about:config.';
