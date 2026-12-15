import { h, openSheet, toast } from "../ui.js";
import { icon } from "../icons.js";

/** Ссылка-приглашение. Query (например, ?emulator в тестах) сохраняем, чтобы ссылка открывалась так же. */
export function inviteUrl(pid) {
  return `${location.origin}${location.pathname}${location.search}#/join/${pid}`;
}

async function copyText(text, input) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    input.select();
    document.execCommand("copy");
  }
  toast("Ссылка скопирована");
}

/** Шторка «Пригласить»: ссылка, копирование, системное «Поделиться», письмо. */
export function openInvite(party) {
  const url = inviteUrl(party.id);
  const input = h("input", { class: "input invite-link", type: "text", readonly: true, value: url, "aria-label": "Ссылка-приглашение" });
  input.addEventListener("focus", () => input.select());

  const subject = `Приглашение на пати «${party.name}»`;
  const body = `Привет! Я собираю меню для «${party.name}». Открой ссылку, добавь свои блюда и аллергии:\n${url}`;
  const mailto = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  openSheet({
    title: "Пригласить гостей",
    content: h("div", { class: "stack" },
      h("p", { class: "muted" }, "Любой, кто откроет ссылку и войдёт через Google, станет гостем этой пати."),
      input,
      h("button", { class: "btn primary block", type: "button", onclick: () => copyText(url, input) }, icon("copy"), "Копировать ссылку"),
      navigator.share
        ? h("button", { class: "btn block", type: "button", onclick: () => navigator.share({ title: subject, text: body.split("\n")[0], url }).catch(() => {}) }, icon("share"), "Поделиться")
        : null,
      h("a", { class: "btn block", href: mailto }, icon("mail"), "Письмом"),
    ),
  });
}
