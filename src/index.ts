/// <reference types="@webgpu/types" />

export { detectRenderMode } from './detect';
export type { RenderMode } from './detect';
export { Spring, Spring2d, SpringRect, SpringTuning } from './physics/spring';
export type { Tuning } from './physics/spring';
export { GlassStage } from './react/GlassStage';
export type { GlassStageProps } from './react/GlassStage';
export { useGlassEngine } from './react/useGlassEngine';
export type { GlassEngineOptions } from './react/useGlassEngine';
export type { GlassBackground, GlassFrame, GlassRect, GlassPanelShape, IGlassRenderer } from './renderers/types';
export type { PaintShape } from './renderers/types';
export { fill, gradient, stroke, shadow, line, arc } from './paint';
export { Canvas2dRenderer } from './renderers/canvas2d/Canvas2dRenderer';
export { WebGpuRenderer } from './renderers/webgpu/WebGpuRenderer';
export { paintCssGradient } from './renderers/gradient';
export { Color } from './color';
export { vec2, rect, lerp, clamp, rectCenter, unionRect, resolveCorner } from './geometry';
export type { Vec2, Rect, Corner } from './geometry';
export { Materials, blurMaterial, tintedMaterial, scaledMaterial, lerpMaterial, glass, glassGroup, glassBounds, glassCenter, setGlassPresence } from './material';
export type { MaterialOptions, MaterialOptions as Material, GlassElement, GlassElement as Glass, GlassShape } from './material';
export { createTheme, surfaceDarkness, surfaceColor, themeTextColor, themeBackgroundColor, themeGlassTint, themeBlobVeil } from './theme';
export type { Theme, Surface } from './theme';
