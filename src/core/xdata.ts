/** XDATA của phần mềm khác: nhóm mang tọa độ đi theo hình, nhóm trỏ tới đối tượng đi theo đối tượng, như AutoCAD. */
import type { Pt } from './geom';

export type XD = readonly (readonly [number, string])[];
/** doc: bản vẽ chứa nó, to: handle trong file → số của đối tượng trong bản vẽ đó. Gắn theo mảng nên chép, lùi lệnh vẫn còn. */
interface Home { doc: object; to: ReadonlyMap<string, number> }
const homes = new WeakMap<XD, Home>();
export const atHome = (x: XD, h: Home) => void homes.set(x, h);
/** Các handle mà x trỏ tới. */
export const aims = (x: XD): readonly string[] => x.filter(([c, v]) => c === 1005 && /[1-9a-f]/i.test(v)).map(p => p[1].trim().toUpperCase());
/** Số các đối tượng trong doc mà x trỏ tới. */
export const aimed = (x: XD, doc: object): number[] => { const h = homes.get(x); return h?.doc === doc ? aims(x).flatMap(a => h.to.get(a) ?? []) : []; };
/** Dữ liệu để ghi: handle cũ đổi thành handle mới, trỏ tới thứ không còn thì về 0. */
export function xdOut(x: XD, doc: object, ref: (id: number) => string | undefined): XD {
  const h = homes.get(x); return aims(x).length ? x.map(p => (p[0] === 1005 && /[1-9a-f]/i.test(p[1]) ? [1005, (h?.doc === doc && ref(h.to.get(p[1].trim().toUpperCase()) ?? -1)) || '0'] : p)) : x;
}
type P3 = readonly [number, number, number];
/** Đổi các nhóm mang tọa độ. at: vị trí 1011, by: độ dời 1012, to: hướng 1013, k: tỷ lệ của 1041 và 1042. Mã 1010 không đổi theo hình. */
function change(x: XD, at: (p: P3) => P3, by: (p: P3) => P3, to: (p: P3) => P3, k: number): XD {
  if (!x.some(([c]) => (c > 1010 && c < 1014) || c === 1041 || c === 1042)) return x; const out = x.map(p => p), n = (v: number) => String(Math.abs(v) < 1e-15 ? 0 : v);
  x.forEach(([c, v], i) => {
    if (c === 1041 || c === 1042) { if (k !== 1) out[i] = [c, n(parseFloat(v) * k)]; return; } const f = c === 1011 ? at : c === 1012 ? by : c === 1013 ? to : null; if (!f) return;
    const g = [0, 1, 2].map(j => (x[i + j]?.[0] === c + 10 * j ? parseFloat(x[i + j][1]) : 0)), q = f([g[0], g[1], g[2]]); q.forEach((w, j) => { if (x[i + j]?.[0] === c + 10 * j && w !== g[j]) out[i + j] = [c + 10 * j, n(w)]; });
  });
  const h = homes.get(x); if (h) homes.set(out, h); return out;
}
/** Theo phép biến đổi của hình. */
export function xdXf(x: XD, m: { a: number; b: number; c: number; d: number; e: number; f: number; sz?: number; dz?: number }): XD {
  const k = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)), s = m.sz ?? 1, by = ([x, y, z]: P3): P3 => [m.a * x + m.c * y, m.b * x + m.d * y, z * s], r = (v: number) => (Math.abs(v - 1) < 1e-12 ? 1 : v);
  return change(x, p => { const [x, y, z] = by(p); return [x + m.e, y + m.f, z + (m.dz ?? 0)]; }, by, p => { const [x, y] = by(p), n = Math.hypot(x, y), l = Math.hypot(p[0], p[1]); return n > 0 ? [(x * l) / n, (y * l) / n, p[2]] : p; }, r(k));
}
/** Kéo giãn: chỉ vị trí nằm trong khung chọn mới dời. */
export const xdPull = (x: XD, has: (p: Pt) => boolean, d: Pt): XD => change(x, p => (has({ x: p[0], y: p[1] }) ? [p[0] + d.x, p[1] + d.y, p[2]] : p), p => p, p => p, 1);
