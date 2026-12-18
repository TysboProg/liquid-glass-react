export interface Tuning { response: number; damping: number }

export const SpringTuning = {
  SNAP: { response: 0.22, damping: 1 },
  SMOOTH: { response: 0.38, damping: 0.86 },
  PRESS: { response: 0.36, damping: 0.62 },
  BOUNCY: { response: 0.48, damping: 0.68 },
} satisfies Record<string, Tuning>;

/** Exact damped oscillator solution, ported from rust-glass::animation::Spring. */
export class Spring {
  value: number;
  velocity = 0;
  private started: boolean;
  static readonly PRECISION = 0.002;

  constructor(value?: number) {
    this.value = value ?? 0;
    this.started = value !== undefined;
  }

  step(target: number, tuning: Tuning = SpringTuning.SMOOTH, dt: number, precision = Spring.PRECISION): boolean {
    if (!this.started) { this.value = target; this.velocity = 0; this.started = true; return false; }
    const w = 2 * Math.PI / Math.max(tuning.response, 0.01);
    const z = Math.min(1, Math.max(0.05, tuning.damping));
    const x0 = this.value - target;
    const v0 = this.velocity;
    let x: number, v: number, reach: number;
    if (z > 0.999) {
      const c = v0 + w * x0, e = Math.exp(-w * dt);
      x = (x0 + c * dt) * e; v = (v0 - w * c * dt) * e;
      reach = Math.abs(x) + Math.abs(v + w * x) / (Math.E * w);
    } else {
      const wd = w * Math.sqrt(1 - z * z), e = Math.exp(-z * w * dt);
      const s = Math.sin(wd * dt), c = Math.cos(wd * dt);
      const b = (v0 + z * w * x0) / wd;
      x = e * (x0 * c + b * s);
      v = e * (v0 * c - (z * w * b + wd * x0) * s);
      reach = Math.hypot(x, (v + z * w * x) / wd);
    }
    this.value = target + x; this.velocity = v;
    if (reach < precision) { this.value = target; this.velocity = 0; return false; }
    return true;
  }

  set(value: number): void { this.value = value; this.velocity = 0; this.started = true; }
}

export class Spring2d {
  readonly x: Spring;
  readonly y: Spring;
  constructor(value?: { x: number; y: number }) { this.x = new Spring(value?.x); this.y = new Spring(value?.y); }
  get value() { return { x: this.x.value, y: this.y.value }; }
  step(target: { x: number; y: number }, tuning: Tuning, dt: number): boolean {
    const mx = this.x.step(target.x, tuning, dt), my = this.y.step(target.y, tuning, dt);
    return mx || my;
  }
  set(value: { x: number; y: number }) { this.x.set(value.x); this.y.set(value.y); }
}

export class SpringRect {
  readonly x: Spring; readonly y: Spring; readonly width: Spring; readonly height: Spring;
  constructor(rect?: GlassRect) {
    this.x = new Spring(rect?.x); this.y = new Spring(rect?.y);
    this.width = new Spring(rect?.width); this.height = new Spring(rect?.height);
  }
  step(target: GlassRect, tuning: Tuning, dt: number): boolean {
    const x = this.x.step(target.x, tuning, dt);
    const y = this.y.step(target.y, tuning, dt);
    const width = this.width.step(target.width, tuning, dt);
    const height = this.height.step(target.height, tuning, dt);
    return x || y || width || height;
  }
  get rect(): GlassRect { return { x: this.x.value, y: this.y.value, width: Math.max(1, this.width.value), height: Math.max(1, this.height.value) }; }
}

import type { GlassRect } from '../renderers/types';
