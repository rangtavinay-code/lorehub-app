// Run: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULTS, MAX_POINTS, RING, UNIT, adjust, between, gripAt, gripsOf, upDown, markAt, mergeMarks, pack, pathLine, place, pull, pillGap, restyle, ringSpots, stroke, toPage, toScreen, whole,
  type Ink, type Mark,
} from "./highlightRules.ts";

const near = (a: number, b: number, d = 1e-9) => assert.ok(Math.abs(a - b) <= d, `${a} is not ${b}`);
const ratio = 850 / 600;
const frame = { cx: 150, cy: 400, w: 600, h: 850 }; // zoomed: wider than the screen
const ink = (style: Ink["style"], size = DEFAULTS[style].size): Ink => ({ style, color: "#FFC828", size, alpha: 0.35 });
const mark = (id: string, r: Partial<Mark> = {}): Mark => ({ id, page: 0, ...ink("marker"), path: null, note: null, x: 0.2, y: 0.2, w: 0.4, h: 0.02, ...r });
// A circle in the middle of the page, as drawn by a finger.
const circle = Array.from({ length: 721 }, (_, i) => [0.5 + 0.3 * Math.cos((i * Math.PI) / 360), 0.5 + 0.2 * Math.sin((i * Math.PI) / 360)]).flat().map((n) => n * UNIT);

test("screen to page and back", () => {
  const s = toScreen({ x: 0.3, y: 0.6, w: 0.2, h: 0.1 }, frame);
  const p = toPage({ x: s.x, y: s.y }, frame);
  near(p.x, 0.3);
  near(p.y, 0.6);
  near(s.w, 120);
});

test("strokes are level, work both ways and stay on the page", () => {
  const a = stroke(0.2, 0.6, 0.5, ink("marker", 0.03), ratio)!;
  assert.deepEqual(a, stroke(0.6, 0.2, 0.5, ink("marker", 0.03), ratio));
  near(a.y + a.h / 2, 0.5);
  near(a.h * ratio, 0.03);
  const u = stroke(0.2, 0.6, 0.5, ink("underline"), ratio)!;
  near(u.y + u.h, 0.5);
  const edge = stroke(0.9, 1.4, 1.2, ink("marker"), ratio)!;
  near(edge.x + edge.w, 1);
  near(edge.y + edge.h, 1);
  assert.ok(stroke(0.2, 0.6, 0.5, ink("marker", 0.012), 3), "thinnest stroke on a tall page still draws");
  assert.equal(stroke(0.5, 0.505, 0.5, ink("marker"), ratio), null);
  assert.equal(between({ x: 1.1, y: 0.1 }, { x: 1.5, y: 0.5 }), null);
});

test("free drawing is saved small and in the same place", () => {
  const c = pack(circle, 0.001, ratio)!;
  assert.ok(c.path.length <= MAX_POINTS * 2 && c.path.length % 2 === 0);
  assert.ok(c.path.every((n) => Number.isInteger(n) && n >= 0 && n <= UNIT));
  near(c.x, 0.2, 0.002);
  near(c.w, 0.6, 0.004);
  for (let i = 0; i < c.path.length; i += 2) {
    const x = c.x + (c.path[i] / UNIT) * c.w - 0.5;
    const y = c.y + (c.path[i + 1] / UNIT) * c.h - 0.5;
    near(Math.hypot(x / 0.3, y / 0.2), 1, 0.005);
  }
  const flat = pack([2000, 10000, 4000, 10000, 8000, 10000], 0.01, ratio)!; // along the bottom edge
  assert.ok(flat.h > 0 && flat.y + flat.h <= 1 + 1e-9);
  near(flat.y + (flat.path[1] / UNIT) * flat.h, 1, 1e-6);
  assert.equal(pack([5000, 5000], 0.01, ratio), null);
  assert.equal(pack([5000, 5000, 5020, 5010], 0.01, ratio), null, "a tiny touch draws nothing");
  assert.equal(pathLine([0, 0, UNIT, UNIT], { x: 10, y: 20, w: 100, h: 50 }), "M10 20L110 70");
});

test("adjust never leaves the page or turns inside out", () => {
  for (const m of [mark("level"), mark("box", { style: "box", h: 0.1 }), mark("free", { h: 0.1, path: [0, 0, UNIT, UNIT] })])
    for (const grip of ["move", "start", "end"] as const)
      for (const d of [-2, -0.1, 0.1, 2]) {
        const n = adjust(m, grip, d, d);
        assert.ok(n.x >= 0 && n.y >= 0 && n.w > 0 && n.h > 0 && n.x + n.w <= 1 + 1e-9 && n.y + n.h <= 1 + 1e-9, `${m.id} ${grip} ${d}`);
        if (grip === "move") near(n.w, m.w);
      }
});

