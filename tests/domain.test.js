import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  CATEGORIES, DEFAULT_SETTINGS, PAYMENT_TERM_OPTIONS, defaultDb, normalizeDb, calcTotal,
  quoteNumber, newDraft, escapeName, formatDate, money, quoteWorkSummary,
} from '../src/lib/domain.js';

test('default workspace contains a neutral general category and company settings', () => {
  const db = defaultDb();
  assert.equal(CATEGORIES.length, 7);
  assert.equal(CATEGORIES[0], 'Generale');
  assert.deepEqual(db.quotes, []);
  assert.deepEqual(db.items, []);
  assert.deepEqual(db.clients, []);
  assert.deepEqual(db.quoteFolders, []);
  assert.deepEqual(db.fgasDeclarations, []);
  assert.equal(db.settings.name, DEFAULT_SETTINGS.name);
  assert.equal(db.settings.defaultVat, 10);
});

test('new draft starts with no preset sections or sample text', () => {
  const draft = newDraft(defaultDb());
  assert.equal(draft.lines[0].quantity, '');
  assert.equal(draft.intro, '');
  assert.equal(draft.closing, '');
  assert.deepEqual(draft.sections, []);
  assert.equal(draft.category, 'Generale');
  assert.equal(draft.validityDays, 30);
});

test('new quotes have no sample closing text and keep the three payment schedules editable', () => {
  const draft = newDraft(defaultDb());
  assert.equal(draft.closing, '');
  assert.deepEqual(PAYMENT_TERM_OPTIONS.map(option => option.value), [
    '50% a conferma lavoro\n50% a fine lavori',
    '40% a conferma lavoro\n40% a fine lavori\n20% per il collaudo',
    '70% a conferma lavoro\n30% a fine lavori',
  ]);
  assert.equal(normalizeDb({ quotes: [{ id: 'existing', closing: draft.closing, payment: PAYMENT_TERM_OPTIONS[1].value }] }).quotes[0].closing, '');
  assert.equal(normalizeDb({ quotes: [{ id: 'existing', closing: draft.closing, payment: PAYMENT_TERM_OPTIONS[1].value }] }).quotes[0].payment, PAYMENT_TERM_OPTIONS[1].value);
});

test('new quote inherits the configured VAT and payment terms', () => {
  const db = defaultDb();
  db.settings.defaultVat = 22;
  db.settings.payment = 'Bonifico bancario';
  const draft = newDraft(db);
  assert.equal(draft.vatRate, 22);
  assert.equal(draft.payment, 'Bonifico bancario');
  assert.equal(draft.status, 'Bozza');
  assert.equal(draft.id, null);
  assert.match(draft.number, /^P 1\.\d{2}$/);
});

test('VAT and grand total calculate to cents and clamp invalid values', () => {
  assert.deepEqual(calcTotal({ net: '199.99', vatRate: 22 }), {
    net: 199.99, vat: 44, rate: 22, total: 243.99,
  });
  assert.deepEqual(calcTotal({ net: -12, vatRate: -5 }), {
    net: 0, vat: 0, rate: 0, total: 0,
  });
  assert.deepEqual(calcTotal({ net: 10, vatRate: 150 }), {
    net: 10, vat: 10, rate: 100, total: 20,
  });
});

test('quote numbering is progressive without zero padding and resets by issue year', () => {
  assert.equal(quoteNumber([], '2026-01-02'), 'P 1.26');
  assert.equal(quoteNumber([{ number: 'P 1.26' }, { number: 'P 3.26' }, { number: 'P 99.25' }], '2026-11-25'), 'P 4.26');
  assert.equal(quoteNumber([{ number: 'P 01.26' }, { number: 'P35.26' }, { number: 'P 99.25' }], '2026-11-25'), 'P 36.26');
  assert.equal(quoteNumber([{ number: 'P 999.26' }, { number: 'P 100.25' }], '2026-11-25'), 'P 1000.26');
  assert.equal(quoteNumber([{ number: 'P 99.26' }], '2027-01-01'), 'P 1.27');
});

