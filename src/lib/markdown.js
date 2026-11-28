// A small Markdown subset: # to ### headings, - / * bullets, 1. lists, **bold**, *italic* / _italic_, [text](url) and bare http(s) URLs.
// Anything else (####, code, ~~, >) and unclosed markers stay literal text, so plain notes come back unchanged.
// Spans are flat: { text, bold?, italic?, url? }; nested bold+italic sets both flags.

const HEADING = /^(#{1,3})(?:[ \t]+(.*))?$/;
const BULLET = /^[ \t]*[-*][ \t]+(.*)$/;
const NUMBERED = /^([ \t]*\d+\.[ \t]+)(.*)$/;

// Control characters mark links and emphasis while the regexes run.
// shortcut: a note that itself contains \u0001–\u0005 may lose those characters; fine for typed notes, revisit if bodies come from imports.
const BOLD_ON = '\u0001', BOLD_OFF = '\u0002', IT_ON = '\u0003', IT_OFF = '\u0004', LINK = '\u0005';

function inline(text) {
  const links = [];
  const hold = (t, url) => `${LINK}${links.push({ t, url }) - 1}${LINK}`;
  const marked = text
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, url) => hold(t, url))
    .replace(/https?:\/\/[^\s<>\u0005]*[^\s<>.,;:!?'")\]\u0005]/g, url => hold(url, url))
    // Openers need a non-space after them and closers a non-space before them, so `2 * 3 * 4` stays.
    .replace(/\*\*(\S(?:.*?\S)??)\*\*/g, `${BOLD_ON}$1${BOLD_OFF}`)
    .replace(/(^|[^*])\*([^\s*](?:.*?[^\s*])??)\*(?!\*)/g, `$1${IT_ON}$2${IT_OFF}`)
    // `_` only at word edges, so snake_case_name stays.
    .replace(/(^|\W)_([^\s_](?:.*?[^\s_])??)_(?!\w)/g, `$1${IT_ON}$2${IT_OFF}`);
  const spans = [];
  let bold = false, italic = false;
  const push = (t, url) => {
    const last = spans[spans.length - 1];
    if (!url && last && !last.url && !!last.bold === bold && !!last.italic === italic) last.text += t;
    else spans.push({ text: t, ...(bold && { bold }), ...(italic && { italic }), ...(url && { url }) });
  };
  marked.split(/(\u0005\d+\u0005|[\u0001-\u0004])/).forEach(part => {
    if (part === BOLD_ON || part === BOLD_OFF) bold = part === BOLD_ON;
    else if (part === IT_ON || part === IT_OFF) italic = part === IT_ON;
    else if (part[0] === LINK) { const { t, url } = links[part.slice(1, -1)]; push(t, url); }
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

export { parse, toPlainText };
