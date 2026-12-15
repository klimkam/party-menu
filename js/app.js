import { configured, auth } from "./firebase.js";
import { onAuthStateChanged } from "./vendor/firebase.js";
import { session } from "./session.js";
import { route, setGuard, start, rerender } from "./router.js";
import { loginView, setupView, loadingView, loadErrorView } from "./views/login.js";
import { partiesView } from "./views/parties.js";
import { profileView } from "./views/profile.js";
import { partyView } from "./views/party.js";
import { joinView } from "./views/join.js";
import { loadProfile } from "./store.js";

const root = document.getElementById("app");

route("/", partiesView);
route("/profile", profileView);
route("/party/:id", partyView);
route("/party/:id/:tab", partyView);
route("/join/:id", joinView);

setGuard(() => {
  if (!configured) return setupView;
  if (!session.ready) return loadingView;
  if (!session.user) return loginView;
  if (session.loadError) return loadErrorView;
  if (!session.profile) return profileView; // первичное заполнение; адрес остаётся прежним
  return null;
});

async function onUser(user) {
  session.user = user;
  session.profile = null;
  session.loadError = false;
  if (user) {
    try {
      session.profile = await loadProfile(user.uid);
    } catch (e) {
      console.warn(e);
      session.loadError = true;
    }
  }
  session.ready = true;
  rerender();
}

if (configured) {
  onAuthStateChanged(auth, (user) => {
    if (session.ready && (user && user.uid) === (session.user && session.user.uid)) return;
    onUser(user);
  });
}

let started = false;
start(root).then(() => (started = true));
