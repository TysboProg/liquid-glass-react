import { clamp, lerp } from './geometry';

/** sRGB color with straight (non-premultiplied) alpha. */
export class Color {
  constructor(public r: number, public g: number, public b: number, public a = 1) {}
  static readonly TRANSPARENT = new Color(0, 0, 0, 0);
  static readonly WHITE = new Color(1, 1, 1);
  static readonly BLACK = new Color(0, 0, 0);
  static readonly BLUE = Color.hex(0x0a84ff); static readonly GREEN = Color.hex(0x34c759);
  static readonly RED = Color.hex(0xff3b30); static readonly ORANGE = Color.hex(0xff9500);
  static readonly YELLOW = Color.hex(0xffcc00); static readonly PINK = Color.hex(0xff2d6f);
  static readonly PURPLE = Color.hex(0xaf52de); static readonly TEAL = Color.hex(0x30b0c7);
  static readonly INDIGO = Color.hex(0x5856d6);
  static rgba(r: number, g: number, b: number, a: number) { return new Color(r, g, b, a); }
  static rgb(r: number, g: number, b: number) { return new Color(r, g, b); }
  static hex(rgb: number) { return Color.rgb(((rgb >>> 16) & 255) / 255, ((rgb >>> 8) & 255) / 255, (rgb & 255) / 255); }
  static gray(level: number) { return Color.rgb(level, level, level); }
  static blackAlpha(alpha: number) { return Color.rgba(0, 0, 0, alpha); }
  static whiteAlpha(alpha: number) { return Color.rgba(1, 1, 1, alpha); }
  alpha(alpha: number) { return new Color(this.r, this.g, this.b, alpha); }
  fade(factor: number) { return new Color(this.r, this.g, this.b, this.a * factor); }
  lerp(other: Color, t: number) { return new Color(lerp(this.r, other.r, t), lerp(this.g, other.g, t), lerp(this.b, other.b, t), lerp(this.a, other.a, t)); }
  luma() { return 0.299 * this.r + 0.587 * this.g + 0.114 * this.b; }
  toArray(): [number, number, number, number] { return [this.r, this.g, this.b, this.a]; }
  toHex() { const b = (v: number) => Math.round(clamp(v) * 255); return (b(this.r) << 16) | (b(this.g) << 8) | b(this.b); }
  toCss() { return `rgba(${Math.round(this.r * 255)}, ${Math.round(this.g * 255)}, ${Math.round(this.b * 255)}, ${this.a})`; }
  static fromHsv(hue: number, saturation: number, value: number) {
    const h = ((hue % 1 + 1) % 1) * 6, i = Math.floor(h), f = h - i;
    const p = value * (1 - saturation), q = value * (1 - saturation * f), t = value * (1 - saturation * (1 - f));
    switch (i) { case 0: return Color.rgb(value, t, p); case 1: return Color.rgb(q, value, p); case 2: return Color.rgb(p, value, t); case 3: return Color.rgb(p, q, value); case 4: return Color.rgb(t, p, value); default: return Color.rgb(value, p, q); }
  }
  toHsv(): [number, number, number] {
    const max = Math.max(this.r, this.g, this.b), min = Math.min(this.r, this.g, this.b), d = max - min;
    const h = d < 1e-5 ? 0 : max === this.r ? (((this.g - this.b) / d % 6) + 6) % 6 / 6 : max === this.g ? ((this.b - this.r) / d + 2) / 6 : ((this.r - this.g) / d + 4) / 6;
    return [h, max < 1e-5 ? 0 : d / max, max];
  }
}
