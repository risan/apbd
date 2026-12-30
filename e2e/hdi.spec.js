import { isProvince, hdi, HDI_YEAR, regions, summaryOf } from '../src/lib/data.js';
import { formatIndex } from '../src/lib/format.js';
import { choose, expect, PHONE, test } from './fixtures.js';

const PAGE = '/belanja-ipm/';
const BANDUNG = '32.73';
const NARROW = { width: 360, height: 780 };

const isDrawn = (region) => summaryOf(region.code, HDI_YEAR) && hdi.get(HDI_YEAR).has(region.code);
const inChart = (level) => regions.filter((region) => isProvince(region) === (level === 'provinsi') && isDrawn(region));
const indexOf = (code, locale = 'id') => formatIndex(hdi.get(HDI_YEAR).get(code), locale);

async function open(page, path) {
  await page.goto(path);
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
}

test('the chart has a dot for each region, and the switch shows the provinces', async ({ page }) => {
  await open(page, PAGE);
  await expect(page.locator('.plot circle')).toHaveCount(inChart('kota').length);
  await expect(page.locator('.legend')).toContainText('Kabupaten');

  await page.getByRole('button', { name: 'Provinsi', exact: true }).click();
  await expect(page).toHaveURL(`${PAGE}?tingkat=provinsi`);
  await expect(page.locator('.plot circle')).toHaveCount(inChart('provinsi').length);
  await expect(page.locator('.legend')).toHaveCount(0);
});

test('a search marks the dot, shows its numbers, and keeps the choice in the address', async ({ page }) => {
  await open(page, PAGE);
  await page.locator('#region').fill('Kota Bandung');
  await choose(page.locator('#region'), 'Kota Bandung');
  await expect(page).toHaveURL(`${PAGE}?daerah=${BANDUNG}`);
  await expect(page.locator('.plot circle.picked')).toHaveCount(1);
  await expect(page.locator('.chosen')).toContainText(`IPM ${indexOf(BANDUNG)}`);
  await expect(page.locator('.chosen a')).toHaveAttribute('href', '/daerah/kota-bandung/');

  // A province cannot keep the city.
  await page.getByRole('button', { name: 'Provinsi', exact: true }).click();
  await expect(page).toHaveURL(`${PAGE}?tingkat=provinsi`);
  await expect(page.locator('.plot circle.picked')).toHaveCount(0);
});

test('a shared link opens the same view', async ({ page }) => {
  await open(page, `/en${PAGE}?tingkat=provinsi&daerah=32`);
  await expect(page.locator('#region')).toHaveValue('Jawa Barat');
  await expect(page.locator('.chosen')).toContainText(`HDI ${indexOf('32', 'en')}`);
  await expect(page.getByRole('button', { name: 'Provinces' })).toHaveAttribute('aria-pressed', 'true');
});

test('the closest dot shows its box, and a click chooses it', async ({ page }) => {
  await open(page, `${PAGE}?daerah=${BANDUNG}`);

  const plot = page.locator('.plot');
  const dot = await page.locator('.plot circle.picked').boundingBox();
  // A few pixels beside the dot, not on it.
  const point = { x: dot.x + dot.width / 2, y: dot.y + dot.height / 2 };

  await open(page, PAGE);
  await plot.scrollIntoViewIfNeeded();
  await page.mouse.move(point.x + 1, point.y + 1);
  await expect(page.locator('.tip')).toContainText('Belanja per penduduk');
  await expect(page.locator('.tip')).toContainText('IPM');
  await page.mouse.click(point.x + 1, point.y + 1);
  await expect(page.locator('.plot circle.picked')).toHaveCount(1);
  await expect(page).toHaveURL(/daerah=/);
  await page.mouse.move(0, 0);
  await expect(page.locator('.tip')).toHaveCount(0);

  // The far corner has no dot, and the closest one still answers.
  const box = await plot.boundingBox();

  await page.mouse.move(box.x + box.width - 2, box.y + 2);
  await expect(page.locator('.tip strong')).toBeVisible();
});

test('the region page has the IPM and a way to the chart', async ({ page }) => {
  await open(page, '/daerah/kota-bandung/');

  const figure = page.locator('.figures > div', { hasText: '(BPS)' });

  await expect(figure.locator('dd')).toContainText(indexOf(BANDUNG));
  await expect(figure.locator('small')).toContainText('Peringkat');
  await page.getByRole('link', { name: 'IPM dan belanja' }).click();
  await expect(page).toHaveURL(`${PAGE}?daerah=${BANDUNG}`);
  await expect(page.locator('.chosen')).toContainText('Kota Bandung');
});

test('the home page has a link to the page', async ({ page }) => {
  await open(page, '/');
  await page.getByRole('link', { name: `Belanja dan IPM setiap daerah, ${HDI_YEAR}` }).click();
  await expect(page).toHaveURL(PAGE);
});

for (const path of [PAGE, `/en${PAGE}`]) {
  test(`no sideways scroll on a small phone: ${path}`, async ({ page }) => {
    await page.setViewportSize(NARROW);
    await open(page, `${path}?daerah=${BANDUNG}`);

    const width = () => page.evaluate(() => document.documentElement.scrollWidth);
    const fits = async () => {
      for (const table of await page.locator('.table-scroll:visible').all()) {
        expect(await table.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
      }

      expect(await width()).toBe(NARROW.width);
    };

    for (const summary of await page.locator('summary').all()) {
      await summary.click();
    }

    await fits();

    const box = await page.locator('.plot').boundingBox();

    // The box of a dot stays on the screen at both sides.
    for (const share of [0.02, 0.49, 0.51, 0.98]) {
      await page.locator('.plot').hover({ position: { x: box.width * share, y: box.height / 2 } });
      expect(await width()).toBe(NARROW.width);
    }

    await page.getByRole('group').getByRole('button').last().click();
    await fits();
  });
}

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the page has the answer, the chart, the tables and the regions', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto(PAGE);
    await expect(page.locator('.answer')).not.toBeEmpty();
    await expect(page.locator('.plot circle')).toHaveCount(inChart('kota').length);
    await expect(page.getByRole('table')).toHaveCount(2);
    await page.locator('summary').first().click();
    await expect(page.locator('.list').first().getByRole('link')).toHaveCount(inChart('kota').length);
    await expect(page.getByRole('link', { name: 'Kota Bandung', exact: true })).toBeVisible();
  });
});
