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

test('shared quote PDF keeps the A4 model and Italian currency characters without section subtotals', async () => {
  const blob = await createQuotePdf(sampleQuote, sampleSettings);
  const pdf = new TextDecoder().decode(await blob.arrayBuffer());

  assert.equal(blob.type, 'application/pdf');
  assert.ok(pdf.startsWith('%PDF-1.4'));
  assert.match(pdf, /\/MediaBox \[0 0 595\.28 841\.89\]/);
  assert.match(pdf, /\/Encoding \/WinAnsiEncoding/);
  assert.match(pdf, /<80A0/); // € and the non-breaking space emitted by it-IT currency formatting.
  assert.match(pdf, /7175616C6974E0/); // qualità in WinAnsi.
  assert.match(pdf, /50524556454E5449564F/); // PREVENTIVO.
  assert.match(pdf, /502031322E3236/); // Large P quote number.
  assert.match(pdf, /544F54414C452050524556454E5449564F202B20495641/); // Single final total line.
  const sectionTotalLabel = Buffer.from('Totale Lavorazioni previste (IVA esclusa)', 'latin1').toString('hex').toUpperCase();
  assert.ok(!pdf.includes(sectionTotalLabel), 'the document never prints per-section subtotals');
  assert.match(pdf, /2B2080A033302C3030/); // Optional work prices carry the PDF model's plus sign.
  assert.doesNotMatch(pdf, /537562746F74616C65/i); // No per-section subtotals.
  assert.match(pdf, /506167696E612031202F20[1-9]/); // First page is numbered against the full PDF.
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

test('shared quote PDF omits empty conditions unless their print flag is enabled', async () => {
  const quote = { ...sampleQuote, exclusions: '', executionTime: '', payment: '', notes: '', closing: '', showEmptyConditions: {} };
  const hiddenPdf = new TextDecoder().decode(await (await createQuotePdf(quote, sampleSettings)).arrayBuffer());
  const conditionsHeading = Buffer.from('CONDIZIONI GENERALI ED ESCLUSIONI', 'latin1').toString('hex').toUpperCase();
  const exclusionsLabel = Buffer.from('Esclusioni:', 'latin1').toString('hex').toUpperCase();
  assert.doesNotMatch(hiddenPdf, new RegExp(conditionsHeading));
  assert.doesNotMatch(hiddenPdf, new RegExp(exclusionsLabel));

  const visiblePdf = new TextDecoder().decode(await (await createQuotePdf({ ...quote, showEmptyConditions: { exclusions: true } }, sampleSettings)).arrayBuffer());
  assert.match(visiblePdf, new RegExp(conditionsHeading));
  assert.match(visiblePdf, new RegExp(exclusionsLabel));
});

test('shared quote PDF never prints per-section subtotals even when the legacy section flag is enabled', async () => {
  const section = { id: 'work', title: 'Lavorazioni', showTotalWhenEmpty: false, groups: [{ id: 'group', items: [{ id: 'item', title: 'Voce senza importo', internalPrice: null }] }] };
  const quote = { ...sampleQuote, sections: [section], lines: [], extraLines: [], net: 0, payment: '', exclusions: '', executionTime: '', notes: '', closing: '' };
  const totalLabel = Buffer.from('Totale Lavorazioni (IVA esclusa)', 'latin1').toString('hex').toUpperCase();
  const hiddenPdf = new TextDecoder().decode(await (await createQuotePdf(quote, sampleSettings)).arrayBuffer());
  assert.doesNotMatch(hiddenPdf, new RegExp(totalLabel));

  const visiblePdf = new TextDecoder().decode(await (await createQuotePdf({ ...quote, sections: [{ ...section, showTotalWhenEmpty: true }] }, sampleSettings)).arrayBuffer());
  assert.doesNotMatch(visiblePdf, new RegExp(totalLabel));
});

test('shared quote PDF honors visibility switches while keeping company and customer blocks', async () => {
  const quote = {
    ...sampleQuote,
    title: 'OGGETTO DA NASCONDERE', subtitle: 'MATERIALI DA NASCONDERE', intro: 'INTRO DA NASCONDERE',
    sections: [{ id: 'hidden', title: 'SEZIONE DA NASCONDERE', groups: [] }], lines: [], extraLines: [],
    exclusions: 'ESCLUSIONI DA NASCONDERE', executionTime: '', payment: '', notes: '', closing: '',
    visibility: {
      documentTitle: false, number: false, date: false, validity: false, title: false, subtitle: false, intro: false,
      sections: false, economics: false, exclusions: false, executionTime: false, payment: false,
      notes: false, closing: false, placeDate: false, supplierSignature: false, clientSignature: false,
    },
  };
  const pdf = new TextDecoder().decode(await (await createQuotePdf(quote, sampleSettings)).arrayBuffer());
  const encoded = value => Buffer.from([...value].map(character => character === '’' ? 0x92 : character === '—' ? 0x97 : character.charCodeAt(0))).toString('hex').toUpperCase();
  for (const hidden of ['PREVENTIVO', 'OGGETTO DA NASCONDERE', 'MATERIALI DA NASCONDERE', 'INTRO DA NASCONDERE', 'SEZIONE DA NASCONDERE', 'ESCLUSIONI DA NASCONDERE', 'Luogo e data:']) {
    assert.doesNotMatch(pdf, new RegExp(encoded(hidden)));
  }
  assert.match(pdf, new RegExp(encoded('Mario Rossi')));
  assert.match(pdf, new RegExp(encoded('CHIARADIA IMPIANTI')));
});

test('shared quote PDF independently hides scope fields and places date before the signature space', async () => {
  const quote = {
    ...sampleQuote,
    title: 'OGGETTO VISIBILITA TEST', subtitle: 'MATERIALI VISIBILITA TEST', intro: '',
    sections: [], lines: [], extraLines: [], exclusions: '', executionTime: '', payment: '', notes: '', closing: '',
  };
  const encoded = value => Buffer.from([...value].map(character => character === '’' ? 0x92 : character === '—' ? 0x97 : character.charCodeAt(0))).toString('hex').toUpperCase();
  const shownPdf = new TextDecoder().decode(await (await createQuotePdf(quote, sampleSettings)).arrayBuffer());
  assert.match(shownPdf, new RegExp(encoded('OGGETTO VISIBILITA TEST')));
  assert.match(shownPdf, new RegExp(encoded('MATERIALI VISIBILITA TEST')));

  const hiddenPdf = new TextDecoder().decode(await (await createQuotePdf({ ...quote, showScopeTitle: false, showScopeSubtitle: false }, sampleSettings)).arrayBuffer());
  assert.doesNotMatch(hiddenPdf, new RegExp(encoded('Oggetto dell’intervento:')));
  assert.doesNotMatch(hiddenPdf, new RegExp(encoded('Materiali e dotazioni inclusi:')));
  assert.doesNotMatch(hiddenPdf, new RegExp(encoded('OGGETTO VISIBILITA TEST')));
  assert.doesNotMatch(hiddenPdf, new RegExp(encoded('MATERIALI VISIBILITA TEST')));
  assert.ok(hiddenPdf.indexOf(encoded('Luogo e data:')) < hiddenPdf.indexOf(encoded('Per Accettazione')));
  assert.doesNotMatch(hiddenPdf, new RegExp(encoded('Luogo e data: __________________ — Timbro e Firma')));
});
