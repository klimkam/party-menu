import assert from "node:assert/strict";
import { signIn, register } from "./helpers.mjs";

const T = { timeout: 8000 };

export const scenarios = {
  async "новый пользователь сначала заполняет профиль; пустой ник не сохраняется"(w) {
    const page = await w.user("anya", "Аня");
    await w.open(page);
    await signIn(page);
    await page.getByRole("heading", { name: "Как вас зовут?" }).waitFor(T);
    await page.getByRole("button", { name: "Сохранить и продолжить" }).click();
    await page.getByText("Введите ник").waitFor(T);
    await page.getByLabel("Ник").fill("   ");
    await page.getByRole("button", { name: "Сохранить и продолжить" }).click();
    await page.getByText("Введите ник").waitFor(T);
    assert.equal(w.backend.get("users/anya"), null, "пустой профиль не должен попасть в базу");
  },

  async "ник показывается как текст, а профиль переживает перезагрузку"(w) {
    const page = await w.user("anya", "Аня");
    await w.open(page);
    await signIn(page);
    await page.getByLabel("Ник").fill("Аня <b>");
    await page.getByLabel("Аллергии").fill("арахис, молоко");
    await page.getByLabel("Аллергии").press("Enter");
    await page.getByLabel("Не ем").fill("кинза");
    await page.getByLabel("Не ем").press("Enter");
    await page.getByRole("button", { name: "Сохранить и продолжить" }).click();
    await page.getByRole("heading", { name: "Мои пати" }).waitFor(T);

    const profileBtn = page.getByRole("link", { name: /Аня <b>/ });
    await profileBtn.waitFor(T);
    assert.equal(await page.locator("a.profile-link b").count(), 0, "ник не должен превращаться в HTML");

    await page.reload();
    await page.getByRole("heading", { name: "Мои пати" }).waitFor(T);
    await page.getByRole("link", { name: /Аня <b>/ }).click();
    await page.getByRole("heading", { name: "Профиль" }).waitFor(T);
    assert.equal(await page.getByLabel("Ник").inputValue(), "Аня <b>");
    for (const t of ["арахис", "молоко", "кинза"]) {
      await page.locator(".chip-item", { hasText: t }).waitFor(T);
    }
    assert.deepEqual(w.backend.get("users/anya").allergies, ["арахис", "молоко"]);
  },

  async "правка профиля обновляет копии в пати и не падает на устаревших записях"(w) {
    const page = await w.user("anya", "Аня");
    await w.open(page);
    await register(page, "Аня");
    // Пати, где Аня участник, и устаревшая запись «Моих пати» без пати.
    w.backend.docs.set("parties/p1", { name: "Новый год", ownerId: "olya" });
    w.backend.docs.set("parties/p1/members/anya", { uid: "anya", nickname: "Аня", allergies: [], avoids: [], role: "guest" });
    w.backend.docs.set("users/anya/parties/p1", { name: "Новый год", role: "guest" });
    w.backend.docs.set("users/anya/parties/gone", { name: "Старое", role: "guest" });

    await page.getByRole("link", { name: /Аня/ }).click();
    await page.getByRole("heading", { name: "Профиль" }).waitFor(T);
    await page.getByLabel("Ник").fill("Анна");
    await page.getByLabel("Аллергии").fill("орехи");
    await page.getByLabel("Аллергии").press("Enter");
    await page.getByRole("button", { name: "Сохранить" }).click();
    await page.getByText("Профиль сохранён").last().waitFor(T);
    await page.getByRole("heading", { name: "Мои пати" }).waitFor(T);

    const copy = w.backend.get("parties/p1/members/anya");
    assert.equal(copy.nickname, "Анна");
    assert.deepEqual(copy.allergies, ["орехи"]);
    assert.equal(copy.role, "guest", "роль не должна меняться");
    assert.equal(w.backend.get("parties/gone/members/anya"), null);
  },

  async "выйти из аккаунта можно из профиля"(w) {
    const page = await w.user("anya", "Аня");
    await w.open(page);
    await register(page, "Аня");
    await page.getByRole("link", { name: /Аня/ }).click();
    await page.getByRole("button", { name: "Выйти из аккаунта" }).click();
    await page.getByRole("button", { name: "Войти через Google" }).waitFor(T);
  },
};
