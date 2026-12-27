<script setup>
import { computed, nextTick, onMounted, ref } from 'vue';
import {
  ComboboxAnchor,
  ComboboxContent,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxPortal,
  ComboboxRoot,
  ComboboxTrigger,
} from 'reka-ui';
import { icon } from '../lib/icons.js';
import { typedWords } from '../lib/typed-words.js';

const { id, regions, label, labels } = defineProps({
  id: { type: String, required: true },
  // { code, name, province }. Provinces have no `province`, and so no headings in the list.
  regions: { type: Array, required: true },
  label: { type: String, required: true },
  labels: { type: Object, required: true },
});
const code = defineModel({ type: String, required: true });
const open = ref(false);
const term = ref('');
// On a slow phone, a reader can type before Vue starts, which then empties the box.
const typed = import.meta.env.SSR ? '' : (document.querySelector(`#${id}`)?.value ?? '');
const selected = computed(() => regions.find((region) => region.code === code.value)?.name ?? '');
// The text that the box had before Vue started.
const first = selected.value;
const groups = computed(() => {
  const words = term.value.toLowerCase().split(/\s+/).filter(Boolean);
  const found = regions.filter(({ name, province }) => {
    const text = `${name} ${province ?? ''}`.toLowerCase();

    return words.every((word) => text.includes(word));
  });

  // Not Map.groupBy, which older phones do not have.
  const byProvince = new Map();

  for (const region of found) {
    byProvince.set(region.province, [...(byProvince.get(region.province) ?? []), region]);
  }

  return [...byProvince];
});

// The box always starts with a name, so a part of it is a search too: "Bandung" in "Kota Bandung".
const wordsIn = (value, text) => typedWords(value, text) || (value.trim() === text ? '' : value.trim());

function setOpen(value) {
  open.value = value;

  if (!value) {
    term.value = '';
  }
}

// A click before Vue starts does not open the list. Then the first letters come with the name that is in the box.
function search(value) {
  term.value = open.value ? value : wordsIn(value, selected.value);
}

onMounted(async () => {
  // The region of the address is there after the page has started. A browser can restore its name after a reload.
  await nextTick();

  const words = wordsIn(typed, first);

  if (words && words !== selected.value) {
    open.value = true;
    term.value = words;
  }
});
</script>

<template>
  <div class="place-combo">
    <label :for="id">{{ label }}</label>
    <ComboboxRoot
      v-model="code"
      :open="open"
      open-on-click
      ignore-filter
      :reset-search-term-on-blur="false"
      :reset-search-term-on-select="false"
      @update:open="setOpen"
    >
      <ComboboxAnchor class="combo-anchor">
        <ComboboxInput
          :id="id"
          type="text"
          :model-value="open ? term : selected"
          :placeholder="labels.search"
          autocomplete="off"
          spellcheck="false"
          @update:model-value="search"
        />
        <ComboboxTrigger :aria-label="label">
          <span v-html="icon('chevron-down', { size: 16 })"></span>
        </ComboboxTrigger>
      </ComboboxAnchor>
      <ComboboxPortal>
        <ComboboxContent class="combo-menu" position="popper" :side-offset="5" :collision-padding="8">
          <div v-if="!groups.length" class="combo-empty" role="status">{{ labels.noMatches }}</div>
          <ComboboxGroup v-for="[province, members] in groups" :key="province">
            <ComboboxLabel v-if="province" class="combo-province">{{ province }}</ComboboxLabel>
            <ComboboxItem v-for="region in members" :key="region.code" class="combo-option" :value="region.code">
              {{ region.name }}
            </ComboboxItem>
          </ComboboxGroup>
        </ComboboxContent>
      </ComboboxPortal>
    </ComboboxRoot>
  </div>
</template>

<!-- The list is outside this component in the page, so its styles are not scoped. -->
<style>
.place-combo label {
  display: block;
  margin-bottom: var(--s-2);
  color: var(--muted);
  font-size: var(--fs-xs);
}
.combo-anchor {
  position: relative;
  display: flex;
  align-items: center;
}
.combo-anchor input {
  width: 100%;
  padding: 0 30px 0 10px;
  text-overflow: ellipsis;
}
.combo-anchor button {
  position: absolute;
  right: 3px;
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: var(--r-1);
  background: transparent;
  color: var(--muted);
  cursor: pointer;
}
.combo-anchor button span {
  display: flex;
}
.combo-menu {
  z-index: 100;
  width: var(--reka-combobox-trigger-width);
  max-height: min(370px, var(--reka-combobox-content-available-height, 60vh));
  padding: 5px;
  overflow: auto;
  overscroll-behavior: contain;
  border: 1px solid var(--rule-strong);
  border-radius: var(--r-2);
  box-shadow: var(--shadow-pop);
  background: var(--surface);
  color: var(--ink);
  font-size: var(--fs-sm);
}
.combo-province {
  padding: var(--s-3) var(--s-4) var(--s-1);
  color: var(--muted);
  font-size: var(--fs-2xs);
}
.combo-option {
  min-height: 34px;
  padding: 6px 9px;
  border-radius: var(--r-1);
  outline: none;
  cursor: pointer;
}
.combo-option[data-highlighted] {
  background: var(--panel);
}
.combo-empty {
  padding: 12px;
  color: var(--muted);
}
</style>
