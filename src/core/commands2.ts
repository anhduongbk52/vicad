/** Các lệnh bổ sung theo AutoCAD: dấu tâm, chuỗi kích thước, chia đều, sao chép thuộc tính, layer, dọn dẹp... */
import { trueArea, trueLen, walk } from './true3';
import { netArea } from './bool';
import { type Lift, axes, flatOf as flatOf3, levelOf, withLift, xf3 } from './lift';
import { WORLD, flatOf, into, isWorld } from './ucs';
import { refPath } from './refs';
import { tr } from './lang';
import { ArcP, Prim, Pt, TAU, add, ang, bulgePrim, cross, dist, dot, intersect, len, lerp, mid, mul, norm, perp, polar, primAt, primLen, primTangent, pt, same, sub, unit } from './geom';
import { bezOf, cvSpline, fitSpline, zSide } from './spline';
import { xline, ArcS, CircleS, DimS, EllipseS, Entity, InsertS, LineS, PolyS, Shape, TextS, TYPE_NAMES, Vtx, arcShape, area, bbox, curveLen, dimArc, dimValue, isClosed, line, nearest, poly, prims, rays, styled } from './entities';
import { evenWidth, isWide, setWidth, wid, widAt } from './width';
import * as O from './ops';
import { fitArcs, lengthenPoly } from './corners';
import { scaleText } from './scale';
import { applied, askDir, askFree, askText, G, R, askNum, askOpt, askPt, circle, deg, isPt, moved, num, select, strip, askDist, lenOr, nested, DIMOPTS, DimOwn, dimOwn } from './ask';
import { mkHatch, restyle } from './hatch';
import { buildRegions, regionAt } from './region';
import { edges } from './entities';
import { TextStyle } from './style';
import { makeAtts, nameOf } from './blocks';
import { swapped } from './mtext';
import { retext, sizeLead } from './leader';
import type { Doc } from './doc';
import { parentName } from './dimstyle';
import { styleOf } from './dimgeo';
import { isTab } from './table';
import { addDim, pinIds } from './dimbond';
import { overkill } from './overkill';
import type { Ans, Cmd, Command, Runner } from './runner';

export type Picked = { e: Entity; p: Pt };
/** Chọn một đối tượng; trả về mã tùy chọn nếu người dùng gõ tùy chọn, null khi Enter. */
export function* pickOne(h: Runner, msg: string, o: R<'pick'> = {}): G<Picked | string | null> {
  for (;;) {
    const a = yield { kind: 'pick', msg, ...o };
    if (!a) return null;
    if (!('id' in a)) return 'opt' in a ? a.opt : null;
    const e = h.doc.get(a.id)!;
    if (o.deep && e.type === 'insert' && Math.abs(Math.abs(e.sx) - Math.abs(e.sy)) > 1e-9 * Math.abs(e.sx)) { h.log(tr('Khối có tỷ lệ X và Y khác nhau nên không đo được nét bên trong. Hãy chọn đối tượng khác.'), true); continue; }
    return { e: o.deep ? nested(h, e, a.p) : e, p: a.p };
  }
}
/** Chọn đến khi được đối tượng mà of nhận; chọn sai thì báo rồi hỏi lại. Nhận cả nét nằm trong khối. */
export function* pickAs<T>(h: Runner, msg: string, of: (a: Picked) => T | null, why: string, o: R<'pick'> = {}): G<(Picked & { v: T }) | string | null> {
  for (;;) {
    const a = yield* pickOne(h, msg, { ...o, deep: true }); if (!isPick(a)) return a;
    try { const v = of(a); if (v !== null) return { ...a, v }; h.log(why, true); } catch (e) { if (!(e instanceof O.OpError)) throw e; h.log(e.message, true); }
  }
}
export const isPick = (a: Picked | string | null): a is Picked => !!a && typeof a === 'object';
export const round = (e: Entity, q: Pt): { c: Pt; r: number } | null => {
  if (e.type === 'circle' || e.type === 'arc') return e;
  if (e.type !== 'poly') return null;
  const i = Math.min(e.v.length - 1, Math.floor(nearest(e, q)!.u)), p = bulgePrim(e.v[i], e.v[(i + 1) % e.v.length], e.v[i].b);
  return p.k === 'a' ? p : null;
};
const chained = (e: Entity): e is Entity & DimS => e.type === 'dim' && (e.kind === 'linear' || e.kind === 'aligned' || (e.kind === 'angular' && !e.arc && !!e.p4));
const lastDim = (h: Runner) => h.doc.list().filter(chained).at(-1);
const mkDim = (h: Runner, d: Pick<DimS, 'kind' | 'p1' | 'p2' | 'p3'> & Partial<DimS>): DimS => O.third({ type: 'dim', rot: 0, ...flatOf(h.ucs), ...h.doc.dimProps(d.kind), ...d });

// ---------- Dấu tâm và đường tâm ----------
/** Theo biến DIMCEN: dương = dấu cộng, âm = thêm đường tâm vượt ra ngoài đường tròn, 0 = không vẽ. */
export function centerMark(c: Pt, r: number, cen: number): LineS[] {
  const s = Math.abs(cen), out: LineS[] = [];
  if (!s) return out;
  for (const u of [pt(1, 0), pt(0, 1)]) {
    out.push(line(add(c, mul(u, -s)), add(c, mul(u, s))));
    if (cen < 0 && r > 2 * s) for (const g of [1, -1]) out.push(line(add(c, mul(u, g * 2 * s)), add(c, mul(u, g * (r + s)))));
  }
  return out;
}
function* cDimCenter(h: Runner): Cmd {
  if (!h.dimCen) throw new O.OpError(tr('DIMCEN đang bằng 0 nên không vẽ dấu tâm. Gõ DIMCEN để đổi.'));
  for (;;) {
    const a = yield* pickOne(h, tr`Chọn đường tròn hoặc cung (DIMCEN = ${num(h.dimCen)}), Enter để kết thúc`, {
      deep: true, opts: { S: tr('Đổi DIMCEN') }, preview: (id, p) => { const o = round(nested(h, h.doc.get(id)!, p), p); return o ? centerMark(o.c, o.r, h.dimCen) : []; },
    });
    if (!a) return;
    if (!isPick(a)) { yield* cDimCen(h); if (!h.dimCen) return; continue; }
    const o = round(a.e, a.p);
    if (!o) { h.log(tr('Đối tượng không phải đường tròn hay cung.'), true); continue; }
    centerMark(o.c, o.r, h.dimCen).forEach(s => h.doc.add(s));
  }
}
function* cDimCen(h: Runner): Cmd {
  h.setDim({ cen: (yield* askNum(tr('DIMCEN: dương = dấu cộng, âm = dấu cộng và đường tâm, 0 = không vẽ'), h.dim.cen))! });
  h.log(tr`DIMCEN = ${num(h.dim.cen)}. Dùng DCE để vẽ dấu tâm.`);
}
/** Vẽ bằng kiểu nét đường tâm, vượt ra ngoài một đoạn. */
function* cCenterMark(h: Runner): Cmd {
  const mk = (o: { c: Pt; r: number }) => { const l = o.r + Math.max(h.dimH, o.r * 0.1); return [line(pt(o.c.x - l, o.c.y), pt(o.c.x + l, o.c.y)), line(pt(o.c.x, o.c.y - l), pt(o.c.x, o.c.y + l))]; };
  for (;;) {
    const a = yield* pickOne(h, tr('Chọn đường tròn hoặc cung, Enter để kết thúc'), { deep: true, preview: (id, p) => { const o = round(nested(h, h.doc.get(id)!, p), p); return o ? mk(o) : []; } });
    if (!isPick(a)) return;
    const o = round(a.e, a.p);
    if (o) mk(o).forEach(s => h.doc.add(s, { ltype: 'CENTER' })); else h.log(tr('Đối tượng không phải đường tròn hay cung.'), true);
  }
}
export const straight = (a: Picked): LineS => {
  if (a.e.type === 'line') return line(a.e.a, a.e.b);
  if (a.e.type === 'xline') return line(a.e.p, add(a.e.p, mul(a.e.u, Math.max(1, dist(a.e.p, a.p)) * (a.e.ray || dot(sub(a.p, a.e.p), a.e.u) >= 0 ? 1 : -1))));
  if (a.e.type === 'poly') { const i = Math.min(a.e.v.length - 1, Math.floor(nearest(a.e, a.p)!.u)); if (!a.e.v[i].b) return line(pt(a.e.v[i].x, a.e.v[i].y), pt(a.e.v[(i + 1) % a.e.v.length].x, a.e.v[(i + 1) % a.e.v.length].y)); }
  throw new O.OpError(tr('Hãy chọn đoạn thẳng hoặc cạnh thẳng của đa tuyến.'));
};
function* cCenterLine(h: Runner): Cmd {
  const a = yield* pickAs(h, tr('Chọn cạnh thứ nhất'), straight, '');
  if (!isPick(a)) return;
  const l = a.v, b = yield* pickAs(h, tr('Chọn cạnh thứ hai'), straight, '');
  if (!isPick(b)) return;
  let m = b.v;
  if (dot(sub(l.b, l.a), sub(m.b, m.a)) < 0) m = line(m.b, m.a);
  const p = mid(l.a, m.a), q = mid(l.b, m.b), x = Math.max(h.dimH, dist(p, q) * 0.05);
  if (same(p, q)) throw new O.OpError(tr('Hai cạnh này không có đường tâm.'));
  const u = unit(sub(q, p));
  h.doc.add(line(add(p, mul(u, -x)), add(q, mul(u, x))), { ltype: 'CENTER' });
}

