// Firefox prints the page address in the page header. While printing, the address is shortened
// to "/" (file:/// for a local file) and restored afterwards, so reloads keep working.
export function installPrintUrl(win = window) {
  let original = null;
  win.addEventListener('beforeprint', () => {
    if (original !== null) return;
    original = win.location.href;
    win.history.replaceState(null, '', '/');
  });
  win.addEventListener('afterprint', () => {
    if (original === null) return;
    win.history.replaceState(null, '', original);
    original = null;
  });
}
