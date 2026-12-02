// Minimal CSV reader/writer (semicolon by default). Pure, no DOM.
// parseCsv returns { ok, records } or { ok:false, error } for malformed quoting.
export function parseCsv(text, sep = ';') {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const records = [];
  let rec = [];
  let cell = '';
  let i = 0;
  const n = text.length;
  let atCellStart = true;
  const endRecord = () => { rec.push(cell); records.push(rec); rec = []; cell = ''; atCellStart = true; };
  while (i < n) {
    const c = text[i];
    if (c === '"' && atCellStart) {
      i++;
      let closed = false;
      while (i < n) {
        if (text[i] === '"') {
          if (text[i + 1] === '"') { cell += '"'; i += 2; continue; }
          i++; closed = true; break;
        }
        cell += text[i++];
      }
      if (!closed) return { ok: false, error: `Guillemet non fermé dans l'enregistrement ${records.length + 1}.` };
      const next = text[i];
      if (i < n && next !== sep && next !== '\n' && next !== '\r') {
        return { ok: false, error: `Texte inattendu après un guillemet fermant dans l'enregistrement ${records.length + 1}.` };
      }
      atCellStart = false;
    } else if (c === sep) {
      rec.push(cell); cell = ''; atCellStart = true; i++;
    } else if (c === '\r' || c === '\n') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      i++;
      endRecord();
    } else {
      cell += c; atCellStart = false; i++;
    }
  }
  if (cell !== '' || rec.length > 0 || !atCellStart) endRecord();
  return { ok: true, records };
}

// Every cell is quoted; records end with CRLF; a BOM helps spreadsheet software.
export function formatCsv(records, sep = ';') {
  const q = (s) => '"' + String(s).replaceAll('"', '""') + '"';
  return '﻿' + records.map((r) => r.map(q).join(sep) + '\r\n').join('');
}
