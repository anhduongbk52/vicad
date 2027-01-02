/** Bo góc giữa đoạn thẳng, cung, hình tròn và đầu đa tuyến hở; làm trơn đa tuyến bằng cung; nối qua khoảng hở. */
import { ArcP, Prim, Pt, Seg, TAU, add, ang, bulgePrim, cross, dist, dot, intersect, lerp, mid, mul, norm, perp, polar, primAt, primNearest, primParam, primTangent, pt, same, sub, sweep, unit } from './geom';
import { ArcS, LineS, PolyS, Shape, Vtx, line, nearest, prims } from './entities';
import { wid, widAt } from './width';
import { type Lift, along as held, levelOf, plane2, withLift, xf3 } from './lift';
import { Corner, OpError, arcFromBulge, cornerLines, reversed, toVerts } from './ops';
import { tr } from './lang';

type SA = Seg | ArcP;
/** Kết quả ở một đầu: điểm tiếp giáp t, fwd: giữ phần từ đầu đường tới t (ngược lại giữ từ t tới cuối). */
interface End { t: Pt; fwd: boolean }
interface Fit { a: End; b: End; c: Pt; sw: number }

const full = (p: SA) => p.k === 'a' && Math.abs(p.sw) > TAU - 1e-9;
/** Vị trí của x trên đường, tính theo chiều đi; đoạn thẳng: tỉ lệ, cung: góc từ đầu cung. */
const along = (p: SA, x: Pt) => (p.k === 's' ? primParam(p, x) : norm((ang(sub(x, p.c)) - p.a0) * Math.sign(p.sw)));
const span = (p: SA) => (p.k === 's' ? 1 : Math.abs(p.sw));
const within = (p: SA, x: Pt) => { const s = along(p, x); return (s > -1e-7 && s < span(p) + 1e-7) || (p.k === 'a' && s > TAU - 1e-7); };
const dirAt = (p: SA, x: Pt) => (p.k === 's' ? unit(sub(p.b, p.a)) : mul(unit(perp(sub(x, p.c))), Math.sign(p.sw)));
/** Các đường cách p một khoảng r, kèm cách lấy chân vuông góc từ tâm. */
const besides = (p: SA, r: number): { q: SA; foot: (c: Pt) => Pt }[] => {
  if (p.k === 's') { const u = unit(sub(p.b, p.a)), n = mul(perp(u), r), foot = (c: Pt) => add(p.a, mul(u, dot(sub(c, p.a), u))); return [n, mul(n, -1)].map(v => ({ q: { k: 's', a: add(p.a, v), b: add(p.b, v) }, foot })); }
  return [p.r + r, p.r - r].filter(k => Math.abs(k) > 1e-9).map(k => ({ q: { ...p, r: Math.abs(k), a0: 0, sw: TAU }, foot: c => add(p.c, mul(unit(sub(c, p.c)), p.r * Math.sign(k))) }));
};
/** Cắt hoặc kéo dài p tới e.t. */
export function trimTo(p: SA, e: End): SA {
  if (full(p)) return p;
  if (p.k === 's') return e.fwd ? { ...p, b: e.t } : { ...p, a: e.t };
  const s = along(p, e.t), g = Math.sign(p.sw), L = Math.abs(p.sw), out = s > L + 1e-9;
  return e.fwd ? { ...p, sw: g * s } : { ...p, a0: ang(sub(e.t, p.c)), sw: g * (out ? L + TAU - s : L - s) };
}
const keeps = (p: SA, e: End, q?: Pt): boolean => {
  if (full(p)) return true;
  const s = along(p, e.t), L = span(p); if (p.k === 's' ? (e.fwd ? s < 1e-9 : s > 1 - 1e-9) : s <= L && (e.fwd ? s < 1e-9 : s > L - 1e-9)) return false;
  if (!q || !within(p, e.t)) return true;
  const k = along(p, primAt(p, primNearest(p, q).s)); return e.fwd ? k <= s + 1e-9 : k >= s - 1e-9;
};
/** Giữ phần từ đầu k tới x (true) hay từ x tới cuối k: phía có chỗ bấm w. */
const sideOf = (k: SA, x: Pt, w?: Pt) => { const s = along(k, x), L = span(k); return w && within(k, x) ? along(k, primAt(k, primNearest(k, w).s)) <= s : k.k === 's' ? s > 0.5 : s > L && w ? along(k, primAt(k, primNearest(k, w).s)) > L / 2 : s <= L || s - L < TAU - s; }; // ngoài cung thì kéo dài đầu gần chỗ bấm
/** Mọi cung bán kính r tiếp xúc cả hai đường; r = 0: các chỗ hai đường gặp nhau. */
function fits(p: SA, q: SA, r: number, qp?: Pt, qq?: Pt): Fit[] {
  if (r < 1e-9) return intersect(p, q, true, true).map(x => {
    return { a: { t: x, fwd: sideOf(p, x, qp) }, b: { t: x, fwd: sideOf(q, x, qq) }, c: x, sw: 0 };
  });
  const out: Fit[] = [];
  for (const i of besides(p, r)) for (const j of besides(q, r)) for (const c of intersect(i.q, j.q, true, true)) {
    const s = i.foot(c), t = j.foot(c), w = norm(ang(sub(t, c)) - ang(sub(s, c))), sw = w > Math.PI ? w - TAU : w; if (same(s, t)) continue;
    const g = Math.sign(sw), go = (x: Pt) => mul(perp(unit(sub(x, c))), g);
    out.push({ a: { t: s, fwd: dot(dirAt(p, s), go(s)) > 0 }, b: { t, fwd: dot(dirAt(q, t), go(t)) < 0 }, c, sw });
  }
  return out;
}
const small = () => new OpError(tr('Bán kính quá lớn.'));

