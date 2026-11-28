// Page-less: parse() and toPlainText() from src/lib/markdown.js.
const { test, expect } = require('@playwright/test');
const { parse, toPlainText } = require('../../src/lib/markdown');

test('headings 1–3; #### and # without a space stay literal', () => {
  expect(parse('# One\n## Two\n### Three')).toEqual([
    { type: 'heading', level: 1, spans: [{ text: 'One' }] },
    { type: 'heading', level: 2, spans: [{ text: 'Two' }] },
    { type: 'heading', level: 3, spans: [{ text: 'Three' }] },
  ]);
  expect(toPlainText('# One\n## Two\n### Three')).toBe('One\nTwo\nThree');
  expect(toPlainText('#### Four\n#hashtag')).toBe('#### Four\n#hashtag');
});

test('bold, italic with * and _, and nested bold+italic', () => {
  expect(parse('**b** *i* _u_')[0].spans).toEqual([{ text: 'b', bold: true }, { text: ' ' }, { text: 'i', italic: true }, { text: ' ' }, { text: 'u', italic: true }]);
  expect(parse('***both***')[0].spans).toEqual([{ text: 'both', bold: true, italic: true }]);
  expect(parse('**bold *it***')[0].spans).toEqual([{ text: 'bold ', bold: true }, { text: 'it', bold: true, italic: true }]);
  expect(parse('*it **b***')[0].spans).toEqual([{ text: 'it ', italic: true }, { text: 'b', bold: true, italic: true }]);
  expect(toPlainText('**Buy** milk, *soon*, _please_ and ***now***')).toBe('Buy milk, soon, please and now');
});

test('single-character spans close at the nearest marker', () => {
  expect(parse('**a** and **b**')[0].spans).toEqual([{ text: 'a', bold: true }, { text: ' and ' }, { text: 'b', bold: true }]);
  expect(parse('*1* and *2*')[0].spans).toEqual([{ text: '1', italic: true }, { text: ' and ' }, { text: '2', italic: true }]);
  expect(parse('_a_ and _b_')[0].spans).toEqual([{ text: 'a', italic: true }, { text: ' and ' }, { text: 'b', italic: true }]);
});

test('- and * bullets, and 1. lists keep their numbers in plain text', () => {
  expect(parse('- a\n* b\n1. c\n2. d')).toEqual([
    { type: 'bullet', items: [[{ text: 'a' }], [{ text: 'b' }]] },
    { type: 'numbered', items: [[{ text: 'c' }], [{ text: 'd' }]] },
  ]);
  expect(toPlainText('- a\n* **b**\n1. eggs\n2. milk')).toBe('a\nb\n1. eggs\n2. milk');
});

test('links and bare URLs', () => {
  expect(parse('[shop](https://x.y) or https://a.b/c_d.')[0].spans).toEqual([
    { text: 'shop', url: 'https://x.y' }, { text: ' or ' }, { text: 'https://a.b/c_d', url: 'https://a.b/c_d' }, { text: '.' },
  ]);
  expect(toPlainText('[shop](https://x.y) or https://a.b/*c*_d_.')).toBe('shop or https://a.b/*c*_d_.');
});

test('unclosed or spaced markers and snake_case stay literal', () => {
  for (const s of ['a **b', '**unclosed', '*open', '2 * 3 * 4', 'snake_case_name', '** spaced **', '~~gone~~ `code` > quote'])
    expect(toPlainText(s)).toBe(s);
  expect(toPlainText('**unclosed and *it*')).toBe('**unclosed and it');
});

test('plain notes come back exactly, blank lines and spacing included', () => {
  const note = 'Try the market.\n\n  Then the park,  maybe 3-4 pm.\n\n\nCall Sam (re: rent)\n';
  expect(toPlainText(note)).toBe(note);
  expect(parse('Line one\nline two\n\nNext')).toEqual([
    { type: 'paragraph', spans: [{ text: 'Line one' }, { text: '\n' }, { text: 'line two' }] },
    { type: 'paragraph', spans: [{ text: 'Next' }] },
  ]);
});

test('the card example reads as plain lines', () => {
  expect(toPlainText('# Plan\n- **milk**\n- [shop](https://x.y)')).toBe('Plan\nmilk\nshop');
  expect(toPlainText('#')).toBe('');
});
