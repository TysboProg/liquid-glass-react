import { useEffect, useRef } from 'react';
import { detectRenderMode } from '../detect';
import { Canvas2dRenderer } from '../renderers/canvas2d/Canvas2dRenderer';
import type { GlassBackground, GlassPanelShape, IGlassRenderer, PaintShape } from '../renderers/types';
import { WebGpuRenderer } from '../renderers/webgpu/WebGpuRenderer';
import { SpringRect, SpringTuning } from '../physics/spring';
import type { GlassElement } from '../material';
import type { Theme } from '../theme';

export interface GlassEngineOptions {
  background?: GlassBackground; shapes?: readonly GlassPanelShape[]; paintShapes?: readonly PaintShape[]; elements?: readonly GlassElement[]; theme?: Theme;
  onRenderer?: (mode: IGlassRenderer['mode']) => void;
}

export function useGlassEngine(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  fallbackCanvasRef: React.RefObject<HTMLCanvasElement | null>,
  options: GlassEngineOptions,
) {
  const optionsRef = useRef(options); optionsRef.current = options;
  useEffect(() => {
    const primaryCanvas = canvasRef.current, fallbackCanvas = fallbackCanvasRef.current;
    if (!primaryCanvas || !fallbackCanvas) return;
    let canvas = primaryCanvas;
    let renderer: IGlassRenderer | undefined; let raf = 0; let alive = true; let last = 0;
    const springs = new Map<string | number, SpringRect>();
    const resize = () => {
      if (!renderer) return;
      const rect = canvas.getBoundingClientRect(); renderer.resize(rect.width, rect.height, window.devicePixelRatio || 1);
    };
    const observer = new ResizeObserver(resize); observer.observe(primaryCanvas); observer.observe(fallbackCanvas);
    window.addEventListener('resize', resize);
    void detectRenderMode().then(async mode => {
      if (!alive) return;
      if (mode === 'webgpu') {
        try { renderer = await WebGpuRenderer.create(primaryCanvas); }
        catch { if (alive) { canvas = fallbackCanvas; renderer = new Canvas2dRenderer(fallbackCanvas); } }
      } else { canvas = fallbackCanvas; renderer = new Canvas2dRenderer(fallbackCanvas); }
      if (!alive || !renderer) { renderer?.destroy(); return; }
      primaryCanvas.style.display = canvas === primaryCanvas ? 'block' : 'none';
      fallbackCanvas.style.display = canvas === fallbackCanvas ? 'block' : 'none';
      optionsRef.current.onRenderer?.(renderer.mode); resize();
      const tick = (time: number) => {
        if (!alive || !renderer) return;
        const dt = last ? Math.min((time - last) / 1000, 0.05) : 0; last = time;
        const rect = canvas.getBoundingClientRect();
        const tuning = optionsRef.current.theme?.reduceMotion ? SpringTuning.SNAP : SpringTuning.SMOOTH;
        const liveSpringKeys = new Set<string | number>();
        const animatedShapes = (optionsRef.current.shapes ?? []).map((shape, index) => {
          const key = `panel:${shape.id ?? index}`; liveSpringKeys.add(key);
          let spring = springs.get(key);
          if (!spring) { spring = new SpringRect(shape); springs.set(key, spring); }
          else spring.step(shape, tuning, dt);
          return { ...shape, ...spring.rect };
        });
        const animatedElements = (optionsRef.current.elements ?? []).map((element, index) => ({ ...element,
          shapes: element.shapes.map((shape, shapeIndex) => {
            const key = `glass:${element.id ?? index}:${shapeIndex}`;
            liveSpringKeys.add(key);
            let spring = springs.get(key);
            if (!spring) { spring = new SpringRect(shape.rect); springs.set(key, spring); }
            else spring.step(shape.rect, tuning, dt);
            return { ...shape, rect: spring.rect };
          }),
        }));
        for (const key of springs.keys()) if (!liveSpringKeys.has(key)) springs.delete(key);
        renderer.render({ width: rect.width, height: rect.height, dpr: window.devicePixelRatio || 1, time: time / 1000,
          background: optionsRef.current.background, shapes: animatedShapes, paintShapes: optionsRef.current.paintShapes,
          elements: animatedElements, theme: optionsRef.current.theme });
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
    return () => { alive = false; cancelAnimationFrame(raf); observer.disconnect(); window.removeEventListener('resize', resize); renderer?.destroy(); };
  }, [canvasRef, fallbackCanvasRef]);
}
