/** Các phép hiệu chỉnh hình học. Hàm trả về hình mới, ném OpError kèm lý do khi không làm được. */
import { ellipsesIn } from './bool';
import { boxed } from './ole';
import { imgFrame, moveImgGrip } from './image';
import { tr } from './lang';
import {
  Pt, Prim, ArcP, BezP, TAU, bezCut, ellAt, pt, add, sub, mul, dist, ang, unit, perp, polar, dot, cross, mid, norm, sweep, same, len,
  primAt, primParam, primTangent, onPrim, intersect, bulgePrim, circle3, Box, inBox, boxOf,
} from './geom';
import { explodeInsert, insertMat } from './blocks';
import { leadGrips, leadParts, mapLead, moveLeadGrip, stretchLead } from './leader';
import { mapVp, moveVpGrip, vpGrips } from './vport';
import { mapX } from './dimx';
import { XD, xdPull, xdXf } from './xdata';
import { jogTo, placed, seated, sling, swung, seat } from './dimgeo';
import { SplineS, Tan, bezOf, cutSpline, fitSpline, joinBez, mkSpline, movePoint, zSide } from './spline';
import { dimArc, FAR, uTol, xline, edges, Entity, Shape, HatchS, PolyS, Vtx, EllipseS, ArcS, LineS, prims, nearest, isClosed, line, textBox, dimGeo, arcShape, bbox, readable, DimS, angLines, rays, inWindow, dimFoot } from './entities';

import { flipW, inRing, scaleW, wid, widAt } from './width';
import { chordCut, filletEdges } from './corners';
import { filled, hatchSegs } from './hatch';
import { moveTabGrip, tabGrips } from './table';

import { type Lift, alike, solidDef, along, axes, flatOf, grown, levelOf, liftXf, withLift, xf3, toPlane, toWorld } from './lift';
export class OpError extends Error {}

/** Ma trận affine: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export interface Mat { a: number; b: number; c: number; d: number; e: number; f: number; /** Tỷ lệ và độ dời theo Z, không có là 1 và 0. */ sz?: number; dz?: number }
export const translate = (v: Pt): Mat => ({ a: 1, b: 0, c: 0, d: 1, e: v.x, f: v.y });
export const compose = (m: Mat, n: Mat): Mat => ({ // áp dụng n trước, m sau
  a: m.a * n.a + m.c * n.b, b: m.b * n.a + m.d * n.b, c: m.a * n.c + m.c * n.d, d: m.b * n.c + m.d * n.d,
  e: m.a * n.e + m.c * n.f + m.e, f: m.b * n.e + m.d * n.f + m.f, ...inZ((m.sz ?? 1) * (n.sz ?? 1), (m.sz ?? 1) * (n.dz ?? 0) + (m.dz ?? 0)),
});
const inZ = (sz: number, dz: number) => ({ ...(sz !== 1 && { sz }), ...(dz && { dz }) });
const about = (o: Pt, m: Mat) => compose(translate(o), compose(m, translate(mul(o, -1))));
export const rotation = (o: Pt, t: number) => about(o, { a: Math.cos(t), b: Math.sin(t), c: -Math.sin(t), d: Math.cos(t), e: 0, f: 0 });
/** Một hệ số: phóng đều, cả cao độ và độ dày như SCALE của AutoCAD. */
export const scaling = (o: Pt, sx: number, sy?: number) => about(o, { a: sx, b: 0, c: 0, d: sy ?? sx, e: 0, f: 0, ...(sy === undefined && { sz: Math.abs(sx) }) });
export const mirroring = (p: Pt, q: Pt) => { const t = 2 * ang(sub(q, p)); return about(p, { a: Math.cos(t), b: Math.sin(t), c: Math.sin(t), d: -Math.cos(t), e: 0, f: 0 }); };
/** Phép biến đổi ngược; null nếu suy biến. */
export function invert(m: Mat): Mat | null {
  const D = m.a * m.d - m.b * m.c; if (!(Math.abs(D) > 1e-300)) return null;
  const a = m.d / D, b = -m.b / D, c = -m.c / D, d = m.a / D;
  return { a, b, c, d, e: -(a * m.e + c * m.f), f: -(b * m.e + d * m.f), ...(m.sz !== 0 && inZ(1 / (m.sz ?? 1), m.dz ? -m.dz / (m.sz ?? 1) : 0)) };
}
export const apply = (m: Mat, p: Pt) => pt(m.a * p.x + m.c * p.y + m.e, m.b * p.x + m.d * p.y + m.f);
export const applyV = (m: Mat, p: Pt) => pt(m.a * p.x + m.c * p.y, m.b * p.x + m.d * p.y);

/** Elip từ hai bán kính liên hợp u, v: P(t) = c + u·cos t + v·sin t. */
function conjugate(c: Pt, u: Pt, v: Pt, a0: number, sw: number): EllipseS {
  let k = 0.5 * Math.atan2(2 * dot(u, v), dot(u, u) - dot(v, v));
  const at = (t: number) => add(mul(u, Math.cos(t)), mul(v, Math.sin(t)));
  if (len(at(k)) < len(at(k + Math.PI / 2))) k += Math.PI / 2;
  const mj = at(k), mn = at(k + Math.PI / 2), flip = cross(mj, mn) < 0;
  const full = sw >= TAU - 1e-12;
  const s = full ? 0 : flip ? -(a0 + sw - k) : a0 - k;
  return { type: 'ellipse', c, mj, ratio: Math.max(1e-9, len(mn) / len(mj)), a0: full ? 0 : norm(s), a1: full ? TAU : norm(s + sw) };
}

