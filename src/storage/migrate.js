import { cleanItems } from '../lib/notes';

const CURRENT_VERSION = 2;

// STEPS[v] brings { notes, prefs } to version v's shape. migrate() runs every step from the stored
// version up, the stored version's own step included, so each step must be safe on data already in its shape
// (from, the stored version, lets a step that can't be skip data already at its version).
// notes / prefs may be null (key missing or unreadable); a step leaves null as null.
const STEPS = {
  1: ({ notes, prefs }) => ({
    notes: notes && notes.map((note, index) => ({ ...note, items: cleanItems(note.items), updatedAtMs: Number.isFinite(note.updatedAtMs) ? note.updatedAtMs : Date.now() - index })),
    prefs,
  }),
  // Builds before 2 always saved theme 'Light' by default, so it means "no choice": follow the system.
  // From 2 on, 'Light' is a real choice and must stay.
  2: ({ notes, prefs }, from) => ({ notes, prefs: prefs && from < 2 && prefs.theme === 'Light' ? { ...prefs, theme: 'System' } : prefs }),
};

// version is the stored schema version, 1 to CURRENT_VERSION; loadAll rejects anything else.
const migrate = ({ notes, prefs, version }) => {
  let data = { notes, prefs };
  for (let v = version; v <= CURRENT_VERSION; v++) data = STEPS[v](data, version);
  return { ...data, version: CURRENT_VERSION };
};

export { CURRENT_VERSION, migrate };
