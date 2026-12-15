import { h } from "../ui.js";
import { logout } from "../firebase.js";
import { icon } from "../icons.js";

// Заглушка списка «Мои пати»; настоящий список появляется в следующих задачах.
export function partiesView(root) {
  root.replaceChildren(
    h("main", { class: "screen" },
      h("header", { class: "topbar" },
        h("h1", {}, "Мои пати"),
        h("button", { class: "btn small", type: "button", onclick: () => logout() }, icon("logout"), "Выйти"),
      ),
      h("div", { class: "empty" },
        h("p", {}, "Пока нет ни одной пати. Создайте свою или откройте ссылку-приглашение."),
      ),
    ),
  );
}
