<script setup>
import { computed, nextTick, onMounted, ref, shallowRef, watch } from 'vue';
import { formatRupiah, formatShare } from '../lib/format.js';
import { medianOf, ranksOf } from '../lib/budget.js';
import { rampColor, rampColors } from '../lib/map-colors.js';
import { MEASURES, measuresOf } from '../lib/measures.js';
import { tipSides, useMap } from '../lib/use-map.js';
import { useUrlState } from '../lib/use-url-state.js';
import SegFilter from './SegFilter.vue';
import SelectBox from './SelectBox.vue';
import '../styles/explorer.css';

const { regions, years, first, labels } = defineProps({
  // { code, name, province, href }
  regions: { type: Array, required: true },
  years: { type: Array, required: true },
  // The numbers of the first year on the page, as in /api/years/2025.json.
  first: { type: Object, required: true },
  labels: { type: Object, required: true },
});

const { locale } = labels;
// The law with the limit on staff pay is of this year.
const LIMIT_YEAR = 2022;
const BORDERS = { kota: 'regencies', provinsi: 'provinces' };
const level = ref('kota');
const measure = ref('staff');
const order = ref('high');
const year = ref(String(first.year));
const selected = ref('');
const search = ref('');
const numbers = shallowRef(first);
const borders = shallowRef({});
// `year:2019` or `borders:kota`, for each file that did not load.
const failures = ref([]);
const hovered = ref(null);
const canvas = ref(null);
const list = ref(null);

const { theme, noMap } = useMap({
  canvas,
  scene: computed(() => scene.value),
  labels,
  onHover: hoverMap,
  onPick: pick,
});
const optionsOf = (names, texts) => names.map((value) => ({ value, label: texts[value] }));
const yearOptions = years.map((item) => ({ value: String(item), label: String(item) }));
const measureOptions = computed(() => optionsOf(measuresOf(Number(year.value)), labels.measures));
const config = computed(() => MEASURES[measure.value]);
const limits = computed(() => config.value.limits[level.value]);
const format = (value) => (value === null ? '–' : config.value.format(value, locale));
const yearFile = computed(() => `year:${year.value}`);
const bordersFile = computed(() => `borders:${level.value}`);
// Until the chosen year is here, the page still has the numbers of another one.
const isCurrent = computed(() => String(numbers.value.year) === year.value);
const yearFailed = computed(() => !isCurrent.value && failures.value.includes(yearFile.value));
const bordersFailed = computed(() => !borders.value[level.value] && failures.value.includes(bordersFile.value));
// What to know about the numbers of this year, or null when they are final.
const status = computed(() => {
  if (numbers.value.numbers === 'plan') {
    return { name: labels.plan, note: labels.planNote };
  }

  return numbers.value.preliminary ? { name: labels.preliminary, note: labels.preliminaryNote } : null;
});
const inLevel = ({ code }) => code.includes('.') === (level.value === 'kota');

// All regions of the level, in order, with their rank. A region without numbers is at the end and has no rank.
const ranked = computed(() => {
  const sign = order.value === 'high' ? -1 : 1;
  const all = regions.filter(inLevel).map((region) => {
    const facts = yearFailed.value ? null : numbers.value.regions[region.code];

    return { ...region, facts, value: facts?.[config.value.field] ?? null };
  });
  const known = all.filter(({ value }) => value !== null).sort((a, b) => sign * (a.value - b.value));
  const ranks = ranksOf(known.map(({ value }) => value));

  return [
    ...known.map((region, index) => ({ ...region, rank: ranks[index] })),
    ...all.filter(({ value }) => value === null),
  ];
});
const rows = computed(() => {
  const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);

  return ranked.value.filter(({ name, province }) => {
    const text = `${name} ${province}`.toLowerCase();

    return words.every((word) => text.includes(word));
  });
});
const median = computed(() => medianOf(ranked.value.map(({ value }) => value)));
const scene = computed(() => ({
  hasDots: false,
  shapes: borders.value[level.value] ?? [],
  colors: Object.fromEntries(
    ranked.value
      .filter(({ value }) => value !== null)
      .map(({ code, value }) => [code, rampColor(value, limits.value, theme.value)]),
  ),
  cities: [],
  selected: selected.value,
}));
const legend = computed(() =>
  rampColors(limits.value, theme.value).map((color, index) => ({
    color,
    text: index ? config.value.short(limits.value[index - 1], locale) : '',
  })),
);

async function loadBorders() {
  const wanted = level.value;

  if (!borders.value[wanted]) {
    const { loadBorders: load } = await import('../lib/borders.js');
    const shapes = await load(BORDERS[wanted]);

    borders.value = { ...borders.value, [wanted]: shapes };
  }
}

