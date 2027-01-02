/** Kích thước liên kết: gắn điểm của kích thước vào hình, và cho kích thước chạy theo khi hình đổi (DIMASSOC = 2 của AutoCAD). */
import { ArcP, EllP, Pt, Prim, Seg, add, ang, cross, dist, dot, ellAt, intersect, mid, mul, norm, polar, primAt, primNearest, pt, sub, unit } from './geom';
import { DimS, Entity, InsertS, Shape, dimArc, dimGeo, prims, rays } from './entities';
import { roundSeat } from './dimgeo';
import { insertMat } from './blocks';
import { mapX } from './dimx';
import { ViewportS, toModel, toPaper } from './vport';
import type { Doc } from './doc';
import * as O from './ops';

export type DimE = Entity & DimS;
/** Điểm nào của kích thước. c: tâm của kích thước bán kính, đường kính. a1, a2, b1, b2: hai đầu của hai đường tạo góc, không nằm trên chính kích thước. */
export type Slot = 'p1' | 'p2' | 'p4' | 'c' | 'a1' | 'a2' | 'b1' | 'b2';
/** Chỗ bám trên hình: e đỉnh/đầu mút thứ i, m giữa đoạn i, c tâm, q góc phần tư t (radian), i điểm chèn, n điểm trên đoạn i ở tham số t, p chân đường vuông góc trên đoạn i, x giao với đoạn i2 của id2. */
export interface Pin {
  s: Slot; k: 'e' | 'm' | 'c' | 'q' | 'i' | 'n' | 'p' | 'x'; id: number; i: number; t?: number; id2?: number; i2?: number;
  /** Hình nằm trong khối id: id của từng cấp bên trong. */ sub?: number[];
  /** Kích thước trên giấy đo hình qua khung nhìn này. */ vp?: number;
  /** Vị trí ở lần tính gần nhất. */ at: Pt;
}
type Get = (id: number) => Entity | undefined;
const tol = (p: Pt) => 1e-7 * Math.max(1, Math.abs(p.x), Math.abs(p.y)), near = (a: Pt, b: Pt) => dist(a, b) <= tol(a);
export const isDimE = (e: Entity | undefined): e is DimE => e?.type === 'dim';

// ---------- Tính điểm ----------
const nEnds = (e: Shape, ps: Prim[]) => (!ps.length || e.type === 'circle' || (e.type === 'ellipse' && Math.abs((ps[0] as EllP).sw) > Math.PI * 2 - 1e-9) ? 0 : e.type === 'poly' && e.closed ? ps.length : ps.length + 1);
const ends = (ps: Prim[], i: number): Pt | null => (i < ps.length ? primAt(ps[i], 0) : i === ps.length && i ? primAt(ps[i - 1], 1) : null);
const spot = (e: Shape): Pt | null => (e.type === 'text' || e.type === 'insert' || e.type === 'point' ? e.p : null);
const round = (p: Prim | undefined): p is ArcP | EllP => p?.k === 'a' || p?.k === 'e';
const foot = (p: Prim | undefined, q: Pt): Pt | null => (p?.k !== 's' || dist(p.a, p.b) < 1e-12 ? null : add(p.a, mul(unit(sub(p.b, p.a)), dot(sub(q, p.a), unit(sub(p.b, p.a))))));

