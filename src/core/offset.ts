/** Hình song song đủ các trường hợp như AutoCAD: rãnh hẹp tự khép lại, chỗ thắt tách thành nhiều hình. */
import { ArcP, Box, Prim, Pt, TAU, add, ang, cross, dist, intersect, mul, norm, overlap, perp, primAt, primNearest, primTangent, same, sub, unit } from './geom';
import { PolyS, Shape, Vtx, curveLen, isClosed, prims } from './entities';
import { fitSpline } from './spline';
import { tr } from './lang';
import { levelOf } from './lift';
import { OpError, meet, offset } from './ops';

type Seg = Extract<Prim, { k: 's' | 'a' }>;
type W = { w0?: number; w1?: number };
/** Một đoạn của đường song song thô, chưa cắt bỏ chỗ chồng lên nhau. */
interface Raw { p: Seg; w: W; /** Số thứ tự đoạn gốc. */ of?: number }
interface Piece { id: number; t0: number; t1: number; a: Pt; b: Pt }

const boxP = (p: Seg): Box => { const r = p.k === 'a' ? p.r : 0, xs = p.k === 'a' ? [p.c.x - r, p.c.x + r] : [p.a.x, p.b.x], ys = p.k === 'a' ? [p.c.y - r, p.c.y + r] : [p.a.y, p.b.y]; return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }; };
/** Duyệt mọi cặp đoạn có khung bao chạm nhau. */
function pairs(ps: Seg[], tol: number, f: (i: number, j: number) => boolean | void): boolean {
  const l = ps.map((p, i) => ({ i, b: boxP(p) })).sort((a, b) => a.b.x0 - b.b.x0);
  for (let m = 0; m < l.length; m++) for (let n = m + 1; n < l.length && l[n].b.x0 <= l[m].b.x1 + tol; n++) if (overlap(l[m].b, l[n].b, tol) && f(Math.min(l[m].i, l[n].i), Math.max(l[m].i, l[n].i))) return true;
  return false;
}
/** Đa tuyến có tự cắt hay tự chồng lên mình ở chỗ không phải đỉnh chung không. apart: chỉ xét các cạnh không kề nhau. */
export function crosses(e: PolyS, tol: number, apart = false): boolean {
  const ps = (prims(e) as Seg[]).filter(p => p.k === 'a' || dist(p.a, p.b) > tol), n = ps.length;
  return pairs(ps, tol, (i, j) => {
    const ends = [primAt(ps[i], 0), primAt(ps[i], 1)], ends2 = [primAt(ps[j], 0), primAt(ps[j], 1)], near = j === i + 1 || (e.closed && !i && j === n - 1); if (near && apart) return false;
    const shared = near ? ends.filter(p => ends2.some(q => dist(p, q) <= tol)) : [], free = (q: Pt) => !shared.some(p => dist(p, q) <= 10 * tol);
    return intersect(ps[i], ps[j]).some(free) || ends.some(q => free(q) && primNearest(ps[j], q).d <= tol) || ends2.some(q => free(q) && primNearest(ps[i], q).d <= tol);
  });
}
const inside = (q: Pt, v: Pt[], tol: number): boolean => {
  let r = false;
  for (let i = 0, j = v.length - 1; i < v.length; j = i++) { if (dist(v[i], v[j]) > 0 && primNearest({ k: 's', a: v[i], b: v[j] }, q).d <= tol) return false; if (v[i].y > q.y !== v[j].y > q.y && q.x < ((v[j].x - v[i].x) * (q.y - v[i].y)) / (v[j].y - v[i].y) + v[i].x) r = !r; }
  return r;
};
const tooFar = () => new OpError(tr('Khoảng cách quá lớn so với hình.'));

/**
 * Cắt đường thô tại mọi chỗ nó tự gặp nó, bỏ các khúc không hợp lệ rồi nối lại.
 * bad: điểm q của đoạn thô id nằm quá gần hình gốc. rim: vòng tròn quanh hai đầu hở của hình gốc, đường thô ra khỏi đó mới hợp lệ.
 */
