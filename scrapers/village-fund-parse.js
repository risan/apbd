// Reads the lists of Dana Desa by village from the lines of text of the official PDFs, and checks them.

// The PDFs of 2025 got other line ends after they were made, so the table that says where each object starts is a few
// bytes off. PDF.js then guesses, and can find only the PDF of the stamp inside the file: one empty page. This puts
// the right places in the table. A file with a right table stays as it is.
export function repairOffsets(bytes) {
  const file = Buffer.from(bytes);
  const text = file.toString('latin1');
  const table = [...text.matchAll(/(?<!start)xref\r?\n0 (\d+)[ \r\n]+/g)].at(-1);
  const pointer = [...text.matchAll(/startxref\r?\n(\d+)/g)].at(-1);

  if (!table || !pointer || Number(pointer[1]) === table.index) {
    return file;
  }

  let entry = table.index + table[0].length;

  for (let number = 0; number < Number(table[1]); number += 1, entry += 20) {
    const [, offset, generation, use] = /^(\d{10}) (\d{5}) ([nf])/.exec(text.slice(entry, entry + 18));
    const header = `${number} ${Number(generation)} obj`;

    if (use === 'f' || text.startsWith(header, Number(offset))) {
      continue;
    }

    const found = [...text.matchAll(new RegExp(`(?<![0-9])${header}`, 'g'))]
      .map((match) => match.index)
      .sort((a, b) => Math.abs(a - offset) - Math.abs(b - offset))[0];

    file.write(String(found).padStart(10, '0'), entry, 'latin1');
  }

  file.write(
    String(table.index).padStart(pointer[1].length, '0'),
    pointer.index + pointer[0].length - pointer[1].length,
  );

  return file;
}

// The cells of one line of a table can differ by half a point in height. Two lines differ by about eight.
const SAME_LINE = 3;

// The lines of a page, from the items of `getTextContent` of PDF.js. Turned text is the watermark across the table.
export function linesOf(items) {
  const lines = [];

  for (const item of items
    .filter(({ transform }) => transform[1] === 0)
    .sort((a, b) => b.transform[5] - a.transform[5])) {
    const line = lines.at(-1);

    if (line && line.y - item.transform[5] <= SAME_LINE) {
      line.items.push(item);
    } else {
      lines.push({ y: item.transform[5], items: [item] });
    }
  }

  return lines.map((line) => textOf(line.items)).filter(Boolean);
}

// Some files have no space between two cells of a table: only a gap, or a long name that runs into the next cell.
const GAP = 1;

function textOf(items) {
  let text = '';
  let end;

  for (const { str, width, transform } of items.sort((a, b) => a.transform[4] - b.transform[4])) {
    text += Math.abs(transform[4] - end) > GAP ? ` ${str}` : str;
    end = transform[4] + width;
  }

  return text.replaceAll(/\s+/g, ' ').trim();
}

// `1101012001` in the lists is `11.01.01.2001` in the codes of the Ministry of Home Affairs.
const dotted = (code) =>
  [code.slice(0, 2), code.slice(2, 4), code.slice(4, 6), code.slice(6)].filter(Boolean).join('.');

const amountOf = (text) => (text === '-' ? 0 : Number(text.replaceAll('.', '')));

const AMOUNT = String.raw`(\d{1,3}(?:\.\d{3})*|-)`;

// Each line of a table page must be one of these, so no village and no part of a name gets lost.
function readLines(lines, kinds) {
  const list = { villages: [], totals: new Map(), parts: {}, provinces: [] };

  for (const line of lines) {
    const kind = kinds.find(([pattern]) => pattern.test(line));

    if (!kind) {
      throw new Error(`Unknown line: ${line}`);
    }

    kind[1]?.(list, kind[0].exec(line));
  }

  return list;
}

// The last number of a line.
const lastOf = (match) => amountOf(match.at(-1));