interface Host { e: Entity; m: O.Mat | null; vp?: Entity & ViewportS }
/** Đối tượng thật mà pin bám vào, kèm phép đặt của các khối chứa nó. */
function host(p: Pin, get: Get): Host | null {
  let e = get(p.id), m: O.Mat | null = null; if (!e) return null;
  for (const id of p.sub ?? []) { if (e.type !== 'insert') return null; const t = insertMat(e); m = m ? O.compose(m, t) : t; const n: Entity | undefined = e.def.ents.find(x => x.id === id); if (!n) return null; e = n; }
  if (p.vp === undefined) return { e, m };
  const v = get(p.vp); return v?.type === 'viewport' ? { e, m, vp: v } : null;
}
const out = (h: Host, q: Pt | null): Pt | null => { if (!q) return null; const w = h.m ? O.apply(h.m, q) : q; return h.vp ? toPaper(h.vp, w) : w; };
/** Vị trí hiện nay của chỗ bám; other: điểm kia của kích thước, cần cho chân đường vuông góc. null: không còn chỗ đó. */
export function locate(p: Pin, get: Get, other?: Pt): Pt | null {
  const h = host(p, get); if (!h) return null; const ps = prims(h.e), a = ps[p.i];
  switch (p.k) {
    case 'e': return p.i < nEnds(h.e, ps) ? out(h, ends(ps, p.i)) : null;
    case 'm': return a ? out(h, primAt(a, 0.5)) : null;
    case 'c': return round(a) ? out(h, a.c) : null;
    case 'q': return round(a) ? out(h, a.k === 'a' ? polar(a.c, a.r, p.t!) : ellAt(a, p.t!)) : null;
    case 'n': return a ? out(h, primAt(a, p.t!)) : null;
    case 'i': return out(h, spot(h.e));
    case 'p': { if (!other || !a) return null; const w = h.vp ? toModel(h.vp, other) : other, inv = h.m && O.invert(h.m); if (h.m && !inv) return null; if (!h.m) return out(h, foot(a, w)); const s = a.k === 's' && foot({ k: 's', a: O.apply(h.m, a.a), b: O.apply(h.m, a.b) }, w); return s ? (h.vp ? toPaper(h.vp, s) : s) : null; }
    case 'x': {
      const e2 = p.id2 === undefined ? undefined : get(p.id2), b = e2 && prims(e2)[p.i2!]; if (!a || !b || h.m) return null;
      const was = h.vp ? toModel(h.vp, p.at) : p.at, l = intersect(a, b), all = l.length ? l : intersect(a, b, true, true); return out(h, all.sort((u, v) => dist(u, was) - dist(v, was))[0] ?? null);
    }
  }
}
/** Đường tròn mà kích thước bán kính bám vào, trong tọa độ của kích thước. */
function ring(p: Pin, get: Get): { c: Pt; r: number } | null {
  const h = host(p, get), a = h && prims(h.e)[p.i]; if (!h || a?.k !== 'a') return null;
  const m = h.m, k = m ? Math.hypot(m.a, m.b) : 1; if (m && Math.abs(k - Math.hypot(m.c, m.d)) > 1e-9 * k) return null; // khối co lệch: không còn là đường tròn
  return { c: out(h, a.c)!, r: a.r * k * (h.vp?.k ?? 1) };
}

// ---------- Tìm chỗ bám ----------
const RANK = { e: 1, m: 2, c: 3, q: 4, i: 5, x: 6, p: 7, n: 8 };
type Raw = Omit<Pin, 's' | 'at'>;
/** Mọi chỗ bám của đối tượng e trùng với điểm q (trong tọa độ của e). far: điểm kia, để nhận ra chân đường vuông góc. full: kể cả điểm trên đường khi q đã là đầu mút. */
function spots(e: Entity, q: Pt, far?: Pt, full = false): Omit<Raw, 'id'>[] {
  const l: Omit<Raw, 'id'>[] = [], ps = ['dim', 'hatch', 'leader', 'viewport', 'wipe', 'image', 'xline'].includes(e.type) ? [] : prims(e), n = nEnds(e, ps), at = spot(e);
  for (let i = 0; i < n; i++) if (near(ends(ps, i)!, q)) { l.push({ k: 'e', i }); break; }
  ps.forEach((p, i) => {
    if (e.type !== 'circle' && near(primAt(p, 0.5), q)) l.push({ k: 'm', i });
    if (round(p)) { if (near(p.c, q)) l.push({ k: 'c', i }); for (let j = 0; j < 4; j++) { const t = (j * Math.PI) / 2, w = p.k === 'a' ? polar(p.c, p.r, t) : ellAt(p, t); if (near(w, q) && primNearest(p, w).d <= tol(q)) l.push({ k: 'q', i, t }); } }
  });
  if (at && near(at, q)) l.push({ k: 'i', i: 0 });
  if (full || !l.some(x => x.k === 'e')) for (let i = 0; i < ps.length; i++) {
    const p = ps[i], w = primNearest(p, q); if (w.d > tol(q)) continue;
    if (far && p.k === 's' && dist(far, q) > 1e-9 && Math.abs(dot(unit(sub(far, q)), unit(sub(p.b, p.a)))) < 1e-7) l.push({ k: 'p', i });
    l.push({ k: 'n', i, t: w.s }); break;
  }
  return l;
}
const plain = (e: InsertS) => !e.def.xref && !e.def.tab && !e.def.tol;
/** Như spots nhưng vào cả trong khối. */
function within(e: Entity, q: Pt, far?: Pt, full = false): Raw[] {
  const l: Raw[] = spots(e, q, far, full).map(x => ({ ...x, id: e.id })); if (e.type !== 'insert' || !plain(e)) return l;
  const go = (ins: InsertS, m: O.Mat, path: number[], depth: number) => {
    const inv = O.invert(m); if (!inv || depth > 8) return; const p = O.apply(inv, q), o = far && O.apply(inv, far);
    for (const c of ins.def.ents) { if (c.inv || (c.type === 'text' && c.tag)) continue; const sub = [...path, c.id]; for (const x of spots(c, p, o, full)) l.push({ ...x, id: e.id, sub }); if (c.type === 'insert' && plain(c)) go(c, O.compose(m, insertMat(c)), sub, depth + 1); }
  };
  go(e, insertMat(e), [], 0); return l;
}
/** Vùng tìm: các đối tượng quanh một điểm trong một không gian. */
interface Field { near(q: Pt): Entity[]; /** Cung có tâm ở xa hình của nó. */ arcs(q: Pt): Entity[] }
function field(doc: Doc, k: number, skip: number): Field {
  let arcs: Entity[] | null = null; const on = (e: Entity) => { const l = doc.layer(e.layer); return e.id !== skip && l.visible && !l.frozen; };
  return {
    near: q => doc.near({ x0: q.x, y0: q.y, x1: q.x, y1: q.y }, tol(q) * 2, k).filter(on),
    arcs: q => (arcs ??= doc.list(k).filter(e => e.type === 'arc' || (e.type === 'poly' && e.v.some(v => v.b)))).filter(e => on(e) && prims(e).some(p => p.k === 'a' && near(p.c, q))),
  };
}
function around(f: Field, q: Pt, far?: Pt): Raw[] {
  const es = f.near(q), l = es.flatMap(e => within(e, q, far)); if (!l.some(x => x.k === 'c')) for (const e of f.arcs(q)) if (!es.includes(e)) l.push(...within(e, q).filter(x => x.k === 'c'));
  const on = l.filter(x => (x.k === 'n' || x.k === 'p') && !x.sub);
  if (on.length && !l.some(x => RANK[x.k] <= 5)) for (const a of on) for (const b of on) if (a.id < b.id) { const A = prims(es.find(e => e.id === a.id)!)[a.i], B = prims(es.find(e => e.id === b.id)!)[b.i]; if (intersect(A, B).some(p => near(p, q))) l.push({ k: 'x', id: a.id, i: a.i, id2: b.id, i2: b.i }); }
  return l;
}
/** Chọn cho mỗi điểm một chỗ bám; ưu tiên đối tượng dùng chung cho nhiều điểm, như khi đo hai đầu một đường. */
function choose(l: { s: Slot; q: Pt; c: Raw[] }[], vp?: number): Pin[] {
  const uses = new Map<number, number>(); for (const { c } of l) for (const id of new Set(c.filter(x => RANK[x.k] <= 5).map(x => x.id))) uses.set(id, (uses.get(id) ?? 0) + 1);
  return l.flatMap(({ s, q, c }) => { const cost = (x: Raw) => RANK[x.k] - (RANK[x.k] <= 5 && uses.get(x.id)! > 1 ? 10 * uses.get(x.id)! : 0) + (x.sub ? 0.5 : 0), b = [...c].sort((x, y) => cost(x) - cost(y))[0]; return b ? [{ ...b, s, at: q, ...(vp !== undefined && { vp }) }] : []; });
}

