<script setup>
import { computed, onMounted, ref, shallowRef, watch } from 'vue';
import ComboBox from './ComboBox.vue';
import SegFilter from './SegFilter.vue';
import SelectBox from './SelectBox.vue';
import { INCOME, SPENDING } from '../lib/budget.js';
import { formatNumber, formatRupiah, formatShare } from '../lib/format.js';
import { useUrlState } from '../lib/use-url-state.js';
import { bestYear, commonYears, compare, hasNumbers, numbersOf } from '../lib/versus.js';

const { regions, years, lastYear, updated, typical, labels } = defineProps({
  // { code, name, province, href }
  regions: { type: Array, required: true },
  years: { type: Array, required: true },
  // The last year with final numbers.
  lastYear: { type: Number, required: true },
  // The date of the data on this page.
  updated: { type: String, required: true },
  // By level and year, the medians: { income, spending, parts }, with `parts` by id.
  typical: { type: Object, required: true },
  labels: { type: Object, required: true },
});

const { locale } = labels;
const DEFAULTS = { kota: ['32.73', '35.78'], provinsi: ['32', '35'] };
// It also does the work of its cities, which have no budget of their own.
const JAKARTA = '31';
const level = ref('kota');
const first = ref(DEFAULTS.kota[0]);
const second = ref(DEFAULTS.kota[1]);
// Empty until the reader chooses a year.
const year = ref('');
const files = shallowRef({});
const failed = ref([]);

const inLevel = computed(() => regions.filter(({ code }) => code.includes('.') === (level.value === 'kota')));
const codes = computed(() => [first.value, second.value]);
const pair = computed(() => codes.value.map((code) => regions.find((region) => region.code === code)));
const loaded = computed(() => codes.value.map((code) => files.value[code]).filter(Boolean));
const isReady = computed(() => loaded.value.length === 2);
const hasFailed = computed(() => codes.value.some((code) => !files.value[code] && failed.value.includes(code)));
// The data was updated while this page was open. Its medians, and maybe the other region, are of the old data.
const isStale = computed(() => loaded.value.some((file) => file.updated !== updated));
const regionOptions = computed(() =>
  inLevel.value.map(({ code, name, province }) => ({ value: code, label: name, group: province })),
);
const choices = computed(() => (isReady.value ? commonYears(loaded.value) : []));
// The year that the page shows. Another region can have no good numbers for the year of the reader.
const shown = computed(() =>
  choices.value.includes(year.value) ? year.value : choices.value[0] && bestYear(loaded.value),
);
const hasTable = computed(() => first.value !== second.value && !isStale.value && Boolean(shown.value));
const numbers = computed(() => (shown.value ? loaded.value.map((file) => numbersOf(file, shown.value)) : null));
const medians = computed(() => typical[level.value][shown.value]);

const fill = (text, values) =>
  Object.entries(values).reduce((filled, [name, value]) => filled.replaceAll(`{${name}}`, () => value), text);
const names = computed(() => ({ first: pair.value[0].name, second: pair.value[1].name }));

const status = computed(() => {
  const { numbers: field, preliminary } = loaded.value[0].years[shown.value];

  return { isPlan: field === 'plan', isPreliminary: preliminary };
});
// The line on top: the answer, or why there is none yet.
const answer = computed(() => {
  if (first.value === second.value) {
    return labels.choose;
  }

  if (isStale.value) {
    return '';
  }

  if (!isReady.value) {
    return hasFailed.value ? '' : labels.loading;
  }

  if (!shown.value) {
    return labels.none;
  }

  const { isPlan } = status.value;
  const [one, other] = numbers.value;
  const staffOf = ({ parts }) => formatShare(parts.find(({ id }) => id === 'staff').share, locale);
  const staff = fill(isPlan ? labels.staffPlan : labels.staff, {
    ...names.value,
    year: isPlan ? shown.value : yearName(shown.value),
    one: staffOf(one),
    other: staffOf(other),
  });

  if (!one.perPerson) {
    return staff;
  }

  const { word, share } = compare(one.perPerson.spending, other.perPerson.spending);

  return `${staff} ${fill(labels.person[word], { ...names.value, share: formatShare(share, locale) })}`;
});

