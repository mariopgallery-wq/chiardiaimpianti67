import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');

test('Supabase workspace schema enables owner-scoped row-level security', async () => {
  const sql = await read('../SUPABASE_SETUP.sql');

  assert.match(sql, /create table if not exists public\.preventivi_workspace/i);
  assert.match(sql, /alter table public\.preventivi_workspace enable row level security/i);

  assert.match(sql, /for select to authenticated\s+using\s*\(\(select auth\.uid\(\)\) = user_id\)/i);
  assert.match(sql, /for insert to authenticated\s+with check\s*\(\(select auth\.uid\(\)\) = user_id\)/i);
  assert.match(sql, /for update to authenticated\s+using\s*\(\(select auth\.uid\(\)\) = user_id\)\s+with check\s*\(\(select auth\.uid\(\)\) = user_id\)/i);

  assert.match(sql, /revoke all on table public\.preventivi_workspace from anon, public/i);
  assert.match(sql, /grant select, insert, update on table public\.preventivi_workspace to authenticated/i);
  assert.doesNotMatch(sql, /grant\s+[^;]*\bto\s+anon\b/i);
});

test('the browser client uses only the publishable Supabase key and PKCE auth flow', async () => {
  const client = await read('../src/lib/supabase.js');

  assert.match(client, /sb_publishable_/);
  assert.match(client, /flowType:\s*'pkce'/);
  assert.doesNotMatch(client, /service_role|sb_secret_/i);
});
