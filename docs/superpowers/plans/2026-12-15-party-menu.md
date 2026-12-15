# Меню для ивентов — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Мобильное веб-приложение на GitHub Pages: пати, блюда с ингредиентами, подсветка аллергенов и «не ем», общий список продуктов.

**Architecture:** Статический клиент на чистом JS (ES-модули, хеш-маршруты) и Firebase (Google-вход + Firestore). Вся логика сопоставления — чистые функции в `js/logic.js`; доступ к данным — в `js/store.js`; экраны — в `js/views/`. Права обеспечивают `firestore.rules`.

**Tech Stack:** JS ES modules, Firebase JS SDK (собран esbuild в один закоммиченный файл `js/vendor/firebase.js`), Node 22 `node:test`, Firebase emulators (auth + firestore, нужна Java — есть), `playwright-core` + `/usr/bin/google-chrome` для E2E.

**Spec:** `docs/superpowers/specs/2026-12-15-party-menu-design.md`

**Отклонение от спеки:** SDK не с CDN, а закоммиченным бандлом (CDN Google недоступен из среды разработки, и бандл убирает внешнюю зависимость). У сайта по-прежнему нет шага сборки; Task 1 правит спеку.

## Global Constraints

- Интерфейс только на русском; mobile-first (основной размер 390×844), на десктопе колонка ≤ 480px по центру.
- Чистый JS (ES-модули), без фреймворков и без сборки сайта; Pages из ветки `main`, корень репозитория; хеш-маршруты `#/…`.
- Firebase Auth (только Google) + Firestore; из Google-аккаунта берём только `uid`.
- Права только через `firestore.rules` (интерфейс лишь скрывает кнопки). Репозиторий публичный.
- Приглашение: `<origin+path>#/join/<partyId>`; письмо только через `mailto:`; также «Поделиться» (Web Share) и «Копировать ссылку».
- Профиль (ник, аллергии, «не ем») хранится вне пати; копия профиля лежит в `parties/{pid}/members/{uid}` и обновляется при правке профиля во всех пати пользователя.
- Сопоставление: нормализация (регистр, `ё`→`е`, пробелы); слова 4+ букв сравниваются по основе (6+ букв — без последних 2, 4–5 — без последней), слова ≤3 букв — только точно.
- Вкладка «Продукты» видна всем участникам; печать и сохранение (.txt) — только организатору.
- Организатор не выходит из пати, а удаляет её. Ник не обязан быть уникальным.
- Лимиты (решение плана): ник ≤ 30; название пати и блюда ≤ 80; ингредиент/аллерген ≤ 60 символов; ≤ 60 ингредиентов в блюде; ≤ 40 аллергенов и ≤ 40 «не ем».
- Весь пользовательский текст в DOM — только через `textContent`/`createTextNode`, никогда `innerHTML`.

## Review Focus

1. Организатор (или уже участник) открывает ссылку-приглашение: роль не должна меняться на гостя, запись не дублируется.
2. Кикнутый может вернуться по ссылке, забаненный — нет, и видит понятное сообщение; у кикнутого при открытой сессии экран не зависает, а возвращает в «Мои пати» с сообщением.
3. Названия, ники, аллергены с `<script>`, `&`, кавычками и эмодзи отображаются как обычный текст.
4. Варианты записи одного ингредиента (`ЛУК`, `лук `, `Лук`, `ёлка/елка`) дают один пункт в «Продуктах» и одинаковые флаги.
5. Аллерген, добавленный в профиль после вступления, сразу подсвечивает уже добавленные блюда; удалённый — снимает подсветку.

---

## Структура файлов