const yearOptions = computed(() => choices.value.map((item) => ({ value: item, label: yearName(item) })));
const yearName = (item) => {
  const { numbers: field, preliminary } = loaded.value[0].years[item];
  const note = (field === 'plan' && labels.plan) || (preliminary && labels.preliminary);

  return note ? `${item} (${note})` : item;
};

const notices = computed(() => {
  const wanted = year.value || lastYear;
  const late = loaded.value.filter((file) => !hasNumbers(file, wanted)).map(({ name }) => name);

  return [
    late.length && fill(labels.late, { names: late.join(labels.and), wanted, year: shown.value }),
    status.value.isPlan && fill(labels.planNote, { year: shown.value }),
    status.value.isPreliminary && fill(labels.preliminaryNote, { year: shown.value }),
    codes.value.includes(JAKARTA) && labels.jakarta,
  ].filter(Boolean);
});

const partRows = (groups, total) =>
  [...groups.map(({ id }) => id), `${total}-rest`].map((id) => {
    const parts = numbers.value.map(({ parts: all }) => all.find((part) => part.id === id));

    return {
      id,
      name: labels.parts[id][0],
      hint: labels.parts[id][1],
      cells: parts.map(({ share, amount }) => ({
        text: formatShare(share, locale),
        note: formatRupiah(amount, locale),
        width: Math.min(Math.max(share, 0), 1) * 100,
      })),
      median: formatShare(medians.value.parts[id], locale),
    };
  });
const amountRow = (id, name, read, median) => ({
  id,
  name,
  cells: numbers.value.map((item) => ({ text: formatRupiah(read(item), locale) })),
  median: median === undefined ? '' : formatRupiah(median, locale),
});

const tables = computed(() => [
  ...(numbers.value[0].perPerson
    ? [
        {
          title: labels.perPerson,
          note: labels.peopleNote,
          rows: [
            {
              id: 'people',
              name: labels.people,
              cells: numbers.value.map(({ people }) => ({ text: formatNumber(people, locale) })),
            },
            amountRow('person-income', labels.income, (item) => item.perPerson.income, medians.value.income),
            amountRow('person-spending', labels.spending, (item) => item.perPerson.spending, medians.value.spending),
          ],
        },
      ]
    : []),
  {
    title: fill(labels.incomeTitle, { year: shown.value }),
    rows: [amountRow('income', labels.total, ({ income }) => income), ...partRows(INCOME, 'income')],
  },
  {
    title: fill(labels.spendingTitle, { year: shown.value }),
    rows: [amountRow('spending', labels.total, ({ spending }) => spending), ...partRows(SPENDING, 'spending')],
  },
]);

async function load(code) {
  if (files.value[code]) {
    return;
  }

  failed.value = failed.value.filter((item) => item !== code);

  try {
    const response = await fetch(`/api/regions/${code}.json?v=${updated}`);

    if (!response.ok) {
      throw new Error(`Region ${code}: ${response.status}`);
    }

    const file = await response.json();

    files.value = { ...files.value, [code]: file };
  } catch (error) {
    console.warn(error);
    failed.value = [...failed.value, code];
  }
}

const reload = () => location.reload();
const loadPair = () => Promise.all(codes.value.map(load));
const codesInLevel = () => inLevel.value.map(({ code }) => code);

useUrlState({
  tingkat: { state: level, allowed: () => Object.keys(DEFAULTS), initial: () => 'kota' },
  daerah: { state: first, allowed: codesInLevel, initial: () => DEFAULTS[level.value][0] },
  dengan: {
    state: second,
    allowed: codesInLevel,
    initial: () => DEFAULTS[level.value].find((code) => code !== first.value),
  },
  tahun: { state: year, allowed: () => years.map(String), initial: () => '' },
});
watch(level, () => {
  if (!codesInLevel().includes(first.value)) {
    [first.value, second.value] = DEFAULTS[level.value];
  }
});
// After the choices of the address are here.
onMounted(() => {
  loadPair();
  watch(codes, loadPair);
});
</script>

