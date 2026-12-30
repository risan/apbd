import assert from 'node:assert/strict';
import test from 'node:test';
import { checkList, linesOf, readList2025, readList2026, recode, repairOffsets } from './village-fund-parse.js';

const item = (str, x, y, width, turned = 0) => ({ str, width, transform: [8, turned, 0, 8, x, y] });

// The lines of the two lists, with their totals.
const LINES_2026 = [
  '- 986 -',
  'I. RINCIAN DANA DESA REGULER SETIAP DESA TAHUN ANGGARAN 2026',
  '(dalam rupiah)',
  'NO KODE NAMA DESA DANA DESA REGULER',
  '(1) (2) (3) (4)',
  '11 Provinsi Aceh 505.973.000',
  'A 1101 Kab. Aceh Selatan 505.973.000',
  '1 1101012001 Keude Bakongan 237.303.000',
  '2 1101012002 Ujong Mangki 268.670.000',
  'TOTAL DANA DESA REGULER 505.973.000',
  'DANA DESA UNTUK DUKUNGAN IMPLEMENTASI KDMP 34.570.000',
  'INSENTIF DESA TAHUN ANGGARAN BERJALAN 1.000.000',
  'TOTAL DANA DESA 541.543.000',
];
const LINES_2025 = [
  '- 1 -',
  '(dalam ribuan rupiah)',
  'NO KODE NAMA DESA TOTAL',
  '(1) (2) (3) (4) (5) (6) (7) (8)=(4)+(5)+(6)+(7)',
  'I 11 Prov. Aceh -',
  'A 1101 Kab. Aceh Selatan 1.080.232 280.326 - - 1.360.558',
  '1 1101012001 Keude Bakongan 540.116 80.436 - - 620.552',
  '2 1101012002 Ujong Mangki 540.116 199.890 - - 740.006',
  'JUMLAH DANA DESA NASIONAL 1.080.232 280.326 - - 1.360.558',
  'INSENTIF DESA TA BERJALAN - - - - 2.000',
  'TOTAL 1.080.232 280.326 - - 1.362.558',
];
const KNOWN = new Set(['11.01.01.2001', '11.01.01.2002']);

test('the items of a page become its lines, without the watermark', () => {
  const lines = linesOf([
    // A line whose cells differ by half a point, with a space item, a gap and a name that runs into the amount.
    item('607.122', 266, 367, 27),
    item('186', 70, 367.5, 12),
    item(' ', 82, 367.5, 8),
    item('1111052005', 90, 367.5, 40),
    item('Matang Glumpang Dua Meunasah Dayah', 134, 367.5, 140),
    item('TA 2025', 70, 366, 160, 27),
    item('Luar', 134, 359, 15),
    item('Kota', 149, 359, 15),
  ]);

  assert.deepEqual(lines, ['186 1111052005 Matang Glumpang Dua Meunasah Dayah 607.122', 'LuarKota']);
});

test('the list of 2026 has each village, the totals and the parts of the country', () => {
  const list = readList2026(LINES_2026);

  assert.deepEqual(list.villages[0], { code: '11.01.01.2001', name: 'Keude Bakongan', amount: 237303000 });
  assert.deepEqual(
    [...list.totals],
    [
      ['11', 505973000],
      ['11.01', 505973000],
    ],
  );
  assert.deepEqual(list.parts, { villages: 505973000, koperasi: 34570000, incentive: 1000000, total: 541543000 });
  checkList(list, KNOWN, [2, 5]);
});

test('the list of 2025 is in thousands, and the last column is the total', () => {
  const list = readList2025(LINES_2025);

  assert.deepEqual(list.villages[1], { code: '11.01.01.2002', name: 'Ujong Mangki', amount: 740006000 });
  assert.deepEqual(list.parts, { villages: 1360558000, incentive: 2000000, total: 1362558000 });
  checkList(list, KNOWN, [5]);
});

test('a line that we do not know stops the run', () => {
  assert.throws(() => readList2026([...LINES_2026, 'Kecil']), /Unknown line: Kecil/);
  assert.throws(() => readList2025(['3 1101012003 Ujong Padang 540.116 80.436 - 620.552']), /Unknown line/);
});

test('a double or unknown code, and a sum that is not the printed total, stop the run', () => {
  const check = (change, known = KNOWN) => {
    const list = readList2026(LINES_2026);

    change(list);

    return () => checkList(list, known, [2, 5]);
  };

  assert.throws(
    check((list) => list.villages.push(list.villages[0])),
    /Code twice: 11.01.01.2001/,
  );
  assert.throws(
    check(() => {}, new Set(['11.01.01.2001'])),
    /Unknown code: 11.01.01.2002/,
  );
  assert.throws(
    check((list) => list.totals.set('11.01', 1)),
    /11.01: the villages add up to 505973000/,
  );
  assert.throws(
    check((list) => list.totals.delete('11')),
    /11: .* total is undefined/,
  );
  assert.throws(
    check((list) => list.totals.set('11.02', 1)),
    /11.02: the villages add up to undefined/,
  );
  assert.throws(
    check((list) => (list.parts.villages = 1)),
    /The country/,
  );
  assert.throws(
    check((list) => (list.parts.total = 1)),
    /do not add up/,
  );
});

test('a village with a new code gets it by its name in the regency, or by hand', () => {
  const village = (code, name) => ({ code, name, amount: 1 });
  const older = [
    village('11.01.01.2001', 'Keude Bakongan'),
    village('11.01.02.2001', 'Ujong - Mangki'),
    village('11.01.02.2002', 'Jetetkun'),
    village('11.01.02.2003', 'Lost'),
  ];
  const newer = [
    village('11.01.01.2001', 'Keude Bakongan'),
    village('11.01.09.2001', 'Ujong-Mangki'),
    village('11.01.09.2002', 'Yetetko'),
    village('11.02.01.2001', 'Lost'),
  ];
  const known = new Set(newer.map(({ code }) => code));

  assert.deepEqual(
    recode(older, newer, known, { '11.01.02.2002': '11.01.09.2002' }).map(({ code, oldCode }) => [code, oldCode]),
    [
      ['11.01.01.2001', undefined],
      ['11.01.09.2001', '11.01.02.2001'],
      ['11.01.09.2002', '11.01.02.2002'],
      // Another regency is not the same village.
      ['11.01.02.2003', undefined],
    ],
  );
});

test('a table of objects that is a few bytes off gets the right places', () => {
  const pdf = (table, offset) =>
    `%PDF-1.7\n1 0 obj\n<<>>\nendobj\nxref\n0 2\n0000000000 65535 f\r\n${offset} 00000 n\r\ntrailer\nstartxref\n${table}\n%%EOF`;
  const right = pdf('29', '0000000009');

  assert.equal(repairOffsets(Buffer.from(right)).toString(), right);
  assert.equal(repairOffsets(Buffer.from(pdf('33', '0000000013'))).toString(), right);
});
