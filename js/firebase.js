// Инициализация Firebase. На localhost с ?emulator берётся демо-проект и подключаются эмуляторы.
import {
  initializeApp,
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithCredential,
  signOut,
  initializeFirestore,
  connectAuthEmulator,
  connectFirestoreEmulator,
} from "./vendor/firebase.js";
import { firebaseConfig, isConfigured, googleClientId } from "./firebase-config.js";
import { loadGoogleIdentity, requestGoogleAccessToken } from "./google-identity.js";

export const useEmulator = location.hostname === "localhost" && new URLSearchParams(location.search).has("emulator");
export const configured = useEmulator || isConfigured();

export let auth = null;
export let db = null;

if (configured) {
  const cfg = useEmulator
    ? { apiKey: "demo", authDomain: "localhost", projectId: "demo-party-menu", appId: "demo" }
    : firebaseConfig;
  const app = initializeApp(cfg);
  auth = getAuth(app);
  db = initializeFirestore(app, { ignoreUndefinedProperties: true });
  if (useEmulator) {
    connectAuthEmulator(auth, "http://localhost:9099", { disableWarnings: true });
    connectFirestoreEmulator(db, "localhost", 8080);
  }
}

/** Заранее подгружает скрипт Google, чтобы окно входа открывалось сразу по нажатию. */
export function preloadGoogleSignIn() {
  if (googleClientId) loadGoogleIdentity().catch(() => {});
}

export async function signInWithGoogle() {
  if (googleClientId) {
    // Окно Firebase (*.firebaseapp.com) в Safari и других браузерах без стороннего хранилища не работает, поэтому
    // токен берём у Google напрямую. Если скрипт Google не загрузился (блокировщик), входим старым способом.
    let loaded = true;
    if (!window.google || !window.google.accounts || !window.google.accounts.oauth2) {
      loaded = await loadGoogleIdentity().then(() => true, () => false);
    }
    if (loaded) {
      const token = await requestGoogleAccessToken(googleClientId);
      const res = await signInWithCredential(auth, GoogleAuthProvider.credential(null, token));
      return res.user;
    }
  }
  const provider = new GoogleAuthProvider();
  if (provider.setCustomParameters) provider.setCustomParameters({ prompt: "select_account" });
  const res = await signInWithPopup(auth, provider);
  return res.user;
}

export function logout() {
  return signOut(auth);
}
