import assert from "node:assert/strict";
import { signIn, register } from "./helpers.mjs";

const T = { timeout: 8000 };

export const scenarios = {
  async "без конфига Firebase показывает подсказку и не ходит в Firebase"(w) {
    const page = await w.user("anya", "Аня");
    // В репозитории лежит настоящий конфиг, поэтому «пустой» подставляем сами, как в первой версии файла.
    await page.route("**/js/firebase-config.js", (r) =>
      r.fulfill({
        contentType: "text/javascript; charset=utf-8",
        body: `export const firebaseConfig = { apiKey: "YOUR_API_KEY", authDomain: "YOUR_PROJECT_ID.firebaseapp.com", projectId: "YOUR_PROJECT_ID", appId: "YOUR_APP_ID" };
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
