/** Các câu hỏi và tiện ích dùng chung cho lệnh. */
import { tr } from './lang';
import { Pt, ang, dist, len, norm, overlap, polar, pt, sub, unit } from './geom';
import { CircleS, Entity, HatchS, Shape, bbox, hitDist, poly } from './entities';
import { expand } from './blocks';
import * as O from './ops';
import { flatOf, inPlane } from './lift';
import { unflip } from './table';
import { placed, restAt, seat, seated } from './dimgeo';
import type { Ans, Ghost, Req, Runner } from './runner';

export type G<T> = Generator<Req, T, Ans>;
export type R<K extends Req['kind']> = Omit<Extract<Req, { kind: K }>, 'kind' | 'msg'>;
export const deg = Math.PI / 180;

export function* askPt(msg: string, o: R<'point'> = {}): G<Pt | { opt: string } | { num: number; xp?: boolean } | null> {
  const a = yield { kind: 'point', msg, ...o };
  return a && 'pt' in a ? a.pt : a && ('opt' in a || 'num' in a) ? a : null;
}
/** Hỏi hướng đi từ gốc o: gõ góc theo độ hoặc chỉ một điểm. Trả về véc tơ đơn vị; null nếu bỏ qua. */
export function* askDir(h: Runner, msg: string, o: Pt, preview?: (q: Pt) => (Shape | Ghost)[]): G<Pt | null> {
  const a = yield* askPt(msg, { base: o, num: true, turn: true, preview: preview ?? (q => [{ type: 'line', a: o, b: q }]) }); if (!a) return null;
  const d = 'num' in a ? polar(pt(0, 0), 1, a.num * deg + h.ucs.a) : isPt(a) ? sub(a, o) : pt(0, 0); return len(d) > 1e-9 ? unit(d) : null;
}
export const isPt = (a: unknown): a is Pt => !!a && typeof a === 'object' && 'x' in a;
/** Hỏi số; Enter lấy mặc định. */
export function* askNum(msg: string, def?: number, ok: (n: number) => boolean = () => true): G<number | null> {
  for (;;) {
    const a = yield { kind: 'value', msg, num: true, def: def === undefined ? undefined : String(def) };
    if (!a) return def ?? null;
    if ('num' in a && ok(a.num)) return a.num;
  }
}
/** Đã bấm điểm a: hỏi điểm thứ hai rồi trả về đoạn đo được, null nếu bỏ. Tọa độ @ sau đó vẫn tính từ last. */
export function* span(h: Runner, a: Pt, last: Pt): G<Pt | null> {
  const b = yield { kind: 'point', msg: tr('Điểm thứ hai'), base: a, preview: q => [{ type: 'line', a, b: q }] };
  h.last = last; return b && 'pt' in b ? sub(b.pt, a) : null;
}
function* measured(h: Runner, msg: string, def: number | undefined, ok: (n: number) => boolean, of: (d: Pt) => number): G<number | null> {
  for (;;) {
    const last = h.last, a = yield { kind: 'point', msg, num: true, def: def === undefined ? undefined : num(def) };
    if (!a) return def ?? null;
    let n: number; if ('num' in a) n = a.num; else if ('pt' in a) { const d = yield* span(h, a.pt, last); if (!d) continue; n = of(d); } else continue;
    if (ok(n)) return n; h.log(tr`Giá trị "${num(n)}" không hợp lệ.`, true);
  }
}
/** Hỏi chiều dài kèm tùy chọn: trả về số (gõ hoặc đo bằng hai điểm), tùy chọn, hoặc null khi Enter. */
export function* lenOr(h: Runner, msg: string, def: number, opts?: Record<string, string>): G<{ num: number } | { opt: string } | null> {
  for (;;) {
    const last = h.last, a = yield { kind: 'point', msg, num: true, def: num(def), opts }; if (!a) return null;
    if ('num' in a || 'opt' in a) return a; if (!('pt' in a)) continue;
    const d = yield* span(h, a.pt, last); if (d) return { num: len(d) };
  }
}
/** Hỏi chiều dài: gõ số, hoặc bấm hai điểm để đo; Enter lấy mặc định. */
export const askDist = (h: Runner, msg: string, def?: number, ok: (n: number) => boolean = () => true) => measured(h, msg, def, ok, len);
/** Góc trả về tính từ trục X của hệ trục đang dùng: đặt vào hình thì cộng thêm h.ucs.a. Như askAng khi đã có điểm gốc: bấm một điểm, góc tính từ gốc đó. */
export function* askTurn(h: Runner, msg: string, o: Pt, def: number): G<number | null> {
  const last = h.last, a = yield { kind: 'point', msg, num: true, turn: true, def: num(def), base: o, preview: q => [{ type: 'line', a: o, b: q }] };
  if (!a) return def; if ('num' in a) return a.num; if (!('pt' in a)) return null;
  h.last = last; const d = sub(a.pt, o); return len(d) > 1e-9 ? norm(ang(h.flat(d))) / deg : def;
}
/** Hỏi góc theo độ, tính từ trục X của hệ trục đang dùng: gõ số, hoặc bấm hai điểm để lấy hướng; Enter lấy mặc định. */
export const askAng = (h: Runner, msg: string, def?: number, ok: (n: number) => boolean = () => true) => measured(h, msg, def, ok, d => norm(ang(h.flat(d))) / deg);
export function* askOpt(msg: string, opts: Record<string, string>, def: string): G<string> {
  const a = yield { kind: 'value', msg, opts, def };
  return a && 'opt' in a ? a.opt : def;
}
export function* select(h: Runner, msg = tr('Chọn đối tượng, Enter để tiếp tục')): G<Entity[]> {
  if (!h.sel.size) yield { kind: 'select', msg };
  if (!h.nested) h.used = h.sel;
  return [...h.sel].sort((a, b) => a - b).map(i => h.doc.get(i)!).filter(Boolean);
}
export const circle = (c: Pt, r: number): CircleS => ({ type: 'circle', c, r });
export const rect = (a: Pt, b: Pt) => poly([a, pt(b.x, a.y), b, pt(a.x, b.y)], true);
export const moved = (es: Entity[], m: O.Mat): (Shape | Ghost)[] => (es.length > 400 ? [{ type: 'ghost', es, m }] : es.map(e => applied(e, m)));
/** Áp m cho một đối tượng của bản vẽ: bảng và khung dung sai bị lật vẫn đọc xuôi, như AutoCAD. */
export const applied = (e: Entity, m: O.Mat): Shape => {
  const r = unflip(O.transform(e as Shape, m), e as Shape);
  // Vùng chuyển màu giữ nguyên hướng khi xoay, lật, như AutoCAD
  if (r.type === 'hatch' && e.type === 'hatch' && e.grad) return { ...r, grad: e.grad };
  // MIRRHATCH = 0: lật vùng gạch chỉ lật đường bao, mẫu giữ nguyên
  if (r.type === 'hatch' && e.type === 'hatch' && !r.grad && m.a * m.d - m.b * m.c < 0) { const was = flatOf(e) as HatchS; return inPlane(r, s => ({ ...s, angle: was.angle, lines: was.lines }) as Shape); }
  // Góc chữ đặt riêng không đổi khi xoay, lật, như AutoCAD
  if (r.type === 'dim' && e.type === 'dim') {
    const t = e.ta === undefined ? r : { ...r, ta: e.ta }, q = e.tp && seat(e);
    // Chữ đã dời: điểm trên đường kích thước đi theo phép biến đổi, chữ xếp lại phía trên điểm đó theo cỡ chữ và chiều đọc mới
    if (q && dist(q, e.tp!) > 1e-9) { const { tp, ...g } = t; return (Math.abs(Math.hypot(m.a, m.b) - 1) > 1e-9 ? placed : seated)(g, O.apply(m, q)); } // thu nhỏ có thể làm chữ đè lên đầu đường
    if (e.ta !== undefined) return t;
  }
  // Phóng to thì chữ bán kính, đường kính đang ở chỗ mặc định bên ngoài vẫn ở chỗ mặc định
  if (r.type === 'dim' && e.type === 'dim' && !r.x && Math.abs(Math.hypot(m.a, m.b) - 1) > 1e-9) { const a = restAt(e), b = a && dist(a, e.p3) < 0.1 * e.h ? restAt(r) : null; if (b) return { ...r, p3: b }; }
  return r;
};
export const others = (h: Runner, e: Entity) => { return h.doc.near(bbox(e), 1e-6).filter(o => o.id !== e.id); };
export const strip = (e: Entity) => ({ layer: e.layer, color: e.color, ltype: e.ltype, lw: e.lw, lts: e.lts, tra: e.tra, xd: e.xd, inv: e.inv });
/** Thay e bằng nhiều mảnh, mảnh đầu giữ nguyên id. */
export function swap(h: Runner, e: Entity, parts: Shape[]) {
  if (!parts.length) return h.doc.remove(e.id);
  h.doc.replace(e.id, parts[0]);
  h.doc.joinGroups(e.id, parts.slice(1).map(p => h.doc.add(p, strip(e))));
}
/** Những gì ERASE vừa xóa, cho OOPS. */
export const erased = new WeakMap<object, Entity[]>();
/** Chép es theo phép biến đổi m; nhóm được chép theo. */
export function clone(h: Runner, es: Entity[], m: O.Mat): number[] { const to = es.map(e => h.doc.add(applied(e, m), strip(e))); h.doc.regroup(es.map(e => e.id), to); h.doc.retie(es, to); return to; }
/** Khối vừa được phá: vùng gạch trong đó liên kết lại với đường bao đã ra cùng, trường trỏ lại tới hình đã ra cùng. of: như src nhưng đủ cả các bản lặp của mảng. */
export function back(h: Runner, src: readonly (Entity | undefined)[], ids: readonly number[], of = src) { h.doc.unlocal(ids.map((_, i) => of[i]?.id), ids); const at = Object.keys(src).map(Number).filter(i => src[i]); h.doc.retie(at.map(i => src[i]!), at.map(i => ids[i])); }
export const num = (v: number) => String(Number(v.toFixed(4)));

