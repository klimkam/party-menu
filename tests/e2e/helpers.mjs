import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FakeBackend } from "../fake/backend.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FAKE_SDK = path.join(root, "tests/fake/firebase-fake.js");
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
  ".png": "image/png",
};

/** Статический сервер корня репозитория на свободном порту. */
export async function startServer() {
  const server = http.createServer(async (req, res) => {
    try {
      let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
      if (p.endsWith("/")) p += "index.html";
      const file = path.join(root, p);
      if (!file.startsWith(root)) throw new Error("outside");
      const body = await readFile(file);
      res.writeHead(200, { "content-type": MIME[path.extname(file)] || "application/octet-stream" });
      res.end(body);
    } catch {
      res.writeHead(404).end("not found");
    }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://localhost:${server.address().port}`;
  return { base, close: () => new Promise((r) => server.close(r)) };
}

/** Мир одного сценария: общая «база» и несколько пользователей-страниц. */
export class World {
  constructor(browser, base) {
    this.browser = browser;
    this.base = base;
    this.backend = new FakeBackend();
    this.contexts = [];
    this.consoleErrors = [];
  }

  /** Новый пользователь = отдельный мобильный контекст со своим localStorage. */
  async user(key, name = key) {
    const context = await this.browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      locale: "ru-RU",
      acceptDownloads: true,
    });
    this.contexts.push(context);
    await this.backend.attach(context);
    await context.route("**/js/vendor/firebase.js", (r) =>
      r.fulfill({ path: FAKE_SDK, contentType: "text/javascript; charset=utf-8" }),
    );
    // Тесты не зависят от настоящего Client ID из репозитория: по умолчанию вход идёт через (фейковое) окно Firebase.
    await context.route("**/js/firebase-config.js", async (r) => {
      const res = await r.fetch();
      const body = (await res.text()).replace(/googleClientId = "[^"]*"/, 'googleClientId = ""');
      await r.fulfill({ response: res, body });
    });
    await context.addInitScript(([uid, n]) => {
      window.__TEST_USER = { uid, name: n };
    }, [key, name]);
    const page = await context.newPage();
    page.on("pageerror", (e) => this.consoleErrors.push(`${key}: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error") this.consoleErrors.push(`${key}: ${m.text()}`);
    });
    page.userKey = key;
    return page;
  }

  /** Открыть приложение (с ?emulator, чтобы взялся демо-конфиг). */
  async open(page, hash = "#/") {
    await page.goto(`${this.base}/?emulator${hash}`);
  }

  async close() {
    for (const c of this.contexts) await c.close().catch(() => {});
  }
}

/** Нажать «Войти через Google» (пользователь задан в контексте). */
export async function signIn(page) {
  await page.getByRole("button", { name: "Войти через Google" }).click();
}

/** Войти и пройти первичное заполнение профиля. */
export async function register(page, nickname, { allergies = [], avoids = [], heading = "Мои пати" } = {}) {
  await signIn(page);
  await page.getByRole("heading", { name: "Как вас зовут?" }).waitFor({ timeout: 8000 });
  await page.getByLabel("Ник").fill(nickname);
  for (const [label, list] of [["Аллергии", allergies], ["Не ем", avoids]]) {
    for (const t of list) {
      await page.getByLabel(label).fill(t);
      await page.getByLabel(label).press("Enter");
    }
  }
  await page.getByRole("button", { name: "Сохранить и продолжить" }).click();
  if (heading) await page.getByRole("heading", { name: heading }).waitFor({ timeout: 8000 });
}

/** Создать пати с главного экрана; вернёт id (берётся из адреса). */
export async function createParty(page, name) {
  await page.getByRole("button", { name: "Создать пати" }).click();
  await page.getByLabel("Название").fill(name);
  await page.getByRole("button", { name: "Создать", exact: true }).click();
  await page.getByRole("heading", { name }).waitFor({ timeout: 8000 });
  return page.url().split("#/party/")[1].split("/")[0];
}

/** Ссылка-приглашение так, как её строит приложение (с ?emulator). */
export const inviteLink = (w, pid) => `${w.base}/?emulator#/join/${pid}`;

/** Гость заходит по ссылке, заполняет профиль и вступает. */
export async function joinAs(w, key, nickname, pid, profile = {}) {
  const page = await w.user(key, nickname);
  await page.goto(inviteLink(w, pid));
  await register(page, nickname, { ...profile, heading: null });
  await page.getByRole("button", { name: "Присоединиться" }).click();
  await page.getByRole("link", { name: "Меню" }).waitFor({ timeout: 8000 });
  return page;
}

/** Добавить блюдо на вкладке «Меню». ingredients — массив строк. */
export async function addDish(page, name, ingredients) {
  await page.getByRole("button", { name: "Добавить блюдо" }).click();
  await page.getByLabel("Название блюда").fill(name);
  for (const t of ingredients) {
    await page.getByLabel("Ингредиенты").fill(t);
    await page.getByLabel("Ингредиенты").press("Enter");
  }
  await page.getByRole("button", { name: "Сохранить" }).click();
  await page.getByRole("heading", { name, exact: true }).waitFor({ timeout: 8000 });
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