/** Hình lấy thẳng từ bản vẽ còn mang dữ liệu của phần mềm khác. */
type Worn = { xd?: XD };
export function transform<T extends Shape>(e: T, m: Mat): T;
export function transform(e: Shape, m: Mat): Shape { const x = (e as Worn).xd; if (x) e = { ...e, xd: xdXf(x, m) } as unknown as Shape; const r = flatXf(e, m), up = e.lift || m.dz ? liftXf(e, r, m) : r; return up.type === 'insert' && e.type === 'insert' && up.lift?.sz === undefined && solidDef(e.def) ? zScaled(up, Math.abs(e.sx) * (m.sz ?? 1)) : up; }
/** Khối có phần 3D trong khối co giãn lệch: tỷ lệ Z không còn bằng tỷ lệ X. */
const zScaled = (e: Extract<Shape, { type: 'insert' }>, sz: number): Shape => (Math.abs(sz - Math.abs(e.sx)) < 1e-9 ? e : withLift(e as Shape, { ...e.lift, sz }));
/** Chỉ phần trong mặt phẳng vẽ. */
export function flatXf(e: Shape, m: Mat): Shape {
  const M = (p: Pt) => apply(m, p), k = Math.hypot(m.a, m.b), flip = m.a * m.d - m.b * m.c < 0;
  const similar = Math.abs(k - Math.hypot(m.c, m.d)) < 1e-9 * k && Math.abs(m.a * m.c + m.b * m.d) < 1e-9 * k * k;
  switch (e.type) {
    case 'line': return { ...e, a: M(e.a), b: M(e.b) };
    case 'point': return { ...e, p: M(e.p) };
    case 'xline': return { ...e, p: M(e.p), u: unit(applyV(m, e.u)) };
    // Điểm đi qua chỉ còn đúng nghĩa khi hình không bị co giãn lệch
    case 'spline': return { ...e, c: e.c.map(M), ...(e.fit && { fit: similar ? e.fit.map(M) : undefined }), ...(e.tan && { tan: similar ? (e.tan.map(t => t && mul(applyV(m, t), 1 / k)) as Tan) : undefined }) }; // tham số theo dây cung nên đạo hàm không đổi độ lớn
    case 'circle':
    case 'arc': {
      const a0 = e.type === 'arc' ? e.a0 : 0, sw = e.type === 'arc' ? sweep(e.a0, e.a1) : TAU;
      if (!similar) {
        const { type, c, r, ...rest } = e as ArcS;
        delete (rest as Partial<ArcS>).a0; delete (rest as Partial<ArcS>).a1;
        return { ...rest, ...conjugate(M(c), applyV(m, pt(r, 0)), applyV(m, pt(0, r)), a0, sw) };
      }
      const c = M(e.c);
      if (e.type === 'circle') return { ...e, c, r: e.r * k };
      const s = ang(sub(M(polar(e.c, e.r, e.a0)), c)), t = ang(sub(M(polar(e.c, e.r, e.a1)), c));
      return { ...e, c, r: e.r * k, a0: norm(flip ? t : s), a1: norm(flip ? s : t) };
    }
    case 'ellipse':
      return { ...e, ...conjugate(M(e.c), applyV(m, e.mj), applyV(m, mul(perp(e.mj), e.ratio)), e.a0, sweep(e.a0, e.a1)) };
    case 'poly': {
      const reg = e.reg?.length ? { reg: e.reg.map(l => ({ ...(flatXf(l, m) as EllipseS), a0: 0, a1: TAU })) } : {};
      if (similar) return { ...e, ...reg, v: e.v.map(p => ({ ...M(p), b: flip ? -p.b : p.b, ...scaleW(p, k) })) };
      const kw = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
      const v: Vtx[] = [];
      e.v.forEach((p, i) => {
        const from = v.push({ ...M(p), b: 0, ...scaleW(p, kw) }) - 1;
        if (!p.b || (!e.closed && i === e.v.length - 1)) return;
        const g = bulgePrim(p, e.v[(i + 1) % e.v.length], p.b);
        if (g.k === 'a') { const n = Math.ceil(Math.abs(g.sw) / 0.1); for (let j = 1; j < n; j++) v.push({ ...M(primAt(g, j / n)), b: 0, ...scaleW(widAt(p, j / n, (j + 1) / n), kw) }); if (p.w0 || p.w1) v[from] = { x: v[from].x, y: v[from].y, b: 0, ...scaleW(widAt(p, 0, 1 / n), kw) }; }
      });
      return { ...e, v };
    }
    case 'wipe': return { ...e, v: e.v.map(M) };
    case 'image': { const n = { ...e, o: M(e.o), u: applyV(m, e.u), v: applyV(m, e.v) }; return e.def.ole ? boxed(n) : n; }
    case 'text': {
      // Giữ chữ đọc được: dời tâm khung chữ, không lật gương ký tự
      const h = e.h * Math.hypot(m.c, m.d), dir = applyV(m, polar(pt(0, 0), 1, e.rot));
      if (!flip) return { ...e, p: M(e.p), h, rot: norm(ang(dir)) };
      // Nét dưới đường chân (g, p, y...) cũng nằm trong khung AutoCAD dùng để lật
      const ctr = (t: typeof e) => { const b = textBox(t); if (!t.mt && !t.rich && (t.va ?? 0) % 3 === 0 && /[gjpqy]/.test(t.s) && !t.s.includes('\n')) b.y0 -= 0.27 * t.h; return pt((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2); };
      const spin = (p: Pt, r: number) => pt(p.x * Math.cos(r) - p.y * Math.sin(r), p.x * Math.sin(r) + p.y * Math.cos(r));
      const up = (a: number) => { const d = norm(a); return d <= Math.PI / 2 + 1e-9 || d > Math.PI * 1.5 + 1e-9; }; // chữ đang xuôi thì vẫn xuôi, đang ngược vẫn ngược, như AutoCAD
      const rot = norm(ang(dir) + (up(ang(dir)) === up(e.rot) ? 0 : Math.PI)), t = { ...e, h, rot };
      // Chữ nhiều dòng: điểm đặt lật theo, đổi bên canh, như MTEXT của AutoCAD
      if (!e.tag && !e.mt && e.va && (e.rich || e.bg || e.s.includes('\n'))) return { ...t, p: M(e.p), ...(Math.cos(rot - ang(dir)) > 0 ? { va: (4 - e.va) as 1 | 2 | 3 } : { ha: (2 - e.ha) as 0 | 1 | 2 }) };
      return { ...t, p: sub(M(add(e.p, spin(ctr(e), e.rot))), spin(ctr(t), rot)) };
    }
    case 'hatch': {
      const w = (d: Pt) => len(applyV(m, d));
      return { ...e, loops: e.loops.map(v => (transform({ type: 'poly', closed: true, v } as PolyS, m)).v), scale: e.scale * k, angle: norm(ang(applyV(m, polar(pt(0, 0), 1, e.angle)))),
        ...(e.grad && { grad: { ...e.grad, ang: turnGrad(m, e.grad.ang) } }),
        lines: e.lines.map(l => { const u = polar(pt(0, 0), 1, l.a); return { a: ang(applyV(m, u)), p: M(l.p), d: applyV(m, l.d), dash: l.dash.map(v => v * w(u)) }; }) };
    }
    case 'insert': {
      const n = compose(m, insertMat(e)), sx = Math.hypot(n.a, n.b), g = n.a * n.d - n.b * n.c < 0 ? -1 : 1;
      // Lật cả hai trục tương đương xoay 180 độ, nên chỉ cần mang dấu ở sy
      return { ...e, p: M(e.p), sx, sy: g * Math.hypot(n.c, n.d), rot: norm(Math.atan2(n.b, n.a)), att: e.att?.map(a => transform(a, m)) };
    }
    case 'viewport': return mapVp(e, M(e.c), k, ang(applyV(m, pt(1, 0))), flip);
    case 'leader': { const l = mapLead(e, M, u => applyV(m, u), k, e.text && transform(e.text, m)); return e.old ? { ...l, z: e.z } : l; } // cỡ mũi tên của LEADER theo kiểu kích thước nên không đổi khi SCALE, như AutoCAD
    case 'dim': { const turn = (a: number) => norm(ang(applyV(m, polar(pt(0, 0), 1, a)))); return { ...e, ...(e.x && { x: mapX(e.x, M, Math.sqrt(Math.abs(m.a * m.d - m.b * m.c))) }), p1: M(e.p1), p2: M(e.p2), p3: M(e.p3), ...(e.p4 && { p4: M(e.p4) }), ...(e.ln && { ln: e.ln.map(M) as DimS['ln'] }), rot: turn(e.rot), ...(e.tp && { tp: M(e.tp) }), ...(e.ta !== undefined && { ta: m.a === 1 && !m.b && !m.c && m.d === 1 ? e.ta : flip ? readable(turn(e.ta)) : turn(e.ta) }), ...(e.ob !== undefined && { ob: turn(e.ob) }), ...(e.kind === 'ordinate' && ordFlat(turn(e.rot), e.hx ?? 0)) }; }
  }
}

/** Phần của đối tượng giữa hai tham số; với hình kín u1 <= u0 nghĩa là đi vòng qua điểm đầu. */
export const subCurve = (e: Shape, u0: number, u1: number): Shape => { const r = partOf(e, u0, u1); return e.lift && !r.lift ? along(e, r) : r; };
function partOf(e: Shape, u0: number, u1: number): Shape {
  if (e.type === 'wipe' || e.type === 'image') throw new OpError(tr('Không ngắt được loại đối tượng này.'));
  if (e.type === 'poly') {
    const ps = prims(e), n = ps.length, v: Vtx[] = [];
    if (e.closed && u1 <= u0) u1 += n;
    let last: Pt | null = null;
    for (let i = Math.floor(u0); i < u1 && i < 2 * n; i++) {
      const p = ps[i % n], s0 = Math.max(0, u0 - i), s1 = Math.min(1, u1 - i);
      if (s1 - s0 < 1e-9) continue;
      v.push({ ...primAt(p, s0), b: p.k === 'a' ? Math.tan((p.sw * (s1 - s0)) / 4) : 0, ...widAt(e.v[i % n], s0, s1) });
      last = primAt(p, s1);
    }
    if (last) v.push({ ...last, b: 0 });
    return { type: 'poly', closed: false, v };
  }
  if (e.type === 'spline') {
    const zs = e.lift?.zs, s = cutSpline(e, u0, u1); if (!zs || zs.length !== e.c.length || (e.closed && Math.abs(zs[0] - zs[zs.length - 1]) > 1e-9)) return s;
    return withLift(s, { zs: cutSpline(zSide(e, zs), u0, u1).c.map(p => p.y) });
  }
  if (e.type === 'xline') {
    const at = (u: number) => add(e.p, mul(e.u, e.ray ? u * FAR : (2 * u - 1) * FAR));
    if (u1 >= 1) return u0 <= 0 ? e : xline(at(u0), e.u, true);
    return u0 > 0 || e.ray ? line(at(u0), at(u1)) : xline(at(u1), mul(e.u, -1), true);
  }
  const p = prims(e)[0] as Exclude<Prim, { k: 'b' }>;
  if (p.k === 's') return line(primAt(p, u0), primAt(p, u1));
  const a0 = norm(p.a0 + p.sw * u0), a1 = norm(p.a0 + p.sw * u1);
  if (p.k === 'a') return { type: 'arc', c: p.c, r: p.r, a0, a1 };
  return { type: 'ellipse', c: p.c, mj: p.mj, ratio: p.ratio, a0, a1 };
}

/** Tham số các giao điểm của e với các đối tượng cắt, đã sắp xếp và bỏ trùng. */
export function cutsOf(e: Shape, cutters: Shape[]): number[] {
  const us: number[] = [], ps = prims(e), n = ps.length;
  const qs = cutters.flatMap(edges);
  ps.forEach((p, i) => { for (const q of qs) for (const x of intersect(p, q)) { const s = onPrim(p, x); if (s !== null) us.push(i + s); } });
  if (isClosed(e)) for (let i = 0; i < us.length; i++) if (us[i] > n - 1e-9) us[i] = 0;
  us.sort((a, b) => a - b);
  return us.filter((u, i) => !i || u - us[i - 1] > uTol(e));
}

export function trimAt(e: Shape, q: Pt, cutters: Shape[]): { keep: Shape[]; cut: Shape } | null {
  const hit = nearest(e, q);
  if (!hit || e.type === 'wipe' || e.type === 'image') return null;
  const n = prims(e).length, us = cutsOf(e, cutters);
  if (isClosed(e)) {
    if (us.length < 2) return null;
    const hi = us.find(u => u > hit.u) ?? us[0], lo = [...us].reverse().find(u => u <= hit.u) ?? us[us.length - 1];
    return { keep: [subCurve(e, hi, lo)], cut: subCurve(e, lo, hi) };
  }
  const inner = us.filter(u => u > uTol(e) && u < n - uTol(e));
  if (!inner.length) return null;
  const lo = [...inner].reverse().find(u => u <= hit.u) ?? 0, hi = inner.find(u => u > hit.u) ?? n;
  const keep: Shape[] = [];
  if (lo > 0) keep.push(subCurve(e, 0, lo));
  if (hi < n) keep.push(subCurve(e, hi, n));
  return { keep, cut: subCurve(e, lo, hi) };
}

/** Ngắt đối tượng, bỏ phần giữa hai điểm (hình tròn: ngược chiều kim đồng hồ từ a tới b). */
export function breakAt(e: Shape, a: Pt, b: Pt): Shape[] {
  const ha = nearest(e, a), hb = nearest(e, b);
  if (!ha || !hb) throw new OpError(tr('Không ngắt được loại đối tượng này.'));
  if (isClosed(e)) {
    if (Math.abs(ha.u - hb.u) < 1e-8) throw new OpError(tr('Hình kín cần hai điểm ngắt khác nhau.'));
    if (e.type !== 'circle') return [subCurve(e, Math.max(ha.u, hb.u), Math.min(ha.u, hb.u))]; // đa tuyến, elip, spline: không bao giờ bỏ đoạn chứa điểm đầu, bấm theo thứ tự nào cũng vậy
    return [subCurve(e, hb.u, ha.u)];
  }
  const n = prims(e).length, lo = Math.min(ha.u, hb.u), hi = Math.max(ha.u, hb.u), out: Shape[] = [];
  if (lo > uTol(e)) out.push(subCurve(e, 0, lo));
  if (hi < n - uTol(e)) out.push(subCurve(e, hi, n));
  return out;
}

/** Kéo dài cung elip hoặc spline ở đầu gần q; spline kéo theo đúng đa thức của đoạn cuối như AutoCAD. */
function extendCurve(e: EllipseS | SplineS, q: Pt, bounds: Shape[]): Shape | null {
  const ps = prims(e), n = ps.length, atEnd = nearest(e, q)!.u > n / 2, bs = bounds.flatMap(edges);
  if (e.type === 'ellipse') {
    const p = ps[0] as Extract<Prim, { k: 'e' }>, L = Math.abs(p.sw), g = Math.sign(p.sw), whole = { ...p, sw: g * TAU }; let best = Infinity;
    for (const b of bs) for (const x of intersect(whole, b)) { const s = norm(primParam(whole, x) * TAU), d = atEnd ? s - L : TAU - s; if (d > 1e-7 && d < TAU - L - 1e-9 && d < best) best = d; }
    return best === Infinity ? null : atEnd ? { ...e, a1: norm(e.a1 + best) } : { ...e, a0: norm(e.a0 - best) };
  }
  const b = ps[atEnd ? n - 1 : 0] as BezP, src: BezP = atEnd ? b : { k: 'b', c: [...b.c].reverse(), ...(b.w && { w: [...b.w].reverse() }) };
  for (let t0 = 1, t1 = 1.5; t1 < 40; t0 = t1, t1 = 1 + (t1 - 1) * 2) {
    const ext = bezCut(src, t0, t1); if (ext.c.some(p => !Number.isFinite(p.x + p.y)) || ext.w?.some(w => w <= 0)) return null;
    const s = Math.min(...bs.flatMap(k => intersect(ext, k)).map(x => primParam(ext, x)).filter(s => t0 > 1 || s > 1e-6)); if (s === Infinity) continue;
    const add = bezCut(src, 1, t0 + (t1 - t0) * s), all = bezOf(e); return joinBez(atEnd ? [...all, add] : [{ k: 'b', c: [...add.c].reverse(), ...(add.w && { w: [...add.w].reverse() }) }, ...all]);
  }
  return null;
}
export function extendTo(e: Shape, q: Pt, bounds: Shape[]): Shape | null {
  if (!isClosed(e) && (e.type === 'ellipse' || e.type === 'spline')) return extendCurve(e, q, bounds);
  if (isClosed(e) || !['line', 'arc', 'poly'].includes(e.type)) return null;
  const ps = prims(e) as (Extract<Prim, { k: 's' | 'a' }>)[], hit = nearest(e, q)!, atEnd = hit.u > ps.length / 2;
  const p = ps[atEnd ? ps.length - 1 : 0];
  let best = Infinity, x: Pt | null = null;
  for (const b of bounds.flatMap(edges)) for (const c of intersect(p, b, true)) {
    let d: number;
    if (p.k === 's') { const s = primParam(p, c); d = (atEnd ? s - 1 : -s) * dist(p.a, p.b); }
    else {
      const g = Math.sign(p.sw) * (atEnd ? 1 : -1), a = ang(sub(c, p.c));
      d = norm((a - (atEnd ? p.a0 + p.sw : p.a0)) * g);
      if (d > TAU - Math.abs(p.sw) - 1e-9) continue;
      d *= p.r;
    }
    if (d > 1e-6 && d < best) { best = d; x = c; }
  }
  if (!x) return null;
  if (e.type === 'line') return along(e, atEnd ? { ...e, b: x } : { ...e, a: x });
  if (e.type === 'arc') { const a = norm(ang(sub(x, e.c))); return atEnd ? { ...e, a1: a } : { ...e, a0: a }; }
  if (e.type !== 'poly') return null;
  const v = e.v.map(w => ({ ...w })), i = atEnd ? v.length - 2 : 0;
  if (p.k === 'a') v[i].b = Math.tan((p.sw + (Math.sign(p.sw) * best) / p.r) / 4);
  Object.assign(v[atEnd ? v.length - 1 : 0], x);
  return grown(e, { ...e, v });
}

/** +1 nếu q nằm bên trái đối tượng (theo chiều đi), -1 nếu bên phải. */
export function sideOf(e: Shape, q: Pt): number {
  const ps = prims(e), n = ps.length, h = nearest(e, q);
  if (!h) return 1;
  let i = Math.min(n - 1, Math.floor(h.u)), s = h.u - i;
  let t = primTangent(ps[i], s);
  if (e.type === 'poly') {
    const j = s < 1e-9 ? i - 1 : s > 1 - 1e-9 ? i + 1 : i;
    const k = e.closed ? (j + n) % n : j;
    if (j !== i && k >= 0 && k < n) t = add(t, primTangent(ps[k], j < i ? 1 : 0));
  }
  return cross(t, sub(q, h.p)) >= 0 ? 1 : -1;
}

/**
 * Chỗ hai đoạn song song p rồi q gặp nhau ở một góc.
 * Ưu tiên chỗ chúng cắt nhau thật, rồi tới chỗ kéo dài ngắn nhất về phía trước. Không gặp thì undefined. lap: góc lõm, hai đoạn chồng lên nhau nên không được kéo dài.
 */
export function meet(p: Extract<Prim, { k: 's' | 'a' }>, q: Extract<Prim, { k: 's' | 'a' }>, lap = false): Pt | undefined {
  const m = mid(primAt(p, 1), primAt(q, 0)), near = (l: Pt[]) => l.sort((a, b) => dist(a, m) - dist(b, m))[0], on = near(intersect(p, q)); if (on || lap) return on;
  /** Phải kéo e dài thêm bao nhiêu mới tới x; back: kéo từ đầu mút đầu. Vô cực nếu x nằm phía sau. */
  const grow = (e: typeof p, x: Pt, back: boolean) => {
    if (e.k === 's') { const l = dist(e.a, e.b), s = primParam(e, x), g = (back ? -s : s - 1) * l; return g > -1e-6 ? Math.max(0, g) : Infinity; }
    const g = Math.sign(e.sw), t = ang(sub(x, e.c)), w = norm(back ? (e.a0 - t) * g : (t - e.a0 - e.sw) * g); return w > TAU - 1e-7 ? 0 : w < Math.PI && w + Math.abs(e.sw) < TAU ? w * e.r : Infinity;
  };
  const xs = intersect(p, q, true, true), best = xs.map(x => ({ x, g: grow(p, x, false) + grow(q, x, true) })).sort((a, b) => a.g - b.g)[0];
  return best && best.g < Infinity ? best.x : undefined;
}
/** Tạo hình song song, d > 0 về bên trái chiều đi. */
/** loose: góc lõm mà hai đoạn không cắt nhau thì vẫn kéo dài tới chỗ gần nhất; chỉ dùng cho đa tuyến tự cắt. */
export function offset(e: Shape, d: number, loose = false): Shape {
  if (!e.lift) return shifted(e, d, loose);
  if (levelOf(e) === null && e.type !== 'line') throw new OpError(tr('Không tạo được đường song song cho hình 3D.'));
  const r = shifted(withLift(e, undefined), d, loose), { z, z1, t, n } = e.lift;
  return withLift(r, e.type === 'circle' || e.type === 'arc' ? { z } : { z, z1, t, n }); // đường tròn song song không mang độ dày, như AutoCAD
}
function shifted(e: Shape, d: number, loose = false): Shape {
  if (e.type === 'line') { const n = mul(perp(unit(sub(e.b, e.a))), d); return line(add(e.a, n), add(e.b, n)); }
  if (e.type === 'circle' || e.type === 'arc') {
    if (e.r - d <= 1e-9) throw new OpError(tr('Khoảng cách lớn hơn bán kính.'));
    return e.type === 'circle' ? { type: 'circle', c: e.c, r: e.r - d } : { type: 'arc', c: e.c, r: e.r - d, a0: e.a0, a1: e.a1 };
  }
  if (e.type === 'xline') return { ...e, p: add(e.p, mul(perp(e.u), d)) };
  if (e.type === 'spline' || e.type === 'ellipse') { // đường song song không phải spline đúng nghĩa: lấy điểm rồi nội suy
    const bs = prims(e), N = Math.max(6, Math.ceil(96 / bs.length)), shut = isClosed(e), P: Pt[] = [];
    let T0 = pt(1, 0), T1 = T0;
    bs.forEach((b, i) => { for (let j = i ? 1 : 0; j <= N; j++) {
      const t = primTangent(b, j / N), q = add(primAt(b, j / N), mul(perp(t), d));
      if (!P.length) T0 = t; else if (dot(sub(q, P[P.length - 1]), t) <= 0) throw new OpError(tr('Khoảng cách lớn hơn bán kính cong của hình.'));
      P.push(q); T1 = t;
    } });
    if (shut) P[P.length - 1] = P[0];
    const r = fitSpline(P, shut, shut ? undefined : [T0, T1]);
    if (!r) throw new OpError(tr('Không tạo được đường song song.'));
    const { fit, tan, ...g } = r;
    return g;
  }
  if (e.type !== 'poly') throw new OpError(tr('Chưa hỗ trợ tạo song song cho loại đối tượng này.'));
  const keep = (prims(e) as (Extract<Prim, { k: 's' | 'a' }>)[]).map((p, i) => ({ p, w: widAt(e.v[i]) })).filter(({ p }) => p.k !== 's' || dist(p.a, p.b) > 1e-9), src = keep.map(x => x.p);
  const tooFar = () => new OpError(tr('Khoảng cách quá lớn so với hình.'));
  const off = src.map((p): Extract<Prim, { k: 's' | 'a' }> => {
    if (p.k === 's') { const n = mul(perp(unit(sub(p.b, p.a))), d); return { k: 's', a: add(p.a, n), b: add(p.b, n) }; }
    const r = (p as ArcP).r - Math.sign(p.sw) * d;
    if (r <= 1e-9) throw tooFar();
    return { ...(p as ArcP), r };
  });
  const n = off.length, ends: { s: Pt; e: Pt }[] = off.map(p => ({ s: primAt(p, 0), e: primAt(p, 1) }));
  for (let i = 0; i < (e.closed ? n : n - 1); i++) {
    const j = (i + 1) % n, a = ends[i].e, b = ends[j].s;
    if (same(a, b)) continue;
    const lap = cross(primTangent(src[i], 1), primTangent(src[j], 0)) * d > 1e-6 * Math.abs(d), x = meet(off[i], off[j], lap) ?? (loose ? intersect(off[i], off[j], true, true).sort((p, q) => dist(p, mid(a, b)) - dist(q, mid(a, b)))[0] : undefined); if (x) { ends[i].e = x; ends[j].s = x; } else if (lap && !loose) throw tooFar(); // góc lõm mà không cắt nhau: có đoạn đã bị nuốt hết
  }
  const v: Vtx[] = [];
  off.forEach((p, i) => {
    const { s, e: t } = ends[i];
    let b = 0;
    if (p.k === 's') { if (dot(sub(t, s), sub(p.b, p.a)) <= 0) throw tooFar(); }
    else {
      const g = Math.sign(p.sw), sw = norm((ang(sub(t, p.c)) - ang(sub(s, p.c))) * g);
      if (sw > Math.abs(p.sw) + Math.PI || sw < 1e-9) throw tooFar();
      b = g * Math.tan(sw / 4);
    }
    v.push({ ...s, b, ...keep[i].w });
    const next = i < n - 1 ? ends[i + 1].s : e.closed ? ends[0].s : null;
    if (next && !same(next, t)) { // hai đoạn không gặp nhau dù kéo dài: nối bằng cung quanh đỉnh gốc, như AutoCAD
      const o = primAt(src[i], 1), a0 = ang(sub(t, o)), a1 = ang(sub(next, o));
      v.push({ ...t, b: d > 0 ? -Math.tan(norm(a0 - a1) / 4) : Math.tan(norm(a1 - a0) / 4), ...wid(keep[i].w.w1) });
    } else if (!next) v.push({ ...t, b: 0 });
  });
  return { type: 'poly', closed: e.closed, v };
}

/** a: góc vát đo từ cạnh thứ nhất. */
export type Corner = { r: number } | { d1: number; d2: number } | { d1: number; a: number };
/** Khoảng vát trên cạnh thứ hai khi góc giữa hai cạnh là th. */
const second = (c: Exclude<Corner, { r: number }>, th: number) => { if ('d2' in c) return c.d2; if (c.a + th >= Math.PI - 1e-9) throw new OpError(tr('Góc vát quá lớn so với góc giữa hai cạnh.')); return (c.d1 * Math.sin(c.a)) / Math.sin(c.a + th); };
/** Bo/vát góc tại x, giữ phía f1 và f2. loose: cung bo được phép chạm ra ngoài đầu cạnh, như AutoCAD làm khi có đa tuyến. Trả về hai điểm tiếp giáp và độ phình của đoạn nối. */
function corner(x: Pt, f1: Pt, f2: Pt, c: Corner, loose = false): { t1: Pt; t2: Pt; b: number } {
  const u1 = unit(sub(f1, x)), u2 = unit(sub(f2, x)), th = Math.acos(Math.max(-1, Math.min(1, dot(u1, u2))));
  const l = 'r' in c ? c.r / Math.tan(th / 2) : 0, l1 = 'r' in c ? l : c.d1, l2 = 'r' in c ? l : second(c, th);
  if (!(loose && 'r' in c) && (l1 > dist(f1, x) + 1e-9 || l2 > dist(f2, x) + 1e-9)) throw new OpError('r' in c ? tr('Bán kính quá lớn.') : tr('Khoảng vát quá lớn.'));
  const g = cross(u1, u2) < 0 ? 1 : -1;
  return { t1: add(x, mul(u1, l1)), t2: add(x, mul(u2, l2)), b: 'r' in c && c.r > 0 ? g * Math.tan((Math.PI - th) / 4) : 0 };
}

export function arcFromBulge(a: Pt, b: Pt, bulge: number): ArcS | LineS {
  const p = bulgePrim(a, b, bulge);
  if (p.k === 's') return line(a, b);
  const s = norm(p.a0), t = norm(p.a0 + p.sw);
  return { type: 'arc', c: p.c, r: p.r, a0: p.sw > 0 ? s : t, a1: p.sw > 0 ? t : s };
}

export function cornerLines(l1: LineS, q1: Pt, l2: LineS, q2: Pt, c: Corner, loose = false): { l1: LineS; l2: LineS; join: Shape | null; head1: boolean; head2: boolean } {
  const x = intersect(prims(l1)[0], prims(l2)[0], true, true)[0];
  if (!x) throw new OpError(tr('Hai đoạn thẳng song song.'));
  const far = (l: LineS, q: Pt) => {
    const p = nearest(l, q)!.p, d = same(p, x) ? sub(mid(l.a, l.b), x) : sub(p, x);
    return dot(sub(l.a, x), d) > dot(sub(l.b, x), d) ? l.a : l.b;
  };
  const f1 = far(l1, q1), f2 = far(l2, q2), { t1, t2, b } = corner(x, f1, f2, c, loose);
  const put = (l: LineS, f: Pt, t: Pt): LineS => (f === l.a ? { ...l, b: t } : { ...l, a: t });
  return { l1: put(l1, f1, t1), l2: put(l2, f2, t2), join: same(t1, t2) ? null : arcFromBulge(t1, t2, b), head1: f1 === l1.a, head2: f2 === l2.a };
}

/** Hai cạnh nối trơn nhau sẵn, không có góc để xử lý. */
const flat = (p: Prim, q: Prim) => dot(unit(primTangent(p, 1)), unit(primTangent(q, 0))) > 1 - 1e-9;
/** Góc giữa hai dây cung kề đỉnh i. */
const turnAt = (e: PolyS, i: number) => { const n = e.v.length, u = unit(sub(e.v[(i + n - 1) % n], e.v[i])), w = unit(sub(e.v[(i + 1) % n], e.v[i])); return Math.acos(Math.max(-1, Math.min(1, dot(u, w)))); };
/** Bo/vát đỉnh thứ i của đa tuyến. flip: cạnh thứ nhất là cạnh sau đỉnh. */
export function cornerPoly(e: PolyS, i: number, c: Corner, flip = false): PolyS {
  if ((e as Shape).lift?.d3) throw new OpError(tr('Đa tuyến 3D không bo, vát được.'));
  const n = e.v.length, h = (i - 1 + n) % n, j = (i + 1) % n;
  if (!e.closed && (i <= 0 || i >= n - 1)) throw new OpError(tr('Đầu mút không có góc để xử lý.'));
  if (e.v[h].b || e.v[i].b) {
    const ps = prims(e) as Extract<Prim, { k: 's' | 'a' }>[], p = ps[h], q = ps[i], cd = 'r' in c ? null : flip ? [second(c, turnAt(e, i)), c.d1] : [c.d1, second(c, turnAt(e, i))];
    const r = 'r' in c ? filletEdges(p, q, c.r) : cd![0] || cd![1] ? { p: chordCut(p, cd![0], true), q: chordCut(q, cd![1], false), b: 0 } : null;
    if (!r) { if ('r' in c && c.r > 0 && !flat(p, q)) throw new OpError(tr('Bán kính quá lớn.')); return e; }
    const bul = (k: typeof p) => (k.k === 'a' ? Math.tan(k.sw / 4) : 0), v = e.v.map(x => ({ ...x })); v[h] = { ...v[h], b: bul(r.p) };
    return { ...e, v: [...v.slice(0, i), { ...primAt(r.p, 1), b: r.b, ...wid(e.v[h].w1, e.v[i].w0) }, { ...primAt(r.q, 0), b: bul(r.q), ...widAt(e.v[i]) }, ...v.slice(i + 1)] };
  }
  const k = flip ? corner(e.v[i], e.v[j], e.v[h], c) : null, { t1, t2, b } = k ? { t1: k.t2, t2: k.t1, b: -k.b } : corner(e.v[i], e.v[h], e.v[j], c);
  if (same(t1, t2)) return e;
  return { ...e, v: [...e.v.slice(0, i), { ...t1, b, ...wid(e.v[h].w1, e.v[i].w0) }, { ...t2, b: 0, ...widAt(e.v[i]) }, ...e.v.slice(i + 1)] };
}
export function cornerPolyAll(e: PolyS, c: Corner): { e: PolyS; done: number } {
  let done = 0, i = 1; // như AutoCAD: đỉnh 1, 2... rồi mới tới đỉnh đầu; cạnh ngắn không đủ chỗ cho hai góc thì góc làm trước được phần
  for (let k = e.v.length; k > 0; k--) {
    try { const r = cornerPoly(e, k > 1 ? i : 0, c); if (r !== e) { i += r.v.length - e.v.length; e = k > 1 ? r : { ...r, v: [...r.v.slice(1), r.v[0]] }; done++; } } catch (x) { if (!(x instanceof OpError)) throw x; }
    i++;
  }
  return { e, done };
}

export const toVerts = (e: Shape): Vtx[] | null =>
  isClosed(e) ? null : e.type === 'line' ? [{ ...e.a, b: 0 }, { ...e.b, b: 0 }]
    : e.type === 'arc' ? [{ ...polar(e.c, e.r, e.a0), b: Math.tan(sweep(e.a0, e.a1) / 4) }, { ...polar(e.c, e.r, e.a1), b: 0 }]
      : e.type === 'poly' && e.v.length > 1 ? e.v.map(v => ({ ...v })) : null;
export const reversed = (v: Vtx[]): Vtx[] => v.map((_, i) => { const k = v.length - 1 - i; return { x: v[k].x, y: v[k].y, ...(v[k].z !== undefined && { z: v[k].z }), b: k > 0 ? -v[k - 1].b : 0, ...(k > 0 && flipW(v[k - 1])) }; });

/** Những cái nối được với top: cùng nằm trên một cao độ, như AutoCAD đòi hỏi. */
export function level<T extends Shape>(es: T[], top: Shape): T[] { const z = levelOf(top), r = z === null ? [] : es.filter(e => { const w = levelOf(e); return w !== null && Math.abs(w - z) < 1e-6; }); if (es.length > 1 && r.length < 2) throw new OpError(tr('Các đoạn không cùng cao độ Z hoặc là hình 3D nên không nối được.')); return r; }
/** Nối các đoạn chạm đầu nhau thành đa tuyến, bắt đầu từ phần tử đầu tiên. */
export function join(es: Shape[]): { poly: PolyS; used: number[] } {
  const parts = es.map(toVerts), used = [0];
  // Đoạn thẳng, cung nối vào đa tuyến có bề rộng thì nhận bề rộng ở chỗ nối, như AutoCAD
  const wide = (w: Vtx[], i: number, a?: number, b?: number): Vtx[] => (es[i].type !== 'poly' && (a || b) ? w.map((x, k) => (k < w.length - 1 ? { ...x, w0: a ?? 0, w1: b ?? 0 } : x)) : w);
  let v = parts[0];
  if (!v) throw new OpError(tr('Đối tượng đầu tiên không nối được.'));
  for (let found = true; found;) {
    found = false;
    for (let i = 1; i < parts.length; i++) {
      const w = parts[i];
      if (!w || used.includes(i)) continue;
      const S = v[0], E = v[v.length - 1], ws = w[0], we = w[w.length - 1], T = 1e-5, P: number | undefined = v[v.length - 2].w1;
      if (same(E, ws, T)) v = [...v.slice(0, -1), ...wide(w, i, P, P)];
      else if (same(E, we, T)) v = [...v.slice(0, -1), ...wide(reversed(w), i, P, P)];
      else if (same(S, we, T)) v = [...wide(w, i, v[0].w0, v[0].w1).slice(0, -1), ...v];
      else if (same(S, ws, T)) v = [...wide(reversed(w), i, v[0].w0, v[0].w1).slice(0, -1), ...v];
      else continue;
      used.push(i); found = true;
      if (same(v[0], v[v.length - 1], T)) return { poly: { type: 'poly', closed: true, v: v.slice(0, -1) }, used };
    }
  }
  if (used.length < 2) throw new OpError(tr('Không có đầu mút nào chạm nhau.'));
  return { poly: { type: 'poly', closed: false, v }, used };
}

export function explode(e: Shape, src?: (Entity | undefined)[]): Shape[] | null {
  if (e.lift?.s && e.type === 'poly') return explode(flatOf(e))!.map(x => xf3(x, axes(e.lift!.n!)));
  if (e.lift && e.type === 'poly') return explode(withLift(e, undefined))!.map((x, i) => (e.lift!.d3 ? withLift(x, { z: e.v[i].z, z1: e.v[(i + 1) % e.v.length].z }) : along(e, x)));
  if (e.type === 'poly' && e.reg && e.closed) { // vùng tròn: trả lại đường tròn
    const ps = prims(e), o = ps[0]; if (o?.k === 'a' && ps.every(p => p.k === 'a' && p.sw * o.sw > 0 && dist(p.c, o.c) < 1e-6 * o.r && Math.abs(p.r - o.r) < 1e-6 * o.r) && Math.abs(Math.abs(ps.reduce((t, p) => t + (p as ArcP).sw, 0)) - TAU) < 1e-6) return [{ type: 'circle', c: o.c, r: o.r }];
  }
  const ells = e.type === 'poly' ? ellipsesIn(e) : [];
  if (e.type === 'poly' && ells.length) { const n = e.v.length, skip = new Set(ells.flatMap(([i, m]) => Array.from({ length: m }, (_, k) => (i + k) % n))); return [...explode({ ...e, v: e.v.map((p, i) => (skip.has(i) ? { ...p, b: 0 } : p)) })!.filter((_, i) => !skip.has(i)), ...ells.map(l => l[2])]; }
  if (e.type === 'poly') return e.v.slice(0, e.closed ? undefined : -1).map((p, i) => arcFromBulge(pt(p.x, p.y), pt(e.v[(i + 1) % e.v.length].x, e.v[(i + 1) % e.v.length].y), p.b));
  if (e.type === 'dim') { const g = dimGeo(e); return [...g.segs.map(([a, b]) => line(a, b)), ...g.arcs.map(arcShape), ...g.deco.map(([a, b]) => line(a, b)), ...g.tris.map((t): HatchS => ({ type: 'hatch', loops: [t.map(p => ({ x: p.x, y: p.y, b: 0 }))], pattern: 'SOLID', scale: 1, angle: 0, lines: [] })), g.text, ...g.more]; }
  if (e.type === 'insert') return e.def.xref ? null : explodeInsert(e, !e.def.tab && !e.def.tol, src);
  if (e.type === 'leader') return leadParts(e);
  if (e.type === 'hatch') { const s = hatchSegs(e); return e.pattern === 'SOLID' ? null : !s ? filled(e).map((v): PolyS => ({ type: 'poly', closed: true, v })) : s.map(([a, b]) => line(a, b)); }
  return null;
}

export function arc3(a: Pt, b: Pt, c: Pt): ArcS | null {
  const o = circle3(a, b, c);
  if (!o) return null;
  const s = norm(ang(sub(a, o.c))), t = norm(ang(sub(c, o.c))), ccw = cross(sub(b, a), sub(c, a)) > 0;
  return { type: 'arc', c: o.c, r: o.r, a0: ccw ? s : t, a1: ccw ? t : s };
}

/** Kích thước tọa độ đo theo đúng trục của nó: phương ngang đi theo, chọn hướng gần phương cũ nhất để chữ còn dễ đọc. */
function ordFlat(rot: number, was: number): { hx?: number } {
  const off = (a: number) => { const k = norm(a - was); return Math.min(k, TAU - k); }, a = [0, 1, 2, 3].map(i => norm(rot + (i * Math.PI) / 2)).sort((a, b) => off(a) - off(b))[0];
  return { hx: Math.min(a, TAU - a) < 1e-9 ? undefined : a };
}
/** Chân đường gióng thứ nhất trên đường kích thước: nằm trong khung kéo giãn thì cả đường đi theo, như AutoCAD. */
/** Số đo góc: điểm giữ đường cung nằm ở một phần ba cung, chữ nằm về phía đầu cung thì ở hai phần ba cho khỏi đè, như AutoCAD; dời đỉnh thì bán kính mới tính từ điểm này. */
export const third = (d: DimS): DimS => { if (d.kind !== 'angular' || d.arc || !d.p4) return d; const a = dimArc(d), q = norm(ang(sub(d.tp ?? dimGeo(d).at, a.c)) - a.a0 - a.sw / 2); return { ...d, p3: polar(a.c, a.r, a.a0 + (a.sw * (q > Math.PI && q < TAU - 1e-6 ? 2 : 1)) / 3) }; };
const lineDir = (e: DimS) => (e.kind === 'linear' ? polar(pt(0, 0), 1, e.rot) : unit(sub(e.p2, e.p1)));
/** Đường gióng nghiêng của kích thước song song: điểm đo đổi thì góc nghiêng giữ nguyên so với đường kích thước, như AutoCAD. */
const lean = (was: DimS, e: DimS): DimS => (e.kind !== 'aligned' || e.ob === undefined || dist(e.p1, e.p2) < 1e-9 || dist(was.p1, was.p2) < 1e-9 ? e : { ...e, ob: e.ob + ang(sub(e.p2, e.p1)) - ang(sub(was.p2, was.p1)) });
/** Kéo giãn kích thước theo các điểm đo nằm trong khung; quy tắc đo từ AutoCAD. */
function stretchDim(e: DimS, has: (p: Pt) => boolean, d: Pt): DimS {
  const mv = (p: Pt) => (has(p) ? add(p, d) : p), a = has(e.p1), b = has(e.p2);
  const g = e.kind === 'radius' && !(a && b) ? e.x?.jog : undefined;
  if (g) { // bán kính gập: chỗ gập ở nửa đường từ tâm giả, đi theo đầu mũi tên theo đúng tỷ lệ; dời tâm giả thì chỗ gập về giữa (AutoCAD còn nhích chữ 10% mỗi lần kéo, không theo)
    if (b && has(e.p3)) return { ...stretchDim({ ...e, x: undefined } as DimS, has, d), x: mapX(e.x!, p => add(p, d), 1) }; const c = mv(g.c); if (!b) return c !== g.c ? { ...e, x: { ...e.x, jog: { c, j: mid(c, e.p2) } } } : has(g.j) ? jogTo(e, add(g.j, d)) : e;
    const { x, ...o } = e, r = stretchDim(o as DimS, p => has(p) && same(p, e.p2), d), m = mid(r.p1, c), m0 = mid(e.p1, g.c), R = dist(e.p1, e.p2), k = R > 1e-9 ? dot(sub(g.j, m0), sub(e.p2, e.p1)) / R / R : 0.5;
    return { ...r, x: { ...x, jog: { c, j: c !== g.c ? mid(c, r.p2) : add(m, mul(sub(r.p2, r.p1), k)) } } };
  }
  if (e.x && a && b) { const { x, ...g } = e; return { ...stretchDim(g, has, d), x: mapX(x, p => add(p, d), 1) }; }
  if (e.kind === 'radius' || e.kind === 'diameter') {
    const t = has(e.p3); if ((a && b) || (t && (a || b))) return { ...e, p1: add(e.p1, d), p2: add(e.p2, d), p3: add(e.p3, d), ...(e.tp && { tp: add(e.tp, d) }) }; if (!a && !b) return e;
    if (e.tp) { const { tp, ...g } = e; return stretchDim(g, has, d); }
    // Chỉ một điểm đo đi: bán kính và đường kính vẫn đi qua tâm, chữ theo phương mới
    if (e.kind === 'radius') { const c = mv(e.p1), r = dist(e.p1, e.p2), q = a ? e.p3 : add(e.p2, d); if (dist(c, q) < 1e-9) return e; const u = unit(sub(q, c)); return { ...e, p1: c, p2: add(c, mul(u, r)), ...(b && { p3: add(c, mul(u, dist(c, e.p3))) }) }; }
    const c = mid(e.p1, e.p2), q = sub(mv(e.p2), mv(e.p1)); if (Math.hypot(q.x, q.y) < 1e-9 || dist(mv(a ? e.p1 : e.p2), c) < 1e-9) return e;
    const u = a ? unit(sub(c, add(e.p1, d))) : unit(sub(add(e.p2, d), c)), r = a ? dist(c, add(e.p1, d)) : dist(e.p1, e.p2) / 2; return { ...e, p1: add(c, mul(u, -r)), p2: add(c, mul(u, r)), p3: add(c, mul(u, dist(c, e.p3))) };
  }
  const t = has(e.tp ?? dimGeo(e).at) && (e.kind === 'ordinate' || !!e.tp || !(a || b)); // chữ ở chỗ mặc định không tính khi có điểm đo cùng đi
  if (e.kind === 'ordinate') { const p2 = b || t ? add(e.p2, d) : e.p2; return { ...e, p1: mv(e.p1), p2, p3: p2, ...(e.p4 && { p4: mv(e.p4) }), ...(e.tp && { tp: p2 === e.p2 ? e.tp : add(e.tp, d) }) }; }
  if (e.kind === 'angular') {
    const l = angLines(e), ps = l ?? [e.p1, e.p2, ...(e.p4 ? [e.p4] : [])], p3 = mv(e.p3); let out: DimS = l ? { ...e, p3 } : { ...e, p1: mv(e.p1), p2: mv(e.p2), p3, ...(e.p4 && { p4: mv(e.p4) }) }; // góc hai đường: chỉ hai đường mới là điểm đo, p1 p2 p4 suy từ chúng
    if (l && l.some(has)) { const n = l.map(mv) as NonNullable<DimS['ln']>, c = intersect({ k: 's', a: n[0], b: n[1] }, { k: 's', a: n[2], b: n[3] }, true, true)[0], r = c && rays(c, [n[0], n[1]], [n[2], n[3]], p3); if (r) out = { ...e, p1: r[0], p2: r[1], p3, p4: c, ln: n }; }
    if (ps.some(has) || has(e.p3)) out = { ...out, p3: ps.every(has) ? add(e.p3, d) : third({ ...out, tp: undefined }).p3 }; // dời cả góc thì đi nguyên khối, còn lại luôn về một phần ba, dù chữ ở đâu
    if (!e.tp) return out; if (ps.every(has)) return { ...out, tp: add(e.tp, d) }; if (!ps.some(has) && !has(e.p3)) return out; const { tp, ta, ...g } = out; return g; // góc đổi thì chữ dời tay về chỗ mặc định
  }
  const foot = dimFoot(e, e.p2), line = has(foot) || has(sub(foot, mul(lineDir(e), dot(sub(e.p2, e.p1), lineDir(e))))), out = lean(e, { ...e, p1: mv(e.p1), p2: mv(e.p2), ...(e.kind === 'aligned' && !e.tp && !has(foot) && !t && { p3: foot }) }); // AutoCAD giữ đường kích thước qua chân gióng thứ hai cũ
  const on = !!e.tp && dist(seat(e), e.tp) > 1e-9; // chữ dời tay còn bám đường kích thước
  if (on && (line || t) && dist(out.p1, out.p2) > 1e-9) { const q = add(seat(e), d); return placed({ ...out, p3: q, tp: undefined }, q); } // chữ đi đúng đoạn dời, đường kích thước qua chữ, chữ đè đầu đường thì bị đẩy ra
  if (line) return { ...out, p3: add(e.kind === 'aligned' && !e.tp ? foot : e.p3, d), ...(e.tp && { tp: add(e.tp, d) }) }; if (t) return { ...(e.tp && dist(seat(e), e.tp) < 1e-9 ? moveDimText(e, add(e.tp, d)) : placed(e, add(e.tp ? seat(e) : dimGeo(e).at, d))), p1: out.p1, p2: out.p2, ...(out.ob !== undefined && { ob: out.ob }) }; // chữ ở chỗ mặc định: điểm giữ là tâm chữ, đường kích thước về đúng điểm đó
  // Chữ dời tay đứng yên: đường kích thước xoay theo điểm đo nhưng vẫn cách chữ như cũ
  if (on && (a || b) && dist(out.p1, out.p2) > 1e-9) return placed(out, seat(e));
  return e.tp && e.kind === 'aligned' && (e.ov?.tmove ?? e.ds?.tmove ?? 0) < 1 && (a || b) && dist(out.p1, out.p2) > 1e-9 ? { ...out, p3: sub(e.tp, mul(dimPerp(out), dot(sub(e.tp, e.p3), dimPerp(e)))) } : out;
}
/** Kéo giãn: đỉnh nằm trong khung di chuyển theo d. */
/** Cung có chiều cong giữ nguyên khi hai đầu đổi thành a, z (theo chiều dương). */
function reArc(e: ArcS, a: Pt, z: Pt): ArcS {
  const c = dist(a, z); if (c < 1e-9) return e;
  const p = bulgePrim(a, z, (2 * e.r * (1 - Math.cos(sweep(e.a0, e.a1) / 2))) / c); return p.k === 'a' ? { ...e, ...arcShape(p) } : e;
}
/** Dời đỉnh từ v sang w: đoạn cong giữ chiều cao cung như AutoCAD, nên bulge đổi theo chiều dài dây. */
export const bend = (v: Vtx[], w: Vtx[], closed: boolean): Vtx[] => w.map((q, i) => { const j = (i + 1) % v.length; if (!q.b || (!closed && !j)) return q; const a = dist(v[i], v[j]), z = dist(q, w[j]); return Math.abs(a - z) < 1e-9 || z < 1e-9 ? q : { ...q, b: (q.b * a) / z }; });
/** Kéo giãn: đỉnh nằm trong một trong các khung b dời theo d, đỉnh khác đứng yên. */
/** Khung chọn trên màn hình xoay: tọa độ tính theo trục màn hình, tw là góc xoay. */
/** tw: khung xoay theo màn hình. ring: khung là đa giác này, hộp chỉ là phần bao nó. */
export interface Frame extends Box { tw?: number; ring?: Pt[] }
export const inFrame = (e: Shape, b: Frame, crossing: boolean) => (b.tw ? inWindow(transform(e, rotation(pt(0, 0), b.tw)), b, crossing) : inWindow(e, b, crossing));
/** Vùng của bản vẽ bao lấy khung. */
export const frameBox = (b: Frame): Box => (b.tw ? boxOf([pt(b.x0, b.y0), pt(b.x1, b.y0), pt(b.x0, b.y1), pt(b.x1, b.y1)].map(p => apply(rotation(pt(0, 0), -b.tw!), p))) : b);
const far = (x: Pt, y: Pt) => dist(x, y) > 1e-9;
/** Kích thước bán kính, đường kính dời nguyên khối khi thử dời (1,1). */
const whole = (e: DimS, p: DimS) => (['p1', 'p2', 'p3'] as const).every(k => !far(p[k], add(e[k], pt(1, 1))));
const framed = (p: Pt, b: Frame) => far((stretchIn({ type: 'point', p }, b, pt(1, 1)) as { p: Pt }).p, p);
/** Đa tuyến phẳng khi kéo giãn chỉ đổi cao độ nếu nó hở và nằm trọn trong khung, như AutoCAD. */
export const keepsZ = (e: Shape, b: Frame): boolean => { if (e.type === 'dim') { if (e.kind !== 'radius' && e.kind !== 'diameter') return false; const p = stretchIn(e, b, pt(1, 1)) as DimS; return (far(p.p1, e.p1) || far(p.p2, e.p2)) && !whole(e, p); } if (e.type !== 'poly' || e.lift?.d3 || e.lift?.s) return false; const p = stretchIn(e, b, pt(1, 1)) as PolyS, n = e.v.filter((q, i) => far(q, p.v[i])).length; return n > 0 && (e.closed || n < e.v.length); };
/** Kéo giãn kèm độ dời Z: phần nào dời trên mặt bằng thì dời cả cao độ. */
export function stretchZ(e: Shape, b: Frame, d: Pt, dz: number): Shape {
  const out = stretchIn(e, b, d); if (!dz || keepsZ(e, b)) return out; const l = out.lift, p = stretchIn(e, b, pt(1, 1));
  if (e.type === 'line' && p.type === 'line') return withLift(out, { ...l, z: (l?.z ?? 0) + (far(e.a, p.a) ? dz : 0), z1: (l?.z1 ?? 0) + (far(e.b, p.b) ? dz : 0) });
  if (e.type === 'poly' && p.type === 'poly' && out.type === 'poly' && l?.d3) return { ...out, v: out.v.map((q, i) => (far(e.v[i], p.v[i]) ? { ...q, z: (q.z ?? 0) + dz } : q)) };
  if (e.type === 'spline' && p.type === 'spline' && out.type === 'spline') { const c = p.c.length === e.c.length && out.c.length === e.c.length ? e.c.map((q, i) => far(q, p.c[i])) : []; return c.some(x => x) ? withLift({ ...out, fit: undefined }, { zs: c.map((x, i) => (l?.zs?.[i] ?? l?.z ?? 0) + (x ? dz : 0)) }) : out; }
  if (e.type === 'dim') {
    // zs theo thứ tự mã 30, 31, 33, 34, 35, 36: điểm đo nào nằm trong khung thì dời điểm đó; trùm hết thì dời cả chữ và vị trí đường kích thước
    const ray = e.kind === 'radius' || e.kind === 'diameter', c = e.p4 && framed(e.p4, b), at = e.ln ? e.ln.map(q => framed(q, b)) : null, a = framed(e.p1, b), g = framed(e.p2, b);
    const all = ray ? p.type === 'dim' && whole(e, p) : at ? at.every(x => x) && framed(e.p3, b) : a && g && (e.kind === 'ordinate' ? c !== false : c !== false && framed(e.p3, b)), on = all ? [1, 1, 1, 1, 1, 1] : ray ? [0, 0, 0, 0, 0, 0] : at ? [+at[3], 0, +at[0], +at[1], +at[2], 0] : e.kind === 'ordinate' ? [0, 0, +a, 0, 0, 0] : [0, 0, +a, +g, +!!c, 0], z = on.map((k, i) => (l?.zs?.[i] ?? 0) + k * dz);
    if (all && e.kind === 'angular') z[1] = z[2]; if (all && e.kind === 'angular' && !at) z[0] = z[2]; if (all && ray) z[1] = z[0]; if (all && e.kind === 'ordinate') z[1] = z[2]; // AutoCAD đặt lại chữ lên cao độ của điểm đo
    return withLift(out, { ...l, zs: z });
  }
  return alike(p, e) ? out : transform(out, { ...translate(pt(0, 0)), dz });
}
/** Loại hình ghi được cao độ. */
export const hasZ = (e: Shape) => ['line', 'circle', 'arc', 'point', 'text', 'poly', 'hatch', 'ellipse', 'spline', 'dim'].includes(e.type) || (e.type === 'insert' && !e.def.tab && !e.def.tol);
/** Hình nghiêng chỉ dời được nguyên cả hình; khung chỉ trúng một phần thì để yên. */
export const part3 = (e: Shape, b: Frame, d: Pt) => !!e.lift?.s && !alike(pulled(e, b, d), e) && !alike(pulled(e, b, d), transform(e, translate(d)));
export function stretchIn<T extends Shape>(e: T, b: Frame, d: Pt): T {
  if (e.lift?.s) return alike(pulled(e, b, d), e) || part3(e, b, d) ? e : transform(e, translate(d)) as T; return pulled(e, b, d);
}
function pulled<T extends Shape>(e: T, b: Frame, d: Pt): T {
  if (!b.tw) return stretch(e, b, d) as T; const m = rotation(pt(0, 0), b.tw), r = rotation(pt(0, 0), -b.tw);
  return transform(stretch(transform(e, m) as T, b, applyV(m, d)) as T, r) as T;
}
export function stretch(e: Shape, b: Box | Box[], d: Pt): Shape { const r = pull(e, b, d), x = (e as Worn).xd; return x && r !== e ? ({ ...r, xd: xdPull(x, within(b), d) } as unknown as Shape) : r; }
const within = (b: Box | Box[]) => (p: Pt) => (Array.isArray(b) ? b.some(x => inBox(x, p)) : inBox(b, p) && (!(b as Frame).ring || inRing((b as Frame).ring!, p)));
function pull(e: Shape, b: Box | Box[], d: Pt): Shape {
  const has = within(b), mv = <T extends Pt>(p: T): T => (has(p) ? { ...p, ...add(p, d) } : p);
  switch (e.type) {
    case 'line': return { ...e, a: mv(e.a), b: mv(e.b) };
    case 'poly': return { ...e, v: bend(e.v, e.v.map(mv), e.closed) };
    case 'wipe': return { ...e, v: e.v.map(mv) };
    case 'image': return imgFrame(e).every(p => has(p)) ? transform(e, translate(d)) : e;
    case 'dim': return stretchDim(e, has, d);
    case 'arc': { const a = polar(e.c, e.r, e.a0), z = polar(e.c, e.r, e.a1), i = has(a), k = has(z); return i && k ? transform(e, translate(d)) : i || k ? reArc(e, mv(a), mv(z)) : e; }
    case 'ellipse': {
      if (isClosed(e)) return has(e.c) ? { ...e, c: add(e.c, d) } : e; const a = ellAt(e, e.a0), z = ellAt(e, e.a1), i = has(a), k = has(z); if (i === k) return i ? transform(e, translate(d)) : e;
      // Giữ chiều cao so với dây cung, dây đổi dài và xoay theo hai đầu mới
      const A = mv(a), Z = mv(z), l = dist(a, z), L = dist(A, Z); if (l < 1e-9 || L < 1e-9) return e;
      return transform(e, compose(compose(translate(A), compose(rotation(pt(0, 0), ang(sub(Z, A))), scaling(pt(0, 0), L / l, 1))), compose(rotation(pt(0, 0), -ang(sub(z, a))), translate(mul(a, -1)))));
    }
    case 'text': case 'point': return { ...e, p: mv(e.p) };
    case 'viewport': return e.clip ? (has(e.c) ? transform(e, translate(d)) : e) : (() => { const g = vpGrips(e).slice(0, 4), hit = g.map(p => has(p)); if (hit.every(x => x)) return transform(e, translate(d)); const i = hit.indexOf(true); if (i < 0) return e; const two = (j: number) => hit[(i + j) % 4], side = two(1) ? i : two(3) ? (i + 3) % 4 : -1, q = g[side < 0 ? i : side], v = side < 0 ? d : side % 2 ? pt(d.x, 0) : pt(0, d.y); return moveVpGrip(e, side < 0 ? i : side, add(q, v)); })();
    case 'leader': return stretchLead(e, p => has(p), d);
    case 'hatch': { if (e.bond) return e; const k = bbox(e); return has(pt((k.x0 + k.x1) / 2, (k.y0 + k.y1) / 2)) ? transform(e, translate(d)) : e; } // như AutoCAD: không tự méo. Có liên kết thì theo đường bao (bond.ts), không thì dời nguyên khi tâm khung bao nằm trong khung chọn
    case 'xline': return { ...e, p: mv(e.p) };
    case 'spline': if (e.lift?.zs) return { ...e, c: e.c.map(mv), fit: undefined, tan: undefined }; return (e.fit ? fitSpline(e.fit.map(mv), e.closed, e.tan) : mkSpline(e.deg, e.knots, e.c.map(mv), e.w)) ?? e;
    case 'insert': return has(e.p) ? transform(e, translate(d)) : e;
    default: return has(e.c) ? { ...e, c: add(e.c, d) } : e;
  }
}

const freeText = (e: DimS) => e.kind === 'linear' || e.kind === 'aligned' || e.kind === 'angular';
/** Phần dời của đường kích thước khi điểm đặt tới p: chỉ tính theo phương vuông góc với nó. */
const dimPerp = (e: DimS) => perp(e.kind === 'linear' ? polar(pt(0, 0), 1, e.rot) : unit(sub(e.p2, e.p1)));
const dimFollow = (e: DimS, p: Pt): Pt => { if (e.kind === 'angular') { const r = dist(e.p4!, e.p3); return r > 1e-9 ? add(e.p4!, mul(sub(e.tp!, e.p4!), dist(e.p4!, p) / r)) : e.tp!; } const n = dimPerp(e); return add(e.tp!, mul(n, dot(sub(p, e.p3), n))); };
/** Kéo chữ kích thước tới p. Như AutoCAD: DIMTMOVE = 0 thì đường kích thước đi theo chữ, khác 0 thì chỉ chữ đi. */
export function moveDimText(e: DimS, p: Pt): DimS {
  if (!freeText(e)) return e.x?.jog ? { ...e, p3: p } : sling(e, p);
  if ((e.ov?.tmove ?? e.ds?.tmove ?? 0) > 0) return { ...e, tp: p };
  const at = dimGeo(e).at;
  if (e.kind === 'angular') { const r = dist(e.p4!, e.p3) + dist(e.p4!, p) - dist(e.p4!, at); return r > 1e-9 ? { ...e, tp: p, p3: add(e.p4!, mul(unit(sub(e.p3, e.p4!)), r)) } : { ...e, tp: p }; }
  const n = dimPerp(e); return { ...e, tp: p, p3: add(e.p3, mul(n, dot(sub(p, at), n))) };
}
/** Kéo điểm nắm của chữ: đường kích thước đi theo, chữ đè đầu đường kích thước thì được đẩy ra. */
const dragText = (e: DimS, p: Pt): DimS => { const m = moveDimText(e, p); if ((e.ov?.tmove ?? e.ds?.tmove ?? 0) > 0) return m; const q = seat(m), t = placed(e, q); return dist(seat(t), q) < 1e-9 ? m : t; };
/** Điểm nắm. edge: điểm giữa cạnh, theo hướng và chiều dài cạnh; hub: tâm để dời cả hình. */
export interface Grip extends Pt { edge?: Pt; hub?: true }
/** Hình có nhiều cạnh hơn mức này thì chỉ còn điểm nắm ở đỉnh (hatch: chỉ ở tâm). */
const MANY = 200;
const midGrips = (v: Vtx[], closed: boolean): Grip[] => (v.length < 2 || v.length > MANY ? [] : v.slice(0, closed ? undefined : -1).map((a, i) => { const z = v[(i + 1) % v.length]; return { ...primAt(bulgePrim(a, z, a.b ?? 0), 0.5), edge: sub(z, a) }; }));
/** Kéo điểm giữa cạnh k: cạnh thẳng dời cả hai đầu, cạnh cong đổi độ cong để đi qua p. */
function moveEdge<T extends Pt & { b?: number }>(v: T[], k: number, p: Pt): T[] {
  const n = (k + 1) % v.length, a = v[k], z = v[n];
  if (Math.abs(a.b ?? 0) < 1e-10) { const d = sub(p, mid(a, z)); return v.map((q, i) => (i === k || i === n ? { ...q, ...add(q, d) } : q)); }
  const u = sub(a, p), w = sub(z, p), t = Math.abs(Math.atan2(cross(u, w), dot(u, w))); if (t < 1e-3) return v;
  const b = Math.tan((Math.PI - t) / 2) * (cross(sub(z, a), sub(p, a)) < 0 ? 1 : -1); return v.map((q, i) => (i === k ? { ...q, b } : q));
}
/** Điểm nắm của hatch: các đỉnh, rồi giữa các cạnh, rồi tâm. Hatch còn liên kết hoặc quá nhiều đỉnh chỉ có tâm. */
/** Vạch cùng màu biến đổi theo hình, nên hướng chuyển màu đi theo pháp tuyến của chúng. */
const turnGrad = (m: Mat, a: number) => { const x = Math.cos(a), y = Math.sin(a), s = m.a * m.d - m.b * m.c < 0 ? -1 : 1; return norm(Math.atan2(s * (m.a * y - m.c * x), s * (m.d * x - m.b * y))); };
const plainHatch = (e: HatchS) => (e.bond && e.bond.loops === e.loops) || e.loops.reduce((n, l) => n + l.length, 0) > MANY;
/** Điểm nắm (grip) của đối tượng. */
export function grips(e: Shape): Grip[] {
  const l = e.lift; if (l?.zs && e.type === 'spline') return e.c;
  if (l?.s && l.n && e.type !== 'insert') { const n = l.n, at = (p: Pt, z: number) => { const v = toWorld(n, p, z); return pt(v[0], v[1]); }; return grips(flatOf(e)).map(g => ({ ...g, ...at(g, l.z ?? 0), ...(g.edge && { edge: at(g.edge, 0) }) })); }
  switch (e.type) {
    case 'line': return [e.a, e.b, mid(e.a, e.b)];
    case 'circle': return [e.c, ...[0, 1, 2, 3].map(i => polar(e.c, e.r, (i * Math.PI) / 2))];
    case 'arc': return [e.c, ...[0, 0.5, 1].map(s => primAt(prims(e)[0], s))];
    case 'ellipse': { const n = mul(perp(e.mj), e.ratio); return [e.c, add(e.c, e.mj), sub(e.c, e.mj), add(e.c, n), sub(e.c, n)]; }
    case 'poly': return [...e.v.map(v => pt(v.x, v.y)), ...midGrips(e.v, e.closed)];
    case 'wipe': return [...e.v, ...midGrips(e.v as Vtx[], true)];
    case 'image': return imgFrame(e);
    case 'dim': return e.kind === 'ordinate' ? [e.p1, e.p2] : [e.p1, e.p2, e.p3, ...(e.p4 ? [e.p4] : []), ...(freeText(e) ? [dimGeo(e).at] : [])];
    case 'hatch': { const b = boxOf(e.loops.flat()), c: Grip = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, hub: true }; return plainHatch(e) ? [c] : [...e.loops.flatMap(l => l.map(q => pt(q.x, q.y))), ...e.loops.flatMap(l => midGrips(l, true)), c]; }
    case 'leader': return leadGrips(e);
    case 'viewport': return vpGrips(e);
    case 'spline': return e.fit ?? e.c;
    case 'insert': return e.def.tab ? tabGrips(e) : [e.p];
    default: return [e.p];
  }
}
export function moveGrip(e: Shape, i: number, p: Pt): Shape {
  const l = e.lift; if (l?.zs && e.type === 'spline') { const m = movePoint({ ...e, fit: undefined, tan: undefined }, i, p); return withLift(m, { zs: l.zs }); }
  if (l?.s && l.n && e.type !== 'insert') {
    // Hình nghiêng: nút tâm dời cả hình, giữ cao độ; nút khác sửa hình ngay trong mặt phẳng của nó, điểm mới lấy thẳng đứng xuống mặt phẳng đó
    const g = grips(e), n = l.n, z = l.z ?? 0; if (g[i].hub || (!i && e.lift!.s!.type !== 'poly' && e.type !== 'hatch')) return transform(e, translate(sub(p, g[i]))); if (Math.abs(n[2]) < 0.05) return e;
    const q = toPlane(n, [p.x, p.y, (z - n[0] * p.x - n[1] * p.y) / n[2]]); return xf3(moveGrip(flatOf(e), i, pt(q[0], q[1])), axes(n));
  }
  switch (e.type) {
    case 'line': { if (i < 2) return i ? { ...e, b: p } : { ...e, a: p }; return transform(e, translate(sub(p, mid(e.a, e.b)))); }
    case 'circle': return i ? { ...e, r: Math.max(dist(e.c, p), 1e-9) } : { ...e, c: p };
    case 'arc': {
      if (!i) return { ...e, c: p };
      const g = grips(e).slice(1); g[i - 1] = p;
      const a = arc3(g[0], g[1], g[2]);
      return a ? { ...e, ...a } : e;
    }
    case 'ellipse': {
      if (!i) return { ...e, c: p };
      const r = dist(e.c, p), mn = len(e.mj) * e.ratio;
      if (r < 1e-9) return e;
      if (i > 2) return { ...e, ratio: Math.min(1, r / len(e.mj)) };
      return { ...e, mj: mul(sub(p, e.c), i === 1 ? 1 : -1), ratio: Math.min(1, mn / r) };
    }
    case 'poly': return i >= e.v.length ? { ...e, v: moveEdge(e.v, i - e.v.length, p) } : { ...e, v: e.v.map((v, k) => (k === i ? { ...v, x: p.x, y: p.y } : v)) };
    case 'wipe': return i >= e.v.length ? { ...e, v: moveEdge(e.v, i - e.v.length, p) } : { ...e, v: e.v.map((v, k) => (k === i ? p : v)) };
    case 'image': return moveImgGrip(e, i, p);
    case 'hatch': {
      const g = grips(e); if (i === g.length - 1) return transform(e, translate(sub(p, g[i])));
      const n = e.loops.reduce((s, l) => s + l.length, 0); let k = i >= n ? i - n : i;
      return { ...e, loops: e.loops.map(l => { const at = k; k -= l.length; return at < 0 || at >= l.length ? l : i >= n ? moveEdge(l, at, p) : l.map((q, j) => (j === at ? { ...q, x: p.x, y: p.y } : q)); }) };
    }
    case 'leader': return moveLeadGrip(e, i, p);
    case 'viewport': return moveVpGrip(e, i, p);
    case 'spline': return movePoint(e, i, p);
    case 'insert': return i && e.def.tab ? moveTabGrip(e, i, p) : transform(e, translate(sub(p, e.p)));
    case 'dim': return freeText(e) && i === (e.p4 ? 4 : 3) ? dragText(e, p) : e.x?.jog && i === 2 ? swung(e, p) : (e.kind === 'radius' || e.kind === 'diameter') && e.tp ? moveGrip((({ tp, ...g }) => g)(e), i, p) : lean(e, { ...e, [['p1', 'p2', 'p3', 'p4'][i]]: p, ...(i === 2 && e.tp && { tp: dimFollow(e, p) }) });
    default: return { ...e, p };
  }
}

/** Khung bao chung. Đường vô hạn không tính, trừ khi không còn gì khác. */
export function boundsOf(all: Shape[]): Box | null {
  const es = all.filter(e => e.type !== 'xline');
  if (!es.length && all.length) return boxOf(all.map(e => (e as { p: Pt }).p));
  return es.length ? boxOf(es.flatMap(e => { const b = bbox(e); return [pt(b.x0, b.y0), pt(b.x1, b.y1)]; })) : null;
}
