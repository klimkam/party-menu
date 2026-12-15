// Тесты правил Firestore. Запуск: npm run test:rules (поднимает эмулятор Firestore).
import test, { before, after, beforeEach } from "node:test";
import { readFileSync } from "node:fs";
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from "@firebase/rules-unit-testing";
import {
  doc,
  collection,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
} from "firebase/firestore";

let env;
const P = "party1";
const member = (uid, nickname, role) => ({ uid, nickname, allergies: [], avoids: [], role });

before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-party-menu",
    firestore: { rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8") },
  });
});
after(async () => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, `parties/${P}`), { name: "Новый год", ownerId: "O" });
    await setDoc(doc(db, `parties/${P}/members/O`), member("O", "Оля", "owner"));
    await setDoc(doc(db, `parties/${P}/members/G`), member("G", "Гена", "guest"));
    await setDoc(doc(db, `parties/${P}/members/A`), member("A", "Алла", "admin"));
    await setDoc(doc(db, `parties/${P}/members/B`), member("B", "Боря", "admin"));
    await setDoc(doc(db, `parties/${P}/dishes/d1`), { name: "Плов", ownerId: "G", ingredients: ["лук"] });
    await setDoc(doc(db, `parties/${P}/dishes/d2`), { name: "Салат", ownerId: "O", ingredients: ["огурец"] });
    await setDoc(doc(db, "users/G"), { nickname: "Гена", allergies: [], avoids: [] });
    await setDoc(doc(db, `users/G/parties/${P}`), { name: "Новый год", role: "guest" });
  });
});

const as = (uid) => env.authenticatedContext(uid).firestore();
const anon = () => env.unauthenticatedContext().firestore();

test("аноним ничего не читает", async () => {
  await assertFails(getDoc(doc(anon(), `parties/${P}`)));
  await assertFails(getDoc(doc(anon(), "users/G")));
});

test("сводка для билета: читает любой (даже без входа), список закрыт, пишут участники, удаляет организатор", async () => {
  const path = `parties/${P}/card/summary`;
  const sum = { name: "Новый год", owner: "Оля", people: 2, dishes: 1, dishNames: ["Плов"], allergies: ["арахис"], avoids: [] };
  await assertSucceeds(setDoc(doc(as("G"), path), sum));
  await assertSucceeds(getDoc(doc(anon(), path)));
  await assertSucceeds(getDoc(doc(as("X"), path)));
  await assertFails(getDocs(collection(anon(), `parties/${P}/card`)));
  // аноним по-прежнему не видит ни пати, ни участников, ни блюда
  await assertFails(getDoc(doc(anon(), `parties/${P}`)));
  await assertFails(getDoc(doc(anon(), `parties/${P}/members/G`)));
  await assertFails(getDocs(collection(anon(), `parties/${P}/dishes`)));
  // писать может только участник и только по форме
  await assertFails(setDoc(doc(as("X"), path), sum));
  await assertFails(setDoc(doc(anon(), path), sum));
  await assertFails(setDoc(doc(as("G"), path), { ...sum, extra: 1 }));
  await assertFails(setDoc(doc(as("G"), path), { ...sum, people: "2" }));
  await assertFails(setDoc(doc(as("G"), path), { ...sum, allergies: Array(13).fill("а") }));
  await assertFails(setDoc(doc(as("G"), `parties/${P}/card/other`), sum));
  await assertFails(deleteDoc(doc(as("G"), path)));
  await assertSucceeds(deleteDoc(doc(as("O"), path)));
});

test("профиль читает и пишет только хозяин", async () => {
  await assertSucceeds(getDoc(doc(as("G"), "users/G")));
  await assertFails(getDoc(doc(as("X"), "users/G")));
  await assertSucceeds(setDoc(doc(as("X"), "users/X"), { nickname: "Ксюша", allergies: ["арахис"], avoids: [] }));
  await assertFails(setDoc(doc(as("X"), "users/G"), { nickname: "Взлом", allergies: [], avoids: [] }));
});

test("ник: пустой и длиннее 30 символов отклоняются", async () => {
  await assertFails(setDoc(doc(as("G"), "users/G"), { nickname: "", allergies: [], avoids: [] }));
  await assertFails(setDoc(doc(as("G"), "users/G"), { nickname: "я".repeat(31), allergies: [], avoids: [] }));
  await assertSucceeds(setDoc(doc(as("G"), "users/G"), { nickname: "я".repeat(30), allergies: [], avoids: [] }));
});

