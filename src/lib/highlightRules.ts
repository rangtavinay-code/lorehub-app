// Highlight maths and merging. No phone imports, so it can be tested with node.
// A highlight is one rectangle in fractions (0 to 1) of the page picture. A free drawn
// one also has a path: x, y, x, y... from 0 to UNIT inside that rectangle.
export type Rect = { x: number; y: number; w: number; h: number };
export type MarkStyle = "marker" | "underline" | "box";
export type Ink = {
  style: MarkStyle;
  color: string; // "#RRGGBB"
  size: number; // thickness of the marker or line, fraction of the page's width
  alpha: number; // darkness, 0 to 1
};
export type Shape = Rect & Ink & { page: number; path: number[] | null }; // page from 0
export type Mark = Shape & { id: string; note: string | null };
export type Frame = { cx: number; cy: number; w: number; h: number }; // the page picture on the screen
export type Point = { x: number; y: number };
export type Grip = "start" | "end" | "move";

export const UNIT = 10000;
export const MAX_POINTS = 200; // the same as the API
const GRIP_OUT = 18; // handles sit this far outside
const GRIP_REACH = 22;
const GRIP_EDGE = 13; // and at least this far from the screen's sides
const SLACK = 12; // a free line settles this far behind the finger, so small shakes don't stay in it
const DRIFT = 10; // up or down by less than this is only a finger going sideways
const MIN = { w: 0.012, h: 0.006 };
const UNDER_H = 0.018; // an underline's rectangle is about one text line high

// Thinnest and thickest.
export const LIMITS: Record<MarkStyle, [number, number]> = { marker: [0.012, 0.1], underline: [0.002, 0.02], box: [0.002, 0.02] };
export const DEFAULTS: Record<MarkStyle, { size: number; alpha: number }> = {
  marker: { size: 0.026, alpha: 0.35 },
  underline: { size: 0.005, alpha: 1 },
  box: { size: 0.005, alpha: 1 },
};

export function toPage(p: Point, f: Frame): Point {
  "worklet";
  return { x: (p.x - f.cx) / f.w + 0.5, y: (p.y - f.cy) / f.h + 0.5 };
}

export function toScreen(r: Rect, f: Frame): Rect {
  "worklet";
  return { x: f.cx + (r.x - 0.5) * f.w, y: f.cy + (r.y - 0.5) * f.h, w: r.w * f.w, h: r.h * f.h };
}

export function limit(n: number, min: number, max: number) {
  "worklet";
  return Math.min(max, Math.max(min, n));
}

/** Rectangle between two points, cut off at the page's edges. null = too small, an accidental touch. */
export function between(a: Point, b: Point): Rect | null {
  "worklet";
  const x = limit(Math.min(a.x, b.x), 0, 1);
  const y = limit(Math.min(a.y, b.y), 0, 1);
  const w = limit(Math.max(a.x, b.x), 0, 1) - x;
  const h = limit(Math.max(a.y, b.y), 0, 1) - y;
  return w < MIN.w || h < MIN.h - 1e-9 ? null : { x, y, w, h };
}

/** A level stroke. The pointer is the middle of a marker, and the line of an underline. */
export function stroke(fromX: number, toX: number, y: number, ink: Ink, ratio: number): Rect | null {
  "worklet";
  const under = ink.style === "underline";
  const thick = under ? UNDER_H : Math.max(MIN.h, ink.size / ratio);
  const top = limit(under ? y - thick : y - thick / 2, 0, 1 - thick);
  return between({ x: fromX, y: top }, { x: toX, y: top + thick });
}

/** Where the settled part of a free line goes next: pulled towards the finger. null = stay. Both on the screen. */
export function pull(pen: Point, finger: Point): Point | null {
  "worklet";
  const away = Math.hypot(finger.x - pen.x, finger.y - pen.y);
  if (away < SLACK + 2) return null;
  const part = 1 - SLACK / away;
  return { x: pen.x + (finger.x - pen.x) * part, y: pen.y + (finger.y - pen.y) * part };
}

/** A free drawn line (x, y, x, y... from 0 to UNIT of the whole page) ready to save:
 *  fewer points, inside their own rectangle. gap: between points, fraction of the page's width. */