/** Như askText nhưng là nội dung tự do, có dấu cách. */
export function* askFree(msg: string, def?: string): G<string | null> { const a = yield { kind: 'text', msg, def, free: true }; return a && 'text' in a ? a.text.trim() : null; }
export function* askText(msg: string, def?: string): G<string | null> { const a = yield { kind: 'text', msg, def }; return a && 'text' in a ? a.text.trim() : null; }
/** Đối tượng con của khối nằm sát q nhất, đã mang màu và nét nhìn thấy. */
export function nested(h: Runner, e: Entity, q: Pt): Entity {
  if (e.type !== 'insert') return e;
  let best: Entity | null = null, bd = Infinity;
  for (const c of expand(h.doc.face(e) as typeof e)) { const d = hitDist(c, q) + (c.type === 'hatch' ? 1e-6 : 0); if (d < bd) { bd = d; best = c; } }
  if (!best) return e;
  return h.doc.fixed(best);
}
/** Chữ thay cho số đo; <> là chỗ đặt số đo, để trống là chữ mặc định. */
export function* dimText(old?: string): G<string | undefined> { const a = yield { kind: 'text', free: true, msg: tr('Chữ kích thước (<> là giá trị đo)'), def: old ?? '<>' }; const s = a && 'text' in a ? a.text.trim() : ''; return !s || s === '<>' ? undefined : s; }
/** Chữ và góc chữ hỏi ngay lúc đặt kích thước, như AutoCAD. Góc 0 là hướng mặc định. */
export type DimOwn = { text?: string; ta?: number };
export const DIMOPTS: Record<string, string> = { M: tr('Chữ nhiều dòng'), T: tr('Chữ'), A: tr('Góc chữ') };
export function* dimOwn(h: Runner, o: string, d: DimOwn): G<DimOwn> {
  if (o !== 'A') { const { text: was, ...g } = d, text = yield* dimText(was); return text === undefined ? g : { ...g, text }; }
  const { ta, ...g } = d, v = yield* askAng(h, tr('Góc chữ (độ)'), 0); return v ? { ...g, ta: norm(v * deg + h.ucs.a) } : g;
}