// ---------- Kích thước ----------
function* cDimAngular(h: Runner): Cmd {
  const place = function* (c: Pt, mk: (q: Pt) => DimS | null, on?: [Pt, Pt]): Cmd {
    const ok = (q: Pt) => { const d = dist(q, c) > 1e-9 ? mk(q) : null; return d && dimArc(d).sw > 1e-9 ? d : null; };
    let own: DimOwn = {};
    for (;;) {
      const q = yield* askPt(tr('Vị trí cung kích thước'), { noSnap: true, opts: DIMOPTS, preview: q => { const d = ok(q); return d ? [{ ...d, ...own }] : []; } });
      if (!q) return;
      if (!isPt(q)) { if ('opt' in q) own = yield* dimOwn(h, q.opt, own); continue; }
      const d = ok(q);
      if (!d) throw new O.OpError(tr('Không xác định được góc.'));
      addDim(h.doc, { ...d, ...own }, on); return;
    }
  };
  const a = yield* pickAs(h, tr('Chọn cung, đường tròn hoặc đường thẳng'), a => round(a.e, a.p) ?? straight(a), '', { opts: { V: tr('Đỉnh và hai điểm') } }); // Enter là chỉ đỉnh, như AutoCAD
  if (!a || !isPick(a)) {
    const c = yield* askPt(tr('Đỉnh góc'));
    if (!isPt(c)) return;
    const p1 = yield* askPt(tr('Điểm trên cạnh thứ nhất'), { base: c, preview: q => [line(c, q)] });
    if (!isPt(p1) || same(c, p1)) return;
    const p2 = yield* askPt(tr('Điểm trên cạnh thứ hai'), { base: c, preview: q => [line(c, p1), line(c, q)] });
    if (isPt(p2) && !same(c, p2)) yield* place(c, q => mkDim(h, { kind: 'angular', p1, p2, p3: q, p4: c }));
    return;
  }
  const o = round(a.e, a.p);
  if (o) {
    let p1: Pt, p2: Pt;
    if (a.e.type === 'circle') {
      p1 = polar(o.c, o.r, ang(sub(a.p, o.c)));
      const s = yield* askPt(tr('Điểm thứ hai của góc'), { base: o.c, preview: q => [line(o.c, q)] });
      if (!isPt(s) || same(s, o.c)) return;
      p2 = polar(o.c, o.r, ang(sub(s, o.c)));
    } else {
      const g = a.e.type === 'arc' ? prims(a.e)[0] : (o as ArcP);
      p1 = primAt(g, 0); p2 = primAt(g, 1);
    }
    return yield* place(o.c, q => mkDim(h, { kind: 'angular', p1, p2, p3: q, p4: o.c }));
  }
  const l = straight(a), b = yield* pickAs(h, tr('Chọn đường thẳng thứ hai'), straight, '');
  if (!isPick(b)) return;
  const m = b.v, c = intersect({ k: 's', ...ab(l) }, { k: 's', ...ab(m) }, true, true)[0];
  if (!c) throw new O.OpError(tr('Hai đường song song nên không có góc.'));
  yield* place(c, q => { const r = rays(c, [l.a, l.b], [m.a, m.b], q); return r && mkDim(h, { kind: 'angular', p1: r[0], p2: r[1], p3: q, p4: c, ln: [l.a, l.b, m.a, m.b] }); }, [a.p, b.p]);
}
const ab = (l: LineS) => ({ a: l.a, b: l.b });
/** Nối tiếp hoặc chung gốc từ kích thước thẳng gần nhất. */
const chain = (baseline: boolean) => function* (h: Runner): Cmd {
  let prev: DimS | undefined = lastDim(h);
  // Nối tiếp thì chữ không đủ chỗ được nâng lên trên khe (DIMTMOVE = 1) để khỏi đè kích thước bên cạnh, như AutoCAD
  const own = (d: DimS): Pick<DimS, 'ov'> => (!baseline && !(d.ov?.tmove ?? d.ds?.tmove ?? 0) ? { ov: { ...d.ov, tmove: 1 } } : d.ov ? { ov: d.ov } : {});
  const pick = function* (): G<DimS | undefined> {
    const a = yield* pickOne(h, tr('Chọn kích thước thẳng hoặc góc làm gốc'));
    if (!isPick(a)) return undefined;
    if (!chained(a.e)) throw new O.OpError(tr('Hãy chọn một kích thước thẳng hoặc kích thước góc.'));
    return a.e;
  };
  if (!prev) prev = yield* pick();
  const marks: [number, DimS][] = [];
  while (prev) {
    const d: DimS = prev, rot = d.kind === 'linear' ? d.rot : ang(sub(d.p2, d.p1)), n = polar(pt(0, 0), 1, rot + Math.PI / 2);
    const p1 = baseline ? d.p1 : d.p2, gap = baseline ? (() => { const { s, k } = styleOf(d); return s.dli * k; })() : 0;
    // Dời ra xa gốc gióng mới, xét lại từng lần; gốc nằm trên đường kích thước thì dời xuống, như AutoCAD
    const at = (q: Pt) => add(d.p3, mul(n, dot(sub(d.p3, q), n) > 1e-9 ? gap : -gap));
    // Kích thước góc, như AutoCAD: chung gốc thì đi từ cạnh chỉ trước (p1), nối tiếp thì từ cạnh có điểm đo gần điểm bấm hơn; cung nằm trong góc nhỏ
    const turn = (q: Pt): DimS => { const c = d.p4!, w = unit(sub(q, c)), far = !baseline && dist(d.p2, q) < dist(d.p1, q) - 1e-9, from = far ? d.p2 : d.p1, u = unit(sub(from, c)), m = len(add(u, w)) > 1e-9 ? unit(add(u, w)) : perp(u); return { type: 'dim', kind: 'angular', p1: baseline || far ? from : q, p2: baseline || far ? q : from, p3: add(c, mul(m, dist(c, d.p3) + gap)), p4: c, rot: 0, ...flatOf(h.ucs), h: d.h, dec: d.dec, ...(d.st && { st: d.st }), ...(d.ds && { ds: d.ds }), ...own(d) }; };
    const mk = (q: Pt): DimS => d.kind === 'angular' ? turn(q) : ({ type: 'dim', kind: 'linear', p1, p2: q, p3: at(q), rot, ...flatOf(h.ucs), h: d.h, dec: d.dec, ...(d.st && { st: d.st }), ...(d.ds && { ds: d.ds }), ...own(d) });
    const a = yield* askPt(tr('Gốc đường gióng tiếp theo, Enter để kết thúc'), { opts: { S: tr('Chọn kích thước gốc', 'nút'), ...(marks.length && { U: tr('Lùi') }) }, preview: q => (dimValue(mk(q)) > 1e-9 ? [mk(q)] : []) });
    if (!a) return;
    if (!isPt(a)) { if ('opt' in a && a.opt === 'U') { const [n, p] = marks.pop()!; h.doc.back(n); prev = p; } else prev = yield* pick(); continue; }
    const e = mk(a);
    if (dimValue(e) < 1e-9) { h.log(tr('Kích thước theo phương này bằng 0.'), true); continue; }
    marks.push([h.doc.mark(), d]); addDim(h.doc, e); prev = e;
  }
};

