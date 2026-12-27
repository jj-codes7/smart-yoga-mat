import { CALIBRATION_SECONDS, HOLD_SECONDS, MIN_SAVE_SECONDS } from "./config.js";
import { ZONES, calibrate, removeBaseline, balance, pressureAdvice, balanceScore, stability, summarise } from "./analysis.js";
import { POSES } from "./poses.js";
import { SimulatedMat, ArduinoMat } from "./sources.js";
import { MatView, pressToLean } from "./mat-view.js";
import { PoseCamera, cameraProblem } from "./camera.js";
import * as store from "./store.js";
import { stabilityChart, leanChart, minutesChart, day, COLOUR } from "./charts.js";

const $ = (id) => document.getElementById(id);
const toast = (t) => { const e = $("toast"); e.textContent = t; e.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove("on"), 4500); };
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/* ---------- mat readings ---------- */
const sim = new SimulatedMat();
let source = sim, raw = [0, 0, 0, 0], cal = null, now = balance([0, 0, 0, 0]), lastReading = 0, frame = 0;
const mat = new MatView($("matCanvas")), lean = pressToLean(mat, sim, () => {});
const corners = [...document.querySelectorAll("#view-practice [data-z]")];

function onReading(r) {
  raw = r; lastReading = Date.now();
  if (phase === "calibrating") collected.push(r);
  now = cal ? balance(removeBaseline(r, cal)) : balance([0, 0, 0, 0]);
  if (phase === "holding") hold.readings.push(now);
  if (!$("view-practice").hidden) mat.update(now);
  if (frame++ % 5 === 0) {
    corners.forEach((c, i) => (c.textContent = Math.round(now.shares[i] * 100) + "%"));
    if (!$("view-mat").hidden) drawLive();
    speak();
  }
}

/* ---------- practice ---------- */
// need-calibration -> calibrating -> ready -> countdown -> holding -> done
let phase = "need", collected = [], pose = "mountain", side = "left", hold = null, camera = null, camRead = null, timer = null, finished = null;

$("posePick").innerHTML = Object.entries(POSES).map(([id, p], i) => `<label><input type="radio" name="pose" value="${id}" ${i ? "" : "checked"}><span>${p.name}</span></label>`).join("");
$("posePick").addEventListener("change", (e) => { pose = e.target.value; reset(); });
$("sidePick").addEventListener("change", (e) => { side = e.target.value; reset(); });

