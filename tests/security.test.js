import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FILE_LIMITS, assertFileSize, assertSafeImageFile, assertSafePlanImageFile, assertImageDimensions, safeImageDataUrl,
} from '../src/lib/security.js';

test('rejects empty and oversized files before parsing', () => {
  assert.throws(() => assertFileSize({ size: 0 }, 100, 'Backup'), /vuoto/);
  assert.throws(() => assertFileSize({ size: 101 }, 100, 'Backup'), /massima consentita/);
  assert.doesNotThrow(() => assertFileSize({ size: 100 }, 100, 'Backup'));
});

test('accepts only PNG, JPEG and WebP image uploads within the size limit', () => {
  assert.doesNotThrow(() => assertSafeImageFile({ size: 100, type: 'image/png' }, 100));
  assert.throws(() => assertSafeImageFile({ size: 100, type: 'image/svg+xml' }, 100), /PNG, JPG o WebP/);
  assert.throws(() => assertSafeImageFile({ size: 101, type: 'image/png' }, 100), /massima consentita/);
});

test('plan importer accepts bounded camera photos including HEIC and rejects active image formats', () => {
  assert.doesNotThrow(() => assertSafePlanImageFile({ size: 100, type: 'image/jpeg', name: 'foto.jpg' }, 100));
  assert.doesNotThrow(() => assertSafePlanImageFile({ size: 100, type: 'image/heic', name: 'foto.heic' }, 100));
  assert.doesNotThrow(() => assertSafePlanImageFile({ size: 100, type: '', name: 'foto.heif' }, 100));
  assert.throws(() => assertSafePlanImageFile({ size: 100, type: 'image/svg+xml', name: 'plan.svg' }, 100), /PNG, JPG, WebP o HEIC/);
  assert.throws(() => assertSafePlanImageFile({ size: 101, type: 'image/jpeg', name: 'foto.jpg' }, 100), /massima consentita/);
});

test('accepts bounded embedded raster data and rejects remote, SVG and oversized image sources', () => {
  const valid = 'data:image/png;base64,iVBORw0KGgo=';
  assert.equal(safeImageDataUrl(valid), valid);
  assert.equal(safeImageDataUrl('https://attacker.example/pixel.png'), '');
  assert.equal(safeImageDataUrl('data:image/svg+xml;base64,PHN2Zz4='), '');
  assert.equal(safeImageDataUrl('data:image/png;base64,' + 'A'.repeat(500), 100), '');
  assert.equal(safeImageDataUrl('', FILE_LIMITS.storedImageBytes), '');
});

test('rejects invalid and excessive decoded image dimensions', () => {
  assert.doesNotThrow(() => assertImageDimensions(600, 500));
  assert.throws(() => assertImageDimensions(0, 100), /risoluzione/);
  assert.throws(() => assertImageDimensions(10000, 10000), /risoluzione/);
});

test('security-sensitive application paths apply file limits and safe image normalization', async () => {
  const fs = await import('node:fs/promises');
  const app = await fs.readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
  const declaration = await fs.readFile(new URL('../src/DeclarationWorkspace.jsx', import.meta.url), 'utf8');
  const fgas = await fs.readFile(new URL('../src/FgasWorkspace.jsx', import.meta.url), 'utf8');
  const importer = await fs.readFile(new URL('../src/features/quotes/documentImport.js', import.meta.url), 'utf8');
  const domain = await fs.readFile(new URL('../src/lib/domain.js', import.meta.url), 'utf8');
  assert.match(app, /assertFileSize\(file, FILE_LIMITS\.backupBytes/);
  assert.match(declaration, /safeImageDataUrl\(source\.signatures/);
  assert.match(declaration, /assertSafeImageFile\(file, FILE_LIMITS\.signatureBytes/);
  assert.match(fgas, /assertSafePlanImageFile\(file, FILE_LIMITS\.quoteDocumentBytes/);
  assert.match(importer, /FILE_LIMITS\.quoteDocumentBytes/);
  assert.match(importer, /pdf\.numPages > 100/);
  assert.match(domain, /safeImageDataUrl\(settings\.logoData/);
});

test('auth uses PKCE, signup and password recovery require stronger new passwords', async () => {
  const fs = await import('node:fs/promises');
  const supabase = await fs.readFile(new URL('../src/lib/supabase.js', import.meta.url), 'utf8');
  const auth = await fs.readFile(new URL('../src/features/auth/AuthScreens.jsx', import.meta.url), 'utf8');
  assert.match(supabase, /flowType:\s*'pkce'/);
  assert.match(auth, /minLength=\{mode === 'signup' \? 12 : 6\}/);
  assert.match(auth, /password\.length < 12/);
});

test('GitHub Pages workflow reduces token exposure and audits installed dependencies', async () => {
  const fs = await import('node:fs/promises');
  const workflow = await fs.readFile(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8');
  assert.match(workflow, /permissions:\s*\{\}/);
  assert.match(workflow, /persist-credentials:\s*false/);
  assert.match(workflow, /npm audit --audit-level=high/);
  assert.match(workflow, /pages:\s*write/);
  assert.match(workflow, /id-token:\s*write/);
});

test('workspace normalization strips remote and unsupported logo sources from imported data', async () => {
  const { normalizeDb } = await import('../src/lib/domain.js');
  const valid = 'data:image/png;base64,iVBORw0KGgo=';
  assert.equal(normalizeDb({ settings: { logoData: valid } }).settings.logoData, valid);
  assert.equal(normalizeDb({ settings: { logoData: 'https://tracker.example/logo.png' } }).settings.logoData, '');
  assert.equal(normalizeDb({ settings: { logoData: 'data:image/svg+xml;base64,PHN2Zz4=' } }).settings.logoData, '');
});