test('quote archive summaries identify HVAC configuration and summarize other work', () => {
  assert.equal(quoteWorkSummary({
    category: 'Climatizzazione',
    lines: [{ desc: 'Fornitura e installazione di climatizzatore monosplit 12000 BTU inverter' }],
  }), 'Monosplit · 12.000 BTU');
  assert.equal(quoteWorkSummary({
    category: 'Climatizzazione',
    lines: [{ desc: 'Fornitura di impianto canalizzato 24000 dual' }],
  }), 'Canalizzato · Dual · 24.000 BTU');
  assert.equal(quoteWorkSummary({
    category: 'Impianto elettrico',
    lines: [{ desc: 'Fornitura e posa in opera di quadro elettrico generale e protezioni differenziali' }],
  }), 'quadro elettrico generale e protezioni differenziali');
  assert.equal(quoteWorkSummary({ category: 'Fotovoltaico' }), 'Lavorazione non specificata');
});

test('database normalization tolerates malformed or legacy records without losing valid data', () => {
  const db = normalizeDb({
    quotes: [null, { number: 'P 07.26', client: 'Mario Rossi', net: '100.00', vatRate: 10, lines: [{ desc: 'Installazione' }] }],
    items: [null, { desc: 'Presa elettrica', cat: 'non noto' }],
    clients: [null, { name: '   ' }, { name: 'Mario Rossi', address: 'Via Roma' }],
    settings: { defaultVat: '150' },
  });
  assert.equal(db.quotes.length, 1);
  assert.equal(db.quotes[0].client, 'Mario Rossi');
  assert.equal(db.quotes[0].vat, 10);
  assert.equal(db.quotes[0].total, 110);
  assert.ok(db.quotes[0].lines[0].id);
  assert.equal(db.items.length, 1);
  assert.equal(db.items[0].cat, CATEGORIES[0]);
  assert.deepEqual(db.clients.map(c => c.name), ['Mario Rossi']);
  assert.equal(db.settings.defaultVat, 100);
});

test('client matching ignores leading/trailing whitespace and capitalization', () => {
  assert.equal(escapeName('  MARIO Rossi '), 'mario rossi');
  assert.equal(escapeName(null), '');
});

test('date formatting safely handles missing and invalid dates', () => {
  assert.equal(formatDate(''), '—');
  assert.equal(formatDate('not-a-date'), 'not-a-date');
  assert.match(formatDate('2026-10-27'), /27/);
});

test('normalization preserves additional-work rows, quantities and printed-price visibility', () => {
  const db = normalizeDb({ quotes: [{ number: 'P 38.26', client: 'Mario Rossi', extraLines: [
    { id: 'extra-1', desc: 'Spostamento presa', quantity: '2', internalPrice: 45, showPrice: true },
    { desc: 'Ripristino traccia', quantity: 1, amount: 30 },
  ] }] });
  assert.equal(db.quotes[0].extraLines.length, 2);
  assert.deepEqual(db.quotes[0].extraLines.map(line => line.quantity), ['2', '1']);
  assert.equal(db.quotes[0].extraLines[0].showPrice, true);
  assert.equal(db.quotes[0].extraLines[1].showPrice, false);
  assert.ok(db.quotes[0].extraLines[1].id);
});

test('normalization preserves editor-only line costs without adding them to the quote total', () => {
  const db = normalizeDb({
    quotes: [{
      number: 'P 08.26', client: 'Mario Rossi', net: 100, vatRate: 10, total: 110,
      lines: [{ id: 'line-1', desc: 'Installazione', internalPrice: 23.5 }],
    }],
  });
  assert.equal(db.quotes[0].lines[0].internalPrice, 23.5);
  assert.equal(calcTotal(db.quotes[0]).total, 110);
});

