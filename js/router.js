// Хеш-роутер: шаблоны вида "/party/:id/:tab". Экран = функция (root, params) => cleanup | Promise<cleanup>.
const routes = [];
let root = null;
let cleanup = null;
let guard = null;
let token = 0;

export function route(pattern, view) {
  const keys = [];
  const re = new RegExp("^" + pattern.replace(/:([a-z]+)/g, (_, k) => (keys.push(k), "([^/]+)")) + "$");
  routes.push({ re, keys, view });
}

/** guard() вернёт экран, который нужно показать вместо маршрута (вход, загрузка), или null. */
export function setGuard(fn) {
  guard = fn;
}

export function currentPath() {
  return decodeURIComponent(location.hash.replace(/^#/, "")) || "/";
}

export function navigate(hash, { replace = false } = {}) {
  if (location.hash === hash) return render();
  if (replace) location.replace(hash);
  else location.hash = hash;
}

let navCount = 0;

/** Назад по истории, если мы уже ходили по приложению, иначе на fallback. */
export function back(fallback = "#/") {
  if (navCount > 0) history.back();
  else navigate(fallback, { replace: true });
}

export function start(rootEl) {
  root = rootEl;
  window.addEventListener("hashchange", () => (navCount++, render()));
  return render();
}

export const rerender = () => render();

async function render() {
  const mine = ++token;
  if (cleanup) {
    try {
      cleanup();
    } catch (e) {
      console.warn(e);
    }
    cleanup = null;
  }
  root.replaceChildren();
  window.scrollTo(0, 0);

  let view = guard ? guard() : null;
  let params = {};
  if (!view) {
    const path = currentPath();
    for (const r of routes) {
      const m = r.re.exec(path);
      if (m) {
        view = r.view;
        params = Object.fromEntries(r.keys.map((k, i) => [k, m[i + 1]]));
        break;
      }
    }
    if (!view) return navigate("#/", { replace: true });
  }
  const result = await view(root, params);
  if (mine !== token) {
    if (typeof result === "function") result();
    return;
  }
  cleanup = typeof result === "function" ? result : null;
}
