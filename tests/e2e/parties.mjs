import assert from "node:assert/strict";
import { register, createParty, inviteLink, joinAs } from "./helpers.mjs";

const T = { timeout: 8000 };
const NAME = "Новый год <i>";
const keysOf = (w, pid) => [...w.backend.docs.keys()].filter((k) => k.includes(pid));

export const scenarios = {
  async "создать пати, пригласить гостя по ссылке, выйти и удалить"(w) {
    const anya = await w.user("anya", "Аня");
    await w.open(anya);
    await register(anya, "Аня");
    const pid = await createParty(anya, NAME);

    // Шторка приглашения: ссылка, письмо.
    await anya.getByRole("button", { name: "Пригласить" }).click();
    const url = await anya.getByLabel("Ссылка-приглашение").inputValue();
    assert.equal(url, inviteLink(w, pid));
    const mail = await anya.getByRole("link", { name: "Письмом" }).getAttribute("href");
    assert.ok(mail.startsWith("mailto:?subject="), mail);
    assert.ok(decodeURIComponent(mail).includes(url), "в письме должна быть ссылка");
    assert.ok(decodeURIComponent(mail).includes(NAME), "в письме должно быть название пати");

    // «Копировать приглашение» кладёт в буфер текст с названием пати и ссылкой, а не голую ссылку.
    await anya.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: w.base });
    await anya.getByRole("button", { name: "Копировать приглашение" }).click();
    const copied = await anya.evaluate(() => navigator.clipboard.readText());
    assert.ok(copied.includes(NAME), `в скопированном приглашении нет названия: ${copied}`);
    assert.ok(copied.includes(url), "в скопированном приглашении нет ссылки");
    await anya.keyboard.press("Escape");

    // В списке название — текст, а не HTML.
    await anya.getByRole("button", { name: "Назад" }).click();
    await anya.locator("a.ticket", { hasText: NAME }).waitFor(T);
    assert.equal(await anya.locator("a.ticket i").count(), 0);

    // Боря по ссылке становится гостем.
    const boria = await joinAs(w, "boria", "Боря", pid);
    await boria.getByRole("heading", { name: NAME }).waitFor(T);
    assert.equal(w.backend.get(`parties/${pid}/members/boria`).role, "guest");
    assert.ok(w.backend.get(`users/boria/parties/${pid}`));

    // Организатор открывает свою ссылку: роль не меняется, запись не дублируется.
    await anya.goto(url);
    await anya.getByRole("heading", { name: NAME }).waitFor(T);
    assert.equal(w.backend.get(`parties/${pid}/members/anya`).role, "owner");
    assert.equal(w.backend.list(`parties/${pid}/members`).length, 2);

    // Боря выходит.
    await boria.getByRole("button", { name: "Выйти из пати" }).click();
    await boria.getByRole("button", { name: "Выйти", exact: true }).click();
    await boria.getByText("Пока нет ни одной пати").waitFor(T);
    assert.equal(w.backend.get(`parties/${pid}/members/boria`), null);
    assert.equal(w.backend.get(`users/boria/parties/${pid}`), null);

    // Аня удаляет пати целиком.
    await anya.getByRole("button", { name: "Удалить пати" }).click();
    await anya.getByRole("button", { name: "Удалить", exact: true }).click();
    await anya.getByText("Пока нет ни одной пати").waitFor(T);
    assert.deepEqual(keysOf(w, pid), []);
    assert.equal(w.backend.get(`users/anya/parties/${pid}`), null);
  },

  async "если пати удалили, пока гость внутри, его возвращает в список с пояснением"(w) {
    const anya = await w.user("anya", "Аня");
    await w.open(anya);
    await register(anya, "Аня");
    const pid = await createParty(anya, "Дача");
    const boria = await joinAs(w, "boria", "Боря", pid);

    await anya.getByRole("button", { name: "Удалить пати" }).click();
    await anya.getByRole("button", { name: "Удалить", exact: true }).click();

    await boria.getByText("Пати удалена, или вас из неё убрали").waitFor(T);
    await boria.getByRole("heading", { name: "Мои пати" }).waitFor(T);
    assert.equal(w.backend.get(`users/boria/parties/${pid}`), null);
  },

  async "несуществующая и закрытая пати показывают понятное сообщение"(w) {
    const boria = await w.user("boria", "Боря");
    await boria.goto(inviteLink(w, "net-takoj"));
    await register(boria, "Боря", { heading: null });
    await boria.getByText("Пати не найдена").waitFor(T);
    await boria.getByRole("link", { name: "К моим пати" }).click();
    await boria.getByRole("heading", { name: "Мои пати" }).waitFor(T);

    w.backend.docs.set("parties/closed", { name: "Закрытая", ownerId: "anya" });
    w.backend.docs.set("parties/closed/members/anya", { uid: "anya", nickname: "Аня", allergies: [], avoids: [], role: "owner" });
    w.backend.docs.set("parties/closed/bans/boria", { uid: "boria", nickname: "Боря" });
    await boria.goto(inviteLink(w, "closed"));
    await boria.getByText("Организатор закрыл вам доступ").waitFor(T);
    assert.equal(await boria.getByRole("button", { name: "Присоединиться" }).count(), 0);
  },

  async "пустое название пати не создаётся"(w) {
    const anya = await w.user("anya", "Аня");
    await w.open(anya);
    await register(anya, "Аня");
    await anya.getByRole("button", { name: "Создать пати" }).click();
    await anya.getByRole("button", { name: "Создать", exact: true }).click();
    await anya.getByText("Введите название пати").waitFor(T);
    assert.equal([...w.backend.docs.keys()].filter((k) => k.startsWith("parties/")).length, 0);
  },
};
