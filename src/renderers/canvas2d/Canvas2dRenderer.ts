import type { GlassFrame, GlassPanelShape, IGlassRenderer } from '../types';
import { paintCssGradient } from '../gradient';
import { resolveCorner } from '../../geometry';

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, radius);
  else {
    ctx.moveTo(x + radius, y); ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius); ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius); ctx.closePath();
  }
}

export class Canvas2dRenderer implements IGlassRenderer {
  readonly mode = 'canvas2d' as const;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly imageCache = new Map<string, HTMLImageElement>();
  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D is unavailable');
    this.ctx = ctx;
  }
  resize(width: number, height: number, dpr: number) {
    this.canvas.width = Math.max(1, Math.round(width * dpr));
    this.canvas.height = Math.max(1, Math.round(height * dpr));
    this.canvas.style.width = `${width}px`; this.canvas.style.height = `${height}px`;
  }
  render(frame: GlassFrame) {
    const { ctx } = this; const dpr = frame.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, frame.width, frame.height);
    const bg = frame.background;
    if (typeof bg === 'string') {
      if (/^(linear|radial)-gradient\(/i.test(bg)) { if (!paintCssGradient(ctx, bg, frame.width, frame.height)) { ctx.fillStyle = '#20242d'; ctx.fillRect(0, 0, frame.width, frame.height); } }
      else {
        let image = this.imageCache.get(bg);
        if (!image) { image = new Image(); image.src = bg; this.imageCache.set(bg, image); }
        if (image.complete && image.naturalWidth) ctx.drawImage(image, 0, 0, frame.width, frame.height);
        else { ctx.fillStyle = '#20242d'; ctx.fillRect(0, 0, frame.width, frame.height); }
      }
    } else if (bg && 'width' in bg && 'height' in bg) {
      try { ctx.drawImage(bg as CanvasImageSource, 0, 0, frame.width, frame.height); }
      catch { ctx.fillStyle = '#20242d'; ctx.fillRect(0, 0, frame.width, frame.height); }
    } else if (bg) {
      ctx.fillStyle = bg as CanvasGradient | CanvasPattern; ctx.fillRect(0, 0, frame.width, frame.height);
    } else {
      const gradient = ctx.createLinearGradient(0, 0, frame.width, frame.height);
      gradient.addColorStop(0, '#667085'); gradient.addColorStop(1, '#212936');
      ctx.fillStyle = gradient; ctx.fillRect(0, 0, frame.width, frame.height);
    }
    for (const shape of frame.paintShapes ?? []) this.drawPaintShape(shape);
    for (const shape of frame.shapes) this.drawShape(shape);
    for (const element of frame.elements ?? []) for (const shape of element.shapes) {
      const tint = shape.tint ?? element.material.tint;
      this.drawShape({ x: shape.rect.x, y: shape.rect.y, width: shape.rect.width, height: shape.rect.height,
        radius: typeof shape.corner === 'number' ? shape.corner : Math.min(shape.rect.width, shape.rect.height) / 2,
        blur: element.material.blur, opacity: element.presence, tint: tint?.toCss() ?? 'rgba(255,255,255,.2)' });
    }
  }
  private drawShape(shape: GlassPanelShape) {
    const { ctx } = this; const { x, y, width, height } = shape;
    ctx.save(); roundedRect(ctx, x, y, width, height, shape.radius ?? 24);
    ctx.shadowColor = shape.shadow ?? 'rgba(0,0,0,.2)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 8;
    ctx.fillStyle = shape.tint ?? `rgba(255,255,255,${shape.opacity ?? 0.2})`; ctx.fill();
    ctx.shadowColor = 'transparent';
    const highlight = ctx.createLinearGradient(x, y, x + width, y + height);
    highlight.addColorStop(0, 'rgba(255,255,255,.52)'); highlight.addColorStop(.45, 'rgba(255,255,255,.08)'); highlight.addColorStop(1, 'rgba(255,255,255,.22)');
    ctx.strokeStyle = highlight; ctx.lineWidth = 1; ctx.stroke();
    if ((shape.blur ?? 0) > 0) {
      // Canvas has no backdrop-filter primitive; this subtle overlay preserves the same surface geometry.
      ctx.globalAlpha = Math.min(.22, (shape.blur ?? 0) / 100);
      ctx.fillStyle = 'rgba(255,255,255,.16)'; roundedRect(ctx, x, y, width, height, shape.radius ?? 24); ctx.fill();
    }
    ctx.restore();
  }

  private drawPaintShape(shape: NonNullable<GlassFrame['paintShapes']>[number]) {
    const ctx = this.ctx;
    if (shape.kind === 'line') {
      ctx.save(); ctx.beginPath(); ctx.moveTo(shape.from.x, shape.from.y); ctx.lineTo(shape.to.x, shape.to.y);
      ctx.strokeStyle = shape.color.toCss(); ctx.lineWidth = shape.width ?? 1; ctx.lineCap = 'round'; ctx.stroke(); ctx.restore(); return;
    }
    if (shape.kind === 'arc') {
      ctx.save(); ctx.beginPath(); ctx.arc(shape.center.x, shape.center.y, shape.radius, shape.start, shape.start + shape.sweep);
      const g = ctx.createLinearGradient(shape.center.x - shape.radius, shape.center.y, shape.center.x + shape.radius, shape.center.y);
      g.addColorStop(0, shape.startColor.toCss()); g.addColorStop(1, shape.endColor.toCss());
      ctx.strokeStyle = g; ctx.lineWidth = shape.width; ctx.lineCap = 'round'; ctx.stroke(); ctx.restore(); return;
    }
    const { rect: r, color } = shape;
    const { radius } = resolveCorner(shape.corner ?? 0, r.width, r.height);
    ctx.save(); roundedRect(ctx, r.x, r.y, r.width, r.height, Math.max(radius.x, radius.y));
    ctx.shadowColor = shape.softness ? color.toCss() : 'transparent'; ctx.shadowBlur = (shape.softness ?? 0) * 2;
    if (shape.direction && shape.color2) {
      const dx = shape.direction.x * r.width, dy = shape.direction.y * r.height;
      const g = ctx.createLinearGradient(r.x, r.y, r.x + dx, r.y + dy);
      g.addColorStop(0, color.toCss()); g.addColorStop(1, shape.color2.toCss()); ctx.fillStyle = g;
    } else ctx.fillStyle = color.toCss();
    if ((shape.stroke ?? 0) > 0) { ctx.lineWidth = shape.stroke!; ctx.strokeStyle = ctx.fillStyle; ctx.stroke(); }
    else ctx.fill();
    ctx.restore();
  }
  destroy() { this.imageCache.clear(); /* 2D canvas resources are released with the canvas element. */ }
}
