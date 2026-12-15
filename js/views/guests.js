// Вкладка «Гости»: участники с аллергиями; у организатора — кик, бан и список забаненных.
import { h, confirmDialog, toast } from "../ui.js";
import { icon } from "../icons.js";
import { kickMember, banMember, unbanMember } from "../store.js";
import { openInvite } from "./invite.js";

function plural(n, forms) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return forms[0];
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return forms[1];
  return forms[2];
}

async function moderate(ctx, member, kind) {
  const ban = kind === "ban";
  const text = ban
    ? `Забанить «${member.nickname}»? Его блюда удалятся, а вернуться по ссылке он не сможет.`
    : `Выгнать «${member.nickname}» из пати? Его блюда удалятся. Вернуться по ссылке он сможет.`;
  if (!(await confirmDialog(text, ban ? "Забанить" : "Выгнать"))) return;
  try {
    await (ban ? banMember(ctx.pid, member) : kickMember(ctx.pid, member.uid));
    toast(ban ? `«${member.nickname}» забанен` : `«${member.nickname}» удалён из пати`);
  } catch (e) {
    console.warn(e);
    toast("Не получилось. Попробуйте ещё раз.");
  }
}

function terms(label, list, kind) {
  if (!list.length) return null;
  return h("div", { class: "terms" },
    h("span", { class: "muted small" }, label),
    h("div", { class: "chips" }, list.map((t) => h("span", { class: `chip ${kind}` }, t))),
  );
}

function guestRow(ctx, m) {
  const isMe = m.uid === ctx.me.uid;
  const canModerate = ctx.isOwner && m.role !== "owner";
  return h("li", { class: "guest" },
    h("div", { class: "row" },
      h("span", { class: "avatar", "aria-hidden": "true" }, [...m.nickname][0] || "?"),
      h("div", { class: "grow" },
        h("strong", { class: "name" }, m.nickname),
        isMe ? h("span", { class: "muted small" }, " (это вы)") : null,
      ),
      m.role === "owner" ? h("span", { class: "badge" }, "Организатор") : null,
    ),
    terms("Аллергия", m.allergies, "allergy"),
    terms("Не ест", m.avoids, "avoid"),
    canModerate
      ? h("div", { class: "row" },
          h("button", { class: "btn small", type: "button", "aria-label": `Выгнать участника ${m.nickname}`, onclick: () => moderate(ctx, m, "kick") }, "Выгнать"),
          h("button", { class: "btn small danger", type: "button", "aria-label": `Забанить участника ${m.nickname}`, onclick: () => moderate(ctx, m, "ban") }, icon("ban"), "Забанить"),
        )
      : null,
  );
}

export function renderGuests(root, ctx) {
  const n = ctx.members.length;
  root.append(
    h("button", { class: "btn primary block", type: "button", onclick: () => openInvite(ctx.party) }, icon("share"), "Позвать гостей"),
    h("section", { class: "stack" },
      h("h2", {}, "Гости"),
      h("p", { class: "muted small" }, `${n} ${plural(n, ["человек", "человека", "человек"])} в пати`),
      h("ul", { class: "guests" }, ctx.members.map((m) => guestRow(ctx, m))),
    ),
    ctx.isOwner && ctx.bans.length
      ? h("section", { class: "stack" },
          h("h2", {}, "Забаненные"),
          h("ul", { class: "guests" },
            ctx.bans.map((b) =>
              h("li", { class: "guest" },
                h("div", { class: "row" },
                  h("strong", { class: "grow name" }, b.nickname || "Без ника"),
                  h("button", { class: "btn small", type: "button", "aria-label": `Разбанить участника ${b.nickname}`, onclick: () => unbanMember(ctx.pid, b.uid).catch(() => toast("Не удалось разбанить. Попробуйте ещё раз.")) }, "Разбанить"),
                ),
              ),
            ),
          ),
        )
      : null,
  );
}