function untangle(raw: Raw[], closed: boolean, tol: number, bad: (q: Pt, id: number) => boolean, rim: Seg[] = []): { ids: Piece[]; closed: boolean }[] {
  const ps = raw.map(r => r.p), cuts = ps.map(() => [0, 1]), L = ps.map(p => (p.k === 's' ? dist(p.a, p.b) : p.r * Math.abs(p.sw)));
  const mark = (i: number, q: Pt) => { const h = primNearest(ps[i], q); if (h.d <= tol) cuts[i].push(h.s); };
  pairs(ps, tol, (i, j) => { for (const q of [...intersect(ps[i], ps[j]), ...[ps[i], ps[j]].flatMap(p => [primAt(p, 0), primAt(p, 1)])]) { mark(i, q); mark(j, q); } });
  ps.forEach((p, i) => { for (const c of rim) for (const q of intersect(p, c)) mark(i, q); });
  let l: (Piece & { m: Pt })[] = [];
  ps.forEach((p, id) => {
    const c = cuts[id].sort((a, b) => a - b); let t0 = 0;
    for (const t1 of c) { if ((t1 - t0) * L[id] <= tol) continue; const m = primAt(p, (t0 + t1) / 2); if (!bad(m, id)) l.push({ id, t0, t1, a: primAt(p, t0), b: primAt(p, t1), m }); t0 = t1; }
  });
  // Hai khúc trùng nhau: cùng chiều thì giữ một, ngược chiều thì khe đã khép kín nên bỏ cả hai
  const gone = new Set<Piece>(), t4 = 4 * tol;
  l.forEach((x, i) => { for (let k = i + 1; k < l.length && !gone.has(x); k++) { const y = l[k]; if (gone.has(y) || dist(x.m, y.m) > t4) continue; if (dist(x.a, y.a) <= t4 && dist(x.b, y.b) <= t4) gone.add(y); else if (dist(x.a, y.b) <= t4 && dist(x.b, y.a) <= t4) { gone.add(x); gone.add(y); } } });
  l = l.filter(x => !gone.has(x));
  const left = new Set(l), out: { ids: Piece[]; closed: boolean }[] = [];
  const next = (x: Piece, back = false) => { let r: (typeof l)[number] | undefined; for (const y of left) if (dist(back ? y.b : y.a, back ? x.a : x.b) <= t4 && (!r || Math.abs(y.id - x.id) < Math.abs(r.id - x.id))) r = y; return r; };
  for (const first of l) {
    if (!left.delete(first)) continue;
    const run: Piece[] = [first]; let shut = false;
    for (;;) { const x = run[run.length - 1]; if (run.length > 1 || closed) { if (dist(x.b, run[0].a) <= t4) { shut = true; break; } } const y = next(x); if (!y) break; left.delete(y); run.push(y); }
    if (!shut) for (let y = next(run[0], true); y; y = next(run[0], true)) { left.delete(y); run.unshift(y); }
    // Các khúc liền nhau của cùng một đoạn gộp lại
    const m: Piece[] = []; for (const x of run) { const z = m[m.length - 1]; if (z && z.id === x.id && Math.abs(z.t1 - x.t0) * L[x.id] <= t4) m[m.length - 1] = { ...z, t1: x.t1, b: x.b }; else m.push(x); }
    const z = m[m.length - 1]; if (shut && m.length > 1 && z.id === m[0].id && Math.abs(z.t1 - m[0].t0) * L[z.id] <= t4) { m[0] = { ...m[0], t0: z.t0, a: z.a }; m.pop(); }
    out.push({ ids: m, closed: shut });
  }
  return out;
}

/** Hai cạnh kề cắt nhau ngay trước góc tạo một vòng thừa: bỏ vòng đó, góc dời về chỗ cắt. Không có vòng nào thì trả về null. */
function trimCorners(e: PolyS, tol: number): PolyS | null {
  const ps = prims(e) as Seg[], n = ps.length, cut = ps.map(() => [0, 1]); let any = false;
  for (let i = 0; i < (e.closed ? n : n - 1); i++) {
    const j = (i + 1) % n, o = primAt(ps[i], 1), x = intersect(ps[i], ps[j]).filter(q => dist(q, o) > 10 * tol).sort((a, b) => dist(a, o) - dist(b, o))[0]; if (!x) continue;
    cut[i][1] = primNearest(ps[i], x).s; cut[j][0] = primNearest(ps[j], x).s; any = true;
  }
  if (!any || cut.some(([a, b]) => b - a < 1e-6)) return null;
  const v = ps.map((p, i): Vtx => ({ ...e.v[i], ...primAt(p, cut[i][0]), b: p.k === 'a' ? Math.tan((p.sw * (cut[i][1] - cut[i][0])) / 4) : 0 })); if (!e.closed) v.push({ ...e.v[n], ...primAt(ps[n - 1], cut[n - 1][1]) });
  return { ...e, v };
}

