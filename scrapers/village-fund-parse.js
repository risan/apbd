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
  const list = { villages: [], totals: new Map(), parts: {} };

  for (const line of lines) {
    const kind = kinds.find(([pattern]) => pattern.test(line));

    if (!kind) {
      throw new Error(`Unknown line: ${line}`);
    }

    kind[1]?.(list, kind[0].exec(line));
  }

  return list;
}

const village = (factor) => (list, match) => {
  list.villages.push({ code: dotted(match[1]), name: match[2], amount: amountOf(match.at(-1)) * factor });
};

const total = (factor) => (list, match) => {
  list.totals.set(dotted(match[1]), amountOf(match.at(-1)) * factor);
};

// A total of the whole country: `villages` is what the villages add up to, and `total` has all parts.
const part = (name, factor) => (list, match) => {
  list.parts[name] = amountOf(match.at(-1)) * factor;
};

// PMK 7/2026, part I of the annex: number, code, name, and the amount in rupiah.
const KINDS_2026 = [
  [new RegExp(String.raw`^\d+ (\d{10}) (.+) ${AMOUNT}$`), village(1)],
  [new RegExp(String.raw`^(?:[A-Z]+ )?(\d{4}) (.+) ${AMOUNT}$`), total(1)],
  [new RegExp(String.raw`^(\d{2}) Provinsi (.+) ${AMOUNT}$`), total(1)],
  [new RegExp(String.raw`^TOTAL DANA DESA REGULER ${AMOUNT}$`), part('villages', 1)],
  [new RegExp(String.raw`^DANA DESA UNTUK DUKUNGAN IMPLEMENTASI KDMP ${AMOUNT}$`), part('koperasi', 1)],
  [new RegExp(String.raw`^INSENTIF DESA TAHUN ANGGARAN BERJALAN ${AMOUNT}$`), part('incentive', 1)],
  [new RegExp(String.raw`^TOTAL DANA DESA ${AMOUNT}$`), part('total', 1)],
  [/^(?:- \d+ -|I\. RINCIAN DANA DESA .*|\(dalam rupiah\)|NO KODE NAMA DESA .*|\(1\) \(2\) \(3\) \(4\))$/],
];

// The lists of DJPK of October 2024: five numbers in thousands of rupiah. The last one is the total.
const FIVE = Array.from({ length: 5 }, () => AMOUNT).join(' ');
const KINDS_2025 = [
  [new RegExp(String.raw`^\d+ (\d{10}) (.+?) ${FIVE}$`), village(1000)],
  [new RegExp(String.raw`^[A-Z]+ (\d{4}) (.+?) ${FIVE}$`), total(1000)],
  [new RegExp(String.raw`^JUMLAH DANA DESA NASIONAL ${FIVE}$`), part('villages', 1000)],
  [new RegExp(String.raw`^INSENTIF DESA TA BERJALAN ${FIVE}$`), part('incentive', 1000)],
  [new RegExp(String.raw`^TOTAL ${FIVE}$`), part('total', 1000)],
  // The provinces have no total in these lists.
  [/^[IVXL]+ \d{2} Prov\. .+ -$/],
  [/^(?:File ini .*|- \d+ -|\(dalam ribuan rupiah\)|ALOKASI ?.*|NO KODE .*|DASAR .*|\(1\) .*|Pagu definitif .*)$/],
];

export const readList2026 = (lines) => readLines(lines, KINDS_2026);
export const readList2025 = (lines) => readLines(lines, KINDS_2025);

const letters = (name) => name.toLowerCase().replaceAll(/[^a-z]/g, '');

// DJPK made its lists before some districts were split, so some villages have a code that is not in use any more. Such
// a village gets the code of the village of its regency that only the newer list has, with the same name, or the code
// of `byHand`. It keeps the old code as `oldCode`.
export function recode(older, newer, known, byHand) {
  const codes = new Set(older.map(({ code }) => code));
  const fresh = newer.filter(({ code }) => !codes.has(code));

  return older.map((village) => {
    if (known.has(village.code)) {
      return village;
    }

    const same = fresh.filter(
      ({ code, name }) => code.slice(0, 5) === village.code.slice(0, 5) && letters(name) === letters(village.name),
    );
    const code = byHand[village.code] ?? (same.length === 1 ? same[0].code : undefined);

    return code ? { ...village, code, oldCode: village.code } : village;
  });
}

// Stops when a code is double or unknown, or when a sum is not the printed total. `levels` are the lengths of the codes
// that the list has a printed total for: 2 for the provinces, 5 for the regencies.
export function checkList({ villages, totals, parts }, known, levels) {
  const sums = new Map();
  const codes = new Set();
  let sum = 0;

  for (const { code, amount } of villages) {
    if (codes.has(code)) {
      throw new Error(`Code twice: ${code}`);
    }

    if (!known.has(code)) {
      throw new Error(`Unknown code: ${code}`);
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
