import { forwardRef, useRef } from 'react';
import type { ReactNode } from 'react';
import type { CSSProperties } from 'react';
import type { GlassBackground, GlassPanelShape, IGlassRenderer, PaintShape } from '../renderers/types';
import type { GlassElement } from '../material';
import type { Theme } from '../theme';
import { useGlassEngine } from './useGlassEngine';

export interface GlassStageProps {
  background?: GlassBackground;
  shapes?: readonly GlassPanelShape[];
  paintShapes?: readonly PaintShape[];
  elements?: readonly GlassElement[];
  theme?: Theme;
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
  onRenderer?: (mode: IGlassRenderer['mode']) => void;
  'aria-label'?: string;
}

/** Shared liquid-glass canvas with automatic WebGPU/Canvas 2D renderer selection. */
export const GlassStage = forwardRef<HTMLDivElement, GlassStageProps>(function GlassStage(
  { background, shapes, paintShapes, elements, theme, children, className, style, onRenderer, 'aria-label': ariaLabel = 'Liquid glass stage' }, forwardedRef,
) {
  const localRef = useRef<HTMLCanvasElement>(null);
  const fallbackRef = useRef<HTMLCanvasElement>(null);
  useGlassEngine(localRef, fallbackRef, { background, shapes, paintShapes, elements, theme, onRenderer });
  return <div ref={forwardedRef} className={className} style={{ position: 'relative', overflow: 'hidden', width: '100%', height: '100%', ...style }}>
    <canvas ref={localRef} aria-hidden="true" style={{ position: 'absolute', inset: 0, display: 'block', width: '100%', height: '100%' }} />
    <canvas ref={fallbackRef} aria-hidden="true" style={{ position: 'absolute', inset: 0, display: 'none', width: '100%', height: '100%' }} />
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'auto' }} aria-label={ariaLabel}>{children}</div>
  </div>;
});
