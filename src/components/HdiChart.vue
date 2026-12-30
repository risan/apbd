<script setup>
// A dot for each region: across is the spending per person, up is the human development index.
import { computed, ref, watch } from 'vue';
import ComboBox from './ComboBox.vue';
import SegFilter from './SegFilter.vue';
import { formatIndex, formatRupiah, formatShort } from '../lib/format.js';
import { useUrlState } from '../lib/use-url-state.js';

const { points, labels } = defineProps({
  // By level: { code, name, province, type, href, perPerson, index }
  points: { type: Object, required: true },
  labels: { type: Object, required: true },
});

const { locale } = labels;
const AMOUNTS = [1e6, 2e6, 5e6, 10e6, 20e6, 50e6];
const level = ref('kota');
// The code of the region that the reader chose, or empty.
const chosen = ref('');
const hovered = ref(null);

// The places of the dots and marks, in percent of the plot. So the chart has its shape before the script runs.
const scale = computed(() => {
  const amounts = points[level.value].map(({ perPerson }) => perPerson);
  const indexes = points[level.value].map(({ index }) => index);
  const left = Math.log(Math.min(...amounts) * 0.85);
  const right = Math.log(Math.max(...amounts) * 1.15);
  const bottom = Math.floor(Math.min(...indexes) / 10) * 10;
  const top = Math.ceil(Math.max(...indexes) / 10) * 10;
  const x = (amount) => ((Math.log(amount) - left) / (right - left)) * 100;
  const y = (index) => ((top - index) / (top - bottom)) * 100;

  return {
    x,
    y,
    across: AMOUNTS.map((amount) => ({ text: formatShort(amount, locale), at: x(amount) })).filter(
      ({ at }) => at >= 0 && at <= 100,
    ),
    up: Array.from({ length: (top - bottom) / 10 + 1 }, (_, step) => ({
      text: bottom + step * 10,
      at: y(bottom + step * 10),
    })),
  };
});
const dots = computed(() =>
  points[level.value].map((point) => ({
    ...point,
    x: scale.value.x(point.perPerson),
    y: scale.value.y(point.index),
  })),
);
const picked = computed(() => dots.value.find(({ code }) => code === chosen.value));
const options = computed(() =>
  points[level.value].map(({ code, name, province }) => ({ value: code, label: name, group: province })),
);

// The closest dot, so a reader does not have to hit a small one.
function nearest({ clientX, clientY, currentTarget }) {
  const box = currentTarget.getBoundingClientRect();
  const distance = ({ x, y }) =>
    Math.hypot((x / 100) * box.width - (clientX - box.left), (y / 100) * box.height - (clientY - box.top));

  return dots.value.reduce((best, dot) => (distance(dot) < distance(best) ? dot : best));
}

// A finger leaves the screen after each tap, and the box of that tap stays.
function leave({ pointerType }) {
  if (pointerType === 'mouse') {
    hovered.value = null;
  }
}

function choose(event) {
  hovered.value = nearest(event);
  chosen.value = hovered.value.code;
}

const codes = () => points[level.value].map(({ code }) => code);

useUrlState({
  tingkat: { state: level, allowed: () => Object.keys(points), initial: () => 'kota' },
  daerah: { state: chosen, allowed: codes, initial: () => '' },
});
watch(level, () => {
  hovered.value = null;

  if (!codes().includes(chosen.value)) {
    chosen.value = '';
  }
});
// The box of a tap stays, but not beside another choice.
watch(chosen, () => {
  if (hovered.value?.code !== chosen.value) {
    hovered.value = null;
  }
});
</script>

