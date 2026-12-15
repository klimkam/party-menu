// Все операции с Firestore. Экраны Firebase напрямую не трогают.
import { db } from "./firebase.js";
import { partySummary, sameSummary } from "./logic.js";
import {
  doc,
  collection,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  writeBatch,
  query,
  where,
} from "./vendor/firebase.js";

const asList = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);

export function normalizeProfile(d) {
  return { nickname: String(d.nickname ?? ""), allergies: asList(d.allergies), avoids: asList(d.avoids) };
}

// ---------- профиль ----------

/** Профиль пользователя или null, если его ещё нет. */
export async function loadProfile(uid) {
  const snap = await getDoc(doc(db, `users/${uid}`));
  return snap.exists() ? normalizeProfile(snap.data()) : null;
}

/**
 * Сохраняет профиль и обновляет его копии в каждой пати пользователя.
 * Копии нужны, потому что участники читают друг друга только внутри пати.
 * Устаревшие записи «Моих пати» (пати удалена, нас кикнули) молча пропускаются.
 */
export async function saveProfile(uid, profile) {
  const data = normalizeProfile(profile);
  await setDoc(doc(db, `users/${uid}`), data);
  const mine = await getDocs(collection(db, `users/${uid}/parties`));
  await Promise.allSettled(mine.docs.map((d) => updateDoc(doc(db, `parties/${d.id}/members/${uid}`), data)));
  // Аллергии видны на билете приглашения, поэтому сводки пати обновляем сразу, а не когда кто-то откроет пати.
  await Promise.allSettled(mine.docs.map((d) => refreshSummary(d.id)));
  return data;
}

// ---------- пати ----------

/** Случайный id (24 символа, ~124 бита): он же секрет ссылки-приглашения. */
export function newId() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");
}

const memberDoc = (profile, uid, role) => ({ uid, nickname: profile.nickname, allergies: profile.allergies, avoids: profile.avoids, role });

// Правила считают get() на каждую запись (у администратора — до четырёх), а в одном batch их не больше 20,
// поэтому чужие записи удаляем небольшими пачками.
async function commitChunked(ops, size = 4) {
  for (let i = 0; i < ops.length; i += size) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + size)) op(batch);
    await batch.commit();
  }
}

/** Создаёт пати и делает создателя организатором. Возвращает id. */
export async function createParty(user, profile, name) {
  const id = newId();
  const batch = writeBatch(db);
  batch.set(doc(db, `parties/${id}`), { name, ownerId: user.uid });
  batch.set(doc(db, `parties/${id}/members/${user.uid}`), memberDoc(profile, user.uid, "owner"));
  batch.set(doc(db, `users/${user.uid}/parties/${id}`), { name, role: "owner" });
  await batch.commit();
  return id;
}

/** Название пати по id (для экрана приглашения) или null, если её нет. */
export async function getPartyName(pid) {
  const snap = await getDoc(doc(db, `parties/${pid}`));
  return snap.exists() ? snap.data().name : null;
}

/** 'missing' — нет такой пати; 'member' — уже участник; 'banned' — закрыт доступ; 'open' — можно вступить. */
export async function getJoinState(uid, pid) {
  const party = await getDoc(doc(db, `parties/${pid}`));
  if (!party.exists()) return "missing";
  if ((await getDoc(doc(db, `parties/${pid}/members/${uid}`))).exists()) return "member";
  if ((await getDoc(doc(db, `parties/${pid}/bans/${uid}`))).exists()) return "banned";
  return "open";
}

/** Вступает гостем. 'joined' | 'already' (роль не трогаем) | 'banned' | 'missing'. */
export async function joinParty(user, profile, pid) {
  const state = await getJoinState(user.uid, pid);
  if (state === "missing" || state === "banned") return state;
  const name = await getPartyName(pid);
  if (state === "member") {
    const me = await getDoc(doc(db, `parties/${pid}/members/${user.uid}`));
    await setDoc(doc(db, `users/${user.uid}/parties/${pid}`), { name, role: me.data().role });
    return "already";
  }
  const batch = writeBatch(db);
  batch.set(doc(db, `parties/${pid}/members/${user.uid}`), memberDoc(profile, user.uid, "guest"));
  batch.set(doc(db, `users/${user.uid}/parties/${pid}`), { name, role: "guest" });
  await batch.commit();
  return "joined";
}

