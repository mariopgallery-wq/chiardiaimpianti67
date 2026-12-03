import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const sha256 = (value) => createHash('sha256').update(value).digest('hex');

test('security hardening preserves document markup, print handlers and print styles', async () => {
  const verification = JSON.parse(await read('../VERIFICA-RIFATTORIZZAZIONE.json'));

  for (const [file, expectedHash] of Object.entries(verification.print_sensitive_files_sha256_unchanged)) {
    assert.equal(sha256(await read(`../${file}`)), expectedHash, `${file} must remain byte-for-byte unchanged`);
  }

  const declaration = await read('../src/DeclarationWorkspace.jsx');
  const declarationMarkup = declaration.slice(declaration.indexOf('function PageHeader'), declaration.indexOf('async function prepareSignature'));
  assert.equal(sha256(declarationMarkup), verification.declaration_print_markup_sha256, 'declaration page markup must remain unchanged');
  const declarationPrint = declaration.match(/  const printDocument = \(\) => \{[\s\S]*?\n  \};/)?.[0];
  assert.ok(declarationPrint, 'declaration print handler must exist');
  assert.equal(sha256(declarationPrint), verification.declaration_print_handler_sha256);

  const quoteDocument = await read('../src/features/quotes/QuoteDocument.jsx');
  const quoteBody = quoteDocument.slice(quoteDocument.indexOf('function safeFilenamePart('))
    .replace('export function buildQuotePdfBasename(', 'function buildQuotePdfBasename(')
    .replace('export default function QuoteDocument(', 'function QuoteDocument(')
    .trim();
  assert.equal(sha256(quoteBody), verification.quote_document_component_sha256);

  const app = await read('../src/App.jsx');
  const quotePrint = app.match(/  const printQuote = \(\) => \{[\s\S]*?\n  \};/)?.[0];
  assert.ok(quotePrint, 'quote print handler must exist');
  assert.equal(sha256(quotePrint), verification.quote_print_handler_sha256);

  const importer = await read('../src/features/quotes/documentImport.js');
  const wordLayout = importer.match(/function wordHtmlToLayout\(html\) \{[\s\S]*?\n\}/)?.[0];
  assert.ok(wordLayout, 'Word layout parser must exist');
  assert.equal(sha256(wordLayout), verification.word_layout_parser_sha256);
});
