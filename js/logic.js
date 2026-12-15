// Чистая логика без DOM и Firebase: нормализация, сопоставление аллергенов, объединение продуктов.

/** Нижний регистр, ё→е, схлопнутые пробелы. Не-строка даёт пустую строку. */
export function normalize(s) {
  if (typeof s !== "string") return "";
  return s.toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim();
}

/** "Арахис, молоко;\nяйца" → ["Арахис","молоко","яйца"]; дубли (по normalize) и пустое убираются. */
export function parseTerms(text) {
  const seen = new Set();
  const out = [];
  for (const raw of String(text ?? "").split(/[,;\n]/)) {
    const term = raw.trim();
    const key = normalize(term);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(term);
  }
  return out;
}

function words(s) {
  return normalize(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

// Основа слова: 6+ букв — без последних двух, 4–5 — без последней, короче — слово целиком.
function stem(w) {
  if (w.length >= 6) return w.slice(0, -2);
  if (w.length >= 4) return w.slice(0, -1);
  return w;
}

function wordsMatch(a, b) {
  if (a === b) return true;
  if (a.length < 4 || b.length < 4) return false; // короткие слова — только точно
  return a.startsWith(stem(b)) || b.startsWith(stem(a));
}

function covers(a, b) {
  return a.length > 0 && a.every((w) => b.some((x) => wordsMatch(w, x)));
}

/** Совпадают ли ингредиент и аллерген/«не ем»: все слова одной строки найдены в другой (в любую сторону). */
export function termMatches(ingredient, term) {
  const i = words(ingredient);
  const t = words(term);
  if (!i.length || !t.length) return false;
  return covers(t, i) || covers(i, t);
}

/** Кто из участников имеет аллергию (красный) или не ест (жёлтый) этот ингредиент. */
export function flagIngredient(ingredient, members) {
  const allergic = [];
  const avoiding = [];
  for (const m of members) {
    const a = (m.allergies || []).find((t) => termMatches(ingredient, t));
    if (a !== undefined) {
      allergic.push({ uid: m.uid, nickname: m.nickname, term: a });
      continue;
    }
    const v = (m.avoids || []).find((t) => termMatches(ingredient, t));
    if (v !== undefined) avoiding.push({ uid: m.uid, nickname: m.nickname, term: v });
  }
  return { allergic, avoiding };
}

/** Объединяет ингредиенты всех блюд по normalize; блюдо в пункте указано один раз. */
export function mergeIngredients(dishes) {
  const map = new Map();
  for (const dish of dishes) {
    for (const raw of dish.ingredients || []) {
      const key = normalize(raw);
      if (!key) continue;
      let item = map.get(key);
      if (!item) {
        item = { key, name: String(raw).trim(), dishes: [] };
        map.set(key, item);
      }
      if (!item.dishes.some((d) => d.id === dish.id)) item.dishes.push({ id: dish.id, name: dish.name });
    }
  }
  return [...map.values()].sort((x, y) => x.name.localeCompare(y.name, "ru"));
}

/** Текст списка продуктов для печати/сохранения. */
export function shoppingListText(partyName, merged, claims, members) {
  const lines = [`Продукты — ${partyName}`, ""];
  for (const item of merged) {
    const who = members
      .filter((m) => (claims[m.uid] || []).includes(item.key))
      .map((m) => m.nickname);
    let line = `[ ] ${item.name} — ${item.dishes.map((d) => d.name).join(", ")}`;
    if (who.length) line += ` (принесёт: ${who.join(", ")})`;
    lines.push(line);
  }
  return lines.join("\n") + "\n";
}

/** Русская форма по числу: plural(2, ["блюдо","блюда","блюд"]) → "блюда". */
export function plural(n, forms) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return forms[0];
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return forms[1];
  return forms[2];
}

const SUMMARY_LIST_MAX = 12;

function uniqueSorted(terms) {
  const seen = new Map();
  for (const t of terms) {
    const text = String(t).trim();
    const key = normalize(text);
    if (key && !seen.has(key)) seen.set(key, text);
  }
  return [...seen.entries()].sort((a, b) => a[0].localeCompare(b[0], "ru")).map(([, text]) => text);
}

/**
 * Публичная сводка пати для билета на экране приглашения (её читают и не вошедшие).
 * Только то, что решено показывать: название, ник организатора, числа, названия блюд и
 * набор аллергий / «не ем» без указания, чьи они. Ников гостей и uid здесь нет.
 */
export function partySummary(name, members, dishes) {
  const owner = members.find((m) => m.role === "owner");
  const ordered = [...dishes].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || a.name.localeCompare(b.name, "ru"));
  const seenDish = new Set();
  const dishNames = [];
  for (const d of ordered) {
    const key = normalize(d.name);
    if (key && !seenDish.has(key)) {
      seenDish.add(key);
      dishNames.push(d.name.trim());
    }
  }
  return {
    name: String(name),
    owner: owner ? owner.nickname : "",
    people: members.length,
    dishes: dishes.length,
    dishNames: dishNames.slice(0, SUMMARY_LIST_MAX),
    allergies: uniqueSorted(members.flatMap((m) => m.allergies || [])).slice(0, SUMMARY_LIST_MAX),
    avoids: uniqueSorted(members.flatMap((m) => m.avoids || [])).slice(0, SUMMARY_LIST_MAX),
  };
}

const SUMMARY_KEYS = ["name", "owner", "people", "dishes", "dishNames", "allergies", "avoids"];

/** Совпадают ли две сводки по содержимому (чтобы не писать в базу одно и то же). */
export function sameSummary(a, b) {
  if (!a || !b) return false;
  return SUMMARY_KEYS.every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]));
}

// ---------- роли ----------
// owner — организатор; admin — администратор, которого назначил организатор; guest — обычный гость.

/** Организатор или администратор: правят блюда всех, выгоняют гостей, печатают список. */
export function isStaff(role) {
  return role === "owner" || role === "admin";
}

/** Может ли участник с ролью `role` выгнать участника с ролью `target` (не себя). */
export function canKick(role, target) {
  if (role === "owner") return target !== "owner";
  if (role === "admin") return target === "guest";
  return false;
}

const ROLE_ORDER = { owner: 0, admin: 1, guest: 2 };

/** Организатор, затем администраторы, затем гости; внутри роли — по нику. */
export function sortMembers(members) {
  return [...members].sort(
    (a, b) => (ROLE_ORDER[a.role] ?? 2) - (ROLE_ORDER[b.role] ?? 2) || a.nickname.localeCompare(b.nickname, "ru"),
  );
}