/** Bo đỉnh giữa hai cạnh kề p rồi q của đa tuyến, ít nhất một cạnh là cung. */
export function filletEdges(p: SA, q: SA, r: number): { p: SA; q: SA; b: number } | null {
  const o = primAt(p, 1), far = (f: Fit) => dist(f.a.t, o) + dist(f.b.t, o);
  if (r < 1e-9) return null;
  const f = fits(p, q, r).filter(f => f.a.fwd && !f.b.fwd && within(p, f.a.t) && within(q, f.b.t) && keeps(p, f.a) && keeps(q, f.b)).sort((a, b) => far(a) - far(b))[0];
  return f ? { p: trimTo(p, f.a), q: trimTo(q, f.b), b: Math.tan(f.sw / 4) } : null;
}
/** Vát cạnh cong: AutoCAD lấy khoảng vát theo dây cung và giữ nguyên bán kính. */
export function chordCut(p: SA, d: number, end: boolean): SA {
  const a = primAt(p, 0), z = primAt(p, 1), l = dist(a, z); if (d > l - 1e-9) throw new OpError(tr('Khoảng vát quá lớn.'));
  const u = mul(unit(sub(z, a)), d), A = end ? a : add(a, u), Z = end ? sub(z, u) : z; if (p.k === 's') return { k: 's', a: A, b: Z };
  const h = Math.asin(Math.min(1, (l - d) / 2 / p.r)), w = Math.abs(p.sw) >= Math.PI - 1e-9 ? TAU - 2 * h : 2 * h; return bulgePrim(A, Z, Math.sign(p.sw) * Math.tan(w / 4));
}

/** Hai đường song song: nối bằng nửa đường tròn ở đầu của đường thứ nhất gần chỗ bấm. */
function round(l1: LineS, q1: Pt, l2: LineS): { l1: LineS; l2: LineS; join: Shape; head1: boolean; head2: boolean } {
  const end = dist(q1, l1.a) < dist(q1, l1.b) ? l1.a : l1.b, u = unit(sub(end, end === l1.a ? l1.b : l1.a)), v = unit(sub(l2.b, l2.a)), t = add(l2.a, mul(v, dot(sub(end, l2.a), v)));
  if (dist(end, t) < 1e-6) throw new OpError(tr('Hai đoạn thẳng nằm trên cùng một đường.'));
  const n = dot(l2.a, u) > dot(l2.b, u) ? { ...l2, a: t } : { ...l2, b: t }; if (dist(n.a, n.b) < 1e-9) throw new OpError(tr('Hai đoạn thẳng song song.'));
  return { l1, l2: n, join: arcFromBulge(end, t, cross(u, sub(t, end)) > 0 ? 1 : -1), head1: end === l1.b, head2: n.b === t };
}

