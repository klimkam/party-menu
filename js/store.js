// Все операции с Firestore. Экраны Firebase напрямую не трогают.
import { db } from "./firebase.js";
import { doc, collection, getDoc, getDocs, setDoc, updateDoc } from "./vendor/firebase.js";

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
  return data;
}