| Файл | Назначение |
|---|---|
| `index.html`, `css/app.css`, `fonts/` | оболочка, дизайн-токены и компоненты, локальные шрифты (cyrillic) |
| `js/firebase-config.js` | публичный конфиг Firebase (пока заглушка) |
| `js/vendor/firebase.js` | бандл SDK (генерируется `scripts/build-vendor.mjs`) |
| `js/firebase.js` | инициализация `auth`, `db`, подключение эмуляторов только на localhost с `?emulator` |
| `js/logic.js` | чистые функции (нормализация, сопоставление, объединение, текст списка) |
| `js/store.js` | все операции с Firestore |
| `js/ui.js` | `h()`, `toast()`, `openSheet()`, `confirmDialog()`, чипы-ввод |
| `js/router.js`, `js/app.js` | маршруты, состояние сессии, загрузка |
| `js/views/{login,parties,profile,party,menu,guests,shop}.js` | экраны |
| `firestore.rules`, `firebase.json` | правила и эмуляторы |
| `tests/logic.test.mjs`, `tests/rules.test.mjs`, `tests/e2e/*.mjs` | тесты |
| `README.md` | инструкция по Firebase и Pages |

Типы: `Profile = {nickname, allergies: string[], avoids: string[]}`; `Member = Profile & {uid, role: 'owner'|'guest'}`; `Dish = {id, name, ownerId, ingredients: string[]}`; `Hit = {uid, nickname, term}`.

---

### Task 1: Каркас и инструменты

**Files:** Create `package.json`, `.gitignore`, `firebase.json`, `scripts/build-vendor.mjs`, `scripts/vendor-entry.js`, `js/vendor/firebase.js` (generated), `js/firebase-config.js`; Modify спека.

**Interfaces — Produces:** `js/vendor/firebase.js` экспортирует из `firebase/app`: `initializeApp`; из `firebase/auth`: `getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut, connectAuthEmulator`; из `firebase/firestore`: `initializeFirestore, connectFirestoreEmulator, doc, collection, getDoc, getDocs, setDoc, updateDoc, deleteDoc, onSnapshot, writeBatch, query, where, orderBy, serverTimestamp, deleteField`. `js/firebase-config.js` экспортирует `firebaseConfig` (значения-заглушки `"YOUR_…"`) и `isConfigured(): boolean`. npm-скрипты: `build:vendor`, `test:logic`, `test:rules`, `test:e2e`.

- [ ] **Step 1:** `package.json` (`"type":"module"`; devDependencies: `firebase`, `esbuild`, `firebase-tools`, `@firebase/rules-unit-testing`, `playwright-core`, `@fontsource-variable/*` для выбранных шрифтов); `.gitignore` (`node_modules`, `*-debug.log`, `.firebase`); `firebase.json` (эмуляторы auth 9099 и firestore 8080, `firestore.rules`, `singleProjectMode`). `npm install`.
- [ ] **Step 2:** `scripts/build-vendor.mjs`: esbuild бандлит `vendor-entry.js` (реэкспорты выше) в ESM `js/vendor/firebase.js`, minify, `platform: browser`; копирует woff2 cyrillic+latin выбранного шрифта в `fonts/`.
- [ ] **Step 3: Verify** `npm run build:vendor` → файл существует, `grep -c "signInWithPopup" js/vendor/firebase.js` ≥ 1.
- [ ] **Step 4: Verify эмулятор** `npx firebase emulators:exec --only firestore --project demo-party-menu "echo emulator-ok"` печатает `emulator-ok`. Если jar не скачивается — записать это в README как ограничение проверки и в Task 3 пометить тесты правил как непрогнанные.
- [ ] **Step 5:** В спеке заменить «SDK с CDN» на «SDK закоммиченным бандлом (esbuild)», обновить пункт «Стек». Commit `Scaffold tooling and vendored Firebase SDK`.

---

### Task 2: Чистая логика (`js/logic.js`)

**Files:** Create `js/logic.js`, `tests/logic.test.mjs`.