test('normalization keeps zero quantity as text and converts missing quantities to empty text', () => {
  const db = normalizeDb({
    quotes: [{ number: 'P 08.26', client: 'Mario Rossi', lines: [
      { id: 'line-zero', desc: 'Presa', quantity: 0 },
      { id: 'line-null', desc: 'Plafoniera', quantity: null },
      { id: 'line-missing', desc: 'Sensore' },
    ] }],
  });
  assert.deepEqual(db.quotes[0].lines.map(line => line.quantity), ['0', '', '']);
});

test('normalization preserves per-activity price visibility and keeps the quote total independent', () => {
  const db = normalizeDb({
    quotes: [{
      number: 'P 08.26', client: 'Mario Rossi', net: 100, vatRate: 10,
      lines: [
        { id: 'line-visible', desc: 'Installazione quadro', quantity: '3', internalPrice: 23.5, showPrice: true },
        { id: 'line-hidden', desc: 'Verifica impianto', internalPrice: 12, showPrice: false },
        { id: 'line-legacy', desc: 'Sostituzione presa', internalPrice: 8 },
      ],
    }],
  });
  const [visible, hidden, legacy] = db.quotes[0].lines;
  assert.equal(visible.showPrice, true);
  assert.equal(visible.quantity, '3', 'quantity values survive database normalization');
  assert.equal(hidden.quantity, '', 'older quote rows receive an empty quantity by default');
  assert.equal(hidden.showPrice, false);
  assert.equal(legacy.showPrice, false, 'old records without the setting default to hidden');
  assert.equal(calcTotal(db.quotes[0]).total, 110, 'per-line prices do not change the quote grand total');
  assert.equal(newDraft(db).lines[0].quantity, '', 'new quote rows start without a quantity');
});

test('normalization preserves deleted items and confirmed category templates without schema changes', () => {
  const entry = { id: 'trash-1', type: 'quote', label: 'P 01.26 · Cliente', deletedAt: '2026-10-28T10:00:00.000Z', data: { id: 'q1', number: 'P 01.26', client: 'Cliente' } };
  const template = { confirmed: true, confirmedAt: '2026-10-28T10:00:00.000Z', lines: ['Installazione quadro', 'Verifica impianto'] };
  const db = normalizeDb({ quotes: [], clients: [], items: [], trash: [entry], settings: { categoryTemplates: { 'Impianto elettrico': template } } });
  assert.equal(db.trash.length, 1);
  assert.equal(db.trash[0].data.id, 'q1');
  assert.deepEqual(db.settings.categoryTemplates['Impianto elettrico'].lines, template.lines);
  assert.equal(db.settings.categoryTemplates['Impianto elettrico'].confirmed, true);
});

test('normalization ignores malformed trash entries but keeps valid workspace data', () => {
  const db = normalizeDb({ quotes: [{ id: 'q1', client: 'Mario', lines: [] }], trash: [null, { type: 'unknown', data: {} }, { type: 'client', data: { name: 'Anna' } }] });
  assert.equal(db.quotes.length, 1);
  assert.equal(db.trash.length, 1);
  assert.equal(db.trash[0].type, 'client');
});


