import { BUILT_IN_TAGS, cleanItems, newId } from '../lib/notes';

const CURRENT_VERSION = 4;

// STEPS[v] brings { notes, prefs, tags } to version v's shape. migrate() runs every step from the stored
// version up, the stored version's own step included, so each step must be safe on data already in its shape
// (from, the stored version, lets a step that can't be skip data already at its version).
// notes / prefs / tags may be null (key missing or unreadable); a step leaves null as null. A step returns only what it changes.
const STEPS = {
  1: ({ notes, prefs }) => ({
    notes: notes && notes.map((note, index) => ({ ...note, items: cleanItems(note.items), updatedAtMs: Number.isFinite(note.updatedAtMs) ? note.updatedAtMs : Date.now() - index })),
    prefs,
  }),
  // Builds before 2 always saved theme 'Light' by default, so it means "no choice": follow the system.
  // From 2 on, 'Light' is a real choice and must stay.
  2: ({ notes, prefs }, from) => ({ notes, prefs: prefs && from < 2 && prefs.theme === 'Light' ? { ...prefs, theme: 'System' } : prefs }),
  // Tags become data: note.tag (a name) becomes note.tagId, and a name that isn't a tag yet gets its own.
  // No tags stored means the built-ins; a note that already has tagId is left alone; no name means no tag (null).
  3: ({ notes, tags }) => {
    const list = [...(tags ?? BUILT_IN_TAGS)];
    const idFor = name => {
      if (typeof name !== 'string' || !name) return null;
      let tag = list.find(t => t.name === name);
      if (!tag) list.push(tag = { id: newId(), name, color: 'softGreen' });
      return tag.id;
    };
    return { notes: notes && notes.map(note => { if ('tagId' in note) return note; const { tag, ...rest } = note; return { ...rest, tagId: idFor(tag) }; }), tags: list };
  },
  // Notes get photos [{ id, uri, width, height }]; stored entries are untrusted, so keep only ones with a string id and uri.
  4: ({ notes }) => ({ notes: notes && notes.map(note => ({ ...note, photos: (Array.isArray(note.photos) ? note.photos : []).filter(p => typeof p?.id === 'string' && typeof p.uri === 'string') })) }),
};

// version is the stored schema version, 1 to CURRENT_VERSION; loadAll rejects anything else.
const migrate = ({ notes, prefs, tags = null, version }) => {
  let data = { notes, prefs, tags };
  for (let v = version; v <= CURRENT_VERSION; v++) data = { ...data, ...STEPS[v](data, version) };
  return { ...data, version: CURRENT_VERSION };
};

export { CURRENT_VERSION, migrate };
