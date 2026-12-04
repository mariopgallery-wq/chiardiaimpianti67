import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');

test('declaration printing sends the full unscaled preview to an isolated print root', async () => {
  const component = await read('../src/DeclarationWorkspace.jsx');
  const printStyles = await read('../src/declaration-print.css');

  assert.match(component, /getElementById\('declaration-document'\)/);
  assert.match(component, /source\.cloneNode\(true\)/);
  assert.match(component, /printCopy\.id = 'declaration-print-document'/);
  assert.match(component, /document\.body\.appendChild\(printCopy\)/);
  assert.match(component, /printCopy\.remove\(\)/);
  assert.match(printStyles, /body\.print-declaration-only > #root\s*\{\s*display:\s*none/s);
  assert.match(printStyles, /#declaration-print-document \.decl-page\s*\{[^}]*display:\s*block/s);
  assert.match(printStyles, /break-after:\s*page/);
  assert.match(printStyles, /\.decl-page:last-child\s*\{[^}]*break-after:\s*auto/s);
});
