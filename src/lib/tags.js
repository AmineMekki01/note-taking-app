// Fixed tag palette: [palette key, the name screen readers say]. Every key has a light and a dark value in src/theme.js.
const TAG_COLOURS = [['softGreen', 'Green'], ['tagWork', 'Blue'], ['tagIdeas', 'Pink'], ['tagLearning', 'Yellow'], ['tagOrange', 'Orange'], ['tagPurple', 'Purple'], ['tagTeal', 'Teal'], ['tagGrey', 'Grey']];
const colourName = key => (TAG_COLOURS.find(([k]) => k === key) ?? TAG_COLOURS[0])[1];
// The first palette colour no tag uses yet; Green once all are taken.
const nextColour = tags => (TAG_COLOURS.find(([key]) => !tags.some(t => t.color === key)) ?? TAG_COLOURS[0])[0];
// null when the trimmed name is fine. selfId is the tag being renamed, so it may keep its name or change only its case.
const tagNameError = (name, tags, selfId) => {
  const trimmed = name.trim();
  if (!trimmed) return 'Give the tag a name.';
  const same = tags.find(t => t.id !== selfId && t.name.trim().toLowerCase() === trimmed.toLowerCase());
  return same ? `You already have a tag called "${same.name}".` : null;
};
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const noteCount = n => n ? plural(n, 'note', 'notes') : 'No notes';

export { TAG_COLOURS, colourName, nextColour, tagNameError, plural, noteCount };
