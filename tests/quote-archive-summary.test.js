import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');

test('quote archive shows a compact work summary under each customer name', async () => {
  const app = await read('../src/App.jsx');
  const styles = await read('../src/styles.css');

  assert.match(app, /quoteWorkSummary\(q\)/);
  assert.match(app, /<strong className="table-client">\{q\.client\}<\/strong><span className="quote-summary-text"/);
  assert.match(styles, /\.quote-summary-text\s*\{[^}]*-webkit-line-clamp:2/s);
  assert.match(styles, /\.quote-summary-text\s*\{[^}]*overflow-wrap:anywhere/s);
});
