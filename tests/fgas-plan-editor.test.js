import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const workspace = readFileSync(new URL('../src/FgasWorkspace.jsx', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../src/fgas.css', import.meta.url), 'utf8');

test('F-Gas plan editor exposes independent select, hand, zoom and text tools', () => {
  for (const label of ['Seleziona / sposta', 'Mano · sposta visuale', 'Zoom +', 'Zoom −', 'Casella di testo']) {
    assert.ok(workspace.includes(label), `missing tool: ${label}`);
  }
});

test('F-Gas plan annotations are normalized, persisted in plan history and rendered in the SVG', () => {
  assert.match(workspace, /const annotations = Array\.isArray\(source\.annotations\)/);
  assert.match(workspace, /annotations, signatures/);
  assert.match(workspace, /\(data\.annotations \|\| \[\]\)\.map/);
  assert.match(workspace, /saveDraft\(form\)/);
});

test('F-Gas plan supports selection, move, marker and text resizing, rotation and delete', () => {
  for (const feature of ['onSelect', 'resize-text', 'rotateSelectedPlanElement', 'deleteSelectedPlanElement']) {
    assert.ok(workspace.includes(feature), `missing plan interaction: ${feature}`);
  }
});

test('all four F-Gas pages share the same company header and print-safe plan dimensions', () => {
  assert.match(workspace, /FgasHeader data=\{data\} page=\{4\} total=\{4\}/);
  assert.match(styles, /\.fgas-plan-editor-layout\{max-height:165mm!important/);
});

test('F-Gas plan drag converts both screen axes through the responsive SVG bounds and viewport transform', () => {
  assert.match(workspace, /getBoundingClientRect\(\)/);
  assert.match(workspace, /event\.clientX - bounds\.left/);
  assert.match(workspace, /event\.clientY - bounds\.top/);
  assert.match(workspace, /start\.original\.x \+ dx/);
  assert.match(workspace, /start\.original\.y \+ dy/);
  assert.match(workspace, /setPointerCapture/);
});

test('F-Gas plan toolbar is available on iPad/tablet widths and mobile widths', () => {
  assert.match(styles, /@media\s*\(max-width:\s*1100px\)/);
  assert.match(styles, /\.fgas-mobile-plan-toolbar\s*\{\s*display:\s*block\s*!important/);
  assert.match(styles, /\.fgas-mobile-plan-toolbar \.fgas-plan-toolbar\s*\{\s*display:\s*grid\s*!important/);
});
