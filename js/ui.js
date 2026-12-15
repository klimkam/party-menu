// Мелкие UI-помощники. Весь пользовательский текст попадает в DOM только как текстовые узлы.
import { icon } from "./icons.js";
import { normalize } from "./logic.js";

/** h("div", {class: "x", onclick: fn}, "текст", child, [ещё, дети]) */
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [key, val] of Object.entries(attrs || {})) {
    if (val === false || val === null || val === undefined) continue;
    if (key === "class") el.className = val;
    else if (key === "dataset") Object.assign(el.dataset, val);
    else if (key === "style" && typeof val === "object") Object.assign(el.style, val);
    else if (key.startsWith("on") && typeof val === "function") el.addEventListener(key.slice(2).toLowerCase(), val);
    else if (["value", "checked", "disabled", "selected"].includes(key)) el[key] = val;
    else el.setAttribute(key, val === true ? "" : val);
  }
  append(el, children);
  return el;
}

/** Добавляет детей в готовый элемент так же, как h(): пустые значения (null, false) пропускаются, а не превращаются в текст «null». */
export function add(el, ...children) {
  append(el, children);
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function toast(text) {
  const box = document.getElementById("toasts");
  const el = h("div", { class: "toast", role: "status" }, text);
  box.append(el);
  setTimeout(() => el.remove(), 3600);
}

/** Нижняя шторка поверх всего; закрывается тапом по фону, Esc и через close(). */
export function openSheet({ title, content, onClose }) {
  const sheet = h("div", { class: "sheet", role: "dialog", "aria-modal": "true", tabindex: "-1" },
    h("div", { class: "grab" }),
    title ? h("h2", {}, title) : null,
    content,
  );
  const overlay = h("div", { class: "sheet-overlay" }, sheet);
  let closed = false;
  const api = {
    close() {
      if (closed) return;
      closed = true;
      overlay.remove();
      document.removeEventListener("keydown", onKey);
      if (!document.querySelector(".sheet-overlay")) document.body.classList.remove("sheet-open");
      if (onClose) onClose();
    },
    el: sheet,
  };
  const onKey = (e) => {
    if (e.key === "Escape" && overlay === [...document.querySelectorAll(".sheet-overlay")].pop()) api.close();
  };
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) api.close();
  });
  document.addEventListener("keydown", onKey);
  document.body.append(overlay);
  document.body.classList.add("sheet-open");
  sheet.focus({ preventScroll: true });
  return api;
}

/** Подтверждение опасного действия: resolve(true) только по кнопке подтверждения. */
export function confirmDialog(text, confirmLabel) {
  return new Promise((resolve) => {
    let answer = false;
    const sheet = openSheet({
      content: h("div", {},
        h("p", {}, text),
        h("div", { class: "actions" },
          h("button", { class: "btn", type: "button", onclick: () => sheet.close() }, "Отмена"),
          h("button", { class: "btn danger", type: "button", onclick: () => ((answer = true), sheet.close()) }, confirmLabel),
        ),
      ),
      onClose: () => resolve(answer),
    });
  });
}

/**
 * Ввод списка чипами: Enter, запятая или точка с запятой добавляют, вставка списка делится на чипы.
 * Возвращает элемент с методами getValues() и commit() (дописать то, что набрано, но не добавлено).
 */
export function chipInput({ values = [], placeholder = "", label = "", onChange, maxItems = 60, maxLen = 60 }) {
  let items = [...values];
  const input = h("input", { class: "chip-input-field", type: "text", placeholder, "aria-label": label, enterkeyhint: "done", autocomplete: "off", maxlength: String(maxLen * 8) });
  const wrap = h("div", { class: "chip-input" }, input);

  const changed = () => onChange && onChange([...items]);
  function render() {
    for (const n of [...wrap.querySelectorAll(".chip-item")]) n.remove();
    items.forEach((text, i) => {
      const chip = h("span", { class: "chip-item" },
        h("span", {}, text),
        h("button", { type: "button", class: "chip-x", "aria-label": `Убрать «${text}»`, onclick: () => ((items = items.filter((_, j) => j !== i)), render(), changed()) }, icon("close")),
      );
      wrap.insertBefore(chip, input);
    });
  }
  function addFromText(text) {
    let added = false;
    for (const raw of String(text).split(/[,;\n]/)) {
      const t = raw.trim().slice(0, maxLen);
      const key = normalize(t);
      if (!key || items.length >= maxItems || items.some((x) => normalize(x) === key)) continue;
      items.push(t);
      added = true;
    }
    if (added) (render(), changed());
  }
  function commit() {
    if (input.value.trim()) addFromText(input.value);
    input.value = "";
  }
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === "," || e.key === ";") {
      e.preventDefault();
      commit();
    } else if (e.key === "Backspace" && !input.value && items.length) {
      items.pop();
      render();
      changed();
    }
  });
  input.addEventListener("input", () => {
    if (/[,;\n]/.test(input.value)) commit();
  });
  input.addEventListener("blur", commit);
  wrap.addEventListener("click", (e) => e.target === wrap && input.focus());
  wrap.getValues = () => (commit(), [...items]);
  wrap.commit = commit;
  render();
  return wrap;
}