test("чужак видит пати по id, но не список пати и не содержимое", async () => {
  await assertSucceeds(getDoc(doc(as("X"), `parties/${P}`)));
  await assertFails(getDocs(collection(as("X"), "parties")));
  await assertFails(getDocs(collection(as("X"), `parties/${P}/dishes`)));
  await assertFails(getDocs(collection(as("X"), `parties/${P}/members`)));
});

test("чужак может прочитать только свою (даже отсутствующую) запись участника", async () => {
  await assertSucceeds(getDoc(doc(as("X"), `parties/${P}/members/X`)));
  await assertFails(getDoc(doc(as("X"), `parties/${P}/members/G`)));
});

test("участник читает блюда и участников", async () => {
  await assertSucceeds(getDocs(collection(as("G"), `parties/${P}/dishes`)));
  await assertSucceeds(getDocs(collection(as("G"), `parties/${P}/members`)));
});

test("вход гостем: можно как guest, нельзя как owner", async () => {
  await assertSucceeds(setDoc(doc(as("X"), `parties/${P}/members/X`), member("X", "Ксюша", "guest")));
  await assertFails(setDoc(doc(as("Y"), `parties/${P}/members/Y`), member("Y", "Юра", "owner")));
  await assertFails(setDoc(doc(as("Y"), `parties/${P}/members/Z`), member("Z", "Зина", "guest")));
});

test("забаненный не входит, кикнутый входит", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), `parties/${P}/bans/B`), { uid: "B", nickname: "Боря" });
  });
  await assertFails(setDoc(doc(as("B"), `parties/${P}/members/B`), member("B", "Боря", "guest")));
  await assertSucceeds(setDoc(doc(as("K"), `parties/${P}/members/K`), member("K", "Кир", "guest")));
});

test("гость не меняет роль и чужой профиль, но правит свой", async () => {
  await assertFails(updateDoc(doc(as("G"), `parties/${P}/members/G`), { role: "owner" }));
  await assertSucceeds(updateDoc(doc(as("G"), `parties/${P}/members/G`), { nickname: "Геннадий" }));
  await assertFails(updateDoc(doc(as("G"), `parties/${P}/members/O`), { nickname: "Взлом" }));
});

test("кик: владелец может, гость нет, себя владелец не кикает", async () => {
  await assertFails(deleteDoc(doc(as("G"), `parties/${P}/members/O`)));
  await assertFails(deleteDoc(doc(as("O"), `parties/${P}/members/O`)));
  await assertSucceeds(deleteDoc(doc(as("O"), `parties/${P}/members/G`)));
});

test("гость может выйти сам", async () => {
  await assertSucceeds(deleteDoc(doc(as("G"), `parties/${P}/members/G`)));
});

test("владелец удаляет пати вместе со своей записью одним batch", async () => {
  const db = as("O");
  const b = writeBatch(db);
  b.delete(doc(db, `parties/${P}/members/O`));
  b.delete(doc(db, `parties/${P}`));
  await assertSucceeds(b.commit());
});

test("чужие блюда: гость не трогает, автор и владелец правят и удаляют", async () => {
  await assertFails(updateDoc(doc(as("G"), `parties/${P}/dishes/d2`), { name: "Взлом" }));
  await assertFails(deleteDoc(doc(as("G"), `parties/${P}/dishes/d2`)));
  await assertSucceeds(updateDoc(doc(as("G"), `parties/${P}/dishes/d1`), { name: "Плов 2" }));
  await assertSucceeds(updateDoc(doc(as("O"), `parties/${P}/dishes/d1`), { name: "Плов 3" }));
  await assertSucceeds(deleteDoc(doc(as("O"), `parties/${P}/dishes/d1`)));
});

test("автор может удалить своё блюдо и после выхода из пати", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await deleteDoc(doc(ctx.firestore(), `parties/${P}/members/G`));
  });
  await assertSucceeds(deleteDoc(doc(as("G"), `parties/${P}/dishes/d1`)));
});

