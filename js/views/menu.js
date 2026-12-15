// Вкладка «Меню»: блюда по авторам, ингредиенты-наклейки (красная — аллергия, жёлтая — не ест).
import { h, add, openSheet, confirmDialog, chipInput, toast } from "../ui.js";
import { icon } from "../icons.js";
import { flagIngredient } from "../logic.js";
import { saveDish, deleteDish } from "../store.js";
import { session } from "../session.js";

function people(title, hits) {
  return h("div", {},
    h("p", { class: "label" }, title),
    h("ul", { class: "people" },
      hits.map((x) => h("li", {}, h("strong", {}, x.nickname), h("span", { class: "muted small" }, `из-за «${x.term}»`))),
    ),
  );
}

function showWho(ingredient, flags) {
  openSheet({
    title: ingredient,
    content: h("div", {},
      flags.allergic.length ? people("Аллергия у", flags.allergic) : null,
      flags.avoiding.length ? people("Не едят", flags.avoiding) : null,
    ),
  });
}

function ingredientChip(text, members) {
  const flags = flagIngredient(text, members);
  if (!flags.allergic.length && !flags.avoiding.length) return h("span", { class: "chip" }, text);
  const allergic = flags.allergic.length > 0;
  const hits = allergic ? flags.allergic : flags.avoiding;
  return h("button", {
    class: `chip ${allergic ? "allergy" : "avoid"}`,
    type: "button",
    "aria-label": `${text}: ${allergic ? "аллергия у" : "не едят"} ${hits.map((x) => x.nickname).join(", ")}`,
    onclick: () => showWho(text, flags),
  }, h("i", { class: "mark" }, allergic ? "!" : "?"), h("span", {}, text));
}

function openDishForm(ctx, dish) {
  const name = h("input", { class: "input", id: "dish-name", type: "text", maxlength: "80", value: dish ? dish.name : "", placeholder: "Например, Паста", autocomplete: "off" });
  const ingredients = chipInput({ values: dish ? dish.ingredients : [], label: "Ингредиенты", placeholder: "Например: сыр", maxItems: 60 });
  const error = h("p", { class: "error", role: "alert" });
  const save = h("button", { class: "btn primary", type: "submit" }, "Сохранить");
  const cancel = h("button", { class: "btn", type: "button" }, "Отмена");
  const form = h("form", { class: "stack", novalidate: true },
    h("div", { class: "field" }, h("label", { for: "dish-name" }, "Название блюда"), name),
    h("div", { class: "field" },
      h("span", { class: "label" }, "Ингредиенты"),
      ingredients,
      h("span", { class: "hint" }, "Нажмите Enter или запятую, чтобы добавить. Список можно вставить целиком через запятую."),
    ),
    error,
    h("div", { class: "actions" }, cancel, save),
  );
  const sheet = openSheet({ title: dish ? "Изменить блюдо" : "Новое блюдо", content: form });
  cancel.addEventListener("click", () => sheet.close());
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = name.value.trim();
    const list = ingredients.getValues();
    if (!title) return (error.textContent = "Введите название блюда."), name.focus();
    if (!list.length) return (error.textContent = "Добавьте хотя бы один ингредиент.");
    error.textContent = "";
    save.disabled = true;
    try {
      await saveDish(ctx.pid, session.user, { id: dish && dish.id, name: title, ingredients: list });
      sheet.close();
    } catch (err) {
      console.warn(err);
      error.textContent = "Не удалось сохранить блюдо. Попробуйте ещё раз.";
      save.disabled = false;
    }
  });
  name.focus();
}

async function onDelete(ctx, dish) {
  if (!(await confirmDialog(`Удалить блюдо «${dish.name}»?`, "Удалить"))) return;
  try {
    await deleteDish(ctx.pid, dish.id);
  } catch (e) {
    console.warn(e);
    toast("Не удалось удалить блюдо. Попробуйте ещё раз.");
  }
}

function dishCard(ctx, dish) {
  const canEdit = ctx.isStaff || dish.ownerId === ctx.me.uid;
  return h("article", { class: "dish" },
    h("div", { class: "head" },
      h("h3", {}, dish.name),
      canEdit
        ? h("div", { class: "tools" },
            h("button", { class: "icon-btn", type: "button", "aria-label": `Изменить блюдо «${dish.name}»`, onclick: () => openDishForm(ctx, dish) }, icon("edit")),
            h("button", { class: "icon-btn", type: "button", "aria-label": `Удалить блюдо «${dish.name}»`, onclick: () => onDelete(ctx, dish) }, icon("trash")),
          )
        : null,
    ),
    h("div", { class: "chips" }, dish.ingredients.map((t) => ingredientChip(t, ctx.members))),
  );
}

export function renderMenu(root, ctx) {
  const byOwner = new Map();
  for (const d of ctx.dishes) {
    if (!byOwner.has(d.ownerId)) byOwner.set(d.ownerId, []);
    byOwner.get(d.ownerId).push(d);
  }
  const nick = (uid) => (ctx.members.find((m) => m.uid === uid) || {}).nickname || "Бывший участник";
  const owners = [...byOwner.keys()].sort((a, b) =>
    a === ctx.me.uid ? -1 : b === ctx.me.uid ? 1 : nick(a).localeCompare(nick(b), "ru"),
  );

  const sections = owners.map((uid) =>
    h("section", { class: "dish-group" },
      h("h2", {}, uid === ctx.me.uid ? "Мои блюда" : nick(uid)),
      ...byOwner
        .get(uid)
        .sort((a, b) => a.createdAt - b.createdAt || a.name.localeCompare(b.name, "ru"))
        .map((d) => dishCard(ctx, d)),
    ),
  );

  add(
    root,
    h("button", { class: "btn primary block", type: "button", onclick: () => openDishForm(ctx, null) }, icon("plus"), "Добавить блюдо"),
    ...(sections.length
      ? sections
      : [h("div", { class: "empty" }, h("p", {}, "В меню пока пусто. Добавьте первое блюдо — остальные увидят его сразу."))]),
  );
}
