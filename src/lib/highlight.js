// Search highlighting for cards. indexOf, not RegExp, so '(a' or '.*' are plain text.
// shortcut: assumes toLowerCase keeps string length (true except rare letters like 'İ'), upgrade if those show up in notes.

// [{text, match}] with non-overlapping, case-insensitive matches. Empty or whitespace query: one plain segment.
function segments(text, query) {
  if (!query.trim()) return [{ text, match: false }];
  const hay = text.toLowerCase(), q = query.toLowerCase(), out = [];
  let from = 0;
  for (let i = hay.indexOf(q); i !== -1; i = hay.indexOf(q, from)) {
    if (i > from) out.push({ text: text.slice(from, i), match: false });
    out.push({ text: text.slice(i, i + q.length), match: true });
    from = i + q.length;
  }
  if (from < text.length) out.push({ text: text.slice(from), match: false });
  return out;
}

// Body preview: unchanged if the first match is in the first 60 chars and 2 lines, else '…' + a snippet from ~25 chars before it.
function snippet(body, query) {
  const i = query.trim() ? body.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (i === -1 || (i < 60 && body.slice(0, i).split('\n').length <= 2)) return body;
  let start = Math.max(0, i - 25);
  while (start > 0 && !/\s/.test(body[start - 1])) start--;
  const text = body.slice(start).replace(/\s+/g, ' ').trimStart();
  return start > 0 ? `…${text}` : text;
}

export { segments, snippet };
