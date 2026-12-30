import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { download, filesOfIndex } from './village-fund-files.js';

// No test asks a real server: `fetch` gives this answer.
const answer = (t, body, status = 200) =>
  t.mock.method(globalThis, 'fetch', async () => new Response(body, { status }));

async function folder(t) {
  const directory = await mkdtemp(path.join(tmpdir(), 'village-fund-'));

  t.after(() => rm(directory, { recursive: true }));

  return directory;
}

test('only a PDF is kept, and a kept file is not asked for again', async (t) => {
  const directory = await folder(t);
  const file = path.join(directory, 'list.pdf');
  const fetch = answer(t, '<html>Maintenance</html>');

  await assert.rejects(download('https://example.invalid/list.pdf', file), /Not a PDF/);
  assert.deepEqual(readdirSync(directory), []);

  fetch.mock.mockImplementation(async () => new Response('Gone', { status: 404 }));
  await assert.rejects(download('https://example.invalid/list.pdf', file), /404/);
  assert.equal(existsSync(file), false);

  fetch.mock.mockImplementation(async () => new Response('%PDF-1.7 list'));
  await download('https://example.invalid/list.pdf', file);
  assert.equal(await readFile(file, 'utf8'), '%PDF-1.7 list');

  await writeFile(file, '%PDF-1.7 old');
  await download('https://example.invalid/list.pdf', file);
  assert.equal(fetch.mock.callCount(), 3);
});

test('the index gives each file once, and must have all of them', async (t) => {
  const PATTERN = /https:\/\/example\.invalid\/[A-Za-z]+\.pdf/g;
  const page = 'https://example.invalid/b.pdf https://example.invalid/a.pdf https://example.invalid/b.pdf';
  const fetch = answer(t, page);

  assert.deepEqual(await filesOfIndex('https://example.invalid/', PATTERN, 2), [
    'https://example.invalid/a.pdf',
    'https://example.invalid/b.pdf',
  ]);

  fetch.mock.mockImplementation(async () => new Response(page));
  await assert.rejects(filesOfIndex('https://example.invalid/', PATTERN, 3), /2 files on .*, not 3/);

  fetch.mock.mockImplementation(async () => new Response(page, { status: 500 }));
  await assert.rejects(filesOfIndex('https://example.invalid/', PATTERN, 2), /500/);
});