/** Các điểm của kích thước có thể gắn vào hình. */
const slotsOf = (d: DimS): Slot[] => (d.kind === 'radius' || d.kind === 'diameter' ? ['c'] : d.kind === 'ordinate' ? ['p1'] : d.kind === 'angular' ? ['p1', 'p2', 'p4'] : ['p1', 'p2']);
const LINES: Slot[] = ['a1', 'a2', 'b1', 'b2'], isLine = (s: Slot) => LINES.includes(s);
export const slotAt = (d: DimS, s: Slot): Pt | undefined => (s === 'c' ? (d.kind === 'diameter' ? mid(d.p1, d.p2) : d.p1) : isLine(s) ? undefined : (d as unknown as Record<string, Pt | undefined>)[s]);
const partner = (d: DimS, s: Slot): Pt | undefined => ((d.kind === 'linear' || d.kind === 'aligned') && s === 'p1' ? d.p2 : (d.kind === 'linear' || d.kind === 'aligned') && s === 'p2' ? d.p1 : undefined);
const radiusOf = (d: DimS) => (d.kind === 'diameter' ? dist(d.p1, d.p2) / 2 : dist(d.p1, d.p2));

/**
 * Tìm chỗ bám cho các điểm của kích thước theo vị trí; bỏ qua điểm không trùng với hình nào.
 * on: điểm người dùng đã bấm trên hai đường tạo góc. only: chỉ các điểm này.
 */
