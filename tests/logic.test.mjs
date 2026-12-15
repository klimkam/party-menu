import test from "node:test";
import assert from "node:assert/strict";
import {
  normalize,
  parseTerms,
  termMatches,
  flagIngredient,
  mergeIngredients,
  shoppingListText,
  plural,
  partySummary,
  sameSummary,
  isStaff,
  canKick,
  sortMembers,
} from "../js/logic.js";

test("normalize: регистр, ё→е и пробелы", () => {
  assert.equal(normalize("  Ёж  ЕЛКА "), "еж елка");
  assert.equal(normalize(""), "");
  assert.equal(normalize(undefined), "");
});

test("parseTerms: делит по запятой, ; и переводу строки, убирает пустое и дубли", () => {
  assert.deepEqual(parseTerms("Арахис, молоко;  ЯЙЦА\nарахис"), ["Арахис", "молоко", "ЯЙЦА"]);
  assert.deepEqual(parseTerms(" , ;; "), []);
});

test("termMatches: основа слова и порядок слов", () => {
  assert.equal(termMatches("арахисовая паста", "арахис"), true);
  assert.equal(termMatches("Молока", "молоко"), true);
  assert.equal(termMatches("Яйца", "яйцо"), true);
  assert.equal(termMatches("грецкие орехи", "орехи"), true);
  assert.equal(termMatches("орехи", "грецкие орехи"), true);
  assert.equal(termMatches("Сыр", "сыр"), true);
  assert.equal(termMatches("ЁЛКА", "елка"), true);
});

test("termMatches: не путает разные продукты и пустые строки", () => {
  assert.equal(termMatches("подсолнечное масло", "сливочное масло"), false);
  assert.equal(termMatches("сырок", "сыр"), false);
  assert.equal(termMatches("", "арахис"), false);
  assert.equal(termMatches("арахис", ""), false);
  assert.equal(termMatches("арахис", " , "), false);
});

test("flagIngredient: аллергия красная, «не ем» жёлтая, один человек — один раз", () => {
  const A = { uid: "a", nickname: "Аня", allergies: ["арахис"], avoids: [] };
  const B = { uid: "b", nickname: "Боря", allergies: [], avoids: ["арахис", "кинза"] };
  const C = { uid: "c", nickname: "Вера", allergies: ["арахис"], avoids: ["арахис"] };
  const D = { uid: "d", nickname: "Гена", allergies: ["молоко"], avoids: [] };
  const r = flagIngredient("арахисовая паста", [A, B, C, D]);
  assert.deepEqual(r.allergic.map((h) => h.uid), ["a", "c"]);
  assert.deepEqual(r.avoiding, [{ uid: "b", nickname: "Боря", term: "арахис" }]);
  assert.deepEqual(r.allergic[0], { uid: "a", nickname: "Аня", term: "арахис" });
});

test("flagIngredient: ничего не находит — пустые списки", () => {
  const A = { uid: "a", nickname: "Аня", allergies: ["арахис"], avoids: [] };
  assert.deepEqual(flagIngredient("мука", [A]), { allergic: [], avoiding: [] });
  assert.deepEqual(flagIngredient("мука", []), { allergic: [], avoiding: [] });
});

test("flagIngredient: молоко добавлено в профиль — «Молока» подсвечивается", () => {
  const before = { uid: "b", nickname: "Боря", allergies: [], avoids: [] };
  const after = { ...before, allergies: ["молоко"] };
  assert.equal(flagIngredient("Молока", [before]).allergic.length, 0);
  assert.equal(flagIngredient("Молока", [after]).allergic.length, 1);
});

test("mergeIngredients: варианты записи одного ингредиента — один пункт", () => {
  const dishes = [
    { id: "d1", name: "Плов", ownerId: "a", ingredients: ["Лук", "Морковь", "лук"] },
    { id: "d2", name: "Салат", ownerId: "b", ingredients: ["лук ", "ЛУК", "Арахис"] },
  ];
  const merged = mergeIngredients(dishes);
  assert.deepEqual(merged.map((m) => m.key), ["арахис", "лук", "морковь"]);
  const onion = merged.find((m) => m.key === "лук");
  assert.equal(onion.name, "Лук");
  assert.deepEqual(onion.dishes, [
    { id: "d1", name: "Плов" },
    { id: "d2", name: "Салат" },
  ]);
});

test("mergeIngredients: ё/е считаются одним ингредиентом, пустые пропускаются", () => {
  const dishes = [{ id: "d1", name: "X", ownerId: "a", ingredients: ["Ёлка", "елка", "  ", ""] }];
  const merged = mergeIngredients(dishes);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].key, "елка");
});

test("mergeIngredients: HTML остаётся обычной строкой", () => {
  const dishes = [{ id: "d1", name: "X", ownerId: "a", ingredients: ["<b>x</b>"] }];
  assert.equal(mergeIngredients(dishes)[0].name, "<b>x</b>");
});