const only = () => new OpError(tr('Chỉ nối được với cạnh đầu hoặc cạnh cuối của đa tuyến hở.'));
interface Side { p: SA; /** Chỉ có ở đa tuyến: các đỉnh, và số thứ tự cạnh được chọn. */ v?: Vtx[]; i: number; /** Giữ phần từ đầu cạnh trở về trước; ngược lại giữ từ cuối cạnh trở về sau. */ head: boolean }
const primOf = (e: Shape, q: Pt): Side => {
  if (e.type === 'line' || e.type === 'arc' || e.type === 'circle') return { p: prims(e)[0] as SA, i: 0, head: true };
  if (e.type !== 'poly') throw new OpError(tr('Chỉ bo được đoạn thẳng, cung, hình tròn và đa tuyến.'));
  if (e.closed) throw only();
  const ps = prims(e), i = Math.min(ps.length - 1, Math.floor(nearest(e, q)!.u)); return { p: ps[i] as SA, v: e.v, i, head: true };
};
const shapeOf = (e: Shape, p: SA): Shape => {
  if (p.k === 's') return { ...(e as LineS), a: p.a, b: p.b }; if (e.type === 'circle') return e;
  const s = norm(p.a0), t = norm(p.a0 + p.sw); return { ...(e as ArcS), a0: p.sw > 0 ? s : t, a1: p.sw > 0 ? t : s };
};
/** Bo hoặc vát hai đối tượng khác nhau. Có đa tuyến thì poly là hình đã nối liền, thay cho cả hai. */
export function cornerPair(a: Shape, qa: Pt, b: Shape, qb: Pt, c: Corner): Pair {
  if (!a.lift && !b.lift) return flatPair(a, qa, b, qb, c);
  const za = levelOf(a), zb = levelOf(b), poly = a.type === 'poly' || b.type === 'poly';
  if (za === null || zb === null || Math.abs(za - zb) > 1e-6) {
    // Hai đường dốc cắt nhau: làm trong mặt phẳng chung của chúng, như AutoCAD
    const f = a.type === 'line' && b.type === 'line' ? plane2(a, b) : null; if (!f || a.type !== 'line' || b.type !== 'line') throw new OpError(tr('Hai đối tượng không cùng nằm trên một cao độ Z.'));
    const A = xf3(a, f.to), B = xf3(b, f.to), on = (e: LineS, E: LineS, q: Pt) => { const d = sub(e.b, e.a), k = dot(d, d); return lerp(E.a, E.b, k < 1e-18 ? 0.5 : dot(sub(q, e.a), d) / k); }, h = A.lift?.z ?? 0;
    const r = flatPair(A, on(a, A, qa), B, on(b, B, qb), c), up = <T extends Shape>(x: T, l?: Lift): T => xf3(withLift(x, { ...l, z: h, ...(x.type === 'line' && { z1: h }) }), f.back);
    return { a: up(r.a, A.lift), b: up(r.b, B.lift), join: r.join && up(r.join) };
  }
  const r = flatPair(a, qa, b, qb, c); if (poly) return r; const na = held(a, r.a), nb = held(b, r.b), j = r.join, ta = a.lift?.t;
  return { a: na, b: nb, join: j && withLift(j, { z: za, ...(j.type === 'line' && { z1: za }), ...(ta === b.lift?.t && { t: ta }) }) };
}
type Pair = { a: Shape; b: Shape; join: Shape | null; poly?: PolyS };
function flatPair(a: Shape, qa: Pt, b: Shape, qb: Pt, c: Corner): Pair {
  const A = primOf(a, qa), B = primOf(b, qb), fillet = 'r' in c, r = fillet ? c.r : 0;
  let p = A.p, q = B.p, join: Shape | null, bulge = 0;
  // Đường song song: AutoCAD không nối với đa tuyến; ở đây vẫn nối được với cạnh ngoài cùng, tại đầu hở
  const inner = (x: Side) => !!x.v && x.i > 0 && x.i < x.v.length - 2, free = (x: Side, w: Pt) => { if (inner(A) || inner(B)) throw only(); return !x.v || x.v.length < 3 ? w : x.i ? x.v[x.v.length - 1] : x.v[0]; };
  if (p.k === 's' && q.k === 's') {
    const l1 = line(p.a, p.b), l2 = line(q.a, q.b), par = Math.abs(cross(unit(sub(p.b, p.a)), unit(sub(q.b, q.a)))) < 1e-9, R = fillet && par ? round(l1, free(A, qa), l2) : cornerLines(l1, qa, l2, qb, c, !!(A.v || B.v));
    // Đa tuyến: cạnh giữ đầu nào thì giữ các cạnh nối với đầu đó, phía kia bỏ, như AutoCAD
    A.head = R.head1; B.head = R.head2; if (par && B.v && B.v.length > 2 && B.head !== B.i > 0) throw new OpError(tr('Hai đường không gặp nhau.'));
    p = { k: 's', a: R.l1.a, b: R.l1.b }; q = { k: 's', a: R.l2.a, b: R.l2.b }; join = R.join;
  } else {
    if (!fillet && ('a' in c || c.d1 || c.d2)) throw new OpError(tr('Chỉ vát được góc giữa hai cạnh thẳng.'));
    if ((A.v && !B.v && q.k === 'a') || (B.v && !A.v && p.k === 'a')) throw new OpError(tr('Không bo được đa tuyến với cung hay hình tròn rời.')); // như AutoCAD
    const near = r < 1e-9;
    // Như AutoCAD: tâm cung bo nằm cùng phía với chỗ bấm của nét kia, không lấy vòng ôm trọn hình tròn. Còn nhiều chỗ thì lấy tâm (r = 0: giao điểm) gần trung điểm hai chỗ bấm nhất
    const side = (k: SA, x: Pt) => (k.k === 's' ? cross(sub(k.b, k.a), sub(x, k.a)) > 0 : dist(x, k.c) < k.r);
    const fair = (k: SA, e: End, c: Pt, w: Pt) => side(k, c) === side(k, w) && (k.k === 's' || dot(sub(e.t, k.c), sub(c, k.c)) > 0);
    const m = mid(qa, qb), gap = (f: Fit) => (A.v || B.v ? dist(f.c, m) : (p.k === 'a') === (q.k === 'a') ? dist(f.a.t, qa) + dist(f.b.t, qb) : p.k === 's' ? dist(f.a.t, qa) : dist(f.b.t, qb));
    const f = fits(p, q, r, qa, qb).filter(f => (near ? keeps(p, f.a, qa) && keeps(q, f.b, qb) : fair(p, f.a, f.c, qb) && fair(q, f.b, f.c, qa))).sort((x, y) => gap(x) - gap(y))[0]; if (!f) throw r ? small() : new OpError(tr('Hai đường không gặp nhau.'));
    if ((A.v || B.v) && ((p.k === 's' && !keeps(p, f.a)) || (q.k === 's' && !keeps(q, f.b)))) throw small(); // phần giữ lại không còn gì của cạnh: AutoCAD cũng từ chối
    const turn = (k: SA, e: End) => (k.k === 'a' ? Math.abs((trimTo(k, e) as ArcP).sw) - span(k) : 0); if (!near && (A.v || B.v) && Math.max(turn(p, f.a), turn(q, f.b)) > Math.PI) throw small(); // phải kéo dài cung hơn nửa vòng
    A.head = f.a.fwd; B.head = f.b.fwd; p = trimTo(p, f.a); q = trimTo(q, f.b); bulge = Math.tan(f.sw / 4); join = f.sw ? arcFromBulge(f.a.t, f.b.t, bulge) : null;
  }
  if (!A.v && !B.v) return { a: shapeOf(a, p), b: shapeOf(b, q), join };
  const chain = (x: Side, k: SA): Vtx[] => {
    const s: Vtx = { ...x.v?.[x.i], ...primAt(k, 0), b: k.k === 'a' ? Math.tan(k.sw / 4) : 0 }, t: Vtx = { ...primAt(k, 1), b: 0 }; if (!x.v) return [s, t];
    return x.head ? [...x.v.slice(0, x.i), s, t] : [s, { ...x.v[x.i + 1], ...primAt(k, 1) }, ...x.v.slice(x.i + 2)];
  };
  let va = chain(A, p), vb = chain(B, q); const e1 = join ? ends(join) : null, hit = (w: Pt) => (e1 ? e1.some(z => same(z, w)) : same(w, primAt(q, 0)) || same(w, primAt(q, 1)));
  if (!hit(va[va.length - 1])) va = reversed(va); const z = va[va.length - 1], to: Pt = e1 ? (same(e1[0], z) ? e1[1] : e1[0]) : z; if (dist(vb[0], to) > dist(vb[vb.length - 1], to)) vb = reversed(vb);
  if (join?.type === 'arc') { const g = prims(join)[0] as ArcP; bulge = Math.tan(g.sw / 4) * (same(primAt(g, 0), z) ? 1 : -1); }
  // Mỗi phần giữ bề rộng của nó (đoạn rời là 0), cung bo chuyển từ bên này sang bên kia, như AutoCAD
  return { a, b, join, poly: { type: 'poly', closed: false, v: join ? [...va.slice(0, -1), { x: z.x, y: z.y, b: bulge, ...wid(va[va.length - 2]?.w1, vb[0].w0 ?? 0) }, ...vb] : [...va.slice(0, -1), ...vb] } };
}
const ends = (e: Shape) => { const p = prims(e)[0]; return [primAt(p, 0), primAt(p, 1)]; };