// ---------- Vẽ ----------
function* cSpline(h: Runner): Cmd {
  const ps: Pt[] = [];
  let closed = false, tan: [Pt | null, Pt | null] | undefined;
  const mk = (l: Pt[], c = false) => (h.mem.splineCv ? cvSpline(l, c) : fitSpline(l, c, tan));
  const show = (l: Pt[], c = false) => { const s = mk(l, c); return s ? [s, ...(h.mem.splineCv ? [poly(l, c)] : [])] : []; };
  try {
    for (;;) {
      const n = ps.length, a = yield* askPt(!n ? tr`Điểm đầu (${h.mem.splineCv ? tr('vẽ bằng điểm điều khiển') : tr('đường cong đi qua các điểm')})` : tr('Điểm tiếp theo, Enter để kết thúc'), {
        ...(n && { base: ps[n - 1] }), opts: { ...(!n && { M: h.mem.splineCv ? tr('Đi qua điểm') : tr('Điểm điều khiển') }), ...(n > 2 && { C: tr('Đóng') }), ...(n > 1 && { U: tr('Lùi') }) }, preview: q => (n ? show([...ps, q]) : []),
      });
      if (!a) {
        if (h.scripted && n > 1 && !h.mem.splineCv) { // file lệnh của AutoCAD còn trả lời hai câu hỏi về hướng đầu và cuối
          tan = [yield* askDir(h, tr('Hướng tiếp tuyến ở đầu, Enter để bỏ qua'), ps[0]), yield* askDir(h, tr('Hướng tiếp tuyến ở cuối, Enter để bỏ qua'), ps[n - 1])];
        }
        return;
      }
      if (isPt(a)) { if (!n || !same(a, ps[n - 1], 1e-9)) ps.push(a); }
      else if ('opt' in a) {
        if (a.opt === 'M') h.mem.splineCv = !h.mem.splineCv;
        else if (a.opt === 'C') { closed = true; return; }
        else { ps.pop(); h.last = ps[ps.length - 1]; }
      }
    }
  } finally { const s = ps.length > 1 ? mk(ps, closed) : null; if (s) h.doc.add(s); }
}
/** Đặt nhiều đường cùng hướng qua các điểm. */
function* through(h: Runner, u: Pt): Cmd {
  for (;;) { const q = yield* askPt(tr('Điểm đi qua, Enter để kết thúc'), { preview: q => [xline(q, u)] }); if (!isPt(q)) return; h.doc.add(xline(q, u)); }
}
/** Đặt nhiều đường qua cùng một gốc. */
function* fan(h: Runner, p: Pt, ray: boolean): Cmd {
  for (;;) {
    const q = yield* askPt(tr('Điểm đi qua, Enter để kết thúc'), { base: p, preview: q => (same(p, q) ? [] : [xline(p, sub(q, p), ray)]) });
    if (!isPt(q)) return;
    if (!same(p, q)) h.doc.add(xline(p, sub(q, p), ray));
  }
}
function* cXline(h: Runner): Cmd {
  const a = yield* askPt(tr('Điểm gốc'), { opts: { H: tr('Ngang'), V: tr('Đứng'), A: tr('Theo góc'), B: tr('Phân giác'), O: tr('Song song') } });
  if (!a) return;
  if (isPt(a)) return yield* fan(h, a, false);
  if (!('opt' in a)) return;
  if (a.opt === 'H') return yield* through(h, polar(pt(0, 0), 1, h.ucs.a));
  if (a.opt === 'V') return yield* through(h, perp(polar(pt(0, 0), 1, h.ucs.a)));
  if (a.opt === 'A') {
    const g = yield* askPt(tr('Góc (độ), hoặc điểm thứ nhất của hướng'), { num: true, opts: { R: tr('So với đường có sẵn') } });
    if (!g) return;
    if ('opt' in g) {
      const s = yield* pickOne(h, tr('Chọn đường thẳng làm chuẩn'));
      if (!isPick(s)) return;
      const l = straight(s), w = yield* askNum(tr('Góc so với đường chuẩn (độ)'), 0);
      return yield* through(h, polar(pt(0, 0), 1, ang(sub(l.b, l.a)) + w! * deg));
    }
    if (!isPt(g)) return 'num' in g ? yield* through(h, polar(pt(0, 0), 1, g.num * deg + h.ucs.a)) : undefined;
    const q = yield* askPt(tr('Điểm thứ hai của hướng'), { base: g, preview: q => [line(g, q)] });
    if (isPt(q) && !same(g, q)) yield* through(h, sub(q, g));
    return;
  }
  if (a.opt === 'B') {
    const c = yield* askPt(tr('Đỉnh góc'));
    if (!isPt(c)) return;
    const p = yield* askPt(tr('Điểm trên cạnh thứ nhất'), { base: c, preview: q => [line(c, q)] });
    if (!isPt(p) || same(c, p)) return;
    const mk = (q: Pt) => { const t = ang(sub(p, c)); return xline(c, polar(pt(0, 0), 1, t + norm(ang(sub(q, c)) - t) / 2)); };
    for (;;) { const q = yield* askPt(tr('Điểm trên cạnh thứ hai, Enter để kết thúc'), { base: c, preview: q => (same(c, q) ? [] : [line(c, p), mk(q)]) }); if (!isPt(q)) return; if (!same(c, q)) h.doc.add(mk(q)); }
  }
  const w = yield* lenOr(h, tr('Khoảng cách'), h.mem.offset, { T: tr('Qua điểm') }), free = !!w && 'opt' in w;
  if (w && 'num' in w) { if (w.num <= 0) throw new O.OpError(tr('Khoảng cách phải lớn hơn 0.')); h.mem.offset = w.num; }
  for (;;) {
    const s = yield* pickOne(h, tr('Chọn đường thẳng, Enter để kết thúc'));
    if (!isPick(s)) return;
    const l = straight(s), u = unit(sub(l.b, l.a)), mk = (q: Pt) => free ? xline(q, u) : xline(add(l.a, mul(perp(u), h.mem.offset * (cross(u, sub(q, l.a)) < 0 ? -1 : 1))), u);
    const q = yield* askPt(free ? tr('Điểm đi qua') : tr('Chọn phía'), { noSnap: !free, preview: q => [mk(q)] });
    if (isPt(q)) h.doc.add(mk(q));
  }
}
function* cRay(h: Runner): Cmd { const p = yield* askPt(tr('Điểm gốc của tia')); if (isPt(p)) yield* fan(h, p, true); }
/** Đường tròn bán kính cho trước, tiếp xúc hai đường gần các điểm đã chọn. */
export function tangentCircle(a: Shape, qa: Pt, b: Shape, qb: Pt, r: number): CircleS | null {
  const near = (e: Shape, q: Pt): Prim => { const ps = prims(e), n = nearest(e, q)!; return ps[Math.min(ps.length - 1, Math.floor(n.u))]; };
  const A = near(a, qa), B = near(b, qb);
  if (A.k === 'e' || B.k === 'e' || A.k === 'b' || B.k === 'b') throw new O.OpError(tr('Chưa hỗ trợ tiếp xúc với elip và spline.'));
  const par = (p: Prim): Prim[] => {
    if (p.k === 's') { const n = mul(perp(unit(sub(p.b, p.a))), r); return [{ k: 's', a: add(p.a, n), b: add(p.b, n) }, { k: 's', a: sub(p.a, n), b: sub(p.b, n) }]; }
    const c = (p as ArcP).c, R0 = (p as ArcP).r;
    return [R0 + r, Math.abs(R0 - r)].filter(x => x > 1e-9).map(x => ({ k: 'a', c, r: x, a0: 0, sw: TAU }));
  };
  const touch = (p: Prim, c: Pt): Pt => {
    if (p.k === 's') { const u = unit(sub(p.b, p.a)); return add(p.a, mul(u, dot(sub(c, p.a), u))); }
    const o = p as ArcP, u = unit(sub(c, o.c)), t = [add(o.c, mul(u, o.r)), add(o.c, mul(u, -o.r))];
    return Math.abs(dist(t[0], c) - r) < Math.abs(dist(t[1], c) - r) ? t[0] : t[1];
  };
  let best: CircleS | null = null, bd = Infinity;
  for (const p of par(A)) for (const q of par(B)) for (const c of intersect(p, q, true, true)) { const d = dist(touch(A, c), qa) + dist(touch(B, c), qb); if (d < bd) { bd = d; best = circle(c, r); } }
  return best;
}
export function* tanTanRadius(h: Runner): Cmd {
  const a = yield* pickOne(h, tr('Chọn đường tiếp xúc thứ nhất'));
  if (!isPick(a)) return;
  const b = yield* pickOne(h, tr('Chọn đường tiếp xúc thứ hai'));
  if (!isPick(b)) return;
  for (const x of [a, b]) if (!prims(x.e).length) throw new O.OpError(tr('Đối tượng này không có đường để tiếp xúc.'));
  const r = yield* askDist(h, tr('Bán kính'), h.mem.fillet > 0 ? h.mem.fillet : undefined, v => v > 0);
  if (!r) return;
  const c = tangentCircle(a.e, a.p, b.e, b.p, r);
  if (!c) throw new O.OpError(tr('Không có đường tròn bán kính này tiếp xúc cả hai đường.'));
  h.doc.add(c);
}
const ring = (c: Pt, r: number): Vtx[] => [{ x: c.x + r, y: c.y, b: 1 }, { x: c.x - r, y: c.y, b: 1 }];
function* cDonut(h: Runner): Cmd {
  const a = (yield* askDist(h, tr('Đường kính trong'), h.mem.donutIn, v => v >= 0))!, b = (yield* askDist(h, tr('Đường kính ngoài'), h.mem.donutOut, v => v > 0))!;
  if (b <= a) throw new O.OpError(tr('Đường kính ngoài phải lớn hơn đường kính trong.'));
  h.mem.donutIn = a; h.mem.donutOut = b;
  const mk = (c: Pt): PolyS => setWidth({ type: 'poly', closed: true, v: ring(c, (a + b) / 4).reverse() }, (b - a) / 2); // đa tuyến có bề rộng, như AutoCAD
  for (;;) { const c = yield* askPt(tr('Tâm, Enter để kết thúc'), { preview: q => [mk(q)] }); if (!isPt(c)) return; h.doc.add(mk(c)); }
}
function* cRevcloud(h: Runner): Cmd {
  const around = (cs: Pt[]): PolyS => { // đi ngược chiều kim đồng hồ thì cung phồng ra ngoài
    const v: Vtx[] = [];
    if (cs.reduce((s, c, i) => s + cross(c, cs[(i + 1) % cs.length]), 0) < 0) cs = [...cs].reverse();
    cs.forEach((c, i) => { const d = cs[(i + 1) % cs.length], n = Math.min(500, Math.max(1, Math.round(dist(c, d) / h.mem.cloud))); for (let k = 0; k < n; k++) v.push({ ...lerp(c, d, k / n), b: 0.5 }); });
    return { type: 'poly', closed: true, v };
  };
  const mk = (p: Pt, q: Pt) => around(h.corners(p, q)), wide = (p: Pt, q: Pt) => { const d = h.flat(sub(q, p)); return Math.abs(d.x) > 1e-9 && Math.abs(d.y) > 1e-9; };
  for (;;) {
    const a = yield* askPt(tr`Góc thứ nhất (cung dài ${num(h.mem.cloud)})`, { opts: { A: tr('Độ dài cung'), P: tr('Đa giác'), O: tr('Từ đối tượng') } });
    if (!a) return;
    if ('opt' in a && a.opt === 'P') {
      const ps: Pt[] = [];
      for (;;) {
        const q = yield* askPt(ps.length ? tr('Điểm tiếp theo, Enter để khép kín') : tr('Điểm đầu'), { base: ps.at(-1), preview: q => (ps.length > 1 ? [around([...ps, q])] : ps.length ? [line(ps[0], q)] : []) });
        if (!isPt(q)) break;
        if (!ps.length || !same(q, ps[ps.length - 1])) ps.push(q);
      }
      if (ps.length > 2) h.doc.add(around(ps)); else if (ps.length) h.log(tr('Cần ít nhất 3 điểm.'), true);
      return;
    }
    if ('opt' in a && a.opt === 'O') {
      const s = yield* pickOne(h, tr('Chọn hình kín để đổi thành đám mây'));
      if (!isPick(s)) return;
      if (!isClosed(s.e)) throw new O.OpError(tr('Hãy chọn một hình kín.'));
      const plain = s.e.type === 'poly' && s.e.v.every(v => !v.b), L = curveLen(s.e), n = Math.min(2000, Math.max(3, Math.round(L / h.mem.cloud)));
      if (plain) h.doc.replace(s.e.id, around((s.e as PolyS).v));
      else { const e = s.e, c = Array.from({ length: n }, (_, i) => atLength(e, (L * i) / n).p); if (c.reduce((t, p, i) => t + cross(p, c[(i + 1) % n]), 0) < 0) c.reverse(); h.doc.replace(e.id, { type: 'poly', closed: true, v: c.map(p => ({ ...p, b: 0.5 })) }); }
      return;
    }
    if (!isPt(a)) { h.mem.cloud = (yield* askDist(h, tr('Độ dài mỗi cung'), h.mem.cloud, v => v > 0))!; continue; }
    const b = yield* askPt(tr('Góc đối diện'), { rect: a, rot: h.ucs.a, preview: q => (wide(a, q) ? [mk(a, q)] : []) });
    if (isPt(b) && wide(a, b)) h.doc.add(mk(a, b));
    return;
  }
}
function* cBoundary(h: Runner): Cmd {
  const ps = h.doc.visible().flatMap(e => edges(e as Shape));
  if (ps.length > 20000) throw new O.OpError(tr('Bản vẽ có quá nhiều đường để dò vùng. Hãy ẩn bớt layer.'));
  const rs = buildRegions(ps), at = (q: Pt) => (regionAt(rs, q) ?? []).map((v): PolyS => ({ type: 'poly', closed: true, v }));
  for (;;) {
    const a = yield* askPt(tr('Điểm bên trong vùng kín, Enter để kết thúc'), { noSnap: true, preview: at });
    if (!isPt(a)) return;
    const r = at(a);
    r.forEach(p => h.doc.add(p));
    if (r.length) h.log(tr`Đã tạo ${r.length} đa tuyến biên, diện tích = ${num(area(r[0])! - r.slice(1).reduce((s, p) => s + area(p)!, 0))}.`); else h.log(tr('Điểm này không nằm trong vùng kín.'), true);
  }
}
/** Điểm và tiếp tuyến cách đầu đường một đoạn s. */
export function atLength(e: Shape, s: number): { p: Pt; t: Pt } {
  const ps = prims(e);
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i], l = primLen(p);
    if (s > l && i < ps.length - 1) { s -= l; continue; }
    let k = l ? Math.min(1, s / l) : 0;
    if (p.k === 'e' || p.k === 'b') { let acc = 0, a = primAt(p, 0); for (let j = 1; j <= 720; j++) { const b = primAt(p, j / 720), d = dist(a, b); if (acc + d >= s || j === 720) { k = (j - 1 + Math.min(1, (s - acc) / d)) / 720; break; } acc += d; a = b; } }
    return { p: primAt(p, k), t: primTangent(p, k) };
  }
  throw new O.OpError(tr('Đối tượng này không chia được.'));
}
/** Chiều dài thật trong không gian của e, điểm và hướng ở cách đầu một đoạn s; put đặt hình lên đúng cao độ, mặt phẳng tại đó. */
function along3(e: Entity): { L: number; at: (s: number) => { p: Pt; t: Pt; put: (x: Shape) => Shape } } {
  const l = (e as Shape).lift, n = l?.n, tilt = l?.s && n;
  if (tilt) { const f = flatOf3(e as Shape), z = f.lift?.z; return { L: curveLen(f), at: s => ({ ...atLength(f, s), put: x => xf3(withLift(x, { z }), axes(tilt)) }) }; }
  if (l && ((e.type === 'line' && levelOf(e) === null) || (e.type === 'poly' && l.d3))) {
    const v = e.type === 'line' ? [{ p: e.a, z: l.z ?? 0 }, { p: e.b, z: l.z1 ?? 0 }] : e.v.map(q => ({ p: pt(q.x, q.y), z: q.z ?? 0 })); if (e.type === 'poly' && e.closed) v.push(v[0]);
    const g = v.slice(1).map((b, i) => Math.hypot(b.p.x - v[i].p.x, b.p.y - v[i].p.y, b.z - v[i].z));
    return { L: g.reduce((a, b) => a + b, 0), at: s => { let i = 0; while (i < g.length - 1 && s > g[i]) s -= g[i++]; const k = g[i] ? s / g[i] : 0, a = v[i], b = v[i + 1], z = a.z + (b.z - a.z) * k; return { p: lerp(a.p, b.p, k), t: same(a.p, b.p) ? pt(1, 0) : unit(sub(b.p, a.p)), put: x => withLift(x, { z }) }; } };
  }
  if (l?.zs && e.type === 'spline') {
    const { a, N, at, sum } = walk(e, l.zs);
    return { L: sum[sum.length - 1], at: s => { let lo = 0, hi = sum.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (sum[m] <= s) lo = m; else hi = m; } const k = (lo + (sum[hi] > sum[lo] ? Math.min(1, Math.max(0, (s - sum[lo]) / (sum[hi] - sum[lo]))) : 0)) / N, i = Math.min(a.length - 1, Math.floor(k)), p = at(i, k - i); return { p: pt(p.x, p.y), t: primTangent(a[i], k - i), put: x => withLift(x, { z: p.z }) }; } };
  }
  const z = levelOf(e); if (z === null) throw new O.OpError(tr('Chưa chia được đường cong 3D này.'));
  return { L: curveLen(e) ?? 0, at: s => ({ ...atLength(e, s), put: x => withLift(x, { z }) }) };
}
const split = (equal: boolean) => function* (h: Runner): Cmd {
  const a = yield* pickOne(h, equal ? tr('Chọn đối tượng cần chia đều') : tr('Chọn đối tượng cần chia theo khoảng (tính từ đầu gần điểm chọn)'));
  if (!isPick(a)) return;
  const way = along3(a.e), L = way.L;
  if (!L) throw new O.OpError(tr('Đối tượng này không chia được.'));
  const closed = isClosed(a.e), at: number[] = [];
  let def: InsertS['def'] | undefined, turn = true;
  const size = function* (msg: string, d: number, ok: (v: number) => boolean): G<number> {
    for (;;) {
      const o = def ? undefined : { B: tr('Đặt khối') }, q: Ans = equal ? yield { kind: 'value', msg, num: true, def: num(d), opts: o } : yield* lenOr(h, msg, d, o);
      if (!q) return d;
      if ('num' in q && ok(q.num)) return q.num;
      if (!('opt' in q)) continue;
      const n = yield* askText(tr`Tên khối (${h.doc.blocks.filter(b => !b.name.startsWith('*')).map(b => b.name).slice(0, 8).join(', ')})`, h.mem.block);
      def = n ? h.doc.block(n) : undefined;
      if (!def) h.log(tr`Không có khối "${n ?? ''}".`, true); else turn = (yield* askOpt(tr('Xoay khối theo đường?'), { Y: tr('Có'), N: tr('Không') }, 'Y')) === 'Y';
    }
  };
  if (equal) {
    const n = yield* size(tr('Số đoạn'), h.mem.divide, v => Number.isInteger(v) && v >= 2 && v <= 10000);
    h.mem.divide = n;
    for (let i = closed ? 0 : 1; i < n; i++) at.push((L * i) / n);
  } else {
    const d = yield* size(tr('Khoảng cách'), h.mem.measure, v => v > 0), u = nearest(a.e, a.p)?.u ?? 0, back = a.e.type === 'poly' ? u > (a.e.closed ? a.e.v.length : a.e.v.length - 1) / 2 + 1e-9 : a.e.type !== 'circle' && u > 1e-6 && curveLen(O.subCurve(a.e, 0, u)) > curveLen(a.e) / 2; // như AutoCAD: bấm quá nửa thì đo từ cuối, kể cả hình kín; đa tuyến tính nửa theo số đoạn
    if (L / d > 10000) throw new O.OpError(tr('Khoảng cách quá nhỏ (hơn 10.000 điểm).'));
    h.mem.measure = d;
    for (let s = d; s < L - 1e-9; s += d) at.push(back ? L - s : s);
  }
  at.forEach(s => { const { p, t, put } = way.at(s); if (!def) { h.doc.add(put({ type: 'point', p })); return; } const i = put({ type: 'insert', def, p, sx: 1, sy: 1, rot: turn ? norm(ang(t)) : 0 }) as InsertS; h.doc.add({ ...i, att: makeAtts(i, (_, v) => v) }); });
  h.log(def ? tr`Đã đặt ${at.length} khối "${def.name}".` : tr`Đã đặt ${at.length} điểm trên chiều dài ${num(L)}. Bắt các điểm này bằng NOD.`);
};