test("создание блюда: только от своего имени и в рамках лимитов", async () => {
  const ok = { name: "Суп", ownerId: "G", ingredients: ["вода"] };
  await assertSucceeds(setDoc(doc(as("G"), `parties/${P}/dishes/n1`), ok));
  await assertFails(setDoc(doc(as("G"), `parties/${P}/dishes/n2`), { ...ok, ownerId: "O" }));
  await assertFails(setDoc(doc(as("X"), `parties/${P}/dishes/n3`), { ...ok, ownerId: "X" }));
  await assertFails(setDoc(doc(as("G"), `parties/${P}/dishes/n4`), { ...ok, name: "" }));
  await assertFails(setDoc(doc(as("G"), `parties/${P}/dishes/n5`), { ...ok, ingredients: Array(61).fill("х") }));
  await assertSucceeds(setDoc(doc(as("G"), `parties/${P}/dishes/n6`), { ...ok, ingredients: Array(60).fill("х") }));
});

test("отметки «принесу»: только свои; владелец может удалить чужие", async () => {
  await assertSucceeds(setDoc(doc(as("G"), `parties/${P}/claims/G`), { items: ["лук"] }));
  await assertFails(setDoc(doc(as("G"), `parties/${P}/claims/O`), { items: ["лук"] }));
  await assertFails(setDoc(doc(as("X"), `parties/${P}/claims/X`), { items: ["лук"] }));
  await assertSucceeds(deleteDoc(doc(as("O"), `parties/${P}/claims/G`)));
});

test("баны: пишет владелец; читает владелец и сам забаненный", async () => {
  await assertSucceeds(setDoc(doc(as("O"), `parties/${P}/bans/B`), { uid: "B", nickname: "Боря" }));
  await assertFails(setDoc(doc(as("G"), `parties/${P}/bans/Z`), { uid: "Z", nickname: "Зина" }));
  await assertSucceeds(getDoc(doc(as("B"), `parties/${P}/bans/B`)));
  await assertFails(getDoc(doc(as("G"), `parties/${P}/bans/B`)));
  await assertSucceeds(getDoc(doc(as("O"), `parties/${P}/bans/B`)));
});

test("«мои пати»: хозяин пишет и удаляет, владелец пати чистит у кикнутого", async () => {
  await assertSucceeds(setDoc(doc(as("X"), `users/X/parties/${P}`), { name: "Новый год", role: "guest" }));
  await assertFails(setDoc(doc(as("X"), `users/G/parties/other`), { name: "Чужое", role: "guest" }));
  await assertFails(deleteDoc(doc(as("X"), `users/G/parties/${P}`)));
  await assertSucceeds(deleteDoc(doc(as("O"), `users/G/parties/${P}`)));
});

test("создание пати: владелец и запись владельца в одном batch", async () => {
  const db = as("X");
  const b = writeBatch(db);
  b.set(doc(db, "parties/new1"), { name: "Мой ДР", ownerId: "X" });
  b.set(doc(db, "parties/new1/members/X"), member("X", "Ксюша", "owner"));
  await assertSucceeds(b.commit());
  await assertFails(setDoc(doc(as("X"), "parties/new2"), { name: "Чужое", ownerId: "O" }));
  await assertFails(setDoc(doc(as("X"), "parties/new3"), { name: "", ownerId: "X" }));
});

test("править и удалять пати может только владелец", async () => {
  await assertFails(updateDoc(doc(as("G"), `parties/${P}`), { name: "Взлом" }));
  await assertSucceeds(updateDoc(doc(as("O"), `parties/${P}`), { name: "Новое имя" }));
  await assertFails(deleteDoc(doc(as("G"), `parties/${P}`)));
});

// ---------- администратор ----------

test("назначить администратора: только владелец, только поле role, только guest ⇄ admin", async () => {
  const g = doc(as("O"), `parties/${P}/members/G`);
  await assertSucceeds(updateDoc(g, { role: "admin" }));
  await assertSucceeds(updateDoc(g, { role: "guest" }));
  await assertFails(updateDoc(g, { role: "owner" }));
  await assertFails(updateDoc(g, { nickname: "Гоша" }));
  await assertFails(updateDoc(doc(as("O"), `parties/${P}/members/O`), { role: "admin" }));
  await assertSucceeds(updateDoc(doc(as("O"), `parties/${P}/members/A`), { role: "guest" }));
  // не владелец: ни гость, ни администратор, ни сам себе
  await assertFails(updateDoc(doc(as("A"), `parties/${P}/members/G`), { role: "admin" }));
  await assertFails(updateDoc(doc(as("G"), `parties/${P}/members/G`), { role: "admin" }));
  await assertFails(updateDoc(doc(as("A"), `parties/${P}/members/A`), { role: "owner" }));
  await assertFails(updateDoc(doc(as("A"), `parties/${P}/members/B`), { role: "guest" }));
  // свой профиль администратор правит, роль остаётся
  await assertSucceeds(updateDoc(doc(as("A"), `parties/${P}/members/A`), { nickname: "Аллочка" }));
});

