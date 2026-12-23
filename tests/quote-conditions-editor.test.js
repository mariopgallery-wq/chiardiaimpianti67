import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { normalizeShowEmptyConditions, visibleQuoteConditions } from '../src/lib/quoteConditions.js';
import { defaultDb, newDraft, normalizeDb } from '../src/lib/domain.js';

const read = relative => readFile(new URL(relative, import.meta.url), 'utf8');

test('empty quote conditions stay hidden unless an explicit print flag is enabled', () => {
  assert.deepEqual(visibleQuoteConditions({}), []);
  assert.deepEqual(visibleQuoteConditions({ exclusions: 'Materiali esclusi' }).map(row => row.key), ['exclusions']);
  assert.deepEqual(visibleQuoteConditions({ showEmptyConditions: { notes: true } }).map(row => row.key), ['notes']);
  assert.deepEqual(normalizeShowEmptyConditions({ notes: true, payment: 'true', unknown: true }), {
    exclusions: false, executionTime: false, payment: false, notes: true, closing: false,
  });
});

test('scope fields stay visible by default and preserve each explicit visibility choice', () => {
  const fresh = newDraft(defaultDb());
  assert.equal(fresh.visibility.documentTitle, true);
  assert.equal(fresh.showScopeTitle, true);
  assert.equal(fresh.showScopeSubtitle, true);
  const quotes = normalizeDb({ quotes: [
    { id: 'legacy', title: 'Oggetto', subtitle: 'Materiali' },
    { id: 'custom', showScopeTitle: false, showScopeSubtitle: true },
  ] }).quotes;
  assert.equal(quotes[0].showScopeTitle, true);
  assert.equal(quotes[0].showScopeSubtitle, true);
  assert.equal(quotes[1].showScopeTitle, false);
  assert.equal(quotes[1].showScopeSubtitle, true);
});

test('quote editor has per-condition print flags and draggable, keyboard-reorderable work items', async () => {
  const app = await read('../src/App.jsx');
  const editor = await read('../src/features/quotes/QuoteSectionsEditor.jsx');
  assert.equal((app.match(/Mostra in stampa anche se vuoto/g) || []).length, 5);
  assert.ok((app.match(/Mostra nel preventivo/g) || []).length >= 7);
  assert.match(app, /quote-visibility-grid/);
  assert.match(editor, /Mostra titolo/);
  assert.match(editor, /Mostra descrizione/);
  assert.match(app, /showScopeTitle !== false/);
  assert.match(app, /showScopeSubtitle !== false/);
  assert.match(editor, /onPointerDown=\{event => startItemDrag/);
  assert.match(editor, /onPointerMove=\{moveItemDrag\}/);
  assert.match(editor, /event\.key === 'ArrowUp' \|\| event\.key === 'ArrowDown'/);
  assert.match(editor, /showInDocument: event\.target\.checked/);
  assert.doesNotMatch(editor, /Mostra nel riepilogo anche senza importi/);
});

test('printed signature lines have a defined practical width and empty terms are omitted as a group', async () => {
  const css = await read('../src/styles.css');
  const document = await read('../src/features/quotes/QuoteDocument.jsx');
  assert.match(css, /\.quote-model-signature-line\s*\{[^}]*width:\s*90mm/);
  assert.match(document, /\{terms\.length > 0 && <section className="quote-model-terms">/);
  assert.match(document, /className="quote-model-place-date"/);
  assert.match(css, /\.quote-model-place-date\s*\{[^}]*margin-bottom:\s*14mm/s);
});
