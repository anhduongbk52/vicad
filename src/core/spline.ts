/** Đường cong B-spline: nội suy qua điểm, dựng từ điểm điều khiển, tách thành các đoạn Bezier. */
import { BezP, Pt, add, bezCut, dist, mul, primAt, same, sub } from './geom';

/** c: điểm điều khiển, w: trọng số, fit: các điểm đường cong đi qua (khi vẽ bằng cách này), tan: đạo hàm đặt riêng ở hai đầu, chỉ có nghĩa cùng fit. */
export type Tan = [Pt | null, Pt | null];
export interface SplineS { type: 'spline'; deg: number; knots: number[]; c: Pt[]; w?: number[]; fit?: Pt[]; tan?: Tan; closed: boolean }

const cache = new WeakMap<SplineS, BezP[]>();
/** Tách chính xác thành Bezier bằng dạng cực (blossom) trên từng khoảng nút. */
export function bezOf(e: SplineS): BezP[] {
  let out = cache.get(e);
  if (out) return out;
  out = [];
  const { deg: p, knots: U, c } = e, W = e.w ?? c.map(() => 1), n = c.length, X = new Float64Array(p + 1), Y = new Float64Array(p + 1), Z = new Float64Array(p + 1);
  for (let k = p; k < n; k++) {
    const u = U[k], v = U[k + 1];
    if (!(v - u > 1e-12 * Math.max(1, Math.abs(v)))) continue;
    const q: Pt[] = [], w: number[] = [];
    for (let j = 0; j <= p; j++) {
      for (let i = 0; i <= p; i++) { const m = k - p + i; X[i] = c[m].x * W[m]; Y[i] = c[m].y * W[m]; Z[i] = W[m]; }
      for (let r = 1; r <= p; r++) {
        const t = r <= p - j ? u : v;
        for (let i = p; i >= r; i--) { const m = i + k - p, a = (t - U[m]) / (U[m + p - r + 1] - U[m]); X[i] = X[i - 1] + (X[i] - X[i - 1]) * a; Y[i] = Y[i - 1] + (Y[i] - Y[i - 1]) * a; Z[i] = Z[i - 1] + (Z[i] - Z[i - 1]) * a; }
      }
      q.push({ x: X[p] / Z[p], y: Y[p] / Z[p] }); w.push(Z[p]);
    }
    out.push({ k: 'b', c: q, ...(e.w && { w }) });
  }
  cache.set(e, out);
  return out;
}

/** Hoàn chỉnh spline: tự xác định kín hay hở theo hai đầu. Null nếu dữ liệu không hợp lệ. */
export function mkSpline(deg: number, knots: number[], c: Pt[], w?: number[], fit?: Pt[], tan?: Tan): SplineS | null {
  if (deg < 1 || deg > 25 || c.length <= deg || knots.length !== c.length + deg + 1 || knots.some((k, i) => i && k < knots[i - 1]) || (w && (w.length !== c.length || w.some(x => !(x > 0))))) return null;
  if (w && w.every(x => Math.abs(x - w![0]) < 1e-12)) w = undefined;
  const e: SplineS = { type: 'spline', deg, knots, c, closed: false, ...(w && { w }), ...(fit && { fit }), ...(fit && (tan?.[0] || tan?.[1]) && { tan }) }, b = bezOf(e);
  if (!b.length) return null;
  const out = { ...e, closed: c.length > 2 && same(primAt(b[0], 0), primAt(b[b.length - 1], 1)) && (b.length > 1 || deg > 2) };
  cache.set(out, b);
  return out;
}

/** Nối các Bezier liền nhau thành một spline. */
export function joinBez(bs: BezP[]): SplineS {
  const p = bs[0].c.length - 1, c = [...bs[0].c], rat = bs.some(b => b.w), w = [...(bs[0].w ?? bs[0].c.map(() => 1))], knots = new Array(p + 1).fill(0);
  bs.slice(1).forEach((b, i) => {
    const bw = b.w ?? b.c.map(() => 1), k = w[w.length - 1] / bw[0];
    c.push(...b.c.slice(1)); w.push(...bw.slice(1).map(x => x * k)); knots.push(...new Array(p).fill(i + 1));
  });
  knots.push(...new Array(p + 1).fill(bs.length));
  return mkSpline(p, knots, c, rat ? w : undefined)!;
}
/** Spline 3D nhìn từ cạnh: y là cao độ. Cùng nút và trọng số nên cắt, nối, tính điểm đều song song với hình chiếu bằng. */
export const zSide = (e: SplineS, zs: readonly number[]): SplineS => { const { fit, tan, ...r } = e; return { ...r, c: e.c.map((p, i) => ({ x: p.x, y: zs[i] })) }; };
/** Phần giữa hai tham số (chỉ số đoạn + vị trí trong đoạn), u1 có thể vượt số đoạn khi kín. */
export function cutSpline(e: SplineS, u0: number, u1: number): SplineS {
  const bs = bezOf(e), n = bs.length, out: BezP[] = [];
  if (e.closed && u1 <= u0) u1 += n;
  for (let i = Math.floor(u0); i < u1 && i < 2 * n; i++) { const a = Math.max(0, u0 - i), b = Math.min(1, u1 - i); if (b - a > 1e-9) out.push(bezCut(bs[i % n], a, b)); }
  return joinBez(out);
}

