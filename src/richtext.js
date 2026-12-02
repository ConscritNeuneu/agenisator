// Pure text parser: plain text, line breaks and simple pipe tables. No DOM.
// Output is data only; the UI must render it with textContent.

function splitRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|')) s = s.slice(0, -1);
  return s.split('|').map((c) => c.trim());
}

const isPipeLine = (l) => l.trim().startsWith('|');
const isSeparatorCell = (c) => /^:?-+:?$/.test(c);

function tryTable(lines) {
  if (lines.length < 2 || !lines.every(isPipeLine)) return null;
  const header = splitRow(lines[0]);
  const sep = splitRow(lines[1]);
  if (sep.length !== header.length || !sep.every(isSeparatorCell)) return null;
  const rows = lines.slice(2).map(splitRow);
  if (!rows.every((r) => r.length === header.length)) return null;
  return { type: 'table', header, rows };
}

// Group of consecutive non-blank lines -> paragraph and table blocks.
function parseGroup(lines) {
  const blocks = [];
  let i = 0;
  let para = [];
  const flush = () => {
    if (para.length) blocks.push({ type: 'paragraph', lines: para });
    para = [];
  };
  while (i < lines.length) {
    if (isPipeLine(lines[i])) {
      let j = i;
      while (j < lines.length && isPipeLine(lines[j])) j++;
      const table = tryTable(lines.slice(i, j));
      if (table) {
        flush();
        blocks.push(table);
      } else {
        para.push(...lines.slice(i, j));
      }
      i = j;
    } else {
      para.push(lines[i]);
      i++;
    }
  }
  flush();
  return blocks;
}

export function parseText(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let group = [];
  const flush = () => {
    if (group.length) blocks.push(...parseGroup(group));
    group = [];
  };
  for (const l of lines) {
    if (l.trim() === '') flush();
    else group.push(l);
  }
  flush();
  return blocks;
}