test("shoppingListText: заголовок, пункты, кто принесёт", () => {
  const dishes = [
    { id: "d1", name: "Плов", ownerId: "a", ingredients: ["Лук", "Морковь"] },
    { id: "d2", name: "Салат", ownerId: "b", ingredients: ["лук"] },
  ];
  const members = [
    { uid: "a", nickname: "Аня" },
    { uid: "b", nickname: "Боря" },
  ];
  const claims = { a: ["лук"], b: ["лук"] };
  const text = shoppingListText("Новый год", mergeIngredients(dishes), claims, members);
  assert.equal(
    text,
    ["Продукты — Новый год", "", "[ ] Лук — Плов, Салат (принесёт: Аня, Боря)", "[ ] Морковь — Плов", ""].join("\n"),
  );
});

test("plural: русские формы числительных", () => {
  const forms = ["блюдо", "блюда", "блюд"];
  const pick = (n) => plural(n, forms);
  assert.deepEqual([0, 1, 2, 4, 5, 11, 12, 14, 21, 22, 25, 101, 111].map(pick), [
    "блюд", "блюдо", "блюда", "блюда", "блюд", "блюд", "блюд", "блюд", "блюдо", "блюда", "блюд", "блюдо", "блюд",
  ]);
});

const owner = { uid: "u-owner", role: "owner", nickname: "Оля", allergies: ["орехи"], avoids: ["свинина"] };
const guest = { uid: "u-boria", role: "guest", nickname: "Боря", allergies: ["Арахис", "молоко"], avoids: ["кинза"] };

test("partySummary: название, организатор, числа и названия блюд", () => {
  const dishes = [
    { id: "2", name: "Салат", ownerId: "u-boria", ingredients: ["огурец"], createdAt: 20 },
    { id: "1", name: "Плов", ownerId: "u-owner", ingredients: ["рис"], createdAt: 10 },
  ];
  const sum = partySummary("Новый год", [guest, owner], dishes);
  assert.equal(sum.name, "Новый год");
  assert.equal(sum.owner, "Оля");
  assert.equal(sum.people, 2);
  assert.equal(sum.dishes, 2);
  assert.deepEqual(sum.dishNames, ["Плов", "Салат"], "блюда — по времени добавления");
});

test("partySummary: аллергии и «не ем» без имён людей и без uid", () => {
  const sum = partySummary("Новый год", [owner, guest], []);
  assert.deepEqual(sum.allergies, ["Арахис", "молоко", "орехи"]);
  assert.deepEqual(sum.avoids, ["кинза", "свинина"]);
  const text = JSON.stringify(sum);
  assert.ok(!text.includes("Боря"), "ник гостя не должен попасть в сводку");
  assert.ok(!text.includes("u-boria") && !text.includes("u-owner"), "uid не должны попасть в сводку");
});

test("partySummary: повторы по нормализации схлопываются, списки не длиннее 12", () => {
  const dup = { ...guest, allergies: ["арахис ", "АРАХИС"] };
  assert.deepEqual(partySummary("x", [owner, dup], []).allergies, ["арахис", "орехи"]);
  const many = { ...guest, allergies: Array.from({ length: 30 }, (_, i) => `аллерген${String(i).padStart(2, "0")}`) };
  const sum = partySummary("x", [many], Array.from({ length: 30 }, (_, i) => ({ id: String(i), name: `Блюдо ${i}`, ownerId: "u", ingredients: [], createdAt: i })));
  assert.equal(sum.allergies.length, 12);
  assert.equal(sum.dishNames.length, 12);
  assert.equal(sum.dishes, 30, "число блюд — настоящее, обрезаются только названия");
});

test("sameSummary: равенство по содержимому", () => {
  const a = partySummary("Новый год", [owner, guest], []);
  assert.equal(sameSummary(a, partySummary("Новый год", [guest, owner], [])), true, "порядок участников не важен");
  assert.equal(sameSummary(a, { ...a, people: 3 }), false);
  assert.equal(sameSummary(a, { ...a, allergies: ["орехи"] }), false);
  assert.equal(sameSummary(a, null), false);
});

test("isStaff: организатор и администратор — да, гость и неизвестная роль — нет", () => {
  assert.equal(isStaff("owner"), true);
  assert.equal(isStaff("admin"), true);
  assert.equal(isStaff("guest"), false);
  assert.equal(isStaff(undefined), false);
});

test("canKick: организатор выгоняет любого кроме себя, администратор — только обычных гостей", () => {
  assert.equal(canKick("owner", "guest"), true);
  assert.equal(canKick("owner", "admin"), true);
  assert.equal(canKick("owner", "owner"), false);
  assert.equal(canKick("admin", "guest"), true);
  assert.equal(canKick("admin", "admin"), false);
  assert.equal(canKick("admin", "owner"), false);
  assert.equal(canKick("guest", "guest"), false);
});

test("sortMembers: организатор, потом администраторы, потом гости; внутри роли по нику", () => {
  const m = (nickname, role) => ({ uid: nickname, nickname, role });
  const sorted = sortMembers([m("Яна", "guest"), m("Боря", "guest"), m("Вера", "admin"), m("Аня", "owner"), m("Гена", "admin")]);
  assert.deepEqual(sorted.map((x) => x.nickname), ["Аня", "Вера", "Гена", "Боря", "Яна"]);
});
