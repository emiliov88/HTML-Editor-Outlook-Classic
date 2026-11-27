// Source coordinates refer to the untouched editor, including conditional MSO
// branches. Raw-text elements and ordinary comments must not create fake nodes.
export function annotateSource(source, { textRanges = new Map(), marker = '' } = {}) {
  const nodes = new Map(); let output = '', previous = 0, counter = 0, line = 1, lineOffset = 0;
  const ranges = [...textRanges].sort((a,b) => a[1].from - b[1].from); let cursor = 0;
  const slice = (from,to) => {
    if (!marker) return source.slice(from,to);
    let result = '', offset = from;
    while (cursor < ranges.length && ranges[cursor][1].from <= to) {
      const [id, range] = ranges[cursor];
      if (range.from < from) { cursor++; continue; }
      if (range.to > to) break;
      result += source.slice(offset,range.from) + `<!--lab-${marker}-${id}-->` + source.slice(range.from,range.to) + `<!--/lab-${marker}-${id}-->`;
      offset = range.to; cursor++;
    }
    return result + source.slice(offset,to);
  };
  const tokens = /<!--\s*\[if\s+[^\]]+\]\s*>(?:\s*<!--\s*>)?|<!--\s*<!\s*\[endif\]\s*-->|<!\s*\[endif\]\s*(?:--\s*)?>|<!--[\s\S]*?-->|<([a-z][\w:.-]*)\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
  for (let match; (match = tokens.exec(source));) {
    if (!match[1]) continue;
    const id = String(++counter), tag = match[1].toLowerCase();
    const start = match.index, end = start + match[0].length;
    line += source.slice(lineOffset, start).split('\n').length - 1; lineOffset = start;
    nodes.set(id, { id, tag, start, end, line });
    // Remove any user-provided copy of our internal coordinate attribute.
    const opening = match[0].replace(/\s+([^\s"'<>\/=]+)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/g, (attribute, name) => name.toLowerCase() === 'data-lab-id' ? '' : attribute);
    output += slice(previous, start) + opening.replace(/\s*\/?>$/, ending => ` data-lab-id="${id}"${ending}`);
    previous = end;
    if (['script','style','textarea','title'].includes(tag)) {
      const closing = new RegExp(`</${tag}\\s*>`, 'gi'); closing.lastIndex = end;
      const found = closing.exec(source);
      tokens.lastIndex = found ? closing.lastIndex : source.length;
    }
  }
  return { html:output + slice(previous,source.length), nodes };
}

export function cssImageUrls(value) {
  return Array.from(String(value).matchAll(/url\(\s*(?:"([^"\n]*)"|'([^'\n]*)'|([^)]*?))\s*\)/gi), match => match[1] ?? match[2] ?? match[3] ?? '').filter(Boolean);
}

export function compareVersions(current, saved) {
  const a = current.split('\n'), b = saved.split('\n'); let first = 0, lastA = a.length, lastB = b.length;
  while (first < lastA && first < lastB && a[first] === b[first]) first++;
  while (lastA > first && lastB > first && a[lastA - 1] === b[lastB - 1]) { lastA--; lastB--; }
  return { equal:current === saved, line:first + 1, currentLines:lastA - first, savedLines:lastB - first };
}

export class SessionHistory {
  constructor(limit = 30, budget = 12 * 1024 * 1024) { this.entries = []; this.limit = limit; this.budget = budget; this.sequence = 0; }
  add(document, label = 'Versión automática', force = false) {
    if (!document.html && !this.entries.length) return undefined;
    const latest = this.entries.at(-1);
    if (!force && latest?.html === document.html && latest?.name === document.name) return latest;
    const entry = { ...document, id:++this.sequence, label, time:Date.now() };
    this.entries.push(entry);
    while (this.entries.length > 1 && (this.entries.length > this.limit || this.entries.reduce((size, item) => size + item.html.length * 2, 0) > this.budget)) this.entries.shift();
    return entry;
  }
}