/** Các đoạn thẳng cùng nằm trên một đường, hoặc các cung cùng đường tròn: gộp thành một hình, bỏ qua khoảng hở. */
export function bridge(es: Shape[]): Shape | null {
  if (es.length < 2) return null;
  if (es.every((e): e is LineS => e.type === 'line')) {
    // Lấy hướng theo đoạn dài nhất: đoạn ngắn có tọa độ làm tròn thì hướng lệch
    const k = es.reduce((m, e) => (dist(e.a, e.b) > dist(m.a, m.b) ? e : m)), g = dot(sub(k.b, k.a), sub(es[0].b, es[0].a)) < 0 ? -1 : 1, u = unit(mul(sub(k.b, k.a), g)), o = k.a, ps = es.flatMap(e => [e.a, e.b]), size = Math.max(...ps.map(p => dist(p, o)));
    if (ps.some(p => Math.abs(cross(u, sub(p, o))) > Math.max(2e-6, size * 1e-9))) return null;
    const s = ps.map(p => ({ p, s: dot(sub(p, o), u) })).sort((a, b) => a.s - b.s); return { ...es[0], a: s[0].p, b: s[s.length - 1].p };
  }
  if (es.every((e): e is ArcS => e.type === 'arc')) {
    const e = es[0], T = Math.max(1e-6, e.r * 1e-9); if (es.some(x => dist(x.c, e.c) > T || Math.abs(x.r - e.r) > T)) return null;
    // Nối ngược chiều kim đồng hồ từ cung được chọn đầu tiên tới đầu xa nhất, như AutoCAD
    const far = Math.max(...es.map(x => { const a = norm(x.a0 - e.a0); return (a > TAU - 1e-9 ? 0 : a) + sweep(x.a0, x.a1); }));
    return far > TAU - 1e-9 ? { type: 'circle', c: e.c, r: e.r } : { ...e, a1: norm(e.a0 + far) };
  }
  return null;
}

