import { h, toast, openSheet } from "../ui.js";
import { icon } from "../icons.js";
import { session } from "../session.js";
import { navigate } from "../router.js";
import { createParty, watchMyParties } from "../store.js";

function openCreate() {
  const name = h("input", { class: "input", id: "party-name", type: "text", maxlength: "80", placeholder: "Например, Новый год у Оли", autocomplete: "off" });
  const error = h("p", { class: "error", role: "alert" });
  const create = h("button", { class: "btn primary", type: "submit" }, "Создать");
  const cancel = h("button", { class: "btn", type: "button" }, "Отмена");
  const form = h("form", { class: "stack", novalidate: true },
    h("div", { class: "field" }, h("label", { for: "party-name" }, "Название"), name),
    error,
    h("div", { class: "actions" }, cancel, create),
  );
  const sheet = openSheet({ title: "Новая пати", content: form });
  cancel.addEventListener("click", () => sheet.close());
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = name.value.trim();
    if (!title) {
      error.textContent = "Введите название пати.";
      name.focus();
      return;
    }
    error.textContent = "";
    create.disabled = true;
    try {
      const id = await createParty(session.user, session.profile, title);
      sheet.close();
      navigate(`#/party/${id}`);
    } catch (err) {
      console.warn(err);
      error.textContent = "Не удалось создать пати. Попробуйте ещё раз.";
      create.disabled = false;
    }
  });
  name.focus();
}

function ticket(p) {
  return h("li", {},
    h("a", { class: "ticket", href: `#/party/${p.id}` },
      h("div", { class: "top" }, h("h2", {}, p.name)),
      h("div", { class: "bottom" },
        h("span", { class: "notch l" }),
        h("span", { class: "notch r" }),
        h("span", { class: "badge" }, p.role === "owner" ? "Вы организатор" : p.role === "admin" ? "Вы администратор" : "Вы гость"),
        icon("back"),
      ),
    ),
  );
}

export function partiesView(root) {
  const list = h("ul", { class: "tickets" });
  const empty = h("div", { class: "empty", hidden: true },
    h("p", {}, "Пока нет ни одной пати. Создайте свою или откройте ссылку-приглашение."),
  );
  root.replaceChildren(
    h("main", { class: "screen" },
      h("header", { class: "topbar" },
        h("h1", {}, "Мои пати"),
        h("a", { class: "btn small profile-link", href: "#/profile" }, icon("user"), h("span", { class: "nick" }, session.profile.nickname)),
      ),
      h("button", { class: "btn primary block", type: "button", onclick: openCreate }, icon("plus"), "Создать пати"),
      list,
      empty,
    ),
  );
  return watchMyParties(
    session.user.uid,
    (parties) => {
      list.replaceChildren(...parties.map(ticket));
      empty.hidden = parties.length > 0;
    },
    (name) => toast(`Пати «${name}» больше недоступна`),
  );
}