// ---------- Hiệu chỉnh ----------
/** Độ phình của cung từ a theo hướng t tới b; null nếu gần quay ngược lại. */
export const tangentBulge = (a: Pt, t: Pt, b: Pt) => { let w = norm(ang(sub(b, a)) - ang(t)); if (w > Math.PI) w -= TAU; return Math.abs(w) > Math.PI - 1e-4 ? null : Math.tan(w / 2); };
/** Đổi chiều dài về phía đầu gần q. */
export function lengthen(e: Shape, q: Pt, f: (l: number) => number): Shape {
  if (e.type === 'poly' && e.lift?.d3 && !e.closed && e.v.length > 1) {
    // Đa tuyến 3D: tính theo chiều dài thật
    const head = dist(q, e.v[0]) < dist(q, e.v[e.v.length - 1]), v = head ? [...e.v].reverse() : [...e.v], z = (i: number) => v[i].z ?? 0, d = v.slice(1).map((b, i) => Math.hypot(b.x - v[i].x, b.y - v[i].y, z(i + 1) - z(i))), n = f(d.reduce((a, b) => a + b, 0));
    if (!(n > 1e-9)) throw new O.OpError(tr('Chiều dài mới phải lớn hơn 0.'));
    let i = 0, s = n; while (i < d.length - 1 && s > d[i] + 1e-9) s -= d[i++]; const k = d[i] ? s / d[i] : 1, b = v[i + 1], w = [...v.slice(0, i + 1), { ...b, ...lerp(v[i], b, k), z: z(i) + (z(i + 1) - z(i)) * k }];
    return { ...e, v: head ? w.reverse() : w };
  }
  if (e.type === 'poly') return lengthenPoly(e, q, f, (s, u) => O.subCurve(s, 0, u) as PolyS);
  if (e.type === 'ellipse' && !isClosed(e)) {
    const back = dist(q, primAt(prims(e)[0], 0)) < dist(q, primAt(prims(e)[0], 1)), n = f(curveLen(e)), at = (w: number): EllipseS => (back ? { ...e, a0: norm(e.a1 - w) } : { ...e, a1: norm(e.a0 + w) });
    if (!(n > 1e-9)) throw new O.OpError(tr('Chiều dài mới phải lớn hơn 0.'));
    if (n >= curveLen({ ...e, a0: 0, a1: TAU })) throw new O.OpError(tr('Cung sẽ dài hơn cả đường elip.'));
    let lo = 0, hi = TAU; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (curveLen(at(m)) < n) lo = m; else hi = m; }
    return at(hi);
  }
  if (e.type === 'spline' && !e.closed) { // như AutoCAD: spline chỉ rút ngắn được
    const ps = prims(e), top = ps.length, L = along3(e as Entity).L, n = f(L), back = dist(q, primAt(ps[0], 0)) < dist(q, primAt(ps[top - 1], 1)), cut = (u: number) => (back ? O.subCurve(e, u, top) : O.subCurve(e, 0, u));
    if (!(n > 1e-9)) throw new O.OpError(tr('Chiều dài mới phải lớn hơn 0.'));
    if (n > L * (1 + 1e-9)) throw new O.OpError(tr('Spline chỉ rút ngắn được, không kéo dài được.'));
    let lo = 0, hi = top; for (let i = 0; i < 45; i++) { const m = (lo + hi) / 2, l = along3(cut(m) as Entity).L; if (back ? l > n : l < n) lo = m; else hi = m; }
    return cut(hi);
  }
  if (e.type !== 'line' && e.type !== 'arc') throw new O.OpError(tr('Chỉ đổi được chiều dài đoạn thẳng, cung tròn, cung elip, spline và đa tuyến hở.'));
  const za = (e.type === 'line' && e.lift?.z) || 0, zb = (e.type === 'line' && e.lift?.z1) || 0, l = Math.hypot(curveLen(e), zb - za), n = f(l);
  if (!(n > 1e-9)) throw new O.OpError(tr('Chiều dài mới phải lớn hơn 0.'));
  // Đoạn dốc: tính theo chiều dài thật và kéo theo độ dốc, như AutoCAD
  if (e.type === 'line') { const k = n / l, to = (p: Pt, x: Pt) => add(p, mul(sub(x, p), k)); return dist(q, e.a) < dist(q, e.b) ? withLift({ ...e, a: to(e.b, e.a) }, { ...e.lift, z: zb + (za - zb) * k }) : withLift({ ...e, b: to(e.a, e.b) }, { ...e.lift, z1: za + (zb - za) * k }); }
  const w = n / e.r;
  if (w >= TAU) throw new O.OpError(tr('Cung sẽ dài hơn cả đường tròn.'));
  return dist(q, polar(e.c, e.r, e.a0)) < dist(q, polar(e.c, e.r, e.a1)) ? { ...e, a0: norm(e.a1 - w) } : { ...e, a1: norm(e.a0 + w) };
}
function* cLengthen(h: Runner): Cmd {
  const m = h.mem, names: Record<string, string> = { DE: tr('Thêm'), P: tr('Phần trăm'), T: tr('Tổng') };
  const f = (l: number) => (m.lenMode === 'DE' ? l + m.lenVal : m.lenMode === 'P' ? (l * m.lenVal) / 100 : m.lenVal);
  for (;;) {
    const a = yield* pickOne(h, tr`Chọn đầu cần đổi chiều dài (${names[m.lenMode]} = ${num(m.lenVal)}${m.lenMode === 'P' ? '%' : ''}), Enter để kết thúc`, {
      opts: { DE: tr('Thêm một đoạn'), P: tr('Phần trăm'), T: tr('Tổng chiều dài', 'nút'), DY: tr('Kéo tự do') }, preview: (id, p) => { try { return [lengthen(h.doc.get(id)!, p, f)]; } catch { return []; } },
    });
    if (!a) return;
    if (a === 'DY') {
      const s = yield* pickOne(h, tr('Chọn đầu cần kéo'));
      if (!isPick(s)) continue;
      const mk = (q: Pt) => lengthen(s.e, s.p, l => {
        if (s.e.type === 'line') { const near = dist(s.p, s.e.a) < dist(s.p, s.e.b), [o, x] = near ? [s.e.b, s.e.a] : [s.e.a, s.e.b]; return (dot(sub(q, o), unit(sub(x, o))) * l) / dist(x, o); }
        const e = s.e as ArcS, w = ang(sub(q, e.c)), start = dist(s.p, polar(e.c, e.r, e.a0)) < dist(s.p, polar(e.c, e.r, e.a1));
        return e.r * norm(start ? e.a1 - w : w - e.a0);
      });
      try { if (s.e.type !== 'line' && s.e.type !== 'arc') throw new O.OpError(tr('Kéo tự do chỉ dùng cho đoạn thẳng và cung tròn.')); } catch (x) { h.log((x as Error).message, true); continue; }
      const q = yield* askPt(tr('Vị trí đầu mới'), { preview: q => { try { return [mk(q)]; } catch { return []; } } });
      if (isPt(q)) try { h.doc.replace(s.e.id, mk(q)); } catch (x) { if (!(x instanceof O.OpError)) throw x; h.log(x.message, true); }
      continue;
    }
    if (!isPick(a)) { m.lenMode = a; m.lenVal = (yield* (a === 'P' ? askNum : (t: string, d?: number, f?: (v: number) => boolean) => askDist(h, t, d, f))({ DE: tr('Đoạn thêm (âm để bớt)'), P: tr('Phần trăm so với hiện tại'), T: tr('Tổng chiều dài', 'nhập') }[a]!, a === 'P' ? 100 : m.lenVal, v => a === 'DE' || v > 0))!; continue; }
    try { h.doc.replace(a.e.id, lengthen(a.e, a.p, f)); } catch (x) { if (!(x instanceof O.OpError)) throw x; h.log(x.message, true); }
  }
}
function* cAlign(h: Runner): Cmd {
  const es = yield* select(h);
  if (!es.length) return;
  const s1 = yield* askPt(tr('Điểm nguồn thứ nhất'));
  if (!isPt(s1)) return;
  const d1 = yield* askPt(tr('Điểm đích thứ nhất'), { base: s1, preview: q => [line(s1, q)] });
  if (!isPt(d1)) return;
  const s2 = yield* askPt(tr('Điểm nguồn thứ hai, Enter để chỉ di chuyển'));
  let m = O.translate(sub(d1, s1));
  if (isPt(s2) && !same(s1, s2)) {
    const to = (q: Pt, k = 1) => O.compose(O.translate(sub(d1, s1)), O.compose(O.rotation(s1, ang(sub(q, d1)) - ang(sub(s2, s1))), O.scaling(s1, k)));
    const d2 = yield* askPt(tr('Điểm đích thứ hai'), { base: d1, preview: q => (same(q, d1) ? [] : moved(es, to(q))) });
    if (!isPt(d2) || same(d1, d2)) return;
    const s3 = yield* askPt(tr('Điểm nguồn thứ ba, Enter để tiếp tục'));
    if (isPt(s3)) {
      const d3 = yield* askPt(tr('Điểm đích thứ ba'), { base: s3 }); if (!isPt(d3)) return;
      m = to(d2); if (cross(sub(s2, s1), sub(s3, s1)) * cross(sub(d2, d1), sub(d3, d1)) < 0) m = O.compose(O.mirroring(d1, d2), m); // điểm thứ ba sang phía bên kia: hình lật qua trục
    } else m = to(d2, (yield* askOpt(tr('Co giãn cho khớp hai điểm?'), { Y: tr('Có'), N: tr('Không') }, 'N')) === 'Y' ? dist(d1, d2) / dist(s1, s2) : 1);
  }
  es.forEach(e => h.doc.replace(e.id, applied(e, m)));
}
const MATCH: Record<string, string> = { L: 'Layer', C: tr('Màu'), T: tr('Kiểu nét'), W: tr('Bề dày nét'), X: tr('Chữ'), D: tr('Kích thước'), H: tr('Gạch mặt cắt'), P: tr('Bề rộng đa tuyến') };
/** Phần thuộc tính MATCHPROP được chép, giữ trong suốt phiên làm việc. */
const matchOn = new Set(Object.keys(MATCH));
function matchTo(h: Runner, s: Entity, es: Entity[]) {
  const all = strip(s);
  h.doc.setProps(es.map(e => e.id), { ...(matchOn.has('L') && { layer: all.layer }), ...(matchOn.has('C') && { color: all.color }), ...(matchOn.has('T') && { ltype: all.ltype, lts: all.lts }), ...(matchOn.has('W') && { lw: all.lw }) });
  for (const { id } of es) {
    const e = h.doc.get(id)!;
    if (e.type === 'text' && s.type === 'text' && matchOn.has('X')) { const { st, wf, ob, ff, ...g } = e; h.doc.replace(id, { ...g, h: s.h, ...(s.st && { st: s.st }), ...(s.wf && { wf: s.wf }), ...(s.ob && { ob: s.ob }), ...(s.ff && { ff: s.ff }) } as TextS); }
    else if (e.type === 'dim' && s.type === 'dim' && matchOn.has('D')) { const { st, ov, ds, ...g } = e; h.doc.replace(id, { ...g, h: s.h, dec: s.dec, ...(s.st && { st: s.st }), ...(s.ds && { ds: s.ds }), ...(s.ov && { ov: s.ov }) } as DimS); }
    else if (e.type === 'leader' && s.type === 'leader' && matchOn.has('D')) { const n = sizeLead(e, s.text?.h ?? s.z), { tip, curved, ...g } = n; h.doc.replace(id, { ...g, ...(s.tip && { tip: s.tip }), ...(s.curved && { curved: true }), ...(n.text && s.text && { text: { ...n.text, st: s.text.st, wf: s.text.wf, ob: s.text.ob } }) }); }
    else if (e.type === 'poly' && s.type === 'poly' && matchOn.has('P')) { const w = evenWidth(s); if (w !== null && w !== evenWidth(e)) h.doc.replace(id, setWidth(e, w)); }
    else if (e.type === 'hatch' && s.type === 'hatch' && matchOn.has('H')) h.doc.replace(id, { ...restyle(e, s.pattern, s.scale, s.angle), lines: s.lines, grad: s.grad });
  }
}
function* cMatch(h: Runner): Cmd {
  let src = h.sel.size === 1 ? h.doc.get([...h.sel][0]) : undefined;
  if (!src) { const a = yield* pickOne(h, tr('Chọn đối tượng mẫu')); if (!isPick(a)) return; src = a.e; }
  const done = new Set<number>(), id = src.id, on = () => tr`Đang chép: ${[...matchOn].map(m => MATCH[m]).join(', ') || tr('không gì cả')}`;
  h.log(`${on()}.`);
  for (;;) { // chọn tới đâu áp dụng tới đó
    h.sel.clear();
    const a = yield { kind: 'select', msg: tr('Chọn đối tượng cần đổi theo mẫu, Enter để kết thúc'), live: true, opts: { S: tr('Thiết lập') } };
    if (a && 'opt' in a) {
      for (;;) {
        const k = yield* askOpt(tr`${on()}. Bật hoặc tắt`, { ...MATCH, Q: tr('Xong') }, 'Q');
        if (k === 'Q') break;
        if (!matchOn.delete(k)) matchOn.add(k);
      }
      continue;
    }
    if (!h.sel.size) break;
    const es = [...h.sel].map(i => h.doc.get(i)!).filter(e => e && e.id !== id);
    matchTo(h, h.doc.get(id)!, es); es.forEach(e => done.add(e.id));
  }
  if (done.size) h.log(tr`Đã chép thuộc tính cho ${done.size} đối tượng.`);
}
/** PEDIT Spline: đa tuyến nhiều đoạn ngắn theo đường cong lấy các đỉnh làm khung. */
function splined(src: PolyS): PolyS | null {
  const s = src.v.length > 2 ? cvSpline(src.v, src.closed) : null; if (!s) return null;
  const ps = prims(s), n = Math.max(12, Math.ceil(48 / ps.length)), v = ps.flatMap(p => Array.from({ length: n }, (_, i) => primAt(p, i / n)));
  if (!src.closed) v.push(primAt(ps[ps.length - 1], 1));
  // Bề rộng đổi đều từ đầu tới cuối
  const m = src.v.length - (src.closed ? 0 : 1), ends = wid(src.v[0].w0, src.v[m - 1].w1), N = ps.length * n, wide = isWide(src), even = evenWidth(src);
  const at = (i: number) => (even !== null ? wid(even) : widAt(ends, i / N, (i + 1) / N)), out = poly(v, src.closed);
  return wide ? { ...out, v: out.v.map((q, i) => (i < N ? { ...q, ...at(i) } : q)) } : out;
}
/** Đóng như AutoCAD: cạnh khép nối tiếp cạnh cuối, cùng bề rộng và tiếp tuyến với nó nếu nó là cung. */
function shut(e: PolyS): PolyS {
  const n = e.v.length; if (n < 3) { const w = evenWidth(e), c = { ...e, closed: true }; return w ? setWidth(c, w) : c; }
  const p = e.v[n - 2], z = e.v[n - 1], a = e.v[0], b = p.b && !same(z, a, 1e-9) ? tangentBulge(z, primTangent(bulgePrim(p, z, p.b), 1), a) ?? 0 : 0;
  return { ...e, closed: true, v: [...e.v.slice(0, -1), { x: z.x, y: z.y, b, ...wid(p.w1) }] };
}
const reopen = (e: PolyS): PolyS => { const w = evenWidth(e), c = { ...e, closed: false }; return w ? setWidth(c, w) : c; };
/** Đảo chiều như AutoCAD: hình kín bắt đầu từ đỉnh cuối cũ; đỉnh đầu mang cạnh khép. */
const turned = (e: PolyS & { lift?: Lift }): PolyS => { const s = e.lift?.s; if (s?.type === 'poly') return { ...turned({ ...e, lift: undefined }), lift: { ...e.lift, s: turned(s) } } as PolyS; const v = O.reversed(e.closed ? [...e.v, e.v[0]] : e.v); return { ...e, v: e.closed ? [...v.slice(1, -1), v[0]] : v }; };
function* cPedit(h: Runner): Cmd {
  const a = yield* pickOne(h, tr('Chọn đa tuyến, đoạn thẳng, cung hoặc đường cong'));
  if (!isPick(a)) return;
  const id = a.e.id;
  if (h.scripted && a.e.type !== 'poly' && (yield* askOpt(tr('Đối tượng này chưa phải đa tuyến. Chuyển thành đa tuyến?'), { Y: tr('Có'), N: tr('Không') }, 'Y')) === 'N') return;
  if (a.e.type !== 'poly' && levelOf(a.e) === null) throw new O.OpError(tr('Hình 3D không chuyển thành đa tuyến phẳng được.'));
  if (a.e.type === 'line') h.doc.replace(id, poly([a.e.a, a.e.b]));
  else if (a.e.type === 'arc') { const g = prims(a.e)[0] as ArcP, n = g.sw > Math.PI ? 2 : 1; h.doc.replace(id, { type: 'poly', closed: false, v: Array.from({ length: n + 1 }, (_, i) => ({ ...primAt(g, i / n), b: i < n ? Math.tan(g.sw / n / 4) : 0 })) }); }
  else if (a.e.type === 'spline' || a.e.type === 'ellipse') { // chia nhỏ thành các đoạn thẳng
    const ps = prims(a.e), n = Math.max(8, Math.ceil(96 / ps.length)), v = ps.flatMap(p => Array.from({ length: n }, (_, i) => primAt(p, i / n)));
    if (!isClosed(a.e)) v.push(primAt(ps[ps.length - 1], 1));
    h.doc.replace(id, poly(v, isClosed(a.e))); h.log(tr`Đã đổi thành đa tuyến ${v.length} đỉnh.`);
  } else if (a.e.type !== 'poly') throw new O.OpError(tr('Đối tượng này không chuyển thành đa tuyến được.'));
  const marks: number[] = [];
  let frame: PolyS | null = null, curve = fitArcs; // đa tuyến trước khi làm trơn, để D trả lại và để làm trơn lại khi đóng, mở
  for (;;) {
    const e = h.doc.get(id) as Entity & PolyS, k = yield* askOpt(tr('Sửa đa tuyến'), { ...(e.closed ? { O: tr('Mở') } : { C: tr('Đóng kín') }), J: tr('Nối thêm'), W: tr('Bề rộng'), F: tr('Trơn qua đỉnh'), S: tr('Trơn theo khung'), D: tr('Duỗi thẳng'), R: tr('Đảo chiều'), ...(marks.length && { U: tr('Lùi') }), X: tr('Xong') }, 'X');
    if (k === 'X') return;
    if (k === 'U') { h.doc.back(marks.pop()!); frame = null; continue; }
    if ((k === 'F' || k === 'S' || k === 'W') && e.lift?.d3) { h.log(tr('Đa tuyến 3D chỉ có các đoạn thẳng, không có bề rộng.'), true); continue; }
    if (k === 'W') {
      const w = (yield* askDist(h, tr('Bề rộng mới cho mọi cạnh'), evenWidth(e) ?? 0, x => x >= 0))!;
      marks.push(h.doc.mark()); if (frame) frame = setWidth(frame, w); h.doc.replace(id, setWidth(e, w)); continue;
    }
    marks.push(h.doc.mark());
    if (k === 'F' || k === 'S') {
      const src: PolyS = frame ?? e, f = k === 'F' ? fitArcs : splined, r = f(src); if (!r) { h.log(tr('Cần ít nhất 3 đỉnh để làm trơn.'), true); marks.pop(); continue; }
      frame = src; curve = f; h.doc.replace(id, r); continue;
    }
    if (k === 'C' || k === 'O') { const f = k === 'C' ? shut : reopen, r: PolyS | null = frame && curve(f(frame)); if (frame && r) { frame = f(frame); h.doc.replace(id, r); } else { frame = null; h.doc.replace(id, f(e)); } }
    else if (k === 'D') { const s: PolyS = frame ?? e; frame = null; h.doc.replace(id, { ...e, v: s.v.map(v => ({ ...v, b: 0 })) }); }
    else if (k === 'R') { if (frame) frame = turned(frame); h.doc.replace(id, turned(e)); }
    else {
      h.sel.clear();
      frame = null;
      let es = (yield* select(h, tr('Chọn các đoạn cần nối thêm, Enter để tiếp tục'))).filter(x => x.id !== id);
      h.sel.clear();
      try { es = O.level([e, ...es], e).slice(1); const r = O.join([e, ...es]); h.doc.replace(id, r.poly); h.doc.remove(r.used.slice(1).map(i => es[i - 1].id)); h.log(tr`Đã nối thêm ${r.used.length - 1} đoạn.`); }
      catch (x) { if (!(x instanceof O.OpError)) throw x; h.log(x.message, true); }
    }
  }
}
/** Khóa nhận dạng hình trùng nhau, không phân biệt chiều vẽ của đoạn thẳng. */
function key(e: Entity): string {
  const { id, ...g } = e, f = (p: Pt) => `${p.x.toFixed(5)},${p.y.toFixed(5)}`;
  if (e.type === 'line') { const [p, q] = [f(e.a), f(e.b)].sort(); return `line ${p} ${q} ${e.layer} ${e.color} ${e.ltype} ${e.lw} ${e.lts} ${e.tra ?? ''} ${e.lift ? JSON.stringify(e.lift) : ''}`; }
  return JSON.stringify(g, (k, v) => (k === 'def' ? v.name : typeof v === 'number' ? Number(v.toFixed(5)) + 0 : v));
}
function* cOverkill(h: Runner): Cmd {
  const es = yield* select(h, tr('Chọn vùng cần dọn (ALL để chọn hết), Enter để tiếp tục')), held = new Set(h.doc.every().flatMap(e => (e.type === 'dim' ? (e.bond ?? []).flatMap(pinIds) : e.type === 'hatch' ? (e.bond?.ids ?? []).flat() : []))), { del, put } = overkill(es, key, held);
  for (const [id, s] of put) h.doc.replace(id, s);
  h.doc.remove([...del]); h.sel.clear();
  if (es.length) h.log(del.size || put.size ? tr`Đã xóa ${del.size} đối tượng trùng, chồng hoặc dài bằng 0; gộp hoặc gọn lại ${put.size} đối tượng.` : tr('Không có đối tượng trùng.'));
}
function* cFind(h: Runner): Cmd {
  const a = yield* askFree(tr('Tìm chữ')), b = a ? yield* askFree(tr('Thay bằng (để trống nếu chỉ tìm)'), '') : null;
  if (!a) return;
  const hit = (s?: string) => !!s && s.toLowerCase().includes(a.toLowerCase()), re = new RegExp(a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), put = (s: string) => s.replace(re, () => b!);
  const es = h.doc.list().filter(e => h.doc.isEditable(e) && ((e.type === 'text' && hit(e.s)) || (e.type === 'dim' && hit(e.text)) || (e.type === 'leader' && hit(e.text?.s)) || (e.type === 'insert' && e.att?.some(t => hit(t.s)))));
  if (b) for (const e of es) {
    if (e.type === 'text') h.doc.replace(e.id, swapped(e, put)); else if (e.type === 'dim') h.doc.replace(e.id, { ...e, text: put(e.text!) }); else if (e.type === 'leader') h.doc.replace(e.id, retext(e, { ...e.text!, s: put(e.text!.s) }));
    else if (e.type === 'insert') h.doc.replace(e.id, { ...e, att: e.att!.map(t => swapped(t, put)) });
  }
  h.sel = new Set(es.map(e => e.id));
  h.log(es.length ? tr`${b ? tr('Đã thay trong') : tr('Tìm thấy')} ${es.length} đối tượng, đang được chọn.` : tr`Không tìm thấy "${a}".`, !es.length);
}

