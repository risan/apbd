# APBD

Where the money of every region in Indonesia comes from, and what it pays for: [apbd.datatins.com](https://apbd.datatins.com). It has the budgets (APBD) of 38 provinces and 508 cities and regencies since 2011: the plan, and what they really received and spent. It also has the [Dana Desa](https://apbd.datatins.com/dana-desa/) (village fund) of each village in 2025 and 2026, and [the spending per person next to the human development index](https://apbd.datatins.com/belanja-ipm/) (IPM) of each region.

The numbers come from the [Portal Data SIKD](https://djpk.kemenkeu.go.id/portal/data/apbd) of DJPK, Ministry of Finance. This is an independent project, not one of the government.

## Get the Data

| What | Where |
|---|---|
| Everything | [`/download/apbd.zip`](https://apbd.datatins.com/download/apbd.zip) |
| All budgets of one year | `/csv/<year>.csv`, such as [`/csv/2025.csv`](https://apbd.datatins.com/csv/2025.csv) |
| The regions | [`/csv/regions.csv`](https://apbd.datatins.com/csv/regions.csv) |
| Dana Desa of each village | [`/csv/village-fund.csv`](https://apbd.datatins.com/csv/village-fund.csv) |
| The official name of each line | [`/csv/accounts.csv`](https://apbd.datatins.com/csv/accounts.csv) |
| The main numbers of all regions in one year | `/api/years/<year>.json`, such as [`/api/years/2025.json`](https://apbd.datatins.com/api/years/2025.json) |
| All years of one region | `/api/regions/<code>.json`, such as [`/api/regions/32.73.json`](https://apbd.datatins.com/api/regions/32.73.json) |

No key and no login, and any site can use the files. `/api/wilayah/<code>.json` has a few main numbers of a region as ready texts, for the pages of [Wilayah ID](https://wilayah.datatins.com).

The columns of the CSV of a year:

| Column | Meaning |
|---|---|
| `code` | The region code of the Ministry of Home Affairs, as in [Wilayah ID](https://github.com/risan/wilayah-id). Read it as text: as a number, `11.10` turns into `11.1` |
| `account` | The line of the budget, such as `staff`. `accounts.csv` has its official name, and the line that includes it |
| `plan` | The plan in rupiah |
| `actual` | What the region received or spent, in rupiah |

## Dana Desa

`data/village-fund/` has the Dana Desa of each village, in rupiah:

- `2026.csv`: the regular Dana Desa of each village, from part I of the annex of [PMK 7/2026](https://jdih.kemenkeu.go.id/api/download/78d0134f-e7c2-4071-926e-9c48a0c05bfb/2026pmkeuangan007.pdf). A village of Wilayah ID without an amount there has an empty cell. Article 17 counts 75,266 villages, and 75,260 of them get Dana Desa. Urban wards (kelurahan) get no Dana Desa and are not in the files.
- `2025.csv`: from the [lists of DJPK](https://djpk.kemenkeu.go.id/?p=57440) of October 2024, one PDF for each province, in thousands of rupiah. The codes and amounts are equal to the annex of [PMK 108/2024](https://jdih.kemenkeu.go.id/api/download/cfc17321-71d4-4f54-8b8b-065dfbe1012b/2024pmkeuangan108.pdf) for every village. `old_code` is the code in the list, when the village has another one today.
- `totals.csv`: the totals of the country that the lists print. `villages` is the part with an amount for each village.
- `districts.csv`: the code and the name of each kecamatan in the files, copied from `data/districts.csv` of Wilayah ID.

The CSV file of the site, `village-fund.csv`, has both years side by side: `amount_2025` and `regular_amount_2026`. The two are not the same thing, see below. The names are written as in the lists.

`scrapers/village-fund.js` saves nothing when:

- a line of a PDF is not known;
- a code is double, or is not of a village (desa) of Wilayah ID with the same name. `scrapers/village-codes-2025.csv` has the villages of the list of 2025 that have another code or name today;
- the villages do not add up to the printed total of a regency, of a province (only the list of 2026 has these) or of the country;
- the four parts of a line of 2025 do not add up to its total, or a place has two different totals.

No printed total was wrong.

Before you use it:

- **Both years are what was set for a village**, not what it received or spent.
- **The fall by village in 2026 is not the fall of the whole fund.** The total was Rp71 trillion in 2025 and is Rp60.57 trillion in 2026. In 2026, 58.03% of the budget of every village, together Rp34.57 trillion, goes to Koperasi Desa Merah Putih. The amount by village is what is left, Rp25 trillion together. Rp1 trillion more is decided during the year.
- **2025 is the allocation at the start of the year.** PMK 81/2025 changed the payment later.
- **Many villages get exactly Rp373,456,000 in 2026.** After the part for the cooperatives, PMK 7/2026 moves what is above the third quartile to less developed villages.

## IPM

`data/hdi.csv` has the human development index (IPM) of BPS, from 0 to 100: one row for each year from 2020, and a column for each region code. `00` is Indonesia, and `31.01` to `31.75` are the parts of Jakarta, which have no budget of their own. An empty cell: BPS has no number.

It is an exact copy of `data/income/hdi.csv` of [Biaya Hidup](https://github.com/risan/biaya-hidup), which collects it from [the table of BPS](https://www.bps.go.id/id/statistics-table/2/MjIwNSMy/tabel.html). Its [terms](https://www.bps.go.id/id/term-of-use) allow reuse when you name BPS and link to the original table. The file is not in our downloads: take [`ipm.csv`](https://biayahidup.datatins.com/csv/pendapatan/ipm.csv) of Biaya Hidup.

The [page](https://apbd.datatins.com/belanja-ipm/) puts the IPM of a year next to the budget of the same year, for the newest year with final numbers that has both. It does not show cause and effect.

## Before You Use It

- **The plan is usually the first budget of the year**, before the changes during the year. So the actual number can be more than 100% of it.
- **A year is final from October of the next one.** By law, the reports are audited and approved by the regional councils by then. We cannot see that for each region. Before that, the site and `/api/years/` use the plan, and `numbers` says which one it is.
- **2023 looks preliminary.** On the portal, 6% of its reports fit the start of the next year to 0.1% of the spending. In the other years, 77 to 95% of the reports that can be compared do. For 2025, that is 388 of 546. So the final reports can be different. `preliminary` in the JSON files says so.
- **The lines changed in 2016.** Lines with the same meaning have the same id in all years. Some exist only until 2015, such as `staff-indirect` and `staff-direct`, which together are `staff` today.
- **Do not add a province to its cities and regencies.** Some money of the province goes on to them, so it would count twice.
- **The net financing is not here.** On the portal it is 0 when a region has only one of its two sides, and until 2015 it adds what goes out. Use `financing-in` minus the absolute value of `financing-out`: a few reports, such as Kabupaten Banyumas in 2021, have what goes out below zero.
- **Some numbers of Papua are rounded.** For the regions that moved to a new province in 2022, the portal cannot make the files of the years before. We read its page instead, which rounds to 10 million rupiah.
- **The cities of Jakarta have no budget of their own.** Only the province has one.
- **A region without a row has no budget at the ministry in that year.** Most of these did not exist yet.
- **Some reports on the portal are wrong**, and the site does not show them: see [How We Check It](#how-we-check-it). `/csv/doubtful.csv` has the list, and `numbers` in it says if the plan or the actual numbers look wrong. The CSV file of a year still has their numbers, and `/api/years/` has `null` for them.
- **`staff_share` is not exactly the 30% of the law.** Article 146 of Law 1/2022 does not count some allowances of teachers, which the portal does not show apart.

## How We Check It

**The copy is right.** `scrapers/build.js` saves nothing when a file has a line that it does not know or an empty cell, when the parts of a budget do not add up to its total, when all regions together are not the national total of the ministry, or when a budget that was there before is gone.

**The report looks right.** The ministry publishes what a region sends, also when it is wrong. `src/lib/checks.js` finds these reports on every build:

- `missing`: no or almost no staff pay, goods or investment.
- `balance`: the money left at the end of the year is not the opening balance in the next report. The gap is more than 5% of the spending. When the next report has its opening balance twice, with the wrong sign, or right only in the plan, the report passes if the gap is at most 0.1% without that mistake.
- `total`: the income or the spending is far from the plan and also from the years around it. For example, the portal has everything twice for Kota Samarinda in 2025.
- `plan`: the money that comes in is not the same as the money that goes out. The gap is more than 5% of the spending. This is checked for the plans of all years, and the site then shows no share of the plan.

A smaller mistake can still be there. For the newest year, the opening balance in the next report can still be empty or zero, and then nothing can be said about the balance.

**Some numbers are compared with other sources.** We compared these with what the regions or their auditor published: [DKI Jakarta 2025](https://www.antaranews.com/berita/5598747/apbd-2025-pad-dki-jakarta-capai-rp5122-triliun), [Kota Surabaya 2025](https://surabaya.go.id/id/berita/25320/pemkot-surabaya-bukukan-si-lpa-2025-rp-516-miliar-wali-kota-eri-pad-2026-on-the-track), [Kota Bandung 2025](https://terasbandung.com/2026/07/10/belanja-daerah-rp749-triliun-dan-pad-rp379-triliun-ini-laporan-keuangan-kota-bandung-2025), [Minahasa Utara 2024](https://pasal.id/peraturan/perda/perda-kab-minahasa-utara-1-2025), [Badung 2024](https://baliprawara.com/bupati-adi-arnawa-sampaikan-penjelasan-raperda-pertanggungjawaban-apbd-2024/) [Jawa Barat 2019](https://www.bpk.go.id/assets/files/otherpub/2020/otherpub__2020_1603673448.pdf), and of six regions chosen at random, the four with published numbers: [Muara Enim](https://koranplus.com/daerah/apbd-2025-dipertanggungjawabkan-plt-bupati-muara-enim-dorong-tata-kelola-keuangan-yang-akuntabel/17318/), [Mahakam Ulu](https://pasal.id/peraturan/perbup/perbup-kab-mahakam-ulu-16-2026), [Teluk Bintuni](https://linkpapua.id/pemkab-bintuni-sampaikan-laporan-pertanggungjawaban-apbd-2025-realisasi-pendapatan-rp262-triliun/) and [Ende](https://globalflores.com/2026/08/29/fraksi-partai-golkar-dprd-kabupaten-ende-tegaskan-silpa-nihil-jangan-dimaknai-sebagai-keberhasilan-penyerapan-anggaran/) in 2025.

## Run Locally

You need Node.js 24.

```sh
npm ci
npm run dev
```

`npm test` checks the code and the data. `npm run build` and then `npm run test:e2e` check the site in a browser.

## Update the Data

A workflow does this every Sunday for this year and the one before, and on the first Sunday of a month also for the year before that. By hand:

```sh
rm -r raw/2025 raw/2026
node scrapers/download.js 2025 2026
node scrapers/build.js 2025 2026
```

The second command saves the files of the portal in `raw/`, about 550 for a year. A run that stopped goes on where it was, because it asks only for the files that are not there. It asks for two at a time, because the portal is small and slow: all years take two hours or more.

`data/regions.csv` and `data/borders/` come from [Wilayah ID](https://github.com/risan/wilayah-id).

The IPM does not update by itself. BPS has a new year at the end of each year. With a copy of Biaya Hidup:

```sh
cp ../biaya-hidup/data/income/hdi.csv data/hdi.csv
```

The Dana Desa does not update by itself, because the ministry sets it once a year. It needs a copy of Wilayah ID for the codes and the kecamatan:

```sh
node scrapers/village-fund.js ../wilayah-id
```

It saves the PDFs, about 60 MB, in `raw/village-fund/`. A file that is there is not asked for again. A new year needs the kinds of its lines in the two scripts, and its source and notes in `src/lib/village-fund.js` and `messages/`. The build stops without them.

## Deployment

Cloudflare Workers Builds publishes `main`. Visits and errors in the browser go to [PagePatrol](https://github.com/risan/pagepatrol), the site owner's own server, and only from the live site. Do not edit `src/vendor/pagepatrol`. To update it, run `npm run export -- https://patrol.risanb.com /path/to/apbd/src/vendor/pagepatrol` in the folder `client` of PagePatrol.

The design is shared with the sister sites: the list of equal files is in the README of [wilayah-id](https://github.com/risan/wilayah-id#deployment).

## Terms of the Data

The budget numbers belong to DJPK, Ministry of Finance. Its [terms](https://djpk.kemenkeu.go.id/?page_id=7043) ask for permission before any commercial use. The IPM is of BPS: see [IPM](#ipm).