**Interfaces — Produces:**
- `normalize(s: string): string` — нижний регистр, `ё→е`, схлопнуть пробелы, trim.
- `parseTerms(text: string): string[]` — делит по `,` `;` перевод строки, trim, пустые убирает, дубли по `normalize` убирает (остаётся первый).
- `termMatches(ingredient: string, term: string): boolean` — слова = `normalize(s).split(/[^\p{L}\p{N}]+/u)` без пустых; пара слов совпадает по правилу основ из Global Constraints (`a.startsWith(stem(b)) || b.startsWith(stem(a))`, если оба ≥4 букв; иначе `a === b`); `termMatches` истинно, если все слова одной строки совпали с каким-то словом другой (в любом направлении); пустое — `false`.
- `flagIngredient(ingredient: string, members: Member[]): {allergic: Hit[], avoiding: Hit[]}` — человек с одним термином и в аллергиях, и в «не ем» попадает только в `allergic`.
- `mergeIngredients(dishes: Dish[]): {key: string, name: string, dishes: {id, name}[]}[]` — ключ `normalize`, имя — первое встреченное (trim), блюдо в пункте один раз, сортировка `name.localeCompare(…, 'ru')`.
- `shoppingListText(partyName: string, merged, claims: Record<uid, string[]>, members: Member[]): string`.

- [ ] **Step 1: Failing tests** (`node:test`), точные проверки: `normalize('  Ёж  ЕЛКА ') === 'еж елка'`; `parseTerms('Арахис, молоко;  ЯЙЦА\nарахис')` → `['Арахис','молоко','ЯЙЦА']`; `termMatches` истинно для `('арахисовая паста','арахис')`, `('Молока','молоко')`, `('Яйца','яйцо')`, `('грецкие орехи','орехи')`, `('орехи','грецкие орехи')`, `('Сыр','сыр')`; ложно для `('подсолнечное масло','сливочное масло')`, `('сырок','сыр')`, `('','арахис')`, `('арахис','')`; `flagIngredient('арахисовая паста', [A{allergies:['арахис']}, B{avoids:['арахис']}, C{allergies:['арахис'],avoids:['арахис']}])` → allergic = A,C; avoiding = B с `term:'арахис'`; `mergeIngredients` на `'Лук'`,`'лук '`,`'ЛУК'` в двух блюдах → один пункт `key:'лук'`, `name:'Лук'`, 2 блюда, а `'лук'` дважды в одном блюде считается один раз; ингредиент `<b>x</b>` остаётся строкой без изменений; `shoppingListText('Новый год', merged, claims, members)` → строки вида `Продукты — Новый год`, пустая строка, затем `[ ] Лук — Плов, Салат (принесёт: Аня, Боря)` (скобки только если кто-то взял), в порядке сортировки.
- [ ] **Step 2:** `npm run test:logic` → FAIL (модуля нет).
- [ ] **Step 3:** Реализовать `js/logic.js`.
- [ ] **Step 4:** `npm run test:logic` → PASS. Commit `Add pure matching and merge logic`.

---

### Task 3: Правила Firestore (`firestore.rules`)

**Files:** Create `firestore.rules`, `tests/rules.test.mjs`.

**Interfaces — Produces:** схема данных из спеки: `users/{uid}`, `users/{uid}/parties/{pid} {name, role}`, `parties/{pid} {name, ownerId}`, `…/members/{uid} {uid, nickname, allergies, avoids, role}`, `…/dishes/{id} {name, ownerId, ingredients}`, `…/claims/{uid} {keys: string[]}`, `…/bans/{uid} {uid, nickname}`.

Правила: `get` документа пати — любой вошедший (id — секрет), `list` пати запрещён; чтение members/dishes/claims — только участники; чтение bans — владелец пати или сам забаненный; `members` create: `uid == auth.uid`, не забанен, и либо `role=='guest'` (документа ещё нет), либо `role=='owner'` когда `party.ownerId == auth.uid`; update — только свой документ, `role` не меняется; delete — сам участник (кроме владельца) или владелец (кроме себя); `dishes` create — участник с `ownerId==auth.uid`; update/delete — автор блюда или владелец пати (удаление без проверки членства, чтобы уходящий участник мог убрать свои блюда в том же batch), `ownerId` не меняется; `claims/{uid}` — писать только свой (и владелец может удалить); `users/{uid}` — только владелец записи; `users/{uid}/parties/{pid}` — запись владелец записи, удалять может ещё владелец пати; `parties/{pid}` update/delete — только владелец; лимиты из Global Constraints.