<template>
  <div class="hdi-chart">
    <p class="lede answer">{{ labels.answers[level] }}</p>
    <p class="muted small">{{ labels.about }}</p>
    <div class="controls">
      <SegFilter v-model="level" :options="labels.levels" :label="labels.levelLabel" />
      <ComboBox
        id="region"
        v-model="chosen"
        :label="labels.find"
        :options="options"
        :any-label="labels.all"
        :texts="labels"
      />
    </div>
    <p class="chosen" role="status">
      <template v-if="picked">
        <strong>{{ picked.name }}</strong>: {{ labels.perPerson }} {{ formatRupiah(picked.perPerson, locale) }},
        {{ labels.index }} {{ formatIndex(picked.index, locale) }}.
        <a :href="picked.href">{{ labels.open }} {{ picked.name }}</a>
      </template>
    </p>
    <ul v-if="level === 'kota'" class="legend">
      <li><span class="key kabupaten" aria-hidden="true"></span>{{ labels.types.kabupaten }}</li>
      <li><span class="key kota" aria-hidden="true"></span>{{ labels.types.kota }}</li>
    </ul>
    <p class="axis-name">{{ labels.index }}</p>
    <div class="frame">
      <div class="y-marks" aria-hidden="true">
        <span v-for="mark in scale.up" :key="mark.text" :style="{ top: `${mark.at}%` }">{{ mark.text }}</span>
      </div>
      <div
        class="plot"
        @pointermove="hovered = nearest($event)"
        @pointerdown="hovered = nearest($event)"
        @pointerleave="leave"
        @pointercancel="hovered = null"
        @click="choose"
      >
        <svg role="img" :aria-label="labels.chart">
          <line v-for="mark in scale.up" :key="mark.text" x1="0" x2="100%" :y1="`${mark.at}%`" :y2="`${mark.at}%`" />
          <line
            v-for="mark in scale.across"
            :key="mark.text"
            :x1="`${mark.at}%`"
            :x2="`${mark.at}%`"
            y1="0"
            y2="100%"
          />
          <g :class="{ faded: picked }">
            <circle
              v-for="dot in dots"
              :key="dot.code"
              :data-code="dot.code"
              :class="dot.type"
              :cx="`${dot.x.toFixed(2)}%`"
              :cy="`${dot.y.toFixed(2)}%`"
              r="4.5"
            />
          </g>
          <circle
            v-if="picked"
            :class="['picked', picked.type]"
            :cx="`${picked.x.toFixed(2)}%`"
            :cy="`${picked.y.toFixed(2)}%`"
            r="7"
          />
        </svg>
        <div
          v-if="hovered"
          :class="['tip', { 'is-left': hovered.x > 47, 'is-above': hovered.y > 50 }]"
          :style="{ left: `${hovered.x}%`, top: `${hovered.y}%` }"
        >
          <strong>{{ hovered.name }}</strong>
          <span class="muted">{{ labels.types[hovered.type] }}</span>
          <span>{{ labels.perPerson }}: {{ formatRupiah(hovered.perPerson, locale) }}</span>
          <span>{{ labels.index }}: {{ formatIndex(hovered.index, locale) }}</span>
        </div>
      </div>
      <div class="x-marks" aria-hidden="true">
        <span v-for="mark in scale.across" :key="mark.text" :style="{ left: `${mark.at}%` }">{{ mark.text }}</span>
      </div>
    </div>
    <p class="muted small">{{ labels.axis }}</p>
  </div>
</template>

<style scoped>
.hdi-chart {
  --kabupaten: light-dark(#4a58c4, #7f8ae0);
  --kota: light-dark(#b8622a, #c9803f);
  --provinsi: var(--accent);
}
.answer {
  margin: var(--s-3) 0;
  color: var(--ink);
  font-size: var(--fs-md);
}
.controls {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--s-4);
  margin-top: var(--s-5);
}
.controls .picker {
  flex: 1 1 240px;
  max-width: 360px;
}
.chosen {
  margin: var(--s-3) 0;
}
.chosen:empty {
  margin: 0;
}
.legend {
  display: flex;
  gap: var(--s-5);
  margin: var(--s-4) 0 0;
  padding: 0;
  list-style: none;
  font-size: var(--fs-sm);
}
.legend li {
  display: flex;
  align-items: center;
  gap: var(--s-2);
}
.key {
  width: 10px;
  height: 10px;
  border-radius: 50%;
}
.key.kabupaten {
  background: var(--kabupaten);
}
.key.kota {
  background: var(--kota);
}
.axis-name {
  margin: var(--s-4) 0 var(--s-3);
  color: var(--muted);
  font-size: var(--fs-xs);
}
.frame {
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr);
  padding-right: var(--s-4);
  color: var(--muted);
  font-size: var(--fs-xs);
}
.y-marks,
.x-marks {
  position: relative;
}
.y-marks span {
  position: absolute;
  left: 0;
  transform: translateY(-50%);
}
.x-marks {
  grid-column: 2;
  height: 20px;
  margin-top: var(--s-3);
}
.x-marks span {
  position: absolute;
  white-space: nowrap;
  transform: translateX(-50%);
}
.plot {
  position: relative;
  height: 440px;
  cursor: pointer;
  touch-action: pan-y;
}
svg {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}
line {
  stroke: var(--rule);
}
circle {
  fill-opacity: 0.75;
  stroke: var(--paper);
  stroke-width: 1;
}
circle.kabupaten {
  fill: var(--kabupaten);
}
circle.kota {
  fill: var(--kota);
}
circle.provinsi {
  fill: var(--provinsi);
}
.faded circle {
  fill-opacity: 0.3;
}
circle.picked {
  fill-opacity: 1;
  stroke: var(--ink);
  stroke-width: 2;
}
.tip {
  position: absolute;
  z-index: 2;
  display: grid;
  width: max-content;
  /* On a small phone, the box then fits at both sides of a dot in the middle. */
  max-width: 160px;
  padding: var(--s-3) var(--s-4);
  border: 1px solid var(--rule-strong);
  border-radius: var(--r-2);
  background: var(--surface);
  box-shadow: var(--shadow-pop);
  color: var(--ink);
  line-height: var(--lh-dense);
  pointer-events: none;
  transform: translate(10px, 10px);
}
.tip.is-left {
  transform: translate(calc(-100% - 10px), 10px);
}
.tip.is-above {
  transform: translate(10px, calc(-100% - 10px));
}
.tip.is-left.is-above {
  transform: translate(calc(-100% - 10px), calc(-100% - 10px));
}
@media (max-width: 719px) {
  .plot {
    height: 360px;
  }
}
</style>
