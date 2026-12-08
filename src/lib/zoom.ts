// Where the page has to sit so the touched point stays under the finger when the
// zoom goes from `from` to `to`, without dragging past the edges. x, y: the touch
// inside the reading area (width x height); tx, ty: the page's current shift.
export function zoomAt(p: { from: number; to: number; x: number; y: number; tx: number; ty: number; width: number; height: number }) {
  "worklet";
  const keep = (touch: number, shift: number, size: number) => {
    const f = touch - size / 2; // the page scales around its centre
    const max = ((p.to - 1) * size) / 2;
    return Math.min(max, Math.max(-max, f - ((f - shift) * p.to) / p.from));
  };
  return { tx: keep(p.x, p.tx, p.width), ty: keep(p.y, p.ty, p.height) };
}