test('catalog suggestions remain filtered by archive category inside the structured editor', async () => {
  const app = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
  const editor = await readFile(new URL('../src/features/quotes/QuoteSectionsEditor.jsx', import.meta.url), 'utf8');
  const start = app.indexOf('const editorCatalogItems = useMemo');
  const end = app.indexOf('const clientItems', start);
  assert.ok(start >= 0 && end > start);
  const catalog = app.slice(start, end);
  assert.match(catalog, /item\.cat === category/);
  assert.match(catalog, /quote\.category === category/);
  assert.match(app, /catalogItems=\{editorCatalogItems\}/);
  assert.match(editor, /catalogItems\.length > 0/);
  assert.match(editor, /catalogItems\.map\(entry =>/);
});

test('quote editor exposes separately formatted optional customer contact fields', async () => {
  const app = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
  const start = app.indexOf('<div className="client-contact-heading">');
  const end = app.indexOf('</section>', start);
  assert.ok(start >= 0 && end > start);
  const contacts = app.slice(start, end);
  for (const field of ['phone', 'email', 'pec']) assert.match(contacts, new RegExp(`id="q-${field}"`));
  assert.match(contacts, /inputProps=\{\{ type: 'tel'/);
  assert.match(contacts, /inputProps=\{\{ type: 'email'/);
  assert.match(contacts, /Facoltativi/);
});

test('each non-empty activity is rendered in the quote model with safe page breaks', async () => {
  const document = await readFile(new URL('../src/features/quotes/QuoteDocument.jsx', import.meta.url), 'utf8');
  const css = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
  assert.match(document, /\(group\.items \|\| \[\]\)\.map\(\(item, itemIndex\)/);
  assert.match(document, /className="quote-model-item-title"/);
  assert.match(document, /className="quote-model-item-description"/);
  assert.match(css, /\.quote-model-item\s*\{[^}]*break-inside:\s*avoid-page/s);
  const printStyles = css.slice(css.lastIndexOf('@media print'));
  assert.match(printStyles, /\.quote-model-item\s*\{[^}]*page-break-inside:\s*avoid/s);
});

test('editor provides a per-item switch for printing its amount', async () => {
  const editor = await readFile(new URL('../src/features/quotes/QuoteSectionsEditor.jsx', import.meta.url), 'utf8');
  const document = await readFile(new URL('../src/features/quotes/QuoteDocument.jsx', import.meta.url), 'utf8');
  assert.match(editor, /type="checkbox" checked=\{item\.showPrice === true\}/);
  assert.match(editor, /showPrice: event\.target\.checked/);
  assert.match(document, /item\.showPrice === true/);
});

test('section editor exposes controls to add and remove document groups and items', async () => {
  const editor = await readFile(new URL('../src/features/quotes/QuoteSectionsEditor.jsx', import.meta.url), 'utf8');
  assert.match(editor, /Aggiungi sezione/);
  assert.match(editor, /Aggiungi sottosezione/);
  assert.match(editor, /Aggiungi voce/);
  assert.match(editor, /Rimuovi sezione/);
  assert.match(editor, /Rimuovi voce/);
});

test('ordinary navigation preserves the draft and shows a resume control outside the editor', async () => {
  const app = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
  const start = app.indexOf('const setPage = (id) => {');
  const end = app.indexOf('const pageTitle', start);
  assert.ok(start >= 0 && end > start);
  assert.doesNotMatch(app.slice(start, end), /setDraft\(null\)/);
  assert.match(app, /if \(draft\) \{\s*setView\('editor'\)/);
  assert.match(app, /draft && view !== 'editor' && <div className="draft-resume-banner"/);
  assert.match(app, /draft \? 'Riprendi preventivo' : 'Nuovo preventivo'/);
});

test('explicit return to the archive cancels unsaved changes but does not write to the workspace', async () => {
  const app = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
  const start = app.indexOf('const returnToArchive = () => {');
  const end = app.indexOf('\n  };', start);
  assert.ok(start >= 0 && end > start);
  const cancel = app.slice(start, end);
  assert.match(cancel, /setDraft\(null\)/);
  assert.match(cancel, /setView\('history'\)/);
  assert.doesNotMatch(cancel, /updateDb|saveQuote|supabase/);
  const backIndex = app.indexOf("onClick={returnToArchive}");
  assert.ok(backIndex >= 0, 'editor back button must explicitly discard');
  assert.ok(app.slice(backIndex, backIndex + 250).includes("Torna all’archivio"));
});

test('reopening the same quote resumes its in-memory draft instead of overwriting it', async () => {
  const app = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
  const start = app.indexOf('const editQuote = (quote) => {');
  const end = app.indexOf('const updateDraft', start);
  assert.ok(start >= 0 && end > start);
  const edit = app.slice(start, end);
  assert.match(edit, /draft\?\.id && draft\.id === quote\.id/);
  assert.match(edit, /setView\('editor'\)/);
});


test('starting a second quote or duplicate from another section asks before replacing the current draft', async () => {
  const app = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(app, /const confirmReplaceDraft = \(nextAction\) => \{/);
  assert.match(app, /createQuoteForCategory = \(category\) => \{\s*if \(!confirmReplaceDraft/);
  assert.match(app, /createQuoteForClient = \(client\) => \{\s*if \(!confirmReplaceDraft/);
  assert.match(app, /const duplicateQuote = \(quote\) => \{\s*if \(!confirmReplaceDraft/);
  assert.match(app, /onClick=\{\(\) => createQuoteForCategory\(cat\)\}/);
  assert.match(app, /onClick=\{\(\) => createQuoteForClient\(client\)\}/);
});


test('print item shows its amount when enabled and retains a blank price line otherwise', async () => {
  const document = await readFile(new URL('../src/features/quotes/QuoteDocument.jsx', import.meta.url), 'utf8');
  assert.match(document, /item\.showPrice === true && value !== null && value !== '' && Number\.isFinite\(Number\(value\)\)/);
  assert.match(document, /price \|\| '€'/);
  assert.match(document, /quote-model-item-price/);
});

test('quote folders and folder assignments survive workspace normalization', () => {
  const db = normalizeDb({
    quoteFolders: [{ id: 'folder-2026', name: 'Cantieri 2026', createdAt: '2026-11-20T10:00:00.000Z' }],
    quotes: [{ id: 'q1', number: 'P 01.26', client: 'Mario Rossi', folderId: 'folder-2026', lines: [] }],
  });
  assert.deepEqual(db.quoteFolders, [{ id: 'folder-2026', name: 'Cantieri 2026', createdAt: '2026-11-20T10:00:00.000Z' }]);
  assert.equal(db.quotes[0].folderId, 'folder-2026');
  assert.equal(db.quotes[0].extraIntro, '');
  assert.equal(normalizeDb({ quotes: [{ client: 'Anna' }] }).quotes[0].folderId, '');
  assert.equal(normalizeDb({ quotes: [{ client: 'Anna', extraIntro: 'Richieste in corso d’opera' }] }).quotes[0].extraIntro, 'Richieste in corso d’opera');
});

test('currency formatting places the euro symbol before the amount', () => {
  assert.equal(money(950), '€ 950,00');
  assert.equal(money(1159), '€ 1.159,00');
});


test('archive quote rows can be dragged into named folders and the unassigned area', async () => {
  const app = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(app, /draggable onDragStart=\{event => \{ setDraggingQuoteId\(q\.id\)/);
  assert.match(app, /onDrop=\{event => handleFolderDrop\(event, folder\.id\)\}/);
  assert.match(app, /moveQuoteToFolder\(q\.id, event\.target\.value\)/);
  assert.match(app, /setHistoryFolderFilter\(nextFolderId \|\| NO_FOLDER\)/);
});

test('optional work sections are editable, saved, normalized and printed after regular sections', async () => {
  const app = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
  const document = await readFile(new URL('../src/features/quotes/QuoteDocument.jsx', import.meta.url), 'utf8');
  const editor = await readFile(new URL('../src/features/quotes/QuoteSectionsEditor.jsx', import.meta.url), 'utf8');
  const domain = await readFile(new URL('../src/lib/domain.js', import.meta.url), 'utf8');
  assert.match(editor, /Aggiungi extra/);
  assert.match(app, /extraLines: flatRows\.filter\(line => line\.optional\)/);
  assert.match(document, /sections\.filter\(section => section\.optional && section\.showInDocument !== false\)/);
  assert.match(document, /quote-model-extras/);
  assert.match(app, /q-extra-intro/);
  assert.match(document, /quote-model-extra-intro/);
  assert.match(domain, /extraIntro: String\(q\.extraIntro \|\| ''\)/);
});