/** Гость выходит: вместе с ним уходят его блюда и отметки «принесу». */
export async function leaveParty(uid, pid) {
  await refreshSummary(pid, { without: uid }).catch((e) => console.warn(e));
  const mine = await getDocs(query(collection(db, `parties/${pid}/dishes`), where("ownerId", "==", uid)));
  const batch = writeBatch(db);
  mine.docs.forEach((d) => batch.delete(doc(db, `parties/${pid}/dishes/${d.id}`)));
  batch.delete(doc(db, `parties/${pid}/claims/${uid}`));
  batch.delete(doc(db, `parties/${pid}/members/${uid}`));
  batch.delete(doc(db, `users/${uid}/parties/${pid}`));
  await batch.commit();
}

/** Организатор удаляет пати целиком. Своя запись и сама пати уходят последним batch. */
export async function deleteParty(pid, myUid) {
  const [members, dishes, claims, bans] = await Promise.all(
    ["members", "dishes", "claims", "bans"].map((n) => getDocs(collection(db, `parties/${pid}/${n}`))),
  );
  const ops = [];
  for (const m of members.docs) if (m.id !== myUid) ops.push((b) => b.delete(doc(db, `users/${m.id}/parties/${pid}`)));
  dishes.docs.forEach((d) => ops.push((b) => b.delete(d.ref)));
  claims.docs.forEach((d) => ops.push((b) => b.delete(d.ref)));
  bans.docs.forEach((d) => ops.push((b) => b.delete(d.ref)));
  for (const m of members.docs) if (m.id !== myUid) ops.push((b) => b.delete(m.ref));
  // Публичную сводку убираем отдельно и «мягко»: пока правила не обновлены, её удаление не должно ломать удаление пати.
  await deleteDoc(summaryRef(pid)).catch((e) => console.warn(e));
  await commitChunked(ops);
  const last = writeBatch(db);
  last.delete(doc(db, `parties/${pid}/members/${myUid}`));
  last.delete(doc(db, `users/${myUid}/parties/${pid}`));
  last.delete(doc(db, `parties/${pid}`));
  await last.commit();
}

/** Убрать у себя запись о пати, которой больше нет. */
export function forgetParty(uid, pid) {
  return deleteDoc(doc(db, `users/${uid}/parties/${pid}`)).catch(() => {});
}

/**
 * «Мои пати» в реальном времени. При первой загрузке записи, у которых пати или членство
 * исчезли (удалили, кикнули), чистятся и передаются в onRemoved(name).
 */
export function watchMyParties(uid, cb, onRemoved) {
  let first = true;
  return onSnapshot(
    collection(db, `users/${uid}/parties`),
    async (snap) => {
      let list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      if (first) {
        first = false;
        const roles = await Promise.all(
          list.map(async (p) => {
            const [party, me] = await Promise.all([getDoc(doc(db, `parties/${p.id}`)), getDoc(doc(db, `parties/${p.id}/members/${uid}`))]);
            return party.exists() && me.exists() ? normalizeMember({ id: uid, ...me.data() }).role : null;
          }),
        );
        list.filter((_, i) => !roles[i]).forEach((p) => (forgetParty(uid, p.id), onRemoved && onRemoved(p.name)));
        // Организатор мог назначить или снять администратора: подтягиваем настоящую роль в свою копию «Мои пати».
        list.forEach((p, i) => {
          if (roles[i] && roles[i] !== p.role) {
            setDoc(doc(db, `users/${uid}/parties/${p.id}`), { name: p.name, role: roles[i] }).catch((e) => console.warn(e));
            p.role = roles[i];
          }
        });
        list = list.filter((_, i) => roles[i]);
      }
      cb(list.sort((a, b) => a.name.localeCompare(b.name, "ru")));
    },
    (e) => console.warn(e),
  );
}