// ---------- Tra cứu ----------
const at = (p: Pt) => `(${num(p.x)}, ${num(p.y)})`;
/** u: hệ trục để đọc tọa độ và góc. */
export function describe(e: Entity, d: Doc, u = WORLD): string {
  if (!isWorld(u)) e = O.transform(e as Shape, into(u)) as Entity;
  const L = trueLen(e as Shape), S = e.type === 'hatch' || prims(e).length ? trueArea(e as Shape) : null, more: string[] = [];
  const l = (e as Shape).lift, at3 = (p: Pt, z = 0) => (l ? `(${num(p.x)}, ${num(p.y)}, ${num(z)})` : at(p));
  if (e.type === 'line') more.push(tr`từ ${at3(e.a, l?.z)} đến ${at3(e.b, l?.z1)}`, tr`góc ${num(norm(ang(sub(e.b, e.a))) / deg)}°`);
  else if (e.type === 'circle' || e.type === 'arc') more.push(tr`tâm ${at(e.c)}`, tr`bán kính ${num(e.r)}`);
  else if (e.type === 'ellipse') more.push(tr`tâm ${at(e.c)}`); else if (e.type === 'xline') more.push(e.ray ? tr('tia') : tr('vô hạn'), tr`qua ${at(e.p)}`, tr`góc ${num(norm(ang(e.u)) / deg)}°`); else if (e.type === 'spline') more.push(e.fit ? tr`đi qua ${e.fit.length} điểm` : tr`${e.c.length} điểm điều khiển`, tr`bậc ${e.deg}`, e.closed ? tr('kín') : tr('hở')); else if (e.type === 'poly') more.push(tr`${e.v.length} đỉnh`, e.closed ? tr('kín') : tr('hở'), ...(isWide(e) ? [tr`bề rộng ${evenWidth(e) === null ? tr('thay đổi') : num(evenWidth(e)!)}`] : []));
  else if (e.type === 'text') more.push(`"${e.s}"`, tr`tại ${at(e.p)}`, tr`cao ${num(e.h)}`); else if (e.type === 'point') more.push(tr`tại ${at(e.p)}`);
  else if (e.type === 'dim') more.push(tr`giá trị ${num(dimValue(e))}`); else if (e.type === 'insert') more.push(`"${nameOf(e.def)}"`, tr`tại ${at(e.p)}`, tr`tỷ lệ ${num(e.sx)}`, tr`góc ${num(e.rot / deg)}°`); else if (e.type === 'wipe') more.push(tr`${e.v.length} đỉnh`); else if (e.type === 'image') more.push(`"${e.def.name}"`, refPath(e.def, d.path), tr`tại ${at(e.o)}`, `${num(len(e.u))} × ${num(len(e.v))}`, tr`góc ${num(ang(e.u) / deg)}°`); else if (e.type === 'hatch') more.push(e.pattern); else if (e.type === 'viewport') more.push(tr`tỷ lệ ${scaleText(e.k * (d.layouts.find(l => l.id === e.sp)?.u ?? 1))}`, tr`khổ ${num(e.w)} × ${num(e.h)}`, ...(e.lock ? [tr('khóa tỷ lệ')] : []), ...(e.off ? [tr('đang tắt')] : [])); else if (e.type === 'leader') more.push(...(e.text ? [`"${e.text.s}"`, tr`cao ${num(e.text.h)}`] : []), tr`${e.arms.reduce((n, a) => n + a.lines.length, 0)} mũi tên`, tr`tại ${at(e.arms[0].p)}`);
  if (l?.s) more.push(tr('nằm nghiêng trong không gian')); else if (l?.d3 && e.type === 'poly') { const z = e.v.map(q => q.z ?? 0); more.push(tr`cao độ Z từ ${num(Math.min(...z))} đến ${num(Math.max(...z))}`); } else if (l?.z && e.type !== 'line') more.push(tr`cao độ Z ${num(l.z)}`);
  if (L) more.push(tr`dài ${num(L)}`);
  if (S) more.push(tr`diện tích ${num(S)}`);
  return `${TYPE_NAMES[e.type]}: ${more.join(', ')}; layer ${e.layer}${e.ltype ? tr`, nét ${e.ltype === 'BYBLOCK' ? 'ByBlock' : e.ltype}` : ''}${e.lts ? tr`, tỷ lệ nét ${e.lts}` : ''}${e.lw !== undefined && e.lw >= 0 ? tr`, dày ${(e.lw / 100).toFixed(2)} mm` : ''}${d.isEditable(e) ? '' : tr(', đang khóa')}`;
}
function* cList(h: Runner): Cmd { const es = yield* select(h); es.slice(0, 50).forEach(e => h.log(describe(e, h.doc, h.ucs))); if (es.length > 50) h.log(tr`... và ${es.length - 50} đối tượng khác.`); }
function* cId(h: Runner): Cmd { const p = yield* askPt(tr('Điểm cần xem tọa độ')); if (isPt(p)) { const q = h.inU(p); h.log(`X = ${num(q.x)}, Y = ${num(q.y)}`); } }
function* cSimilar(h: Runner): Cmd {
  const es = yield* select(h, tr('Chọn đối tượng mẫu, Enter để tiếp tục')), k = (e: Entity) => `${e.type} ${e.layer} ${e.type === 'insert' ? nameOf(e.def) : ''}`, ks = new Set(es.map(k));
  h.sel = new Set(h.doc.list().filter(e => h.doc.isEditable(e) && ks.has(k(e))).map(e => e.id));
  h.log(tr`Đang chọn ${h.sel.size} đối tượng cùng loại và cùng layer.`);
}

