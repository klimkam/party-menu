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
