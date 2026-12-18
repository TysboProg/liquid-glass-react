export interface Vec2 { x: number; y: number }
export interface Rect { x: number; y: number; width: number; height: number }
export const vec2 = (x: number, y: number): Vec2 => ({ x, y });
export const rect = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));
export function rectCenter(r: Rect): Vec2 { return vec2(r.x + r.width / 2, r.y + r.height / 2); }
export function unionRect(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return rect(x, y, Math.max(a.x + a.width, b.x + b.width) - x, Math.max(a.y + a.height, b.y + b.height) - y);
}

/** Continuous corner styles used by the glass SDF shader. */
export type Corner = number | { kind: 'capsule' } | { kind: 'circular'; radius: number }
  | { kind: 'stretched'; base: Vec2; power: number };

export function resolveCorner(corner: Corner, width: number, height: number): { radius: Vec2; power: number } {
  const half = vec2(Math.max(0, Math.min(width, height) / 2), Math.max(0, Math.min(width, height) / 2));
  if (typeof corner === 'number') {
    const r = Math.min(corner, half.x); const want = r * 1.35;
    const k = clamp((half.x - r) / Math.max(want - r, 0.01));
    const radius = Math.max(0.01, lerp(Math.min(r, half.x), want, k));
    return { radius: vec2(radius, radius), power: lerp(2, 2.83, k) };
  }
  if (corner.kind === 'circular') return { radius: vec2(Math.min(corner.radius, half.x), Math.min(corner.radius, half.y)), power: 2 };
  if (corner.kind === 'stretched') {
    const base = resolveCorner({ kind: 'capsule' }, corner.base.x, corner.base.y).radius;
    return { radius: vec2(base.x * width / Math.max(corner.base.x, 0.1), base.y * height / Math.max(corner.base.y, 0.1)), power: corner.power };
  }
  const small = Math.min(width, height), large = Math.max(width, height);
  const k = clamp((large / Math.max(small, 0.1) - 1) / 0.3);
  const r = Math.min(small * 0.5 * 1.16, width * 0.5, height * 0.5);
  const radius = lerp(small * 0.5, r, k);
  return { radius: vec2(radius, radius), power: lerp(2, 2.18, k) };
}
