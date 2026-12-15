// Оболочка пати: шапка, вкладки, одна общая подписка на данные (живёт, пока открыта любая вкладка пати).
import { h, toast, confirmDialog } from "../ui.js";
import { icon } from "../icons.js";
import { session } from "../session.js";
import { navigate, back } from "../router.js";
import { watchParty, leaveParty, deleteParty, forgetParty, keepSummary } from "../store.js";
import { partySummary, isStaff, sortMembers } from "../logic.js";
import { openInvite } from "./invite.js";
import { renderMenu } from "./menu.js";
import { renderGuests } from "./guests.js";
import { renderShop } from "./shop.js";

export const TABS = [
  { key: "menu", label: "Меню", icon: "menu", render: renderMenu },
  { key: "guests", label: "Гости", icon: "guests", render: renderGuests },
  { key: "shop", label: "Продукты", icon: "cart", render: renderShop },
];

// Подписка переживает переключение вкладок (роутер пересоздаёт экран): закрываем её с небольшой задержкой.
const active = new Map();

function acquire(pid, uid) {
  let s = active.get(pid);
  if (s) {
    clearTimeout(s.timer);
    return s;
  }
  s = {
    pid,
    denied: false,
    state: { party: null, members: [], dishes: [], claims: {}, bans: [] },
    loaded: new Set(),
    listeners: new Set(),
    timer: 0,
  };
  const card = keepSummary(pid);
  const update = (key, value) => {
    s.state[key] = value;
    s.loaded.add(key);
    if (["party", "members", "dishes"].every((k) => s.loaded.has(k))) {
      card.push(partySummary(s.state.party.name, s.state.members, s.state.dishes));
    }
    s.listeners.forEach((fn) => fn());
  };
  const stopWatch = watchParty(pid, uid, {
    onParty: (v) => update("party", v),
    onMembers: (v) => update("members", v),
    onDishes: (v) => update("dishes", v),
    onClaims: (v) => update("claims", v),
    onBans: (v) => update("bans", v),
    onDenied: () => {
      s.denied = true;
      s.listeners.forEach((fn) => fn());
    },
  });
  s.stop = () => {
    stopWatch();
    card.stop();
  };
  active.set(pid, s);
  return s;
}

function release(s) {
  s.timer = setTimeout(() => {
    s.stop();
    active.delete(s.pid);
  }, 80);
}

export function partyView(root, { id, tab }) {
  const uid = session.user.uid;
  const current = TABS.find((t) => t.key === tab);
  if (!current) {
    navigate(`#/party/${id}/menu`, { replace: true });
    return;
  }
  const s = acquire(id, uid);
  let handled = false;

  function onDenied() {
    if (handled) return;
    handled = true;
    s.stop();
    active.delete(id);
    forgetParty(uid, id);
    toast("Пати удалена, или вас из неё убрали");
    navigate("#/", { replace: true });
  }

  async function onLeave(isOwner, party) {
    if (isOwner) {
      if (!(await confirmDialog(`Удалить пати «${party.name}» для всех? Блюда и гости будут удалены без возможности вернуть.`, "Удалить"))) return;
      handled = true;
      try {
        await deleteParty(id, uid);
        toast("Пати удалена");
        navigate("#/", { replace: true });
      } catch (e) {
        handled = false;
        console.warn(e);
        toast("Не удалось удалить пати. Попробуйте ещё раз.");
      }
    } else {
      if (!(await confirmDialog(`Выйти из пати «${party.name}»? Ваши блюда и отметки «принесу» тоже удалятся.`, "Выйти"))) return;
      handled = true;
      try {
        await leaveParty(uid, id);
        toast("Вы вышли из пати");
        navigate("#/", { replace: true });
      } catch (e) {
        handled = false;
        console.warn(e);
        toast("Не удалось выйти из пати. Попробуйте ещё раз.");
      }
    }
  }

  function render() {
    if (handled) return;
    if (s.denied) return onDenied();
    if (!["party", "members", "dishes", "claims"].every((k) => s.loaded.has(k))) {
      root.replaceChildren(h("main", { class: "screen", "aria-busy": "true" }, h("p", { class: "muted" }, "Загрузка…")));
      return;
    }
    const { party, members, dishes, claims, bans } = s.state;
    const isOwner = party.ownerId === uid;
    // Роль берём из записи участника; организатор определяется по самой пати (а не по записи).
    const role = isOwner ? "owner" : (members.find((m) => m.uid === uid) || {}).role || "guest";
    const ctx = {
      pid: id,
      me: { uid, nickname: session.profile.nickname, role },
      isOwner, // только организатор: удалить пати, банить, назначать администраторов
      isStaff: isStaff(role), // организатор или администратор: править блюда всех, выгонять гостей, печатать список
      party,
      members: sortMembers(members),
      dishes,
      claims,
      bans,
    };

    const content = h("div", { class: "tab-content stack", "data-tab": current.key });
    current.render(content, ctx);

    root.replaceChildren(
      h("main", { class: "screen has-tabs" },
        h("header", { class: "topbar sticky" },
          h("button", { class: "icon-btn", type: "button", "aria-label": "Назад", onclick: () => back("#/") }, icon("back")),
          h("h1", {}, party.name),
          h("button", { class: "icon-btn", type: "button", "aria-label": "Пригласить", onclick: () => openInvite(party) }, icon("share")),
          isOwner
            ? h("button", { class: "icon-btn", type: "button", "aria-label": "Удалить пати", onclick: () => onLeave(true, party) }, icon("trash"))
            : h("button", { class: "icon-btn", type: "button", "aria-label": "Выйти из пати", onclick: () => onLeave(false, party) }, icon("logout")),
        ),
        content,
      ),
      h("nav", { class: "tabs", "aria-label": "Разделы пати" },
        TABS.map((t) =>
          h("a", { href: `#/party/${id}/${t.key}`, "aria-current": t.key === current.key ? "page" : null }, icon(t.icon), t.label),
        ),
      ),
    );
  }

  s.listeners.add(render);
  render();
  return () => {
    s.listeners.delete(render);
    release(s);
  };
}
