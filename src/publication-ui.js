// DOM for agenda publication, notified editions and comparison with the working text.
// Entered text is only inserted with textContent.
import { publishAgenda, compareToNotified } from './publications.js';
import { agendaFromNotified, draftsNote } from './agenda.js';
import { createDialog } from './dialog.js';

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

const frDate = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('/') : iso);

function renderDiff(diff) {
  const box = el('div', 'diff');
  for (const seg of diff) {
    const sign = seg.type === 'added' ? '+ ' : seg.type === 'removed' ? '− ' : '  ';
    box.append(el('div', `diff-${seg.type}`, sign + seg.text));
  }
  return box;
}

export function initPublicationUi({ getDossier, commit, showAgenda, container }) {
  const $ = (sel) => container.querySelector(sel);
  const dialog = createDialog({ id: 'pub-dialog', className: 'pub-dialog' });

  function report(r) {
    const note = $('.pub-drafts-note');
    const omitted = r.omittedDrafts ?? [];
    note.hidden = !omitted.length;
    note.textContent = omitted.length ? draftsNote(omitted, "l'ordre du jour notifié") : '';
  }

  // Asks before replacing the notified agenda; warns when forms or ballots already exist.
  function askReplace(d, r) {
    const forms = d.correspondence.forms.length;
    const ballots = d.ballots.items.filter((b) => b.kind === 'ballot').length;
    const ok = el('button', 'pub-confirm', 'Remplacer');
    ok.type = 'button';
    const back = el('button', 'pub-cancel', 'Annuler');
    back.type = 'button';
    const lines = [el('p', '', 'Le contenu a changé depuis la notification. L\'ordre du jour notifié actuel sera remplacé et ne sera pas conservé.')];
    lines.push(el('p', 'pub-liasse-warning', 'Les liasses déjà imprimées ne correspondront plus.'));
    if (forms || ballots) {
      lines.push(el('p', 'pub-warning', `Attention : ${forms} formulaire(s) par correspondance et ${ballots} scrutin(s) sont déjà enregistrés. Ils sont conservés, mais les formulaires seront lus au regard du nouveau texte.`));
    }
    ok.addEventListener('click', () => { dialog.close(); publish(true); });
    back.addEventListener('click', () => {
      dialog.close();
      $('.pub-message').textContent = 'Publication annulée : l\'ordre du jour notifié est inchangé.';
      report(r);
    });
    const actions = el('div');
    actions.append(ok, ' ', back);
    dialog.body.replaceChildren(...lines, actions);
    dialog.open(`Remplacer l'ordre du jour notifié le ${frDate(d.publications.notified.notifiedAt)} ?`);
    back.focus();
  }

  function publish(confirmReplace) {
    const d = getDossier();
    const r = publishAgenda(d.publications, d, {
      notifiedAt: $('.pub-date').value,
      now: new Date().toISOString(),
      confirmReplace,
    });
    const msg = $('.pub-message');
    if (r.status === 'invalid') msg.textContent = r.error;
    else if (r.status === 'unchanged') msg.textContent = 'Le contenu est identique à l\'ordre du jour notifié : rien à publier.';
    else if (r.status === 'needs-confirmation') { report(r); askReplace(d, r); return; }
    else {
      if (!commit({ ...d, publications: r.publications })) return;
      msg.textContent = r.status === 'replaced' ? 'Ordre du jour notifié remplacé.' : 'Ordre du jour publié.';
    }
    report(r);
    refresh();
  }

  function refresh() {
    const d = getDossier();
    const notified = d.publications.notified;
    $('.pub-current').textContent = notified ? `Ordre du jour notifié le ${frDate(notified.notifiedAt)} (${notified.items.length} point(s)).` : 'Aucun ordre du jour publié.';
    const print = $('.pub-print');
    print.hidden = !notified;
    const cmp = $('.pub-compare');
    cmp.replaceChildren();
    if (!notified) return;
    const c = compareToNotified(d, notified);
    const changed = c.items.filter((i) => i.status !== 'unchanged');
    if (!changed.length && !c.removed.length) return;
    cmp.append(el('h3', '', "Écarts avec l'ordre du jour notifié"));
    for (const i of changed) {
      const box = el('details', 'pub-item');
      const sum = el('summary', '', `${i.working.title || '(sans titre)'} — ${i.status === 'added' ? 'ajouté depuis la notification' : 'modifié depuis la notification'}`);
      box.append(sum);
      if (i.notified) {
        const cols = el('div', 'pub-columns');
        const left = el('div', 'pub-notified');
        left.append(el('strong', '', 'Texte notifié'), el('p', '', i.notified.title), el('pre', '', i.notified.text));
        const right = el('div', 'pub-working');
        right.append(el('strong', '', 'Texte actuel'), el('p', '', i.working.title), el('pre', '', i.working.text));
        cols.append(left, right);
        box.append(cols);
        if (i.titleDiff.some((s) => s.type !== 'same')) box.append(renderDiff(i.titleDiff));
        if (i.textDiff.some((s) => s.type !== 'same')) box.append(renderDiff(i.textDiff));
        if (i.preambleDiff.some((s) => s.type !== 'same')) {
          box.append(el('p', 'pub-preamble', 'Contexte :'), renderDiff(i.preambleDiff));
        }
        if (i.groupTitleDiff.some((s) => s.type !== 'same')) {
          box.append(el('p', 'pub-group-title', 'Nom du groupe :'), renderDiff(i.groupTitleDiff));
        }
        if (i.headingsChanged) box.append(el('p', 'pub-headings', 'Intertitres :'), renderDiff(i.headingsDiff));
        if (i.notified.rule !== i.working.rule) box.append(el('p', '', `Règle de vote : ${i.notified.rule} → ${i.working.rule}`));
      }
      cmp.append(box);
    }
    for (const r of c.removed) cmp.append(el('p', 'pub-removed', `Point ${r.label} « ${r.title} » retiré de l'ordre du jour depuis la notification.`));
  }

  $('.pub-publish').addEventListener('click', () => publish(false));
  $('.pub-print').addEventListener('click', () => {
    const n = getDossier().publications.notified;
    if (n) showAgenda(agendaFromNotified(n));
  });
  const date = $('.pub-date');
  if (!date.value) date.value = new Date().toISOString().slice(0, 10);
  refresh();
  return { refresh };
}
