import { NOTE_LINK } from './markdown';

// [[Title]] links match a title trimmed and ignoring case, exactly; only active notes count and a note never matches itself.
// shortcut: links point to a title, not an id, so renaming a note doesn't rewrite links to it; store ids if renames must follow.
const key = title => (title ?? '').trim().toLowerCase();
const candidates = (notes, self) => notes.filter(n => !n.archived && n.id !== self?.id);
const newest = (a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0);

// The note [[title]] opens from inside `self`: the most recently updated match, or null.
const resolve = (title, notes, self) => {
  const k = key(title);
  return k ? candidates(notes, self).filter(n => key(n.title) === k).sort(newest)[0] ?? null : null;
};

// Notes whose saved body links to this note's title, newest first.
const backlinks = (note, notes) => {
  const k = key(note?.title);
  if (!k) return [];
  return candidates(notes, note).filter(n => [...(n.body ?? '').matchAll(NOTE_LINK)].some(m => key(m[1]) === k)).sort(newest);
};

export { resolve, backlinks };
