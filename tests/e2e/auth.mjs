import assert from "node:assert/strict";
import { signIn, register } from "./helpers.mjs";

const T = { timeout: 8000 };

// Заглушка Google Identity Services (https://accounts.google.com/gsi/client): отдаёт токен вместо окна Google.
const GSI_STUB = `window.google = { accounts: { oauth2: { initTokenClient(cfg) {
  (window.__GSI_REQUESTS = window.__GSI_REQUESTS || []).push({ client_id: cfg.client_id, scope: cfg.scope });
  return { requestAccessToken() {
    if (window.__GSI_MODE === "closed") return cfg.error_callback({ type: "popup_closed" });
    cfg.callback({ access_token: "fake-access-" + window.__TEST_USER.uid });
  } };
} } } };`;

/** Включает вход через Google Identity: задаёт Client ID в конфиге и подставляет заглушку скрипта Google. */
async function useGoogleIdentity(page) {
  await page.route("**/js/firebase-config.js", async (r) => {
    const res = await r.fetch();
    const body = (await res.text()).replace(/googleClientId = "[^"]*"/, 'googleClientId = "test-client.apps.googleusercontent.com"');
    await r.fulfill({ response: res, body });
  });
  await page.route("https://accounts.google.com/gsi/client", (r) => r.fulfill({ contentType: "text/javascript", body: GSI_STUB }));
}

export const scenarios = {
  async "при заданном Client ID вход идёт через Google Identity, а не через окно Firebase"(w) {
    const page = await w.user("anya", "Аня");
    await useGoogleIdentity(page);
    await w.open(page);
    await signIn(page);
    await page.getByRole("heading", { name: "Как вас зовут?" }).waitFor(T);
    assert.equal(await page.evaluate(() => window.__POPUP_CALLS || 0), 0, "окно Firebase не должно открываться");
    assert.deepEqual(await page.evaluate(() => window.__GSI_REQUESTS), [
      { client_id: "test-client.apps.googleusercontent.com", scope: "openid email profile" },
    ]);
  },

  async "закрыли окно Google — понятное сообщение, и вход можно повторить"(w) {
    const page = await w.user("anya", "Аня");
    await useGoogleIdentity(page);
    await page.addInitScript(() => (window.__GSI_MODE = "closed"));
    await w.open(page);
    await signIn(page);
    await page.getByText("Окно входа закрыто").waitFor(T);
    await page.evaluate(() => (window.__GSI_MODE = "ok"));
    await signIn(page);
    await page.getByRole("heading", { name: "Как вас зовут?" }).waitFor(T);
  },

  async "если скрипт Google не загрузился, вход идёт через окно Firebase"(w) {
    const page = await w.user("anya", "Аня");
    await useGoogleIdentity(page);
    await page.route("https://accounts.google.com/gsi/client", (r) => r.abort());
    await w.open(page);
    await signIn(page);
    await page.getByRole("heading", { name: "Как вас зовут?" }).waitFor(T);
    assert.equal(await page.evaluate(() => window.__POPUP_CALLS || 0), 1);
    // Обрыв загрузки скрипта Google — ожидаемые «ошибки» в консоли (при показе экрана и при нажатии); других быть не должно.
    assert.ok(w.consoleErrors.every((e) => e.includes("Failed to load resource")), w.consoleErrors.join("\n"));
    w.consoleErrors.length = 0;
  },

  async "без конфига Firebase показывает подсказку и не ходит в Firebase"(w) {
    const page = await w.user("anya", "Аня");
    // В репозитории лежит настоящий конфиг, поэтому «пустой» подставляем сами, как в первой версии файла.
    await page.route("**/js/firebase-config.js", (r) =>
      r.fulfill({
        contentType: "text/javascript; charset=utf-8",
        body: `export const firebaseConfig = { apiKey: "YOUR_API_KEY", authDomain: "YOUR_PROJECT_ID.firebaseapp.com", projectId: "YOUR_PROJECT_ID", appId: "YOUR_APP_ID" };
export const googleClientId = "";
export function isConfigured() { return !Object.values(firebaseConfig).some((v) => String(v).startsWith("YOUR_")); }`,
      }),
    );
    await page.goto(`${w.base}/`); // без ?emulator
    await page.getByText("Firebase не настроен").waitFor(T);
    assert.equal(await page.getByRole("button", { name: "Войти через Google" }).count(), 0);
  },

  async "вход через Google, пустой список пати и выход"(w) {
    const page = await w.user("anya", "Аня");
    await w.open(page);
    await page.getByRole("button", { name: "Войти через Google" }).waitFor(T);
    await register(page, "Аня");
    await page.getByText("Пока нет ни одной пати").waitFor(T);
    await page.getByRole("link", { name: /Аня/ }).click();
    await page.getByRole("button", { name: "Выйти из аккаунта" }).click();
    await page.getByRole("button", { name: "Войти через Google" }).waitFor(T);
  },

  async "закрытое окно входа показывает понятную ошибку"(w) {
    const page = await w.user("anya", "Аня");
    await w.open(page);
    await page.evaluate(() => {
      window.__TEST_USER = null;
    });
    await signIn(page);
    await page.getByText("Окно входа закрыто").waitFor(T);
  },

  async "неизвестный адрес ведёт на главную"(w) {
    const page = await w.user("anya", "Аня");
    await w.open(page, "#/nonsense/path");
    await register(page, "Аня");
    await page.getByRole("heading", { name: "Мои пати" }).waitFor(T);
  },
};