/** Đổi chiều dài đa tuyến hở ở đầu gần q; f nhận chiều dài cũ. */
export function lengthenPoly(e: PolyS, q: Pt, f: (l: number) => number, cut: (e: PolyS, u: number) => PolyS): PolyS {
  if (e.closed) throw new OpError(tr('Hình kín không đổi chiều dài được.'));
  const back = dist(q, e.v[0]) < dist(q, e.v[e.v.length - 1]), s: PolyS = back ? { ...e, v: reversed(e.v) } : e, ps = prims(s) as SA[], L = ps.map(p => (p.k === 's' ? dist(p.a, p.b) : p.r * Math.abs(p.sw))), sum = L.reduce((a, b) => a + b, 0), n = f(sum);
  if (!(n > 1e-9)) throw new OpError(tr('Chiều dài mới phải lớn hơn 0.'));
  let r: PolyS;
  if (n < sum) { let i = 0, left = n; while (i < L.length - 1 && left > L[i] + 1e-9) left -= L[i++]; r = cut(s, i + left / L[i]); }
  else {
    const i = ps.length - 1, p = ps[i], v = s.v.map(x => ({ ...x })), more = n - sum;
    if (p.k === 's') Object.assign(v[i + 1], add(p.b, mul(unit(sub(p.b, p.a)), more)));
    else { const w = (Math.abs(p.sw) + more / p.r) % TAU, g = Math.sign(p.sw); v[i].b = g * Math.tan(w / 4); Object.assign(v[i + 1], polar(p.c, p.r, p.a0 + g * w)); }
    r = { ...s, v };
  }
  return back ? { ...r, v: reversed(r.v) } : r;
}

