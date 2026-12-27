# APBD

Where the money of every region in Indonesia comes from, and what it pays for: [apbd.risanb.com](https://apbd.risanb.com). It has the budgets (APBD) of 38 provinces and 508 cities and regencies since 2011: the plan, and what they really received and spent.

The numbers come from the [Portal Data SIKD](https://djpk.kemenkeu.go.id/portal/data/apbd) of DJPK, Ministry of Finance. This is an independent project, not one of the government.

## Get the Data

| What | Where |
|---|---|
| Everything | [`/download/apbd.zip`](https://apbd.risanb.com/download/apbd.zip) |
| All budgets of one year | `/csv/<year>.csv`, such as [`/csv/2025.csv`](https://apbd.risanb.com/csv/2025.csv) |
| The regions | [`/csv/regions.csv`](https://apbd.risanb.com/csv/regions.csv) |
| The official name of each line | [`/csv/accounts.csv`](https://apbd.risanb.com/csv/accounts.csv) |
| The main numbers of all regions in one year | `/api/years/<year>.json`, such as [`/api/years/2025.json`](https://apbd.risanb.com/api/years/2025.json) |
| All years of one region | `/api/regions/<code>.json`, such as [`/api/regions/32.73.json`](https://apbd.risanb.com/api/regions/32.73.json) |

No key and no login, and any site can use the files. `/api/wilayah/<code>.json` has a few main numbers of a region as ready texts, for the pages of [Wilayah ID](https://wilayah.risanb.com).

The columns of the CSV of a year:

| Column | Meaning |
|---|---|
| `code` | The region code of the Ministry of Home Affairs, as in [Wilayah ID](https://github.com/risan/wilayah-id). Read it as text: as a number, `11.10` turns into `11.1` |
| `account` | The line of the budget, such as `staff`. `accounts.csv` has its official name, and the line that includes it |
| `plan` | The plan in rupiah |
| `actual` | What the region received or spent, in rupiah |

## Before You Use It

- **The plan is usually the first budget of the year**, before the changes during the year. So the actual number can be more than 100% of it.
- **A year is final from April of the next one.** Before that, `actual` is not complete. The site and `/api/years/` then use the plan, and `numbers` says which one it is.
- **The lines changed in 2016.** Lines with the same meaning have the same id in all years. Some exist only until 2015, such as `staff-indirect` and `staff-direct`, which together are `staff` today.
- **Do not add a province to its cities and regencies.** Some money of the province goes on to them, so it would count twice.
- **The net financing is not here.** On the portal it is 0 when a region has only one of its two sides, and until 2015 it adds what goes out. `financing-in` minus `financing-out` is right.
- **Some numbers of Papua are rounded.** For the regions that moved to a new province in 2022, the portal cannot make the files of the years before. We read its page instead, which rounds to 10 million rupiah.
- **The cities of Jakarta have no budget of their own.** Only the province has one.
- **A region without a row has no budget at the ministry in that year.** Most of these did not exist yet.
- **Five reports are not complete.** They have almost no staff pay or no investment at all: Aceh Singkil and Padangsidimpuan in 2011, Sekadau in 2012, Sikka in 2014 and Ogan Komering Ulu in 2015. The CSV files have their numbers, and `/api/years/` has `null` for them.
- **A few old reports are odd, and we keep them as they are.** Kota Kupang, Mamberamo Tengah and Sijunjung seem to miss a part of 2011. Kota Bitung in 2011 and Kota Tangerang Selatan in 2014 spent more than twice their plan.
- **`staff_share` is not exactly the 30% of the law.** Article 146 of Law 1/2022 does not count some allowances of teachers, which the portal does not show apart.

## How We Check It

`scrapers/build.js` saves nothing when a file has a line that it does not know or an empty cell, when the parts of a budget do not add up to its total, when all regions together are not the national total of the ministry, or when a budget that was there before is gone.

## Run Locally

You need Node.js 24.

```sh
npm ci
npm run dev
```

`npm test` checks the code and the data. `npm run build` and then `npm run test:e2e` check the site in a browser.

## Update the Data

A workflow does this every Sunday for this year and the one before. By hand:

```sh
rm -r raw/2025 raw/2026
node scrapers/download.js 2025 2026
node scrapers/build.js 2025 2026
```

The second command saves the files of the portal in `raw/`, about 550 for a year. A run that stopped goes on where it was, because it asks only for the files that are not there. It asks for two at a time, because the portal is small and slow: all years take two hours or more.

`data/regions.csv` and `data/borders/` come from [Wilayah ID](https://github.com/risan/wilayah-id).

## Deployment

Cloudflare Workers Builds publishes `main`. Errors in the browser go to [Ooops!](https://github.com/risan/ooops) and visits to [Pagepulse](https://github.com/risan/pagepulse), both of the site owner and only from the live site. Do not edit `src/vendor/ooops`: a test compares it with its `manifest.json`.

## Terms of the Data

The numbers belong to DJPK, Ministry of Finance. Its [terms](https://djpk.kemenkeu.go.id/?page_id=7043) ask for permission before any commercial use.
