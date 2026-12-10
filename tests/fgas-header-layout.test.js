import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const styles = readFileSync(new URL('../src/fgas.css', import.meta.url), 'utf8');
const workspace = readFileSync(new URL('../src/FgasWorkspace.jsx', import.meta.url), 'utf8');

test('F-Gas header divider is constrained to the header border box', () => {
  assert.match(styles, /\.fgas-page-header::after\s*\{[^}]*top:\s*0;[^}]*bottom:\s*0;/s);
  assert.match(styles, /\.fgas-page-header\s*\{[^}]*overflow:\s*hidden/s);
  assert.match(styles, /\.fgas-company-box\s*\{[^}]*border-right:\s*0!important/s);
});

test('F-Gas document title and document number are centered in the right header panel', () => {
  assert.match(styles, /\.fgas-title-box>strong\s*\{[^}]*text-align:\s*center!important/s);
  assert.match(styles, /\.fgas-title-box>strong\s*\{[^}]*padding:\s*0!important/s);
  assert.match(workspace, /N° \{data\.docNo/);
});

test('F-Gas company block is shifted slightly upward while remaining inside the header', () => {
  assert.match(styles, /\.fgas-company-box\s*\{[^}]*transform:\s*translateY\(-\.8mm\)/s);
});
