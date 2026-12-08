import { toPlainText } from './markdown';

const newestFirst = (a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0);
const byTitle = (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'accent', numeric: true }); // 'accent' = ignore case only; numeric = 2 before 10
// Key order is the order the sort picker lists them.
const SORTS = {
  'Newest': newestFirst,
  'Oldest': (a, b) => newestFirst(b, a),
  'Title A–Z': (a, b) => byTitle(a, b) || newestFirst(a, b),
  'Title Z–A': (a, b) => byTitle(b, a) || newestFirst(a, b),
  'Pinned': (a, b) => Number(b.pinned) - Number(a.pinned) || newestFirst(a, b),
};
const SORT_NAMES = Object.keys(SORTS);
// color is a palette key, so a tag follows the theme like the old dot colours did.
const BUILT_IN_TAGS = [
  { id: 'personal', name: 'Personal', color: 'softGreen' },
  { id: 'work', name: 'Work', color: 'tagWork' },
  { id: 'ideas', name: 'Ideas', color: 'tagIdeas' },
  { id: 'learning', name: 'Learning', color: 'tagLearning' },
];
const STARTER = [
  { id: '1', title: 'Ideas for the weekend', body: 'Try the new farmers market, then take the long way home through the park.', tagId: 'personal', updatedAtMs: Date.now(), pinned: true, archived: false, reminder: 'Later today' },
  { id: '2', title: 'Project Atlas kickoff', body: 'Keep the first milestone small. We need a shared definition of done before Friday.', tagId: 'work', updatedAtMs: Date.now() - 86400000, pinned: false, archived: false, reminder: 'Tomorrow morning' },
  { id: '3', title: 'Books I want to remember', body: 'Four Thousand Weeks — Oliver Burkeman. The Art of Stillness — Pico Iyer.', tagId: 'learning', updatedAtMs: Date.now() - 172800000, pinned: false, archived: false, reminder: 'No reminder' },
];

const formatWhen = ms => {
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / 864e5);
  const d = new Date(ms);
  if (days <= 0) return `Today · ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  return days === 1 ? 'Yesterday' : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
};

// Stored remindAt is untrusted: anything but a finite number means no picked time (a legacy label-only note).
const remindAtOf = note => Number.isFinite(note?.remindAt) ? note.remindAt : null;
// 'Today, 14:30' / 'Tomorrow, 09:00' / 'Tue 1 Dec, 14:30', with the year when it isn't this year.
const formatReminder = (ms, now = Date.now()) => {
  const d = new Date(ms);
  const days = Math.round((new Date(ms).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 864e5);
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (days === 0) return `Today, ${time}`;
  if (days === 1) return `Tomorrow, ${time}`;
  const year = d.getFullYear() === new Date(now).getFullYear() ? '' : ` ${d.getFullYear()}`;
  return `${d.toLocaleDateString([], { weekday: 'short' })} ${d.getDate()} ${d.toLocaleDateString([], { month: 'short' })}${year}, ${time}`;
};

const timestampNow = previous => Math.max(Date.now(), (previous ?? 0) + 1);
let idCounter = 0;
const newId = () => `${Date.now().toString(36)}-${idCounter++}-${Math.random().toString(36).slice(2, 8)}`;

// Stored items are untrusted: keep only objects with a string text.
const cleanItems = items => (Array.isArray(items) ? items : []).filter(item => typeof item?.text === 'string').map(item => ({ id: item.id ?? newId(), text: item.text, done: Boolean(item.done) }));

function countWords(text) { const n = text.trim() ? text.trim().split(/\s+/).length : 0; return `${n} ${n === 1 ? 'word' : 'words'}`; }
// 200 words a minute, at least 1 min; same split as countWords.
function readingTime(text) { const n = text.trim() ? text.trim().split(/\s+/).length : 0; return `${Math.max(1, Math.ceil(n / 200))} min read`; }
// Code points, so an emoji counts as 1; spaces and newlines count.
function countChars(text) { const n = [...text].length; return `${n} ${n === 1 ? 'character' : 'characters'}`; }
// Blank (or whitespace-only) lines separate paragraphs; single newlines don't.
function countParagraphs(text) { const n = text.split(/\n\s*\n/).filter(chunk => chunk.trim()).length; return `${n} ${n === 1 ? 'paragraph' : 'paragraphs'}`; }
/* a run of . ! ? ends one sentence only before whitespace or the end, so '3.14' doesn't split; trailing unpunctuated text counts. shortcut: 'e.g. this' counts 2, add an abbreviation list if users complain */
function countSentences(text) { const n = text.split(/[.!?]+(?=\s|$)/).filter(s => /[\p{L}\p{N}]/u.test(s)).length; return `${n} ${n === 1 ? 'sentence' : 'sentences'}`; }
function countLines(text) { const n = text.trim() ? text.split('\n').length : 0; return `${n} ${n === 1 ? 'line' : 'lines'}`; }
// First non-empty plain line; over 40 chars it is cut at the last space within 40 (hard cut if none), no '…' since it gets stored.
const suggestTitle = body => { const line = toPlainText(body).split('\n').map(l => l.trim()).find(Boolean) ?? ''; if (line.length <= 40) return line; const cut = line.slice(0, 41).lastIndexOf(' '); return (cut > 0 ? line.slice(0, cut) : line.slice(0, 40)).trimEnd(); };
const deriveTitle = (title, body, items) => title.trim() || suggestTitle(body) || (items[0]?.text.trim().slice(0, 40) ?? '');

// Plain text for the clipboard: checklist stays in stored order, empty parts and blank items drop out.
const noteText = ({ title, body, items }) => [title.trim(), body.trim(), items.filter(item => item.text.trim()).map(item => `- [${item.done ? 'x' : ' '}] ${item.text}`).join('\n')].filter(Boolean).join('\n\n').trim();

// Single place that builds a note from a draft: used by the editor save and Today quick add.
const buildNote = (draft, base) => { const items = (draft.items ?? []).filter(item => item.text.trim()); return { ...(base ? {} : { pinned: false, archived: false }), ...draft, items, photos: draft.photos ?? [], id: base?.id ?? newId(), title: deriveTitle(draft.title, draft.body, items), body: draft.body.trim(), updatedAtMs: timestampNow(base?.updatedAtMs) }; };

// Trash: deletedAtMs marks a note as trashed; after TRASH_DAYS it is purged on load.
const TRASH_DAYS = 30;
const isExpired = (note, now) => note.deletedAtMs != null && now - note.deletedAtMs > TRASH_DAYS * 864e5;
// Whole calendar days (device local time) between a trash time and now: 'Deleted today' / 'yesterday' / 'N days ago'.
const deletedAgo = (ms, now = Date.now()) => { const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / 864e5); return days <= 0 ? 'Deleted today' : days === 1 ? 'Deleted yesterday' : `Deleted ${days} days ago`; };

export { TRASH_DAYS, isExpired, deletedAgo, SORTS, SORT_NAMES, BUILT_IN_TAGS, STARTER, newestFirst, byTitle, formatWhen, remindAtOf, formatReminder, timestampNow, newId, cleanItems, countWords, readingTime, countChars, countParagraphs, countSentences, countLines, suggestTitle, deriveTitle, noteText, buildNote };
