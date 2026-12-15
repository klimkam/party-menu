import { configured, auth } from "./firebase.js";
import { onAuthStateChanged } from "./vendor/firebase.js";
import { session } from "./session.js";
import { route, setGuard, start, rerender } from "./router.js";
import { loginView, setupView, loadingView } from "./views/login.js";
import { partiesView } from "./views/parties.js";

const root = document.getElementById("app");

route("/", partiesView);

setGuard(() => {
  if (!configured) return setupView;
  if (!session.ready) return loadingView;
  if (!session.user) return loginView;
  return null;
});

if (configured) {
  onAuthStateChanged(auth, (user) => {
    const changed = (user && user.uid) !== (session.user && session.user.uid);
    session.user = user;
    session.ready = true;
    if (changed || !started) rerender();
  });
}

let started = false;
start(root).then(() => (started = true));