async function loadYear() {
  const wanted = year.value;

  if (String(numbers.value.year) === wanted) {
    return;
  }

  const response = await fetch(`/api/years/${wanted}.json`);

  if (!response.ok) {
    throw new Error(`Year ${wanted}: ${response.status}`);
  }

  const found = await response.json();

  // The reader can choose another year before this one is here.
  if (year.value === wanted) {
    numbers.value = found;
  }
}

async function run(file, load) {
  failures.value = failures.value.filter((name) => name !== file);

  try {
    await load();
  } catch (error) {
    console.warn(error);
    failures.value = [...failures.value, file];
  }
}

const getBorders = () => run(bordersFile.value, loadBorders);
const getYear = () => run(yearFile.value, loadYear);

function retry() {
  if (yearFailed.value) {
    getYear();
  }

  if (bordersFailed.value) {
    getBorders();
  }
}

// The parts of Jakarta have no budget of their own.
const target = computed(() => ranked.value.find(({ code }) => code === hovered.value?.code));

function hoverMap(code, point) {
  if (!code) {
    hovered.value = null;

    return;
  }

  hovered.value = { code, sides: tipSides(point, canvas.value), x: point.x, y: point.y };
}

let mustScroll = false;
// On a phone the list is below the map, so only a choice of the reader scrolls to it: a link must open with the map.
let isChoice = false;
const isPhone = () => window.matchMedia('(max-width: 759px)').matches;

function choose(code) {
  isChoice = code !== selected.value;
  selected.value = code;
}

function pick(code) {
  hovered.value = null;

  const isKnown = ranked.value.some((region) => region.code === code);

  // A tap on the region of the link changes nothing, but the reader wants to see it.
  if (isPhone() && code === selected.value) {
    mustScroll = true;
    showSelected();
  }

  choose(isKnown ? code : '');

  if (isKnown && !rows.value.some((region) => region.code === code)) {
    search.value = '';
  }
}

useUrlState({
  tahun: { state: year, allowed: () => years.map(String), initial: () => String(first.year) },
  tingkat: { state: level, allowed: () => Object.keys(BORDERS), initial: () => 'kota' },
  lihat: { state: measure, allowed: () => measuresOf(Number(year.value)), initial: () => 'staff' },
  urutan: { state: order, allowed: () => ['high', 'low'], initial: () => 'high' },
  daerah: { state: selected, allowed: () => regions.filter(inLevel).map(({ code }) => code), initial: () => '' },
});
watch(level, () => {
  if (!regions.some((region) => region.code === selected.value && inLevel(region))) {
    selected.value = '';
  }

  getBorders();
});
watch(year, () => {
  if (!measuresOf(Number(year.value)).includes(measure.value)) {
    measure.value = 'staff';
  }

  getYear();
});
// A chosen region can be far down in the list. Its place is known when its year is here.
async function showSelected() {
  if (!mustScroll || !isCurrent.value) {
    return;
  }

  mustScroll = false;
  await nextTick();
  list.value?.querySelector('.is-selected')?.scrollIntoView({ block: 'nearest' });
}

watch(selected, () => {
  mustScroll = isChoice || !isPhone();
  isChoice = false;
});
watch([selected, isCurrent], showSelected);
onMounted(getBorders);
</script>

