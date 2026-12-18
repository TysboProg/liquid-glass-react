/** Paints common CSS linear/radial gradient strings into a 2D canvas. */
export function paintCssGradient(ctx: CanvasRenderingContext2D, css: string, width: number, height: number): boolean {
  const match = css.match(/^(linear|radial)-gradient\((.*)\)$/i);
  if (!match) return false;
  const parts = splitStops(match[2]);
  let gradient: CanvasGradient;
  if (match[1].toLowerCase() === 'linear') {
    const first = parts[0] ?? '';
    const angleMatch = first.match(/^(-?[\d.]+)deg$/);
    const direction = first.match(/^to\s+(right|left|top|bottom)(?:\s+(right|left|top|bottom))?$/i);
    let angle = angleMatch ? Number(angleMatch[1]) : direction
      ? ((direction[1].toLowerCase() === 'right' ? 90 : direction[1].toLowerCase() === 'left' ? 270 : direction[1].toLowerCase() === 'bottom' ? 180 : 0))
      : 180;
    if (direction?.[2]) angle += ['right','left'].includes(direction[2].toLowerCase()) ? 45 : -45;
    if (angleMatch || direction) parts.shift();
    const rad = angle * Math.PI / 180, dx = Math.sin(rad), dy = -Math.cos(rad);
    const extent = Math.abs(dx * width) + Math.abs(dy * height);
    gradient = ctx.createLinearGradient(width / 2 - dx * extent / 2, height / 2 - dy * extent / 2,
      width / 2 + dx * extent / 2, height / 2 + dy * extent / 2);
  } else {
    parts.shift();
    gradient = ctx.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, Math.hypot(width, height) / 2);
  }
  const stops = parts.map(parseStop).filter((stop): stop is { color: string; at?: number } => !!stop);
  if (!stops.length) return false;
  stops.forEach((stop, i) => gradient.addColorStop(stop.at ?? (stops.length === 1 ? 0 : i / (stops.length - 1)), stop.color));
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, width, height); return true;
}

function splitStops(input: string): string[] {
  const out: string[] = []; let depth = 0, start = 0;
  for (let i = 0; i < input.length; i++) {
    if (input[i] === '(') depth++;
    else if (input[i] === ')') depth--;
    else if (input[i] === ',' && depth === 0) { out.push(input.slice(start, i).trim()); start = i + 1; }
  }
  out.push(input.slice(start).trim()); return out;
}
function parseStop(value: string): { color: string; at?: number } | undefined {
  const match = value.match(/^(.*?)(?:\s+(-?[\d.]+)%)?$/);
  if (!match?.[1]) return undefined;
  return { color: match[1].trim(), at: match[2] === undefined ? undefined : Math.max(0, Math.min(1, Number(match[2]) / 100)) };
}
