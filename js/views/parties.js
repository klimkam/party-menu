import { h } from "../ui.js";
import { icon } from "../icons.js";
import { session } from "../session.js";

// Список «Мои пати» (полная версия — в Task 6).
export function partiesView(root) {
  root.replaceChildren(
    h("main", { class: "screen" },
      h("header", { class: "topbar" },
        h("h1", {}, "Мои пати"),
        h("a", { class: "btn small profile-link", href: "#/profile" }, icon("user"), h("span", { class: "nick" }, session.profile.nickname)),
      ),
      h("div", { class: "empty" },
        h("p", {}, "Пока нет ни одной пати. Создайте свою или откройте ссылку-приглашение."),
      ),
    ),
  );
}
