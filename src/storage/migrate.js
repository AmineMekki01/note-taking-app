import { cleanItems } from '../lib/notes';

const CURRENT_VERSION = 1;

// STEPS[v] brings { notes, prefs } to version v's shape. migrate() runs every step from the stored
// version up, the stored version's own step included, so each step must be safe on data already in its shape.
// notes / prefs may be null (key missing or unreadable); a step leaves null as null.
const STEPS = {
  1: ({ notes, prefs }) => ({
    notes: notes && notes.map((note, index) => ({ ...note, items: cleanItems(note.items), updatedAtMs: Number.isFinite(note.updatedAtMs) ? note.updatedAtMs : Date.now() - index })),
    prefs,
  }),
};

// version is the stored schema version, 1 to CURRENT_VERSION; loadAll rejects anything else.
const migrate = ({ notes, prefs, version }) => {
  let data = { notes, prefs };
  for (let v = version; v <= CURRENT_VERSION; v++) data = STEPS[v](data);
  return { ...data, version: CURRENT_VERSION };
};

export { CURRENT_VERSION, migrate };