function polyOffsets(e: PolyS, d: number): Shape[] {
  const src: Raw[] = (prims(e) as Seg[]).map((p, i) => ({ p, w: { w0: e.v[i].w0, w1: e.v[i].w1 } })).filter(({ p }) => p.k === 'a' || dist(p.a, p.b) > 1e-9), n = src.length, D = Math.abs(d);
  const far = Math.max(...e.v.map(v => Math.max(Math.abs(v.x), Math.abs(v.y)))), tol = Math.max(1e-9, D * 1e-7, far * 1e-11);
  let one: PolyS | null = null; try { one = offset(e, d) as PolyS; } catch (x) { if (!(x instanceof OpError)) throw x; }
  // Cung co quá tâm có khi không tự cắt nhưng lại chạy sát nét gốc: phải xét cả khoảng cách
  const close = (l: PolyS) => prims(l).some(p => { for (let i = 1; i < 16; i++) { const q = primAt(p, i / 16); if (src.some(x => { const b = boxP(x.p); return q.x > b.x0 - D && q.x < b.x1 + D && q.y > b.y0 - D && q.y < b.y1 + D && primNearest(x.p, q).d < D * (1 - 1e-5) - 10 * tol; })) return true; } return false; });
  if (one && (crosses(e, tol, true) || (!crosses(one, tol) && !close(one)))) return [one];
  // r âm: cung đã co qua tâm, giữ lại để đường thô liền mạch, phép lọc sau đó tự bỏ
  const off = src.map(({ p }) => { if (p.k === 's') { const v = mul(perp(unit(sub(p.b, p.a))), d); return { k: 's' as const, a: add(p.a, v), b: add(p.b, v) }; } const r = p.r - Math.sign(p.sw) * d; return r >= 0 ? { ...p, r } : { ...p, r: -r, a0: p.a0 + Math.PI }; });
  const dead = off.map((p, i) => p.k === 'a' && ((src[i].p as ArcP).r - Math.sign((src[i].p as ArcP).sw) * d) <= tol), head: Pt[] = off.map(p => primAt(p, 0)), tail = off.map(p => primAt(p, 1));
  /** Các điểm trên p kéo dài từ s tới t, đi đường ngắn. */
  const along = (p: Seg, s: Pt, t: Pt): Pt[] => { if (p.k === 's') return [s, t]; const a0 = ang(sub(s, p.c)), w = norm(ang(sub(t, p.c)) - a0), sw = w > Math.PI ? w - TAU : w; return Array.from({ length: 17 }, (_, i) => primAt({ ...p, a0, sw }, i / 16)); };
  const joins: (Raw | null)[] = off.map(() => null), spikes: { i: number; j: number; v: Pt[] }[] = [];
  for (let i = 0; i < (e.closed ? n : n - 1); i++) {
    const j = (i + 1) % n, a = tail[i], b = head[j], o = primAt(src[i].p, 1); if (dist(a, b) <= tol) continue;
    const turn = cross(primTangent(src[i].p, 1), primTangent(src[j].p, 0)) * d; if (turn > 0) continue; // góc lõm: hai đoạn tự cắt nhau
    const alive = !dead[i] && !dead[j], x = alive ? meet(off[i], off[j]) : undefined;
    if (x) { if (!intersect(off[i], off[j]).length) spikes.push({ i, j, v: [o, ...along(off[i], a, x), ...along(off[j], x, b)] }); tail[i] = x; head[j] = x; } else { const a0 = ang(sub(a, o)); joins[i] = { p: { k: 'a', c: o, r: D, a0, sw: d > 0 ? -norm(a0 - ang(sub(b, o))) : norm(ang(sub(b, o)) - a0) }, w: { w0: src[i].w.w1, w1: src[i].w.w1 } }; }
  }
  const raw: Raw[] = [];
  off.forEach((p, i) => {
    const s = head[i], t = tail[i], w = src[i].w;
    if (p.k === 's') { if (dist(s, t) > tol) raw.push({ p: { k: 's', a: s, b: t }, w, of: i }); }
    else if (p.r > tol) { const g = Math.sign(p.sw), a0 = ang(sub(s, p.c)), grown = !same(s, primAt(p, 0), tol) || !same(t, primAt(p, 1), tol); raw.push({ p: grown ? { ...p, a0, sw: g * (norm((ang(sub(t, p.c)) - a0) * g) || TAU) } : p, w, of: i }); }
    if (joins[i]) raw.push(joins[i]!);
  });
  const base = src.map(x => ({ p: x.p, b: boxP(x.p) })), slack = Math.max(10 * tol, D * 1e-6);
  const bad = (q: Pt, id: number) => base.some(({ p, b }) => q.x > b.x0 - D && q.x < b.x1 + D && q.y > b.y0 - D && q.y < b.y1 + D && primNearest(p, q).d < D - slack) || spikes.some(({ i, j, v }) => raw[id].of !== i && raw[id].of !== j && inside(q, v, slack));
  const rim = e.closed ? [] : [primAt(src[0].p, 0), primAt(src[n - 1].p, 1)].map((c): Seg => ({ k: 'a', c, r: D, a0: 0, sw: TAU }));
  const runs = untangle(raw, e.closed, tol, bad, rim); if (!runs.length || (e.closed && runs.some(r => !r.closed))) {
    if (crosses(e, tol, true)) return [offset(e, d, true)];
    const t = trimCorners(e, tol); if (t) return polyOffsets(t, d); throw tooFar();
  }
  return runs.map(({ ids, closed }): PolyS => {
    const v: Vtx[] = ids.map(x => { const { p, w } = raw[x.id], a = w.w0 ?? 0, b = w.w1 ?? 0, at = (t: number) => a + (b - a) * t, w0 = at(x.t0), w1 = at(x.t1); return { ...x.a, b: p.k === 'a' ? Math.tan((p.sw * (x.t1 - x.t0)) / 4) : 0, ...(w0 > 0 && { w0 }), ...(w1 > 0 && { w1 }) }; });
    if (!closed) v.push({ ...ids[ids.length - 1].b, b: 0 });
    return { type: 'poly', closed, v };
  });
}