/**
 * Подписка на всё содержимое пати. Когда пати удалена или нас убрали — onDenied() (один раз).
 * handlers: onParty({id, name, ownerId}), onMembers(Member[]), onDishes(Dish[]), onClaims({uid: ключи[]}),
 * onBans([{uid, nickname}]) (непустой только у организатора), onDenied().
 */
export function watchParty(pid, uid, handlers) {
  const unsubs = [];
  let dead = false;
  const stop = () => {
    dead = true;
    unsubs.forEach((u) => u());
  };
  const deny = () => {
    if (dead) return;
    stop();
    handlers.onDenied();
  };
  const list = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  unsubs.push(onSnapshot(doc(db, `parties/${pid}`), (s) => (s.exists() ? handlers.onParty({ id: pid, ...s.data() }) : deny()), deny));
  unsubs.push(onSnapshot(doc(db, `parties/${pid}/members/${uid}`), (s) => !s.exists() && deny(), deny));
  unsubs.push(onSnapshot(collection(db, `parties/${pid}/members`), (s) => handlers.onMembers(list(s).map(normalizeMember)), deny));
  unsubs.push(onSnapshot(collection(db, `parties/${pid}/dishes`), (s) => handlers.onDishes(list(s).map(normalizeDish)), deny));
  // Баны видит только организатор; у остальных чтение отклоняется — это не «нас убрали».
  unsubs.push(
    onSnapshot(
      collection(db, `parties/${pid}/bans`),
      (s) => handlers.onBans && handlers.onBans(list(s).map((b) => ({ uid: b.id, nickname: String(b.nickname ?? "") }))),
      () => handlers.onBans && handlers.onBans([]),
    ),
  );
  unsubs.push(
    onSnapshot(
      collection(db, `parties/${pid}/claims`),
      (s) => handlers.onClaims(Object.fromEntries(s.docs.map((d) => [d.id, asList(d.data().items)]))),
      deny,
    ),
  );
  return stop;
}

function normalizeMember(m) {
  return { uid: m.id, role: m.role === "owner" || m.role === "admin" ? m.role : "guest", ...normalizeProfile(m) };
}

function normalizeDish(d) {
  return { id: d.id, name: String(d.name ?? ""), ownerId: d.ownerId, ingredients: asList(d.ingredients), createdAt: d.createdAt || 0 };
}

// ---------- публичная сводка для билета приглашения ----------
// parties/{pid}/card/summary читают все, у кого есть ссылка (в том числе не вошедшие). Здесь только то, что
// показывает билет (см. partySummary в logic.js); сами данные участников по-прежнему закрыты правилами.

const summaryRef = (pid) => doc(db, `parties/${pid}/card/summary`);

function normalizeSummary(d) {
  return {
    name: String(d.name ?? ""),
    owner: String(d.owner ?? ""),
    people: Number(d.people) || 0,
    dishes: Number(d.dishes) || 0,
    dishNames: asList(d.dishNames),
    allergies: asList(d.allergies),
    avoids: asList(d.avoids),
  };
}

/** Сводка для билета или null (нет пати, нет сводки, нет доступа). Работает без входа. */
export async function getPartySummary(pid) {
  const snap = await getDoc(summaryRef(pid));
  return snap.exists() ? normalizeSummary(snap.data()) : null;
}

/**
 * Держит сводку пати свежей, пока открыт экран пати: push(сводка) вызывают при каждом изменении данных,
 * в базу пишется только когда сводка отличается от сохранённой (так несколько участников не зацикливаются).
 */
export function keepSummary(pid) {
  let saved; // undefined — ещё не знаем, null — сводки нет
  let wanted = null;
  let timer = 0;
  let stopped = false;
  const flush = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (stopped || saved === undefined || !wanted || sameSummary(saved, wanted)) return;
      try {
        await setDoc(summaryRef(pid), wanted);
      } catch (e) {
        console.warn(e); // например, нас только что убрали из пати
      }
    }, 600);
  };
  const unsub = onSnapshot(
    summaryRef(pid),
    (snap) => {
      saved = snap.exists() ? normalizeSummary(snap.data()) : null;
      flush();
    },
    (e) => console.warn(e),
  );
  return {
    push(summary) {
      wanted = summary;
      flush();
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      unsub();
    },
  };
}