function reset() {
  clearInterval(timer); finished = null; hold = null; phase = cal ? "ready" : "need";
  if (camera) Object.assign(camera, { pose, side });
  if (cal && source === sim) sim.step(true);
  lean.reset(...(pose === "tree" ? [side === "left" ? -0.6 : 0.6, 0] : pose === "warrior" ? [0, 0.3] : [-0.28, 0.1]));
  render();
}
function speak() {
  const s = $("say"); let t, ok = false;
  if (phase === "need") t = "First, let the app learn what the empty mat feels like.";
  else if (phase === "calibrating") t = "Stay off the mat.";
  else if (phase === "done") t = finished ? finished.advice : "";
  else { const a = pressureAdvice(pose, now, side); t = a.text; ok = a.ok; if (a.ok && camRead && !camRead.ok) { t = camRead.text; ok = false; } }
  if (s.textContent !== t) s.textContent = t;
  s.classList.toggle("good", ok);
}
function render() {
  const main = $("main"), second = $("second"), busy = ["calibrating", "countdown", "holding"].includes(phase);
  $("how").textContent = POSES[pose].how; $("sidePick").hidden = pose !== "tree";
  document.querySelectorAll("#posePick input, #sidePick input").forEach((i) => (i.disabled = busy || phase === "done"));
  main.textContent = { need: "Calibrate mat", calibrating: "Calibrating…", ready: "Start hold", countdown: "Get ready…", holding: "Finish now", done: "Save session" }[phase];
  main.disabled = phase === "calibrating" || phase === "countdown";
  second.hidden = !(phase === "holding" || phase === "countdown" || phase === "done" || phase === "ready");
  second.textContent = { done: "Discard", ready: "Calibrate again" }[phase] || "Cancel";
  $("result").hidden = phase !== "done";
  if (phase === "need" || phase === "ready") { $("clock").textContent = HOLD_SECONDS; $("clockLabel").textContent = "second hold"; $("track").style.transform = "scaleX(0)"; }
  $("sourceNote").textContent = source === sim ? (cal ? "Simulated mat. Press the mat to move your weight." : "Simulated mat until the hardware is connected.") : "Reading the Arduino mat.";
  speak();
}
function startCalibration() {
  if (Date.now() - lastReading > 1500) return toast("No readings are arriving from the mat. Check the USB cable.");
  clearInterval(timer); phase = "calibrating"; collected = []; cal = null; if (source === sim) sim.step(false);
  const t0 = performance.now(); render();
  timer = setInterval(() => {
    const t = (performance.now() - t0) / 1000;
    $("clock").textContent = Math.max(0, Math.ceil(CALIBRATION_SECONDS - t)); $("clockLabel").textContent = "seconds left"; $("track").style.transform = `scaleX(${Math.min(1, t / CALIBRATION_SECONDS)})`;
    if (t < CALIBRATION_SECONDS) return;
    clearInterval(timer);
    // The simulated weight fades out rather than vanishing, so skip the first second
    const use = collected.slice(Math.floor(collected.length / 3));
    try { const c = calibrate(use); if (!c.steady) throw new Error("moved"); cal = c; }
    catch { phase = "need"; render(); return toast("The mat was moving. Step off and calibrate again."); }
    reset(); $("connNote").textContent = "Calibrated.";
  }, 100);
}
function startHold() {
  if (!now.onMat) return toast("Step onto the mat first.");
  phase = "countdown"; let n = 3; render(); $("clock").textContent = n; $("clockLabel").textContent = "starting";
  timer = setInterval(() => {
    if (--n > 0) return void ($("clock").textContent = n);
    clearInterval(timer); phase = "holding"; hold = { t0: performance.now(), readings: [], postures: [] }; render();
    timer = setInterval(() => {
      const t = (performance.now() - hold.t0) / 1000;
      if (camRead?.score != null) hold.postures.push(camRead.score);
      $("clock").textContent = Math.max(0, Math.ceil(HOLD_SECONDS - t)); $("clockLabel").textContent = "seconds left"; $("track").style.transform = `scaleX(${Math.min(1, t / HOLD_SECONDS)})`;
      if (t >= HOLD_SECONDS) finishHold();
    }, 200);
  }, 1000);
}
function finishHold() {
  clearInterval(timer);
  const seconds = Math.min(HOLD_SECONDS, (performance.now() - hold.t0) / 1000);
  if (seconds < MIN_SAVE_SECONDS) { reset(); return toast(`Hold for at least ${MIN_SAVE_SECONDS} seconds to get a score.`); }
  finished = summarise({ pose, side, seconds, readings: hold.readings, postures: hold.postures, source: source.kind });
  if (!finished) { reset(); return toast("Nobody was on the mat, so there is nothing to score."); }
  phase = "done"; $("clock").textContent = finished.overall; $("clockLabel").textContent = "overall score out of 100";
  $("result").replaceChildren(...[["Stability", finished.stability], ["Balance", finished.balance], ["Posture", finished.posture ?? "Not used"]].map(([k, v]) => {
    const d = document.createElement("div"); d.innerHTML = `<dt></dt><dd></dd>`; d.firstChild.textContent = k; d.lastChild.textContent = v; return d; }));
  render();
}
$("main").addEventListener("click", async () => {
  if (phase === "need") startCalibration();
  else if (phase === "ready") startHold();
  else if (phase === "holding") finishHold();
  else if (phase === "done") {
    $("main").disabled = true; $("main").textContent = "Saving…"; const s = finished;
    try { await store.save(s); toast(account.user ? "Saved to your account." : "Saved in this browser."); reset(); }
    catch (e) { render(); toast(store.explain(e)); }
  }
});
$("second").addEventListener("click", () => (phase === "ready" ? startCalibration() : reset()));

/* ---------- camera ---------- */
$("camOn").addEventListener("click", async () => {
  $("camOn").disabled = true; $("camOn").textContent = "Starting…";
  camera ??= new PoseCamera($("video"), $("skeleton"), (r) => {
    camRead = r; const other = r.seen && r.seen !== pose ? `This looks like ${POSES[r.seen].name}. ` : "";
    const t = other + r.text; if ($("camSay").textContent !== t) $("camSay").textContent = t;
  });
  Object.assign(camera, { pose, side });
  try { await camera.start(); $("camOff").hidden = true; $("camLine").hidden = false; $("camFrame").classList.add("live"); }
  catch (e) { toast(cameraProblem(e)); }
  $("camOn").disabled = false; $("camOn").textContent = "Turn on camera";
});
function stopCamera() { camera?.stop(); camRead = null; $("camOff").hidden = false; $("camLine").hidden = true; $("camFrame").classList.remove("live"); }
$("camStop").addEventListener("click", stopCamera);

