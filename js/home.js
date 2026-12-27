import { MatView, pressToLean } from "./mat-view.js";
import { SimulatedMat } from "./sources.js";
import { calibrate, removeBaseline, balance, pressureAdvice } from "./analysis.js";
import { POSES } from "./poses.js";

const sim = new SimulatedMat(), cal = calibrate(Array.from({ length: 40 }, () => sim.read()));
const view = new MatView(document.getElementById("hero"), { landscape: true }), lean = pressToLean(view, sim);
const cells = document.querySelectorAll("[data-z]"), say = document.getElementById("heroSay");
sim.step(true); lean.reset(-0.34, 0.12); let n = 0;
for (let i = 0; i < 40; i++) view.update(balance(removeBaseline(sim.read(), cal)));
sim.start((raw) => {
  const b = balance(removeBaseline(raw, cal)); view.update(b);
  if (n++ % 6) return;
  cells.forEach((c) => (c.textContent = Math.round(b.shares[c.dataset.z] * 100) + "%"));
  say.textContent = pressureAdvice("mountain", b).text;
});

// What good weight distribution looks like in each pose
const ideal = { mountain: [0.25, 0.25, 0.25, 0.25], tree: [0.47, 0.03, 0.47, 0.03], warrior: [0.34, 0.16, 0.16, 0.34] };
for (const [id, p] of Object.entries(POSES)) {
  const card = document.createElement("article");
  card.innerHTML = `<canvas role="img" aria-label="Target weight for ${p.name} pose"></canvas><h3>${p.name}</h3><p class="sk" lang="sa-Latn">${p.sanskrit}</p><p>${p.goal}</p>`;
  document.getElementById("poseList").append(card);
  const v = new MatView(card.firstChild, { dot: false }); v.shares = ideal[id]; v.load = 1; v.draw();
}
