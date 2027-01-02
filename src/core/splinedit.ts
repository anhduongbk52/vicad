/** SPLINEDIT: sửa đường cong spline. */
import { tr } from './lang';
import { ArcP, BezP, Pt, dist, lerp, polar, primAt, primTangent, same, sub, unit } from './geom';
import { Entity, Shape, SplineS, isClosed, nearest, poly, prims } from './entities';
import { G, askNum, askOpt, askPt, isPt, select } from './ask';
import { isPick, pickOne } from './commands2';
import { reverse } from './commands8';
import { bezOf, cvSpline, fitSpline, joinBez, mkSpline, movePoint, zSide } from './spline';
import { type V3, flatOf, levelOf, toWorld, withLift } from './lift';
import * as O from './ops';
import type { Cmd, Command, Runner } from './runner';

const err = (s: string): never => { throw new O.OpError(s); };
type H3 = [number, number, number];
const up = (p: Pt, w: number): H3 => [p.x * w, p.y * w, w], mix = (a: H3, b: H3, t: number): H3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], down = (h: H3): Pt => ({ x: h[0] / h[2], y: h[1] / h[2] });
/** Nâng bậc một đoạn Bezier, hình giữ nguyên. */
export function raise(b: BezP, deg: number): BezP {
  let h = b.c.map((p, i) => up(p, b.w?.[i] ?? 1)); while (h.length <= deg) { const n = h.length; h = Array.from({ length: n + 1 }, (_, i) => (i === 0 ? h[0] : i === n ? h[n - 1] : mix(h[i], h[i - 1], i / n))); }
  return { k: 'b', c: h.map(down), ...(b.w && { w: h.map(x => x[2]) }) };
}
/** Đoạn thẳng, cung thành Bezier; cung được chia thành các phần không quá 90 độ, đúng tuyệt đối nhờ trọng số. */
function toBez(e: Shape): BezP[] | null {
  if (e.type === 'spline') return bezOf(e); const out: BezP[] = [];
  for (const p of prims(e)) {
    if (p.k === 's') out.push({ k: 'b', c: [p.a, p.b] }); else if (p.k === 'a') { const g = p as ArcP, n = Math.max(1, Math.ceil(Math.abs(g.sw) / (Math.PI / 2) - 1e-9)), s = g.sw / n; for (let i = 0; i < n; i++) { const a = g.a0 + s * i; out.push({ k: 'b', c: [polar(g.c, g.r, a), polar(g.c, g.r / Math.cos(s / 2), a + s / 2), polar(g.c, g.r, a + s)], w: [1, Math.cos(s / 2), 1] }); } } else if (p.k === 'b') out.push(p); else return null;
  }
  return out;
}
const flip = (b: BezP): BezP => ({ k: 'b', c: [...b.c].reverse(), ...(b.w && { w: [...b.w].reverse() }) });
/** Nối các đường chạm đầu vào spline e. */
export function joinSpline(e: SplineS, es: Shape[]): { s: SplineS; used: number[] } | null {
  let bs = bezOf(e); const used: number[] = [], end = (l: BezP[], z: boolean) => { const b = l[z ? l.length - 1 : 0]; return b.c[z ? b.c.length - 1 : 0]; };
  for (let go = true; go;) { go = false; for (let i = 0; i < es.length; i++) { if (used.includes(i) || isClosed(es[i])) continue; let l = toBez(es[i]); if (!l?.length) continue; const T = 1e-6; if (same(end(l, true), end(bs, true), T) || same(end(l, false), end(bs, false), T)) l = l.map(flip).reverse(); if (same(end(l, false), end(bs, true), T)) bs = [...bs, ...l]; else if (same(end(l, true), end(bs, false), T)) bs = [...l, ...bs]; else continue; used.push(i); go = true; } }
  const d = Math.max(...bs.map(b => b.c.length - 1)); return used.length ? { s: joinBez(bs.map(b => raise(b, d))), used } : null;
}
/** Một đoạn Bezier trong không gian. */
interface Bez3 { c: V3[]; w?: number[] }
function toBez3(e: Shape): Bez3[] | null {
  const l = e.lift, zip = (a: BezP[], z: (i: number, k: number) => number): Bez3[] => a.map((b, i) => ({ c: b.c.map((p, k): V3 => [p.x, p.y, z(i, k)]), ...(b.w && { w: b.w }) }));
  if (l?.s && l.n) { const n = l.n, a = toBez(flatOf(e)); return a && a.map(b => ({ c: b.c.map(p => toWorld(n, p, l.z ?? 0)), ...(b.w && { w: b.w }) })); }
  if (l?.zs && e.type === 'spline') { const b = bezOf(zSide(e, l.zs)); return zip(bezOf(e), (i, k) => b[i].c[k].y); }
  if (e.type === 'line') return [{ c: [[e.a.x, e.a.y, l?.z ?? 0], [e.b.x, e.b.y, l?.z1 ?? 0]] }];
  if (e.type === 'poly' && l?.d3) return e.v.slice(1).map((q, i) => ({ c: [[e.v[i].x, e.v[i].y, e.v[i].z ?? 0], [q.x, q.y, q.z ?? 0]] }));
  const a = toBez(e), z = levelOf(e); return a && z !== null ? zip(a, () => z) : null;
}
/** Nối các đường chạm đầu nhau trong không gian với es[0], như AutoCAD: toàn đoạn thẳng thì thành đa tuyến 3D, có đường cong thì thành spline; hai đoạn cùng nằm trên một đường thẳng thì thành một đoạn. */
export function join3(es: Shape[]): { s: Shape; used: number[] } | null {
  const gap = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), T = 1e-5;
  if (es.every(e => e.type === 'line' && !(e.lift?.n && e.lift.t))) {
    const v = es.flatMap(e => toBez3(e)![0].c), o = v[0], d: V3 = [v[1][0] - o[0], v[1][1] - o[1], v[1][2] - o[2]], L = Math.hypot(...d); const t = v.map(p => ((p[0] - o[0]) * d[0] + (p[1] - o[1]) * d[1] + (p[2] - o[2]) * d[2]) / (L * L || 1));
    if (L > 1e-9 && v.every((p, i) => gap(p, [o[0] + d[0] * t[i], o[1] + d[1] * t[i], o[2] + d[2] * t[i]]) < 1e-6)) { const at = (k: number) => v[t.indexOf(k)], a = at(Math.min(...t)), b = at(Math.max(...t)); return { s: withLift({ ...es[0], a: { x: a[0], y: a[1] }, b: { x: b[0], y: b[1] } } as Shape, { ...es[0].lift, z: a[2], z1: b[2] }), used: es.map((_, i) => i) }; }
  }
  const ps = es.map(e => (isClosed(e) ? null : toBez3(e))), used = [0]; let bs = ps[0]; if (!bs?.length) return null;
  const a = (l: Bez3[]) => l[0].c[0], z = (l: Bez3[]) => l[l.length - 1].c[l[l.length - 1].c.length - 1], back = (l: Bez3[]): Bez3[] => l.map(b => ({ c: [...b.c].reverse(), ...(b.w && { w: [...b.w].reverse() }) })).reverse();
  for (let go = true; go && gap(a(bs), z(bs)) > T;) { go = false; for (let i = 1; i < es.length && !go; i++) { let l = ps[i]; if (!l?.length || used.includes(i)) continue; if (gap(z(l), z(bs)) < T || gap(a(l), a(bs)) < T) l = back(l); if (gap(a(l), z(bs)) < T) bs = [...bs, ...l]; else if (gap(z(l), a(bs)) < T) bs = [...l, ...bs]; else continue; used.push(i); go = true; } }
  if (used.length < 2) return null;
  if (bs.every(b => b.c.length === 2 && !b.w) && !used.some(i => es[i].type === 'spline')) { const v = [a(bs), ...bs.map(b => b.c[1])], closed = gap(a(bs), z(bs)) < T; if (closed) v.pop(); return { s: withLift({ type: 'poly', closed, v: v.map(p => ({ x: p[0], y: p[1], z: p[2], b: 0 })) }, { d3: true }), used }; }
  const d = Math.max(...bs.map(b => b.c.length - 1)), side = (k: 1 | 2) => joinBez(bs!.map(b => raise({ k: 'b', c: b.c.map(p => ({ x: p[0], y: p[k] })), ...(b.w && { w: b.w }) }, d)));
  return { s: withLift(side(1), { zs: side(2).c.map(p => p.y) }), used };
}
/** Thêm một điểm điều khiển ở tham số t của nút; hình giữ nguyên. */
export function insertKnot(e: SplineS, t: number): SplineS | null {
  const p = e.deg, U = e.knots, n = e.c.length; let k = p; while (k < n - 1 && t >= U[k + 1]) k++; const h = e.c.map((q, i) => up(q, e.w?.[i] ?? 1));
  const q = Array.from({ length: n + 1 }, (_, i): H3 => (i <= k - p ? h[i] : i > k ? h[i - 1] : mix(h[i - 1], h[i], (t - U[i]) / (U[i + p] - U[i])))); return mkSpline(p, [...U.slice(0, k + 1), t, ...U.slice(k + 1)], q.map(down), e.w && q.map(x => x[2]));
}
/** Nút ứng với vị trí u trên đường (số đoạn cộng phần trong đoạn). */
export function knotAt(e: SplineS, u: number): number { const s: [number, number][] = []; for (let k = e.deg; k < e.c.length; k++) if (e.knots[k + 1] - e.knots[k] > 1e-12 * Math.max(1, Math.abs(e.knots[k + 1]))) s.push([e.knots[k], e.knots[k + 1]]); const i = Math.min(s.length - 1, Math.max(0, Math.floor(u))); return s[i][0] + (s[i][1] - s[i][0]) * Math.min(1, u - i); }
export const closeSpline = (e: SplineS): SplineS | null => (e.fit ? fitSpline(e.fit, true) : e.w ? null : cvSpline(e.c, true));
export function openSpline(e: SplineS): SplineS | null {
  if (e.fit) return fitSpline(e.fit, false); const n = e.c.length, p = e.deg, wrap = n > 2 * p && e.c.slice(n - p).every((q, i) => same(q, e.c[i], 1e-9));
  return wrap ? cvSpline(e.c.slice(0, n - p)) : e.w ? null : mkSpline(p, e.knots, [...e.c.slice(0, -1), lerp(e.c[n - 2], e.c[n - 1], 0.5)]);
}
/** Chia thành đa tuyến; sai lệch giữa cung và dây không quá tol. */
export function flatSpline(e: SplineS, tol: number) {
  const bs = bezOf(e), v: Pt[] = []; for (const b of bs) { const cut = (a: number, z: number, depth: number) => { const A = primAt(b, a), Z = primAt(b, z), l = dist(A, Z), off = [0.25, 0.5, 0.75].map(k => { const q = primAt(b, a + (z - a) * k), d = sub(Z, A); return l > 1e-12 ? Math.abs((q.x - A.x) * d.y - (q.y - A.y) * d.x) / l : dist(q, A); }); if (depth < 12 && (depth < 1 || Math.max(...off) > tol)) { const m = (a + z) / 2; cut(a, m, depth + 1); cut(m, z, depth + 1); } else v.push(A); }; cut(0, 1, 0); }
  const c = isClosed(e); if (!c) v.push(primAt(bs[bs.length - 1], 1)); return poly(v, c);
}
const near = (ps: Pt[], q: Pt) => ps.reduce((k, p, i) => (dist(p, q) < dist(ps[k], q) ? i : k), 0);
function* cSplinedit(h: Runner): Cmd {
  const own = h.sel.size === 1 ? h.doc.get([...h.sel][0]) : undefined, a = own && (own.type === 'spline' || own.type === 'poly') ? { e: own, p: own.type === 'spline' ? own.c[0] : { x: 0, y: 0 } } : yield* pickOne(h, tr('Chọn đường cong spline')); if (!isPick(a)) return;
  const id = a.e.id; h.sel.clear(); if (a.e.type === 'poly') { const s = cvSpline(a.e.v, a.e.closed); if (!s || (yield* askOpt(tr('Đây là đa tuyến. Chuyển thành spline?'), { Y: tr('Có'), N: tr('Không') }, 'Y')) === 'N') return; h.doc.replace(id, s); } else if (a.e.type !== 'spline') return err(tr('Đối tượng này không phải spline.'));
  const marks: number[] = [], now = () => h.doc.get(id) as Entity & SplineS, put = (s: SplineS | null, why = tr('Không làm được với đường cong này.')) => { if (!s) return h.log(why, true); marks.push(h.doc.mark()); h.doc.replace(id, s); };
  for (;;) {
    const e = now(), o = yield* askOpt(tr('Sửa spline'), { ...(e.closed ? { O: tr('Mở') } : { C: tr('Đóng kín') }), J: tr('Nối thêm'), F: tr('Điểm đi qua'), E: tr('Điểm điều khiển'), P: tr('Thành đa tuyến'), R: tr('Đảo chiều'), U: tr('Hoàn tác'), X: tr('Xong') }, 'X');
    if (o === 'X') return; if (o === 'U') { const m = marks.pop(); if (m === undefined) h.log(tr('Không còn gì để hoàn tác.')); else h.doc.back(m); continue; }
    if (o === 'C') put(closeSpline(e)); else if (o === 'O') put(openSpline(e)); else if (o === 'R') put(reverse(e) as SplineS | null);
    else if (o === 'P') { const n = (yield* askNum(tr('Độ chính xác (0 đến 99)'), 10, v => Number.isInteger(v) && v >= 0 && v <= 99))!, b = O.boundsOf([e])!; h.doc.replace(id, flatSpline(e, (Math.max(b.x1 - b.x0, b.y1 - b.y0) * 0.02) / 1.15 ** n)); return; }
    else if (o === 'J') {
      h.sel.clear(); const es = (yield* select(h, tr('Chọn các đường cần nối thêm, Enter để tiếp tục'))).filter(x => x.id !== id); h.sel.clear(); const r = joinSpline(e, es); if (!r) { h.log(tr('Không có đầu mút nào chạm nhau.'), true); continue; }
      put(r.s); h.doc.remove(r.used.map(i => es[i].id)); h.log(tr`Đã nối thêm ${r.used.length} đoạn.`);
    } else if (o === 'F') yield* fitData(h, now, put); else yield* vertices(h, now, put);
  }
}
type Put = (s: SplineS | null, why?: string) => void;
function* fitData(h: Runner, now: () => Entity & SplineS, put: Put): G<void> {
  if (!now().fit) return h.log(tr('Đường cong này dựng từ điểm điều khiển, không có điểm đi qua.'), true);
  for (;;) {
    const e = now(), f = e.fit!; if (!f) return; const o = yield* askOpt(tr('Điểm đi qua'), { A: tr('Thêm'), D: tr('Bỏ', 'điểm'), M: tr('Dời'), T: tr('Tiếp tuyến hai đầu'), P: tr('Bỏ hết, chỉ giữ hình'), X: tr('Xong') }, 'X'); if (o === 'X') return;
    if (o === 'P') { const { fit: _, tan: __, ...g } = e; put(mkSpline(g.deg, g.knots, g.c, g.w)); return; }
    if (o === 'T') { if (e.closed) { h.log(tr('Đường cong kín không có hai đầu.'), true); continue; } const at = (z: boolean) => { const b = bezOf(e), u = unit(primTangent(b[z ? b.length - 1 : 0], z ? 1 : 0)); return u; }; const p = yield* askPt(tr('Hướng ở đầu đường, Enter để giữ'), { base: f[0], preview: q => { const s = same(q, f[0]) ? null : fitSpline(f, false, [unit(sub(q, f[0])), at(true)]); return s ? [s] : []; } }), t0 = isPt(p) && !same(p, f[0]) ? unit(sub(p, f[0])) : at(false), L = f[f.length - 1], q = yield* askPt(tr('Hướng ở cuối đường, Enter để giữ'), { base: L, preview: q => { const s = same(q, L) ? null : fitSpline(f, false, [t0, unit(sub(L, q))]); return s ? [s] : []; } }), t1 = isPt(q) && !same(q, L) ? unit(sub(L, q)) : at(true); put(fitSpline(f, false, [t0, t1])); continue; }
    const p = yield* askPt(o === 'A' ? tr('Điểm mới') : tr('Chọn điểm')); if (!isPt(p)) continue; const i = near(f, p);
    if (o === 'D') put(f.length > (e.closed ? 3 : 2) ? fitSpline(f.filter((_, k) => k !== i), e.closed, e.tan) : null, tr('Đường cong cần ít nhất hai điểm.'));
    else if (o === 'M') { const q = yield* askPt(tr('Vị trí mới'), { base: f[i], preview: q => [movePoint(e, i, q)] }); if (isPt(q)) put(movePoint(e, i, q)); }
    else { const u = nearest(e, p)!.u, us = f.map((q, k) => (k ? nearest(e, q)!.u : 0)); let k = us.findIndex(x => x > u); const n = e.closed ? 0 : bezOf(e).length; if (k < 0) k = f.length; if (!e.closed && u < 1e-6) k = 0; else if (!e.closed && u > n - 1e-6) k = f.length; put(fitSpline([...f.slice(0, k), p, ...f.slice(k)], e.closed, e.tan)); }
  }
}
function* vertices(h: Runner, now: () => Entity & SplineS, put: Put): G<void> {
  for (;;) {
    const e = now(), o = yield* askOpt(tr('Điểm điều khiển'), { A: tr('Thêm'), D: tr('Bỏ', 'điểm'), M: tr('Dời'), W: tr('Trọng số'), E: tr('Nâng bậc'), X: tr('Xong') }, 'X'); if (o === 'X') return;
    const { fit: _, tan: __, ...bare } = e, free = (c: Pt[], w = e.w, k = e.knots, d = e.deg) => mkSpline(d, k, c, w);
    if (o === 'E') { const n = (yield* askNum(tr('Bậc mới'), Math.min(e.deg + 1, 25), v => Number.isInteger(v) && v >= e.deg && v <= 25))!; if (n > e.deg) put(joinBez(bezOf(e).map(b => raise(b, n)))); continue; }
    const p = yield* askPt(o === 'A' ? tr('Điểm trên đường cong') : tr('Chọn điểm')); if (!isPt(p)) continue; const i = near(e.c, p), twin = (k: number) => k === i || (e.closed && same(e.c[k], e.c[i], 1e-9));
    if (o === 'A') put(insertKnot(bare, knotAt(e, nearest(e, p)!.u)));
    else if (o === 'M') { const mv = (q: Pt) => free(e.c.map((c, k) => (twin(k) ? q : c))) ?? bare, q = yield* askPt(tr('Vị trí mới'), { base: e.c[i], preview: q => [mv(q)] }); if (isPt(q)) put(mv(q)); }
    else if (o === 'W') { const w = yield* askNum(tr('Trọng số'), e.w?.[i] ?? 1, v => v > 0); if (w) put(free(e.c, e.c.map((_, k) => (twin(k) ? w : e.w?.[k] ?? 1)))); }
    else { const c = e.c.filter((_, k) => k !== i), n = c.length, d = Math.min(e.deg, n - 1), k = [...e.knots]; k.splice(Math.min(Math.max(i + Math.ceil((e.deg + 1) / 2), e.deg + 1), e.knots.length - e.deg - 2), 1); put(e.closed || n < 2 ? null : d === e.deg ? free(c, e.w?.filter((_, k) => k !== i), k) : cvSpline(c), tr('Không bỏ được điểm này.')); }
  }
}
export const SPLINEDIT: Command[] = [{ name: 'SPLINEDIT', aliases: ['SPE'], label: tr('Sửa spline'), group: tr('Hiệu chỉnh'), run: cSplinedit }];