test("pulling a straight highlight's handle up or down", () => {
  const m = mark("level");
  const down = adjust(m, "end", 0, 0.1);
  near(down.y, m.y);
  near(down.h, m.h + 0.1); // the end handle pulls the bottom
  const up = adjust(m, "start", 0, -0.1);
  near(up.y, m.y - 0.1);
  near(up.h, m.h + 0.1); // the start handle pulls the top
  const under = mark("under", { style: "underline" });
  const moved = adjust(under, "end", 0.05, 0.1);
  near(moved.y, under.y + 0.1);
  near(moved.h, under.h);
  near(moved.w, under.w + 0.05);
  assert.equal(upDown(m, "end", 8), 0, "a small drift keeps the height");
  assert.equal(upDown(m, "end", -30), -20);
  assert.equal(upDown(m, "move", 8), 8);
});

test("touching the selected highlight", () => {
  for (const m of [mark("level"), mark("box", { style: "box", h: 0.3 })]) {
    const g = gripsOf(m, frame, 600);
    const b = toScreen(m, frame);
    assert.equal(gripAt(g.start, m, frame, 600), "start");
    assert.equal(gripAt(g.end, m, frame, 600), "end");
    assert.equal(gripAt({ x: b.x + b.w / 2, y: b.y + b.h / 2 }, m, frame, 600), "move");
    assert.equal(gripAt({ x: b.x + b.w / 2, y: b.y + b.h + 40 }, m, frame, 600), null);
  }
  // Starting the next or the previous text line must draw, not grab a handle.
  const small = { cx: 195, cy: 330, w: 370, h: 523 };
  const line = mark("line", { h: 0.019 });
  const b = toScreen(line, small, 390);
  for (const dy of [-17, 17]) assert.equal(gripAt({ x: b.x, y: b.y + b.h / 2 + dy }, line, small), null);
});

test("a highlight from side to side keeps both handles on the screen", () => {
  const page = { cx: 195, cy: 330, w: 370, h: 523 };
  for (const m of [mark("level", { x: 0, w: 1 }), mark("free", { x: 0, w: 1, h: 0.1, path: [0, 0, UNIT, UNIT] })]) {
    const g = gripsOf(m, page, 390);
    assert.ok(g.start.x >= 13 && g.end.x <= 377);
    assert.equal(gripAt(g.start, m, page, 390), "start");
    assert.equal(gripAt(g.end, m, page, 390), "end");
  }
  const zoomed = { ...page, w: 1110, h: 1569 };
  assert.ok(gripsOf(mark("out", { x: 0, w: 1 }), zoomed, 390).start.x < 0, "an end that is out of sight has no handle in sight");
});

test("a free line ignores a shaking finger but follows a real turn", () => {
  assert.equal(pull({ x: 0, y: 0 }, { x: 9, y: 9 }), null);
  let pen = { x: 0, y: 0 };
  let wobble = 0;
  for (let x = 0; x <= 300; x += 3) {
    pen = pull(pen, { x, y: 4 * Math.sin(x / 5) }) ?? pen; // shakes 4 up and down
    if (x > 60) wobble = Math.max(wobble, Math.abs(pen.y));
  }
  assert.ok(wobble < 2, `${wobble}`);
  for (let y = 0; y <= 100; y += 3) pen = pull(pen, { x: 300, y }) ?? pen;
  near(pen.x, 300, 1);
  near(pen.y, 85, 4);
});

test("tap picks the smallest on that page, and a free one only on its line", () => {
  const list = [mark("in"), mark("box", { style: "box", x: 0.1, y: 0.1, w: 0.8, h: 0.5 }), mark("other", { page: 1 })];
  const at = (x: number, y: number) => ({ x: frame.cx + (x - 0.5) * frame.w, y: frame.cy + (y - 0.5) * frame.h });
  assert.equal(markAt(list, 0, at(0.3, 0.21), frame)?.id, "in");
  assert.equal(markAt(list, 0, at(0.3, 0.4), frame)?.id, "box");
  assert.equal(markAt(list, 1, at(0.3, 0.4), frame), null);
  const ring = [mark("ring", pack(circle, 0.01, ratio)!)];
  assert.equal(markAt(ring, 0, at(0.5, 0.5), frame), null);
  assert.equal(markAt(ring, 0, at(0.8, 0.5), frame)?.id, "ring");
});

