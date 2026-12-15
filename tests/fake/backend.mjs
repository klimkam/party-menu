// Node-сторона тестовой подмены Firestore: общая память для всех «пользователей» (страниц).
// Из правил доступа воспроизведено только чтение содержимого пати участниками —
// чтобы проверять, как приложение ведёт себя, когда человека выгнали (permission-denied).

const CONTENT = /^parties\/([^/]+)\/(members|dishes|claims)(\/|$)/;

export class FakeBackend {
  constructor() {
    this.docs = new Map(); // path -> data
    this.listeners = new Map(); // id -> {page, nonce, uid, spec, last}
    this.pageNonce = new WeakMap();
  }

  attach(context) {
    return context.exposeBinding("__fbCall", (source, msg) => this.handle(source.page, msg));
  }

  // ----- помощники для тестов -----
  get(path) {
    return this.docs.get(path) ?? null;
  }
  list(collectionPath) {
    return this.query({ path: collectionPath, wheres: [], orders: [] }).map((d) => ({ id: d.path.split("/").pop(), ...d.data }));
  }

  // ----- чтение -----
  canRead(uid, path) {
    if (/^parties\/[^/]+\/card\/summary$/.test(path)) return true; // публичная сводка для билета: как в firestore.rules, читает любой
    if (!uid) return false;
    const m = CONTENT.exec(path);
    if (m) {
      if (path === `parties/${m[1]}/members/${uid}`) return true; // своя запись читается всегда
      return this.docs.has(`parties/${m[1]}/members/${uid}`);
    }
    const bn = /^parties\/([^/]+)\/bans\/([^/]+)/.exec(path);
    if (bn) {
      const party = this.docs.get(`parties/${bn[1]}`);
      return bn[2] === uid || (party && party.ownerId === uid);
    }
    const u = /^users\/([^/]+)/.exec(path);
    if (u) return u[1] === uid;
    return true;
  }

  query(spec) {
    const depth = spec.path.split("/").length + 1;
    let out = [];
    for (const [path, data] of this.docs) {
      if (!path.startsWith(spec.path + "/") || path.split("/").length !== depth) continue;
      if ((spec.wheres || []).every((w) => w.op === "==" && data[w.f] === w.v)) out.push({ path, data });
    }
    for (const o of [...(spec.orders || [])].reverse()) {
      out.sort((a, b) => {
        const x = a.data[o.f], y = b.data[o.f];
        const c = x < y ? -1 : x > y ? 1 : 0;
        return o.dir === "desc" ? -c : c;
      });
    }
    if (!(spec.orders || []).length) out.sort((a, b) => (a.path < b.path ? -1 : 1));
    return out;
  }

  result(spec) {
    if (spec.kind === "doc") {
      return this.docs.has(spec.path) ? [{ path: spec.path, data: this.docs.get(spec.path) }] : [];
    }
    return this.query(spec);
  }

  // ----- запись -----
  resolve(data, existing) {
    const out = { ...(existing || {}) };
    for (const [k, v] of Object.entries(data || {})) {
      if (v && v.__fb === "ts") out[k] = Date.now();
      else if (v && v.__fb === "del") delete out[k];
      else out[k] = v;
    }
    return out;
  }

  applyBatch(ops) {
    if (ops.length > 500) return { error: { code: "invalid-argument", message: "batch > 500" } };
    const next = new Map(this.docs);
    for (const op of ops) {
      const cur = next.get(op.path);
      if (op.t === "delete") next.delete(op.path);
      else if (op.t === "update") {
        if (cur === undefined) return { error: { code: "not-found", message: `No document to update: ${op.path}` } };
        next.set(op.path, this.resolve(op.data, cur));
      } else if (op.t === "set") {
        next.set(op.path, op.merge ? this.resolve(op.data, cur) : this.resolve(op.data, {}));
      }
    }
    this.docs = next;
    return {};
  }

  // ----- RPC -----
  async handle(page, msg) {
    switch (msg.op) {
      case "get": {
        if (!this.canRead(msg.uid, msg.path)) return { error: { code: "permission-denied", message: "denied" } };
        return { data: this.docs.get(msg.path) ?? null };
      }
      case "list": {
        if (!this.canRead(msg.uid, msg.spec.path + "/x")) return { error: { code: "permission-denied", message: "denied" } };
        return { docs: this.query(msg.spec) };
      }
      case "batch": {
        const res = this.applyBatch(msg.ops);
        if (!res.error) setTimeout(() => this.notify(), 0);
        return res;
      }
      case "listen": {
        this.pageNonce.set(page, msg.nonce);
        const l = { page, nonce: msg.nonce, uid: msg.uid, spec: msg.spec, last: undefined };
        this.listeners.set(msg.id, l);
        setTimeout(() => this.notify(), 0);
        return {};
      }
      case "unlisten":
        this.listeners.delete(msg.id);
        return {};
      default:
        return { error: { code: "unimplemented", message: msg.op } };
    }
  }

  push(l, id, payload) {
    l.page.evaluate((m) => window.__fbPush && window.__fbPush(m), { id, ...payload }).catch(() => this.listeners.delete(id));
  }

  notify() {
    for (const [id, l] of [...this.listeners]) {
      if (l.page.isClosed() || this.pageNonce.get(l.page) !== l.nonce) {
        this.listeners.delete(id);
        continue;
      }
      const probe = l.spec.kind === "doc" ? l.spec.path : l.spec.path + "/x";
      if (!this.canRead(l.uid, probe)) {
        this.listeners.delete(id);
        this.push(l, id, { error: { code: "permission-denied", message: "denied" } });
        continue;
      }
      const docs = this.result(l.spec);
      const sig = JSON.stringify(docs);
      if (sig !== l.last) {
        l.last = sig;
        this.push(l, id, { docs });
      }
    }
  }
}
