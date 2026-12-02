/** Squarified treemap (Bruls, Huizing & van Wijk). Pure; returns rectangles in the given box. */
export type Rect = { x: number; y: number; w: number; h: number };
export type Tile<T> = Rect & { item: T };

function worst(row: number[], side: number): number {
  const s = row.reduce((a, b) => a + b, 0);
  if (!s || !side) return Infinity;
  const max = Math.max(...row), min = Math.min(...row);
  return Math.max((side * side * max) / (s * s), (s * s) / (side * side * min));
}

export function squarify<T>(items: readonly T[], value: (t: T) => number, box: Rect): Tile<T>[] {
  const data = items.map(item => ({ item, v: Math.max(0, value(item)) })).filter(d => d.v > 0).sort((a, b) => b.v - a.v);
  const total = data.reduce((s, d) => s + d.v, 0);
  if (!total || box.w <= 0 || box.h <= 0) return [];
  const scale = (box.w * box.h) / total;
  const areas = data.map(d => d.v * scale);
  const out: Tile<T>[] = [];
  let { x, y, w, h } = box;
  let i = 0;
  while (i < areas.length) {
    const side = Math.min(w, h);
    const row: number[] = [areas[i]];
    let j = i + 1;
    while (j < areas.length && worst([...row, areas[j]], side) <= worst(row, side)) { row.push(areas[j]); j++; }
    const sum = row.reduce((a, b) => a + b, 0);
    if (w >= h) { // lay the row out as a column on the left
      const cw = sum / h; let cy = y;
      row.forEach((a, k) => { const ch = a / cw; out.push({ x, y: cy, w: cw, h: ch, item: data[i + k].item }); cy += ch; });
      x += cw; w -= cw;
    } else { // as a row on top
      const rh = sum / w; let cx = x;
      row.forEach((a, k) => { const cw = a / rh; out.push({ x: cx, y, w: cw, h: rh, item: data[i + k].item }); cx += cw; });
      y += rh; h -= rh;
    }
    i = j;
  }
  return out;
}