// ---------- Layer ----------
const isolated = new WeakMap<Doc, string[]>();
const show = (h: Runner, on: (n: string) => boolean) => h.doc.layers.forEach(l => { if (l.visible !== on(l.name)) h.doc.updateLayer(l.name, { visible: on(l.name) }); });
function* cLayIso(h: Runner): Cmd {
  const es = yield* select(h, tr('Chọn đối tượng trên các layer cần giữ lại, Enter để tiếp tục')), keep = new Set(es.map(e => e.layer));
  if (!es.length) return;
  if (!isolated.has(h.doc)) isolated.set(h.doc, h.doc.layers.filter(l => l.visible).map(l => l.name));
  show(h, n => keep.has(n));
  if (!keep.has(h.doc.current)) h.doc.setCurrent(es[0].layer);
  h.sel.clear(); h.log(tr`Chỉ hiện layer ${[...keep].join(', ')}. Gõ LAYUNISO để hiện lại.`);
}
function* cLayUniso(h: Runner): Cmd {
  const v = isolated.get(h.doc);
  if (!v) { h.log(tr('Chưa có layer nào được cô lập.'), true); return; }
  h.doc.layers.forEach(l => { if (!l.visible && v.includes(l.name)) h.doc.updateLayer(l.name, { visible: true }); }); isolated.delete(h.doc);
}
const layPick = (msg: string, f: (h: Runner, n: string) => string, once = false) => function* (h: Runner): Cmd {
  do { const a = yield* pickOne(h, msg); if (!isPick(a)) return; h.log(f(h, a.e.layer)); } while (!once);
};
function* cLayUnlock(h: Runner): Cmd {
  const ls = h.doc.layers.filter(l => l.locked).map(l => l.name);
  if (!ls.length) { h.log(tr('Không có layer nào đang khóa.')); return; }
  const n = yield* askText(tr`Layer cần mở khóa (${ls.join(', ')}), Enter để mở tất cả`, '*');
  if (!n) return;
  const hit = ls.filter(l => n === '*' || l.toLowerCase() === n.toLowerCase());
  hit.forEach(l => h.doc.updateLayer(l, { locked: false }));
  h.log(hit.length ? tr`Đã mở khóa ${hit.join(', ')}.` : tr`Không có layer khóa tên "${n}".`, !hit.length);
}
function* cPurge(h: Runner): Cmd {
  const d = h.doc, blocks = d.blocks.length, layers = d.layers.length, styles = d.styles.length;
  for (let n = -1; n !== d.blocks.length;) { n = d.blocks.length; for (const b of [...d.blocks]) if (!b.xref) d.removeBlock(b.name); }
  const all: Entity[] = [...d.every(), ...d.blocks.flatMap(b => b.ents)], atts = all.flatMap(e => (e.type === 'insert' ? ((e as InsertS).att ?? []) : [])), used = new Set(atts.map(a => a.layer));
  for (const l of [...d.layers]) if (l.name.toLowerCase() !== 'defpoints' && !used.has(l.name)) d.removeLayer(l.name);
  const st = new Set([...all, ...atts].map(e => (e.type === 'leader' ? e.text?.st : 'st' in e ? e.st : undefined)));
  const ds = new Set(all.flatMap(e => (e.type === 'dim' && e.ds ? [parentName(e.ds.name)] : []))), kinds = d.dimStyles.length;
  d.dimStyles = d.dimStyles.filter(s => { const p = parentName(s.name); return p === d.dimCur().name || p === 'Standard' || ds.has(p); });
  for (const s of d.dimStyles) st.add(s.st); for (const s of d.tabStyles) for (const r of [s.data, s.title, s.head]) st.add(r.st); for (const e of all as Shape[]) if (isTab(e)) for (const c of e.def.tab.cells.flat()) st.add(c.st);
  d.styles = d.styles.filter(s => s === d.textStyle || s.name === 'Standard' || st.has(s));
  h.log(tr`Đã dọn ${blocks - d.blocks.length} khối, ${layers - d.layers.length} layer, ${styles - d.styles.length} kiểu chữ, ${kinds - d.dimStyles.length} kiểu kích thước không dùng.`);
}
function* cStyle(h: Runner): Cmd {
  const d = h.doc, n = yield* askText(tr`Tên kiểu chữ (đang có: ${d.styles.map(s => s.name).join(', ')})`, d.textStyle.name);
  if (!n) return;
  const old = d.styles.find(s => s.name.toLowerCase() === n.toLowerCase());
  if (old) { d.textStyle = old; h.log(tr`Kiểu chữ hiện hành: ${old.name} (${old.family ?? old.font}).`); return; }
  if (/[<>/\\":;?*|=,`]/.test(n)) throw new O.OpError(tr('Tên kiểu chữ có ký tự không hợp lệ.'));
  const f = yield* askFree(tr('Font: tên font Windows (ví dụ Times New Roman) hoặc file .shx'), 'Arial');
  if (!f) return;
  const wf = (yield* askNum(tr('Hệ số rộng'), 1, v => v > 0 && v <= 100))!, ob = (yield* askNum(tr('Độ nghiêng (độ)'), 0, v => Math.abs(v) < 85))!, shx = /\.shx$/i.test(f);
  const s: TextStyle = { name: n, font: shx ? f : `${f.toLowerCase().replace(/\s+/g, '')}.ttf`, big: '', h: 0, wf, ob, gen: 0, bits: 0, ...(!shx && { family: f, flags: 0 }) };
  d.styles = [...d.styles, s]; d.textStyle = s;
  h.log(tr`Đã tạo kiểu chữ ${n}, dùng cho chữ viết từ bây giờ.`);
}
function* cPan(h: Runner): Cmd {
  const a = yield* askPt(tr('Điểm gốc'), { noSnap: true });
  if (!isPt(a)) return;
  const b = yield* askPt(tr('Điểm đến'), { base: a, noSnap: true });
  if (isPt(b)) h.view.pan(sub(b, a));
}
type Num = { [K in keyof Runner['mem']]: Runner['mem'][K] extends number ? K : never }[keyof Runner['mem']];
const sysvar = (name: string, k: Num, label: string, ok: (v: number) => boolean): Command => ({ name, aliases: [], label, group: tr('Biến'), run: function* (h) { h.mem[k] = (yield* askNum(`${label} (${name})`, h.mem[k], ok))!; h.log(`${name} = ${num(h.mem[k])}`); } });

const D = tr('Vẽ'), M = tr('Hiệu chỉnh'), K = tr('Kích thước'), T = tr('Công cụ'), L = 'Layer', pos = (v: number) => v > 0, int = (v: number) => Number.isInteger(v) && v >= 0 && v <= 8;
export const MORE: Command[] = [
  { name: 'DIMANGULAR', aliases: ['DAN'], label: tr('Góc', 'lệnh'), group: K, run: cDimAngular },
  { name: 'DIMCONTINUE', aliases: ['DCO'], label: tr('Nối tiếp'), group: K, run: chain(false) },
  { name: 'DIMBASELINE', aliases: ['DBA'], label: tr('Chung gốc'), group: K, run: chain(true) },
  { name: 'DIMCENTER', aliases: ['DCE'], label: tr('Dấu tâm'), group: K, run: cDimCenter },
  { name: 'CENTERMARK', aliases: ['CM'], label: tr('Đường tâm lỗ'), group: K, run: cCenterMark },
  { name: 'CENTERLINE', aliases: ['CL'], label: tr('Đường tâm hai cạnh'), group: K, run: cCenterLine },
  { name: 'SPLINE', aliases: ['SPL'], label: tr('Đường cong'), group: D, run: cSpline },
  { name: 'XLINE', aliases: ['XL'], label: tr('Đường dựng hình'), group: D, run: cXline },
  { name: 'RAY', aliases: [], label: tr('Tia'), group: D, run: cRay },
  { name: 'DONUT', aliases: ['DO'], label: tr('Vành khăn'), group: D, run: cDonut },
  { name: 'REVCLOUD', aliases: [], label: tr('Đám mây sửa đổi'), group: D, run: cRevcloud },
  { name: 'BOUNDARY', aliases: ['BO', 'BPOLY'], label: tr('Biên vùng kín'), group: D, run: cBoundary },
  { name: 'DIVIDE', aliases: ['DIV'], label: tr('Chia đều'), group: D, run: split(true) },
  { name: 'MEASURE', aliases: ['ME'], label: tr('Chia theo khoảng'), group: D, run: split(false) },
  { name: 'LENGTHEN', aliases: ['LEN'], label: tr('Đổi chiều dài'), group: M, run: cLengthen },
  { name: 'ALIGN', aliases: ['AL'], label: tr('Gióng thẳng'), group: M, run: cAlign },
  { name: 'MATCHPROP', aliases: ['MA', 'PAINTER'], label: tr('Chép thuộc tính'), group: M, run: cMatch },
  { name: 'PEDIT', aliases: ['PE'], label: tr('Sửa đa tuyến'), group: M, run: cPedit },
  { name: 'OVERKILL', aliases: ['OV', '-OVERKILL'], label: tr('Xóa nét trùng'), group: M, run: cOverkill },
  { name: 'FIND', aliases: [], label: tr('Tìm và thay chữ'), group: T, run: cFind },
  { name: 'LIST', aliases: ['LI', 'LS'], label: tr('Thông tin đối tượng'), group: T, run: cList },
  { name: 'ID', aliases: [], label: tr('Tọa độ điểm'), group: T, run: cId },
  { name: 'SELECTSIMILAR', aliases: [], label: tr('Chọn tương tự'), group: T, run: cSimilar },
  { name: 'PURGE', aliases: ['PU'], label: tr('Dọn phần không dùng'), group: T, run: cPurge },
  { name: '-STYLE', aliases: [], label: tr('Kiểu chữ (dòng lệnh)'), group: T, run: cStyle },
  { name: 'LAYISO', aliases: [], label: tr('Cô lập layer'), group: L, run: cLayIso },
  { name: 'LAYUNISO', aliases: [], label: tr('Bỏ cô lập'), group: L, run: cLayUniso },
  { name: 'LAYOFF', aliases: [], label: tr('Tắt layer'), group: L, run: layPick(tr('Chọn đối tượng trên layer cần tắt, Enter để kết thúc'), (h, n) => { h.doc.updateLayer(n, { visible: false }); return tr`Đã tắt layer ${n}. Gõ LAYON để bật lại tất cả.`; }) },
  { name: 'LAYON', aliases: [], label: tr('Bật mọi layer'), group: L, run: function* (h) { show(h, () => true); } },
  { name: 'LAYFRZ', aliases: [], label: tr('Đóng băng layer'), group: L, run: layPick(tr('Chọn đối tượng trên layer cần đóng băng, Enter để kết thúc'), (h, n) => { if (n === h.doc.current) throw new O.OpError(tr('Không đóng băng được layer hiện hành.')); h.doc.updateLayer(n, { frozen: true }); return tr`Đã đóng băng layer ${n}. Gõ LAYTHW để hiện lại.`; }) },
  { name: 'LAYTHW', aliases: [], label: tr('Rã băng mọi layer'), group: L, run: function* (h) { h.doc.layers.forEach(l => { if (l.frozen) h.doc.updateLayer(l.name, { frozen: undefined }); }); } },
  { name: 'LAYMCUR', aliases: [], label: tr('Theo đối tượng'), group: L, run: layPick(tr('Chọn đối tượng để lấy layer của nó làm hiện hành'), (h, n) => { h.doc.setCurrent(n); return tr`Layer hiện hành: ${n}.`; }, true) },
  { name: 'LAYCUR', aliases: [], label: tr('Đưa về layer hiện hành'), group: L, run: function* (h) { const es = yield* select(h); if (!es.length) return; h.doc.setProps(es.map(e => e.id), { layer: h.doc.current }); h.log(tr`Đã chuyển ${es.length} đối tượng sang layer ${h.doc.current}.`); } },
  { name: 'LAYLCK', aliases: [], label: tr('Khóa layer'), group: L, run: layPick(tr('Chọn đối tượng trên layer cần khóa'), (h, n) => { h.doc.updateLayer(n, { locked: true }); return tr`Đã khóa layer ${n}.`; }, true) },
  { name: 'LAYULK', aliases: [], label: tr('Mở khóa layer'), group: L, run: cLayUnlock },
  { name: 'PAN', aliases: ['P'], label: tr('Kéo khung nhìn'), group: tr('Xem'), run: cPan },
  { name: 'DIMCEN', aliases: [], label: tr('Cỡ dấu tâm'), group: tr('Biến'), run: cDimCen },
  sysvar('TEXTSIZE', 'textH', tr('Chiều cao chữ'), pos), sysvar('FILLETRAD', 'fillet', tr('Bán kính bo góc'), v => v >= 0), sysvar('OFFSETDIST', 'offset', tr('Khoảng cách song song'), pos), sysvar('HPSCALE', 'hScale', tr('Tỷ lệ mẫu gạch'), pos), sysvar('HPANG', 'hAngle', tr('Góc mẫu gạch'), () => true), sysvar('HPISLANDDETECTION', 'hIsl', tr('Vòng lồng nhau trong gạch mới (0 xen kẽ, 1 chỉ vành ngoài, 2 tô kín)'), v => v === 0 || v === 1 || v === 2), sysvar('HPASSOC', 'hAssoc', tr('Gạch mới liên kết với đường bao (0, 1)'), v => v === 0 || v === 1),
];
