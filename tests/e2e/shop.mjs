import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { register, createParty, joinAs, addDish } from "./helpers.mjs";

const T = { timeout: 8000 };
const openShop = (page) => page.getByRole("link", { name: "Продукты" }).click();
const item = (page, text) => page.locator(".shop-item", { hasText: text });

async function setup(w) {
  const anya = await w.user("anya", "Аня");
  await w.open(anya);
  await register(anya, "Аня");
  const pid = await createParty(anya, "Новый год");
  const boria = await joinAs(w, "boria", "Боря", pid);
  const vera = await joinAs(w, "vera", "Вера", pid);
  return { anya, boria, vera, pid };
}

export const scenarios = {
  async "одинаковые ингредиенты объединяются, модал показывает блюда"(w) {
    const { anya, boria, vera } = await setup(w);
    await addDish(anya, "Плов", ["Лук", "Морковь"]);
    await addDish(boria, "Салат", ["лук ", "огурец"]);
    await addDish(vera, "Суп", ["ЛУК", "Ёлка", "елка"]);
    await openShop(anya);

    await item(anya, "Морковь").waitFor(T);
    assert.equal(await anya.locator(".shop-item").count(), 4, "Лук/лук/ЛУК — один пункт, Ёлка и елка — один пункт");
  },

  async "модал: в каких блюдах участвует ингредиент"(w) {
    const { anya, boria } = await setup(w);
    await addDish(anya, "Плов", ["Лук"]);
    await addDish(boria, "Салат", ["лук"]);
    await openShop(anya);
    const onion = item(anya, "Лук");
    await onion.getByText("2 блюда").waitFor(T);
    await onion.locator(".item-main").click();
    const sheet = anya.locator(".sheet");
    await sheet.getByText("Плов").waitFor(T);
    await sheet.getByText("Салат").waitFor(T);
    await sheet.getByText("Боря").waitFor(T);
  },

  async "галочка «принесу я» видна всем и снимается"(w) {
    const { anya, boria, vera, pid } = await setup(w);
    await addDish(anya, "Плов", ["Лук"]);
    await openShop(anya);
    await openShop(boria);
    await openShop(vera);

    await boria.getByLabel("Принесу я: Лук").check();
    await item(anya, "Лук").locator(".who", { hasText: "Боря" }).waitFor(T);
    await vera.getByLabel("Принесу я: Лук").check();
    await item(anya, "Лук").locator(".who", { hasText: "Вера" }).waitFor(T);
    assert.deepEqual(w.backend.get(`parties/${pid}/claims/boria`).items, ["лук"]);

    await boria.getByLabel("Принесу я: Лук").uncheck();
    await item(anya, "Лук").locator(".who", { hasText: "Боря" }).waitFor({ state: "detached", timeout: 8000 });
    assert.ok(await item(anya, "Лук").locator(".who", { hasText: "Вера" }).count());
  },

  async "печать и сохранение — только у организатора; файл с нужным текстом"(w) {
    const { anya, boria } = await setup(w);
    await addDish(anya, "Плов", ["Лук", "Морковь"]);
    await addDish(boria, "Салат", ["лук", "огурец"]);
    await openShop(anya);
    await openShop(boria);
    await boria.getByLabel("Принесу я: Лук").check();
    await item(anya, "Лук").locator(".who", { hasText: "Боря" }).waitFor(T);

    assert.equal(await boria.getByRole("button", { name: /Печать|Сохранить/ }).count(), 0);

    // Chrome под управлением Playwright не отдаёт кириллическое имя в suggestedFilename(), поэтому имя проверяем на ссылке.
    await anya.evaluate(() => {
      window.__downloadNames = [];
      const click = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        if (this.hasAttribute("download")) window.__downloadNames.push(this.download);
        return click.call(this);
      };
    });
    const [download] = await Promise.all([anya.waitForEvent("download"), anya.getByRole("button", { name: "Сохранить" }).click()]);
    assert.deepEqual(await anya.evaluate(() => window.__downloadNames), ["Продукты - Новый год.txt"]);
    const text = await readFile(await download.path(), "utf8");
    assert.equal(
      text,
      ["Продукты — Новый год", "", "[ ] Лук — Плов, Салат (принесёт: Боря)", "[ ] Морковь — Плов", "[ ] огурец — Салат", ""].join("\n"),
    );

    await anya.evaluate(() => {
      window.__printed = 0;
      window.print = () => window.__printed++;
    });
    await anya.getByRole("button", { name: "Печать" }).click();
    assert.equal(await anya.evaluate(() => window.__printed), 1);
  },

  async "когда участник уходит, его отметки и блюда пропадают из списка"(w) {
    const { anya, boria, pid } = await setup(w);
    await addDish(anya, "Плов", ["Лук"]);
    await addDish(boria, "Салат", ["огурец"]);
    await openShop(boria);
    await boria.getByLabel("Принесу я: Лук").check();
    await openShop(anya);
    await item(anya, "Лук").locator(".who", { hasText: "Боря" }).waitFor(T);

    await boria.getByRole("button", { name: "Выйти из пати" }).click();
    await boria.getByRole("button", { name: "Выйти", exact: true }).click();
    await boria.getByRole("heading", { name: "Мои пати" }).waitFor(T);

    await item(anya, "огурец").waitFor({ state: "detached", timeout: 8000 });
    assert.equal(await anya.locator(".who", { hasText: "Боря" }).count(), 0);
    assert.equal(w.backend.get(`parties/${pid}/claims/boria`), null);
  },
};
