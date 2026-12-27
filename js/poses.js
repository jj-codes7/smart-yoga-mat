// The three poses from our project plan, and the joint checks for each. No DOM, so tests can run it.
// Landmark numbers are MediaPipe's: 11/12 shoulders, 13/14 elbows, 15/16 wrists, 23/24 hips, 25/26 knees, 27/28 ankles.

export const POSES = {
  mountain: { name: "Mountain", sanskrit: "Tadasana", goal: "Equal weight on both feet, front and back.",
    how: "Stand in the middle of the mat, feet hip-width apart, arms by your sides." },
  tree: { name: "Tree", sanskrit: "Vrikshasana", goal: "Almost all weight on the standing leg.",
    how: "Stand on one leg over its side of the mat. Rest the other foot on your calf or thigh, not on the knee." },
  warrior: { name: "Warrior II", sanskrit: "Virabhadrasana II", goal: "Weight shared between front and back foot.",
    how: "Take a long step along the mat. Bend the front knee, keep the back leg straight, arms level." },
};

const NEEDED = [11, 12, 23, 24, 25, 26, 27, 28], WRISTS = [15, 16];

export function angle(a, b, c) {
  const r = Math.abs(Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x)) * 180 / Math.PI;
  return r > 180 ? 360 - r : r;
}
// Tilt of the line between two points: 0 is level, 90 is vertical.
const tilt = (a, b) => Math.atan2(Math.abs(a.y - b.y), Math.abs(a.x - b.x)) * 180 / Math.PI;
// 1 inside the good range, falling to 0 over `slack` degrees outside it.
const within = (v, lo, hi, slack) => Math.max(0, 1 - Math.max(lo - v, v - hi, 0) / slack);

// MediaPipe gives x and y as fractions of the frame, so scale x before measuring angles.
export const toSquare = (lm, aspect) => lm.map((p) => ({ ...p, x: p.x * aspect }));
// Arms are only judged in Warrior II, so hidden hands do not matter in the other two.
export const bodyVisible = (lm, pose) => (pose === "warrior" ? [...NEEDED, ...WRISTS] : NEEDED).every((i) => lm[i] && (lm[i].visibility ?? 1) > 0.5);

function measure(p) {
  const height = Math.max(p[27].y, p[28].y) - (p[11].y + p[12].y) / 2 || 1;
  return {
    leftKnee: angle(p[23], p[25], p[27]), rightKnee: angle(p[24], p[26], p[28]),
    shoulders: tilt(p[11], p[12]), hips: tilt(p[23], p[24]),
    arms: Math.max(tilt(p[11], p[15]), tilt(p[12], p[16])),
    stance: Math.abs(p[27].x - p[28].x) / height,
    leftLift: (p[28].y - p[27].y) / height, rightLift: (p[27].y - p[28].y) / height,
  };
}

export function detectPose(p) {
  const m = measure(p);
  if (Math.max(m.leftLift, m.rightLift) > 0.15) return "tree";
  if (m.stance > 0.55 && m.arms < 35) return "warrior";
  if (m.stance < 0.45 && m.leftKnee > 155 && m.rightKnee > 155) return "mountain";
  return null;
}

// Returns a 0-100 posture score and the most useful correction.
export function checkPose(pose, p, side = "left") {
  const m = measure(p);
  let checks;
  if (pose === "tree") {
    const lift = side === "left" ? m.rightLift : m.leftLift;
    const knee = side === "left" ? m.leftKnee : m.rightKnee;
    checks = [
      [within(lift, 0.15, 1, 0.15), `Lift your ${side === "left" ? "right" : "left"} foot off the mat.`],
      [within(knee, 165, 180, 30), `Straighten your ${side} knee.`],
      [within(m.hips, 0, 10, 20), "Level your hips."],
    ];
  } else if (pose === "warrior") {
    const front = Math.min(m.leftKnee, m.rightKnee), back = Math.max(m.leftKnee, m.rightKnee);
    checks = [
      [within(front, 85, 120, 45), front > 120 ? "Bend your front knee more." : "Ease out of the front knee a little."],
      [within(back, 160, 180, 35), "Straighten your back leg."],
      [within(m.arms, 0, 12, 30), "Bring both arms level with your shoulders."],
    ];
  } else {
    checks = [
      [within(m.shoulders, 0, 5, 15), "Level your shoulders."],
      [within(m.hips, 0, 5, 15), "Level your hips."],
      [within(Math.min(m.leftKnee, m.rightKnee), 165, 180, 30), "Straighten your knees."],
      [within(m.stance, 0, 0.35, 0.3), "Bring your feet closer together."],
    ];
  }
  const score = Math.round(100 * checks.reduce((s, c) => s + c[0], 0) / checks.length);
  const worst = checks.reduce((a, c) => (c[0] < a[0] ? c : a));
  return worst[0] > 0.8 ? { score, ok: true, text: "Body position looks right." } : { score, ok: false, text: worst[1] };
}
