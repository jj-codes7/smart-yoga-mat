// Draws the mat from above. Lighter bands carry more weight; the white dot is the balance point.
const COLOURS = [[52, 12, 28], [80, 17, 40], [116, 24, 52], [156, 36, 62], [197, 60, 72], [228, 101, 92], [244, 154, 132], [253, 214, 196]];
const SPOTS = [[-0.42, 0.42], [0.42, 0.42], [-0.42, -0.42], [0.42, -0.42]]; // sensor positions: x right, y front

export class MatView {
  // landscape puts the front of the mat on the right
  constructor(canvas, { landscape = false, dot = true } = {}) {
    Object.assign(this, { canvas, landscape, dot, shares: [0, 0, 0, 0], trail: [], x: 0, y: 0, load: 0 });
    this.ctx = canvas.getContext("2d");
    this.small = document.createElement("canvas");
    this.fit(); new ResizeObserver(() => { this.fit(); this.draw(); }).observe(canvas);
  }
  fit() {
    const r = this.canvas.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
    this.w = Math.max(40, r.width); this.h = Math.max(40, r.height);
    this.canvas.width = this.w * d; this.canvas.height = this.h * d; this.ctx.setTransform(d, 0, 0, d, 0, 0);
    const k = Math.min(1, 420 / Math.max(this.w, this.h));
    this.sw = Math.round(this.w * k); this.sh = Math.round(this.h * k);
    this.small.width = this.sw; this.small.height = this.sh;
    this.img = this.small.getContext("2d").createImageData(this.sw, this.sh);
    const aspect = this.landscape ? this.w / this.h : this.h / this.w;  // length over width
    this.weights = SPOTS.map(([sx, sy]) => {
      const f = new Float32Array(this.sw * this.sh);
      for (let py = 0; py < this.sh; py++) for (let px = 0; px < this.sw; px++) {
        const [x, y] = this.toMat((px + 0.5) / this.sw, (py + 0.5) / this.sh);
        const dx = (x - sx) / 0.46, dy = ((y - sy) * Math.min(1.7, aspect)) / 0.62;
        f[py * this.sw + px] = Math.exp(-(dx * dx + dy * dy));
      }
      return f;
    });
  }
  toMat(fx, fy) { return this.landscape ? [fy * 2 - 1, fx * 2 - 1] : [fx * 2 - 1, 1 - fy * 2]; }
  fromMat(x, y) { return this.landscape ? [(y + 1) / 2 * this.w, (x + 1) / 2 * this.h] : [(x + 1) / 2 * this.w, (1 - y) / 2 * this.h]; }

  update(b) {
    const ease = 0.35;
    this.load += ((b.onMat ? 1 : 0) - this.load) * ease;
    if (b.onMat) this.shares = this.shares.map((s, i) => s + (b.shares[i] - s) * ease);
    this.x += (b.leftRight - this.x) * ease; this.y += (b.frontBack - this.y) * ease;
    this.trail.push([this.x, this.y]); if (this.trail.length > 60) this.trail.shift();
    if (!b.onMat) this.trail = [];
    this.draw();
  }
  draw() {
    const { ctx, w, h, img, weights, shares, load } = this, px = img.data, top = COLOURS.length - 1;
    for (let i = 0, n = this.sw * this.sh; i < n; i++) {
      let v = 0; for (let z = 0; z < 4; z++) v += shares[z] * weights[z][i];
      v = Math.min(1, v * load * 2.1) * top;
      const lo = Math.floor(v), edge = Math.min(1, (v - lo) * 7), a = COLOURS[Math.max(0, lo - 1)], c = COLOURS[lo];
      for (let k = 0; k < 3; k++) px[i * 4 + k] = a[k] + (c[k] - a[k]) * edge;
      px[i * 4 + 3] = 255;
    }
    this.small.getContext("2d").putImageData(img, 0, 0);
    ctx.imageSmoothingQuality = "high"; ctx.drawImage(this.small, 0, 0, w, h);
    ctx.strokeStyle = "rgba(255,255,255,.16)"; ctx.lineWidth = 1; ctx.beginPath();
    ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
    if (!this.dot || load < 0.3) return;
    ctx.strokeStyle = "rgba(255,255,255,.7)"; ctx.lineWidth = 2; ctx.lineJoin = "round"; ctx.beginPath();
    this.trail.forEach(([x, y], i) => ctx[i ? "lineTo" : "moveTo"](...this.fromMat(x, y))); ctx.stroke();
    const [cx, cy] = this.fromMat(this.x, this.y);
    ctx.beginPath(); ctx.arc(cx, cy, 10, 0, 7); ctx.fillStyle = "#fff"; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = "#1E63D0"; ctx.stroke();
  }
}

// Lets someone move the simulated weight by pressing the mat or using the arrow keys.
export function pressToLean(view, sim, onTouch) {
  const c = view.canvas, at = { x: 0, y: 0 };
  const go = (x, y) => { at.x = Math.max(-1, Math.min(1, x)); at.y = Math.max(-1, Math.min(1, y)); sim.lean(at.x, at.y); onTouch?.(); };
  const move = (e) => { const r = c.getBoundingClientRect(); go(...view.toMat((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)); };
  c.addEventListener("pointerdown", (e) => { c.setPointerCapture(e.pointerId); sim.held = true; move(e); });
  c.addEventListener("pointermove", (e) => { if (sim.held) move(e); });
  for (const n of ["pointerup", "pointercancel"]) c.addEventListener(n, () => { sim.held = false; });
  c.addEventListener("keydown", (e) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!d) return;
    e.preventDefault();
    const [dx, dy] = view.landscape ? [-d[1], d[0]] : d; go(at.x + dx * 0.15, at.y + dy * 0.15);
  });
  return { reset: (x = 0, y = 0) => go(x, y) };
}
