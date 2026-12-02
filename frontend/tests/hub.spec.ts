import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { AppState } from "../src/types";

function fixture(): AppState {
  return {
    app: { autostart: false, resumeOled: false, busy: false },
    device: {
      connected: true,
      connection: "usb",
      name: "G9 PRO",
      firmware: "1.08 / OL5",
      profile: 1,
      settingsAvailable: true,
      lastReadAt: "2026-11-16T00:00:00Z",
    },
    mapping: {
      profile: 1,
      buttons: Array.from({ length: 8 }, (_, i) => ({
        index: i,
        name: `Кнопка ${i + 1}`,
        physicalLabel: [
          "Левая кнопка",
          "Правая кнопка",
          "Колёсико",
          "Кнопка-экран",
          "Скрытый слот DPI",
          "Скрытый слот режима",
          "Назад",
          "Вперёд",
        ][i],
        visible: i !== 4 && i !== 5,
        function: 2,
        param1: 0,
        param2: 0,
        bindingId: "left",
      })),
    },
    bindingActions: [
      {
        id: "left",
        name: "Левый клик",
        category: "Мышь",
        function: 2,
        defaultParam1: 0,
        defaultParam2: 0,
        parameterKind: "None",
      },
      {
        id: "keyboard",
        name: "Одиночная клавиша или сочетание",
        category: "Клавиатура",
        function: 17,
        defaultParam1: 0,
        defaultParam2: 39,
        parameterKind: "Keyboard",
      },
      {
        id: "macro",
        name: "Макрос из памяти мыши",
        category: "Макрос",
        function: 18,
        defaultParam1: 0,
        defaultParam2: 13,
        parameterKind: "Macro",
      },
    ],
    keyboardKeys: [
      { name: "0", usage: 39 },
      { name: "A", usage: 4 },
    ],
    settings: {
      profile: 1,
      activeProfile: 1,
      maxProfiles: 3,
      readAtUtc: "2026-11-16T00:00:00Z",
      fields: [
        {
          id: "dpi.value1",
          name: "DPI: уровень 1",
          type: "dpi",
          value: "1600",
          unit: "DPI",
          min: 50,
          max: 22000,
          step: 50,
          options: [],
          canWrite: true,
        },
        {
          id: "dpi.enabledMask",
          name: "Уровни DPI",
          type: "integer",
          value: "63",
          unit: "",
          min: 1,
          max: 255,
          step: 1,
          options: [],
          canWrite: true,
        },
        {
          id: "sensor.angleSnap",
          name: "Коррекция углов",
          type: "choice",
          value: "0",
          unit: "",
          min: 0,
          max: 1,
          step: 1,
          options: [
            { value: "0", name: "Выкл." },
            { value: "1", name: "Вкл." },
          ],
          canWrite: true,
        },
        {
          id: "sensor.lod",
          name: "Высота отрыва (LOD)",
          type: "unsupported",
          value: null,
          unit: "",
          min: null,
          max: null,
          step: null,
          options: [],
          canWrite: false,
          unsupportedReason: "Настройка PAW3311 не подтверждена",
        },
      ],
    },
    screen: {
      project: {
        Version: 1,
        Width: 120,
        Height: 28,
        CultureName: "ru-RU",
        ImageFile: null,
        ImageX: 0,
        ImageY: 0,
        ImageWidth: 120,
        ImageHeight: 28,
        ImageOptions: {
          Resize: 0,
          Threshold: 128,
          Dither: false,
          Invert: false,
          BackgroundLit: false,
        },
        Composition: 1,
        Widgets: [
          {
            Id: "clock",
            Kind: 1,
            X: 2,
            Y: 3,
            Width: 55,
            Height: 12,
            Text: "",
            Format: "HH:mm",
            FontSize: 9,
            Bold: false,
            Lit: true,
            ClearBackground: true,
            ShowLabel: true,
          },
        ],
      },
      pngBase64: "",
      status: "Офлайн-тест: устройство не используется",
      live: false,
      intervalSeconds: 1,
      waitForIdle: false,
      widgetNames: [],
    },
    macros: [
      {
        name: "Клавиша 0",
        repeatMode: "Counted",
        repeatCount: 1,
        steps: [
          { kind: "KeyDown", virtualKey: 48 },
          { kind: "Delay", milliseconds: 50 },
          { kind: "KeyUp", virtualKey: 48 },
        ],
      },
    ],
    profiles: [{ id: "work", name: "Работа" }],
    logs: ["Synthetic bridge fixture; no device operations"],
  };
}

