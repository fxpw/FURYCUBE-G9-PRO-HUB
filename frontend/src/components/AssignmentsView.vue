<script setup lang="ts">
import { t, actionName, buttonName } from "../i18n";
import { computed, ref } from "vue";
import { state, busy, run, notify, assignmentEdits } from "../store";
import { isDesktop } from "../bridge";
import type { AssignmentEdit, ButtonMapping } from "../types";
import AppIcon from "./AppIcon.vue";
const selected = ref(0),
  showHidden = ref(false),
  search = ref("");
const profile = computed(() => state.value.mapping?.profile);
const maxProfiles = computed(
  () => state.value.settings?.maxProfiles ?? profile.value ?? 0,
);
const scope = computed(
  () =>
    `${state.value.device.identity ?? state.value.device.connection}/${profile.value}`,
);
const drafts = computed(() => assignmentEdits[scope.value] ?? {});
const buttons = computed(() =>
  (state.value.mapping?.buttons || []).filter(
    (button) => showHidden.value || button.visible,
  ),
);
const button = computed(() =>
  state.value.mapping?.buttons.find((item) => item.index === selected.value),
);
function findAction(id: string | null) {
  return state.value.bindingActions.find((item) => item.id === id);
}
function isUnchanged(edit: AssignmentEdit, original: ButtonMapping) {
  return (
    findAction(edit.actionId)?.function === original.function &&
    edit.param1 === original.param1 &&
    edit.param2 === original.param2
  );
}
const pending = computed(() =>
  (state.value.mapping?.buttons ?? []).flatMap((item) => {
    const edit = drafts.value[item.index];
    return edit && !isUnchanged(edit, item)
      ? [{ index: item.index, ...edit }]
      : [];
  }),
);
const binding = computed(
  () =>
    button.value &&
    (drafts.value[button.value.index] ?? {
      actionId: button.value.bindingId ?? "",
      param1: button.value.param1,
      param2: button.value.param2,
    }),
);
function stage(edit: AssignmentEdit) {
  if (!button.value || busy.value) return;
  const entries = (assignmentEdits[scope.value] ??= {});
  if (isUnchanged(edit, button.value)) delete entries[button.value.index];
  else entries[button.value.index] = edit;
}
const actionId = computed({
  get: () => binding.value?.actionId ?? "",
  set: (id) => {
    const action = findAction(id);
    if (action)
      stage({
        actionId: id,
        param1: action.defaultParam1,
        param2: action.defaultParam2,
      });
  },
});
const param1 = computed(() => binding.value?.param1 ?? 0);
const param2 = computed({
  get: () => binding.value?.param2 ?? 0,
  set: (value) => {
    if (binding.value) stage({ ...binding.value, param2: value });
  },
});
const action = computed(() => findAction(actionId.value));
const groups = computed(() => [
  ...new Set(state.value.bindingActions.map((item) => item.category)),
]);
const mods = computed(() => [
  t("Левый Ctrl"),
  t("Левый Shift"),
  t("Левый Alt"),
  t("Левый Win"),
  t("Правый Ctrl"),
  t("Правый Shift"),
  t("Правый Alt"),
  t("Правый Win"),
]);
const writable = computed(
  () =>
    state.value.device.connected && isDesktop && !!profile.value && !busy.value,
);
const canSwitchProfile = computed(
  () =>
    writable.value &&
    maxProfiles.value > 1 &&
    state.value.settings?.fields.some(
      (field) => field.id === "active-profile" && field.canWrite,
    ),
);
const isByte = (value: number) =>
  Number.isInteger(value) && value >= 0 && value <= 255;
const canApply = computed(
  () =>
    writable.value &&
    pending.value.length > 0 &&
    pending.value.every(({ actionId, param1, param2 }) => {
      const action = findAction(actionId);
      return (
        !!action &&
        isByte(param1) &&
        isByte(param2) &&
        (action.parameterKind !== "Keyboard" || param1 !== 0 || param2 !== 0)
      );
    }),
);
async function switchProfile(event: Event) {
  const select = event.target as HTMLSelectElement;
  const next = Number(select.value);
  select.value = String(profile.value);
  if (!canSwitchProfile.value || next === profile.value) return;
  await run(
    "device.settings",
    {
      profile: profile.value,
      changes: [{ id: "active-profile", value: String(next) }],
    },
    t("Настройка профиля применена"),
  );
}
async function apply() {
  if (!canApply.value) return;
  const key = scope.value;
  const changes = pending.value;
  const result = await run("device.assignBatch", {
    profile: profile.value,
    changes,
  });
  if (!result) return;
  if (
    scope.value !== key ||
    !changes.every((edit) =>
      result.mapping?.buttons.some(
        (item) => item.index === edit.index && isUnchanged(edit, item),
      ),
    )
  ) {
    notify(t("Не удалось подтвердить все назначения после записи"), true);
    return;
  }
  delete assignmentEdits[key];
  notify(t("Назначения записаны и проверены"));
}
function toggleModifier(index: number, enabled: boolean) {
  if (!binding.value) return;
  const value = enabled
    ? param1.value | (1 << index)
    : param1.value & ~(1 << index);
  stage({ ...binding.value, param1: value });
}
function bindingName(id: string | null) {
  const found = findAction(id);
  return found ? actionName(found) : t("Неизвестное назначение");
}