/* ---------- mat setup ---------- */
$("live").innerHTML = ZONES.map((z, i) => `<tr><td>${z}</td><td>A${i}</td><td class="n"></td><td class="n"></td><td class="n"></td></tr>`).join("");
function drawLive() {
  const net = cal ? removeBaseline(raw, cal) : null;
  [...$("live").rows].forEach((r, i) => { r.cells[2].textContent = raw[i]; r.cells[3].textContent = cal ? Math.round(cal.baseline[i]) : "–"; r.cells[4].textContent = net ? Math.round(net[i]) : "–"; });
}
function drawConnection() {
  const real = source !== sim, ok = ArduinoMat.supported();
  $("connText").textContent = real ? "The Arduino mat is connected." : ok ? "Using the simulated mat. Plug the Arduino in by USB, then connect." : "Using the simulated mat. To connect the Arduino, open this page in Chrome or Edge on a computer.";
  $("connect").textContent = real ? "Disconnect" : "Connect Arduino"; $("connect").disabled = !ok;
}
function use(next, message) {
  source = next; cal = null; reset(); drawConnection(); $("connNote").textContent = message;
}
$("connect").addEventListener("click", async () => {
  if (source !== sim) { const old = source; use(sim, "Back to the simulated mat."); sim.start(onReading); return old.stop(); }
  const m = new ArduinoMat();
  try { await m.connect(); } catch (e) { return void ($("connNote").textContent = e.name === "NotFoundError" ? "No port was chosen." : "Could not open the port. Close the Arduino Serial Monitor and try again."); }
  sim.stop(); use(m, "Connected. Step off the mat and calibrate.");
  m.start(onReading, () => { if (source !== m) return; use(sim, "The mat was disconnected. Back to the simulated mat."); sim.start(onReading); toast("The mat was disconnected."); });
  setTimeout(() => { if (source === m && Date.now() - lastReading > 2500) $("connNote").textContent = "Connected, but no readings are arriving. Upload hardware/smart_yoga_mat.ino to the Arduino."; }, 3500);
});
$("recal").addEventListener("click", () => { if (phase === "holding" || phase === "countdown") return toast("Finish the hold first."); startCalibration(); if (phase === "calibrating") $("connNote").textContent = "Calibrating. Stay off the mat."; });

/* ---------- dashboard ---------- */
let account = { user: null, sessions: [] }, picked = null, showAll = false, detailMat = null;
$("poseFilter").insertAdjacentHTML("beforeend", Object.entries(POSES).map(([id, p]) => `<option value="${id}">${p.name}</option>`).join(""));
const nameOf = (s) => s.pose === "meditation" ? "Breathing" : POSES[s.pose].name + (s.side ? `, ${s.side} leg` : "");
const avg = (a, k) => a.reduce((s, x) => s + x[k], 0) / a.length;

