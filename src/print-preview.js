// Only one print preview (agenda or procès-verbal) is open at a time.
// The open one is named in body[data-print-preview]; print.css prints only that one.
const CONTAINERS = { agenda: 'agenda-preview', pv: 'pv-preview' };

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
  }
}