export function pack(line: number[], gap: number, ratio: number): (Rect & { path: number[] }) | null {
  let kept: number[] = [];
  for (let far = gap * UNIT; ; far *= 1.4) {
    kept = line.slice(0, 2);
    for (let i = 2; i < line.length; i += 2) {
      const away = Math.hypot(line[i] - kept[kept.length - 2], (line[i + 1] - kept[kept.length - 1]) * ratio);
      if (away >= far || i === line.length - 2) kept.push(line[i], line[i + 1]);
    }
    if (kept.length <= MAX_POINTS * 2) break;
  }
  const xs = kept.filter((_, i) => i % 2 === 0).map((n) => limit(n / UNIT, 0, 1));
  const ys = kept.filter((_, i) => i % 2 === 1).map((n) => limit(n / UNIT, 0, 1));
  const side = (all: number[], min: number) => {
    const from = Math.min(...all);
    const size = Math.max(...all) - from;
    return size >= min ? { at: from, size } : { at: limit(from + size / 2 - min / 2, 0, 1 - min), size: min }; // a flat line
  };
  const wide = Math.max(...xs) - Math.min(...xs);
  const high = Math.max(...ys) - Math.min(...ys);
  if (xs.length < 2 || Math.hypot(wide, high * ratio) < MIN.w) return null;
  const h = side(xs, MIN.w);
  const v = side(ys, MIN.h);
  const unit = (n: number) => limit(Math.round(n * UNIT), 0, UNIT);
  return { x: h.at, y: v.at, w: h.size, h: v.size, path: xs.flatMap((x, i) => [unit((x - h.at) / h.size), unit((ys[i] - v.at) / v.size)]) };
}

/** The path as an SVG line, smooth, with its rectangle placed at `box`. */
export function pathLine(path: number[], box: Rect): string {
  "worklet";
  const x = (i: number) => Math.round((box.x + (path[i] / UNIT) * box.w) * 100) / 100;
  const y = (i: number) => Math.round((box.y + (path[i + 1] / UNIT) * box.h) * 100) / 100;
  let d = `M${x(0)} ${y(0)}`;
  for (let i = 2; i < path.length - 2; i += 2) d += `Q${x(i)} ${y(i)} ${(x(i) + x(i + 2)) / 2} ${(y(i) + y(i + 2)) / 2}`;
  const last = path.length - 2;
  return `${d}L${x(last)} ${y(last)}`;
}

// Worklets must stand above the worklets that use them, or the app crashes on start.
export function isLevel(m: Shape) {
  "worklet";
  return !m.path && m.style !== "box";
}
export function isFree(m: Shape) {
  "worklet";
  return !!m.path && m.style !== "box";
}
/** Handles on its left and right: level, or drawn freely along a text line. */
export function isLong(m: Shape) {
  "worklet";
  return isLevel(m) || (isFree(m) && m.w > m.h * 4);
}

/** How far a handle goes up or down, on the screen. A long highlight stays level until the finger means it. */
export function upDown(m: Shape, grip: Grip, dy: number) {
  "worklet";
  return grip === "move" || !isLong(m) ? dy : dy - limit(dy, -DRIFT, DRIFT);
}

/** The rectangle after dragging it, or one handle, by (dx, dy). Up and down: a straight marker
 *  gets taller, to cover more lines; an underline or a long free line moves as a whole. */
export function adjust(m: Shape, grip: Grip, dx: number, dy: number): Rect {
  "worklet";
  const { x, y, w, h } = m;
  if (grip === "move") return { x: limit(x + dx, 0, 1 - w), y: limit(y + dy, 0, 1 - h), w, h };
  const asOne = isLong(m) && !(isLevel(m) && m.style === "marker");
  const down = asOne ? 0 : dy;
  const at = asOne ? limit(y + dy, 0, 1 - h) : y;
  if (grip === "start") {
    const left = limit(x + dx, 0, x + w - MIN.w);
    const top = down ? limit(y + down, 0, y + h - MIN.h) : at;
    return { x: left, y: top, w: x + w - left, h: down ? y + h - top : h };
  }
  return { x, y: at, w: limit(w + dx, MIN.w, 1 - x), h: down ? limit(h + down, MIN.h, 1 - y) : h };
}