/** Elip và spline khi khoảng cách vượt bán kính cong: lấy điểm, cắt bỏ phần đuôi én rồi dựng lại từng khúc. */
function curveOffsets(e: Shape, d: number): Shape[] {
  try { return [offset(e, d)]; } catch (x) { if (!(x instanceof OpError)) throw x; }
  const bs = prims(e), N = Math.max(12, Math.ceil(720 / bs.length)), P: Pt[] = [], D = Math.abs(d), shut = isClosed(e);
  bs.forEach((b, i) => { for (let j = i ? 1 : 0; j <= N; j++) P.push(add(primAt(b, j / N), mul(perp(primTangent(b, j / N)), d))); }); if (shut) P[P.length - 1] = P[0];
  const raw: Raw[] = []; for (let i = 1; i < P.length; i++) if (dist(P[i - 1], P[i]) > 1e-12) raw.push({ p: { k: 's', a: P[i - 1], b: P[i] }, w: {} });
  const step = Math.max(...raw.map(r => dist((r.p as { a: Pt }).a, (r.p as { b: Pt }).b))), tol = Math.max(1e-9, D * 1e-7), slack = Math.max(D * 1e-5, step * step / D);
  const out: Shape[] = [];
  for (const r of untangle(raw, shut, tol, q => bs.some(b => primNearest(b, q).d < D - slack))) {
    // Khúc cong mới bắt đầu ở mỗi chỗ gãy, nơi hai nhánh của đường thô cắt nhau
    const l = r.ids, brk = l.map((x, i) => i && x.id !== (l[i - 1].id + 1) % raw.length ? i : -1).filter(i => i > 0), wrap = r.closed && (l[0].id !== (l[l.length - 1].id + 1) % raw.length);
    let parts = [0, ...brk].map((s, i, a) => l.slice(s, a[i + 1] ?? l.length)); if (r.closed && !wrap && parts.length > 1) parts = [[...parts.pop()!, ...parts[0]], ...parts.slice(1)];
    for (const q of parts) { const v = [q[0].a, ...q.map(x => x.b)]; if (v.length < 4) continue; const k = Math.max(1, Math.floor(v.length / 60)), w = v.filter((_, i) => i === v.length - 1 || (i % k === 0 && v.length - 1 - i >= k)), s = fitSpline(w, false); if (s) { const { fit, tan, ...g } = s; out.push(g); } }
  }
  const size = out.map(s => curveLen(s) ?? 0), most = Math.max(...size); if (out.length > 1) return out.filter((_, i) => size[i] > most * 1e-3); // bỏ mẩu vụn ở chỗ hai nhánh cắt nhau
  if (!out.length) throw new OpError(tr('Khoảng cách lớn hơn bán kính cong của hình.'));
  return out;
}

/** Tạo hình song song, d > 0 về bên trái chiều đi; có thể ra nhiều hình. */
export const offsets = (e: Shape, d: number): Shape[] => { if (e.lift && e.type !== 'line' && levelOf(e) === null) throw new OpError(tr('Không tạo được đường song song cho hình 3D.')); return flatOffsets(e, d); };
const flatOffsets = (e: Shape, d: number): Shape[] => (e.type === 'poly' ? polyOffsets(e, d) : e.type === 'ellipse' || e.type === 'spline' ? curveOffsets(e, d) : [offset(e, d)]);
