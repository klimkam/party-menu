// Тестовая подмена js/vendor/firebase.js для E2E (подставляется через Playwright route).
// Данные живут на стороне Node (tests/fake/backend.mjs), страница общается с ними через
// window.__fbCall и получает обновления через window.__fbPush. Сеть и Google не нужны.

const nonce = Math.random().toString(36).slice(2);
const listeners = new Map();
let seq = 0;

const call = (msg) => {
  const uid = currentUser ? currentUser.uid : null;
  return window.__fbCall({ ...msg, uid, nonce });
};

async function rpc(msg) {
  const res = await call(msg);
  if (res && res.error) {
    const e = new Error(res.error.message || res.error.code);
    e.code = res.error.code;
    throw e;
  }
  return res;
}

// ---------- ссылки ----------
const segs = (parts) => parts.flatMap((p) => String(p).split("/")).filter(Boolean);
const baseOf = (first) => (first && first.kind === "col" ? first.path.split("/") : []);

export function collection(first, ...rest) {
  const path = [...baseOf(first), ...segs(rest)].join("/");
  return { kind: "col", path, id: path.split("/").pop() };
}
export function doc(first, ...rest) {
  const path = [...baseOf(first), ...segs(rest)].join("/");
  return { kind: "doc", path, id: path.split("/").pop() };
}
export const where = (f, op, v) => ({ type: "where", f, op, v });
export const orderBy = (f, dir = "asc") => ({ type: "order", f, dir });
export function query(col, ...cs) {
  return {
    kind: "query",
    path: col.path,
    wheres: cs.filter((c) => c.type === "where"),
    orders: cs.filter((c) => c.type === "order"),
  };
}
export const serverTimestamp = () => ({ __fb: "ts" });
export const deleteField = () => ({ __fb: "del" });

// ---------- снимки ----------
const docSnap = (path, data) => ({
  id: path.split("/").pop(),
  ref: { kind: "doc", path, id: path.split("/").pop() },
  exists: () => data != null,
  data: () => (data == null ? undefined : JSON.parse(JSON.stringify(data))),
});
const querySnap = (docs) => {
  const snaps = docs.map((d) => docSnap(d.path, d.data));
  return { docs: snaps, size: snaps.length, empty: snaps.length === 0, forEach: (f) => snaps.forEach(f) };
};
const specOf = (ref) =>
  ref.kind === "query"
    ? { kind: "query", path: ref.path, wheres: ref.wheres, orders: ref.orders }
    : { kind: ref.kind, path: ref.path, wheres: [], orders: [] };

export async function getDoc(ref) {
  const res = await rpc({ op: "get", path: ref.path });
  return docSnap(ref.path, res.data);
}
export async function getDocs(q) {
  const res = await rpc({ op: "list", spec: specOf(q) });
  return querySnap(res.docs);
}

export function onSnapshot(ref, next, error) {
  const id = `${nonce}-${++seq}`;
  const spec = specOf(ref);
  listeners.set(id, { spec, next, error });
  rpc({ op: "listen", id, spec }).catch((e) => {
    listeners.delete(id);
    if (error) error(e);
  });
  return () => {
    listeners.delete(id);
    call({ op: "unlisten", id });
  };
}
window.__fbPush = (msg) => {
  const l = listeners.get(msg.id);
  if (!l) return;
  if (msg.error) {
    listeners.delete(msg.id);
    if (l.error) {
      const e = new Error(msg.error.message || msg.error.code);
      e.code = msg.error.code;
      l.error(e);
    }
    return;
  }
  l.next(l.spec.kind === "doc" ? docSnap(l.spec.path, msg.docs[0] ? msg.docs[0].data : null) : querySnap(msg.docs));
};

// ---------- запись ----------
const clean = (data) => JSON.parse(JSON.stringify(data, (k, v) => (v === undefined ? undefined : v)));
const writeOp = (t, ref, data, opts) => ({ t, path: ref.path, data: data === undefined ? undefined : clean(data), merge: !!(opts && opts.merge) });

export const setDoc = (ref, data, opts) => rpc({ op: "batch", ops: [writeOp("set", ref, data, opts)] });
export const updateDoc = (ref, data) => rpc({ op: "batch", ops: [writeOp("update", ref, data)] });
export const deleteDoc = (ref) => rpc({ op: "batch", ops: [writeOp("delete", ref)] });
export function writeBatch() {
  const ops = [];
  const b = {
    set: (ref, data, opts) => (ops.push(writeOp("set", ref, data, opts)), b),
    update: (ref, data) => (ops.push(writeOp("update", ref, data)), b),
    delete: (ref) => (ops.push(writeOp("delete", ref)), b),
    commit: () => rpc({ op: "batch", ops }),
  };
  return b;
}

// ---------- приложение, Firestore, эмуляторы ----------
export const initializeApp = (cfg) => ({ cfg });
export const initializeFirestore = () => ({ kind: "db" });
export const connectFirestoreEmulator = () => {};
export const connectAuthEmulator = () => {};

// ---------- авторизация ----------
let currentUser = null;
try {
  currentUser = JSON.parse(localStorage.getItem("fake-user"));
} catch {}
const authCbs = new Set();
const emit = () => authCbs.forEach((cb) => cb(currentUser));

export const getAuth = () => ({
  get currentUser() {
    return currentUser;
  },
});
export class GoogleAuthProvider {
  static credential(idToken, accessToken) {
    return { idToken, accessToken };
  }
}
export function onAuthStateChanged(auth, cb) {
  authCbs.add(cb);
  queueMicrotask(() => cb(currentUser));
  return () => authCbs.delete(cb);
}
function loginAs(u) {
  currentUser = { uid: u.uid, displayName: u.name, email: `${u.uid}@example.com` };
  localStorage.setItem("fake-user", JSON.stringify(currentUser));
  emit();
  return { user: currentUser };
}
export async function signInWithPopup() {
  window.__POPUP_CALLS = (window.__POPUP_CALLS || 0) + 1; // тесты проверяют, ходит ли вход через окно Firebase
  const u = window.__TEST_USER;
  if (!u) {
    const e = new Error("popup closed");
    e.code = "auth/popup-closed-by-user";
    throw e;
  }
  return loginAs(u);
}
// Вход по токену Google (access_token, который выдал Google Identity Services); токен тестовой заглушки: fake-access-<uid>.
export async function signInWithCredential(auth, cred) {
  const m = /^fake-access-(.+)$/.exec((cred && cred.accessToken) || "");
  if (!m) {
    const e = new Error("bad credential");
    e.code = "auth/invalid-credential";
    throw e;
  }
  const u = window.__TEST_USER && window.__TEST_USER.uid === m[1] ? window.__TEST_USER : { uid: m[1], name: m[1] };
  return loginAs(u);
}
export async function signOut() {
  currentUser = null;
  localStorage.removeItem("fake-user");
  emit();
}
