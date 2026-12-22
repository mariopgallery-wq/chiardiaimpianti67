import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { normalizeShowEmptyConditions, visibleQuoteConditions } from '../src/lib/quoteConditions.js';

const read = relative => readFile(new URL(relative, import.meta.url), 'utf8');

test('empty quote conditions stay hidden unless an explicit print flag is enabled', () => {
  assert.deepEqual(visibleQuoteConditions({}), []);
  assert.deepEqual(visibleQuoteConditions({ exclusions: 'Materiali esclusi' }).map(row => row.key), ['exclusions']);
  assert.deepEqual(visibleQuoteConditions({ showEmptyConditions: { notes: true } }).map(row => row.key), ['notes']);
  assert.deepEqual(normalizeShowEmptyConditions({ notes: true, payment: 'true', unknown: true }), {
    exclusions: false, executionTime: false, payment: false, notes: true, closing: false,
  });
});

test('quote editor has per-condition print flags and draggable, keyboard-reorderable work items', async () => {
  const app = await read('../src/App.jsx');
  const editor = await read('../src/features/quotes/QuoteSectionsEditor.jsx');
  assert.equal((app.match(/Mostra in stampa anche se vuoto/g) || []).length, 5);
  assert.match(editor, /onPointerDown=\{event => startItemDrag/);
  assert.match(editor, /onPointerMove=\{moveItemDrag\}/);
  assert.match(editor, /event\.key === 'ArrowUp' \|\| event\.key === 'ArrowDown'/);
  assert.match(editor, /showTotalWhenEmpty: event\.target\.checked/);
  assert.match(editor, /Mostra nel riepilogo anche senza importi/);
});

test('printed signature lines have a defined practical width and empty terms are omitted as a group', async () => {
  const css = await read('../src/styles.css');
  const document = await read('../src/features/quotes/QuoteDocument.jsx');
  assert.match(css, /\.quote-model-signature-line\s*\{[^}]*width:\s*90mm/);
  assert.match(document, /\{terms\.length > 0 && <section className="quote-model-terms">/);
});
