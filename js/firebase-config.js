// Публичный клиентский конфиг Firebase (это не секрет: доступ защищают firestore.rules).
// Замените значения на свои из Firebase Console → Project settings → Your apps → Web app.
export const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "party-menu-fc883",
  appId: "YOUR_APP_ID",
};

export function isConfigured() {
  return !Object.values(firebaseConfig).some((v) => String(v).startsWith("YOUR_"));
}
