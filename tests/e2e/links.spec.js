// Page-less: [[Title]] parsing in src/lib/markdown.js and resolve() / backlinks() in src/lib/links.js.
const { test, expect } = require('@playwright/test');
const { parse, toPlainText } = require('../../src/lib/markdown');
const { resolve, backlinks } = require('../../src/lib/links');

const note = (id, title, body = '', extra = {}) => ({ id, title, body, updatedAtMs: Number(id), archived: false, ...extra });

test('[[Title]] next to bold, links, bare URLs, lists and headings', () => {
  expect(parse('**see [[Atlas]]** and [x](https://x.y) or https://a.b')[0].spans).toEqual([
    { text: 'see ', bold: true }, { text: 'Atlas', bold: true, noteLink: true }, { text: ' and ' },
    { text: 'x', url: 'https://x.y' }, { text: ' or ' }, { text: 'https://a.b', url: 'https://a.b' },
  ]);
  expect(parse('- [[ One ]] then [[Two]]\n# [[Head]]')).toEqual([
    { type: 'bullet', items: [[{ text: 'One', noteLink: true }, { text: ' then ' }, { text: 'Two', noteLink: true }]] },
    { type: 'heading', level: 1, spans: [{ text: 'Head', noteLink: true }] },
  ]);
  expect(toPlainText('see [[ Atlas ]], *[[Book]]*\n- [[Sam]]')).toBe('see Atlas, Book\nSam');
});

test('empty, blank and unclosed [[...]] stay literal', () => {
  for (const s of ['[[]]', '[[   ]]', '[[Atlas', 'Atlas]]', '[[a\nb]]']) {
    expect(toPlainText(s)).toBe(s);
    expect(parse(s).flatMap(b => b.spans ?? []).some(sp => sp.noteLink)).toBe(false);
  }
});

test('resolve: trimmed, case-insensitive, exact only, newest wins, archived and self excluded', () => {
  const notes = [note('1', 'Project Atlas kickoff'), note('2', '  atlas '), note('3', 'ATLAS'), note('4', 'Atlas', '', { archived: true }), note('9', 'Atlas')];
  expect(resolve(' Atlas ', notes, null).id).toBe('9');
  expect(resolve('Atlas', notes, notes[4]).id).toBe('3');
  expect(resolve('Atlas', [notes[0]], null)).toBeNull();
  expect(resolve('Atlas', [notes[3]], null)).toBeNull();
  expect(resolve('Atlas', [notes[4]], notes[4])).toBeNull();
});

test('backlinks: saved bodies that link to the title, newest first', () => {
  const atlas = note('1', ' Atlas ', 'self [[Atlas]]');
  const notes = [atlas,
    note('2', 'A', 'see [[atlas]]'), note('5', 'B', '- **[[ ATLAS ]]**'), note('3', 'C', 'Project [[Atlas kickoff]] and Atlas'),
    note('4', 'D', '[[Atlas]]', { archived: true }), note('6', '', 'untitled [[Atlas]]')];
  expect(backlinks(atlas, notes).map(n => n.id)).toEqual(['6', '5', '2']);
  expect(backlinks(note('7', '  ', '[[]]'), [...notes, note('8', 'E', '[[ ]]')])).toEqual([]);
  expect(backlinks(note('9', 'Nobody'), notes)).toEqual([]);
});
