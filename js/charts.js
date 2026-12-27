// Small SVG charts for the dashboard. Every number is also in the session table.
import { POSES } from "./poses.js";
export const COLOUR = { mountain: "#B32A48", tree: "#2A6FC4", warrior: "#A87400" };
export const day = (t, o = { day: "numeric", month: "short" }) => new Date(t).toLocaleDateString("en-IN", o);
const NS = "http://www.w3.org/2000/svg";
const el = (n, a = {}, text) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (text != null) e.textContent = text; return e; };

function frame(box, height, label) {
  box.replaceChildren();
  const w = Math.max(280, box.clientWidth), svg = el("svg", { viewBox: `0 0 ${w} ${height}`, width: w, height, role: "img", "aria-label": label });
  const tip = document.createElement("div"); tip.className = "tip"; tip.hidden = true; box.append(svg, tip);
  return { w, svg, show(x, y, lines) {
    tip.replaceChildren(...lines.map((t, i) => { const d = document.createElement(i ? "span" : "b"); d.textContent = t; return d; }));
    tip.hidden = false; const tw = tip.offsetWidth;
    tip.style.left = Math.max(0, Math.min(w - tw, x - tw / 2)) + "px"; tip.style.top = Math.max(0, y - tip.offsetHeight - 12) + "px";
  }, hide() { tip.hidden = true; } };
}
const hover = (node, on, off) => { node.addEventListener("pointerenter", on); node.addEventListener("pointerleave", off); };

export function stabilityChart(box, sessions, onPick) {
  const H = 280, f = frame(box, H, "Stability score of each session over time, one line per pose"), { w, svg } = f;
  const L = 32, R = 84, T = 12, B = 28, at = sessions.map((s) => s.at), t0 = Math.min(...at), t1 = Math.max(...at);
  const x = (t) => t1 === t0 ? (L + w - R) / 2 : L + (t - t0) / (t1 - t0) * (w - L - R), y = (v) => T + (100 - v) / 100 * (H - T - B);
  for (const v of [0, 25, 50, 75, 100]) {
    svg.append(el("line", { x1: L, x2: w - R, y1: y(v), y2: y(v), class: v ? "grid" : "axis" }), el("text", { x: L - 8, y: y(v) + 4, "text-anchor": "end" }, v));
  }
  const ticks = t1 === t0 ? [t0] : w < 480 ? [t0, t1] : [0, 1, 2, 3].map((i) => t0 + (t1 - t0) * i / 3);
  ticks.forEach((t, i) => svg.append(el("text", { x: x(t), y: H - 6, "text-anchor": ticks.length === 1 ? "middle" : i === 0 ? "start" : i === ticks.length - 1 ? "end" : "middle" }, day(t))));
  const ends = [], lines = el("g"); svg.append(lines);
  for (const pose of Object.keys(COLOUR)) {
    const pts = sessions.filter((s) => s.pose === pose).sort((a, b) => a.at - b.at); if (!pts.length) continue;
    lines.append(el("path", { d: pts.map((s, i) => `${i ? "L" : "M"}${x(s.at)},${y(s.stability)}`).join(""), fill: "none", stroke: COLOUR[pose], "stroke-width": 2, "stroke-linejoin": "round" }));
    for (const s of pts) {
      const g = el("g", { class: "pt", tabindex: 0, role: "button", "aria-label": `${POSES[pose].name}, ${day(s.at)}, stability ${s.stability}` });
      g.append(el("circle", { cx: x(s.at), cy: y(s.stability), r: w < 480 ? 8 : 13, fill: "transparent" }), el("circle", { cx: x(s.at), cy: y(s.stability), r: 4.5, fill: COLOUR[pose], stroke: "#fff", "stroke-width": 2 }));
      const on = () => f.show(x(s.at), y(s.stability), [`${POSES[pose].name}: ${s.stability}`, `${day(s.at)}, held ${s.seconds} s`]);
      hover(g, on, f.hide); g.addEventListener("focus", on); g.addEventListener("blur", f.hide);
      g.addEventListener("click", () => onPick(s)); g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(s); } });
      svg.append(g);
    }
    const last = pts.at(-1); ends.push({ y: y(last.stability), x: x(last.at), pose });
  }
  ends.sort((a, b) => a.y - b.y).forEach((e, i) => { if (i && e.y - ends[i - 1].y < 17) e.y = ends[i - 1].y + 17; });
  const over = ends.length ? ends.at(-1).y - (H - B) : 0;
  for (const e of ends) svg.append(el("circle", { cx: w - R + 14, cy: e.y - Math.max(0, over), r: 4, fill: COLOUR[e.pose] }), el("text", { x: w - R + 23, y: e.y + 4 - Math.max(0, over), class: "name" }, POSES[e.pose].name));
}