// The last number of a line of 2025, which must be the sum of the four parts before it.
function sumOfFour(match) {
  const [first, second, third, fourth, sum] = match.slice(-5).map(amountOf);

  if (first + second + third + fourth !== sum) {
    throw new Error(`The four parts do not add up to the total: ${match[0]}`);
  }

  return sum;
}

const village = (amount, factor) => (list, match) => {
  list.villages.push({ code: dotted(match[1]), name: match[2], amount: amount(match) * factor });
};

// A total is printed once, or again with the same number.
function once(printed, value, place) {
  if (printed !== undefined && printed !== value) {
    throw new Error(`Two totals of ${place}: ${printed} and ${value}`);
  }

  return value;
}

const total = (amount, factor) => (list, match) => {
  const code = dotted(match[1]);

  list.totals.set(code, once(list.totals.get(code), amount(match) * factor, code));
};

// A total of the whole country: `villages` is what the villages add up to, and `total` has all parts.
const part = (name, amount, factor) => (list, match) => {
  list.parts[name] = once(list.parts[name], amount(match) * factor, `the country (${name})`);
};

// PMK 7/2026, part I of the annex: number, code, name, and the amount in rupiah.
const KINDS_2026 = [
  [new RegExp(String.raw`^\d+ (\d{10}) (.+) ${AMOUNT}$`), village(lastOf, 1)],
  [new RegExp(String.raw`^(?:[A-Z]+ )?(\d{4}) (.+) ${AMOUNT}$`), total(lastOf, 1)],
  [new RegExp(String.raw`^(\d{2}) Provinsi (.+) ${AMOUNT}$`), total(lastOf, 1)],
  [new RegExp(String.raw`^TOTAL DANA DESA REGULER ${AMOUNT}$`), part('villages', lastOf, 1)],
  [new RegExp(String.raw`^DANA DESA UNTUK DUKUNGAN IMPLEMENTASI KDMP ${AMOUNT}$`), part('koperasi', lastOf, 1)],
  [new RegExp(String.raw`^INSENTIF DESA TAHUN ANGGARAN BERJALAN ${AMOUNT}$`), part('incentive', lastOf, 1)],
  [new RegExp(String.raw`^TOTAL DANA DESA ${AMOUNT}$`), part('total', lastOf, 1)],
  [/^(?:- \d+ -|I\. RINCIAN DANA DESA .*|\(dalam rupiah\)|NO KODE NAMA DESA .*|\(1\) \(2\) \(3\) \(4\))$/],
];

// The lists of DJPK of October 2024: four parts and their total, in thousands of rupiah.
const FIVE = Array.from({ length: 5 }, () => AMOUNT).join(' ');
const KINDS_2025 = [
  [new RegExp(String.raw`^\d+ (\d{10}) (.+?) ${FIVE}$`), village(sumOfFour, 1000)],
  [new RegExp(String.raw`^[A-Z]+ (\d{4}) (.+?) ${FIVE}$`), total(sumOfFour, 1000)],
  [new RegExp(String.raw`^JUMLAH DANA DESA NASIONAL ${FIVE}$`), part('villages', sumOfFour, 1000)],
  // What was to be shared out during the year has no parts.
  [new RegExp(String.raw`^INSENTIF DESA TA BERJALAN - - - - ${AMOUNT}$`), part('incentive', lastOf, 1000)],
  // The last line repeats the four parts of the villages, and its total has the incentive too.
  [
    new RegExp(String.raw`^TOTAL ${FIVE}$`),
    (list, match) => {
      const parts = match.slice(1, 5).reduce((sum, text) => sum + amountOf(text), 0);

      if (parts * 1000 !== list.parts.villages) {
        throw new Error(`The four parts do not add up to the total of the villages: ${match[0]}`);
      }

      part('total', lastOf, 1000)(list, match);
    },
  ],
  // The provinces have no total in these lists.
  [/^[IVXL]+ (\d{2}) Prov\. .+ -$/, (list, match) => list.provinces.push(match[1])],
  [/^(?:File ini .*|- \d+ -|\(dalam ribuan rupiah\)|ALOKASI ?.*|NO KODE .*|DASAR .*|\(1\) .*|Pagu definitif .*)$/],
];