async function desktop(page: Page, connection: "usb" | "radio" = "usb") {
  const initial = fixture();
  initial.device.connection = connection;
  await page.addInitScript((initial: AppState) => {
    const onboard = Array.from({ length: 3 }, (_, i) => ({
      profile: i + 1,
      buttons: structuredClone(initial.mapping!.buttons),
    }));
    initial.mapping = onboard[0];
    const native = {
      state: initial,
      requests: [] as { id: string; method: string; payload: any }[],
      listeners: [] as ((event: { data: any }) => void)[],
    };
    (window as any).__native = native;
    const send = (message: unknown) =>
      native.listeners.forEach((listener) => listener({ data: message }));
    (window as any).__pushState = () =>
      send({ event: "state", data: JSON.parse(JSON.stringify(native.state)) });
    const webview = {
      addEventListener(
        _type: string,
        listener: (event: { data: any }) => void,
      ) {
        native.listeners.push(listener);
      },
      postMessage(request: { id: string; method: string; payload: any }) {
        native.requests.push(request);
        let result: unknown = native.state;
        if (request.method === "screen.update") {
          native.state.screen.project = request.payload.project;
          const canvas = document.createElement("canvas");
          canvas.width = native.state.screen.project.Widgets.length + 1;
          canvas.height = 1;
          native.state.screen.pngBase64 = canvas.toDataURL();
          result = native.state.screen;
        }
        if (request.method === "screen.live")
          native.state.screen.live = request.payload.enabled;
        if (request.method === "screen.schedule") {
          native.state.screen.intervalSeconds = request.payload.intervalSeconds;
          native.state.screen.waitForIdle = request.payload.waitForIdle;
        }
        if (request.method === "device.assignBatch") {
          for (const { index, actionId, param1, param2 } of request.payload
            .changes) {
            const action = native.state.bindingActions.find(
              (item) => item.id === actionId,
            )!;
            Object.assign(native.state.mapping!.buttons[index], {
              bindingId: actionId,
              function: action.function,
              param1,
              param2,
            });
          }
        }
        if (request.method === "device.settings") {
          for (const change of request.payload.changes) {
            const field = native.state.settings!.fields.find(
              (item) => item.id === change.id,
            );
            if (field) field.value = change.value;
            if (change.id === "active-profile") {
              const profile = Number(change.value);
              native.state.mapping = onboard[profile - 1];
              native.state.device.profile = profile;
              native.state.settings!.profile = profile;
              native.state.settings!.activeProfile = profile;
            }
          }
          native.state.profileDraft = null;
          native.state.settings!.readAtUtc = new Date().toISOString();
        }
        if (request.method === "profiles.open")
          native.state.profileDraft = {
            schemaVersion: 1,
            name: "Работа",
            values: { "dpi.value1": "3200" },
            keymapHex: "test-fixture-never-sent-to-hardware",
          };
        if (request.method === "app.preferences")
          Object.assign(native.state.app, request.payload);
        queueMicrotask(() =>
          send({
            id: request.id,
            ok: true,
            data: JSON.parse(JSON.stringify(result)),
          }),
        );
      },
    };
    Object.defineProperty(window, "chrome", {
      configurable: true,
      value: { webview },
    });
  }, initial);
  await page.goto("/");
  await expect(page.locator(".device-status")).toContainText(
    connection === "usb" ? "USB" : "2.4 ГГц",
  );
}
async function requests(page: Page, method: string) {
  return page.evaluate(
    (m) => (window as any).__native.requests.filter((r: any) => r.method === m),
    method,
  );
}

test("browser preview never claims a connected mouse; all sections render", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(
    page.getByText("Предпросмотр интерфейса в браузере"),
  ).toBeVisible();
  await expect(page.locator(".device-status")).toContainText("Не подключена");
  await page.getByRole("button", { name: "Экран OLED", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "На OLED", exact: true }),
  ).toBeDisabled();
  await expect(page.locator(".oled-stage canvas")).toBeVisible();
  await page.locator(".add-layer select").selectOption("0");
  await page.getByRole("button", { name: "Виджет", exact: true }).click();
  await expect(page.locator(".layer-list .layer-row")).toHaveCount(2);
  await page.screenshot({
    path: "test-results/browser-oled.png",
    fullPage: true,
  });
  for (const name of [
    "DPI и сенсор",
    "Макросы",
    "Профили",
    "Настройки",
    "Назначения",
  ]) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(page.locator("h1")).toHaveText(name);
  }
  expect(errors).toEqual([]);
});

test("keyboard binding sends exact native action and modifier mask", async ({
  page,
}) => {
  await desktop(page);
  await page.getByRole("button", { name: /Кнопка-экран/ }).click();
  await page.locator(".binding-editor select").first().selectOption("keyboard");
  await page.getByLabel("Левый Ctrl", { exact: true }).check();
  await page.getByRole("button", { name: "Применить", exact: true }).click();
  const sent = await requests(page, "device.assignBatch");
  expect(sent).toHaveLength(1);
  expect(sent[0].payload).toEqual({
    profile: 1,
    changes: [{ index: 3, actionId: "keyboard", param1: 1, param2: 39 }],
    locale: "ru",
  });
  expect(typeof sent[0].id).toBe("string");
});