export function attach(doc: Doc, d: DimE, on?: [Pt, Pt], only?: Slot[]): Pin[] {
  const k = d.sp ?? 0, here = seek(doc, d, field(doc, k, d.id), x => x, undefined, on, only); if (here.length || !k) return here;
  const v = doc.portAt(d.p1, k); if (!v) return []; // trên giấy mà không trúng nét nào của trang: đo hình trong khung nhìn
  return seek(doc, d, field(doc, 0, d.id), q => toModel(v, q), v, on, only);
}
function seek(doc: Doc, d: DimE, f: Field, M: (q: Pt) => Pt, vp?: Entity & ViewportS, on?: [Pt, Pt], only?: Slot[]): Pin[] {
  const want = only ?? slotsOf(d), get: Get = i => doc.get(i);
  const good = (p: Pin): boolean => { const s = slotAt(d, p.s), q = locate(p, get, partner(d, p.s)); return !!s && !!q && near(q, s); };
  if (want.includes('c')) {
    const c = slotAt(d, 'c')!, r = radiusOf(d), edge = [d.p2, d.p1].flatMap(q => f.near(M(q))), l = [...new Set([...edge, ...f.near(M(c)), ...f.arcs(M(c))])].flatMap(e => within(e, M(c)).filter(x => x.k === 'c'));
    const p = l.map((x): Pin => ({ ...x, s: 'c', at: c, ...(vp && { vp: vp.id }) })).find(p => { const o = ring(p, get); return o && near(o.c, c) && Math.abs(o.r - r) <= tol(pt(r, 0)) * 10; }); return p ? [p] : [];
  }
  const l = want.map(s => { const q = slotAt(d, s)!, o = partner(d, s); return { s, q, c: around(f, M(q), o && M(o)) }; }), pins = choose(l, vp?.id).filter(good);
  if (d.kind === 'angular' && !d.arc && !only && !(pins.length === 3 && pins.every(p => RANK[p.k] <= 5) && !on)) { const two = sides(d, f, M, vp, on ?? [d.p1, d.p2]); if (two) return two; }
  return pins;
}
/** Hai đường tạo nên góc: đoạn thẳng nằm trên mỗi tia. */
function sides(d: DimE, f: Field, M: (q: Pt) => Pt, vp: (Entity & ViewportS) | undefined, on: [Pt, Pt]): Pin[] | null {
  const c = M(d.p4!), side = (p: Pt, q: Pt, a: Slot, b: Slot): Pin[] | null => {
    const u = unit(sub(M(p), c));
    for (const e of f.near(M(q))) for (const x of within(e, M(q))) {
      if (x.k !== 'n' && x.k !== 'e') continue; const h = host({ ...x, s: a, at: q }, i => (i === e.id ? e : undefined)); if (!h) continue; const ps = prims(h.e);
      for (const i of x.k === 'n' ? [x.i] : [x.i, x.i - 1, ...(x.i ? [] : [ps.length - 1])]) {
        const s = ps[i]; if (s?.k !== 's') continue; const A = h.m ? O.apply(h.m, s.a) : s.a, B = h.m ? O.apply(h.m, s.b) : s.b, off = (z: Pt) => Math.abs(cross(sub(z, c), u)); if (off(A) > tol(A) * 10 || off(B) > tol(B) * 10 || dist(A, B) < 1e-9) continue;
        const n = nEnds(h.e, ps), pin = (s: Slot, j: number, at: Pt): Pin => ({ s, k: 'e', id: e.id, i: j % Math.max(n, 1), ...(x.sub && { sub: x.sub }), ...(vp && { vp: vp.id }), at: vp ? toPaper(vp, at) : at }); return [pin(a, i, A), pin(b, i + 1, B)];
      }
    }
    return null;
  };
  const l = side(d.p1, on[0], 'a1', 'a2'), m = l && side(d.p2, on[1], 'b1', 'b2'); return l && m ? [...l, ...m] : null;
}

