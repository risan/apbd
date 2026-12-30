import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localizeHref, unlocalizedPath } from './i18n.js';

test('page links get the locale prefix and file links do not', () => {
  assert.equal(localizeHref('/daerah/', 'en'), '/en/daerah/');
  assert.equal(localizeHref('/daerah/kab-bandung/', 'en'), '/en/daerah/kab-bandung/');
  assert.equal(localizeHref('/?tahun=2019', 'en'), '/en/?tahun=2019');
  assert.equal(localizeHref('/api/regions/32.04.json', 'en'), '/api/regions/32.04.json');
  assert.equal(localizeHref('/daerah/aceh/', 'id'), '/daerah/aceh/');
  assert.equal(localizeHref('/dana-desa/', 'en'), '/en/dana-desa/');
  assert.equal(localizeHref('/dana-desa/kab-bandung/', 'en'), '/en/dana-desa/kab-bandung/');
  assert.equal(localizeHref('/belanja-ipm/?daerah=32.73', 'en'), '/en/belanja-ipm/?daerah=32.73');
  assert.equal(unlocalizedPath('/en/daerah/'), '/daerah/');
});