test("администратором нельзя стать при вступлении по ссылке", async () => {
  await assertFails(setDoc(doc(as("X"), `parties/${P}/members/X`), member("X", "Ксюша", "admin")));
});

test("администратор правит и удаляет чужие блюда (в том числе организатора), но не меняет автора", async () => {
  await assertSucceeds(updateDoc(doc(as("A"), `parties/${P}/dishes/d1`), { name: "Плов с курицей" }));
  await assertSucceeds(updateDoc(doc(as("A"), `parties/${P}/dishes/d2`), { ingredients: ["огурец", "укроп"] }));
  await assertFails(updateDoc(doc(as("A"), `parties/${P}/dishes/d1`), { ownerId: "A" }));
  await assertSucceeds(deleteDoc(doc(as("A"), `parties/${P}/dishes/d2`)));
  await assertFails(updateDoc(doc(as("G"), `parties/${P}/dishes/d2`), { name: "Взлом" }));
});

test("администратор выгоняет обычного гостя целиком (блюда, отметки, «мои пати», запись) одним batch", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), `parties/${P}/claims/G`), { items: ["лук"] });
  });
  const db = as("A");
  const b = writeBatch(db);
  b.delete(doc(db, `parties/${P}/dishes/d1`));
  b.delete(doc(db, `parties/${P}/claims/G`));
  b.delete(doc(db, `users/G/parties/${P}`));
  b.delete(doc(db, `parties/${P}/members/G`));
  await assertSucceeds(b.commit());
});

test("администратор не выгоняет организатора и других администраторов, и не чистит у них «мои пати» и отметки", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, `users/B/parties/${P}`), { name: "Новый год", role: "admin" });
    await setDoc(doc(db, `parties/${P}/claims/B`), { items: ["лук"] });
    await setDoc(doc(db, `parties/${P}/claims/O`), { items: ["лук"] });
  });
  await assertFails(deleteDoc(doc(as("A"), `parties/${P}/members/O`)));
  await assertFails(deleteDoc(doc(as("A"), `parties/${P}/members/B`)));
  await assertFails(deleteDoc(doc(as("A"), `users/B/parties/${P}`)));
  await assertFails(deleteDoc(doc(as("A"), `parties/${P}/claims/B`)));
  await assertFails(deleteDoc(doc(as("A"), `parties/${P}/claims/O`)));
  // обычный гость и посторонний не выгоняют никого
  await assertFails(deleteDoc(doc(as("G"), `parties/${P}/members/B`)));
  await assertFails(deleteDoc(doc(as("X"), `parties/${P}/members/G`)));
});

test("администратор не банит, не видит и не снимает баны, не удаляет пати и сводку, не меняет пати", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, `parties/${P}/bans/Z`), { uid: "Z", nickname: "Зина" });
    await setDoc(doc(db, `parties/${P}/card/summary`), { name: "Новый год", owner: "Оля", people: 3, dishes: 2, dishNames: [], allergies: [], avoids: [] });
  });
  await assertFails(setDoc(doc(as("A"), `parties/${P}/bans/G`), { uid: "G", nickname: "Гена" }));
  await assertFails(getDoc(doc(as("A"), `parties/${P}/bans/Z`)));
  await assertFails(deleteDoc(doc(as("A"), `parties/${P}/bans/Z`)));
  await assertFails(deleteDoc(doc(as("A"), `parties/${P}/card/summary`)));
  await assertFails(deleteDoc(doc(as("A"), `parties/${P}`)));
  await assertFails(updateDoc(doc(as("A"), `parties/${P}`), { name: "Взлом" }));
});

test("администратор может выйти сам; в «мои пати» можно записать роль admin", async () => {
  await assertSucceeds(setDoc(doc(as("A"), `users/A/parties/${P}`), { name: "Новый год", role: "admin" }));
  await assertSucceeds(deleteDoc(doc(as("A"), `parties/${P}/members/A`)));
});

test("после выхода администратор больше не правит блюда", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await deleteDoc(doc(ctx.firestore(), `parties/${P}/members/A`));
  });
  await assertFails(updateDoc(doc(as("A"), `parties/${P}/dishes/d1`), { name: "Взлом" }));
  await assertFails(deleteDoc(doc(as("A"), `parties/${P}/dishes/d1`)));
});