/** Разово пересчитывает сводку пати из данных (для случаев, когда экран пати не открыт). without — не учитывать участника. */
export async function refreshSummary(pid, { without } = {}) {
  const [party, members, dishes, saved] = await Promise.all([
    getDoc(doc(db, `parties/${pid}`)),
    getDocs(collection(db, `parties/${pid}/members`)),
    getDocs(collection(db, `parties/${pid}/dishes`)),
    getDoc(summaryRef(pid)),
  ]);
  if (!party.exists()) return;
  const people = members.docs.filter((d) => d.id !== without).map((d) => normalizeMember({ id: d.id, ...d.data() }));
  const food = dishes.docs.filter((d) => d.data().ownerId !== without).map((d) => normalizeDish({ id: d.id, ...d.data() }));
  const wanted = partySummary(party.data().name, people, food);
  if (!saved.exists() || !sameSummary(normalizeSummary(saved.data()), wanted)) await setDoc(summaryRef(pid), wanted);
}

// ---------- блюда ----------

/** Создаёт блюдо (без id) или правит название и ингредиенты (с id; автор не меняется). Возвращает id. */
export async function saveDish(pid, user, dish) {
  const data = { name: dish.name, ingredients: dish.ingredients };
  if (dish.id) {
    await updateDoc(doc(db, `parties/${pid}/dishes/${dish.id}`), data);
    return dish.id;
  }
  const id = newId();
  await setDoc(doc(db, `parties/${pid}/dishes/${id}`), { ...data, ownerId: user.uid, createdAt: Date.now() });
  return id;
}

export function deleteDish(pid, id) {
  return deleteDoc(doc(db, `parties/${pid}/dishes/${id}`));
}

// ---------- модерация (организатор и администратор) ----------

// Участник уходит вместе со своими блюдами и отметками. Запись участника удаляется последней: правила
// администратора смотрят на роль в ней, пока удаляются отметки и «Мои пати».
async function removeMember(pid, uid, firstOps = []) {
  const dishes = await getDocs(query(collection(db, `parties/${pid}/dishes`), where("ownerId", "==", uid)));
  await commitChunked([
    ...firstOps,
    ...dishes.docs.map((d) => (b) => b.delete(d.ref)),
    (b) => b.delete(doc(db, `parties/${pid}/claims/${uid}`)),
    (b) => b.delete(doc(db, `users/${uid}/parties/${pid}`)),
    (b) => b.delete(doc(db, `parties/${pid}/members/${uid}`)),
  ]);
}

/** Организатор назначает участника администратором (on = true) или снимает с него права. */
export function setAdmin(pid, uid, on) {
  return updateDoc(doc(db, `parties/${pid}/members/${uid}`), { role: on ? "admin" : "guest" });
}

/** Кик: человек может вернуться по ссылке. */
export function kickMember(pid, uid) {
  return removeMember(pid, uid);
}

/** Бан: сначала запись о бане, затем то же, что при кике; по ссылке вернуться нельзя. */
export function banMember(pid, member) {
  return removeMember(pid, member.uid, [(b) => b.set(doc(db, `parties/${pid}/bans/${member.uid}`), { uid: member.uid, nickname: member.nickname })]);
}

export function unbanMember(pid, uid) {
  return deleteDoc(doc(db, `parties/${pid}/bans/${uid}`));
}

// ---------- «кто принесёт» ----------

/** Отметить/снять «принесу я» для ингредиента (key — normalize(ингредиента)). Хранится в claims/{uid}.items. */
export async function setClaim(pid, uid, key, on) {
  const ref = doc(db, `parties/${pid}/claims/${uid}`);
  const snap = await getDoc(ref);
  const items = new Set(snap.exists() ? asList(snap.data().items) : []);
  if (on) items.add(key);
  else items.delete(key);
  await setDoc(ref, { items: [...items] });
}