// ---------- Chạy theo ----------
/** Kích thước với các điểm mới; đường kích thước, chữ dời theo như AutoCAD: giữ khoảng cách tới điểm gần đường kích thước nhất, kích thước góc giữ bán kính và tỷ lệ góc. */
export function carry(d: DimE, to: Partial<Record<Slot, Pt>>, r?: number): DimE {
  const shift = (v: Pt): Partial<DimS> => ({ ...(d.tp && { tp: add(d.tp, v) }), ...(d.x && { x: mapX(d.x, p => add(p, v), 1) }) });
  if (d.kind === 'radius' || d.kind === 'diameter') {
    const c0 = slotAt(d, 'c')!, c = to.c ?? c0, R = r ?? radiusOf(d), u = unit(sub(d.p2, c0)), v = sub(c, c0);
    return { ...d, p1: d.kind === 'radius' ? c : add(c, mul(u, -R)), p2: add(c, mul(u, R)), p3: add(d.p3, v), ...shift(v) };
  }
  if (d.kind === 'ordinate') { const p1 = to.p1 ?? d.p1, u = polar(pt(0, 0), 1, d.rot), v = mul(u, dot(sub(p1, d.p1), u)), p2 = add(d.p2, v); return { ...d, p1, p2, p3: p2, ...shift(v) }; }
  if (d.kind === 'angular') {
    let p1 = to.p1 ?? d.p1, p2 = to.p2 ?? d.p2, p4 = to.p4 ?? d.p4!; const g = dimArc(d), first = Math.abs(norm(g.a0 - ang(sub(d.p1, d.p4!)) + 1e-9) - 1e-9) < 1e-6, k = g.sw > 1e-12 ? norm(ang(sub(d.p3, d.p4!)) - g.a0) / g.sw : 0.5; let flip = false;
    if (to.a1 && to.a2 && to.b1 && to.b2) {
      const c = intersect({ k: 's', a: to.a1, b: to.a2 }, { k: 's', a: to.b1, b: to.b2 }, true, true)[0]; if (!c) return d; // đang song song: giữ nguyên tới khi có góc
      const was = LINE_WAS.get(d), side = (p: Pt, a: Pt, b: Pt, o?: [Pt, Pt]) => { const u = unit(sub(b, a)), s = dot(sub(p, d.p4!), o ? sub(o[1], o[0]) : u) < 0 ? -1 : 1; return mul(u, s); }, u = side(d.p1, to.a1, to.a2, was?.[0]), v = side(d.p2, to.b1, to.b2, was?.[1]);
      const e = rays(c, [to.a1, to.a2], [to.b1, to.b2], add(c, mul(add(u, v), g.r || 1))); if (!e) return d; [p1, p2] = e; p4 = c; flip = g.sw < Math.PI && norm(first ? ang(sub(p2, c)) - ang(sub(p1, c)) : ang(sub(p1, c)) - ang(sub(p2, c))) > Math.PI; // hai đường quét qua nhau
    }
    const a = ang(sub(p1, p4)), b = ang(sub(p2, p4)), one = first !== flip, a0 = one ? a : b, sw = one ? norm(b - a) : norm(a - b), p3 = polar(p4, g.r, a0 + k * sw), turn = ang(sub(p3, p4)) - ang(sub(d.p3, d.p4!));
    const { ln, ...rest } = d, l = to.a1 && to.a2 && to.b1 && to.b2 ? ([to.a1, to.a2, to.b1, to.b2] as DimS['ln']) : ln;
    return { ...rest, p1, p2, p3, p4, ...(l && { ln: l }), ...(d.tp && { tp: polar(p4, dist(d.tp, d.p4!), ang(sub(d.tp, d.p4!)) + turn) }) };
  }
  const p1 = to.p1 ?? d.p1, p2 = to.p2 ?? d.p2, dir = (a: Pt, b: Pt) => (d.kind === 'linear' ? polar(pt(0, 0), 1, d.rot) : unit(sub(b, a))), u0 = dir(d.p1, d.p2), u = dir(p1, p2), n0 = pt(-u0.y, u0.x), n = pt(-u.y, u.x);
  const h = dot(d.p3, n0), a = dot(d.p1, n0), b = dot(d.p2, n0), A = dot(p1, n), B = dot(p2, n), lo = Math.min(a, b), hi = Math.max(a, b);
  const H = h >= hi ? Math.max(A, B) + h - hi : h <= lo ? Math.min(A, B) + h - lo : Math.abs(h - a) <= Math.abs(h - b) ? A + h - a : B + h - b;
  const along = dot(sub(mid(p1, p2), mid(d.p1, d.p2)), u), at = (p: Pt) => add(mul(u, dot(p, u0) + (d.kind === 'linear' ? along : dot(mid(p1, p2), u) - dot(mid(d.p1, d.p2), u0))), mul(n, dot(p, n0) + H - h));
  return { ...d, p1, p2, p3: at(d.p3), ...(d.tp && { tp: at(d.tp) }), ...(d.x && { x: mapX(d.x, at, 1) }), ...(d.kind === 'aligned' && d.ta !== undefined && { ta: d.ta + ang(u) - ang(u0) }), ...(d.kind === 'aligned' && d.ob !== undefined && { ob: d.ob + ang(u) - ang(u0) }) };
}
/** Hướng cũ của hai đường tạo góc, để giữ đúng tia khi đường đổi. */
const LINE_WAS = new WeakMap<DimE, [[Pt, Pt], [Pt, Pt]]>();

