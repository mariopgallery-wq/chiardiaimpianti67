import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { calculateOtsuThreshold, thresholdRgbaPixels } from '../src/lib/planDigitizer.js';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');

test('photo digitizer automatically separates dark plan lines from a bright paper background', () => {
  const histogram = new Uint32Array(256);
  histogram[24] = 100;
  histogram[232] = 900;
  const threshold = calculateOtsuThreshold(histogram);
  assert.equal(threshold, 24);

  const pixels = new Uint8ClampedArray([24, 24, 24, 255, 232, 232, 232, 255]);
  thresholdRgbaPixels(pixels, threshold);
  assert.deepEqual([...pixels], [0, 0, 0, 255, 255, 255, 255, 255]);
});

test('F-Gas plan editor keeps the photo original, adjusts scan contrast, and provides side drawing tools', async () => {
  const component = await read('../src/FgasWorkspace.jsx');
  const styles = await read('../src/fgas.css');

  assert.match(component, /planOriginalImage: safeImageDataUrl\(source\.planOriginalImage/);
  assert.match(component, /canvasToPlanVariants\(canvas\)/);
  assert.match(component, /accept="image\/png,image\/jpeg,image\/webp,image\/heic,image\/heif,application\/pdf/);
  assert.match(component, /fgas-scan-threshold/);
  assert.match(component, /Curva \/ mano libera/);
  assert.match(component, /Linea retta/);
  assert.match(component, /Linea tratteggiata/);
  assert.match(component, /Ripristina originale/);
  assert.match(component, /onUndo=\{undoPlan\} onRedo=\{redoPlan\}/);
  assert.match(styles, /\.fgas-plan-editor-layout\s*\{[^}]*grid-template-columns:minmax\(0,1fr\) 34mm/s);
  assert.match(styles, /\.fgas-mobile-plan-toolbar\s*\{display:none\}/);
});
