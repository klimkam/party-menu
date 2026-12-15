import assert from "node:assert/strict";
import { register, createParty, joinAs, addDish, inviteLink } from "./helpers.mjs";

const T = { timeout: 8000 };

async function setup(w) {
  const anya = await w.user("anya", "Аня");
  await w.open(anya);
  await register(anya, "Аня");
  const pid = await createParty(anya, "Новый год");
  const boria = await joinAs(w, "boria", "Боря", pid, { allergies: ["арахис"], avoids: ["кинза"] });
  const vera = await joinAs(w, "vera", "Вера", pid);
  return { anya, boria, vera, pid };
}
const openGuests = (page) => page.getByRole("link", { name: "Гости" }).click();
const openMenu = (page) => page.getByRole("link", { name: "Меню" }).click();
const openShop = (page) => page.getByRole("link", { name: "Продукты" }).click();
const count = (page, name) => page.getByRole("button", { name }).count();

/** Организатор назначает участника администратором (с подтверждением). */
async function appoint(owner, nickname) {
  await owner.getByRole("button", { name: `Назначить администратором участника ${nickname}` }).click();
  await owner.getByRole("button", { name: "Назначить", exact: true }).click();
  await owner.getByRole("button", { name: `Снять права администратора с участника ${nickname}` }).waitFor(T);
}