/** Tìm lại chỗ bám của pin tại q trên đối tượng e, ưu tiên cùng loại. */
function reseat(p: Pin, e: Entity, q: Pt, far?: Pt): Pin | null {
  const l = within(e, q, far).filter(x => p.s !== 'c' || x.k === 'c').filter(x => !isLine(p.s) || x.k === 'e'); if (!l.length) return null;
  const b = l.sort((x, y) => RANK[x.k] - (x.k === p.k ? 10 : 0) - (RANK[y.k] - (y.k === p.k ? 10 : 0)))[0]; return { ...b, s: p.s, at: q };
}
/** Đa tuyến thêm bớt đỉnh hoặc đảo chiều: số thứ tự đỉnh, đoạn của pin theo bản mới. */
function renumber(p: Pin, a: Entity | undefined, b: Entity | undefined): Pin | null {
  if (!a || !b || a === b || p.sub) return p; const P = prims(a), Q = prims(b);
  if (a.type !== b.type) return null;
  const n = nEnds(a, P), m = nEnds(b, Q), E = (ps: Prim[], n: number) => Array.from({ length: n }, (_, i) => ends(ps, i)!); if (n !== m || P.length !== Q.length) return null;
  if (n < 2 || (a.type !== 'line' && a.type !== 'poly')) return p; const x = E(P, n), y = E(Q, n);
  if (x.every((v, i) => near(v, y[i])) || !x.every((v, i) => near(v, y[n - 1 - i]))) return p;
  return p.k === 'e' ? { ...p, i: n - 1 - p.i } : { ...p, i: a.type === 'poly' && a.closed ? (2 * n - 2 - p.i) % n : P.length - 1 - p.i, ...(p.k === 'n' && { t: 1 - p.t! }) };
}
/** Chỗ bám của điểm s tại q trên đối tượng id đã biết (đọc từ file); hint: loại ghi trong file. */
export function seat(get: Get, d: DimE, s: Slot, q: Pt, id: number, hint?: Pin['k'], vp?: number, id2?: number | ''): Pin | null {
  const e = get(id), v = vp === undefined ? undefined : get(vp), M = (p: Pt) => (v?.type === 'viewport' ? toModel(v, p) : p), w = M(q), o = partner(d, s); if (!e) return null;
  const put = (x: Raw): Pin => ({ ...x, s, at: q, ...(vp !== undefined && { vp }) }), e2 = typeof id2 === 'number' ? get(id2) : undefined;
  if (e2) { const A = prims(e), B = prims(e2); for (let i = 0; i < A.length; i++) for (let j = 0; j < B.length; j++) if (intersect(A[i], B[j], true, true).some(p => dist(p, w) <= tol(w) * 100)) return put({ k: 'x', id, i, id2: e2.id, i2: j }); }
  const l = within(e, w, o && M(o), hint === 'p' || hint === 'n').filter(x => !isLine(s) || x.k === 'e').filter(x => s !== 'c' || x.k === 'c'), b = l.sort((x, y) => RANK[x.k] - (x.k === hint ? 20 : 0) + (x.sub ? 0 : 0.5) - (RANK[y.k] - (y.k === hint ? 20 : 0) + (y.sub ? 0 : 0.5)))[0]; if (!b) return null;
  const p = put(b); if (s !== 'c') return p; const c = ring(p, get); return c && Math.abs(c.r - radiusOf(d)) <= tol(pt(c.r, 0)) * 100 ? p : null;
}
export interface Change { get: Get; had: Get; hit(id: number): boolean; /** Đối tượng mới có từ lệnh này. */ fresh: Entity[]; /** Đối tượng lệnh này đụng tới và vẫn còn. */ live: Entity[]; /** Gắn lại một điểm vừa được kéo. */ find(d: DimE, s: Slot): Pin | undefined }
/** Kích thước sau một lệnh; chính nó nếu không phải sửa gì. */
export function followDim(d: DimE, c: Change): DimE {
  const pins = d.bond; if (!pins?.length) return d;
  const to: Partial<Record<Slot, Pt>> = {}, keep: Pin[] = []; let r: number | undefined, lf = d.lf;
  const touched = (p: Pin) => [p.id, p.id2, p.vp].some(i => i !== undefined && c.hit(i) && c.get(i) !== c.had(i));
  const self = pins.filter(p => { const s = slotAt(d, p.s); return s && !near(s, p.at); }), one = self.length === 1 && pins.length > 1;
  for (const p0 of [...pins].sort((a, b) => +(a.k === 'p') - +(b.k === 'p'))) {
    const s = slotAt(d, p0.s), moved = self.includes(p0), edited = touched(p0), here = c.get(p0.id), want = moved ? s! : p0.at, oth = p0.s === 'p1' ? to.p2 ?? d.p2 : p0.s === 'p2' ? to.p1 ?? d.p1 : undefined;
    let p: Pin | null = p0;
    if (edited && p0.vp === undefined) {
      const old = c.had(p0.id), dyn = here?.type === 'insert' && old?.type === 'insert' && here.def !== old.def && p0.sub && host(p0, i => c.had(i))?.e.type !== host(p0, i => c.get(i))?.e.type;
      p = !here || dyn ? null : renumber(p0, old, here);
      const seek = (es: Entity[]) => { for (const e of es) { const n = reseat(p0, e, want, oth); if (n && RANK[n.k] <= 5) return n; } return null; };
      if (!p && here) p = reseat(p0, here, want, oth) ?? nearestEnd(p0, here); // số đỉnh đã đổi
      if (!here) p = seek(c.fresh) ?? seek(c.live) ?? c.live.concat(c.fresh).reduce<Pin | null>((b, e) => b ?? reseat(p0, e, want, oth), null); // hình bị thay bằng hình khác: phá khối, nối, cắt
      else if (p && !moved) { const q = locate(p, c.get, oth); if (!q || !near(q, p0.at)) p = seek(c.fresh) ?? p; } // bị ngắt đôi: phần còn giữ điểm cũ là đối tượng mới
      if (!p) continue;
      if (moved) { const q = locate(p, c.get, oth); if (q && !near(q, s!)) p = (here && reseat(p, here, s!, oth)) ?? p; } // cung lật gương: hai đầu đổi chỗ
    } else if (moved) { const q = locate(p0, c.get, oth); if (!q || !near(q, s!)) { const n = one ? c.find(d, p0.s) : undefined; if (n) { keep.push(n); to[p0.s] = s; } continue; } } // người dùng kéo riêng kích thước
    const q = p && locate(p, c.get, oth); if (!p || !q) continue;
    if (p.s === 'c') { const o = ring(p, c.get); if (!o) continue; r = o.r; }
    if (p.vp !== undefined && lf !== undefined) { const a = c.had(p.vp), b = c.get(p.vp); if (a?.type === 'viewport' && b?.type === 'viewport' && a.k !== b.k && Math.abs(lf * a.k - 1) < 1e-6) lf = 1 / b.k; }
    to[p.s] = q; keep.push(near(q, p.at) && p === p0 ? p0 : { ...p, at: near(q, p.at) ? p.at : q });
  }
  // Kéo giãn làm góc sang phần góc bên kia của hai đường: tia nay là phần kéo dài, không còn đầu đường để bám; bám vào chính hai đường
  if (d.kind === 'angular' && d.ln && to.p1 && to.p2 && to.p4 && near(to.p4, d.p4!)) {
    const back = (p: Pt, q: Pt) => { const u = unit(sub(q, d.p4!)), v = sub(p, d.p4!); return dot(u, v) < 0 && Math.abs(cross(u, v)) <= tol(p) * 10; }, pin = (s: Slot) => keep.find(p => p.s === s)!;
    if ([to.p1, to.p2].some((q, i) => back(i ? d.p2 : d.p1, q)) && [to.p1, to.p2].every((q, i) => near(q, i ? d.p2 : d.p1) || back(i ? d.p2 : d.p1, q))) {
      const two = (p: Pin, a: Slot, b: Slot): Pin[] => { const e = c.get(p.id); return e?.type === 'line' && p.k === 'e' && !p.sub && p.vp === undefined ? [{ s: a, k: 'e', id: e.id, i: 0, at: e.a }, { s: b, k: 'e', id: e.id, i: 1, at: e.b }] : []; };
      const l = [...two(pin('p1'), 'a1', 'a2'), ...two(pin('p2'), 'b1', 'b2')], { bond, ...bare } = d; return { ...bare, ...(l.length === 4 && { bond: l }) } as DimE;
    }
  }
  // Góc giữa hai đường cần đủ bốn đầu
  const lines = pins.some(p => isLine(p.s)); let left = keep; if (lines) { if (keep.length < 4) left = []; else { const o = (s: Slot) => pins.find(p => p.s === s)!.at; LINE_WAS.set(d, [[o('a1'), o('a2')], [o('b1'), o('b2')]]); } }
  const still = (s: Slot) => { const q = slotAt(d, s); return isLine(s) ? near(pins.find(p => p.s === s)!.at, to[s]!) : !q || near(q, to[s]!); }, same = left.every(p => still(p.s)) && (r === undefined || Math.abs(r - radiusOf(d)) <= tol(pt(r, 0)));
  if (lines && left.length && same) { const x = intersect({ k: 's', a: to.a1!, b: to.a2! }, { k: 's', a: to.b1!, b: to.b2! }, true, true)[0]; if (x && !near(x, d.p4!)) left = []; } // kích thước góc bị kéo đi
  const n = same || !left.length ? d : lines && moved(d, to) ? d : carry(d, to, r);
  if (n === d && left.length === pins.length && left.every(p => pins.includes(p)) && lf === d.lf) return d;
  const { bond, ...bare } = n; return { ...bare, ...(lf !== undefined && { lf }), ...(left.length && { bond: pins.length === left.length ? pins.map(p => left.find(x => x.s === p.s)!) : left }) } as DimE;
}
/** Kích thước góc đã được dời cùng hai đường của nó. */
const moved = (d: DimE, to: Partial<Record<Slot, Pt>>) => { const x = intersect({ k: 's', a: to.a1!, b: to.a2! } as Seg, { k: 's', a: to.b1!, b: to.b2! }, true, true)[0], on = (p: Pt, a: Pt, b: Pt) => Math.abs(cross(sub(p, a), unit(sub(b, a)))) <= tol(p) * 10, tip = (p: Pt, a: Pt, b: Pt) => near(p, a) || near(p, b); return !!x && near(x, d.p4!) && on(d.p1, to.a1!, to.a2!) && on(d.p2, to.b1!, to.b2!) && tip(d.p1, to.a1!, to.a2!) && tip(d.p2, to.b1!, to.b2!); };
/** Đỉnh hoặc đoạn gần chỗ cũ nhất, khi đa tuyến đã khác hẳn. */
function nearestEnd(p: Pin, e: Entity): Pin | null {
  const ps = prims(e); if (!ps.length || p.sub) return null;
  if (p.k === 'e') { const n = nEnds(e, ps); let b = -1; for (let i = 0; i < n; i++) if (b < 0 || dist(ends(ps, i)!, p.at) < dist(ends(ps, b)!, p.at)) b = i; return b < 0 ? null : { ...p, i: b }; }
  if (p.k === 'i' || p.k === 'x') return null; let b = -1, d = Infinity; ps.forEach((q, i) => { if ((p.k === 'c' || p.k === 'q') && !round(q)) return; const w = p.k === 'c' ? dist((q as ArcP).c, p.at) : primNearest(q, p.at).d; if (w < d) { d = w; b = i; } });
  return b < 0 ? null : { ...p, i: b, ...(p.k === 'n' && { t: primNearest(ps[b], p.at).s }) };
}

