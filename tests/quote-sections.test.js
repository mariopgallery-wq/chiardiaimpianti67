import test from 'node:test';
import assert from 'node:assert/strict';
import { newDraft, defaultDb, normalizeDb } from '../src/lib/domain.js';
import { flattenQuoteSections, normalizeQuoteSections, normalizeTextFormat, quoteSectionHasPrice, quoteSectionPriceTotal, quoteSectionsFor } from '../src/lib/quoteSections.js';
import { extractStructuredBody } from '../src/lib/importQuote.js';

test('new quote starts with no predefined electrical or hydraulic section', () => {
  const draft = newDraft(defaultDb());
  assert.deepEqual(draft.sections, []);
  assert.equal(draft.category, 'Generale');
  assert.equal(draft.title, '');
  assert.equal(draft.subtitle, '');
  assert.equal(draft.intro, '');
  assert.equal(draft.closing, '');
});

test('normalization preserves nested sections, optional sections, item prices and field formatting', () => {
  const source = [{
    id: 'section-1', title: 'Opere', optional: false, format: { fontSize: 18, bold: true, align: 'center' },
    groups: [{ id: 'group-1', title: 'Piano terra', items: [{ id: 'item-1', title: 'Fornitura', description: 'Materiale incluso', quantity: '2', internalPrice: 125.5, showPrice: true, titleFormat: { fontSize: 14, italic: true, underline: true, align: 'right' } }] }],
  }, { id: 'section-2', title: 'Extra', optional: true, groups: [{ id: 'group-2', items: [{ id: 'item-2', title: 'Lavoro extra' }] }] }];
  const db = normalizeDb({ quotes: [{ id: 'q-1', sections: source }] });
  const sections = quoteSectionsFor(db.quotes[0]);
  const rows = flattenQuoteSections(sections);
  assert.equal(sections.length, 2);
  assert.equal(sections[1].optional, true);
  assert.equal(rows[0].sectionTitle, 'Opere');
  assert.equal(rows[0].groupTitle, 'Piano terra');
  assert.equal(rows[0].quantity, '2');
  assert.equal(rows[0].internalPrice, 125.5);
  assert.equal(rows[0].titleFormat.align, 'right');
  assert.equal(rows[0].titleFormat.underline, true);
});

test('description formatting preserves bullet lists, line spacing and list spacing', () => {
  const sections = normalizeQuoteSections([{ groups: [{ items: [{
    description: 'Prima riga\nSeconda riga',
    descriptionFormat: { bulletList: true, lineSpacing: 1.75, listSpacing: 8 },
  }] }] }]);
  const format = sections[0].groups[0].items[0].descriptionFormat;
  assert.equal(format.bulletList, true);
  assert.equal(format.lineSpacing, 1.75);
  assert.equal(format.listSpacing, 8);
  assert.deepEqual(normalizeTextFormat({ bulletList: true, lineSpacing: 9, listSpacing: 80 }), {
    fontSize: 11, bold: false, italic: false, underline: false, align: 'left', bulletList: true, lineSpacing: 2, listSpacing: 16,
  });
});

test('quote parser keeps numbered work sections and lettered groups separate and removes group subtotals', () => {
  const parsed = extractStructuredBody([
    '1. LAVORI ELETTRICI E IMPIANTI SPECIALI',
    'A. Quadri Elettrici e Linee Principali',
    'Adeguamento quadro elettrico 1 (QE1) € 450,00',
    '[Descrizione sintetica della lavorazione inclusa]',
    'Subtotale Quadri Elettrici (IVA esclusa) € 450,00',
    '2. LAVORI IDRAULICI E SCARICHI',
    'Fornitura e posa di rubinetto € 180,00',
    '3. EVENTUALI INTEGRAZIONI ED EXTRA',
    'Voce opzionale € 50,00',
  ]);
  assert.deepEqual(parsed.sections.map(section => [section.title, section.optional]), [
    ['LAVORI ELETTRICI E IMPIANTI SPECIALI', false],
    ['LAVORI IDRAULICI E SCARICHI', false],
    ['EVENTUALI INTEGRAZIONI ED EXTRA', true],
  ]);
  assert.equal(parsed.sections[0].groups[0].title, 'Quadri Elettrici e Linee Principali');
  assert.equal(parsed.sections[0].groups[0].items[0].description, '[Descrizione sintetica della lavorazione inclusa]');
  assert.equal(parsed.sections[0].groups[0].items.length, 1, 'subtotal labels and values do not become work items');
  assert.equal(parsed.lines[0].desc, 'Adeguamento quadro elettrico 1 (QE1)\n[Descrizione sintetica della lavorazione inclusa]');
  assert.equal(parsed.lines.some(line => /Subtotale/i.test(line.desc)), false);
  assert.equal(parsed.extraLines[0].desc, 'Voce opzionale');
});

test('legacy flat quote rows migrate into editable sections without losing quantity or cost', () => {
  const quote = normalizeDb({ quotes: [{ id: 'legacy', lines: [{ id: 'old-item', desc: 'Titolo\nDettaglio', quantity: '3', amount: 72, showPrice: true }] }] }).quotes[0];
  assert.equal(quote.sections[0].title, 'Lavorazioni previste');
  assert.equal(quote.sections[0].groups[0].items[0].title, 'Titolo');
  assert.equal(quote.sections[0].groups[0].items[0].description, 'Dettaglio');
  assert.equal(quote.sections[0].groups[0].items[0].quantity, '3');
  assert.equal(quote.sections[0].groups[0].items[0].internalPrice, 72);
});

test('economic section totals aggregate entered line prices without requiring printed line prices', () => {
  const section = normalizeQuoteSections([{ title: 'Lavori', groups: [{ items: [
    { title: 'Voce uno', internalPrice: 125.5, showPrice: false },
    { title: 'Voce due', internalPrice: 24.5, showPrice: true },
    { title: 'Senza importo', internalPrice: null },
  ] }] }])[0];
  assert.equal(quoteSectionPriceTotal(section), 150);
  assert.equal(quoteSectionHasPrice(section), true);
  assert.equal(quoteSectionHasPrice(normalizeQuoteSections([{ groups: [{ items: [{ title: 'Senza importo' }] }] }])[0]), false);
});
