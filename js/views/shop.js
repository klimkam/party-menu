// Вкладка «Продукты»: ингредиенты всех блюд одним списком, «кто принесёт», печать и сохранение.
import { h, add, openSheet, toast } from "../ui.js";
import { icon } from "../icons.js";
import { mergeIngredients, shoppingListText, plural } from "../logic.js";
import { setClaim } from "../store.js";

const DISH_FORMS = ["блюдо", "блюда", "блюд"];

function showDishes(ctx, item) {
  const author = (uid) => (ctx.members.find((m) => m.uid === uid) || {}).nickname || "Бывший участник";
  const dishById = new Map(ctx.dishes.map((d) => [d.id, d]));
  openSheet({
    title: item.name,
    content: h("div", {},
      h("p", { class: "label" }, "Участвует в блюдах"),
      h("ul", { class: "people" },
        item.dishes.map((d) => {
          const dish = dishById.get(d.id);
          return h("li", {}, h("strong", {}, d.name), h("span", { class: "muted small" }, dish ? `готовит ${author(dish.ownerId)}` : ""));
        }),
      ),
    ),
  });
}

async function toggle(ctx, item, input) {
  input.disabled = true;
  try {
    await setClaim(ctx.pid, ctx.me.uid, item.key, input.checked);
  } catch (e) {
    console.warn(e);
    input.checked = !input.checked;
    toast("Не удалось сохранить отметку. Попробуйте ещё раз.");
  } finally {
    input.disabled = false;
  }
}

function safeFileName(name) {
  const clean = name.replace(/[^\p{L}\p{N} ._-]/gu, "").trim();
  return `Продукты - ${clean || "пати"}.txt`;
}

function saveFile(ctx, merged) {
  const text = shoppingListText(ctx.party.name, merged, ctx.claims, ctx.members);
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const a = h("a", { href: url, download: safeFileName(ctx.party.name) });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function row(ctx, item) {
  const mine = (ctx.claims[ctx.me.uid] || []).includes(item.key);
  const carriers = ctx.members.filter((m) => (ctx.claims[m.uid] || []).includes(item.key));
  const input = h("input", { type: "checkbox", checked: mine, "aria-label": `Принесу я: ${item.name}` });
  input.addEventListener("change", () => toggle(ctx, item, input));
  return h("li", { class: "shop-item" },
    h("label", { class: "check" }, input, h("span", { class: "box", "aria-hidden": "true" }, icon("check"))),
    h("button", { class: "item-main", type: "button", onclick: () => showDishes(ctx, item) },
      h("span", { class: "name" }, item.name),
      h("span", { class: "muted small" }, `${item.dishes.length} ${plural(item.dishes.length, DISH_FORMS)}`),
    ),
    h("div", { class: "who" }, carriers.map((m) => h("span", { class: "carrier" }, m.nickname))),
  );
}

export function renderShop(root, ctx) {
  const dishes = [...ctx.dishes].sort((a, b) => a.createdAt - b.createdAt || a.name.localeCompare(b.name, "ru"));
  const merged = mergeIngredients(dishes);

  add(
    root,
    h("h1", { class: "print-only" }, `Продукты — ${ctx.party.name}`),
    h("section", { class: "stack no-print" },
      h("h2", {}, "Что купить"),
      h("p", { class: "muted small" }, "Отметьте, что принесёте вы: остальные увидят ваше имя. Нажмите на продукт, чтобы увидеть, в каких он блюдах."),
    ),
    ctx.isStaff && merged.length
      ? h("div", { class: "shop-actions no-print" },
          h("button", { class: "btn", type: "button", onclick: () => window.print() }, icon("print"), "Печать"),
          h("button", { class: "btn", type: "button", onclick: () => saveFile(ctx, merged) }, icon("download"), "Сохранить"),
        )
      : null,
    merged.length
      ? h("ul", { class: "shop-list" }, merged.map((item) => row(ctx, item)))
      : h("div", { class: "empty" }, h("p", {}, "Пока нет ни одного ингредиента. Список появится, когда гости добавят блюда.")),
  );
}
