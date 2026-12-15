import { h, chipInput, toast } from "../ui.js";
import { icon } from "../icons.js";
import { session } from "../session.js";
import { saveProfile } from "../store.js";
import { logout } from "../firebase.js";
import { back, rerender } from "../router.js";

/** Экран профиля. Если профиля ещё нет — это первичное заполнение (ник обязателен). */
export function profileView(root) {
  const onboarding = !session.profile;
  const p = session.profile || { nickname: "", allergies: [], avoids: [] };

  const nick = h("input", { class: "input", id: "nick", type: "text", value: p.nickname, maxlength: "30", placeholder: "Например, Аня", autocomplete: "off" });
  const allergies = chipInput({ values: p.allergies, label: "Аллергии", placeholder: "Например: арахис", maxItems: 40 });
  const avoids = chipInput({ values: p.avoids, label: "Не ем", placeholder: "Например: кинза", maxItems: 40 });
  const error = h("p", { class: "error", role: "alert" });
  const save = h("button", { class: "btn primary block", type: "button" }, onboarding ? "Сохранить и продолжить" : "Сохранить");

  save.addEventListener("click", async () => {
    const nickname = nick.value.trim();
    if (!nickname) {
      error.textContent = "Введите ник — так вас увидят гости.";
      nick.focus();
      return;
    }
    error.textContent = "";
    save.disabled = true;
    try {
      session.profile = await saveProfile(session.user.uid, { nickname, allergies: allergies.getValues(), avoids: avoids.getValues() });
      toast("Профиль сохранён");
      if (onboarding) rerender();
      else back("#/");
    } catch (e) {
      console.warn(e);
      error.textContent = "Не удалось сохранить. Проверьте интернет и попробуйте ещё раз.";
    } finally {
      save.disabled = false;
    }
  });

  root.replaceChildren(
    h("main", { class: "screen" },
      h("header", { class: "topbar" },
        onboarding ? null : h("button", { class: "icon-btn", type: "button", "aria-label": "Назад", onclick: () => back("#/") }, icon("back")),
        h("h1", {}, onboarding ? "Как вас зовут?" : "Профиль"),
      ),
      onboarding ? h("p", { class: "muted" }, "Этот ник увидят гости ваших пати. Аллергии и то, что вы не едите, сохранятся в профиле и будут работать во всех пати.") : null,
      h("div", { class: "field" }, h("label", { for: "nick" }, "Ник"), nick),
      h("div", { class: "field" },
        h("span", { class: "label" }, "Аллергии"),
        allergies,
        h("span", { class: "hint" }, "Ингредиенты с этим словом станут красными у всех в пати. Можно несколько форм слова: рис, рисовый."),
      ),
      h("div", { class: "field" },
        h("span", { class: "label" }, "Не ем"),
        avoids,
        h("span", { class: "hint" }, "Такие ингредиенты станут жёлтыми: не опасно, но вы это не едите."),
      ),
      error,
      save,
      h("button", { class: "btn block", type: "button", onclick: () => logout() }, icon("logout"), "Выйти из аккаунта"),
    ),
  );
}
