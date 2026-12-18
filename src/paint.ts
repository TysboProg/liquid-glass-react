import { Color } from './color';
import type { Corner, Rect, Vec2 } from './geometry';
import type { PaintShape } from './renderers/types';

export function fill(rect: Rect, color: Color, corner: Corner = 0): PaintShape {
  return { kind: 'rect', rect, color, corner };
}
export function gradient(rect: Rect, start: Color, end: Color, direction: Vec2, corner: Corner = 0): PaintShape {
  return { kind: 'rect', rect, color: start, color2: end, direction, corner };
}
export function stroke(rect: Rect, color: Color, width: number, corner: Corner = 0): PaintShape {
  return { kind: 'rect', rect, color, corner, stroke: width };
}
export function shadow(rect: Rect, color: Color, softness: number, corner: Corner = 0): PaintShape {
  return { kind: 'rect', rect, color, corner, softness };
}
export function line(from: Vec2, to: Vec2, color: Color, width = 1): PaintShape {
  return { kind: 'line', from, to, color, width };
}
export function arc(center: Vec2, radius: number, width: number, start: number, sweep: number, startColor: Color, endColor: Color): PaintShape {
  return { kind: 'arc', center, radius, width, start, sweep, startColor, endColor };
}
