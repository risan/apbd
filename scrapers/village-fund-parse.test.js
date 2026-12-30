import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkList,
  districtsOf,
  linesOf,
  matchRegister,
  readList2025,
  readList2026,
  repairOffsets,
} from './village-fund-parse.js';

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
const REGISTER = new Map(
  [
    ['11.01.01.2001', 'Keude Bakongan', 'desa'],
    ['11.01.01.2002', 'Ujong Mangki', 'desa'],
    ['11.01.01.2003', 'Ujong Padang', 'desa_adat'],
    ['11.01.01.1001', 'Kota Fajar', 'kelurahan'],
    ['11.01.09.2001', 'Yetetko', 'desa'],
    ['11.02.01.2001', 'Lost', 'desa'],
  ].map(([code, name, type]) => [code, { code, name, type }]),
);
// Both lists with a change in one line, matched and checked as the collector does.
const changed = (lines, from, to) => lines.map((line) => line.replace(from, to));

function collect2025(lines, known) {
  const list = readList2025(lines);

  list.villages = matchRegister(list.villages, REGISTER, known);
  checkList(list, [5]);

  return list;
}

function collect2026(lines) {
  const list = readList2026(lines);

  list.villages = matchRegister(list.villages, REGISTER);
  checkList(list, [2, 5]);

  return list;
}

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
  collect2026(LINES_2026);
});

test('the list of 2025 is in thousands, and the last column is the total', () => {
  const list = collect2025(LINES_2025);

  assert.deepEqual(list.villages[1], { code: '11.01.01.2002', name: 'Ujong Mangki', amount: 740006000 });
  assert.deepEqual(list.parts, { villages: 1360558000, incentive: 2000000, total: 1362558000 });
  assert.deepEqual(list.provinces, ['11']);
});

test('a line that we do not know stops the run', () => {
  assert.throws(() => readList2026([...LINES_2026, 'Kecil']), /Unknown line: Kecil/);
  assert.throws(() => readList2025(['3 1101012003 Ujong Padang 540.116 80.436 - 620.552']), /Unknown line/);
});

test('the four parts of each line of 2025 add up to its total', () => {
  for (const [from, to] of [
    // A village, a regency, the country, and the last line.
    ['80.436 - - 620.552', '80.437 - - 620.552'],
    ['A 1101 Kab. Aceh Selatan 1.080.232', 'A 1101 Kab. Aceh Selatan 1.080.233'],
    ['JUMLAH DANA DESA NASIONAL 1.080.232', 'JUMLAH DANA DESA NASIONAL 1.080.233'],
    ['TOTAL 1.080.232', 'TOTAL 1.080.233'],
  ]) {
    assert.throws(() => readList2025(changed(LINES_2025, from, to)), /four parts do not add up/, from);
  }
});

test('a second, different total of the same place stops the run', () => {
  assert.throws(() => readList2026(['11 Provinsi Aceh 1.000', ...LINES_2026]), /Two totals of 11:/);
  assert.throws(() => readList2026(['A 1101 Kab. Aceh Selatan 1.000', ...LINES_2026]), /Two totals of 11.01:/);
  assert.throws(() => readList2026(['TOTAL DANA DESA REGULER 1.000', ...LINES_2026]), /Two totals of the country/);
  assert.throws(
    () => readList2025(['JUMLAH DANA DESA NASIONAL 1 - - - 1', ...LINES_2025]),
    /Two totals of the country/,
  );
  // The same total again is no problem.
  readList2026(['11 Provinsi Aceh 505.973.000', ...LINES_2026]);
});