/** Chỗ nối hai cung từ a (hướng t0) tới b (hướng t1), theo số đo AutoCAD: cong một phía thì ở đó hướng song song dây a-b, uốn chữ S thì tan nửa góc là trung bình nhân của hai đầu. */
function joint(a: Pt, t0: Pt, b: Pt, t1: Pt): Pt {
  const c = sub(b, a), A = Math.atan2(cross(c, t0), dot(c, t0)), B = Math.atan2(cross(c, t1), dot(c, t1)), w = A * B > 0 ? -2 * Math.sign(A) * Math.atan(Math.sqrt(Math.tan(Math.abs(A) / 2) * Math.tan(Math.abs(B) / 2))) : 0;
  const o = ang(c), u = polar(pt(0, 0), 1, o + (A + w) / 2), v = polar(pt(0, 0), 1, o + (w + B) / 2), k = cross(u, v), l = dist(a, b), s = Math.abs(k) > 1e-9 ? cross(c, v) / k : 0;
  if (s > l * 1e-3 && dist(add(a, mul(u, s)), b) > l * 1e-3) return add(a, mul(u, s));
  const e = add(t0, t1), q = 2 * (1 - dot(t0, t1)), h = dot(c, e), d = q < 1e-9 ? (h > 1e-9 ? dot(c, c) / (2 * h) : l / 2) : (-h + Math.sqrt(h * h + q * dot(c, c))) / q; return mid(add(a, mul(t0, d)), sub(b, mul(t1, d)));
}

/** PEDIT Fit: mỗi cạnh thành hai cung nối trơn, hướng ở đỉnh tính từ bốn cạnh quanh nó. */
export function fitArcs(e: PolyS): PolyS | null {
  const src = e.v.filter((x, i) => !i || !same(x, e.v[i - 1])); if (e.closed && src.length > 1 && same(src[0], src[src.length - 1])) src.pop();
  const n = src.length; if (n < 3) return null;
  // Theo số đo AutoCAD: hướng ở đỉnh là tổng hai cạnh kề, mỗi cạnh nhân chiều dài cạnh kia và sin góc gãy ở đỉnh bên kia (đầu hở: 1)
  const at = (i: number) => src[(i + n) % n], open = (i: number) => !e.closed && (i <= 0 || i >= n - 1), way = (i: number) => unit(sub(at(i + 1), at(i)));
  const bend = (i: number) => (open(i) ? 1 : Math.abs(cross(way(i - 1), way(i)))), sum = (i: number, k: number, l: number) => add(mul(way(i - 1), k * dist(at(i), at(i + 1))), mul(way(i), l * dist(at(i - 1), at(i))));
  const aim = (i: number, k = 1, l = 1): Pt => { const t = sum(i, k, l); return Math.hypot(t.x, t.y) > 1e-9 ? unit(t) : k === 1 && l === 1 ? unit(perp(way(i - 1))) : pt(0, 0); }; // (0, 0): hai đỉnh bên đều thẳng hàng, không có hướng
  const T: Pt[] = src.map((_, i) => (open(i) ? pt(0, 0) : aim(i, bend(i + 1), bend(i - 1))));
  const flip = (t: Pt, c: Pt) => { const u = unit(c); return sub(mul(u, 2 * dot(t, u)), t); }; // hướng đầu kia khi cả cạnh là một cung của đường tròn qua ba đỉnh
  if (!e.closed) { T[0] = flip(aim(1), sub(src[1], src[0])); T[n - 1] = flip(aim(n - 2), sub(src[n - 1], src[n - 2])); }
  const turn = (t: Pt, c: Pt) => Math.tan(Math.atan2(cross(t, c), dot(t, c)) / 2), v: Vtx[] = [];
  for (let i = 0; i < (e.closed ? n : n - 1); i++) {
    const a = src[i], j = (i + 1) % n, b = src[j], t0 = T[i], t1 = T[j], c = unit(sub(b, a)), none = (t: Pt) => !t.x && !t.y;
    if (none(t0) || none(t1) || Math.max(Math.abs(cross(t0, c)), Math.abs(cross(t1, c))) < 1e-7) { v.push({ x: a.x, y: a.y, b: 0, ...widAt(a) }); continue; } // vẫn là cạnh thẳng
    const m = joint(a, t0, b, t1);
    const b0 = turn(t0, sub(m, a)), b1 = turn(sub(b, m), t1), len = (p: Pt, q: Pt, k: number) => dist(p, q) * (Math.abs(k) < 1e-9 ? 1 : (Math.atan(k) * (1 + k * k)) / k), l = len(a, m, b0), f = l / (l + len(m, b, b1)); // bề rộng đổi đều theo chiều dài cung
    v.push({ x: a.x, y: a.y, b: b0, ...widAt(a, 0, f) }, { ...m, b: b1, ...widAt(a, f, 1) });
  }
  if (!e.closed) { const z = src[n - 1]; v.push({ x: z.x, y: z.y, b: 0 }); }
  return { ...e, v };
}
