// DOM for agenda publication, notified editions and comparison with the working text.
// Entered text is only inserted with textContent.
import { publishAgenda, compareToEdition } from './publications.js';
import { agendaFromEdition, draftsNote } from './agenda.js';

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
  let pendingConfirm = false;

  function publish(confirmNewEdition) {
    const d = getDossier();
    const r = publishAgenda(d.publications, d, {
      notifiedAt: $('.pub-date').value,
      now: new Date().toISOString(),
      confirmNewEdition,
    });
    const msg = $('.pub-message');
    if (r.status === 'invalid') msg.textContent = r.error;
    else if (r.status === 'unchanged') msg.textContent = `Le contenu est identique à l'édition ${r.edition.number} : aucune nouvelle édition.`;
    else if (r.status === 'needs-confirmation') {
      pendingConfirm = true;
      msg.textContent = 'Le contenu a changé depuis la dernière édition notifiée. Créer une nouvelle édition (l\'ancienne est conservée) ?';
    } else {
      if (!commit({ ...d, publications: r.publications })) return;
      pendingConfirm = false;
      msg.textContent = `Édition ${r.edition.number} créée.`;
    }
    const note = $('.pub-drafts-note');
    const omitted = r.omittedDrafts ?? [];
    note.hidden = !omitted.length;
    note.textContent = omitted.length ? draftsNote(omitted, 'cette édition') : '';
    refresh();
  }

  function refresh() {
    const d = getDossier();
    const eds = d.publications.editions;
    $('.pub-confirm-box').hidden = !pendingConfirm;
    const list = $('.pub-editions');
    list.replaceChildren();
    for (const e of eds) {
      const li = el('li', 'pub-edition', `Édition ${e.number} — notifiée le ${frDate(e.notifiedAt)} (${e.items.length} point(s)) `);
      const b = el('button', 'pub-print', 'Aperçu / imprimer');
      b.type = 'button';
      b.dataset.edition = e.id;
      b.addEventListener('click', () => {
        const ed = getDossier().publications.editions.find((x) => x.id === e.id);
        if (ed) showAgenda(agendaFromEdition(ed));
      });
      li.append(b);
      list.append(li);
    }
    const cmp = $('.pub-compare');
    cmp.replaceChildren();
    if (!eds.length) return;
    const latest = eds[eds.length - 1];
    const c = compareToEdition(d, latest);
    const changed = c.items.filter((i) => i.status !== 'unchanged');
    if (!changed.length && !c.removed.length) return;
    cmp.append(el('h3', '', `Écarts avec l'édition ${latest.number} notifiée`));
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
  $('.pub-confirm').addEventListener('click', () => publish(true));
  $('.pub-cancel').addEventListener('click', () => {
    pendingConfirm = false;
    $('.pub-message').textContent = 'Publication annulée : aucune édition créée.';
    refresh();
  });
  const date = $('.pub-date');
  if (!date.value) date.value = new Date().toISOString().slice(0, 10);
  refresh();
  return { refresh };
}