- [ ] **Step 1: Failing tests** (`@firebase/rules-unit-testing`, проект `demo-party-menu`), по одному тесту `assertSucceeds/assertFails` на каждое утверждение: аноним ничего не читает; чужой `users/{uid}` не читается; не-участник не читает блюда, но `get` пати может, а `list` нет; вход гостем успешен, второй `create` своей записи с `role:'owner'` — нет; создать запись `role:'owner'` в чужой пати — нет; забаненный не входит; гость не может менять `role`, кикать, трогать чужое блюдо, писать чужие `claims`; владелец правит/удаляет любое блюдо, кикает гостя, не может кикнуть себя, банит (`bans`), удаляет `users/{kicked}/parties/{pid}`; блюдо с 61 ингредиентом, ник из 31 символа, пустой ник — отклоняются.
- [ ] **Step 2:** `npm run test:rules` → FAIL.
- [ ] **Step 3:** Реализовать `firestore.rules` (хелперы `signedIn()`, `isMember(pid)`, `isPartyOwner(pid)`, `isBanned(pid)`; в тестах владелец пати создаётся через `withSecurityRulesDisabled`).
- [ ] **Step 4:** `npm run test:rules` → PASS. Commit `Add Firestore security rules with tests`.

---

### Task 4: Оболочка, вход, дизайн-система

**Files:** Create `index.html`, `css/app.css`, `js/firebase.js`, `js/ui.js`, `js/router.js`, `js/app.js`, `js/views/login.js`, `tests/e2e/helpers.mjs`, `tests/e2e/run.mjs`, `tests/e2e/auth.mjs`.

**Interfaces — Produces:**
- `js/firebase.js`: `auth`, `db`, `signInWithGoogle(): Promise<User>`, `logout(): Promise<void>`; с `?emulator` на `localhost` берёт конфиг `demo-party-menu` и подключает эмуляторы.
- `js/ui.js`: `h(tag, attrs?, ...children): HTMLElement` (атрибуты `class`, `onclick` и т. п., дети — строки как текст); `toast(text: string): void`; `openSheet({title, content: HTMLElement}): {close(): void}` (нижняя шторка поверх body); `confirmDialog(text: string, confirmLabel: string): Promise<boolean>`; `chipInput({values, placeholder, onChange}): HTMLElement` (Enter/запятая добавляет, ✕ убирает, лимиты из Global Constraints).
- `js/router.js`: `route(pattern: string, view: View)`, `navigate(hash: string)`, `start()`; `View = (root: HTMLElement, params: Record<string,string>) => (() => void) | void` — возвращённая функция вызывается при уходе с экрана. Шаблоны: `/`, `/profile`, `/party/:id`, `/party/:id/:tab`, `/join/:id`.
- `js/app.js`: `session: {user: User|null, profile: Profile|null}`; незалогиненный видит login и после входа попадает на запрошенный хеш; если `!isConfigured()` — экран «Firebase не настроен» со ссылкой на README (без обращений к Firebase).
- Тест-хелпер: `signIn(page, name): Promise<void>` проходит popup эмулятора («Add new account» → «Auto-generate user information» → «Sign in»); `newUser(browser, base, name): Promise<Page>` (мобильный контекст 390×844, `?emulator`).

