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
};
