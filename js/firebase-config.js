// Публичный клиентский конфиг Firebase (это не секрет: доступ защищают firestore.rules).
// Замените значения на свои из Firebase Console → Project settings → Your apps → Web app.
export const firebaseConfig = {
  apiKey: "AIzaSyCLhkX28SPQxBKMchFbFlJSBjiHi30pp2w",
  authDomain: "party-menu-fc883.firebaseapp.com",
  projectId: "party-menu-fc883",
  appId: "1:1035794178427:web:f00090a61d0197a6d25dde",
};

export function isConfigured() {
  return !Object.values(firebaseConfig).some((v) => String(v).startsWith("YOUR_"));
}
