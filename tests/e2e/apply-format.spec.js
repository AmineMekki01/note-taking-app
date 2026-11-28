// Page-less: applyFormat() from src/lib/markdown.js.
const { test, expect } = require('@playwright/test');
const { applyFormat } = require('../../src/lib/markdown');

const sel = (start, end = start) => ({ start, end });
// Applies a kind to text where [ and ] mark the selection, returns the result with the new selection marked the same way.
const fmt = (marked, kind) => {
  const start = marked.indexOf('['), end = marked.indexOf(']') - 1;
  const { text, selection } = applyFormat(marked.replace('[', '').replace(']', ''), sel(start, end), kind);
  return text.slice(0, selection.start) + '[' + text.slice(selection.start, selection.end) + ']' + text.slice(selection.end);
};

test('bold: empty selection, word, toggle off from outside and inside', () => {
  expect(fmt('[]', 'bold')).toBe('**[]**');
  expect(fmt('buy []', 'bold')).toBe('buy **[]**');
  expect(fmt('buy [milk] now', 'bold')).toBe('buy **[milk]** now');
  expect(fmt('buy **[milk]** now', 'bold')).toBe('buy [milk] now');
  expect(fmt('buy [**milk**] now', 'bold')).toBe('buy [milk] now');
  expect(fmt('**[]**', 'bold')).toBe('[]');
});

test('italic: empty selection, word, toggle off, and next to bold', () => {
  expect(fmt('[]', 'italic')).toBe('*[]*');
  expect(fmt('[milk]', 'italic')).toBe('*[milk]*');
  expect(fmt('*[milk]*', 'italic')).toBe('[milk]');
  expect(fmt('[*milk*]', 'italic')).toBe('[milk]');
  expect(fmt('**[milk]**', 'italic')).toBe('***[milk]***');
  expect(fmt('***[milk]***', 'italic')).toBe('**[milk]**');
  expect(fmt('***[milk]***', 'bold')).toBe('*[milk]*');
});

test('heading: current line, each touched line, toggle off ## too', () => {
  expect(fmt('[]', 'heading')).toBe('# []');
  expect(fmt('one\ntw[]o\nthree', 'heading')).toBe('one\n# tw[]o\nthree');
  expect(fmt('[one\ntwo]', 'heading')).toBe('# [one\n# two]');
  expect(fmt('# [Trip]', 'heading')).toBe('[Trip]');
  expect(fmt('## Pa[]cking', 'heading')).toBe('Pa[]cking');
  expect(fmt('[# one\ntwo]', 'heading')).toBe('[one\n# two]');
  // A caret in the removed prefix lands at the line start.
  expect(fmt('#[] one', 'heading')).toBe('[]one');
});

test('bullet: empty line, one line, several lines, replaces numbers, toggle off', () => {
  expect(fmt('[]', 'bullet')).toBe('- []');
  expect(fmt('first\n[]', 'bullet')).toBe('first\n- []');
  expect(fmt('[milk]', 'bullet')).toBe('- [milk]');
  expect(fmt('[milk\n\neggs]', 'bullet')).toBe('- [milk\n\n- eggs]');
  expect(fmt('[1. milk\neggs]', 'bullet')).toBe('- [milk\n- eggs]');
  expect(fmt('[- milk\n* eggs]', 'bullet')).toBe('[milk\neggs]');
  expect(fmt('- mi[]lk', 'bullet')).toBe('mi[]lk');
  // A selection ending at a line break leaves the next line alone.
  expect(fmt('[milk\n]eggs', 'bullet')).toBe('- [milk\n]eggs');
  expect(fmt('\n[a]', 'bullet')).toBe('\n- [a]');
});

test('numbered: numbers in order, replaces bullets, toggle off', () => {
  expect(fmt('[]', 'numbered')).toBe('1. []');
  expect(fmt('[milk\neggs\n\nbread]', 'numbered')).toBe('1. [milk\n2. eggs\n\n3. bread]');
  expect(fmt('[- milk\neggs]', 'numbered')).toBe('1. [milk\n2. eggs]');
  expect(fmt('[1. milk\n2. eggs]', 'numbered')).toBe('[milk\neggs]');
  expect(fmt('1. mi[]lk', 'numbered')).toBe('mi[]lk');
});

test('link: wraps the selection or inserts a label, with https:// selected', () => {
  expect(fmt('see [docs] now', 'link')).toBe('see [docs]([https://]) now');
  expect(fmt('[]', 'link')).toBe('[link]([https://])');
  expect(applyFormat('see docs', sel(4, 8), 'link')).toEqual({ text: 'see [docs](https://)', selection: sel(11, 19) });
});