export const readList2026 = (lines) => readLines(lines, KINDS_2026);
export const readList2025 = (lines) => readLines(lines, KINDS_2025);

const letters = (name) => name.toLowerCase().replaceAll(/[^a-z0-9]/g, '');

// Gives each village of a list its code of today. The code must be of a village (desa) of the register, with the same
// name. A list can be older than a code or a name, so `known` has each such case: the code and the name in the list,
// and the code today, in the same regency.
export function matchRegister(villages, register, known = []) {
  const cases = new Map(known.map((row) => [row.list_code, row]));
  const used = new Set();

  const matched = villages.map((village) => {
    const listed = cases.get(village.code);
    const code = listed?.code ?? village.code;
    const today = register.get(code);

    if (register.get(village.code)?.type === 'kelurahan') {
      throw new Error(`An urban ward (kelurahan) gets no Dana Desa: ${village.code} ${village.name}`);
    }

    if (!today || today.type === 'kelurahan' || code.slice(0, 5) !== village.code.slice(0, 5)) {
      throw new Error(`Unknown code: ${village.code} ${village.name}`);
    }

    if (letters(village.name) !== letters(listed?.list_name ?? today.name)) {
      throw new Error(`Another name: ${village.code} ${village.name}, not ${listed?.list_name ?? today.name}`);
    }

    used.add(listed);

    return code === village.code ? village : { ...village, code, oldCode: village.code };
  });

  const unused = known.filter((row) => !used.has(row));

  if (unused.length) {
    throw new Error(`Known cases that are not in the list: ${unused.map((row) => row.list_code).join(', ')}`);
  }

  return matched;
}

// Stops when a code is double, or when a sum is not the printed total. `levels` are the lengths of the codes that the
// list has a printed total for: 2 for the provinces, 5 for the regencies. A list without province totals must still
// have a line for each of its provinces.
export function checkList({ villages, totals, parts, provinces }, levels) {
  const sums = new Map();
  const codes = new Set();
  let sum = 0;

  for (const { code, amount } of villages) {
    if (codes.has(code)) {
      throw new Error(`Code twice: ${code}`);
    }

    if (!(amount > 0)) {
      throw new Error(`No amount: ${code}`);
    }

    codes.add(code);
    sum += amount;

    for (const length of levels) {
      const region = code.slice(0, length);

      sums.set(region, (sums.get(region) ?? 0) + amount);
    }
  }

  if (!levels.includes(2)) {
    const expected = [...new Set([...codes].map((code) => code.slice(0, 2)))].sort().join(', ');
    const printed = provinces.toSorted().join(', ');

    if (printed !== expected) {
      throw new Error(`The lines of the provinces are ${printed}, the villages are of ${expected}`);
    }
  }

  for (const region of new Set([...sums.keys(), ...totals.keys()])) {
    if (sums.get(region) !== totals.get(region)) {
      throw new Error(
        `${region}: the villages add up to ${sums.get(region)}, the printed total is ${totals.get(region)}`,
      );
    }
  }

  if (sum !== parts.villages) {
    throw new Error(`The country: the villages add up to ${sum}, the printed total is ${parts.villages}`);
  }

  const { total: all, ...others } = parts;

  if (Object.values(others).reduce((a, b) => a + b, 0) !== all) {
    throw new Error(`The parts ${JSON.stringify(others)} do not add up to the printed total ${all}`);
  }
}

// The kecamatan of the villages, from the list of Wilayah ID, which must have each of them once and with a name.
export function districtsOf(villages, districts) {
  const byCode = new Map();

  for (const district of districts) {
    if (byCode.has(district.code)) {
      throw new Error(`Kecamatan twice: ${district.code}`);
    }

    byCode.set(district.code, district);
  }

  return [...new Set(villages.map(({ code }) => code.slice(0, 8)))].sort().map((code) => {
    const district = byCode.get(code);

    if (!district?.name) {
      throw new Error(`No name of the kecamatan ${code}`);
    }

    return district;
  });
}
