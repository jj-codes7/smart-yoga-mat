// Example sessions so the dashboard can be shown before anyone has practised. Always saved with source "sample".
import { summarise, balance } from "./analysis.js";

function seeded(seed) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }

export function sampleSessions(now = Date.now()) {
  const rand = seeded(26), out = [], poses = ["mountain", "tree", "warrior"];
  for (let i = 0; i < 18; i++) {
    const progress = i / 17, pose = poses[i % 3], side = i % 2 ? "right" : "left";
    const wobble = (pose === "tree" ? 0.2 : 0.13) * (1 - 0.6 * progress), lean = 0.3 * (1 - 0.8 * progress);
    const cx = pose === "tree" ? (side === "left" ? -0.72 : 0.72) : lean * (0.6 + rand() * 0.6), cy = (rand() - 0.5) * 0.2;
    const readings = Array.from({ length: 60 }, () => {
      const x = Math.max(-0.98, Math.min(0.98, cx + (rand() - 0.5) * 2 * wobble)), y = cy + (rand() - 0.5) * 2 * wobble;
      return balance([(1 + y) * (1 - x), (1 + y) * (1 + x), (1 - y) * (1 - x), (1 - y) * (1 + x)].map((v) => v * 200));
    });
    const postures = Array(10).fill(62 + 26 * progress + rand() * 8);
    const s = summarise({ pose, side, seconds: 18 + 12 * progress + rand() * 8, readings, postures, source: "sample" });
    out.push({ ...s, at: now - (17 - i) * 1.5 * 864e5 - 36e5 });
  }
  for (const [d, secs] of [[12, 60], [7, 180], [3, 180]]) out.push({ pose: "meditation", source: "sample", seconds: secs, at: now - d * 864e5 - 72e5 });
  return out.sort((a, b) => b.at - a.at);
}
