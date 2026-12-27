// Where pressure readings come from. Both sources give the same thing: four numbers from 0 to 1023,
// in the order front left, front right, back left, back right. Nothing else in the app knows which one is used.
import { SERIAL_BAUD } from "./config.js";

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

// A stand-in for the mat until the hardware is ready. Weight follows the pointer or arrow keys.
export class SimulatedMat {
  kind = "simulated"; label = "Simulated mat";
  offset = [112, 96, 130, 104];        // unloaded sensors never read exactly zero
  onMat = false; x = 0; y = 0; tx = 0; ty = 0; held = false; t = 0;
  start(cb) { this.timer = setInterval(() => cb(this.read()), 50); }
  stop() { clearInterval(this.timer); }
  step(on) { this.onMat = on; }
  lean(x, y) { this.tx = clamp(x, -1, 1); this.ty = clamp(y, -1, 1); }
  read() {
    this.t += 0.05;
    const sway = this.held ? 0 : 1, noise = () => (Math.random() + Math.random() - 1) * 5;
    this.x += (this.tx + sway * 0.05 * Math.sin(this.t * 0.9) - this.x) * 0.16;
    this.y += (this.ty + sway * 0.06 * Math.sin(this.t * 0.63 + 1) - this.y) * 0.16;
    const l = (1 - this.x) / 2, r = 1 - l, b = (1 - this.y) / 2, f = 1 - b;
    const load = this.onMat ? 820 : 0;
    return [f * l, f * r, b * l, b * r].map((s, i) => Math.round(clamp(this.offset[i] + load * s + noise(), 0, 1023)));
  }
}

// "512,498,530,501" -> [512, 498, 530, 501]. Anything else is ignored.
export function parseLine(line) {
  const parts = line.trim().split(",");
  if (parts.length !== 4 || !parts.every((p) => /^\d{1,4}$/.test(p.trim()))) return null;
  const n = parts.map(Number);
  return n.every((v) => v <= 1023) ? n : null;
}

// The real mat: Arduino over USB through the Web Serial API (Chrome or Edge on a computer).
export class ArduinoMat {
  kind = "mat"; label = "Arduino mat";
  static supported() { return "serial" in navigator; }
  async connect() {
    this.port = await navigator.serial.requestPort();
    await this.port.open({ baudRate: SERIAL_BAUD });
  }
  async start(cb, onLost) {
    this.running = true;
    const decoder = new TextDecoder();
    let buffer = "", why = null;
    try {
      this.reader = this.port.readable.getReader();
      while (this.running) {
        const { value, done } = await this.reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop().slice(-64);
        for (const line of lines) { const r = parseLine(line); if (r) cb(r); }
      }
    } catch (e) { why = e; }
    try { this.reader?.releaseLock(); await this.port.close(); } catch { /* cable already out */ }
    if (this.running) { this.running = false; onLost?.(why); }
  }
  async stop() { this.running = false; try { await this.reader?.cancel(); } catch { /* already closed */ } }
}
