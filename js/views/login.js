import { h } from "../ui.js";
import { signInWithGoogle, preloadGoogleSignIn } from "../firebase.js";
import { currentPath } from "../router.js";
import { getPartySummary } from "../store.js";
import { plural } from "../logic.js";

const ERRORS = {
  "auth/popup-closed-by-user": "Окно входа закрыто. Нажмите кнопку и войдите ещё раз.",
  "auth/cancelled-popup-request": "Окно входа закрыто. Нажмите кнопку и войдите ещё раз.",
  "auth/popup-blocked": "Браузер заблокировал окно входа. Разрешите всплывающие окна для этого сайта и нажмите кнопку снова.",
  "auth/unauthorized-domain": "Этот адрес не добавлен в Firebase (Authentication → Settings → Authorized domains).",
  "auth/network-request-failed": "Нет соединения. Проверьте интернет и попробуйте снова.",
};

// Пример того, что делает приложение: ингредиент с аллергеном и ингредиент, который кто-то не ест.
function demo() {
  return h("div", { class: "demo", "aria-hidden": "true" },
    h("div", { class: "ticket" },
      h("div", { class: "top" }, h("h2", {}, "Новый год у Оли"), h("span", { class: "muted small" }, "Паста · Салат · Хумус")),
      h("div", { class: "bottom" },
        h("span", { class: "notch l" }),
        h("span", { class: "notch r" }),
        h("span", { class: "chip allergy" }, h("i", { class: "mark" }, "!"), "арахис"),
        h("span", { class: "chip avoid" }, h("i", { class: "mark" }, "?"), "кинза"),
        h("span", { class: "chip" }, "паста"),
      ),
    ),
  );
}

// Билет приглашения: настоящая сводка пати, которую видно ещё до входа (названия, числа, набор аллергий без имён).
function inviteTicket(sum) {
  const people = `${sum.people} ${plural(sum.people, ["участник", "участника", "участников"])}`;
  const dishes = `${sum.dishes} ${plural(sum.dishes, ["блюдо", "блюда", "блюд"])}`;
  const who = sum.owner ? `Организатор ${sum.owner}, ${people}, ${dishes}` : `${people}, ${dishes}`;
  const chips = [
    ...sum.allergies.map((t) => h("span", { class: "chip allergy" }, h("i", { class: "mark" }, "!"), t)),
    ...sum.avoids.map((t) => h("span", { class: "chip avoid" }, h("i", { class: "mark" }, "?"), t)),
  ];
  return h("div", { class: "demo", role: "group", "aria-label": "Приглашение на пати" },
    h("div", { class: "ticket" },
      h("div", { class: "top" },
        h("span", { class: "muted small" }, "Вас приглашают на пати"),
        h("h2", {}, sum.name),
        h("span", { class: "muted small" }, who),
        h("span", { class: "muted small" }, sum.dishNames.length ? sum.dishNames.join(" · ") : "Блюд пока нет"),
      ),
      h("div", { class: "bottom" },
        h("span", { class: "notch l" }),
        h("span", { class: "notch r" }),
        ...(chips.length ? chips : [h("span", { class: "muted small" }, "Аллергий и «не ем» пока нет")]),
      ),
    ),
  );
}

export function loginView(root) {
  preloadGoogleSignIn();
  // Пришли по ссылке-приглашению: вместо примера показываем билет этой пати (пока грузится — пусто, без «мигания» примера).
  const invite = /^\/join\/([^/]+)$/.exec(currentPath());
  const slot = h("div", { class: "demo-slot" });
  if (invite) {
    getPartySummary(invite[1])
      .catch((e) => (console.warn(e), null))
      .then((sum) => {
        if (slot.isConnected) slot.replaceChildren(sum ? inviteTicket(sum) : demo());
      });
  } else {
    slot.append(demo());
  }

  const error = h("p", { class: "error", role: "alert" });
  const button = h("button", { class: "btn primary block", type: "button" }, "Войти через Google");
  button.addEventListener("click", async () => {
    error.textContent = "";
    button.disabled = true;
    try {
      await signInWithGoogle();
    } catch (e) {
      error.textContent = ERRORS[e.code] || `Не удалось войти (${e.code || e.message}).`;
    } finally {
      button.disabled = false;
    }
  });

  root.replaceChildren(
    h("main", { class: "screen login" },
      h("div", { class: "stack", style: { gap: "16px" } },
        h("h1", { class: "brand" }, "Меню для ивентов"),
        h("p", { class: "lead" }, "Все блюда в одном месте: кто что готовит, у кого аллергия и что купить."),
      ),
      slot,
      h("div", { class: "stack" },
        error,
        button,
        h("p", { class: "note" }, "Google нужен только для входа. Имя, почту и фото из аккаунта приложение не сохраняет и не показывает."),
      ),
    ),
  );
}

export function setupView(root) {
  root.replaceChildren(
    h("main", { class: "screen login" },
      h("div", { class: "stack" },
        h("h1", {}, "Firebase не настроен"),
        h("p", {}, "Приложению нужна база данных. Вставьте конфиг своего Firebase-проекта в файл js/firebase-config.js."),
        h("p", { class: "muted" }, "Пошаговая инструкция на 5 минут — в README репозитория."),
      ),
    ),
  );
}

export function loadingView(root) {
  root.replaceChildren(h("main", { class: "screen login", "aria-busy": "true" }, h("p", { class: "muted" }, "Загрузка…")));
}

export function loadErrorView(root) {
  root.replaceChildren(
    h("main", { class: "screen login" },
      h("div", { class: "stack" },
        h("h1", {}, "Не удалось загрузить данные"),
        h("p", {}, "Проверьте интернет и попробуйте ещё раз."),
        h("button", { class: "btn primary", type: "button", onclick: () => location.reload() }, "Повторить"),
      ),
    ),
  );
}
