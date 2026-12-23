import test from 'node:test';
import assert from 'node:assert/strict';
import { richHtmlForValue } from '../src/lib/richText.js';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('PDF.js uses the bundled ES module worker directly and follows the configured Pages base path', async () => {
  const importer = await read('../src/features/quotes/documentImport.js');
  const vite = await read('../vite.config.js');
  assert.ok(importer.includes("import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'"));
  assert.ok(importer.includes("pdfjsLib.GlobalWorkerOptions.workerPort = new Worker(pdfWorkerUrl, { type: 'module' });"));
  assert.ok(!importer.includes('GlobalWorkerOptions.workerSrc = pdfWorkerUrl'));
  assert.ok(vite.includes("base: './'") || vite.includes('base: "./"'));
});

test('saving an imported quote persists the recognized quantity instead of dropping it', async () => {
  const app = await read('../src/App.jsx');
  const sections = await read('../src/lib/quoteSections.js');
  assert.match(sections, /quantity:\s*String\(item\.quantity\s*\?\?\s*''\)/);
  assert.match(app, /const flatRows = flattenQuoteSections\(sections\)/);
});

test('new quotes start without preset work sections and imported unknown rows remain editable', async () => {
  const domain = await read('../src/lib/domain.js');
  const app = await read('../src/App.jsx');
  assert.match(domain, /sections:\s*\[\]/);
  assert.match(domain, /category: CATEGORIES\[0\]/);
  assert.match(app, /Verificare e completare le descrizioni importate/);
  assert.match(app, /normalizeQuoteSections\(\[\{ title: '', groups:/);
});

test('scanned PDFs use full-page OCR segmentation for multi-column quote headers', async () => {
  const importer = await read('../src/features/quotes/documentImport.js');
  assert.match(importer, /worker\.setParameters\(\{[^}]*preserve_interword_spaces:\s*'1'[^}]*tessedit_pageseg_mode:\s*'3'/);
});

test('final print stylesheet uses a block A4 document root and page-safe quote items', async () => {
  const css = await read('../src/styles.css');
  const printStyles = css.slice(css.lastIndexOf('@media print'));
  assert.match(printStyles, /#quote-document[\s\S]*?display:\s*block\s*!important/);
  assert.match(printStyles, /\.quote-model-item[\s\S]*?page-break-inside:\s*avoid\s*!important/);
  assert.match(printStyles, /\.quote-model-signatures[\s\S]*?page-break-inside:\s*avoid\s*!important/);
});

test('quote editor can add and remove sections, subsections and work items', async () => {
  const editor = await read('../src/features/quotes/QuoteSectionsEditor.jsx');
  assert.match(editor, /const addSection = optional =>/);
  assert.match(editor, /const removeSection = sectionId =>/);
  assert.match(editor, /const addGroup = sectionId =>/);
  assert.match(editor, /const removeGroup = \(sectionId, groupId\) =>/);
  assert.match(editor, /const addItem = \(sectionId, groupId\) =>/);
  assert.match(editor, /const removeItem = \(sectionId, groupId, itemId\) =>/);
});

test('the customer name keeps the exact letter case entered and printed', async () => {
  const app = await read('../src/App.jsx');
  const document = await read('../src/features/quotes/QuoteDocument.jsx');
  const css = await read('../src/styles.css');
  assert.ok(app.includes('client: draft.client.trim()'));
  assert.ok(document.includes("{draft.client || '[Nome / Ragione Sociale Cliente]'}"));
  assert.ok(!css.includes('.quote-recipient>strong{font-size:12px;text-transform:uppercase}'));
});

test('printing shows only the A4 quote template and excludes editor revision history', async () => {
  const app = await read('../src/App.jsx');
  const css = await read('../src/styles.css');
  assert.match(app, /document\.body\.classList\.add\('print-quote-only'\)/);
  assert.match(app, /document\.body\.classList\.remove\('print-quote-only'\)/);
  assert.match(css, /body\.print-quote-only \*\s*\{\s*visibility:\s*hidden\s*!important/i);
  assert.match(css, /body\.print-quote-only #quote-document,\s*body\.print-quote-only #quote-document \*\s*\{\s*visibility:\s*visible\s*!important/i);
  assert.match(css, /@page\s*\{\s*size\s*:\s*A4 portrait/i);
  assert.match(css, /\.page-editor\s*>\s*:not\(\.editor-layout\)\s*\{\s*display:\s*none\s*!important/i);
  assert.match(css, /\.revision-history-card\s*,[\s\S]*?display:\s*none\s*!important/i);
  assert.match(css, /\.editor-layout\s*>\s*\.edit-panel\s*\{\s*display:\s*none\s*!important/i);
  assert.match(css, /\.editor-layout\s*>\s*\.preview-panel\s*>\s*:not\(\.preview-paper-wrap\)/);
  assert.match(css, /#quote-document\s*\{[\s\S]*?width:\s*184mm\s*!important/i);
});

test('PDF save suggests a filename from quote number, customer, address, category and company', async () => {
  const app = await read('../src/App.jsx');
  const document = await read('../src/features/quotes/QuoteDocument.jsx');
  assert.ok(document.includes('function safeFilenamePart(value)'));
  assert.ok(document.includes('function buildQuotePdfBasename(quote = {})'));
  assert.ok(document.includes("safeFilenamePart(quote.number) || 'Preventivo'"));
  assert.ok(document.includes('safeFilenamePart(quote.client)'));
  assert.ok(document.includes('safeFilenamePart(quote.address)'));
  assert.ok(document.includes('safeFilenamePart(quote.category)'));
  assert.ok(document.includes("'Chiaradia Impianti'"));
  assert.ok(app.includes('document.title = buildQuotePdfBasename(draft);'));
  assert.ok(app.includes("window.addEventListener('afterprint', restorePrintState, { once: true });"));
  assert.equal((app.match(/onClick=\{printQuote\}/g) || []).length, 3);
  assert.doesNotMatch(app, /onClick=\{\(\) => window\.print\(\)\}/);
});

test('GitHub Pages workflow checks the Vite-emitted worker asset instead of an unrelated public file path', async () => {
  const workflow = await read('../.github/workflows/deploy.yml');
  assert.match(workflow, /npm test/);
  assert.match(workflow, /npm run build/);
  assert.match(workflow, /pdf\.worker\*\.mjs/);
  assert.match(workflow, /dist\/assets/);
  assert.doesNotMatch(workflow, /test -s dist\/pdf\.worker\.min\.mjs/);
});

test('the package exposes test and build scripts and includes PDF.js', async () => {
  const pkg = JSON.parse(await read('../package.json'));
  assert.equal(pkg.scripts.test, 'node --test');
  assert.equal(pkg.scripts.build, 'vite build');
  assert.ok(pkg.dependencies['pdfjs-dist']);
});


test('GitHub Pages deploy runs only on manual request after all files are uploaded', async () => {
  const workflow = await read('../.github/workflows/deploy.yml');
  assert.match(workflow, /on:\s*workflow_dispatch:/);
  assert.doesNotMatch(workflow, /^\s+push:/m, 'per-file commits must not start intermediate builds');
  assert.match(workflow, /if:\s*github\.ref == ['"]refs\/heads\/main['"]/);
  assert.match(workflow, /cancel-in-progress:\s*false/, 'a later upload must not cancel a deployment already requested');
});


test('quote fields preserve line breaks in the structured document', async () => {
  const app = await read('../src/App.jsx');
  const document = await read('../src/features/quotes/QuoteDocument.jsx');
  const css = await read('../src/styles.css');
  assert.match(document, /function DescriptionBlock\(\{ value, format \}\)/);
  assert.match(document, /richHtmlForValue\(normalized, text\)/);
  assert.match(document, /text\.replace\(\/\\r\\n\?\/g, '\\n'\)\.split\('\\n'\)/);
  assert.equal(richHtmlForValue({}, 'Prima riga\nSeconda riga'), '<div>Prima riga</div><div>Seconda riga</div>');
  assert.match(css, /\.quote-model-item-description\s*\{[^}]*white-space:\s*pre-wrap/s);
  assert.ok(app.includes("description: String(item.description || '').trim()"));
});

test('client phone, email and PEC are optional quote fields saved and printed', async () => {
  const app = await read('../src/App.jsx');
  const document = await read('../src/features/quotes/QuoteDocument.jsx');
  const domain = await read('../src/lib/domain.js');
  for (const field of ['phone', 'email', 'pec']) {
    assert.ok(app.includes(`id="q-${field}"`));
    assert.ok(document.includes(`{draft.${field} && <div style={quoteTextStyle(formatFor(draft, '${field}'))}>`));
    assert.ok(domain.includes(`${field}: ''`));
    assert.ok(domain.includes(`String(q.${field} || '')`));
  }
});

test('editor catalog suggestions combine catalog and saved quotes only within the selected category', async () => {
  const app = await read('../src/App.jsx');
  const editor = await read('../src/features/quotes/QuoteSectionsEditor.jsx');
  assert.match(app, /filter\(item => item && item\.cat === category\)/);
  assert.match(app, /filter\(quote => quote && quote\.category === category\)/);
  assert.ok(app.includes('[db.items, db.quotes, draft?.category]'));
  assert.ok(app.includes('catalogItems={editorCatalogItems}'));
  assert.ok(editor.includes('catalogItems.map(entry =>'));
});

test('quote item layout reserves a consistent description and price column', async () => {
  const css = await read('../src/styles.css');
  const document = await read('../src/features/quotes/QuoteDocument.jsx');
  assert.match(document, /className=\{`quote-model-item\$\{showPrice \? ' has-visible-price' : ''\}`\}/);
  assert.match(document, /\{showPrice && <div className="quote-model-item-price"/);
  assert.match(document, /itemPrice\(item\)/);
  assert.match(css, /\.quote-model-item\s*\{[^}]*grid-template-columns:\s*minmax\(0,1fr\) 92px/s);
});


test('editor always shows a dedicated history toggle and keeps the history and restore panel closed by default', async () => {
  const app = await read('../src/App.jsx');
  const css = await read('../src/styles.css');
  assert.match(app, /const \[revisionHistoryOpen, setRevisionHistoryOpen\] = useState\(false\)/);
  assert.match(app, /<div className="editor-revision-toolbar">/);
  assert.match(app, /aria-expanded=\{revisionHistoryOpen\}/);
  assert.match(app, /aria-controls="revision-history-panel"/);
  assert.match(app, /onClick=\{\(\) => setRevisionHistoryOpen\(open => !open\)\}/);
  assert.match(app, /revisionHistoryOpen && \(/);
  assert.match(app, /Cronologia e ripristino/);
  assert.match(app, /Chiudi cronologia e ripristino/);
  assert.match(app, /Salva prima il preventivo/);
  assert.match(css, /\.editor-revision-toolbar \{[^}]*display:flex/s);
  assert.match(css, /\.editor-revision-toolbar \.revision-toggle\[aria-expanded="true"\]/);
  assert.match(css, /\.editor-revision-toolbar,[\s\S]*?\.revision-history-card[\s\S]*?display:\s*none\s*!important/);
});

test('rich text toolbar supports size, bold, italic, underline and four alignments', async () => {
  const editor = await read('../src/features/quotes/RichTextField.jsx');
  const helper = await read('../src/lib/quoteSections.js');
  for (const token of ['Bold', 'Italic', 'Underline', 'AlignLeft', 'AlignCenter', 'AlignRight', 'AlignJustify']) assert.ok(editor.includes(token));
  assert.ok(editor.includes('fontSize: `${current.fontSize}px`'));
  assert.match(helper, /'justify'/);
});


test('deploy build emits an auto-updating service worker and registers it for the GitHub Pages base path', async () => {
  const vite = await read('../vite.config.js');
  const main = await read('../src/main.jsx');
  assert.match(vite, /emitFile\(\{ type: 'asset', fileName: 'sw\.js'/);
  assert.match(vite, /assets\.map\(file => `\.\/\$\{file\}`\)/);
  assert.match(vite, /self\.skipWaiting\(\)/);
  assert.match(vite, /self\.clients\.claim\(\)/);
  assert.match(main, /navigator\.serviceWorker\.register\(`\$\{import\.meta\.env\.BASE_URL\}sw\.js`/);
  assert.match(main, /registration\.update\(\)/);
  assert.match(main, /window\.addEventListener\('online', checkForAppUpdate\)/);
  assert.match(main, /visibilitychange/);
  assert.match(main, /window\.location\.reload\(\)/);
});

test('new quote template has editable fields and no example title, intro or section names', async () => {
  const domain = await read('../src/lib/domain.js');
  const app = await read('../src/App.jsx');
  const editor = await read('../src/features/quotes/QuoteSectionsEditor.jsx');
  assert.match(domain, /title: ''/);
  assert.match(domain, /subtitle: '', intro: ''/);
  assert.match(domain, /sections:\s*\[\]/);
  assert.match(domain, /payment: ''/);
  assert.doesNotMatch(app, /title: parsed\.title \|\| 'Preventivo per fornitura e posa in opera'/);
  assert.doesNotMatch(app, /payment: initial\.payment \|\| '70% a conferma lavoro/);
  assert.doesNotMatch(editor, /LAVORI ELETTRICI|LAVORI IDRAULICI/);
});