test("changing the size of a level marker keeps its middle", () => {
  const m = mark("a");
  const n = restyle(m, { size: 0.06 }, ratio);
  near(n.h * ratio, 0.06);
  near(n.y + n.h / 2, m.y + m.h / 2);
  assert.equal(restyle(mark("u", { style: "underline" }), { size: 0.01 }, ratio).h, 0.02);
  assert.equal(restyle(m, { style: "underline", size: 0.005 }, ratio).h, m.h, "another style stays in place");
});

test("old highlights get a size and darkness; undo can put one back", () => {
  const { size, alpha, path, ...old } = mark("old");
  assert.deepEqual(whole(old as Mark), { ...mark("old"), ...DEFAULTS.marker });
  const list = [mark("a"), mark("b")];
  assert.deepEqual(place(list, "a", null).map((m) => m.id), ["b"]);
  assert.deepEqual(place([mark("b")], "a", mark("a")).map((m) => m.id), ["b", "a"]);
  assert.equal(place(list, "a", mark("a", { note: "x" }))[0].note, "x");
});

test("unsent changes win over the server's list", () => {
  const server = [mark("same"), mark("edited"), mark("deleted")];
  const local = [mark("edited", { note: "new" }), mark("added"), mark("goneOnServer")];
  const out = mergeMarks(server, local, new Set(["edited", "deleted", "added"]));
  assert.deepEqual(out.map((m) => m.id).sort(), ["added", "edited", "same"]);
  assert.equal(out.find((m) => m.id === "edited")?.note, "new");
});

test("the tool ring stays on screen, faces inward and keeps its buttons apart", () => {
  const dot = { w: 44, h: 44 };
  const pill = (n: number) => ({ w: n * 40 + 4, h: 44 });
  // The real rings: main, pens, colours.
  const layouts = [[[dot, dot, pill(2), dot]], [[pill(3)], [pill(2)]], [[pill(3)], Array(6).fill(dot), Array(6).fill(dot)]];
  const check = (area: { w: number; h: number }, x: number, y: number, rings: typeof layouts[number]) => {
    const spots = ringSpots({ x, y }, rings, area);
    assert.deepEqual(spots.map((r) => r.length), rings.map((r) => r.length));
    const all = spots.flat().map((q, i) => ({ q, p: rings.flat()[i] }));
    for (const [i, { q, p }] of all.entries()) {
      assert.ok(q.x - p.w / 2 >= RING.pad - 0.5 && q.x + p.w / 2 <= area.w - RING.pad + 0.5, `off the side from ${x},${y}`);
      assert.ok(q.y - p.h / 2 >= RING.pad - 0.5 && q.y + p.h / 2 <= area.h - RING.pad + 0.5, `off the top or bottom from ${x},${y}`);
      assert.ok(pillGap(q, p, { x, y }, { w: 56, h: 56 }) >= 3.5, `on the button at ${x},${y}`);
      for (const o of all.slice(i + 1)) assert.ok(pillGap(q, p, o.q, o.p) >= 3.5, `crowded at ${x},${y}`);
    }
    return spots;
  };
  const phone = { w: 390, h: 700 };
  const m = 34; // the round button's middle is kept this far from the edges
  const spots = [
    [m, m], [phone.w - m, m], [m, phone.h - m], [phone.w - m, phone.h - m], // corners
    [phone.w / 2, m], [m, phone.h / 2], [phone.w - m, phone.h / 2], [phone.w / 2, phone.h - m], // edges
    [phone.w / 2, phone.h / 2], [120, 260], // middle
  ];
  for (const [x, y] of spots) for (const rings of layouts) check(phone, x, y, rings);
  // Close to the button when there is room: the first arc at the shortest radius.
  const [first] = check(phone, phone.w / 2, phone.h / 2, layouts[0])[0];
  near(Math.hypot(first.x - phone.w / 2, first.y - phone.h / 2), RING.radius, 1e-6);
  // Near the right edge it opens to the left.
  const right = check(phone, phone.w - m, phone.h / 2, layouts[0])[0];
  assert.ok(right.reduce((sum, q) => sum + q.x, 0) / right.length < phone.w - m - 30);
  // A sideways phone still fits the main and pen rings.
  const wide = { w: 800, h: 300 };
  for (const [x, y] of [[m, m], [wide.w - m, wide.h - m], [wide.w / 2, m]]) for (const rings of layouts.slice(0, 2)) check(wide, x, y, rings);
});