<template>
  <div class="map-page" :style="{ '--map-icon-filter': theme === 'dark' ? 'invert(1)' : 'none' }">
    <div class="map-view">
      <div ref="canvas" class="map-canvas"></div>
      <p v-if="noMap" class="map-message">{{ labels.noMap }}</p>
      <div class="map-card">
        <SegFilter v-model="measure" :options="measureOptions" :label="labels.measuresLabel" />
        <SelectBox id="year" v-model="year" :label="labels.year" :options="yearOptions" is-inline />
      </div>
      <div
        v-if="hovered"
        :class="['map-tip', hovered.sides]"
        :style="{ left: `${hovered.x}px`, top: `${hovered.y}px` }"
      >
        <template v-if="target">
          <span>{{ target.name }}</span>
          <strong>{{ format(target.value) }}</strong>
          <span v-if="!yearFailed">{{ target.value === null ? labels.noData : labels.measures[measure] }}</span>
        </template>
        <span v-else>{{ labels.jakarta }}</span>
      </div>
      <div v-if="!noMap" class="map-legend">
        <p v-if="yearFailed">{{ labels.legends[measure] }}</p>
        <p v-else>{{ labels.legends[measure] }}, {{ numbers.year }}{{ status ? ` (${status.name})` : '' }}</p>
        <ol>
          <li v-for="step in legend" :key="step.color">
            <span class="swatch" :style="{ background: step.color }"></span><span>{{ step.text }}</span>
          </li>
        </ol>
      </div>
    </div>
    <section class="map-panel" :aria-label="labels.title">
      <div>
        <h1 class="page-title">{{ labels.title }}</h1>
        <p class="lede">{{ labels.lede }}</p>
        <p class="small" v-html="labels.fundLink"></p>
        <p class="small" v-html="labels.hdiLink"></p>
      </div>
      <p v-if="yearFailed || bordersFailed" role="alert">
        {{ labels.failed }} <button class="btn" type="button" @click="retry">{{ labels.retry }}</button>
      </p>
      <SegFilter v-model="level" :options="optionsOf(Object.keys(BORDERS), labels.levels)" :label="labels.levelLabel" />
      <p class="explain">
        {{ labels.explain[measure] }}
        <strong v-if="!yearFailed">{{ labels.median.replaceAll('{year}', numbers.year) }} {{ format(median) }}.</strong>
      </p>
      <p
        v-if="isCurrent && measure === 'staff' && numbers.year >= LIMIT_YEAR"
        class="muted small"
        v-html="labels.limitNote"
      ></p>
      <p v-if="status && !yearFailed" class="notice">{{ status.note.replaceAll('{year}', numbers.year) }}</p>
      <div class="list-tools">
        <input v-model="search" type="search" :placeholder="labels.search" :aria-label="labels.search" />
        <SegFilter v-model="order" :options="optionsOf(['high', 'low'], labels.orders)" :label="labels.orderLabel" />
      </div>
      <template v-if="yearFailed" />
      <p v-else-if="!rows.length" role="status">{{ labels.noMatches }}</p>
      <ol v-else ref="list" class="food-list region-list" :aria-busy="!isCurrent">
        <li v-for="region in rows" :key="region.code" :class="{ 'is-selected': region.code === selected }">
          <button
            type="button"
            :aria-expanded="region.code === selected"
            @click="choose(region.code === selected ? '' : region.code)"
          >
            <span class="rank">{{ region.rank ?? '–' }}</span>
            <span>{{ region.name }}<small v-if="level === 'kota'">{{ region.province }}</small></span>
            <strong class="food-price">{{ format(region.value) }}</strong>
          </button>
          <div v-if="region.code === selected" class="region-facts">
            <dl v-if="region.facts">
              <div>
                <dt>{{ labels.spending }}</dt>
                <dd>{{ formatRupiah(region.facts.spending, locale) }}</dd>
              </div>
              <div>
                <dt>{{ labels.measures.staff }}</dt>
                <dd>{{ formatShare(region.facts.staff_share, locale) }}</dd>
              </div>
              <div>
                <dt>{{ labels.measures.own }}</dt>
                <dd>{{ formatShare(region.facts.own_share, locale) }}</dd>
              </div>
              <div>
                <dt>{{ labels.measures.capital }}</dt>
                <dd>{{ formatShare(region.facts.capital_share, locale) }}</dd>
              </div>
            </dl>
            <p v-else>{{ labels.noData }}</p>
            <a class="btn" :href="region.href">{{ labels.open }} {{ region.name }}</a>
          </div>
        </li>
      </ol>
    </section>
  </div>
</template>

<style scoped>
.swatch {
  display: block;
}
.explain strong {
  white-space: nowrap;
}
.list-tools {
  display: flex;
  gap: var(--s-3);
}
.list-tools input {
  flex: 1;
  min-width: 0;
}
.list-tools .seg {
  flex: none;
}
@media (max-width: 719px) {
  .list-tools {
    flex-direction: column;
    align-items: flex-start;
  }
  .list-tools input {
    flex: none;
    width: 100%;
  }
}
.region-list[aria-busy='true'] {
  opacity: 0.5;
}
.region-list > li {
  flex-wrap: wrap;
  /* On a phone, the header and the menu cover the ends of the screen. */
  scroll-margin: calc(var(--header-h) + var(--s-2)) 0 80px;
}
.region-list button {
  grid-template-columns: 30px minmax(0, 1fr) auto;
}
.region-list small {
  display: block;
  color: var(--muted);
  font-size: var(--fs-xs);
}
/* With digits of one width, a comma gets that width too. */
.region-list .food-price {
  font-variant-numeric: normal;
}
.rank {
  color: var(--muted);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
}
.region-facts {
  flex: 0 0 100%;
  padding: var(--s-2) 12px var(--s-4) 50px;
  font-size: var(--fs-sm);
}
.region-facts dl {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--s-3) var(--s-4);
  margin: 0 0 var(--s-4);
}
.region-facts dt {
  color: var(--muted);
  font-size: var(--fs-xs);
}
.region-facts dd {
  margin: 0;
  font-weight: var(--fw-strong);
}
/* The links of the other lists are icons. */
.region-facts a {
  display: inline-flex;
  width: auto;
  height: auto;
  min-height: var(--control-h);
  margin: 0;
  color: var(--ink);
  white-space: normal;
}
</style>