test("radio state updates keep an unsaved binding until Apply", async ({
  page,
}) => {
  await desktop(page, "radio");
  const screenButton = page.getByRole("button", { name: /Кнопка-экран/ });
  const action = page.locator(".binding-editor select").first();
  const key = page.locator(".binding-editor select").nth(1);
  const modifier = page.getByLabel("Левый Ctrl", { exact: true });
  await screenButton.click();
  await action.selectOption("keyboard");
  await key.selectOption("4");
  await modifier.check();

  await page.evaluate(() => (window as any).__pushState());
  await expect(action).toHaveValue("keyboard");
  await expect(key).toHaveValue("4");
  await expect(modifier).toBeChecked();
  await expect(screenButton).toContainText("Не сохранено");
  expect(await page.evaluate(() => (window as any).__native.state.mapping.buttons[3].bindingId)).toBe("left");
  expect(await requests(page, "device.assignBatch")).toHaveLength(0);

  await page.getByRole("button", { name: "Применить", exact: true }).click();
  await expect(screenButton).toContainText("Одиночная клавиша или сочетание");
  await page.evaluate(() => (window as any).__pushState());
  await expect(key).toHaveValue("4");
  await expect(modifier).toBeChecked();
  const sent = await requests(page, "device.assignBatch");
  expect(sent).toHaveLength(1);
  expect(sent[0].payload).toMatchObject({
    profile: 1,
    changes: [{ index: 3, actionId: "keyboard", param1: 1, param2: 4 }],
  });
});

test("switching onboard profiles preserves drafts and applies only the active batch", async ({
  page,
}) => {
  await desktop(page, "radio");
  await page.evaluate(() => {
    const browser = window as any;
    browser.__native.state.settings.fields.push({
      id: "active-profile",
      value: "1",
      canWrite: true,
    });
    browser.__pushState();
  });
  const profile = page.getByRole("combobox", { name: "Активный профиль", exact: true });
  const action = page.locator(".binding-editor select").first();
  const apply = page.getByRole("button", { name: "Применить", exact: true });
  await page
    .getByRole("button", { name: "Выбрать кнопку 6", exact: true })
    .click();
  await action.selectOption("keyboard");
  await page
    .getByRole("button", { name: "Выбрать кнопку 4", exact: true })
    .click();
  await action.selectOption("macro");
  await page
    .getByRole("button", { name: "Выбрать кнопку 5", exact: true })
    .click();
  await action.selectOption("keyboard");
  await page.locator(".binding-editor select").nth(1).selectOption("4");
  await expect(page.getByText("Назначений к записи: 3")).toBeVisible();

  await profile.selectOption("2");
  await expect(profile).toHaveValue("2");
  await expect(apply).toBeDisabled();
  await expect(action).toHaveValue("left");
  await action.selectOption("macro");

  await profile.selectOption("1");
  await expect(page.getByText("Назначений к записи: 3")).toBeVisible();
  await expect(action).toHaveValue("keyboard");
  await apply.click();
  await expect(page.getByText("Назначений к записи: 0")).toBeVisible();
  expect(await requests(page, "device.assignBatch")).toMatchObject([
    {
      payload: {
        profile: 1,
        changes: [
          { index: 3, actionId: "keyboard", param1: 0, param2: 39 },
          { index: 6, actionId: "keyboard", param1: 0, param2: 4 },
          { index: 7, actionId: "macro", param1: 0, param2: 13 },
        ],
      },
    },
  ]);

  await profile.selectOption("2");
  await expect(page.getByText("Назначений к записи: 1")).toBeVisible();
  await expect(action).toHaveValue("macro");
  await page.getByRole("button", { name: "Сбросить правки" }).click();
  await expect(action).toHaveValue("left");
  await expect(apply).toBeDisabled();
});