test('a double code and a sum that is not the printed total stop the run', () => {
  assert.throws(() => collect2026([...LINES_2026, '3 1101012001 Keude Bakongan 1.000']), /Code twice: 11.01.01.2001/);
  assert.throws(
    () => collect2025([...LINES_2025, '3 1101012001 Keude Bakongan 1 - - - 1']),
    /Code twice: 11.01.01.2001/,
  );
  assert.throws(
    () => collect2026(changed(LINES_2026, 'Selatan 505.973.000', 'Selatan 1.000')),
    /11.01: the villages add up to 505973000/,
  );
  assert.throws(() => collect2026(changed(LINES_2026, '11 Provinsi', '12 Provinsi')), /total is undefined/);
  assert.throws(() => collect2026(changed(LINES_2026, 'REGULER 505.973.000', 'REGULER 1.000')), /The country/);
  assert.throws(() => collect2026(changed(LINES_2026, 'TOTAL DANA DESA 541', 'TOTAL DANA DESA 542')), /do not add up/);
});

test('the lines of the provinces of 2025 are those of the villages', () => {
  for (const [from, to] of [
    ['I 11 Prov', 'I 99 Prov'],
    ['I 11 Prov. Aceh -', '- 9 -'],
  ]) {
    assert.throws(() => collect2025(changed(LINES_2025, from, to)), /The lines of the provinces are/, to);
  }
});

test('a code must be of a village of the register, with the same name', () => {
  for (const [from, to, message] of [
    // Not a code, a code of another village, of a ward, and a name that is not that of the code.
    ['1101012001', '1101012999', /Unknown code: 11.01.01.2999/],
    ['1101012001', '1101012003', /Another name: 11.01.01.2003 Keude Bakongan, not Ujong Padang/],
    ['1101012001', '1101011001', /urban ward/],
    ['Keude Bakongan', 'Keude Bakongan Baru', /Another name/],
  ]) {
    assert.throws(() => collect2025(changed(LINES_2025, from, to)), message, to);
    assert.throws(() => collect2026(changed(LINES_2026, from, to)), message, to);
  }
});

test('a village with another code or name today must be a known case', () => {
  const village = { code: '11.01.02.2001', name: 'Jetetkun', amount: 1 };
  const known = { list_code: '11.01.02.2001', code: '11.01.09.2001', list_name: 'Jetetkun' };

  assert.deepEqual(matchRegister([village], REGISTER, [known]), [
    { code: '11.01.09.2001', name: 'Jetetkun', amount: 1, oldCode: '11.01.02.2001' },
  ]);
  assert.throws(() => matchRegister([village], REGISTER), /Unknown code/);
  // The case is of another name, is in another regency, or is not used.
  assert.throws(() => matchRegister([{ ...village, name: 'Tomor' }], REGISTER, [known]), /Another name/);
  assert.throws(() => matchRegister([village], REGISTER, [{ ...known, code: '11.02.01.2001' }]), /Unknown code/);
  assert.throws(() => matchRegister([], REGISTER, [known]), /not in the list: 11.01.02.2001/);
});

test('each kecamatan of the villages has one name', () => {
  const villages = [{ code: '11.01.02.2001' }, { code: '11.01.01.2001' }];
  const bakongan = { code: '11.01.01', name: 'Bakongan' };
  const kluet = { code: '11.01.02', name: 'Kluet Utara' };

  assert.deepEqual(districtsOf(villages, [bakongan, kluet, { code: '11.01.03', name: 'Kluet Selatan' }]), [
    bakongan,
    kluet,
  ]);
  assert.throws(() => districtsOf(villages, [bakongan]), /No name of the kecamatan 11.01.02/);
  assert.throws(() => districtsOf(villages, [bakongan, { ...kluet, name: '' }]), /No name/);
  assert.throws(() => districtsOf(villages, [bakongan, bakongan, kluet]), /Kecamatan twice: 11.01.01/);
});

test('a table of objects that is a few bytes off gets the right places', () => {
  const pdf = (table, offset) =>
    `%PDF-1.7\n1 0 obj\n<<>>\nendobj\nxref\n0 2\n0000000000 65535 f\r\n${offset} 00000 n\r\ntrailer\nstartxref\n${table}\n%%EOF`;
  const right = pdf('29', '0000000009');

  assert.equal(repairOffsets(Buffer.from(right)).toString(), right);
  assert.equal(repairOffsets(Buffer.from(pdf('33', '0000000013'))).toString(), right);
});
