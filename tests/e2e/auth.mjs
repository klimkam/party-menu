import assert from "node:assert/strict";
import { signIn } from "./helpers.mjs";

const T = { timeout: 8000 };

export const scenarios = {
  async "без конфига Firebase показывает подсказку и не ходит в Firebase"(w) {
    const page = await w.user("anya", "Аня");
    await page.goto(`${w.base}/`); // без ?emulator — заглушечный конфиг
    await page.getByText("Firebase не настроен").waitFor(T);
    assert.equal(await page.getByRole("button", { name: "Войти через Google" }).count(), 0);
  },

  async "вход через Google, пустой список пати и выход"(w) {
    const page = await w.user("anya", "Аня");
    await w.open(page);
    await page.getByRole("button", { name: "Войти через Google" }).waitFor(T);
    await signIn(page);
    await page.getByRole("heading", { name: "Мои пати" }).waitFor(T);
    await page.getByText("Пока нет ни одной пати").waitFor(T);
    await page.getByRole("button", { name: "Выйти" }).click();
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
    await signIn(page);
    await page.getByRole("heading", { name: "Мои пати" }).waitFor(T);
  },
};
