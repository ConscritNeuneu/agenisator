// Only one print preview (agenda, procès-verbal, liasse or notification letters) is open at a time.
// The open one is named in body[data-print-preview]; print.css prints only that one.
const CONTAINERS = { agenda: 'agenda-preview', pv: 'pv-preview', liasse: 'liasse-preview', notification: 'notification-preview' };

// document.title is the running title while a preview is open; the original is restored on close.
let originalTitle = null;
export function setPreviewTitle(title) {
  if (originalTitle === null) originalTitle = document.title;
  document.title = title;
}

export function setPrintPreview(kind, open) {
  for (const [k, id] of Object.entries(CONTAINERS)) {
    const el = document.getElementById(id);
    if (el) el.hidden = !(open && k === kind);
  }
  if (open) {
    document.body.dataset.printPreview = kind;
    document.getElementById(CONTAINERS[kind])?.scrollIntoView?.({ block: 'start' });
  } else if (document.body.dataset.printPreview === kind) {
    delete document.body.dataset.printPreview;
    if (originalTitle !== null) { document.title = originalTitle; originalTitle = null; }
  }
}
