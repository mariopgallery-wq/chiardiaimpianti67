import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');

test('quote editor offers the three payment schedules and preserves custom terms', async () => {
  const app = await read('../src/App.jsx');

  assert.match(app, /id="q-payment-mode"/);
  assert.match(app, /PAYMENT_TERM_OPTIONS\.map\(option => <option/);
  assert.match(app, /Personalizzato \/ importato/);
  assert.match(app, /id="q-payment" label="Testo dei termini/);
  assert.match(app, /onChange=\{value => updateDraft\('payment', value\)\}/);
});

test('empty default closing field and user-entered terms are carried into both quote document outputs', async () => {
  const app = await read('../src/App.jsx');
  const document = await read('../src/features/quotes/QuoteDocument.jsx');
  const sharePdf = await read('../src/lib/shareQuotePdf.js');
  const domain = await read('../src/lib/domain.js');

  assert.match(domain, /closing: ''/);
  assert.match(app, /id="q-closing" label="Condizioni generali ed esclusioni"/);
  assert.match(document, /String\(draft\.closing \|\| ''\)\.split\('\\n'\)/);
  assert.match(sharePdf, /quote\.closing/);
});