/** Giải hệ ba đường chéo. */
function thomas(a: number[], b: number[], c: number[], d: Pt[]): Pt[] {
  const n = b.length, B = [...b], D = [...d];
  for (let i = 1; i < n; i++) { const m = a[i] / B[i - 1]; B[i] -= m * c[i - 1]; D[i] = sub(D[i], mul(D[i - 1], m)); }
  const x = new Array<Pt>(n);
  for (let i = n - 1; i >= 0; i--) x[i] = mul(i < n - 1 ? sub(D[i], mul(x[i + 1], c[i])) : D[i], 1 / B[i]);
  return x;
}
/**
 * Spline bậc 3 trơn đến đạo hàm bậc hai, đi qua các điểm, tham số theo chiều dài dây cung.
 * tan: tiếp tuyến đơn vị ở hai đầu; bỏ trống thì hai đầu tự do.
 */
export function fitSpline(ps: Pt[], closed = false, tan?: Tan): SplineS | null {
  let P = ps.filter((p, i) => !i || !same(p, ps[i - 1], 1e-9));
  if (P.length > 2 && same(P[0], P[P.length - 1], 1e-9)) { P = P.slice(0, -1); closed = true; }
  if (P.length < 2) return null;
  if (P.length < 3) closed = false;
  const fit = P;
  if (closed) P = [...P, P[0]];
  const n = P.length - 1, h = P.slice(1).map((p, i) => dist(p, P[i])), s = P.slice(1).map((p, i) => mul(sub(p, P[i]), 1 / h[i]));
  let M: Pt[];
  if (closed) { // hệ tuần hoàn, khử hai góc bằng Sherman–Morrison
    const g = (i: number) => (i + n) % n, a = h.map((_, i) => h[g(i - 1)]), c = h, b = h.map((_, i) => 2 * (h[g(i - 1)] + h[i])), d = h.map((_, i) => mul(sub(s[i], s[g(i - 1)]), 6));
    const al = a[0], be = c[n - 1], gm = -b[0], B = [...b];
    B[0] -= gm; B[n - 1] -= (al * be) / gm;
    const x = thomas(a, B, c, d), u = d.map((_, i) => ({ x: i === 0 ? gm : i === n - 1 ? be : 0, y: 0 })), z = thomas(a, B, c, u).map(q => q.x);
    const k = 1 / (1 + z[0] + (al * z[n - 1]) / gm), f = mul(add(x[0], mul(x[n - 1], al / gm)), k);
    M = x.map((q, i) => sub(q, mul(f, z[i]))); M.push(M[0]);
  } else {
    const a = [0], b = [1], c = [0], d: Pt[] = [{ x: 0, y: 0 }];
    if (tan?.[0]) { b[0] = 2 * h[0]; c[0] = h[0]; d[0] = mul(sub(s[0], tan[0]), 6); }
    for (let i = 1; i < n; i++) { a.push(h[i - 1]); b.push(2 * (h[i - 1] + h[i])); c.push(h[i]); d.push(mul(sub(s[i], s[i - 1]), 6)); }
    if (tan?.[1]) { a.push(h[n - 1]); b.push(2 * h[n - 1]); d.push(mul(sub(tan[1], s[n - 1]), 6)); } else { a.push(0); b.push(1); d.push({ x: 0, y: 0 }); }
    c.push(0);
    M = thomas(a, b, c, d);
  }
  const t = [0]; h.forEach(v => t.push(t[t.length - 1] + v));
  const U = [0, 0, 0, ...t, t[n], t[n], t[n]], c: Pt[] = [];
  for (let j = 0; j < n + 3; j++) { // điểm điều khiển là dạng cực của đa thức tại ba nút liên tiếp
    const i = Math.min(n - 1, Math.max(0, j - 1)), [x, y, z] = [U[j + 1] - t[i], U[j + 2] - t[i], U[j + 3] - t[i]];
    const p1 = sub(s[i], mul(add(mul(M[i], 2), M[i + 1]), h[i] / 6)), p2 = mul(M[i], 0.5), p3 = mul(sub(M[i + 1], M[i]), 1 / (6 * h[i]));
    c.push(add(add(P[i], mul(p1, (x + y + z) / 3)), add(mul(p2, (x * y + y * z + z * x) / 3), mul(p3, x * y * z))));
  }
  return mkSpline(3, U, c, undefined, fit, closed ? undefined : tan);
}
/** Spline từ điểm điều khiển: bậc 3, hoặc thấp hơn khi ít điểm. */
export function cvSpline(ps: Pt[], closed = false): SplineS | null {
  const P = ps.filter((p, i) => !i || !same(p, ps[i - 1], 1e-9)), n = P.length;
  if (n < 2) return null;
  if (closed && n > 2) return mkSpline(3, Array.from({ length: n + 7 }, (_, i) => i), [...P, P[0], P[1], P[2]]);
  const d = Math.min(3, n - 1), m = n - d;
  return mkSpline(d, [...new Array(d).fill(0), ...Array.from({ length: m + 1 }, (_, i) => i), ...new Array(d).fill(m)], P);
}
/** Kéo một điểm nắm. Điểm điều khiển trùng nhau của spline kín đi cùng nhau. */
export function movePoint(e: SplineS, i: number, to: Pt): SplineS {
  if (e.fit) return fitSpline(e.fit.map((p, k) => (k === i ? to : p)), e.closed, e.tan) ?? e;
  const old = e.c[i];
  return mkSpline(e.deg, e.knots, e.c.map((p, k) => (k === i || (e.closed && same(p, old, 1e-9)) ? to : p)), e.w) ?? e;
}
