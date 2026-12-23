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
  assert.match(app, /onChange=\{\(value, format\) => updateDraftRichText\('payment', value, format\)\}/);
});

test('empty default condition fields are carried into both quote document outputs', async () => {
  const app = await read('../src/App.jsx');
  const document = await read('../src/features/quotes/QuoteDocument.jsx');
  const sharePdf = await read('../src/lib/shareQuotePdf.js');
  const domain = await read('../src/lib/domain.js');
  const conditions = await read('../src/lib/quoteConditions.js');

  assert.match(domain, /closing: ''/);
  assert.match(domain, /exclusions: ''/);
  assert.match(domain, /executionTime: ''/);
  assert.match(domain, /notes: ''/);
  assert.match(app, /id="q-exclusions" label="Esclusioni"/);
  assert.match(app, /id="q-execution-time" label="Tempi di esecuzione"/);
  assert.match(app, /id="q-notes" label="Note"/);
  assert.match(document, /visibleQuoteConditions\(draft\)/);
  assert.match(sharePdf, /visibleQuoteConditions\(quote\)/);
  assert.match(conditions, /\['exclusions', 'Esclusioni'\]/);
  assert.match(conditions, /\['executionTime', 'Tempi di esecuzione'\]/);
  assert.match(conditions, /\['payment', 'Modalità di pagamento'\]/);
});