- [ ] **Step 1:** Перед версткой вызвать навык `anthropic-skills:frontend-design`, выбрать направление (тёплая «вечеринка», уверенная типографика, не шаблонные карточки), записать токены (цвета, радиусы, тени, шрифты) в начало `css/app.css`; обязательны состояния: красный и жёлтый флаги ингредиентов, нижняя навигация, шторки, `env(safe-area-inset-*)`, цели касания ≥ 44px.
- [ ] **Step 2: Failing E2E** `tests/e2e/auth.mjs`: незалогиненный видит кнопку «Войти через Google»; после входа виден пустой список «Мои пати» (пока заглушка) и кнопка выхода возвращает на login; с заглушечным конфигом без `?emulator` виден «Firebase не настроен». `npm run test:e2e` → FAIL.
- [ ] **Step 3:** Реализовать файлы выше; `run.mjs` поднимает статический сервер (node `http`, корень репозитория), запускает Chrome из `/usr/bin/google-chrome` через `playwright-core` и выполняет все `tests/e2e/*.mjs` (каждый экспортирует `run({browser, base})`).
- [ ] **Step 4:** `npm run test:e2e` → PASS; скриншот login и пустого списка проверить глазами. Commit `Add app shell, design system and Google login`.

---

### Task 5: Профиль

**Files:** Create `js/store.js`, `js/views/profile.js`, `tests/e2e/profile.mjs`.

**Interfaces — Produces (`js/store.js`):** `loadProfile(uid): Promise<Profile|null>`; `saveProfile(uid, profile: Profile): Promise<void>` — пишет `users/{uid}` и обновляет `profile`-поля в `parties/{pid}/members/{uid}` для каждой записи из `users/{uid}/parties` (одним `writeBatch`). Консумирует `parseTerms`, `chipInput`.

Поведение: пока ника нет, `app.js` отправляет на `/profile` (кроме `/join/:id`, куда пользователь вернётся после сохранения); ник — обязательное непустое поле после `trim`, ≤ 30; аллергии и «не ем» — чипы с подсказкой «можно несколько форм: рис, рисовый»; кнопка «Выйти из аккаунта».

- [ ] **Step 1: Failing E2E:** новый пользователь после входа попадает на профиль; пустой/пробельный ник не сохраняется (виден текст ошибки); после сохранения ник `Аня <b>` показывается как текст в шапке «Мои пати»; перезагрузка страницы сохраняет аллергии и «не ем».
- [ ] **Step 2:** `npm run test:e2e` → FAIL. **Step 3:** Реализовать. **Step 4:** PASS. Commit `Add profile with allergies and avoided foods`.

---

### Task 6: Мои пати, создание, вступление, приглашение, выход

**Files:** Create `js/views/parties.js`, `js/views/party.js` (оболочка: шапка, нижние вкладки «Меню / Гости / Продукты», кнопка «Пригласить», подписки; вкладки пока заглушки), `tests/e2e/parties.mjs`; Modify `js/store.js`, `js/app.js`.

**Interfaces — Produces (`js/store.js`):**
- `watchMyParties(uid, cb: (list: {id, name, role}[]) => void): () => void` — слушает `users/{uid}/parties`; записи, для которых пати или членство исчезли, удаляет из списка пользователя (и сообщает через `cb` флаг в элементе `removed: true` для тоста «Вас удалили из пати»).
- `createParty(user, profile, name): Promise<string>` — одним batch: `parties/{id}`, `members/{uid}` с `role:'owner'`, `users/{uid}/parties/{id}`.
- `getPartyName(pid): Promise<string|null>`.
- `joinParty(user, profile, pid): Promise<'joined'|'already'|'banned'|'missing'>` — сначала читает собственную запись члена (если есть — `'already'`, ничего не пишет), читает бан, затем создаёт запись `guest` и `users/{uid}/parties/{pid}`.
- `leaveParty(uid, pid): Promise<void>` (гость; тем же batch удаляет его `claims/{uid}` и блюда с `ownerId == uid`); `deleteParty(pid): Promise<void>` (владелец: удаляет members, dishes, claims, bans, `users/{m}/parties/{pid}` каждого участника и саму пати).
- `inviteUrl(pid): string`; в `js/views/party.js` — шторка приглашения: «Копировать ссылку», «Поделиться» (если есть `navigator.share`), «Письмом» (`mailto:?subject=…&body=…` с `encodeURIComponent`).
- Экран `/join/:id`: показывает название пати и кнопку «Присоединиться»; результат `'banned'` → «Организатор закрыл вам доступ», `'missing'` → «Пати не найдена».

