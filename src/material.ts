import { Color } from './color';
import { clamp, lerp, rectCenter, type Rect, type Vec2 } from './geometry';

export interface MaterialOptions {
  refraction: number; depth: number; outerRefraction: number; outerDepth: number;
  pinch: number; pinchWidth: number; sideways: number; dispersion: number; cornerDispersion: number;
  blur: number; magnify: number; lightRange: [number, number]; darkRange: [number, number]; saturation: number;
  rim: number; rimWidth: number; rimBase: number; darkEdge: number; lightSpill: number;
  innerGlow: number; innerShadow: number; shadow: number; shadowRadius: number; shadowY: number; shadowTint: number;
  tint?: Color; tintFollow: number; glassTintResponse: number; liquidity: number;
}
const regular: MaterialOptions = {
  refraction:17, depth:13, outerRefraction:3, outerDepth:4, pinch:0, pinchWidth:20, sideways:0,
  dispersion:.1, cornerDispersion:0, blur:4.2, magnify:1, lightRange:[.62,1], darkRange:[.06,.52], saturation:1.45,
  rim:.75, rimWidth:.8, rimBase:.34, darkEdge:.22, lightSpill:.18, innerGlow:.16, innerShadow:.05,
  shadow:.16, shadowRadius:16, shadowY:6, shadowTint:.35, tint:undefined, tintFollow:1, glassTintResponse:1, liquidity:.5,
};
const material = (overrides: Partial<MaterialOptions> = {}): MaterialOptions => ({ ...regular, ...overrides,
  lightRange: overrides.lightRange ?? [...regular.lightRange], darkRange: overrides.darkRange ?? [...regular.darkRange] });
const lens = material({ refraction:20, depth:9.4, outerRefraction:6, outerDepth:1.6, dispersion:.17, blur:0, lightRange:[.15,1], darkRange:[.06,1], saturation:1.06, rim:1, rimWidth:.75, rimBase:.06, darkEdge:.92, lightSpill:0, innerGlow:.2, innerShadow:.09, shadow:.17, shadowRadius:9, shadowY:5, shadowTint:.95, glassTintResponse:0 });
const blob = material({ ...lens, refraction:24, depth:8, outerRefraction:0, outerDepth:2, pinch:6, pinchWidth:26, dispersion:1.2, cornerDispersion:.3, lightRange:[0,1], darkRange:[0,1], saturation:1.05, rim:.55, rimWidth:.6, rimBase:.12, darkEdge:0, innerGlow:.05, innerShadow:0, shadow:.13, shadowRadius:11, shadowY:5, shadowTint:.2 });
const blobLabels = material({ ...blob, refraction:23, depth:16, outerRefraction:0, pinch:0, sideways:.5, dispersion:.18, cornerDispersion:0, saturation:1, innerGlow:0, shadow:0 });
export const Materials = {
  REGULAR: material(),
  CLEAR: material({ refraction:24, depth:18, outerRefraction:4, dispersion:.2, blur:.5, lightRange:[.1,1], darkRange:[.04,.92], saturation:1.25, rim:.85, innerGlow:.12, innerShadow:.07 }),
  THICK: material({ refraction:34, depth:26, outerRefraction:4, outerDepth:5, dispersion:.1, blur:11, lightRange:[.68,1], darkRange:[.09,.44], saturation:1.6, shadow:.26, shadowRadius:34, shadowY:14, lightSpill:.26, innerGlow:.1 }),
  LENS: lens,
  BLOB: blob,
  BLOB_LABELS: blobLabels,
};

export function blurMaterial(radius: number): MaterialOptions {
  return material({ refraction:0, depth:.1, outerRefraction:0, outerDepth:.1, pinch:0, dispersion:0, cornerDispersion:0,
    blur:radius, lightRange:[0,1], darkRange:[0,1], saturation:1, rim:0, rimBase:0, darkEdge:0, lightSpill:0,
    innerGlow:0, innerShadow:0, shadow:0, shadowRadius:0, shadowY:0, shadowTint:0, glassTintResponse:0 });
}
export function tintedMaterial(base: MaterialOptions, tint: Color): MaterialOptions { return { ...base, tint }; }
export function scaledMaterial(base: MaterialOptions, k: number): MaterialOptions {
  return { ...base, refraction:base.refraction*k, depth:base.depth*k, outerRefraction:base.outerRefraction*k,
    outerDepth:base.outerDepth*k, pinch:base.pinch*k, pinchWidth:base.pinchWidth*k,
    rimWidth:base.rimWidth*Math.sqrt(Math.max(k,1)), shadowRadius:base.shadowRadius*k, shadowY:base.shadowY*k };
}
export function lerpMaterial(a: MaterialOptions, b: MaterialOptions, t: number): MaterialOptions {
  const out = { ...a } as MaterialOptions;
  for (const key of Object.keys(a) as (keyof MaterialOptions)[]) {
    const av = a[key], bv = b[key];
    if (typeof av === 'number' && typeof bv === 'number') (out[key] as number) = lerp(av,bv,t);
  }
  out.lightRange = [lerp(a.lightRange[0],b.lightRange[0],t),lerp(a.lightRange[1],b.lightRange[1],t)];
  out.darkRange = [lerp(a.darkRange[0],b.darkRange[0],t),lerp(a.darkRange[1],b.darkRange[1],t)];
  out.tint = a.tint && b.tint ? a.tint.lerp(b.tint,t) : a.tint ? a.tint.fade(1-t) : b.tint?.fade(t);
  return out;
}

export interface GlassShape { rect: Rect; corner: import('./geometry').Corner; tint?: Color }
export interface GlassElement {
  id?: string | number;
  shapes: GlassShape[]; material: MaterialOptions; fuse: number; presence: number; darkness?: number;
  shadowBoost: number; brightness: number; lightBend: number; glow?: { position: Vec2; strength: number };
}
export function glass(rect: Rect, corner: GlassShape['corner'], mat: MaterialOptions = Materials.REGULAR): GlassElement {
  return { shapes:[{ rect, corner }], material:mat, fuse:12, presence:1, shadowBoost:0, brightness:0, lightBend:0 };
}
export function glassGroup(shapes: GlassShape[], mat: MaterialOptions = Materials.REGULAR): GlassElement {
  return { ...glass(shapes[0]?.rect ?? {x:0,y:0,width:0,height:0}, shapes[0]?.corner ?? 0, mat), shapes };
}
export function glassBounds(element: GlassElement): Rect {
  if (!element.shapes.length) return {x:0,y:0,width:0,height:0};
  const xs=element.shapes.map(s=>s.rect.x), ys=element.shapes.map(s=>s.rect.y);
  const right=Math.max(...element.shapes.map(s=>s.rect.x+s.rect.width)), bottom=Math.max(...element.shapes.map(s=>s.rect.y+s.rect.height));
  const x=Math.min(...xs), y=Math.min(...ys); return {x,y,width:right-x,height:bottom-y};
}
export const glassCenter = (element: GlassElement) => rectCenter(glassBounds(element));
export function setGlassPresence(element: GlassElement, value: number) { return { ...element, presence:clamp(value) }; }