const points = [
  { x: 83, y: 107, index: 0, label: "1" },
  { x: 190, y: 107, index: 1, label: "2" },
  { x: 136, y: 137, index: 2, label: "3" },
  { x: 45, y: 240, index: 7, label: "4" },
  { x: 44, y: 191, index: 6, label: "5" },
  { x: 138, y: 234, index: 3, label: "6" },
];
function buttonNumber(index: number) {
  return points.find((point) => point.index === index)?.label ?? index + 1;
}
</script>
<template>
  <div class="assignment-layout">
    <section class="panel mouse-panel">
      <div class="section-heading">
        <div>
          <span class="eyebrow">{{ t("КНОПКИ МЫШИ") }}</span>
          <h2>{{ t("Подберите действие") }}</h2>
        </div>
        <span class="tag">G9 PRO</span>
      </div>
      <svg
        class="mouse-art"
        viewBox="0 0 280 430"
        :aria-label="t('Схема кнопок G9 PRO')"
      >
        <defs>
          <linearGradient id="mouse-fill" x2="0.8" y2="1">
            <stop stop-color="#33363b" />
            <stop offset="1" stop-color="#16181c" />
          </linearGradient>
        </defs>
        <ellipse cx="140" cy="380" rx="94" ry="14" fill="#000" opacity=".25" />
        <path
          d="M140 38C67 38 40 85 36 166L31 293c-1 64 34 93 109 93s112-29 109-93l-5-127C239 85 214 38 140 38Z"
          fill="url(#mouse-fill)"
          stroke="#494b50"
          stroke-width="1.5"
        />
        <path
          d="M140 39v127M38 167l78 8m48 0 78-8"
          stroke="#111216"
          stroke-width="3"
        />
        <rect
          x="125"
          y="79"
          width="30"
          height="72"
          rx="13"
          fill="#111216"
          stroke="#484a50"
        />
        <path
          v-for="y in [92, 101, 110, 119, 128, 137]"
          :key="y"
          :d="`M131 ${y}h18`"
          stroke="#6a6c72"
        />
        <rect
          x="107"
          y="205"
          width="65"
          height="45"
          rx="7"
          fill="#0a0c0e"
          stroke="#52545a"
        />
        <text
          x="140"
          y="232"
          text-anchor="middle"
          fill="#9aa0a5"
          font-size="10"
          font-family="monospace"
        >
          OLED
        </text>
        <path
          d="M42 180v30m0 14v30"
          stroke="#63656b"
          stroke-width="6"
          stroke-linecap="round"
        />
        <text
          x="140"
          y="331"
          text-anchor="middle"
          font-size="14"
          fill="#55585e"
          font-family="sans-serif"
          letter-spacing="4"
        >
          FURY
        </text>
        <g
          v-for="point in points"
          :key="point.index"
          class="mouse-point"
          :class="{ chosen: selected === point.index }"
          role="button"
          tabindex="0"
          :aria-label="t('Выбрать кнопку {0}', point.label)"
          @click="selected = point.index"
          @keydown.enter="selected = point.index"
          @keydown.space.prevent="selected = point.index"
        >
          <circle :cx="point.x" :cy="point.y" r="13" />
          <text :x="point.x" :y="point.y + 4" text-anchor="middle">
            {{ point.label }}
          </text>
        </g>
      </svg>
      <p class="hint centered">
        {{ t("Выберите кнопку на схеме или в списке.") }}<br />{{
          t("Кнопка 6 — маленький экран на корпусе.")
        }}
      </p>
    </section>
    <div class="assignment-controls">
      <section class="panel">
        <div class="section-heading">
          <h2>{{ t("Назначения") }}</h2>
          <label class="checkbox small"
            ><input v-model="showHidden" type="checkbox" />{{
              t("Все действия")
            }}</label
          >
        </div>
        <label v-if="profile" class="field-label">
          {{ t("Активный профиль") }}
          <select
            :value="profile"
            :disabled="!canSwitchProfile"
            @change="switchProfile"
          >
            <option v-for="number in maxProfiles" :key="number" :value="number">
              {{ t("Профиль {0}", number) }}
            </option>
          </select>
        </label>
        <div v-if="!buttons.length" class="empty-state">
          <AppIcon name="mouse" :size="36" />
          <h3>{{ t("Сначала подключите мышь") }}</h3>
          <p>
            {{
              t(
                "После обнаружения здесь появятся назначения, прочитанные из её памяти.",
              )
            }}
          </p>
        </div>
        <div v-else class="button-list">
          <button
            v-for="item in buttons"
            :key="item.index"
            class="button-row"
            :class="{ selected: selected === item.index }"
            @click="selected = item.index"
          >
            <span class="button-number">{{
              buttonNumber(item.index)
            }}</span><span
              ><strong>{{ buttonName(item) }}</strong
              ><small>{{ bindingName(drafts[item.index]?.actionId ?? item.bindingId) }}</small>
              <small
                v-if="pending.some((entry) => entry.index === item.index)"
                >{{ t("Не сохранено") }}</small
              ></span
            ><AppIcon name="arrow" :size="14" />
          </button>
        </div>
      </section>
      <section v-if="button" class="panel binding-editor">
        <div class="section-heading">
          <div>
            <span class="eyebrow">{{ t("РЕДАКТИРОВАНИЕ") }}</span>
            <h2>{{ buttonName(button) }}</h2>
          </div>
          <span class="tag">{{ buttonNumber(selected) }}</span>
        </div>
        <label class="field-label"
          >{{ t("Действие")
          }}<select v-model="actionId" :disabled="!writable">
            <option disabled value="">{{ t("Выберите действие") }}</option>
            <optgroup v-for="group in groups" :key="group" :label="t(group)">
              <option
                v-for="item in state.bindingActions.filter(
                  (a) => a.category === group,
                )"
                :key="item.id"
                :value="item.id"
              >
                {{ actionName(item) }}
              </option>
            </optgroup>
          </select></label
        >
        <template v-if="action?.parameterKind === 'Keyboard'"
          ><label class="field-label"
            >{{ t("Клавиша")
            }}<input
              v-model="search"
              :placeholder="t('Поиск клавиши…')"
            /><select v-model="param2" :disabled="!writable">
              <option :value="0">{{ t("Только модификаторы") }}</option>
              <option
                v-for="key in state.keyboardKeys.filter((k) =>
                  t(k.name).toLowerCase().includes(search.toLowerCase()),
                )"
                :key="key.usage"
                :value="key.usage"
              >
                {{ t(key.name) }}
              </option>
            </select></label
          >
          <div class="field-label">
            {{ t("Модификаторы") }}
            <div class="modifier-grid">
              <label
                v-for="(modifier, index) in mods"
                :key="modifier"
                class="checkbox"
                ><input
                  type="checkbox"
                  :disabled="!writable"
                  :checked="Boolean(param1 & (1 << index))"
                  @change="
                    toggleModifier(
                      index,
                      ($event.target as HTMLInputElement).checked,
                    )
                  "
                />{{ modifier }}</label
              >
            </div>
          </div></template
        >
        <label v-else-if="action?.parameterKind === 'Macro'" class="field-label"
          >{{ t("Уже записанный слот в мыши")
          }}<select v-model="param2" :disabled="!writable">
            <option v-for="slot in 32" :key="slot" :value="slot">
              {{ t("Слот") }} {{ slot
              }}{{ slot === 13 ? t("· штатный для кнопки-экрана") : "" }}
            </option></select
          ><small class="hint">{{
            t(
              "Назначает макрос, который уже находится в памяти. Локальный редактор последовательностей не загружает его в мышь.",
            )
          }}</small></label
        >
        <label
          v-else-if="action?.parameterKind === 'Sniper'"
          class="field-label"
          >{{ t("Уровень DPI при удержании")
          }}<select v-model="param2" :disabled="!writable">
            <option v-for="stage in 8" :key="stage" :value="stage">
              {{ t("Уровень") }} {{ stage }}
            </option>
          </select></label
        >
        <label v-else-if="action?.parameterKind === 'Fire'" class="field-label"
          >{{ t("Параметр скоростного клика")
          }}<input
            v-model.number="param2"
            type="number"
            min="0"
            max="255"
            :disabled="!writable"
        /></label>
        <div class="action-bar">
          <span class="hint" aria-live="polite">{{
            t("Назначений к записи: {0}", pending.length)
          }}</span>
          <button
            v-if="pending.length"
            class="button"
            :disabled="!writable"
            @click="delete assignmentEdits[scope]"
          >
            {{ t("Сбросить правки") }}
          </button>
          <button class="button primary" :disabled="!canApply" @click="apply">
            <AppIcon name="check" :size="16" />{{ t("Применить") }}
          </button>
        </div>
      </section>
    </div>
  </div>
</template>