// Left/right lean in Mountain pose, newest at the top. The middle line is even weight.
export function leanChart(box, sessions) {
  const list = sessions.filter((s) => s.pose === "mountain").sort((a, b) => b.at - a.at).slice(0, 7), row = 28, H = list.length * row + 26;
  const f = frame(box, H, "Left and right lean in Mountain pose, one bar per session"), { w, svg } = f, L = 56, R = 8, mid = (L + w - R) / 2;
  const max = Math.max(0.2, ...list.map((s) => Math.abs(s.leftRight))), half = (w - L - R) / 2 - 44;
  svg.append(el("text", { x: mid - 8, y: 12, "text-anchor": "end" }, "Left"), el("text", { x: mid + 8, y: 12 }, "Right"));
  list.forEach((s, i) => {
    const y = 22 + i * row, len = Math.abs(s.leftRight) / max * half, right = s.leftRight >= 0, pct = Math.round((1 + Math.abs(s.leftRight)) * 50);
    const g = el("g"); g.append(el("rect", { x: 0, y, width: w, height: row, fill: "transparent" }),
      el("text", { x: 0, y: y + 17 }, day(s.at)),
      el("rect", { x: right ? mid : mid - Math.max(2, len), y: y + 6, width: Math.max(2, len), height: 14, rx: 3, fill: "#741834" }),
      el("text", { x: right ? mid + len + 8 : mid - len - 8, y: y + 17, "text-anchor": right ? "start" : "end", class: "name" }, pct === 50 ? "even" : pct + "%"));
    hover(g, () => f.show(mid, y, [pct === 50 ? "Even weight" : `${pct}% on the ${right ? "right" : "left"}`, day(s.at)]), f.hide); svg.append(g);
  });
  svg.append(el("line", { x1: mid, x2: mid, y1: 20, y2: H - 4, class: "axis" }));
}

export function minutesChart(box, sessions, days) {
  const H = 172, f = frame(box, H, "Minutes practised per day"), { w, svg } = f, T = 18, B = 24, L = 2;
  const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - days + 1);
  const bins = Array.from({ length: days }, (_, i) => { const d = new Date(start); d.setDate(d.getDate() + i); return { t: +d, m: 0 }; });
  for (const s of sessions) { const d = new Date(s.at); d.setHours(0, 0, 0, 0); const b = bins.find((x) => x.t === +d); if (b) b.m += s.seconds / 60; }
  const max = Math.max(1, ...bins.map((b) => b.m)), step = (w - L) / days, bw = Math.min(22, step - 2), h = (m) => m / max * (H - T - B);
  svg.append(el("line", { x1: 0, x2: w, y1: H - B, y2: H - B, class: "axis" }));
  bins.forEach((b, i) => {
    const x = L + i * step, g = el("g"), top = H - B - h(b.m);
    g.append(el("rect", { x, y: 0, width: step, height: H - B, fill: "transparent" }));
    if (b.m) g.append(el("path", { d: `M${x},${H - B}V${top + 3}q0,-3 3,-3h${bw - 6}q3,0 3,3V${H - B}z`, fill: "#741834" }));
    if (b.m === max) g.append(el("text", { x: Math.min(x + bw / 2, w - 18), y: top - 5, "text-anchor": "middle", class: "name" }, `${b.m.toFixed(1)}`));
    hover(g, () => f.show(x + bw / 2, top, [`${b.m.toFixed(1)} min`, day(b.t)]), f.hide); svg.append(g);
  });
  svg.append(el("text", { x: 0, y: H - 6 }, day(bins[0].t)), el("text", { x: w, y: H - 6, "text-anchor": "end" }, "Today"));
}
