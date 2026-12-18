import { Color } from './color';
import { clamp, lerp } from './geometry';
import { Materials, type MaterialOptions } from './material';

export interface Theme {
  dark:boolean; accent:Color; glassTint:number; adaptive:boolean; reduceTransparency:boolean; reduceMotion:boolean; increaseContrast:boolean;
  regular:MaterialOptions; clear:MaterialOptions; thick:MaterialOptions; lens:MaterialOptions; blob:MaterialOptions; blobLabels:MaterialOptions;
  controlHeight:number; spacing:number; bodySize:number; captionSize:number; titleSize:number;
}
export function createTheme(overrides: Partial<Theme> = {}): Theme {
  return { dark:false, accent:Color.BLUE, glassTint:.35, adaptive:true, reduceTransparency:false, reduceMotion:false, increaseContrast:false,
    regular:Materials.REGULAR, clear:Materials.CLEAR, thick:Materials.THICK, lens:Materials.LENS, blob:Materials.BLOB, blobLabels:Materials.BLOB_LABELS,
    controlHeight:36, spacing:10, bodySize:14, captionSize:12, titleSize:24, ...overrides };
}
export type Surface = { kind:'content'; dark:boolean } | { kind:'glass'; dark:number };
export function surfaceDarkness(surface: Surface) { return surface.kind === 'content' ? Number(surface.dark) : surface.dark; }
export function surfaceColor(surface: Surface, role:'text'|'secondary'|'tertiary'|'fill'|'strongFill'|'separator'|'thumb') {
  const d=surfaceDarkness(surface); const [a,b]=({ text:[Color.gray(.04),Color.gray(.99)], secondary:[Color.blackAlpha(.52),Color.whiteAlpha(.62)],
    tertiary:[Color.blackAlpha(.30),Color.whiteAlpha(.36)], fill:[Color.blackAlpha(.085),Color.whiteAlpha(.13)],
    strongFill:[Color.blackAlpha(.15),Color.whiteAlpha(.22)], separator:[Color.blackAlpha(.10),Color.whiteAlpha(.14)], thumb:[Color.WHITE,Color.gray(.96)] } as const)[role];
  return a.lerp(b,d);
}
export function themeTextColor(theme: Theme) { return Color.gray(theme.dark ? .97 : .04); }
export function themeBackgroundColor(theme: Theme) { return Color.gray(theme.dark ? .07 : .95); }
export function themeGlassTint(theme: Theme) { return theme.reduceTransparency ? 1 : clamp((theme.glassTint-.35)/.65); }
export function themeBlobVeil(theme: Theme) { return theme.reduceTransparency ? 1 : lerp(0, .75, clamp(theme.glassTint)); }
