// A small Markdown subset: # to ### headings, - / * bullets, 1. lists, **bold**, *italic* / _italic_, [text](url), bare http(s) URLs and [[Note title]].
// Anything else (####, code, ~~, >) and unclosed markers stay literal text, so plain notes come back unchanged.
// Spans are flat: { text, bold?, italic?, url?, noteLink? }; nested bold+italic sets both flags. A noteLink span's text is the trimmed title.

const HEADING = /^(#{1,3})(?:[ \t]+(.*))?$/;
const BULLET = /^[ \t]*[-*][ \t]+(.*)$/;
const NUMBERED = /^([ \t]*\d+\.[ \t]+)(.*)$/;
// [[Title]] on one line; blank ones like [[ ]] stay literal.
const NOTE_LINK = /\[\[([^[\]\n]*\S[^[\]\n]*)\]\]/g;

// Control characters mark links and emphasis while the regexes run.
// shortcut: a note that itself contains \u0001–\u0005 may lose those characters; fine for typed notes, revisit if bodies come from imports.
const BOLD_ON = '\u0001', BOLD_OFF = '\u0002', IT_ON = '\u0003', IT_OFF = '\u0004', LINK = '\u0005';

function inline(text) {
  const links = [];
  const hold = (t, url, noteLink) => `${LINK}${links.push({ t, url, noteLink }) - 1}${LINK}`;
  const marked = text
    .replace(NOTE_LINK, (_, t) => hold(t.trim(), undefined, true))
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, url) => hold(t, url))
    .replace(/https?:\/\/[^\s<>\u0005]*[^\s<>.,;:!?'")\]\u0005]/g, url => hold(url, url))
    // Openers need a non-space after them and closers a non-space before them, so `2 * 3 * 4` stays.
    .replace(/\*\*(\S(?:.*?\S)??)\*\*/g, `${BOLD_ON}$1${BOLD_OFF}`)
    .replace(/(^|[^*])\*([^\s*](?:.*?[^\s*])??)\*(?!\*)/g, `$1${IT_ON}$2${IT_OFF}`)
    // `_` only at word edges, so snake_case_name stays.
    .replace(/(^|\W)_([^\s_](?:.*?[^\s_])??)_(?!\w)/g, `$1${IT_ON}$2${IT_OFF}`);
  const spans = [];
  let bold = false, italic = false;
  const push = (t, url, noteLink) => {
    const last = spans[spans.length - 1];
    if (!url && !noteLink && last && !last.url && !last.noteLink && !!last.bold === bold && !!last.italic === italic) last.text += t;
    else spans.push({ text: t, ...(bold && { bold }), ...(italic && { italic }), ...(url && { url }), ...(noteLink && { noteLink }) });
  };
  marked.split(/(\u0005\d+\u0005|[\u0001-\u0004])/).forEach(part => {
    if (part === BOLD_ON || part === BOLD_OFF) bold = part === BOLD_ON;
    else if (part === IT_ON || part === IT_OFF) italic = part === IT_ON;
    else if (part[0] === LINK) { const { t, url, noteLink } = links[part.slice(1, -1)]; push(t, url, noteLink); }
    else if (part) push(part);
  });
  return spans;
}

const plain = spans => spans.map(s => s.text).join('');

function parse(md) {
  const blocks = [];
  let open = null; // the paragraph or list that the next line can join
  for (const line of md.split('\n')) {
    let m;
    if (!line.trim()) { open = null; continue; }
    if ((m = line.match(HEADING))) { blocks.push({ type: 'heading', level: m[1].length, spans: inline(m[2] ?? '') }); open = null; continue; }
    const list = (m = line.match(BULLET)) ? ['bullet', m[1]] : (m = line.match(NUMBERED)) ? ['numbered', m[2]] : null;
    if (list) {
      if (open?.type !== list[0]) blocks.push(open = { type: list[0], items: [] });
      open.items.push(inline(list[1]));
    } else if (open?.type === 'paragraph') open.spans.push({ text: '\n' }, ...inline(line));
    else blocks.push(open = { type: 'paragraph', spans: inline(line) });
  }
  return blocks;
}

// One output line per input line: strips heading and bullet markers and inline syntax, keeps `1. ` numbers and bare URLs.
const toPlainText = md => md.split('\n').map(line => {
  let m;
  if ((m = line.match(HEADING))) return plain(inline(m[2] ?? ''));
  if ((m = line.match(BULLET))) return plain(inline(m[1]));
  if ((m = line.match(NUMBERED))) return m[1] + plain(inline(m[2]));
  return plain(inline(line));
}).join('\n');

// Toolbar edits: applyFormat(text, { start, end }, kind) → { text, selection }, kind is heading | bold | italic | bullet | numbered | link.
const HEAD_PREFIX = /^#{1,3} /, LIST_PREFIX = /^(?:[-*]|\d+\.) /, KIND_PREFIX = { bullet: /^[-*] /, numbered: /^\d+\. / };

// Runs of `*` count, so italic on **b** adds a third star and bold on ***b*** leaves *b*.
function wrap(text, start, end, kind) {
  const n = kind === 'bold' ? 2 : 1;
  const has = k => kind === 'bold' ? k >= 2 : k % 2 === 1;
  const stars = (i, step, stop) => { let k = 0; while (i !== stop && text[i] === '*') { k++; i += step; } return k; };
  const outside = Math.min(stars(start - 1, -1), stars(end, 1));
  const inside = Math.min(stars(start, 1, end), stars(end - 1, -1, start - 1), Math.floor((end - start) / 2));
  if (has(outside)) return { text: text.slice(0, start - n) + text.slice(start, end) + text.slice(end + n), selection: { start: start - n, end: end - n } };
  if (has(inside)) return { text: text.slice(0, start) + text.slice(start + n, end - n) + text.slice(end), selection: { start, end: end - 2 * n } };
  const m = '*'.repeat(n);
  return { text: text.slice(0, start) + m + text.slice(start, end) + m + text.slice(end), selection: { start: start + n, end: end + n } };
}

function prefixLines(text, start, end, kind) {
  const from = start ? text.lastIndexOf('\n', start - 1) + 1 : 0;
  // A selection ending right after a line break doesn't touch the next line.
  let to = text.indexOf('\n', end > start && text[end - 1] === '\n' ? end - 1 : end);
  if (to < 0) to = text.length;
  const lines = text.slice(from, to).split('\n');
  const hits = lines.map(l => kind === 'heading' || l !== '');
  if (!hits.some(Boolean)) hits.fill(true);
  const off = kind !== 'heading' && hits.every((h, i) => !h || KIND_PREFIX[kind].test(lines[i]));
  let count = 0;
  const edits = lines.map((l, i) => {
    if (!hits[i]) return { r: 0, a: '' };
    const old = l.match(kind === 'heading' ? HEAD_PREFIX : LIST_PREFIX)?.[0] ?? '';
    const a = kind === 'heading' ? (old ? '' : '# ') : off ? '' : kind === 'bullet' ? '- ' : `${++count}. `;
    return { r: old.length, a };
  });
  // Same characters stay selected; a position inside a removed prefix lands after the new one.
  const map = p => {
    let delta = 0, o = from;
    for (let i = 0; i < lines.length; i++) {
      const c = p - o;
      if (c <= lines[i].length) return p + delta - Math.min(c, edits[i].r) + edits[i].a.length;
      delta += edits[i].a.length - edits[i].r;
      o += lines[i].length + 1;
    }
    return p + delta;
  };
  const body = lines.map((l, i) => edits[i].a + l.slice(edits[i].r)).join('\n');
  return { text: text.slice(0, from) + body + text.slice(to), selection: { start: map(start), end: map(end) } };
}

function applyFormat(text, { start, end }, kind) {
  if (kind === 'bold' || kind === 'italic') return wrap(text, start, end, kind);
  if (kind !== 'link') return prefixLines(text, start, end, kind);
  // The renderer ignores [](), so an empty selection gets a label.
  const label = text.slice(start, end) || 'link';
  const url = start + label.length + 3;
  return { text: `${text.slice(0, start)}[${label}](https://)${text.slice(end)}`, selection: { start: url, end: url + 8 } };
}

export { parse, toPlainText, applyFormat, NOTE_LINK };
