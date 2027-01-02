/** Ghép vùng kín: hợp, giao, trừ. */
import { Box, Pt, add, ang, TAU, boxOf, bulgePrim, cross, dist, dot, ellAt, inBox, intersect, len, mul, norm, overlap, perp, primAt, primTangent, pt, same, sub, unit } from './geom';
import { EllipseS, PolyS, Shape, Vtx, area, isClosed, prims } from './entities';
import { crosses } from './offset';
import { flatten, inside, most, twins } from './hatch';
import { buildRegions, loopsAt, pbox, regionAt } from './region';

export const closedPoly = (v: Vtx[]): PolyS => ({ type: 'poly', closed: true, v });
/** Các elip gốc mà vùng ghép từ những hình này cần nhớ. */
export const regOf = (es: Shape[]): EllipseS[] => es.flatMap(e => (e.type === 'ellipse' && !e.lift?.s ? [{ type: 'ellipse' as const, c: e.c, mj: e.mj, ratio: e.ratio, a0: 0, a1: TAU }] : e.type === 'poly' ? e.reg ?? [] : []));
export type BoolOp = 'or' | 'and' | 'not' | 'xor';
const KEEP: Record<BoolOp, (a: boolean, b: boolean) => boolean> = { or: (a, b) => a || b, and: (a, b) => a && b, not: (a, b) => a && !b, xor: (a, b) => a !== b };
/** Điểm chắc chắn nằm trong mặt f, bên trái một cạnh của nó. */
function innerPoint(rs: ReturnType<typeof buildRegions>, f: { v: Vtx[]; flat: Pt[] }): Pt | null {
  const es = f.flat.map((a, i) => ({ a, b: f.flat[(i + 1) % f.flat.length] })).sort((x, y) => dist(y.a, y.b) - dist(x.a, x.b)).slice(0, 12);
  for (const k of [0.1, 1e-2, 1e-3, 1e-4]) for (const { a, b } of es) {
    const q = add(mul(add(a, b), 0.5), mul(perp(sub(b, a)), k));
    if (regionAt(rs, q)?.[0] === f.v) return q;
  }
  return null;
}
/** Elip, spline thành đa tuyến gồm nhiều cung nhỏ nối nhau, mỗi cung đi qua ba điểm của đường gốc. Hình khác trả nguyên. */
export function arced(e: Shape): Shape {
  if (e.type !== 'ellipse' && e.type !== 'spline') return e; const ps = prims(e), closed = isClosed(e), v: Vtx[] = [], n = Math.max(8, Math.ceil(96 / ps.length)); let end = primAt(ps[0], 0);
  for (const p of ps) for (let i = 0; i < n; i++) { const a = primAt(p, i / n), m = primAt(p, (i + 0.5) / n), b = primAt(p, (i + 1) / n), u = sub(m, a), w = sub(b, m); end = b; if (dist(a, b) < 1e-9) continue; v.push({ x: a.x, y: a.y, b: Math.tan(Math.atan2(cross(u, w), dot(u, w)) / 2) }); }
  if (!closed) v.push({ x: end.x, y: end.y, b: 0 }); return { type: 'poly', closed, v };
}
/** Ngược lại với arced: tìm trong đa tuyến những dãy cung nhỏ vốn là elip và trả về các đoạn elip [vị trí đỉnh đầu, số đoạn, hình]. Cung tròn và đường cong khác để nguyên. */
export function ellipsesIn(e: PolyS): [number, number, EllipseS][] {
  const v = e.v, N = v.length, n = e.closed ? N : N - 1, P = (i: number) => v[((i % N) + N) % N], out: [number, number, EllipseS][] = [], used = new Set<number>();
  const par = (el: EllipseS, p: Pt) => { const q = sub(p, el.c), u = unit(el.mj); return Math.atan2(dot(q, perp(u)) / el.ratio, dot(q, u)); }, on = (el: EllipseS, p: Pt) => dist(p, ellAt(el, par(el, p))) < 2e-4 * len(el.mj);
  const tiny = (i: number) => dist(P(i), P(i + 1)) < 1e-7; // mẩu thừa do làm tròn ở chỗ khép kín
  for (const el of e.reg ?? []) {
    const ok = Array.from({ length: n }, (_, i) => !used.has(i) && on(el, P(i)) && on(el, P(i + 1)) && (tiny(i) || (P(i).b !== 0 && on(el, primAt(bulgePrim(P(i), P(i + 1), P(i).b), 0.5)))));
    const all = e.closed && ok.every(x => x);
    for (let i = 0; i < n; i++) {
      if (!ok[i] || used.has(i) || (!all && (i || e.closed) && ok[(i - 1 + n) % n] && !(i === 0 && !e.closed))) continue;
      let m = 1; while (m < n && (e.closed || i + m < n) && ok[(i + m) % n]) m++;
      const lead = Array.from({ length: m }, (_, k) => i + k).find(k => !tiny(k)); if (lead === undefined) continue;
      for (let k = 0; k < m; k++) used.add((i + k) % n);
      const a = norm(par(el, P(i))), b = norm(par(el, P(i + m))), g = P(lead).b > 0;
      out.push([i, m, { type: 'ellipse', c: el.c, mj: el.mj, ratio: el.ratio, a0: all ? 0 : g ? a : b, a1: all ? TAU : g ? b : a }]);
    }
  }
  if (n < 8) return out;
  const bent = (i: number) => (e.closed || (i >= 0 && i < n)) && P(i).b !== 0 && !used.has(((i % N) + N) % N);
  // Các điểm cách đều theo tham số của elip thì hiệu bậc hai luôn tỉ lệ với khoảng cách tới tâm
  const rate = (i: number) => { const g = sub(P(i + 1), P(i)), k = sub(sub(add(P(i + 2), P(i)), mul(P(i + 1), 2)), sub(add(P(i + 1), P(i - 1)), mul(P(i), 2))), q = dot(k, g) / dot(g, g); return { q, off: dist(k, mul(g, q)) / len(g) }; };
  for (let s = 0; s < n; s++) {
    if (![0, 1, 2].every(k => bent(s + k))) continue;
    const r0 = rate(s + 1), same = (i: number) => { const r = rate(i); return r.off < 1e-7 && Math.abs(r.q - r0.q) < 1e-7; };
    if (!(r0.q < -1e-6 && r0.q > -5.5e-3) || r0.off > 1e-7) continue;
    let i = s, m = 3; while (m < n && bent(i + m) && same(i + m - 1)) m++;
    if (e.closed && s === 0) while (m < n && bent(i - 1) && same(i)) { i--; m++; }
    if (m < 4) continue;
    const step = Math.acos(1 + r0.q / 2), mk = 1 + (m >> 1), D = sub(add(P(i + mk + 1), P(i + mk - 1)), mul(P(i + mk), 2)), c = sub(P(i + mk), mul(D, 1 / r0.q)), A = sub(P(i), c), t1 = step * mk, B = mul(sub(sub(P(i + mk), c), mul(A, Math.cos(t1))), 1 / Math.sin(t1));
    if (Math.abs(Math.sin(t1)) < 1e-3) continue;
    const tau = Math.atan2(2 * dot(A, B), dot(A, A) - dot(B, B)) / 2, at = (t: number) => add(mul(A, Math.cos(t)), mul(B, Math.sin(t))), mj = at(tau), mn = at(tau + Math.PI / 2), ratio = len(mn) / len(mj);
    if (!(ratio > 1e-6 && ratio < 1 - 1e-6)) continue;
    const g = cross(mj, mn) > 0 ? 1 : -1, u = unit(mj), w = perp(u), par = (p: Pt) => { const q = sub(p, c); return Math.atan2(dot(q, w) / ratio, dot(q, u)); }, near = (p: Pt) => { const q = ellAt({ c, mj, ratio }, par(p)); return dist(p, q) < 1e-3 * len(mj); };
    // Hai đầu có thể là mẩu cung bị cắt dở
    if (m < n && bent(i - 1) && near(P(i - 1)) && dist(P(i - 1), P(i)) < 1.05 * dist(P(i), P(i + 1))) { i--; m++; }
    if (m < n && bent(i + m) && near(P(i + m + 1)) && dist(P(i + m), P(i + m + 1)) < 1.05 * dist(P(i + m - 1), P(i + m))) m++;
    const full = m === n && e.closed && Math.abs(m * step - TAU) < 1e-3, a = norm(par(P(i))), b = norm(par(P(i + m)));
    for (let k = 0; k < m; k++) used.add((((i + k) % N) + N) % N);
    out.push([((i % N) + N) % N, m, { type: 'ellipse', c, mj, ratio, a0: full ? 0 : g > 0 ? a : b, a1: full ? TAU : g > 0 ? b : a }]);
  }
  return out;
}
const turns = (v: Pt[], q: Pt) => v.reduce((n, a, i) => { const b = v[(i + 1) % v.length]; return a.y > q.y === b.y > q.y || q.x >= ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x ? n : n + (b.y > a.y ? 1 : -1); }, 0);
const nets = new WeakMap<Shape, number | null>();
/** Diện tích như lệnh AREA của AutoCAD: đa tuyến tự cắt thì cộng các phần mà nó đi vòng quanh, phần chồng lên nhau tính một lần. */
export function netArea(e: Shape): number | null {
  let r = nets.get(e); if (r !== undefined) return r; r = area(e);
  if (r !== null && e.type === 'poly' && (e.v.length > 3 || e.v.some(p => p.b)) && e.v.length <= 5000) {
    const v = e.v.map((p, i) => (!e.closed && i === e.v.length - 1 ? { ...p, b: 0 } : p)), b = v.reduce((m, p) => Math.max(m, dist(p, v[0])), 1);
    if (crosses(closedPoly(v), 1e-9 * b)) {
      const rs = buildRegions(prims(closedPoly(v))), flat = flatten(v); let s = 0;
      for (const f of rs) if (f.area > 0) { const q = innerPoint(rs, f); if (q && turns(flat, q)) loopsAt(rs, q)!.forEach((l, i) => { const w = area(closedPoly(l.v)) ?? 0; s += i ? -w : w; }); }
      r = s;
    }
  }
  nets.set(e, r); return r;
}
/** Diện tích phần nằm trong một số lẻ các vòng. Các vòng cắt hay chạm nhau được dò mặt, nhóm còn lại chỉ xét lồng nhau. */
export function oddArea(loops: Vtx[][]): number {
  { const t = twins(loops), off = new Set<number>(); t.forEach((k, i) => { if (k >= 0 && !off.has(k)) off.add(k).add(i); }); if (off.size) loops = loops.filter((_, i) => !off.has(i)); } // hai vòng trùng khít thì triệt tiêu nhau
  const L = loops.map(v => { const f = flatten(v), ps = prims(closedPoly(v)); return { v, f, ps, bs: ps.map(pbox), box: boxOf(f) }; }).filter(l => l.v.length > 1), n = L.length, top = L.map((_, i) => i), root = (i: number): number => { while (top[i] !== i) i = top[i] = top[top[i]]; return i; };
  const ord = L.map((_, i) => i).sort((a, b) => L[a].box.x0 - L[b].box.x0), near: number[][] = L.map(() => []);
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n && L[ord[b]].box.x0 <= L[ord[a]].box.x1; b++) {
    const i = ord[a], j = ord[b], p = L[i], q = L[j]; if (!overlap(p.box, q.box)) continue; near[i].push(j); near[j].push(i); if (root(i) === root(j)) continue;
    const ks = q.ps.filter((_, k) => overlap(q.bs[k], p.box)); if (p.ps.some((s, k) => overlap(p.bs[k], q.box) && ks.some(t => intersect(s, t).length))) top[root(i)] = root(j);
  }
  const groups = new Map<number, number[]>(); L.forEach((_, i) => { const r = root(i), g = groups.get(r); if (g) g.push(i); else groups.set(r, [i]); });
  let sum = 0;
  for (const [r, g] of groups) {
    const out = near[g[0]].filter(j => root(j) !== r && most(L[g[0]].f, q => inside([L[j].f], q))).length % 2; let s = 0;
    if (g.length === 1) s = area(closedPoly(L[g[0]].v)) ?? 0;
    else {
      const rs = buildRegions(g.flatMap(i => L[i].ps));
      // Xếp vòng và mặt theo cột để mỗi điểm chỉ phải xét vài hình ở gần
      const X = g.map(i => L[i].box), x0 = Math.min(...X.map(b => b.x0)), w = (Math.max(...X.map(b => b.x1)) - x0) / Math.min(512, g.length) || 1, col = (x: number) => Math.floor((x - x0) / w), put = <T>(m: Map<number, T[]>, b: Box, v: T) => { for (let k = col(b.x0 - 1e-6); k <= col(b.x1 + 1e-6); k++) { const c = m.get(k); if (c) c.push(v); else m.set(k, [v]); } };
      const cl = new Map<number, number[]>(), cf = new Map<number, (typeof rs)[number][]>(); g.forEach(i => put(cl, L[i].box, i)); rs.forEach(f => put(cf, f.box, f));
      for (const f of rs) if (f.area > 0) { const at = new Set<(typeof rs)[number]>(); for (let k = col(f.box.x0 - 1e-6); k <= col(f.box.x1 + 1e-6); k++) cf.get(k)?.forEach(x => { if (overlap(x.box, f.box)) at.add(x); }); const rn = [...at], q = innerPoint(rn, f); if (q && (cl.get(col(q.x)) ?? []).filter(i => inBox(L[i].box, q) && inside([L[i].f], q)).length % 2) loopsAt(rn, q)!.forEach((l, i) => { const w = area(closedPoly(l.v)) ?? 0; s += i ? -w : w; }); }
    }
    sum += out ? -s : s;
  }
  return Math.abs(sum);
}
/** Ghép hai nhóm vòng kín (mỗi nhóm tính chẵn lẻ, nên vòng nằm trong là lỗ). Trả về vòng ngoài đi ngược chiều kim đồng hồ, lỗ đi xuôi chiều. */
export function combine(A: Vtx[][][], B: Vtx[][][], op: BoolOp): Vtx[][] {
  const flat = (g: Vtx[][][]) => g.map(ls => ls.map(v => flatten(v))), fa = flat(A), fb = flat(B), rs = buildRegions([...A, ...B].flat().flatMap(v => prims(closedPoly(v))));
  // Cạnh chung của hai mặt cùng được giữ đi ngược chiều nhau nên triệt tiêu, phần còn lại là biên
  const nodes: Pt[] = [], grid = new Map<string, number>(), T = 1e-5;
  const node = (q: Pt) => {
    const X = Math.round(q.x / T), Y = Math.round(q.y / T);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const k = grid.get(`${X + i},${Y + j}`); if (k !== undefined) return k; }
    grid.set(`${X},${Y}`, nodes.length); nodes.push(pt(q.x, q.y));
    return nodes.length - 1;
  };
  let es: { a: number; b: number; k: number }[] = [];
  const by = new Map<string, number[]>();
  for (const f of rs) if (f.area > 0) {
    const q = innerPoint(rs, f);
    if (!q || !KEEP[op](fa.some(l => inside(l, q)), fb.some(l => inside(l, q)))) continue;
    for (const v of regionAt(rs, q)!) v.forEach((p, i) => {
      const a = node(p), b = node(v[(i + 1) % v.length]);
      if (a === b) return;
      const opp = by.get(`${b},${a}`), at = opp?.findIndex(j => Math.abs(es[j].k + p.b) < 1e-5) ?? -1;
      if (at >= 0) { es[opp![at]].a = -1; opp!.splice(at, 1); return; }
      const key = `${a},${b}`; by.set(key, [...(by.get(key) ?? []), es.length]); es.push({ a, b, k: p.b });
    });
  }
  es = es.filter(e => e.a >= 0);
  const out = new Map<number, number[]>(), used = new Uint8Array(es.length), prim = (i: number) => bulgePrim(nodes[es[i].a], nodes[es[i].b], es[i].k), loops: Vtx[][] = [];
  es.forEach((e, i) => out.set(e.a, [...(out.get(e.a) ?? []), i]));
  for (let s = 0; s < es.length; s++) {
    if (used[s]) continue;
    const v: Vtx[] = [];
    let i = s;
    for (;;) {
      used[i] = 1; v.push({ ...nodes[es[i].a], b: es[i].k });
      if (es[i].b === es[s].a) break;
      const back = ang(mul(primTangent(prim(i), 1), -1)), next = (out.get(es[i].b) ?? []).filter(j => !used[j]).sort((x, y) => norm(back - ang(primTangent(prim(x), 0))) - norm(back - ang(primTangent(prim(y), 0))));
      if (!next.length) break;
      i = next[0];
    }
    if (v.length > 1) loops.push(tidy(v));
  }
  return loops;
}
/** Bỏ đỉnh thừa giữa hai đoạn thẳng hàng hoặc hai cung cùng tâm. */
function tidy(v: Vtx[]): Vtx[] {
  v = v.map(p => ({ ...p }));
  for (let i = 0; i < v.length && v.length > 2;) {
    const n = v.length, a = v[(i - 1 + n) % n], b = v[i], c = v[(i + 1) % n], p = bulgePrim(a, b, a.b), q = bulgePrim(b, c, b.b);
    if (p.k === 's' && q.k === 's') { const u = sub(b, a), w = sub(c, b); if (Math.abs(cross(u, w)) <= 1e-9 * dist(a, b) * dist(b, c) + 1e-12 && dot(u, w) > 0) { v.splice(i, 1); i = Math.max(0, i - 1); continue; } }
    else if (p.k === 'a' && q.k === 'a' && same(p.c, q.c, 1e-5) && Math.abs(p.r - q.r) < 1e-5 && p.sw * q.sw > 0 && Math.abs(p.sw + q.sw) < 6.2) { a.b = Math.tan((p.sw + q.sw) / 4); v.splice(i, 1); i = Math.max(0, i - 1); continue; }
    i++;
  }
  return v;
}
