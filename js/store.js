// Saving sessions. Uses Firebase when js/config.js is filled in and someone is signed in,
// otherwise keeps them in this browser. Both sides offer the same functions.
import { firebaseConfig } from "./config.js";

const SDK = "https://www.gstatic.com/firebasejs/13.5.1";
const KEY = "smart-yoga-mat.sessions";
export const configured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

let memory = [], fb = null, stopWatching = null;
let state = { user: null, sessions: [], cloud: false, ready: false, error: "" };
const listeners = new Set();
const set = (patch) => { state = { ...state, ...patch }; listeners.forEach((fn) => fn(state)); };
export const subscribe = (fn) => { listeners.add(fn); fn(state); return () => listeners.delete(fn); };

const readLocal = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return memory; } };
const writeLocal = (list) => {
  memory = list;
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* private window: lasts until the tab closes */ }
  if (!state.user) set({ sessions: list });
};
// Sessions from the first version of this app: { time, pose: "Tadasana", seconds, imbalance }
const OLD_POSES = { Tadasana: "mountain", Vrikshasana: "tree", "Warrior II": "warrior" };
export const fromOld = (d) => OLD_POSES[d?.pose] && d.time && d.seconds > 0
  ? { pose: OLD_POSES[d.pose], side: null, source: "simulated", at: d.time, seconds: d.seconds, imbalance: d.imbalance, old: true } : null;
function importOldLocal() {
  try {
    if (localStorage.getItem(KEY + ".imported")) return;
    const old = (JSON.parse(localStorage.getItem("sessions")) || []).map(fromOld).filter(Boolean);
    if (old.length) writeLocal(newest([...old.map((s) => ({ id: "old-" + s.at, ...s })), ...readLocal()]));
    localStorage.setItem(KEY + ".imported", "1");
  } catch { /* nothing to import */ }
}
const newest = (list) => [...list].sort((a, b) => b.at - a.at);

export async function init() {
  importOldLocal();
  set({ sessions: newest(readLocal()) });
  if (!configured) return set({ ready: true });
  try {
    const [app, auth, db] = await Promise.all([
      import(`${SDK}/firebase-app.js`), import(`${SDK}/firebase-auth.js`), import(`${SDK}/firebase-firestore.js`)]);
    const a = app.initializeApp(firebaseConfig);
    fb = { ...auth, ...db, auth: auth.getAuth(a), db: db.getFirestore(a) };
    globalThis.__matFirebase?.(fb);     // lets tests point at the Firebase emulator
    fb.onAuthStateChanged(fb.auth, (user) => {
      stopWatching?.(); stopWatching = null;
      if (!user) return set({ user: null, cloud: false, ready: true, sessions: newest(readLocal()) });
      set({ user: { id: user.uid, name: user.displayName || user.email }, cloud: true, ready: true, sessions: [], error: "" });
      const lists = { at: [], time: [] }, stops = [];   // "time" is the field the first version used
      for (const field of ["at", "time"]) stops.push(fb.onSnapshot(
        fb.query(sessionsRef(), fb.orderBy(field, "desc"), fb.limit(300)),
        (snap) => {
          lists[field] = snap.docs.map((d) => { const v = field === "at" ? d.data() : fromOld(d.data()); return v && { id: d.id, ...v }; }).filter(Boolean);
          set({ sessions: newest([...lists.at, ...lists.time]), error: "" });
        },
        (e) => set({ error: explain(e) })));
      stopWatching = () => stops.forEach((stop) => stop());
    });
  } catch (e) {
    fb = null;
    set({ ready: true, error: "Firebase did not load. Sessions are being saved in this browser for now." });
  }
}

const sessionsRef = () => fb.collection(fb.db, "users", state.user.id, "sessions");
const withTimeout = (p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no({ code: "timeout" }), 10000))]);

export async function save(session) {
  const record = { at: Date.now(), ...session };
  if (state.user) return withTimeout(fb.addDoc(sessionsRef(), record));
  writeLocal(newest([{ id: crypto.randomUUID?.() || String(Math.random()), ...record }, ...readLocal()]));
}
export async function saveMany(list) {
  if (!state.user) return writeLocal(newest([...list.map((s) => ({ id: String(Math.random()), ...s })), ...readLocal()]));
  const batch = fb.writeBatch(fb.db);
  list.forEach((s) => batch.set(fb.doc(sessionsRef()), s));
  return withTimeout(batch.commit());
}
export async function remove(ids) {
  if (!state.user) return writeLocal(readLocal().filter((s) => !ids.includes(s.id)));
  const batch = fb.writeBatch(fb.db);
  ids.forEach((id) => batch.delete(fb.doc(sessionsRef(), id)));
  return withTimeout(batch.commit());
}

export const canSignIn = () => Boolean(fb);
export const signInGoogle = () => fb.signInWithPopup(fb.auth, new fb.GoogleAuthProvider());
export const signInEmail = (email, pass) => fb.signInWithEmailAndPassword(fb.auth, email, pass);
export const register = (email, pass) => fb.createUserWithEmailAndPassword(fb.auth, email, pass);
export const signOut = () => fb.signOut(fb.auth);

export function explain(e) {
  return ({
    "auth/invalid-credential": "That email and password do not match an account.",
    "auth/email-already-in-use": "That email already has an account. Sign in instead.",
    "auth/weak-password": "Use at least 6 characters for the password.",
    "auth/invalid-email": "Check the email address.",
    "auth/popup-closed-by-user": "The Google window was closed before you finished.",
    "auth/popup-blocked": "The browser blocked the Google window. Allow pop-ups and try again.",
    "auth/unauthorized-domain": "This web address is not allowed yet. Add it in Firebase > Authentication > Settings > Authorized domains.",
    "auth/operation-not-allowed": "This sign-in method is off. Turn it on in Firebase > Authentication > Sign-in method.",
    "auth/network-request-failed": "No connection. Check the internet and try again.",
    "permission-denied": "Firebase refused this. Publish firebase/firestore.rules in the Firebase console.",
    "timeout": "Firebase has not confirmed this yet. Check the internet connection.",
  })[e?.code] || `Something went wrong (${e?.code || e?.message || "unknown"}).`;
}
