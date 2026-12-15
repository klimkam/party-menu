// Вход через Google Identity Services без окна и iframe Firebase.
// Safari, Firefox и новый Chrome блокируют сторонее хранилище, и вход Firebase через окно на *.firebaseapp.com
// у сайта на github.io падает с «missing initial state». Здесь Google возвращает токен прямо в страницу,
// а Firebase принимает его через signInWithCredential (вариант 5 из «redirect best practices» Firebase).
const SRC = "https://accounts.google.com/gsi/client";
let loading = null;

const ready = () => Boolean(window.google && window.google.accounts && window.google.accounts.oauth2);

function authError(code, message) {
  return Object.assign(new Error(message || code), { code });
}

/** Подгружает скрипт Google; отклоняется, если он не загрузился (блокировщик, нет сети). */
export function loadGoogleIdentity() {
  if (ready()) return Promise.resolve();
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = SRC;
      script.async = true;
      script.onload = () => (ready() ? resolve() : reject(authError("auth/network-request-failed", "gsi not ready")));
      script.onerror = () => reject(authError("auth/network-request-failed", "gsi failed to load"));
      document.head.append(script);
    }).catch((e) => {
      loading = null;
      throw e;
    });
  }
  return loading;
}

/**
 * Открывает окно Google и возвращает access_token. Вызывать прямо из обработчика нажатия, и только после
 * loadGoogleIdentity(): иначе Safari заблокирует окно, потому что нажатие уже «забыто».
 */
export function requestGoogleAccessToken(clientId) {
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: "openid email profile",
      prompt: "select_account",
      callback: (resp) => (resp && resp.access_token ? resolve(resp.access_token) : reject(authError("auth/internal-error", (resp && resp.error) || "no token"))),
      error_callback: (err) =>
        reject(authError(err && err.type === "popup_failed_to_open" ? "auth/popup-blocked" : "auth/popup-closed-by-user", err && err.type)),
    });
    client.requestAccessToken();
  });
}
