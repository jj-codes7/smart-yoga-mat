// Webcam posture check with MediaPipe Pose Landmarker. Video is processed on this device and never uploaded.
import { toSquare, bodyVisible, detectPose, checkPose } from "./poses.js";

const LIMBS = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]];

export class PoseCamera {
  constructor(video, canvas, onResult) { Object.assign(this, { video, canvas, onResult, pose: "mountain", side: "left", on: false }); }

  async start() {
    this.on = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 960 }, height: { ideal: 720 } }, audio: false });
      if (!this.on) return stream.getTracks().forEach((t) => t.stop());
      this.video.srcObject = stream; await this.video.play();
      if (!this.model) {
        const { PoseLandmarker } = await import("../vendor/mediapipe/vision_bundle.mjs");
        const at = (f) => new URL(`../vendor/mediapipe/${f}`, import.meta.url).href;
        this.model = await PoseLandmarker.createFromOptions(
          { wasmLoaderPath: at("vision_wasm_internal.js"), wasmBinaryPath: at("vision_wasm_internal.wasm") },
          { baseOptions: { modelAssetPath: at("pose_landmarker_lite.task") }, runningMode: "VIDEO", numPoses: 1 });
      }
      this.last = -1; this.loop();
    } catch (e) { this.stop(); throw e; }
  }
  stop() {
    this.on = false; cancelAnimationFrame(this.frame);
    this.video.srcObject?.getTracks().forEach((t) => t.stop()); this.video.srcObject = null;
    this.canvas.getContext("2d").clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
  loop = () => {
    if (!this.on) return;
    const v = this.video;
    if (v.readyState >= 2 && v.currentTime !== this.last) {
      this.last = v.currentTime;
      const lm = this.model.detectForVideo(v, performance.now()).landmarks[0];
      this.onResult(this.read(lm)); this.draw(lm);
    }
    this.frame = requestAnimationFrame(this.loop);
  };
  read(lm) {
    if (!lm) return { score: null, ok: false, text: "Nobody in view yet." };
    if (!bodyVisible(lm, this.pose)) return { score: null, ok: false, text: "Step back until your whole body is in view." };
    const p = toSquare(lm, this.video.videoWidth / this.video.videoHeight);
    return { ...checkPose(this.pose, p, this.side), seen: detectPose(p) };
  }
  draw(lm) {
    const c = this.canvas, ctx = c.getContext("2d");
    c.width = this.video.videoWidth; c.height = this.video.videoHeight; if (!lm) return;
    const at = (i) => [lm[i].x * c.width, lm[i].y * c.height], shown = (i) => (lm[i].visibility ?? 1) > 0.5;
    ctx.lineWidth = c.width / 130; ctx.lineCap = "round"; ctx.strokeStyle = "#FDD6C4";
    for (const [a, b] of LIMBS) if (shown(a) && shown(b)) { ctx.beginPath(); ctx.moveTo(...at(a)); ctx.lineTo(...at(b)); ctx.stroke(); }
    ctx.fillStyle = "#1E63D0";
    for (const i of new Set(LIMBS.flat())) if (shown(i)) { ctx.beginPath(); ctx.arc(...at(i), c.width / 95, 0, 7); ctx.fill(); }
  }
}
export function cameraProblem(e) {
  return ({ NotAllowedError: "Camera access is blocked. Allow it from the icon in the address bar.",
    NotFoundError: "No camera found on this device.", NotReadableError: "Another app is using the camera." })[e?.name]
    || "The posture check could not start. Try Chrome or Edge.";
}