test("identical native pushes preserve pending setting edits; apply uses readback profile", async ({
  page,
}) => {
  await desktop(page);
  await page.getByRole("button", { name: "DPI и сенсор", exact: true }).click();
  const input = page.locator(
    'input[type="number"][aria-label="DPI: уровень 1"]',
  );
  await input.fill("3200");
  await input.blur();
  await page.evaluate(() => (window as any).__pushState());
  await expect(input).toHaveValue("3200");
  await expect(
    page.getByRole("button", { name: "Применить 1", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Применить 1", exact: true }).click();
  const sent = await requests(page, "device.settings");
  expect(sent[0].payload).toEqual({
    profile: 1,
    changes: [{ id: "dpi.value1", value: "3200" }],
    includeButtons: false,
    locale: "ru",
  });
});

test("preset values are staged against real baseline; keymap restore requires explicit checkbox", async ({
  page,
}) => {
  await desktop(page);
  await page.getByRole("button", { name: "Профили", exact: true }).click();
  await page.getByRole("button", { name: "Открыть", exact: true }).click();
  await expect(page.locator("h1")).toHaveText("DPI и сенсор");
  await expect(
    page.locator('input[type="number"][aria-label="DPI: уровень 1"]'),
  ).toHaveValue("3200");
  expect(
    await page.evaluate(
      () => (window as any).__native.state.settings.fields[0].value,
    ),
  ).toBe("1600");
  await expect(
    page.getByLabel("Также применить назначения кнопок из профиля"),
  ).not.toBeChecked();
  await page.getByLabel("Также применить назначения кнопок из профиля").check();
  await page.getByRole("button", { name: "Применить 1", exact: true }).click();
  expect(
    (await requests(page, "device.settings"))[0].payload.includeButtons,
  ).toBe(true);
});

test("OLED debounces native previews and flushes latest Pascal DTO before upload", async ({
  page,
}) => {
  await desktop(page);
  await page.getByRole("button", { name: "Экран OLED", exact: true }).click();
  const x = page.locator(
    'input[type="number"][aria-label="По горизонтали · X"]',
  );
  await x.fill("18");
  await x.blur();
  const width = page.locator('input[type="number"][aria-label="Ширина"]');
  await width.fill("84");
  await width.blur();
  await page.getByRole("button", { name: "На OLED", exact: true }).click();
  const sent = await page.evaluate(() => (window as any).__native.requests);
  const update = sent.filter((r: any) => r.method === "screen.update").at(-1);
  expect(update.payload.project.Widgets[0].X).toBe(18);
  expect(update.payload.project.Widgets[0].Width).toBe(84);
  expect(typeof update.payload.project.Widgets[0].Kind).toBe("number");
  expect(sent.at(-1).method).toBe("screen.upload");
});

test("OLED deletion refreshes native preview after enabling live with no pending edit", async ({
  page,
}) => {
  await desktop(page);
  await page.getByRole("button", { name: "Экран OLED", exact: true }).click();
  await page.getByLabel("Автообновление OLED").check();
  await expect.poll(async () => (await requests(page, "screen.live")).length).toBe(1);
  await page.getByRole("button", { name: "Удалить выбранный слой" }).click();
  await expect(page.locator(".layer-list .layer-row")).toHaveCount(0);
  await expect.poll(async () => (await requests(page, "screen.update")).length).toBe(1);
  const [update] = await requests(page, "screen.update");
  expect(update.payload.project.Widgets).toEqual([]);
  await expect(page.locator(".oled-stage img")).toHaveJSProperty("naturalWidth", 1);
  expect(await requests(page, "screen.upload")).toHaveLength(0);
});

test("OLED interval and idle controls save separately from live mode", async ({ page }) => {
  await desktop(page);
  await page.getByRole("button", { name: "Экран OLED", exact: true }).click();
  const interval = page.getByRole("combobox", { name: "Интервал обновления", exact: true });
  const idle = page.getByLabel("Ждать паузы во вводе");
  await interval.selectOption("60");
  await idle.check();
  await interval.selectOption("3600");
  await expect.poll(async () => (await requests(page, "screen.schedule")).at(-1)?.payload).toEqual({
    intervalSeconds: 3600,
    locale: "ru",
    waitForIdle: true,
  });
  await interval.selectOption("custom");
  const custom = page.getByRole("spinbutton", { name: "Интервал в секундах" });
  await custom.fill("75");
  await custom.blur();
  await expect.poll(async () => (await requests(page, "screen.schedule")).at(-1)?.payload).toEqual({
    intervalSeconds: 75,
    locale: "ru",
    waitForIdle: true,
  });
  await expect(page.getByLabel("Автообновление OLED")).not.toBeChecked();
  expect(await requests(page, "screen.live")).toHaveLength(0);
  await page.locator(".language-control select").selectOption("en");
  await expect(page.getByRole("spinbutton", { name: "Interval in seconds" })).toHaveValue("75");
  await expect(page.getByLabel("Wait until input is idle")).toBeChecked();
});

test("OLED adds a full-width battery indicator with a silhouette in browser preview", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Экран OLED", exact: true }).click();
  await page.getByLabel("Добавляемый виджет").selectOption({ label: "Индикатор батареи" });
  await page.getByRole("button", { name: "Виджет", exact: true }).click();
  await expect(page.locator(".layer-list .layer-row").first()).toContainText("113 × 9");
  await expect(page.getByLabel("Светлый индикатор")).toBeChecked();
  const canvas = page.locator<HTMLCanvasElement>(".oled-stage canvas");
  await expect.poll(async () => canvas.evaluate((element) => {
    const context = element.getContext("2d")!;
    return [context.getImageData(3, 14, 1, 1).data[0] > 200,
      context.getImageData(115, 18, 1, 1).data[0] > 200,
      context.getImageData(58, 18, 1, 1).data[0] > 200];
  })).toEqual([true, true, true]);
});

test("OLED image and widgets reorder, keep image properties open, and delete the right-clicked layer", async ({
  page,
}) => {
  await desktop(page);
  await page.evaluate(() => {
    const fixture = (window as any).__native.state.screen.project;
    fixture.ImageFile = "C:/test/fixture.png";
    fixture.Composition = 2;
    fixture.Widgets.push({ ...fixture.Widgets[0], Id: "cpu", Kind: 4, X: 60 });
    (window as any).__pushState();
  });
  await page.getByRole("button", { name: "Экран OLED", exact: true }).click();
  const layerNames = page.locator(".layer-list .layer-row strong");
  await expect(layerNames).toHaveText(["Загрузка CPU", "Часы", "Изображение"]);
  await page.getByRole("button", { name: "Настройки изображения" }).click();
  await expect(page.getByLabel("Масштабирование")).toBeVisible();
  await page.evaluate(() => (window as any).__pushState());
  await expect(page.getByLabel("Инвертировать цвета")).toBeVisible();

  const rows = page.locator(".layer-list .layer-row");
  await rows.filter({ hasText: "Часы" }).dragTo(rows.filter({ hasText: "Загрузка CPU" }), {
    targetPosition: { x: 30, y: 5 },
  });
  await expect(layerNames).toHaveText(["Часы", "Загрузка CPU", "Изображение"]);
  await rows.filter({ hasText: "Изображение" }).dragTo(rows.filter({ hasText: "Часы" }), {
    targetPosition: { x: 30, y: 5 },
  });
  await expect(layerNames).toHaveText(["Изображение", "Часы", "Загрузка CPU"]);
  await expect.poll(async () => (await requests(page, "screen.update")).at(-1)?.payload.project.ImageLayerIndex).toBe(2);

  await rows.filter({ hasText: "Загрузка CPU" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Удалить слой" }).click();
  await expect(layerNames).toHaveText(["Изображение", "Часы"]);
  await expect(page.getByLabel("Инвертировать цвета")).toBeVisible();
  await expect.poll(async () => (await requests(page, "screen.update")).at(-1)?.payload.project.ImageLayerIndex).toBe(1);
  const update = (await requests(page, "screen.update")).at(-1);
  expect(update.payload.project.Widgets.map((widget: { Id: string }) => widget.Id)).toEqual(["clock"]);
});

test("radio settings allow qualified edits and show unknown power without invented zero", async ({
  page,
}) => {
  await desktop(page);
  await page.evaluate(() => {
    const n = (window as any).__native;
    n.state.device.connection = "radio";
    n.state.settings.fields.push({
      id: "sleep.idleMinutes",
      name: "Таймер режима ожидания",
      type: "integer",
      value: null,
      unit: "мин",
      min: 1,
      max: 60,
      step: 1,
      options: [],
      canWrite: false,
      unsupportedReason: "Нет достоверного исходного значения.",
    });
    (window as any).__pushState();
  });
  await page.getByRole("button", { name: "DPI и сенсор", exact: true }).click();
  const dpi = page.locator('input[type="number"][aria-label="DPI: уровень 1"]');
  await expect(dpi).toBeEnabled();
  await dpi.fill("3200");
  await dpi.blur();
  await page.getByRole("button", { name: "Применить 1", exact: true }).click();
  expect((await requests(page, "device.settings"))[0].payload.changes).toEqual([
    { id: "dpi.value1", value: "3200" },
  ]);
  await page.getByRole("tab", { name: "Питание", exact: true }).click();
  await expect(page.locator(".settings-grid")).toContainText(
    "Нет достоверного исходного значения.",
  );
  await expect(page.locator('.settings-grid input[type="number"]')).toHaveCount(
    0,
  );
  await expect(page.locator(".settings-grid")).toContainText("—");
  await page.locator(".language-control select").selectOption("en");
  await expect(page.locator(".notice")).toContainText(
    "Connect USB for power timers and debounce.",
  );
});

for (const revision of ["OL4", "OL5", "OL6", "OL7", "OL8", "OLC"]) {
  test(`${revision} radio permits editor but blocks unqualified OLED upload and live`, async ({
    page,
  }) => {
    await desktop(page);
    await page.evaluate((revision) => {
      const n = (window as any).__native;
      n.state.device.connection = "radio";
      n.state.device.firmware = `1.08 / ${revision}`;
      (window as any).__pushState();
    }, revision);
    await page.getByRole("button", { name: "Экран OLED", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "На OLED", exact: true }),
    ).toBeDisabled();
    await expect(
      page.getByLabel("Автообновление OLED"),
    ).toBeDisabled();
    await expect(
      page.getByText(/Для 2\.4G нужна OL9, OLA, OLB, OLD или OLE и активный профиль 1/),
    ).toBeVisible();
    await page.locator(".language-control select").selectOption("en");
    await expect(
      page.getByText(/2\.4G requires OL9, OLA, OLB, OLD or OLE and active profile 1/),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Upload to OLED", exact: true }),
    ).toBeDisabled();
    expect(await requests(page, "screen.upload")).toHaveLength(0);
  });
}

for (const revision of ["OL9", "OLA", "OLB", "OLD", "OLE"]) {
  test(`${revision} radio allows OLED only on active profile 1`, async ({
    page,
  }) => {
    await desktop(page);
    await page.evaluate((revision) => {
      const n = (window as any).__native;
      n.state.device.connection = "radio";
      n.state.device.firmware = `1.08 / ${revision}`;
      n.state.device.profile = 2;
      (window as any).__pushState();
    }, revision);
    await page.getByRole("button", { name: "Экран OLED", exact: true }).click();
    const upload = page.getByRole("button", { name: "На OLED", exact: true });
    const live = page.getByLabel("Автообновление OLED");
    await expect(upload).toBeDisabled();
    await expect(live).toBeDisabled();
    await page.evaluate(() => {
      (window as any).__native.state.device.profile = 1;
      (window as any).__pushState();
    });
    await expect(upload).toBeEnabled();
    await expect(live).toBeEnabled();
    await upload.click();
    expect(await requests(page, "screen.upload")).toHaveLength(1);
  });
}

for (const revision of ["OL7", "OL8", "OL9", "OLA", "OLB", "OLD", "OLE"]) {
  test(`${revision} USB permits a guarded control upload`, async ({
    page,
  }) => {
    await desktop(page);
    await page.evaluate((revision) => {
      (window as any).__native.state.device.firmware = `1.08 / ${revision}`;
      (window as any).__pushState();
    }, revision);
    await page.getByRole("button", { name: "Экран OLED", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "На OLED", exact: true }),
    ).toBeEnabled();
    expect(await requests(page, "screen.upload")).toHaveLength(0);
  });
}

test("local macro save uses portable lowercamel schema and leaves upload unavailable", async ({
  page,
}) => {
  await desktop(page);
  await page.getByRole("button", { name: "Макросы", exact: true }).click();
  await page.getByRole("button", { name: /Клавиша 0/ }).click();
  await page.getByLabel("Название", { exact: true }).fill("Новая клавиша");
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  const sent = await requests(page, "macros.save");
  expect(sent[0].payload.originalName).toBe("Клавиша 0");
  expect(sent[0].payload.document.name).toBe("Новая клавиша");
  expect(sent[0].payload.document.steps[1]).toEqual({
    kind: "Delay",
    milliseconds: 50,
  });
  await expect(
    page.getByText(/Загрузка новых макросов в память мыши пока не подключена/),
  ).toBeVisible();
});

test("native preference state drives switch after successful reply", async ({
  page,
}) => {
  await desktop(page);
  await page.getByRole("button", { name: "Настройки", exact: true }).click();
  const autostart = page.getByLabel("Запускать HUB вместе с Windows", {
    exact: false,
  });
  await autostart.check();
  expect((await requests(page, "app.preferences"))[0].payload).toEqual({
    autostart: true,
    locale: "ru",
  });
  await expect(autostart).toBeChecked();
});

test("OLED pointer drag and corner resize update independent layer geometry", async ({
  page,
}) => {
  await desktop(page);
  await page.getByRole("button", { name: "Экран OLED", exact: true }).click();
  const stage = await page.locator(".oled-stage").boundingBox();
  const layer = await page.locator(".layer-rect.selected").boundingBox();
  expect(stage).not.toBeNull();
  expect(layer).not.toBeNull();
  await page.mouse.move(layer!.x + 20, layer!.y + 15);
  await page.mouse.down();
  await page.mouse.move(layer!.x + 20 + stage!.width / 12, layer!.y + 15, {
    steps: 4,
  });
  await page.mouse.up();
  await expect(
    page.locator('input[type="number"][aria-label="По горизонтали · X"]'),
  ).toHaveValue("12");
  const handle = await page
    .locator(".layer-rect.selected .resize-handle")
    .boundingBox();
  await page.mouse.move(
    handle!.x + handle!.width / 2,
    handle!.y + handle!.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    handle!.x + handle!.width / 2 + stage!.width / 24,
    handle!.y + handle!.height / 2 + stage!.height / 14,
    { steps: 3 },
  );
  await page.mouse.up();
  await expect(
    page.locator('input[type="number"][aria-label="Ширина"]'),
  ).toHaveValue("60");
  await expect(
    page.locator('input[type="number"][aria-label="Высота"]'),
  ).toHaveValue("14");
  await page.getByRole("button", { name: "На OLED", exact: true }).click();
  const sent = await requests(page, "screen.update");
  expect(sent.at(-1).payload.project.Widgets[0]).toMatchObject({
    X: 12,
    Y: 3,
    Width: 60,
    Height: 14,
  });
});

test("OLED rotates the selection and resizes it along the widget axes", async ({ page }) => {
  await desktop(page);
  await page.getByRole("button", { name: "Экран OLED", exact: true }).click();
  const number = (label: string) => page.getByRole("spinbutton", { name: label, exact: true });
  const set = async (label: string, value: string) => {
    const input = number(label);
    await input.fill(value);
    await input.press("Tab");
  };
  await expect(number("Поворот виджета")).toHaveValue("0");
  await set("По горизонтали · X", "30");
  await set("По вертикали · Y", "6");
  await set("Ширина", "12");
  await set("Высота", "8");
  await set("Поворот виджета", "90");

  const layer = page.locator(".layer-rect.selected");
  await expect(layer).toHaveCSS("transform", "matrix(0, 1, -1, 0, 0, 0)");
  const stage = (await page.locator(".oled-stage").boundingBox())!;
  const handle = (await layer.locator(".resize-handle").boundingBox())!;
  const x = handle.x + handle.width / 2;
  const y = handle.y + handle.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + (4 * stage.height) / 28, { steps: 3 });
  await page.mouse.up();
  await expect(number("Ширина")).toHaveValue("16");
  await expect(number("Высота")).toHaveValue("8");

  await set("Поворот виджета", "37");
  await page.getByRole("button", { name: "На OLED", exact: true }).click();
  const updates = await requests(page, "screen.update");
  expect(updates.at(-1).payload.project.Widgets[0]).toMatchObject({
    X: 28,
    Y: 8,
    Width: 16,
    Height: 8,
    Rotation: 37,
  });
});

test("native error keeps preference unchanged and shows the actual error", async ({
  page,
}) => {
  await desktop(page);
  await page.evaluate(() => {
    const native = (window as any).__native;
    const transport = (window as any).chrome.webview;
    const original = transport.postMessage.bind(transport);
    transport.postMessage = (request: any) => {
      if (request.method !== "app.preferences") return original(request);
      queueMicrotask(() =>
        native.listeners.forEach((listener: any) =>
          listener({
            data: {
              id: request.id,
              ok: false,
              error: "Тест: автозапуск не изменён",
            },
          }),
        ),
      );
    };
  });
  await page.getByRole("button", { name: "Настройки", exact: true }).click();
  const input = page.getByLabel("Запускать HUB вместе с Windows", {
    exact: false,
  });
  await input.click();
  await expect(page.getByRole("status")).toContainText(
    "Тест: автозапуск не изменён",
  );
  await expect(input).not.toBeChecked();
});

test("English covers all six browser views, persists reload and switches back to Russian", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".language-control select").selectOption("en");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("h1")).toHaveText("Button assignments");
  for (const name of [
    "Button assignments",
    "DPI & sensor",
    "OLED display",
    "Macros",
    "Profiles",
    "Settings",
  ]) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(page.locator("h1")).toHaveText(name);
    const text = (await page.locator("body").innerText()).replaceAll(
      "Русский",
      "",
    );
    expect(
      text.match(/[А-Яа-яЁё]+/g),
      `Untranslated text in ${name}: ${text}`,
    ).toBeNull();
  }
  await expect(page.locator(".language-preference select")).toHaveValue("en");
  await page.reload();
  await expect(page.locator("h1")).toHaveText("Button assignments");
  await expect(page.locator(".language-control select")).toHaveValue("en");
  await page.getByRole("button", { name: "OLED display", exact: true }).click();
  await page.screenshot({
    path: "test-results/english-oled.png",
    fullPage: true,
  });
  await page.locator(".language-control select").selectOption("ru");
  await expect(page.locator("html")).toHaveAttribute("lang", "ru");
  await expect(page.locator("h1")).toHaveText("Экран OLED");
});