- [ ] **Step 1: Failing E2E** (два пользователя): Аня создаёт пати `Новый год <i>`, видит его в списке как текст, открывает шторку приглашения и берёт ссылку из «Копировать» (читаем из `data-` атрибута поля ссылки); Боря (разлогинен) открывает ссылку → login → после входа и ника видит экран присоединения, нажимает → попадает в пати, пати в его списке; Аня открывает **свою** ссылку — остаётся `owner` и в гостях одна запись (Review Focus 1); Боря выходит — пати пропала из его списка; Аня удаляет пати — у неё пропала; у Бори, пока он был внутри, экран уходит в «Мои пати» с тостом (Review Focus 2).
- [ ] **Step 2:** FAIL. **Step 3:** Реализовать (владельцу вместо «Выйти» показывать «Удалить пати» с `confirmDialog`). **Step 4:** PASS. Commit `Add parties, invitations, join and leave`.

---

### Task 7: Вкладка «Меню»

**Files:** Create `js/views/menu.js`, `tests/e2e/menu.mjs`; Modify `js/store.js`, `js/views/party.js`.

**Interfaces — Produces:** `watchParty(pid, h: {onParty, onMembers, onDishes, onClaims, onDenied}): () => void` (общая подписка, `onDenied` — при `permission-denied`/удалении членства); `saveDish(pid, user, dish: {id?: string, name, ingredients: string[]}): Promise<string>`; `deleteDish(pid, id): Promise<void>`. `renderMenu(root, ctx)` где `ctx = {pid, me: {uid, nickname}, isOwner, party, members: Member[], dishes: Dish[], claims}`; шторки — на `document.body`, чтобы перерисовка не сбрасывала открытую форму. Потребляет `flagIngredient`, `chipInput`.

Поведение: блюда сгруппированы по авторам (мои сверху), кнопка «Добавить блюдо» открывает шторку «название + ингредиенты чипами» (вставка списка через запятую разбивается на чипы, дубли внутри блюда схлопываются); изменить и удалить доступны автору и владельцу; чип красный, если есть `allergic`, иначе жёлтый, если `avoiding`; тап по цветному чипу открывает шторку «Аллергия у: …» / «Не едят: …» с никами и совпавшим термином; в карточке блюда счётчик проблем.

- [ ] **Step 1: Failing E2E** (Аня — владелец, Боря — гость с аллергией `арахис`, Вера — «не ем» `кинза`): Боря добавляет блюдо `Паста` с `Арахисовая паста, КИНЗА`; у Ани чип арахиса красный, тап показывает `Боря`; чип кинзы жёлтый, показывает `Вера`; Вера не видит кнопок изменить/удалить на блюде Бори; Аня удаляет блюдо Бори; блюдо с названием `<img src=x onerror=alert(1)>` отображается текстом (Review Focus 3); Боря добавляет аллерген `молоко` в профиле — чип `Молока` в уже существующем блюде у Ани становится красным без перезагрузки, после удаления — снова обычный (Review Focus 5).
- [ ] **Step 2:** FAIL. **Step 3:** Реализовать. **Step 4:** PASS. Commit `Add menu tab with allergen and avoided-food highlighting`.

---

### Task 8: Вкладка «Гости»

**Files:** Create `js/views/guests.js`, `tests/e2e/guests.mjs`; Modify `js/store.js`, `js/views/party.js`.

**Interfaces — Produces:** `kickMember(pid, uid): Promise<void>` (batch: `members/{uid}`, `claims/{uid}`, все блюда с `ownerId == uid`, `users/{uid}/parties/{pid}`); `banMember(pid, member: Member): Promise<void>` (то же + `bans/{uid}`); `unbanMember(pid, uid): Promise<void>`; `watchBans(pid, cb: (list: {uid, nickname}[]) => void): () => void` (только владелец). `renderGuests(root, ctx)`: список участников с ролью, аллергиями и «не ем»; у владельца на гостях «Выгнать» и «Забанить» (оба с `confirmDialog`); внизу владельца раздел «Забаненные» с «Разбанить».

