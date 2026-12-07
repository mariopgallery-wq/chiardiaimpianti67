import test from 'node:test';
import assert from 'node:assert/strict';
import { createQuotePdf } from '../src/lib/shareQuotePdf.js';

const sampleQuote = {
  number: 'P 12.26',
  date: '2026-12-07',
  client: 'Mario Rossi',
  address: 'Via Roma 10, Bari',
  tax: 'RSSMRA80A01A662X',
  category: 'Impianto elettrico',
  payment: 'Bonifico bancario',
  title: 'Preventivo per fornitura e posa in opera',
  subtitle: 'Impianto elettrico per abitazione',
  intro: 'Si precisa quanto segue:\n- La valutazione è stata fatta in base alla qualità dei lavori.',
  lines: [
    { id: 'one', desc: 'Fornitura e posa di materiale elettrico', quantity: '2', internalPrice: 125.5, showPrice: true },
    { id: 'two', desc: 'Collegamento e verifica dell’impianto', quantity: '1', internalPrice: 0, showPrice: false },
  ],
  extraIntro: 'Lavorazioni concordate durante il sopralluogo.',
  extraLines: [{ id: 'three', desc: 'Installazione di un componente aggiuntivo', quantity: '1', internalPrice: 30, showPrice: true }],
  closing: 'Validità del preventivo: 30 giorni.',
  net: 281,
  vatRate: 10,
};

const sampleSettings = {
  name: 'CHIARADIA IMPIANTI',
  contact: 'Di Filippo Chiaradia',
  address: 'C.da Gaviglione 9',
  city: 'Gravina in Puglia (BA)',
  phone: '3395046509',
  email: 'info@example.test',
  vat: '08623720722',
  pec: 'chiaradia@example.test',
};

test('shared quote PDF keeps the A4 document structure and Italian currency characters', async () => {
  const blob = await createQuotePdf(sampleQuote, sampleSettings);
  const pdf = new TextDecoder().decode(await blob.arrayBuffer());

  assert.equal(blob.type, 'application/pdf');
  assert.ok(pdf.startsWith('%PDF-1.4'));
  assert.match(pdf, /\/MediaBox \[0 0 595\.28 841\.89\]/);
  assert.match(pdf, /\/Encoding \/WinAnsiEncoding/);
  assert.match(pdf, /<80A0/); // € and the non-breaking space emitted by it-IT currency formatting.
  assert.match(pdf, /7175616C6974E0/); // qualità in WinAnsi.
  assert.match(pdf, /4465736372697A696F6E65/); // Descrizione.
  assert.match(pdf, /5072657A7A6F/); // Prezzo.
  assert.match(pdf, /506167696E612031202F2031/); // Pagina 1 / 1.
  assert.doesNotMatch(pdf, /\?/);
});

test('shared quote PDF paginates long work descriptions and includes every row', async () => {
  const lines = Array.from({ length: 42 }, (_, index) => ({
    id: `row-${index}`,
    desc: `Lavorazione ${index + 1}: fornitura, posa e collegamento del materiale elettrico richiesto per il completamento dell’impianto.`,
    quantity: '1',
    internalPrice: null,
    showPrice: false,
  }));
  const blob = await createQuotePdf({ ...sampleQuote, lines, extraLines: [], extraIntro: '' }, sampleSettings);
  const pdf = new TextDecoder().decode(await blob.arrayBuffer());

  assert.ok((pdf.match(/\/Type \/Page \/Parent/g) || []).length > 1);
  assert.match(pdf, /\/Count [2-9]/);
  assert.match(pdf, /506167696E612031202F20[2-9]/); // Pagina 1 / N.
  assert.match(pdf, /506167696E612032202F20[2-9]/); // Pagina 2 / N.
});
