// Runs the two scripts in a temporary folder, with a portal that has not opened the new year yet, as each January.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

// The provinces are the only thing that the portal has. Any other address stops the script.
const PORTAL = `globalThis.fetch = async (url) => {
  if (!url.endsWith('provinsi/2027')) {
    console.error('asked for ' + url);
    process.exit(3);
  }

  return new Response('[]');
};`;

test('a year that is not open yet does not stop the other years, but a year that is gone does', (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'apbd-'));
  const run = (script) =>
    spawnSync(
      process.execPath,
      ['--import', `data:text/javascript,${encodeURIComponent(PORTAL)}`, `scrapers/${script}.js`, '2027'],
      { cwd: root, encoding: 'utf8' },
    );

  t.after(() => rmSync(root, { recursive: true }));

  for (const file of ['scrapers', 'src/lib', 'data/regions.csv', 'package.json']) {
    cpSync(file, path.join(root, file), { recursive: true });
  }

  const downloaded = run('download');

  assert.equal(downloaded.status, 0, downloaded.stderr);

  const built = run('build');

  assert.equal(built.status, 0, built.stderr);
  assert.match(built.stdout, /2027: no budgets yet/);

  // A download that stopped before the first province.
  writeFileSync(path.join(root, 'raw/2027/provinces.json'), '{"11":"Provinsi Aceh"}');
  assert.match(run('build').stderr, /ENOENT.*--\.--\.xml/);

  writeFileSync(path.join(root, 'raw/2027/provinces.json'), '[]');
  mkdirSync(path.join(root, 'data/budgets'), { recursive: true });
  writeFileSync(path.join(root, 'data/budgets/2027.csv'), 'code,account,plan,actual\n11,spending,5,1\n');
  assert.match(run('build').stderr, /no budget any more for 11/);
});
