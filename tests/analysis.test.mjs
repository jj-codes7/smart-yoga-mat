// Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import * as A from "../js/analysis.js";
import { angle, bodyVisible, checkPose, detectPose } from "../js/poses.js";
import { parseLine, SimulatedMat } from "../js/sources.js";
import { fromOld } from "../js/store.js";
import { sampleSessions } from "../js/sample-data.js";

const empty = Array.from({ length: 40 }, (_, i) => [110, 95, 130, 105].map((v) => v + (i % 2 ? 2 : -2)));
const cal = A.calibrate(empty);

test("calibration finds each sensor's resting value", () => {
  assert.deepEqual(cal.baseline, [110, 95, 130, 105]);
  assert.ok(cal.steady);
  assert.throws(() => A.calibrate([[1, 1, 1, 1]]));
});
test("a mat that moves during calibration is reported as unsteady", () => {
  assert.equal(A.calibrate(Array.from({ length: 20 }, (_, i) => [i % 2 ? 100 : 400, 100, 100, 100])).steady, false);
});
test("an empty mat reads as nobody on it", () => {
  assert.equal(A.balance(A.removeBaseline([111, 96, 129, 105], cal)).onMat, false);
});
test("equal added load is even despite different resting values", () => {
  const b = A.balance(A.removeBaseline([310, 295, 330, 305], cal));
  assert.ok(Math.abs(b.leftRight) < 1e-9 && Math.abs(b.frontBack) < 1e-9);
});
test("direction signs: right and front are positive", () => {
  assert.ok(A.balance([100, 300, 100, 300]).leftRight > 0);
  assert.ok(A.balance([300, 300, 100, 100]).frontBack > 0);
});
test("advice points away from the heavy side", () => {
  assert.match(A.pressureAdvice("mountain", A.balance([100, 300, 100, 300])).text, /Shift to your left.*right side carries 75%/);
  assert.match(A.pressureAdvice("mountain", A.balance([300, 300, 100, 100])).text, /back/);
  assert.ok(A.pressureAdvice("mountain", A.balance([200, 200, 200, 200])).ok);
});
test("tree wants the weight on the standing leg only", () => {
  const left = A.balance([450, 50, 450, 50]);
  assert.equal(A.balanceScore("tree", left, "left"), 100);
  assert.equal(A.balanceScore("tree", left, "right"), 0);
});
test("more sway gives a lower stability score", () => {
  const pts = (w) => Array.from({ length: 50 }, (_, i) => ({ leftRight: w * Math.sin(i), frontBack: 0 }));
  assert.equal(A.stability(pts(0)), 100);
  assert.ok(A.stability(pts(0.05)) > A.stability(pts(0.3)));
});
test("a hold with nobody on the mat is not saved", () => {
  assert.equal(A.summarise({ pose: "mountain", readings: Array(50).fill(A.balance([0, 0, 0, 0])), postures: [], seconds: 30, source: "mat" }), null);
});
test("the simulated mat behaves like four real sensors", () => {
  const m = new SimulatedMat(), c = A.calibrate(Array.from({ length: 60 }, () => m.read()));
  m.step(true); m.lean(0.6, 0); for (let i = 0; i < 80; i++) m.read();
  const b = A.balance(A.removeBaseline(m.read(), c));
  assert.ok(b.onMat && b.leftRight > 0.4 && b.leftRight < 0.8);
});
test("serial lines: good ones are read, broken ones ignored", () => {
  assert.deepEqual(parseLine("512,498,530,501\r"), [512, 498, 530, 501]);
  for (const bad of ["", "512,498,530", "1,2,3,4,5", "a,b,c,d", "9999,1,1,1", "-1,2,3,4"]) assert.equal(parseLine(bad), null);
});

// Stick figures in MediaPipe's landmark order. y grows downwards.
function figure(points) { const p = Array(33).fill({ x: 0, y: 0 }); for (const [i, [x, y]] of Object.entries(points)) p[i] = { x, y }; return p; }
const mountain = figure({ 11: [.55, .25], 12: [.45, .25], 15: [.57, .55], 16: [.43, .55], 23: [.54, .5], 24: [.46, .5], 25: [.54, .7], 26: [.46, .7], 27: [.54, .9], 28: [.46, .9] });
const treeOnLeft = figure({ ...{ 11: [.55, .25], 12: [.45, .25], 15: [.51, .3], 16: [.49, .3], 23: [.54, .5], 24: [.46, .5], 25: [.54, .7], 27: [.54, .9] }, 26: [.32, .62], 28: [.5, .7] });
const warrior = figure({ 11: [.55, .3], 12: [.45, .3], 15: [.85, .3], 16: [.15, .3], 23: [.54, .55], 24: [.46, .55], 25: [.75, .6], 27: [.77, .85], 26: [.31, .7], 28: [.16, .85] });
test("angles", () => { assert.equal(Math.round(angle({ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 })), 90); });
test("each pose is recognised and scores well as itself", () => {
  for (const [name, fig] of Object.entries({ mountain, tree: treeOnLeft, warrior })) {
    assert.equal(detectPose(fig), name);
    assert.ok(checkPose(name, fig, "left").score >= 85, `${name} ${checkPose(name, fig, "left").score}`);
  }
});
test("standing still in tree pose asks for the foot to be lifted", () => {
  assert.match(checkPose("tree", mountain, "left").text, /Lift your right foot/);
});
test("example data is labelled as example data", () => {
  const s = sampleSessions(); assert.ok(s.length > 15 && s.every((x) => x.source === "sample" && x.seconds > 0));
});
test("hidden hands only matter in Warrior II", () => {
  const lm = mountain.map((p, i) => ({ ...p, visibility: i === 15 || i === 16 ? 0.1 : 0.9 }));
  assert.equal(bodyVisible(lm, "mountain"), true);
  assert.equal(bodyVisible(lm, "warrior"), false);
});
test("sessions from the first version of the app still load", () => {
  const s = fromOld({ time: 5, pose: "Vrikshasana", seconds: 12, imbalance: 40 });
  assert.equal(s.pose, "tree"); assert.equal(s.at, 5); assert.equal(s.stability, undefined);
  assert.equal(fromOld({ at: 5, pose: "tree", seconds: 12 }), null);
});
