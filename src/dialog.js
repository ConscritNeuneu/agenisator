// Small reusable modal dialog (native <dialog>, showModal). UI only, no business logic.
// createDialog({ id, className, onCancel, onClose }) -> { element, body, open, close, setTitle, isOpen }
//   onCancel(event): called on Escape; call event.preventDefault() to keep the dialog open.
//     By default Escape just closes the dialog (callers keep any draft themselves).
//   onClose(): called after the dialog closed, however it was closed.
export function createDialog({ id, className = '', onCancel = null, onClose = null } = {}) {
  const element = document.createElement('dialog');
  if (id) element.id = id;
  element.className = `app-dialog ${className}`.trim();
  const title = document.createElement('h2');
  title.className = 'app-dialog-title';
  const body = document.createElement('div');
  body.className = 'app-dialog-body';
  element.append(title, body);
  document.body.append(element);
  element.addEventListener('cancel', (ev) => { if (onCancel) onCancel(ev); });
  element.addEventListener('close', () => { if (onClose) onClose(); });
  return {
    element,
    body,
    setTitle(text) { title.textContent = text; },
    isOpen() { return element.open; },
    open(text) {
      if (text !== undefined) title.textContent = text;
      if (!element.open) element.showModal();
    },
    close() { if (element.open) element.close(); },
  };
}