/** Bản chép to của from: kích thước đi cùng hình thì bám vào bản chép của hình, còn lại thì thôi. */
export function rebondDims(from: readonly Entity[], to: Entity[], get?: Get, ids: Map<number, number> = new Map(from.map((e, i) => [e.id, to[i]?.id]))): void {
  if (!from.some(e => isDimE(e) && e.bond)) return; const now = new Map(to.filter(Boolean).map(e => [e.id, e])), look: Get = i => now.get(i) ?? get?.(i);
  from.forEach((e, i) => {
    const n = to[i]; if (!isDimE(e) || !e.bond || !isDimE(n)) return;
    const pins = e.bond.flatMap((p): Pin[] => {
      const vp = p.vp === undefined ? undefined : ids.get(p.vp), id = p.vp === undefined ? ids.get(p.id) : p.id, id2 = p.id2 === undefined || p.vp !== undefined ? p.id2 : ids.get(p.id2);
      if (id === undefined || (p.id2 !== undefined && id2 === undefined) || (p.vp !== undefined && vp === undefined)) return [];
      const s = slotAt(n, p.s), q0: Pin = { ...p, id, ...(id2 !== undefined && { id2 }), ...(vp !== undefined && { vp }), at: s ?? p.at }, q = locate(q0, look, partner(n, p.s)); if (!q) return [];
      if (!s) return [{ ...q0, at: q }]; if (near(q, s)) return [q0]; const h = look(id), r = h && p.vp === undefined && reseat(q0, h, s, partner(n, p.s)); return r ? [r] : [];
    });
    const { bond, ...bare } = n; to[i] = (pins.length && !(pins.some(p => isLine(p.s)) && pins.length < 4) ? { ...bare, bond: pins } : bare) as DimE;
  });
}
/** Gắn kích thước id vào hình nếu DIMASSOC = 2. */
export function tieDim(doc: Doc, id: number, on?: [Pt, Pt]): void { if (doc.dimAssoc < 2) return; const d = doc.get(id); if (!isDimE(d)) return; const bond = attach(doc, d, on); if (bond.length) doc.replace(id, { ...d, bond }); }
/** Đường kích thước thẳng được nhớ bằng chân đường gióng thứ hai, như file ghi ra: sửa trước và sau khi lưu cho cùng kết quả. */
export const addDim = (doc: Doc, d: DimS, on?: [Pt, Pt]): number => doc.run(() => { const id = doc.add(d.kind === 'linear' || d.kind === 'aligned' ? { ...d, p3: dimGeo(d).def } : roundSeat(d)); tieDim(doc, id, on); return id; });
/** Đối tượng khác với pin sang bản có id mới. */
export const pinIds = (p: Pin) => [p.id, p.id2, p.vp].filter((i): i is number => i !== undefined);
/** Khoảng góc và đoạn dùng khi ghi file. */
export const primOf = (p: Pin, get: Get) => { const h = host(p, get); return h ? { e: h.e, ps: prims(h.e) } : null; };
export const chainOf = (p: Pin, get: Get): Entity[] | null => { const l: Entity[] = []; let e = get(p.id); if (!e) return null; l.push(e); for (const id of p.sub ?? []) { if (e.type !== 'insert') return null; const n: Entity | undefined = e.def.ents.find(x => x.id === id); if (!n) return null; l.push(e = n); } return l; };