function drawDashboard() {
  if ($("view-dashboard").hidden) return;
  const days = +$("range").value, want = $("poseFilter").value, all = account.sessions;
  const list = all.filter((s) => s.at > Date.now() - days * 864e5 && (!want || s.pose === want)), holds = list.filter((s) => s.pose !== "meditation"), poses = holds.filter((s) => s.stability != null);
  $("sampleBanner").hidden = !all.some((s) => s.source === "sample");
  $("empty").hidden = list.length > 0; $("board").hidden = list.length === 0;
  if (!list.length) {
    $("emptyTitle").textContent = all.length ? "Nothing matches these filters" : "No sessions yet";
    $("emptyText").textContent = account.error || (all.length ? "Choose a longer period or another pose." : "Finish a hold and save it, and your progress will show here.");
    $("addSamples").hidden = all.length > 0; return;
  }
  const mins = list.reduce((s, x) => s + x.seconds, 0) / 60, byTime = [...poses].sort((a, b) => a.at - b.at), third = Math.floor(byTime.length / 3);
  let line = `${holds.length} ${holds.length === 1 ? "hold" : "holds"} and ${mins.toFixed(0)} ${mins.toFixed(0) === "1" ? "minute" : "minutes"} of practice.`;
  if (third >= 2) { const a = Math.round(avg(byTime.slice(0, third), "stability")), b = Math.round(avg(byTime.slice(-third), "stability")); line += b === a ? ` Your stability is steady at ${b}.` : ` Your stability went ${b > a ? "up" : "down"} from ${a} to ${b}.`; }
  $("headline").textContent = line;
  const note = (id, t) => { const p = document.createElement("p"); p.className = "none"; p.textContent = t; $(id).replaceChildren(p); };
  poses.length ? stabilityChart($("cStability"), poses, (s) => { picked = s.id; drawDetail(poses); mark(); }) : note("cStability", "No scored holds in this period.");
  poses.some((s) => s.pose === "mountain") ? leanChart($("cLean"), poses) : note("cLean", "Hold Mountain pose to see your lean.");
  minutesChart($("cMinutes"), list, days); drawDetail(poses);
  $("rows").replaceChildren(...list.slice(0, showAll ? 999 : 8).map((s) => {
    const tr = document.createElement("tr"); tr.dataset.id = s.id;
    for (const [v, c] of [[day(s.at)], [nameOf(s)], [clock(s.seconds), "n"], [s.stability ?? "–", "n"], [s.balance ?? "–", "n"], [s.posture ?? "–", "n"], [s.overall ?? "–", "n"]]) { const td = document.createElement("td"); td.textContent = v; if (c) td.className = c; tr.append(td); }
    if (s.source === "sample") tr.cells[1].insertAdjacentHTML("beforeend", ` <small>example</small>`);
    if (s.source === "simulated" && !s.old) tr.cells[1].insertAdjacentHTML("beforeend", ` <small>simulated mat</small>`);
    if (s.old) tr.cells[1].insertAdjacentHTML("beforeend", ` <small>first version, ${Number(s.imbalance) || 0}% imbalance</small>`);
    const td = document.createElement("td"), b = document.createElement("button"); b.className = "link"; b.textContent = "Delete"; b.setAttribute("aria-label", `Delete ${nameOf(s)}, ${day(s.at)}`);
    b.addEventListener("click", async () => {
      if (b.dataset.sure) { b.disabled = true; try { await store.remove([s.id]); } catch (e) { b.disabled = false; toast(store.explain(e)); } return; }
      b.dataset.sure = 1; b.textContent = "Delete it?"; setTimeout(() => { delete b.dataset.sure; b.textContent = "Delete"; }, 4000);
    }); td.append(b); tr.append(td); return tr;
  }));
  $("more").hidden = list.length <= 8; $("more").textContent = showAll ? "Show fewer" : `Show all ${list.length} sessions`; mark();
}
function mark() { document.querySelectorAll("#rows tr").forEach((r) => r.classList.toggle("on", r.dataset.id === picked)); }
function drawDetail(poses) {
  const s = poses.find((x) => x.id === picked) || poses[0], box = $("detail"); box.hidden = !s; if (!s) return; picked = s.id;
  box.innerHTML = `<h2></h2><p class="when"></p><div class="mini"><canvas role="img"></canvas></div><p class="adv"></p>`;
  box.querySelector("h2").textContent = nameOf(s); box.querySelector(".when").textContent = `${day(s.at, { weekday: "long", day: "numeric", month: "long" })}, average weight`;
  box.querySelector(".adv").textContent = s.advice; const c = box.querySelector("canvas"); c.setAttribute("aria-label", ZONES.map((z, i) => `${z} ${Math.round(s.shares[i] * 100)}%`).join(", "));
  s.shares.forEach((v, i) => box.querySelector(".mini").insertAdjacentHTML("beforeend", `<div class="corner ${["fl", "fr", "bl", "br"][i]}"><b>${Math.round(v * 100)}%</b></div>`));
  detailMat = new MatView(c, {}); Object.assign(detailMat, { shares: s.shares, load: 1, x: s.leftRight, y: s.frontBack }); detailMat.draw();
}
$("range").addEventListener("change", drawDashboard); $("poseFilter").addEventListener("change", drawDashboard);
$("more").addEventListener("click", () => { showAll = !showAll; drawDashboard(); });
$("addSamples").addEventListener("click", async () => { try { const { sampleSessions } = await import("./sample-data.js"); await store.saveMany(sampleSessions()); } catch (e) { toast(store.explain(e)); } });
$("clearSamples").addEventListener("click", async () => { try { await store.remove(account.sessions.filter((s) => s.source === "sample").map((s) => s.id)); toast("Example sessions removed."); } catch (e) { toast(store.explain(e)); } });
let wait; addEventListener("resize", () => { clearTimeout(wait); wait = setTimeout(drawDashboard, 150); });

