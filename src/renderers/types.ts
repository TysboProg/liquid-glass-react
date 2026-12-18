import type { GlassElement } from '../material';
import type { Theme } from '../theme';
import type { Color } from '../color';
import type { Corner, Rect, Vec2 } from '../geometry';

export interface GlassRect { x: number; y: number; width: number; height: number }
/** Lightweight rounded panel shape for the Canvas fallback and simple demos. */
export interface GlassPanelShape extends GlassRect {
  id?: string | number;
  radius?: number;
  blur?: number;
  opacity?: number;
  tint?: string;
  shadow?: string;
}
/** Basic Rust shape.wgsl primitive used for non-glass scene content. */
export type PaintShape =
  | { kind: 'rect'; rect: Rect; color: Color; color2?: Color; direction?: Vec2; corner?: Corner; stroke?: number; softness?: number }
  | { kind: 'line'; from: Vec2; to: Vec2; color: Color; width?: number }
  | { kind: 'arc'; center: Vec2; radius: number; start: number; sweep: number; width: number; startColor: Color; endColor: Color };
export type GlassBackground = CanvasImageSource | string | CanvasGradient | CanvasPattern | null;
export interface GlassFrame {
  width: number; height: number; dpr: number; time: number;
  background?: GlassBackground;
  shapes: readonly GlassPanelShape[];
  paintShapes?: readonly PaintShape[];
  elements?: readonly GlassElement[];
  theme?: Theme;
}
export interface IGlassRenderer {
  readonly mode: 'webgpu' | 'canvas2d';
  resize(width: number, height: number, dpr: number): void;
  render(frame: GlassFrame): void;
  destroy(): void;
}
