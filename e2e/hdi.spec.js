import { isProvince, hdi, HDI_YEAR, regions, summaryOf } from '../src/lib/data.js';
import { formatIndex, formatRupiah } from '../src/lib/format.js';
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

// Where the dot of a region is on the screen.
const placeOf = (page, code) =>
  page.locator(`.plot circle[data-code="${code}"]`).evaluate((dot) => {
    dot.scrollIntoView({ block: 'center' });

    const { x, y, width, height } = dot.getBoundingClientRect();

    return { x: x + width / 2, y: y + height / 2 };
  });
// Mahakam Ulu has the highest spending per person, so no other dot is close.
const ALONE = '64.11';

test('the closest dot shows its box with both numbers, and a click chooses it', async ({ page }) => {
  await open(page, PAGE);

  const { x, y } = await placeOf(page, ALONE);
  const region = regions.find(({ code }) => code === ALONE);
  const amount = formatRupiah(summaryOf(ALONE, HDI_YEAR).spending / region.population, 'id');

  // Beside the dot, not on it.
  await page.mouse.move(x - 12, y + 12);
  await expect(page.locator('.tip strong')).toHaveText(region.name);
  await expect(page.locator('.tip')).toContainText(`Belanja per penduduk: ${amount}`);
  await expect(page.locator('.tip')).toContainText(`IPM: ${indexOf(ALONE)}`);
  await page.mouse.click(x - 12, y + 12);
  await expect(page).toHaveURL(`${PAGE}?daerah=${ALONE}`);
  await expect(page.locator('.chosen')).toContainText(`${region.name}: Belanja per penduduk ${amount}`);
  await page.mouse.move(0, 0);
  await expect(page.locator('.tip')).toHaveCount(0);
});

test('the answer above the chart is that of its level, and a wrong link shows the cities', async ({ page }) => {
  await open(page, `${PAGE}?tingkat=provinsi&daerah=${BANDUNG}`);
  await expect(page.locator('.answer')).toContainText(`Pada ${HDI_YEAR}, provinsi yang`);
  await expect(page.locator('.plot circle.picked')).toHaveCount(0);

  await open(page, `${PAGE}?tingkat=x&daerah=99`);
  await expect(page.locator('.answer')).toContainText(`Pada ${HDI_YEAR}, kabupaten dan kota yang`);
  await expect(page.locator('.plot circle')).toHaveCount(inChart('kota').length);
});

test.describe('by touch', () => {
  test.use({ hasTouch: true, viewport: NARROW });

  test('the box of a tap goes away with another choice', async ({ page }) => {
    await open(page, PAGE);

    const { x, y } = await placeOf(page, ALONE);

    await page.touchscreen.tap(x, y);
    await expect(page.locator('.tip')).toBeVisible();
    await expect(page).toHaveURL(`${PAGE}?daerah=${ALONE}`);
    await page.locator('#region').fill('Kota Bandung');
    await choose(page.locator('#region'), 'Kota Bandung');
    await expect(page.locator('.tip')).toHaveCount(0);
  });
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

    // The box of each dot in the middle, where its side changes, stays on the screen.
    const middle = await page
      .locator('.plot circle[data-code]')
      .evaluateAll((dots) =>
        dots.filter((dot) => Math.abs(parseFloat(dot.getAttribute('cx')) - 47) < 3).map((dot) => dot.dataset.code),
      );

    expect(middle.length).toBeGreaterThan(5);

    for (const code of [...middle.slice(0, 12), ALONE]) {
      const { x, y } = await placeOf(page, code);

      await page.mouse.move(x, y);

      const tip = await page.locator('.tip').boundingBox();

      expect(tip.x).toBeGreaterThanOrEqual(0);
      expect(tip.x + tip.width).toBeLessThanOrEqual(NARROW.width);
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
    await expect(page.locator('.controls')).toBeHidden();
    await expect(page.locator('.plot circle')).toHaveCount(inChart('kota').length);
    await expect(page.getByRole('table')).toHaveCount(2);
    await page.locator('summary').first().click();
    await expect(page.locator('.list').first().getByRole('link')).toHaveCount(inChart('kota').length);
    await expect(page.getByRole('link', { name: 'Kota Bandung', exact: true })).toBeVisible();
  });
});
