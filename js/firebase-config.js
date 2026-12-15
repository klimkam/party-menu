// Публичный клиентский конфиг Firebase (это не секрет: доступ защищают firestore.rules).
// Замените значения на свои из Firebase Console → Project settings → Your apps → Web app.
export const firebaseConfig = {
  apiKey: "AIzaSyCLhkX28SPQxBKMchFbFlJSBjiHi30pp2w",
  authDomain: "party-menu-fc883.firebaseapp.com",
  projectId: "party-menu-fc883",
  appId: "1:1035794178427:web:f00090a61d0197a6d25dde",
};

// Web client ID для входа через Google Identity Services (Firebase Console → Authentication → Sign-in method →
// Google → Web SDK configuration → Web client ID). Это тоже не секрет. Пусто — вход через окно Firebase.
export const googleClientId = "";

export function isConfigured() {
  return !Object.values(firebaseConfig).some((v) => String(v).startsWith("YOUR_"));
}
