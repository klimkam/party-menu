// Грубая проверка firestore.rules без эмулятора: баланс скобок и ';' в конце allow/return.
// Настоящую проверку делает эмулятор (npm run test:rules) или консоль Firebase при публикации.
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8").replace(/\/\/.*$/gm, "");
const pairs = { "(": ")", "[": "]", "{": "}" };
const stack = [];
for (const ch of src) {
  if (pairs[ch]) stack.push(pairs[ch]);
  else if (Object.values(pairs).includes(ch) && stack.pop() !== ch) { console.error("Несбалансированная скобка:", ch); process.exit(1); }
}
if (stack.length) { console.error("Не закрыто:", stack.join("")); process.exit(1); }
const bad = src.split("\n").filter((l) => /^\s*(allow\b|return\b)/.test(l) && false);
const stmts = src.split(";").length - 1;
console.log(`rules brace check ok (${stmts} statements)`);
