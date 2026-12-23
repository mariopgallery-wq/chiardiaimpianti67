import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { normalizeTextFormat } from '../src/lib/quoteSections.js';
import { richHtmlToPlainText, sanitizeRichHtml } from '../src/lib/richText.js';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');

test('rich quote text keeps separate ordinary lines and list rows while stripping unsafe markup', () => {
  const source = '<div>Riga normale</div><ul><li><strong>Punto elenco</strong></li><li>Secondo punto</li></ul><div>Riga finale</div>';
  assert.equal(richHtmlToPlainText(source), 'Riga normale\nPunto elenco\nSecondo punto\nRiga finale');
  assert.equal(richHtmlToPlainText('<div><ul><li>Punto elenco</li></ul></div><div>Riga normale</div>'), 'Punto elenco\nRiga normale');

  const safe = sanitizeRichHtml('<div onclick="alert(1)"><span style="font-size:18px;color:red">Testo</span><script>alert(2)</script></div>');
  assert.match(safe, /font-size: 18px/);
  assert.doesNotMatch(safe, /onclick|script|color:/i);
  assert.equal(normalizeTextFormat({ richHtml: safe }).richHtml, safe);
});

test('the editor uses one Word-style toolbar with selection-scoped list and paragraph commands', async () => {
  const toolbar = await read('../src/features/quotes/QuoteTextToolbar.jsx');
  const field = await read('../src/features/quotes/RichTextField.jsx');
  assert.match(toolbar, /insertUnorderedList/);
  assert.match(toolbar, /insertOrderedList/);
  assert.match(toolbar, /justifyFull/);
  assert.match(toolbar, /updateBlockSpacing/);
  assert.match(toolbar, /undo/);
  assert.match(field, /contentEditable={!disabled}/);
  assert.match(field, /richHtml: html/);
});
