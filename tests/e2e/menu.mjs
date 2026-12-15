import assert from "node:assert/strict";
import { register, createParty, joinAs, addDish } from "./helpers.mjs";

const T = { timeout: 8000 };

async function setup(w) {
  const anya = await w.user("anya", "Аня");
  await w.open(anya);
  await register(anya, "Аня");
  const pid = await createParty(anya, "Новый год");
  const boria = await joinAs(w, "boria", "Боря", pid, { allergies: ["арахис"] });
  const vera = await joinAs(w, "vera", "Вера", pid, { avoids: ["кинза"] });
  return { anya, boria, vera, pid };
}

export const scenarios = {
  async "красные и жёлтые ингредиенты, попап «у кого», права на чужие блюда"(w) {
    const { anya, boria, vera, pid } = await setup(w);
    await addDish(boria, "Паста", ["Арахисовая паста, КИНЗА", "мука"]);

    // Организатор видит блюдо Бори; арахис красный, кинза жёлтая, мука обычная.
    const red = anya.locator(".chip.allergy", { hasText: "Арахисовая паста" });
    const yellow = anya.locator(".chip.avoid", { hasText: "КИНЗА" });
    await red.waitFor(T);
    await yellow.waitFor(T);
    assert.equal(await anya.locator(".chip.allergy, .chip.avoid", { hasText: "мука" }).count(), 0);

    await red.click();
    await anya.locator(".sheet").getByText("Боря").waitFor(T);
    await anya.keyboard.press("Escape");
    await yellow.click();
    await anya.locator(".sheet").getByText("Вера").waitFor(T);
    await anya.keyboard.press("Escape");

    // Вера не может править и удалять чужое блюдо.
    await vera.getByRole("heading", { name: "Паста" }).waitFor(T);
    assert.equal(await vera.getByRole("button", { name: "Изменить блюдо «Паста»" }).count(), 0);
    assert.equal(await vera.getByRole("button", { name: "Удалить блюдо «Паста»" }).count(), 0);

    // Организатор удаляет блюдо Бори.
    await anya.getByRole("button", { name: "Удалить блюдо «Паста»" }).click();
    await anya.getByRole("button", { name: "Удалить", exact: true }).click();
    await anya.getByRole("heading", { name: "Паста" }).waitFor({ state: "detached", timeout: 8000 });
    assert.equal(w.backend.list(`parties/${pid}/dishes`).length, 0);
  },

  async "автор правит своё блюдо, организатор — чужое"(w) {
    const { anya, vera, pid } = await setup(w);
    await addDish(vera, "Салат", ["огурец", "Лук, лук, ЛУК"]);
    const [dish] = w.backend.list(`parties/${pid}/dishes`);
    assert.deepEqual(dish.ingredients, ["огурец", "Лук"], "дубли внутри блюда схлопываются");

    await vera.getByRole("button", { name: "Изменить блюдо «Салат»" }).click();
    await vera.getByLabel("Название блюда").fill("Салат Цезарь");
    await vera.getByRole("button", { name: "Сохранить" }).click();
    await vera.getByRole("heading", { name: "Салат Цезарь" }).waitFor(T);

    await anya.getByRole("button", { name: "Изменить блюдо «Салат Цезарь»" }).click();
    await anya.getByLabel("Ингредиенты").fill("сухарики");
    await anya.getByLabel("Ингредиенты").press("Enter");
    await anya.getByRole("button", { name: "Сохранить" }).click();
    await vera.locator(".chip", { hasText: "сухарики" }).waitFor(T);
    assert.equal(w.backend.get(`parties/${pid}/dishes/${dish.id}`).ownerId, "vera", "автор блюда не меняется");
  },

  async "названия и ингредиенты показываются как текст, пустое не сохраняется"(w) {
    const { vera } = await setup(w);
    let dialogs = 0;
    vera.on("dialog", (d) => (dialogs++, d.dismiss()));
    await addDish(vera, "<img src=x onerror=alert(1)>", ["<script>alert(2)</script>", "соль & перец"]);
    assert.equal(await vera.locator(".dish img, .dish script").count(), 0);
    await vera.locator(".chip", { hasText: "соль & перец" }).waitFor(T);
    assert.equal(dialogs, 0);

    await vera.getByRole("button", { name: "Добавить блюдо" }).click();
    await vera.getByRole("button", { name: "Сохранить" }).click();
    await vera.getByText("Введите название блюда").waitFor(T);
    await vera.getByLabel("Название блюда").fill("Пустое");
    await vera.getByRole("button", { name: "Сохранить" }).click();
    await vera.getByText("Добавьте хотя бы один ингредиент").waitFor(T);
  },

  async "аллерген, добавленный в профиль после вступления, подсвечивает блюда без перезагрузки"(w) {
    const { anya, boria, vera } = await setup(w);
    await addDish(vera, "Каша", ["Молока", "соль"]);
    const milk = anya.locator(".chip", { hasText: "Молока" });
    await milk.waitFor(T);
    assert.equal(await anya.locator(".chip.allergy", { hasText: "Молока" }).count(), 0);

    await boria.evaluate(() => (location.hash = "#/profile"));
    await boria.getByRole("heading", { name: "Профиль" }).waitFor(T);
    await boria.getByLabel("Аллергии").fill("молоко");
    await boria.getByLabel("Аллергии").press("Enter");
    await boria.getByRole("button", { name: "Сохранить" }).click();
    await anya.locator(".chip.allergy", { hasText: "Молока" }).waitFor(T);

    await boria.evaluate(() => (location.hash = "#/profile"));
    await boria.getByRole("button", { name: "Убрать «молоко»" }).click();
    await boria.getByRole("button", { name: "Сохранить" }).click();
    await anya.locator(".chip.allergy", { hasText: "Молока" }).waitFor({ state: "detached", timeout: 8000 });
  },
};
