// Running title printed in the footer of agendas and minutes, and used as document.title.
// Pure: no DOM.
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

export function longDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  if (!m) return '';
  return `${Number(m[3]) === 1 ? '1er' : Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

// "Assemblée générale ordinaire 2025 (13 avril 2026)"; parts that are not known yet are left out.
export function defaultRunningTitle({ date, accountingYear, type } = {}) {
  const kind = type === 'ordinaire' || type === 'extraordinaire' ? ` ${type}` : '';
  const year = accountingYear === null || accountingYear === undefined ? '' : ` ${accountingYear}`;
  const when = longDate(date);
  return `Assemblée générale${kind}${year}${when ? ` (${when})` : ''}`;
}

// The typed title wins; an empty one means the computed default.
export function runningTitle(meeting) {
  const typed = typeof meeting?.runningTitle === 'string' ? meeting.runningTitle.trim() : '';
  return typed || defaultRunningTitle(meeting);
}
