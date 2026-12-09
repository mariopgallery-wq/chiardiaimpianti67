import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');

test('electrical declaration prints its full unscaled preview in an isolated A4 root', async () => {
  const component = await read('../src/DeclarationWorkspace.jsx');
  const printStyles = await read('../src/declaration-print.css');

  assert.match(component, /getElementById\('declaration-document'\)/);
  assert.match(component, /source\.cloneNode\(true\)/);
  assert.match(component, /printCopy\.id = 'declaration-print-document'/);
  assert.match(component, /field\.style\.setProperty\('background-color', '#fff', 'important'\)/);
  assert.match(component, /field\.style\.setProperty\('background-image', 'repeating-linear-gradient\(to bottom, #fff 0, #fff calc\(4mm - \.25mm\), #aeb9c4 calc\(4mm - \.25mm\), #aeb9c4 4mm\)', 'important'\)/);
  assert.match(component, /field\.style\.setProperty\('color', '#111', 'important'\)/);
  assert.match(component, /printCopy\.querySelector\('\.decl-page > \.decl-fieldline'\).*align-items', 'flex-start'/);
  assert.match(component, /document\.body\.appendChild\(printCopy\)/);
  assert.match(component, /printCopy\.remove\(\)/);
  assert.match(printStyles, /body\.print-declaration-only > #root\s*\{\s*display:\s*none/s);
  assert.match(printStyles, /#declaration-print-document \.decl-page\s*\{[^}]*display:\s*block/s);
  assert.match(printStyles, /break-after:\s*page/);
  assert.match(printStyles, /\.decl-page:last-child\s*\{[^}]*break-after:\s*auto/s);
  assert.match(printStyles, /\.decl-fieldline > span\s*\{[^}]*background-color:\s*#fff[^}]*background-image:\s*repeating-linear-gradient\(to bottom, #fff 0, #fff calc\(4mm - \.25mm\), #aeb9c4 calc\(4mm - \.25mm\), #aeb9c4 4mm\)/s);
  assert.match(printStyles, /\.decl-page:first-child > \.decl-fieldline:first-of-type\s*\{[^}]*align-items:\s*flex-start/s);
});

test('F-Gas declaration prints the complete four-page document without the scaled editor', async () => {
  const component = await read('../src/FgasWorkspace.jsx');
  const printStyles = await read('../src/fgas.css');

  assert.match(component, /getElementById\('fgas-document'\)/);
  assert.match(component, /source\.cloneNode\(true\)/);
  assert.match(component, /printCopy\.id = 'fgas-print-document'/);
  assert.match(component, /document\.body\.appendChild\(printCopy\)/);
  assert.match(component, /printCopy\.remove\(\)/);
  assert.match(component, /<FgasHeader data=\{data\} page=\{1\} total=\{4\}/);
  assert.match(component, /<FgasHeader data=\{data\} page=\{3\} total=\{4\}/);
  assert.match(component, /height:\s*\(1123 \* 4 \+ 42\) \* scale/);
  assert.match(component, /<article className="fgas-page fgas-appendix-page">/);
  assert.match(component, /<article className="fgas-page fgas-legal-page">/);
  assert.match(component, /<article className="fgas-page fgas-plan-page">/);
  assert.match(printStyles, /body\.print-fgas-only>#root\s*\{\s*display:none/s);
  assert.match(printStyles, /#fgas-print-document \.fgas-page\s*\{[^}]*break-after:page/s);
  assert.match(printStyles, /\.fgas-page:last-child\s*\{[^}]*break-after:auto/s);
});

test('F-Gas document number and date remain clear of the header border and page counter', async () => {
  const printStyles = await read('../src/fgas.css');

  assert.match(printStyles, /\.fgas-page-header\s*\{[^}]*height:30mm;min-height:30mm/s);
  assert.match(printStyles, /\.fgas-title-box>strong\s*\{[^}]*margin-bottom:1\.5mm[^}]*border-top:0[^}]*line-height:1\.35/s);
  assert.match(printStyles, /\.fgas-page-index\s*\{[^}]*top:1\.2mm[^}]*bottom:auto[^}]*z-index:2[^}]*background:#fff/s);
  assert.match(printStyles, /body\.print-fgas-only>#fgas-print-document\.fgas-page-header|\.fgas-page-header\s*\{[^}]*position:relative/s);
});

test('new F-Gas documents start without customer, installation, or sample plan data', async () => {
  const component = await read('../src/FgasWorkspace.jsx');

  assert.match(component, /docNo: '', issueDate: '', client: '', taxId: '', address: '', owner: '', ownerTaxId: '',/);
  assert.match(component, /cadastral: '', building: '', plant: '', intervention: '', otherIntervention: '',/);
  assert.match(component, /materials: '', planImage: '', planOriginalImage: '', planName: '', planWidth: 0, planHeight: 0, planThreshold: 128, planDisplayOriginal: false,/);
  assert.doesNotMatch(component, /Mirenghi|MRNFRZ|Via de Rossi|P\.LLA 128|SUB\. 9/);
});

test('F-Gas plans support PDF last-page import, red drawing tools, and unit markers', async () => {
  const component = await read('../src/FgasWorkspace.jsx');

  assert.match(component, /const pageNumber = pdf\.numPages/);
  assert.match(component, /onPointerDown=\{onStart\}/);
  assert.match(component, /onPointerMove=\{onMove\}/);
  assert.match(component, /\['curve', 'Curva \/ mano libera'\]/);
  assert.match(component, /\['straight', 'Linea retta'\]/);
  assert.match(component, /\['dashed', 'Linea tratteggiata'\]/);
  assert.match(component, /\['indoor', 'Unità interna'\]/);
  assert.match(component, /\['outdoor', 'Unità esterna'\]/);
  assert.match(component, /tool === 'eraser'/);
  assert.match(component, /planUndoStack/);
  assert.match(component, /planRedoStack/);
  assert.match(component, /restorePlanOriginal/);
  assert.match(component, /strokeDasharray=\{(?:stroke|drawing)\.dashed/);
});

test('F-Gas declarations persist separately and sanitize embedded plan images and annotations', async () => {
  const app = await read('../src/App.jsx');
  const domain = await read('../src/lib/domain.js');

  assert.match(app, /view === 'fgas' && <FgasWorkspace records=\{db\.fgasDeclarations \|\| \[\]\}/);
  assert.match(app, /updateDb\(previous => \(\{ \.\.\.previous, fgasDeclarations \}\)\)/);
  assert.match(domain, /fgasDeclarations: \[\]/);
  assert.match(domain, /planImage: safeImageDataUrl\(source\.planImage, FILE_LIMITS\.storedImageBytes\)/);
  assert.match(domain, /const strokes = Array\.isArray\(source\.strokes\)/);
  assert.match(domain, /const markers = Array\.isArray\(source\.markers\)/);
});

test('mobile users can open a scrollable drawer with every workspace section', async () => {
  const app = await read('../src/App.jsx');
  const styles = await read('../src/styles.css');

  assert.match(app, /onClick=\{openMobileMenu\}[^>]*aria-controls="mobile-navigation"/);
  assert.match(app, /id="mobile-navigation"[^>]*role="dialog" aria-modal="true"/);
  assert.match(app, /<nav className="mobile-menu-nav"[^>]*>\{menu\.map/);
  assert.match(app, /id: 'fgas', label: 'Dichiarazioni F-Gas'/);
  assert.match(app, /<Menu size=\{19\} \/><span>Menu<\/span>/);
  assert.match(app, /event\.key === 'Escape'/);
  assert.match(styles, /\.mobile-menu-button\{display:inline-flex!important/);
  assert.match(styles, /\.mobile-menu-nav\{[^}]*overflow-y:auto/s);
});