<template>
  <div class="versus">
    <SegFilter v-model="level" :options="labels.levels" :label="labels.levelLabel" />
    <div class="pickers">
      <ComboBox id="first" v-model="first" :label="labels.first" :options="regionOptions" :texts="labels" />
      <ComboBox id="second" v-model="second" :label="labels.second" :options="regionOptions" :texts="labels" />
    </div>
    <p v-if="hasFailed" role="alert">
      {{ labels.failed }} <button class="btn" type="button" @click="loadPair">{{ labels.retry }}</button>
    </p>
    <p v-else-if="isStale" role="alert">
      {{ labels.stale }} <button class="btn" type="button" @click="reload">{{ labels.reload }}</button>
    </p>
    <p class="answer" role="status">{{ answer }}</p>
    <template v-if="hasTable">
      <p v-for="notice in notices" :key="notice" class="notice">{{ notice }}</p>
      <SelectBox
        id="year"
        :model-value="shown"
        :label="labels.year"
        :options="yearOptions"
        is-inline
        @update:model-value="year = $event"
      />
      <div class="table-scroll">
        <table class="tbl">
          <thead>
            <tr>
              <th scope="col">{{ labels.number }}</th>
              <th v-for="region in pair" :key="region.code" scope="col" class="num">{{ region.name }}</th>
              <th scope="col" class="num">{{ labels.others }}</th>
            </tr>
          </thead>
          <tbody v-for="table in tables" :key="table.title">
            <tr class="group">
              <th scope="rowgroup" colspan="4">
                <strong>{{ table.title }}</strong>
                <small v-if="table.note">{{ table.note }}</small>
              </th>
            </tr>
            <tr v-for="row in table.rows" :key="row.id">
              <th scope="row">
                {{ row.name }}
                <small v-if="row.hint">{{ row.hint }}</small>
              </th>
              <td v-for="(cell, index) in row.cells" :key="index" class="num">
                <strong v-if="cell.note">{{ cell.text }}</strong>
                <template v-else>{{ cell.text }}</template>
                <small v-if="cell.note">{{ cell.note }}</small>
                <span v-if="cell.note" class="bar" aria-hidden="true"
                  ><span :style="{ width: `${cell.width}%` }"></span
                ></span>
              </td>
              <td class="num muted">{{ row.median }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="others-note muted small">{{ labels.othersNote[level] }}</p>
      <p class="actions">
        <a v-for="region in pair" :key="region.code" class="btn" :href="region.href"
          >{{ labels.open }} {{ region.name }}</a
        >
      </p>
    </template>
  </div>
</template>

<style scoped>
.versus {
  max-width: 860px;
  margin-top: var(--s-5);
}
.pickers {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: var(--s-3) var(--s-4);
  margin-top: var(--s-4);
}
.answer {
  margin: var(--s-4) 0;
  font-size: var(--fs-md);
}
.others-note {
  margin-top: var(--s-3);
}
.picker.is-inline {
  margin: var(--s-4) 0;
}
.tbl {
  table-layout: fixed;
}
.tbl :is(th, td) {
  height: auto;
  padding-block: var(--s-2);
  white-space: normal;
  overflow-wrap: break-word;
  vertical-align: top;
}
.tbl thead th:first-child {
  width: 34%;
}
.tbl thead th:last-child {
  width: 16%;
}
.tbl tbody th[scope='row'] {
  font-weight: var(--fw-label);
}
.tbl small {
  display: block;
  color: var(--muted);
  font-size: var(--fs-xs);
  font-weight: var(--fw-body);
}
.tbl .group strong {
  color: var(--ink);
  font-size: var(--fs-md);
}
.tbl .bar {
  margin-top: var(--s-1);
}
@media (max-width: 600px) {
  .tbl {
    font-size: var(--fs-xs);
  }
  .tbl :is(th, td) {
    padding-inline: var(--s-1);
  }
  .tbl thead th {
    letter-spacing: 0;
  }
  .tbl thead th:first-child {
    width: 32%;
  }
  .tbl thead th:last-child {
    width: 19%;
  }
}
</style>
