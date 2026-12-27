// Pressure maths. No DOM here, so tests/ can run it in Node.
// Zone order everywhere: [frontLeft, frontRight, backLeft, backRight], as seen by the person on the mat.

export const ZONES = ["Front left", "Front right", "Back left", "Back right"];
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;

// Step 1. Average the empty mat. Noise tells us how big a change has to be to count as pressure.
export function calibrate(samples) {
  if (samples.length < 5) throw new Error("Not enough readings to calibrate");
  const baseline = [0, 1, 2, 3].map((z) => mean(samples.map((s) => s[z])));
  const noise = [0, 1, 2, 3].map((z) =>
    Math.sqrt(mean(samples.map((s) => (s[z] - baseline[z]) ** 2))));
  return { baseline, noise, steady: Math.max(...noise) < 25 };
}

// Step 2. Remove the baseline. Anything within three noise widths is treated as zero.
export function removeBaseline(raw, cal) {
  return raw.map((v, z) => {
    const d = v - cal.baseline[z];
    return d > Math.max(6, 3 * cal.noise[z]) ? d : 0;
  });
}

// Step 3. Where the weight is. leftRight and frontBack run from -1 to 1 (right and front are positive).
export function balance(zones) {
  const total = zones.reduce((a, b) => a + b, 0);
  if (total < 40) return { onMat: false, total, shares: [0, 0, 0, 0], leftRight: 0, frontBack: 0 };
  const shares = zones.map((z) => z / total);
  return {
    onMat: true, total, shares,
    leftRight: shares[1] + shares[3] - shares[0] - shares[2],
    frontBack: shares[0] + shares[1] - shares[2] - shares[3],
  };
}

// Step 4. How much the balance point wandered. 100 is perfectly still.
// The curve is our own scale for comparing sessions, not a medical measure.
export function stability(points) {
  if (points.length < 5) return null;
  const mx = mean(points.map((p) => p.leftRight)), my = mean(points.map((p) => p.frontBack));
  const sway = Math.sqrt(mean(points.map((p) => (p.leftRight - mx) ** 2 + (p.frontBack - my) ** 2)));
  return Math.round(100 * Math.exp(-sway / 0.25));
}

// Step 5. How close the weight is to what this pose needs. Targets are starting values to tune on the real mat.
export function balanceScore(pose, b, side = "left") {
  if (!b.onMat) return 0;
  let error, tolerance;
  if (pose === "tree") {
    const standing = side === "left" ? (1 - b.leftRight) / 2 : (1 + b.leftRight) / 2;
    error = Math.max(0, 0.85 - standing); tolerance = 0.45;
  } else if (pose === "warrior") {
    error = Math.abs(b.frontBack); tolerance = 0.6;
  } else {
    error = Math.max(Math.abs(b.leftRight), Math.abs(b.frontBack)); tolerance = 0.6;
  }
  return Math.round(100 * (1 - clamp(error / tolerance, 0, 1)));
}

export function overall({ stability: s, balance: b, posture: p }) {
  return Math.round(p == null ? 0.5 * s + 0.5 * b : 0.35 * s + 0.35 * b + 0.3 * p);
}

// One plain instruction about weight, or a confirmation.
export function pressureAdvice(pose, b, side = "left") {
  if (!b.onMat) return { ok: false, text: "Step onto the mat." };
  const pct = (n) => Math.round(n * 100);
  const right = (1 + b.leftRight) / 2, front = (1 + b.frontBack) / 2;
  if (pose === "tree") {
    const share = side === "left" ? 1 - right : right;
    return share >= 0.8
      ? { ok: true, text: `Weight is on your ${side} leg (${pct(share)}%). Hold it there.` }
      : { ok: false, text: `Move more weight onto your ${side} leg. It carries ${pct(share)}% now.` };
  }
  if (pose !== "warrior" && Math.abs(b.leftRight) > 0.12 && Math.abs(b.leftRight) >= Math.abs(b.frontBack)) {
    return b.leftRight > 0
      ? { ok: false, text: `Shift to your left. Your right side carries ${pct(right)}%.` }
      : { ok: false, text: `Shift to your right. Your left side carries ${pct(1 - right)}%.` };
  }
  if (Math.abs(b.frontBack) > 0.14) {
    return b.frontBack > 0
      ? { ok: false, text: `Move your weight back. The front carries ${pct(front)}%.` }
      : { ok: false, text: `Move your weight forward. The back carries ${pct(1 - front)}%.` };
  }
  return { ok: true, text: "Weight is even. Hold it there." };
}

// Turns every reading taken during a hold into the record we save.
export function summarise({ pose, side, seconds, readings, postures, source }) {
  const on = readings.filter((r) => r.onMat);
  if (on.length < 5) return null;
  const shares = [0, 1, 2, 3].map((z) => mean(on.map((r) => r.shares[z])));
  const avg = balance(shares.map((s) => s * 1000));
  const s = stability(on), b = Math.round(mean(on.map((r) => balanceScore(pose, r, side))));
  const p = postures.length >= 5 ? Math.round(mean(postures)) : null;
  return {
    pose, side: pose === "tree" ? side : null, source, seconds: Math.round(seconds),
    stability: s, balance: b, posture: p, overall: overall({ stability: s, balance: b, posture: p }),
    leftRight: +avg.leftRight.toFixed(3), frontBack: +avg.frontBack.toFixed(3),
    shares: shares.map((x) => +x.toFixed(3)),
    advice: pressureAdvice(pose, avg, side).text.replace(" Hold it there.", ""),
  };
}