/* ---------- breathing ---------- */
const STEPS = [["Breathe in", 4], ["Hold", 4], ["Breathe out", 6]]; let breath = null;
function endBreath(save) {
  if (!breath) return; clearInterval(breath.t); const secs = Math.round((performance.now() - breath.t0) / 1000); breath = null;
  $("breathGo").textContent = "Begin"; $("breathWord").textContent = "Ready"; $("breathLeft").textContent = ""; $("rings").className = ""; document.querySelectorAll("#breathLen input").forEach((i) => (i.disabled = false));
  if (save && secs >= 14) store.save({ pose: "meditation", source: "timer", seconds: secs }).then(() => ($("breathNote").textContent = `${clock(secs)} of breathing saved.`), (e) => ($("breathNote").textContent = store.explain(e)));
}
$("breathGo").addEventListener("click", () => {
  if (breath) return endBreath(true);
  const len = +document.querySelector("[name=len]:checked").value; breath = { t0: performance.now(), step: -1 }; $("breathNote").textContent = ""; $("breathGo").textContent = "Finish";
  document.querySelectorAll("#breathLen input").forEach((i) => (i.disabled = true));
  const tick = () => {
    const t = (performance.now() - breath.t0) / 1000; if (t >= len) return endBreath(true);
    const at = t % 14, step = at < 4 ? 0 : at < 8 ? 1 : 2;
    if (step !== breath.step) { breath.step = step; $("breathWord").textContent = STEPS[step][0]; $("rings").className = ["in", "in", "out"][step]; }
    $("breathLeft").textContent = `${clock(len - t)} left`;
  }; tick(); breath.t = setInterval(tick, 200);
});

/* ---------- account ---------- */
let creating = false; const dlg = $("login");
$("account").addEventListener("click", async () => {
  if (account.user) { await store.signOut(); return toast("Signed out."); }
  const ok = store.canSignIn(); $("loginFields").hidden = !ok; $("loginErr").textContent = "";
  $("loginText").textContent = ok ? "Your sessions will be saved to your account." : store.configured ? "Firebase did not load. Check the internet connection and refresh the page." : "Sign-in is off until Firebase is set up. Follow the Firebase steps in the README. Until then, sessions are saved in this browser.";
  dlg.showModal();
});
$("closeLogin").addEventListener("click", () => dlg.close());
$("swap").addEventListener("click", () => { creating = !creating; $("loginTitle").textContent = $("submitLogin").textContent = creating ? "Create account" : "Sign in"; $("swap").textContent = creating ? "I already have an account" : "Create an account"; $("pass").autocomplete = creating ? "new-password" : "current-password"; $("loginErr").textContent = ""; });
async function attempt(fn) { $("submitLogin").disabled = true; $("loginErr").textContent = ""; try { await fn(); dlg.close(); $("loginForm").reset(); } catch (e) { $("loginErr").textContent = store.explain(e); } $("submitLogin").disabled = false; }
$("google").addEventListener("click", () => attempt(store.signInGoogle));
$("loginForm").addEventListener("submit", (e) => { e.preventDefault(); attempt(() => (creating ? store.register : store.signInEmail)($("email").value.trim(), $("pass").value)); });
store.subscribe((s) => {
  if (s.error && s.error !== account.error) toast(s.error);
  account = s; $("account").textContent = s.user ? "Sign out" : "Sign in"; $("account").title = s.user ? s.user.name : "Not signed in"; drawDashboard();
});

/* ---------- pages ---------- */
function route() {
  const v = ["practice", "dashboard", "breathe", "mat"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "practice";
  for (const s of document.querySelectorAll(".view")) s.hidden = s.id !== "view-" + v;
  for (const a of $("tabs").children) a.hash === "#" + v ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  if (v !== "practice") { if (phase === "holding" || phase === "countdown") { reset(); toast("Hold cancelled."); } if (camera?.on) stopCamera(); }
  if (v !== "breathe") endBreath(false);
  document.title = { practice: "Practice", dashboard: "Dashboard", breathe: "Breathe", mat: "Mat setup" }[v] + " · Smart Yoga Mat"; drawDashboard(); scrollTo(0, 0);
}
addEventListener("hashchange", route);
sim.start(onReading); drawConnection(); render(); route(); store.init();
