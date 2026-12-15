// Вкладка «Гости»: участники с аллергиями; организатор назначает администраторов, банит и видит забаненных,
// администратор может выгонять обычных гостей.
import { h, add, confirmDialog, toast } from "../ui.js";
import { icon } from "../icons.js";
import { plural, canKick } from "../logic.js";
import { kickMember, banMember, unbanMember, setAdmin } from "../store.js";
import { openInvite } from "./invite.js";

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

async function toggleAdmin(ctx, member) {
  const on = member.role !== "admin";
  if (
    on &&
    !(await confirmDialog(
      `Назначить «${member.nickname}» администратором? Он сможет править и удалять блюда всех участников, выгонять обычных гостей и печатать список продуктов. Банить, удалять пати и назначать администраторов он не сможет.`,
      "Назначить",
    ))
  ) return;
  try {
    await setAdmin(ctx.pid, member.uid, on);
    toast(on ? `«${member.nickname}» теперь администратор` : `«${member.nickname}» больше не администратор`);
  } catch (e) {
    console.warn(e);
    toast("Не получилось. Попробуйте ещё раз.");
  }
}

const BADGES = { owner: "Организатор", admin: "Администратор" };

function terms(label, list, kind) {
  if (!list.length) return null;
  return h("div", { class: "terms" },
    h("span", { class: "muted small" }, label),
    h("div", { class: "chips" }, list.map((t) => h("span", { class: `chip ${kind}` }, t))),
  );
}

function guestRow(ctx, m) {
  const isMe = m.uid === ctx.me.uid;
  const canAppoint = ctx.isOwner && m.role !== "owner";
  const canBan = ctx.isOwner && m.role !== "owner";
  const kick = canKick(ctx.me.role, m.role);
  return h("li", { class: "guest" },
    h("div", { class: "row" },
      h("span", { class: "avatar", "aria-hidden": "true" }, [...m.nickname][0] || "?"),
      h("div", { class: "grow" },
        h("strong", { class: "name" }, m.nickname),
        isMe ? h("span", { class: "muted small" }, " (это вы)") : null,
      ),
      BADGES[m.role] ? h("span", { class: "badge" }, BADGES[m.role]) : null,
    ),
    terms("Аллергия", m.allergies, "allergy"),
    terms("Не ест", m.avoids, "avoid"),
    kick || canAppoint || canBan
      ? h("div", { class: "row wrap" },
          canAppoint
            ? h("button", {
                class: "btn small",
                type: "button",
                "aria-label": m.role === "admin" ? `Снять права администратора с участника ${m.nickname}` : `Назначить администратором участника ${m.nickname}`,
                onclick: () => toggleAdmin(ctx, m),
              }, m.role === "admin" ? "Снять админа" : "Сделать админом")
            : null,
          kick ? h("button", { class: "btn small", type: "button", "aria-label": `Выгнать участника ${m.nickname}`, onclick: () => moderate(ctx, m, "kick") }, "Выгнать") : null,
          canBan ? h("button", { class: "btn small danger", type: "button", "aria-label": `Забанить участника ${m.nickname}`, onclick: () => moderate(ctx, m, "ban") }, icon("ban"), "Забанить") : null,
        )
      : null,
  );
}

export function renderGuests(root, ctx) {
  const n = ctx.members.length;
  add(
    root,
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
