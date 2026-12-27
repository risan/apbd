// No test here asks the real portal: `fetch` is replaced in all of them.
import assert from 'node:assert/strict';
import test from 'node:test';
import { isList, isWorkbook, request, requestBudget } from './portal.js';

const FILE = '<Workbook></Workbook>';
const PAGE = '<html>Keterangan: Data</html>';

// Answers with each of `answers` in turn, and then with the last one. A number is an error of the server.
function mockPortal(t, answers) {
  const asked = [];

  t.mock.method(globalThis, 'setTimeout', (go) => queueMicrotask(go));
  t.mock.method(globalThis, 'fetch', async (url) => {
    const answer = answers[Math.min(asked.length, answers.length - 1)];

    asked.push(url);

    if (answer === 'timeout') {
      throw new Error('timeout');
    }

    return typeof answer === 'number' ? new Response('', { status: answer }) : new Response(answer);
  });

  return asked;
}

test('a request that fails is tried again', async (t) => {
  const asked = mockPortal(t, ['timeout', '<html>maintenance</html>', FILE]);

  assert.equal(await request('file', isWorkbook), FILE);
  assert.equal(asked.length, 3);
});

test('the attempts have an end, also with different errors', async (t) => {
  const asked = mockPortal(t, ['timeout', 'timeout', 500]);

  await assert.rejects(request('file', isWorkbook), /500/);
  assert.equal(asked.length, 3);
});

test('a page replaces only a file that the portal is known not to have', async (t) => {
  const asked = mockPortal(t, [500, 500, PAGE]);

  assert.deepEqual(await requestBudget('2016', '26', '13'), { type: 'html', text: PAGE });
  assert.match(asked[2], /data\/apbd/);
});

test('any other problem with a file never leads to a page', async (t) => {
  for (const [answer, year, province] of [
    [500, '2026', '10'],
    [500, '2023', '26'],
    [500, '2016', '--'],
    ['timeout', '2016', '26'],
    [503, '2016', '26'],
    ['<html>maintenance</html>', '2016', '26'],
  ]) {
    const asked = mockPortal(t, [answer]);

    await assert.rejects(requestBudget(year, province, '13'));
    assert.ok(asked.every((url) => url.includes('csv_apbd')));
    t.mock.restoreAll();
  }
});

test('an error or half a list is not a list', () => {
  assert.ok(isList('[]'));
  assert.ok(isList('{"01":"Kab. Bandung"}'));
  assert.ok(!isList('{"01":"Kab. Ban'));
  assert.ok(!isList('<html></html>'));
  assert.ok(!isList('null'));
  assert.ok(!isList('{}'));
  assert.ok(!isList('["Kab. Bandung"]'));
  assert.ok(!isList('{"error":{"code":500}}'));
});