- [ ] **Step 1: Failing E2E:** Аня видит Борю с его аллергиями; гость не видит кнопок управления; Аня выгоняет Борю — Боря (открытый экран) попадает в «Мои пати» с тостом, его блюда и отметки «принесу» исчезают вместе с ним (решение плана: у ушедшего участника ничего не остаётся); Боря возвращается по ссылке (Review Focus 2); Аня банит Борю — по ссылке он видит «Организатор закрыл вам доступ»; Аня разбанивает — Боря входит.
- [ ] **Step 2:** FAIL. **Step 3:** Реализовать. **Step 4:** PASS. Commit `Add guests tab with kick, ban and unban`.

---

### Task 9: Вкладка «Продукты»

**Files:** Create `js/views/shop.js`, `tests/e2e/shop.mjs`; Modify `js/store.js`, `js/views/party.js`, `css/app.css` (блок `@media print`).

**Interfaces — Produces:** `setClaim(pid, uid, key: string, on: boolean): Promise<void>` (читает `claims/{uid}.keys`, добавляет/убирает ключ, `setDoc`). `renderShop(root, ctx)`: список из `mergeIngredients(ctx.dishes)`; на пункте — название, число блюд, галочка «принесу я» (своя), ники тех, кто принесёт; тап по названию — шторка «Участвует в: …» с блюдами и авторами; у владельца кнопки «Печать» (`window.print()`, при печати видны только заголовок и список) и «Сохранить» (скачивает `shoppingListText(…)` как `Продукты - <название>.txt`, Blob + `a[download]`, имя файла без символов вне букв/цифр/пробела/`._-`). Потребляет `mergeIngredients`, `shoppingListText`.

- [ ] **Step 1: Failing E2E:** `Лук` из блюда Ани и `лук ` из блюда Бори — один пункт «2 блюда» (Review Focus 4); тап показывает оба блюда с авторами; Боря ставит галочку — у Ани рядом с луком виден `Боря`; Боря снимает — исчезает; у гостя нет кнопок печати и сохранения, у Ани есть; «Сохранить» скачивает файл, содержимое которого равно ожидаемому тексту.
- [ ] **Step 2:** FAIL. **Step 3:** Реализовать. **Step 4:** PASS. Commit `Add shopping list tab with claims, print and export`.

---

### Task 10: README, полный прогон, развёртывание

**Files:** Create `README.md`; Modify `js/firebase-config.js` (остаётся заглушкой).

- [ ] **Step 1:** `README.md` на русском: что за приложение; шаги Firebase (создать проект → Web app → вставить конфиг в `js/firebase-config.js` → Authentication: включить Google → Firestore: создать базу → вкладка Rules: вставить `firestore.rules` → Authentication → Settings → Authorized domains: добавить `klimkam.github.io`); шаги Pages (Settings → Pages → Deploy from branch `main` / root); адрес `https://klimkam.github.io/party-menu/`; оговорки (письмо через почтовое приложение; сопоставление слов эвристическое; на iPhone нужно разрешить всплывающие окна для входа).
- [ ] **Step 2: Full run:** `npm run test:logic && npm run test:rules && npm run test:e2e` — всё PASS; мобильные скриншоты всех экранов проверить глазами (login, список, профиль, меню с флагами, шторка у чипа, гости, продукты).
- [ ] **Step 3:** Commit, `git push origin main`; открыть Settings → Pages: включить через встроенный браузер, если там выполнен вход в GitHub, иначе сообщить пользователю шаг.
- [ ] **Step 4:** Открыть `https://klimkam.github.io/party-menu/` (после включения Pages), убедиться, что страница отдаётся и показывает экран «Firebase не настроен» до вставки конфига.