/** Where the handles are: beside a long highlight (a straight marker: at its top left and bottom right), else at two corners. width: of the reading
 *  area; a highlight that reaches the side keeps its handle on the screen. */
export function gripsOf(m: Shape, f: Frame, width: number): { start: Point; end: Point } {
  "worklet";
  const b = toScreen(m, f);
  const inside = (x: number, edge: number) => (edge < 0 || edge > width ? x : limit(x, GRIP_EDGE, width - GRIP_EDGE));
  const thick = isFree(m) ? (m.size * f.w) / 2 : 0; // a free line sticks out of its rectangle
  if (isLong(m)) {
    const marker = isLevel(m) && m.style === "marker"; // so the finger stays on the edge it pulls
    const y = b.y + (isLevel(m) ? b.h : b.h / 2);
    const side = GRIP_OUT + thick;
    return { start: { x: inside(b.x - side, b.x), y: marker ? b.y : y }, end: { x: inside(b.x + b.w + side, b.x + b.w), y } };
  }
  const out = GRIP_OUT * 0.7 + thick;
  return { start: { x: inside(b.x - out, b.x), y: b.y - out }, end: { x: inside(b.x + b.w + out, b.x + b.w), y: b.y + b.h + out } };
}

/** Is a screen point on the highlight, or within `pad` of it? */
export function touches(p: Point, m: Shape, f: Frame, pad: number): boolean {
  "worklet";
  const b = toScreen(m, f);
  const reach = pad + (isFree(m) ? (m.size * f.w) / 2 : 0);
  if (p.x < b.x - reach || p.x > b.x + b.w + reach || p.y < b.y - reach || p.y > b.y + b.h + reach) return false;
  if (!isFree(m) || !m.path) return true;
  // Free drawn: on the line itself, so the inside of a big circle stays usable.
  for (let i = 0; i < m.path.length - 2; i += 2) {
    const ax = b.x + (m.path[i] / UNIT) * b.w;
    const ay = b.y + (m.path[i + 1] / UNIT) * b.h;
    const dx = b.x + (m.path[i + 2] / UNIT) * b.w - ax;
    const dy = b.y + (m.path[i + 3] / UNIT) * b.h - ay;
    const t = limit(((p.x - ax) * dx + (p.y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    if (Math.hypot(p.x - ax - t * dx, p.y - ay - t * dy) <= reach) return true;
  }
  return false;
}

/** What a finger on the selected highlight holds. */
export function gripAt(p: Point, m: Shape, f: Frame, width: number): Grip | null {
  "worklet";
  const g = gripsOf(m, f, width);
  const start = Math.hypot(p.x - g.start.x, p.y - g.start.y);
  const end = Math.hypot(p.x - g.end.x, p.y - g.end.y);
  if (Math.min(start, end) <= GRIP_REACH) return start < end ? "start" : "end";
  return touches(p, m, f, 5) ? "move" : null;
}

/** The tapped highlight; the smallest, so one inside a box can be picked. p: on the screen. */
export function markAt(marks: Mark[], page: number, p: Point, f: Frame): Mark | null {
  const hit = marks.filter((m) => m.page === page && touches(p, m, f, 8));
  return hit.sort((a, b) => a.w * a.h - b.w * b.h)[0] ?? null;
}

/** A highlight with another look. A level marker's size is its height. */
export function restyle(m: Mark, patch: Partial<Ink>, ratio: number): Mark {
  const next = { ...m, ...patch };
  if (patch.size === undefined || !isLevel(next) || next.style !== "marker" || patch.style) return next;
  const h = Math.max(MIN.h, patch.size / ratio);
  return { ...next, h, y: limit(m.y + m.h / 2 - h / 2, 0, 1 - h) };
}

/** Highlights saved before size, darkness and free drawing existed. */
export const whole = (m: Mark): Mark => ({
  ...m,
  size: m.size ?? DEFAULTS[m.style].size,
  alpha: m.alpha ?? DEFAULTS[m.style].alpha,
  path: m.path ?? null,
});

/** The list with one highlight added, replaced or (null) removed. */
export const place = (marks: Mark[], id: string, to: Mark | null): Mark[] => {
  if (!to) return marks.filter((m) => m.id !== id);
  return marks.some((m) => m.id === id) ? marks.map((m) => (m.id === id ? to : m)) : [...marks, to];
};

/** The server's list, except where this phone has a change it has not sent yet. */
export const mergeMarks = (server: Mark[], local: Mark[], unsent: Set<string>) => [
  ...server.filter((m) => !unsent.has(m.id)),
  ...local.filter((m) => unsent.has(m.id)),
];

// ---- The ring of tool buttons ----

export type Pill = { w: number; h: number }; // a round button, or a "sausage" of several, always lying flat
export type RingSize = { radius: number; ring: number; gap: number; pad: number; button: number };
// radius: the first arc's distance from the big button's middle; ring: from one arc to the next;
// gap: between neighbours on an arc; pad: from the area's edges; button: the big button's half.
export const RING: RingSize = { radius: 70, ring: 52, gap: 8, pad: 6, button: 28 };
const CLEAR = 4; // the least space left between any two of them

/** How far apart two flat pills are (0 or less = touching). A pill is a line with round ends. */
export function pillGap(a: Point, pa: Pill, b: Point, pb: Pill) {
  const dx = Math.max(0, Math.abs(a.x - b.x) - (pa.w - pa.h) / 2 - (pb.w - pb.h) / 2);
  return Math.hypot(dx, a.y - b.y) - pa.h / 2 - pb.h / 2;
}

/**
 * Where the tool buttons go around the big round one at c: one arc per list, each further
 * out, all facing the open part of the area. Spots are middles. Nothing past the area's
 * edges, on the big button or on another. The smallest radius that fits wins, then the
 * smallest turn away from "straight at the middle of the area".
 */
export function ringSpots(c: Point, rings: Pill[][], area: { w: number; h: number }, size: RingSize = RING): Point[][] {
  const { radius, ring, gap, pad, button } = size;
  const all = rings.flat();
  const fits = (spots: Point[][]) => {
    const flat = spots.flat();
    return flat.every((q, i) => {
      const p = all[i];
      if (q.x - p.w / 2 < pad || q.x + p.w / 2 > area.w - pad || q.y - p.h / 2 < pad || q.y + p.h / 2 > area.h - pad) return false;
      if (pillGap(q, p, c, { w: button * 2, h: button * 2 }) < CLEAR) return false;
      for (let j = i + 1; j < flat.length; j++) if (pillGap(q, p, flat[j], all[j]) < CLEAR) return false;
      return true;
    });
  };
  const base = Math.atan2(area.h / 2 - c.y, area.w / 2 - c.x);
  // Laid out by width along each arc, centred on the facing direction.
  const arcs = (r0: number, apart: number, turn: number) =>
    rings.map((pills, k) => {
      const r = r0 + k * apart;
      let along = -(pills.reduce((sum, p) => sum + p.w, 0) + gap * (pills.length - 1)) / 2;
      return pills.map((p) => {
        const a = base + turn + (along + p.w / 2) / r;
        along += p.w + gap;
        return { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) };
      });
    });
  // A flat sausage on a slanted arc reaches the next arc, so arcs may also move apart.
  for (let r = radius; r <= radius + 200; r += 8)
    for (let apart = ring; apart <= ring + (rings.length > 1 ? 48 : 0); apart += 12)
      for (let t = 0; t <= 90; t += 6)
        for (const turn of t ? [t, -t] : [0]) {
          const spots = arcs(r, apart, (turn * Math.PI) / 180);
          if (fits(spots)) return spots;
        }
  // ponytail: nothing fits (phone held sideways, big ring in a corner): squeeze the nearest arcs inside
  return arcs(radius, ring, 0).map((a, k) => a.map((q, i) => {
    const p = rings[k][i];
    return { x: limit(q.x, pad + p.w / 2, area.w - pad - p.w / 2), y: limit(q.y, pad + p.h / 2, area.h - pad - p.h / 2) };
  }));
}