test("English translates native action catalog and setting metadata without renaming user content", async ({
  page,
}) => {
  await desktop(page);
  const bindings = readFileSync(
    new URL("../../src/G9Bindings.cs", import.meta.url),
    "utf8",
  );
  const catalog = [
    ...bindings.matchAll(/Action\("([^"]+)",\s*"([^"]+)",\s*"([^"]+)"/g),
  ].map((match) => ({
    id: match[1],
    name: match[2],
    category: match[3],
    function: 2,
    defaultParam1: 0,
    defaultParam2: 0,
    parameterKind: "None",
  }));
  await page.evaluate((items) => {
    (window as any).__native.state.bindingActions = items;
    (window as any).__native.state.settings.fields.push({
      id: "active-profile",
      name: "Активный профиль",
      type: "choice",
      value: "1",
      unit: "",
      min: 1,
      max: 5,
      step: 1,
      canWrite: true,
      options: Array.from({ length: 5 }, (_, i) => ({
        value: String(i + 1),
        name: `Профиль ${i + 1}`,
      })),
    });
    (window as any).__pushState();
  }, catalog);
  await page.locator(".language-control select").selectOption("en");
  await expect(page.locator(".button-list")).toContainText("Left button");
  const options = await page
    .locator(".binding-editor select")
    .first()
    .textContent();
  expect(options).not.toMatch(/[А-Яа-яЁё]/);
  expect(options).toContain("Single key or shortcut");
  expect(
    await page.locator(".binding-editor optgroup").allTextContents(),
  ).toHaveLength(new Set(catalog.map((item) => item.category)).size);
  await page.getByRole("button", { name: "DPI & sensor", exact: true }).click();
  await expect(
    page.locator('input[type="number"][aria-label="DPI: stage 1"]'),
  ).toHaveValue("1600");
  await page
    .getByRole("tab", { name: "Sensor & response", exact: true })
    .click();
  await expect(page.getByText("Angle snapping", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Lift-off distance (LOD)", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "Hidden in the stock G9/C9 UI; the exact PAW3311 setting has not been verified.",
    ),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Profile & more", exact: true }).click();
  const profileOptions = page.locator(".settings-panel select");
  await expect(profileOptions).toContainText("Profile 1");
  await expect(profileOptions).toContainText("Profile 5");
  expect(await profileOptions.textContent()).not.toMatch(/[А-Яа-яЁё]/);
  await page.getByRole("button", { name: "Macros", exact: true }).click();
  await expect(page.getByRole("button", { name: /Клавиша 0/ })).toBeVisible();
  await page.getByRole("button", { name: /Клавиша 0/ }).click();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(
    "Клавиша 0",
  );
  await page.getByRole("button", { name: "Profiles", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Работа", exact: true }),
  ).toBeVisible();
  const localeRequests = await requests(page, "app.state");
  expect(
    localeRequests.some((request: any) => request.payload.locale === "en"),
  ).toBe(true);
});

test("last-frame restore status translates without changing timestamp or counters", async ({
  page,
}) => {
  await desktop(page);
  await page.getByRole("button", { name: "Экран OLED", exact: true }).click();
  await page.evaluate(() => {
    (window as any).__native.state.screen.status =
      "Восстановлен последний переданный кадр. Кадров отправлено: 2 · 19:40:12";
    (window as any).__pushState();
  });
  await page.locator(".language-control select").selectOption("en");
  await expect(page.locator(".screen-status")).toHaveText(
    "Last submitted frame restored. Frames sent: 2 · 19:40:12",
  );
  await page.locator(".language-control select").selectOption("ru");
  await expect(page.locator(".screen-status")).toHaveText(
    "Восстановлен последний переданный кадр. Кадров отправлено: 2 · 19:40:12",
  );
  expect(await requests(page, "screen.upload")).toHaveLength(0);
});

test("language changes retain unsaved settings and screen geometry/text drafts", async ({
  page,
}) => {
  await desktop(page);
  await page.getByRole("button", { name: "DPI и сенсор", exact: true }).click();
  const dpi = page.locator('input[type="number"][aria-label="DPI: уровень 1"]');
  await dpi.fill("3200");
  await dpi.blur();
  await page.getByRole("button", { name: "Экран OLED", exact: true }).click();
  const x = page.locator(
    'input[type="number"][aria-label="По горизонтали · X"]',
  );
  await x.fill("18");
  await x.blur();
  await page.locator(".add-layer select").selectOption("0");
  await page.getByRole("button", { name: "Виджет", exact: true }).click();
  await page.locator(".layer-properties textarea").fill("Мой текст");
  await page.locator(".language-control select").selectOption("en");
  await expect(page.locator("h1")).toHaveText("OLED display");
  await expect(page.locator(".layer-properties textarea")).toHaveValue(
    "Мой текст",
  );
  await page.getByRole("button", { name: "DPI & sensor", exact: true }).click();
  await expect(
    page.locator('input[type="number"][aria-label="DPI: stage 1"]'),
  ).toHaveValue("3200");
  await page.locator(".language-control select").selectOption("ru");
  await expect(
    page.locator('input[type="number"][aria-label="DPI: уровень 1"]'),
  ).toHaveValue("3200");
  await page.getByRole("button", { name: "Экран OLED", exact: true }).click();
  await expect(page.locator(".layer-properties textarea")).toHaveValue(
    "Мой текст",
  );
  await page.getByRole("button", { name: /Часы/ }).click();
  await expect(
    page.locator('input[type="number"][aria-label="По горизонтали · X"]'),
  ).toHaveValue("18");
  expect(await requests(page, "device.settings")).toHaveLength(0);
  expect(await requests(page, "screen.upload")).toHaveLength(0);
  expect(await requests(page, "app.preferences")).toHaveLength(0);
});
