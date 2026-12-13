// Pure model of the liasse de convocation (epic #76). No DOM, no storage.
// holderDocuments() returns everything the per-document renderers need; the renderers live in
// their own modules (src/liasse-*-ui.js) and only read that object.
import { buildAgenda, agendaFromNotified } from './agenda.js';

const lines = (text) => String(text ?? '').split('\n').map((l) => l.trim()).filter((l) => l !== '');

// The notified snapshot when it exists, otherwise the working agenda (a draft).
export function liasseSource(dossier) {
  const notified = dossier.publications?.notified ?? null;
  if (notified) {
    // The agenda model drops the frozen item kind; the liasse needs it (bureau, council).
    const agenda = agendaFromNotified(notified);
    agenda.items = agenda.items.map((item, i) => ({ ...item, kind: notified.items[i].kind ?? null }));
    return { agenda, draft: false };
  }
  return { agenda: buildAgenda(dossier), draft: true };
}

// Meeting date minus 4 days (three clear days before the meeting, décret art. 9 bis); null when no valid date.
export function mailInDeadline(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const meeting = new Date(Date.UTC(y, mo - 1, d));
  if (meeting.getUTCFullYear() !== y || meeting.getUTCMonth() !== mo - 1 || meeting.getUTCDate() !== d) return null;
  return new Date(meeting.getTime() - 4 * 86400000).toISOString().slice(0, 10);
}

const kindById = (dossier) => new Map(dossier.resolutions.items.map((r) => [r.id, r.kind ?? null]));

// Item kind: frozen in the snapshot when notified, read from the working resolution otherwise.
function itemKind(item, kinds) {
  if (item.kind !== undefined) return item.kind;
  return kinds.get(item.id) ?? null;
}

// Rows of the mail-in form and of the intentions de vote.
// Struck: information points and AG bureau elections. The council resolution has one row per candidate.
// `kinds` (id -> kind) is only used when the items carry no kind themselves (working agenda).
export function voteRows(source, council, kinds = new Map()) {
  const rows = [];
  for (const item of source.agenda.items) {
    const kind = itemKind(item, kinds);
    const headings = item.headings ?? [];
    const struck = item.rule === 'information' || kind === 'bureau';
    const candidates = kind === 'council' ? (council?.candidates ?? []) : [];
    if (candidates.length === 0) {
      rows.push({ id: item.id, label: item.label, title: item.title, headings, struck });
    } else {
      candidates.forEach((c, i) => rows.push({
        id: item.id,
        candidateId: c.id,
        // One candidate keeps the item label; several get « 12 A », « 12 B »...
        label: candidates.length > 1 ? `${item.label} ${String.fromCharCode(65 + i)}` : item.label,
        title: `${item.title} – candidature de ${c.name}`,
        headings: i === 0 ? headings : [],
        struck,
      }));
    }
  }
  return rows;
}

// Annex tree: one line per item; a line starting with « - » is a sub-item of the previous line.
export function annexTree(text) {
  const tree = [];
  for (const line of lines(text)) {
    if (line.startsWith('-') && tree.length) tree[tree.length - 1].children.push(line.replace(/^-+\s*/, ''));
    else tree.push({ text: line.replace(/^-+\s*/, ''), children: [] });
  }
  return tree;
}

// Holders with no address while the default address is empty (the bundle still prints).
export function holdersWithoutAddress(dossier) {
  if (lines(dossier.building.defaultAddress).length) return [];
  return dossier.register.holders.filter((h) => lines(h.address).length === 0);
}

export function holderDocuments(dossier, holderId, source = liasseSource(dossier)) {
  const holder = dossier.register.holders.find((h) => h.id === holderId);
  if (!holder) return null;
  const defaultLines = lines(dossier.building.defaultAddress);
  const own = lines(holder.address);
  const shares = dossier.register.keys
    .filter((k) => holder.weights[k] > 0)
    .map((key) => ({ key, weight: holder.weights[key], total: dossier.register.holders.reduce((s, h) => s + h.weights[key], 0) }));
  const h = source.agenda.header;
  const s = dossier.syndic;
  const syndicAddress = lines(s.address);
  const suffix = s.volunteer ? 'syndic bénévole' : 'syndic';
  return {
    draft: source.draft,
    holder: { id: holder.id, name: holder.name, formalName: holder.mailName || holder.name, grammaticalForm: holder.grammaticalForm ?? 'singular' },
    recipient: [holder.mailName || holder.name, ...(own.length ? own : defaultLines)],
    lots: [...holder.lots],
    shares,
    // Building as notified (address falls back to the default postal address); one entry per line.
    building: { name: h.buildingName ?? '', address: lines(h.buildingAddress).length ? lines(h.buildingAddress) : defaultLines },
    meeting: { date: h.date, openingTime: h.openingTime, place: h.place, host: h.host, type: h.meetingType ?? 'ordinaire', accountingYear: h.accountingYear },
    letterDate: source.agenda.notified?.notifiedAt ?? null,
    syndic: { name: s.name, email: s.email, address: syndicAddress.length ? syndicAddress : defaultLines, sentFrom: s.sentFrom, volunteer: s.volunteer },
    signature: s.name ? `${s.name}, ${suffix}` : suffix,
    sender: ['Syndicat des copropriétaires', dossier.building.name, ...defaultLines].filter((l) => l !== ''),
    mailInDeadline: mailInDeadline(h.date),
    annexes: annexTree(dossier.meeting.annexes),
    consultationText: dossier.meeting.consultationText ?? '',
    voteRows: voteRows(source, dossier.council, kindById(dossier)),
  };
}
