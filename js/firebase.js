// Инициализация Firebase. На localhost с ?emulator берётся демо-проект и подключаются эмуляторы.
import {
  initializeApp,
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  initializeFirestore,
  connectAuthEmulator,
  connectFirestoreEmulator,
} from "./vendor/firebase.js";
import { firebaseConfig, isConfigured } from "./firebase-config.js";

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

export async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  if (provider.setCustomParameters) provider.setCustomParameters({ prompt: "select_account" });
  const res = await signInWithPopup(auth, provider);
  return res.user;
}

export function logout() {
  return signOut(auth);
}