export const scenarios = {
  async "список гостей с аллергиями; управление только у организатора"(w) {
    const { anya, boria } = await setup(w);
    await openGuests(anya);
    const row = anya.locator(".guest", { hasText: "Боря" });
    await row.waitFor(T);
    await row.locator(".chip.allergy", { hasText: "арахис" }).waitFor(T);
    await row.locator(".chip.avoid", { hasText: "кинза" }).waitFor(T);
    assert.ok(await anya.locator(".guest", { hasText: "Аня" }).getByText("Организатор").count());
    assert.equal(await anya.getByRole("button", { name: "Выгнать участника Аня" }).count(), 0, "организатора выгнать нельзя");
    await anya.getByRole("button", { name: "Выгнать участника Боря" }).waitFor(T);

    await openGuests(boria);
    await boria.locator(".guest", { hasText: "Аня" }).waitFor(T);
    assert.equal(await boria.getByRole("button", { name: /Выгнать|Забанить/ }).count(), 0);
  },

  async "кик: гость уходит с пояснением, блюда исчезают, по ссылке можно вернуться"(w) {
    const { anya, boria, pid } = await setup(w);
    await addDish(boria, "Паста", ["мука"]);
    await openGuests(anya);
    await anya.getByRole("button", { name: "Выгнать участника Боря" }).click();
    await anya.getByRole("button", { name: "Выгнать", exact: true }).click();

    await boria.getByText("Пати удалена, или вас из неё убрали").waitFor(T);
    await boria.getByRole("heading", { name: "Мои пати" }).waitFor(T);
    assert.equal(w.backend.get(`parties/${pid}/members/boria`), null);
    assert.equal(w.backend.list(`parties/${pid}/dishes`).length, 0, "блюда выгнанного уходят вместе с ним");
    assert.equal(w.backend.get(`users/boria/parties/${pid}`), null);
    assert.equal(w.backend.get(`parties/${pid}/bans/boria`), null, "кик — это не бан");

    await boria.goto(inviteLink(w, pid));
    await boria.getByRole("button", { name: "Присоединиться" }).click();
    await boria.getByRole("link", { name: "Меню" }).waitFor(T);
  },

  async "бан закрывает ссылку, разбан возвращает доступ"(w) {
    const { anya, vera, pid } = await setup(w);
    await openGuests(anya);
    await anya.getByRole("button", { name: "Забанить участника Вера" }).click();
    await anya.getByRole("button", { name: "Забанить", exact: true }).click();

    await vera.getByText("Пати удалена, или вас из неё убрали").waitFor(T);
    assert.ok(w.backend.get(`parties/${pid}/bans/vera`));
    await anya.getByRole("heading", { name: "Забаненные" }).waitFor(T);

    await vera.goto(inviteLink(w, pid));
    await vera.getByText("Организатор закрыл вам доступ").waitFor(T);

    await anya.getByRole("button", { name: "Разбанить участника Вера" }).click();
    await anya.getByRole("heading", { name: "Забаненные" }).waitFor({ state: "detached", timeout: 8000 });
    await vera.reload(); // человек открывает ссылку заново
    await vera.getByRole("button", { name: "Присоединиться" }).click();
    await vera.getByRole("link", { name: "Меню" }).waitFor(T);
  },

  async "организатор назначает и снимает администратора; роль видна сразу, в «Мои пати» — тоже"(w) {
    const { anya, boria, vera, pid } = await setup(w);
    await openGuests(anya);
    await openGuests(boria);
    assert.equal(await count(boria, /администратор/i), 0, "гость не назначает администраторов");
    assert.equal(await count(vera, /администратор/i), 0);

    await appoint(anya, "Боря");
    assert.equal(w.backend.get(`parties/${pid}/members/boria`).role, "admin");
    await boria.locator(".guest", { hasText: "Боря" }).getByText("Администратор").waitFor(T);
    await anya.locator(".guest", { hasText: "Боря" }).getByText("Администратор").waitFor(T);
    assert.equal(await count(anya, "Назначить администратором участника Аня"), 0, "организатору роль не нужна");

    await w.open(boria); // «Мои пати» открываются заново: роль подтягивается из записи участника
    await boria.locator(".badge", { hasText: "Вы администратор" }).waitFor(T);
    await boria.getByRole("link", { name: /Новый год/ }).click();

    await anya.getByRole("button", { name: "Снять права администратора с участника Боря" }).click();
    await anya.getByRole("button", { name: "Назначить администратором участника Боря" }).waitFor(T);
    assert.equal(w.backend.get(`parties/${pid}/members/boria`).role, "guest");
    await boria.locator(".guest", { hasText: "Боря" }).getByText("Администратор").waitFor({ state: "detached", timeout: 8000 });
  },

  async "администратор правит и удаляет блюда всех, печатает список; снятый админ теряет это сразу"(w) {
    const { anya, boria, vera, pid } = await setup(w);
    await addDish(vera, "Салат", ["огурец"]);
    await addDish(anya, "Плов", ["рис"]);
    await openGuests(anya);
    await appoint(anya, "Боря");

    await openMenu(boria);
    await boria.getByRole("button", { name: "Изменить блюдо «Салат»" }).click();
    await boria.getByLabel("Название блюда").fill("Салат цезарь");
    await boria.getByLabel("Ингредиенты").fill("курица");
    await boria.getByLabel("Ингредиенты").press("Enter");
    await boria.getByRole("button", { name: "Сохранить" }).click();
    await boria.getByRole("heading", { name: "Салат цезарь", exact: true }).waitFor(T);
    await vera.getByRole("heading", { name: "Салат цезарь", exact: true }).waitFor(T);
    const saved = w.backend.list(`parties/${pid}/dishes`).find((d) => d.name === "Салат цезарь");
    assert.equal(saved.ownerId, "vera", "автор блюда не меняется");
    assert.deepEqual(saved.ingredients, ["огурец", "курица"]);

    await boria.getByRole("button", { name: "Удалить блюдо «Плов»" }).click();
    await boria.getByRole("button", { name: "Удалить", exact: true }).click();
    await boria.getByRole("heading", { name: "Плов", exact: true }).waitFor({ state: "detached", timeout: 8000 });

    await openShop(boria);
    await boria.getByRole("button", { name: "Печать" }).waitFor(T);
    await boria.getByRole("button", { name: "Сохранить" }).waitFor(T);
    await openShop(vera);
    assert.equal(await count(vera, "Печать"), 0, "обычному гостю печать недоступна");

    await openGuests(anya);
    await anya.getByRole("button", { name: "Снять права администратора с участника Боря" }).click();
    await anya.getByRole("button", { name: "Назначить администратором участника Боря" }).waitFor(T);
    await boria.getByRole("button", { name: "Печать" }).waitFor({ state: "detached", timeout: 8000 });
    await openMenu(boria);
    await boria.getByRole("heading", { name: "Салат цезарь", exact: true }).waitFor(T);
    assert.equal(await count(boria, "Изменить блюдо «Салат цезарь»"), 0, "без роли чужие блюда править нельзя");
  },

  async "администратор выгоняет обычных гостей, но не банит, не удаляет пати и не трогает организатора и других админов"(w) {
    const { anya, boria, vera, pid } = await setup(w);
    await joinAs(w, "gena", "Гена", pid);
    await addDish(vera, "Салат", ["огурец"]);
    await openGuests(anya);
    await appoint(anya, "Боря");
    await appoint(anya, "Гена");

    await openGuests(boria);
    await boria.getByRole("button", { name: "Выгнать участника Вера" }).waitFor(T);
    assert.equal(await count(boria, /Забанить/), 0, "банить админ не может");
    assert.equal(await count(boria, /администратор/i), 0, "назначать админов админ не может");
    assert.equal(await count(boria, "Выгнать участника Аня"), 0, "организатора не выгнать");
    assert.equal(await count(boria, "Выгнать участника Гена"), 0, "другого админа не выгнать");
    assert.equal(await count(boria, "Удалить пати"), 0, "удалить пати админ не может");
    await boria.getByRole("button", { name: "Выйти из пати" }).waitFor(T);
    assert.equal(await boria.getByRole("heading", { name: "Забаненные" }).count(), 0);

    await boria.getByRole("button", { name: "Выгнать участника Вера" }).click();
    await boria.getByRole("button", { name: "Выгнать", exact: true }).click();
    await vera.getByText("Пати удалена, или вас из неё убрали").waitFor(T);
    assert.equal(w.backend.get(`parties/${pid}/members/vera`), null);
    assert.equal(w.backend.get(`users/vera/parties/${pid}`), null);
    assert.equal(w.backend.list(`parties/${pid}/dishes`).length, 0, "блюда выгнанного уходят вместе с ним");
    assert.equal(w.backend.get(`parties/${pid}/bans/vera`), null, "кик — это не бан");
  },

  async "администратор может выйти из пати сам"(w) {
    const { anya, boria, pid } = await setup(w);
    await openGuests(anya);
    await appoint(anya, "Боря");
    await boria.getByRole("button", { name: "Выйти из пати" }).click();
    await boria.getByRole("button", { name: "Выйти", exact: true }).click();
    await boria.getByRole("heading", { name: "Мои пати" }).waitFor(T);
    assert.equal(w.backend.get(`parties/${pid}/members/boria`), null);
  },

  async "на вкладках «Гости» и «Продукты» нет лишнего текста «null» (ни у организатора, ни у гостя)"(w) {
    const { anya, boria } = await setup(w);
    for (const page of [anya, boria]) {
      for (const tab of [openGuests, openShop]) {
        await tab(page);
        await page.locator(".tab-content").waitFor(T);
        const text = await page.locator(".tab-content").innerText();
        assert.ok(!text.includes("null"), `лишний «null» на вкладке: ${text}`);
      }
    }
  },
};
