import { h, toast } from "../ui.js";
import { session } from "../session.js";
import { navigate } from "../router.js";
import { getJoinState, getPartyName, joinParty } from "../store.js";

const MESSAGES = {
  missing: ["Пати не найдена", "Возможно, её удалили или в ссылке опечатка. Попросите организатора прислать ссылку ещё раз."],
  banned: ["Организатор закрыл вам доступ", "Вы не можете присоединиться к этой пати."],
};

function message(root, [title, text]) {
  root.replaceChildren(
    h("main", { class: "screen" },
      h("div", { class: "stack" },
        h("h1", {}, title),
        h("p", { class: "muted" }, text),
        h("a", { class: "btn primary", href: "#/" }, "К моим пати"),
      ),
    ),
  );
}

/** Экран приглашения: участникам сразу открывает пати, остальным предлагает присоединиться. */
export async function joinView(root, { id }) {
  root.replaceChildren(h("main", { class: "screen", "aria-busy": "true" }, h("p", { class: "muted" }, "Открываем приглашение…")));
  let state;
  try {
    state = await getJoinState(session.user.uid, id);
  } catch (e) {
    console.warn(e);
    return message(root, ["Не удалось открыть приглашение", "Проверьте интернет и откройте ссылку ещё раз."]);
  }
  if (state === "member") return navigate(`#/party/${id}`, { replace: true });
  if (state !== "open") return message(root, MESSAGES[state]);

  const name = await getPartyName(id);
  const error = h("p", { class: "error", role: "alert" });
  const button = h("button", { class: "btn primary block", type: "button" }, "Присоединиться");
  button.addEventListener("click", async () => {
    error.textContent = "";
    button.disabled = true;
    try {
      const result = await joinParty(session.user, session.profile, id);
      if (result === "joined" || result === "already") {
        toast("Вы в пати");
        navigate(`#/party/${id}`, { replace: true });
      } else message(root, MESSAGES[result]);
    } catch (e) {
      console.warn(e);
      error.textContent = "Не удалось присоединиться. Попробуйте ещё раз.";
      button.disabled = false;
    }
  });

  root.replaceChildren(
    h("main", { class: "screen" },
      h("div", { class: "stack" },
        h("p", { class: "muted" }, "Вас приглашают на пати"),
        h("h1", {}, name),
        h("p", {}, "Добавьте свои блюда и аллергии — гости увидят, что можно, а что нельзя."),
      ),
      error,
      button,
      h("a", { class: "btn block", href: "#/" }, "К моим пати"),
    ),
  );
}
