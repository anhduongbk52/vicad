/** Kiểu đối tượng bản vẽ và các truy vấn hình học trên chúng. */
import type { Keep, Stamp } from './dynkeep';
import { tr } from './lang';
import {
  Pt, Prim, ArcP, BezP, Box, TAU, len, pt, add, sub, mul, dist, ang, unit, perp, polar, dot, sweep, mid, primAt, primNearest, primLen,
  bulgePrim, bezDeriv, boxOf, boxSegs, inBox, overlap, intersect, ellAt, norm, cross,
} from './geom';
import { SplineS, bezOf } from './spline';
import { HatchLine, inHatch, flatLoops } from './hatch';
import { type Rich, frameOut, layout } from './mtext';
import { FONTS, faceOf, type Face, type Styled, type TextStyle } from './style';
import { type Ink, setText } from './glyphs';
import type { DimX } from './dimx';
import type { Pin } from './dimbond';
import type { ArrSpec } from './array';
import type { Fld } from './field';
import { BlockDef, expand } from './blocks';
import { LeadS, leadBox, leadEnts, leadParts } from './leader';
import { bands, inRing, isWide, ringPoly } from './width';
import { ViewportS, vpLoop } from './vport';
import { ImageS, imgFrame } from './image';
import { DimGeo, dimGeo } from './dimgeo';
import type { DimOver, DimStyle } from './dimstyle';
import type { Lift } from './lift';

export type Color = number | string; // số ACI hoặc '#rrggbb'
/** Bề dày nét riêng của đối tượng, undefined là theo layer; ByBlock ngoài khối là mặc định. */
export const ownLw = (e: { lw?: number }) => (e.lw === -2 ? -3 : e.lw);
export interface Props { layer: string; color?: Color; ltype?: string; /** Bề dày nét riêng theo 1/100 mm; không có là theo layer, -2 theo khối, -3 mặc định. */ lw?: number; /** Layer quyết định màu khi khác layer (màu ByBlock trong khối). */ cl?: string; /** Như cl, cho kiểu nét và cho bề dày nét. */ tl?: string; wl?: string; /** Layer của các khối chứa nó, chỉ có ở hình mở ra từ khối: một layer trong đó đóng băng thì hình ẩn. */ under?: readonly string[]; /** Tỷ lệ kiểu nét riêng (mã DXF 48), nhân với LTSCALE; không có là 1. */ lts?: number; /** Độ trong suốt, nguyên giá trị mã DXF 440; chỉ giữ để ghi lại. */ tra?: number; /** Dữ liệu mở rộng (XDATA) của phần mềm khác, như liên kết web; chỉ giữ để ghi lại. */ xd?: readonly (readonly [number, string])[]; /** Đối tượng ẩn (mã DXF 60): không vẽ, không chọn được, chỉ giữ để ghi lại. */ inv?: true; /** Id của layout chứa đối tượng; không có là nằm trong mô hình. */ sp?: number; /** Chỗ của đối tượng trong định nghĩa khối động. */ tie?: Stamp }
export interface Vtx extends Pt { b: number; /** Cao độ, chỉ có ở đa tuyến 3D. */ z?: number; /** Bề rộng nét đầu và cuối của cạnh bắt đầu tại đỉnh này. */ w0?: number; w1?: number; /** Số hiệu đỉnh của AutoCAD: ràng buộc của khối động trỏ tới cạnh bằng số này. */ id?: number }

export interface LineS { type: 'line'; a: Pt; b: Pt }
export interface CircleS { type: 'circle'; c: Pt; r: number }
export interface ArcS { type: 'arc'; c: Pt; r: number; a0: number; a1: number }
export interface EllipseS { type: 'ellipse'; c: Pt; mj: Pt; ratio: number; a0: number; a1: number }
/** reg: đa tuyến là vùng (REGION), kèm các elip gốc để phân rã trả lại đúng. Chỉ dùng khi điểm thật còn nằm trên elip, nên sửa đỉnh không cần xóa. */
export interface PolyS { type: 'poly'; v: Vtx[]; closed: boolean; reg?: EllipseS[] }
/** Đường dựng hình dài vô hạn qua p theo hướng đơn vị u; ray: chỉ có một phía. */
export interface XlineS { type: 'xline'; p: Pt; u: Pt; ray: boolean }
export interface PointS { type: 'point'; p: Pt }
/** ha: 0 trái, 1 giữa, 2 phải. va: 0 đường chân, 1 đáy, 2 giữa, 3 đỉnh. */
/** Nền và khung của MTEXT, như mã 90 của AutoCAD. on: 1 nền màu c, 2 nền theo màu cửa sổ, 16 có khung; k: hệ số lề theo cỡ chữ; tra: độ trong suốt (mã 441), chỉ giữ để ghi lại. */
export interface TextBg { on: number; k: number; c?: Color; tra?: number }
export interface TextS extends Styled { bg?: TextBg; /** Chữ của kích thước, ô bảng, dung sai: căn như MTEXT. Ở thuộc tính khối: thuộc tính nhiều dòng. */ mt?: true; /** Định dạng theo từng đoạn của MTEXT gốc. */ rich?: Rich; type: 'text'; p: Pt; h: number; rot: number; s: string; /** Mã gốc của chữ một dòng có mã %%; chỉ còn dùng khi chữ chưa bị sửa. */ pc?: string; /** Trường tự cập nhật. */ fld?: Fld; ha: 0 | 1 | 2; va: 0 | 1 | 2 | 3; /** Có tag: đây là định nghĩa thuộc tính, s là giá trị mặc định. */ tag?: string; prompt?: string; hid?: boolean; /** Thuộc tính khóa vị trí trong khối; chỉ giữ để ghi lại. */ fix?: true; /** Chế độ khác của thuộc tính, theo mã 70: 2 hằng, 4 hỏi lại, 8 đặt sẵn. */ md?: number }
export type AttS = TextS & Props & { tag: string };
/** Dữ liệu chuyển màu của HATCH (mã 450 đến 470). ang: hướng, radian; shift: độ lệch; tint: độ nhạt khi chỉ có một màu; cols: vị trí 0..1, màu ACI, màu RGB. */
export interface Grad { name: string; ang: number; shift: number; one?: true; tint: number; cols: { v: number; aci?: number; rgb?: number }[] }
/** Biên theo quy tắc chẵn lẻ; lines là các họ nét đã co giãn và xoay. */
export interface HatchS { type: 'hatch'; loops: Vtx[][]; pattern: string; scale: number; angle: number; lines: HatchLine[]; /** Chuyển màu; pattern khi đó là SOLID. */ grad?: Grad; /** Cách tô khi vòng lồng nhau: 1 chỉ tô vành ngoài cùng, 2 bỏ qua các vòng trong; không có là tô xen kẽ. */ isl?: 1 | 2; /** Cờ từng vòng đọc từ file (mã 92): 1 vòng ngoài, 16 vòng ngoài cùng. Lệch số vòng thì coi như không có. */ fl?: number[]; /** Liên kết với đường bao. */ bond?: Bond }
/** Còn đúng khi loops chưa đổi và hình các đường bao như lúc đọc. ids: mã đường bao của từng vòng; es: hình của chúng lúc đọc; flags: mã 92. */
/** Đường bao của vùng gạch, theo từng vòng. loops: chính là loops của vùng gạch lúc nó khớp với đường bao; es: các đối tượng ids lúc đó. */
export interface Bond { loops: Vtx[][]; ids: number[][]; es: Entity[][]; /** Mã 92; có bit 4 là vòng dò từ điểm bấm. */ flags: number[]; /** Mã 47 chia cho bề hẹp của vùng, đọc từ file. */ px?: number }
export interface InsertS { type: 'insert'; def: BlockDef; p: Pt; sx: number; sy: number; rot: number; att?: AttS[]; /** Vùng cắt của XCLIP. */ cut?: Cut; /** Số liệu của mảng liên kết. */ arr?: ArrSpec; /** Giá trị các tham số khối động của riêng lần chèn này. */ rep?: Keep }
/** Vùng cắt đi theo khối: v trong tọa độ của định nghĩa khối. off: đang tắt; inv: ẩn phần bên trong thay vì bên ngoài. */
export interface Cut { v: Pt[]; off?: true; inv?: true }
/**
 * linear/aligned: p1, p2 = gốc đường gióng, p3 = vị trí đường kích thước.
 * ordinate: p1 = điểm cần ghi, p2 = đầu đường dẫn, p4 = gốc tọa độ, rot = phương đo (0: tọa độ X).
 * radius: p1 = tâm, p2 = điểm trên cung. diameter: p1, p2 = hai điểm đối tâm. p3 = vị trí chữ.
 */
export interface DimS extends Pick<Styled, 'st'> { type: 'dim'; /** Phần thêm: ngắt, gập, khung kiểm tra. */ x?: DimX; kind: 'linear' | 'aligned' | 'radius' | 'diameter' | 'angular' | 'ordinate'; p1: Pt; p2: Pt; p3: Pt; /** Đỉnh góc, chỉ có ở kích thước góc; p3 cho biết cung nằm ở phía nào. */ p4?: Pt; /** Chỗ người dùng đặt chữ (tâm chữ), góc chữ, góc đường gióng: chỉ có khi khác mặc định, góc tính từ trục X. */ tp?: Pt; ta?: number; ob?: number; /** Phương ngang để xếp chữ cho dễ đọc: trục X của hệ trục lúc vẽ, không đổi khi xoay hay lật kích thước, như AutoCAD. */ hx?: number; /** Kích thước góc giữa hai đường: hai đầu của từng đường, để biết chỗ nào cần đường gióng. */ ln?: [Pt, Pt, Pt, Pt]; /** Kích thước góc nhưng ghi chiều dài cung: p1, p2 là hai đầu cung, p4 là tâm. */ arc?: boolean; rot: number; h: number; dec: number; text?: string; /** Mã MTEXT gốc của chữ gõ, còn đúng khi s bằng text. */ code?: { raw: string; s: string }; /** Trường trong chữ gõ, còn hiệu lực khi v bằng text. */ fld?: Fld; /** Kiểu kích thước và các giá trị đặt riêng; h, dec, st, lf là giá trị đang dùng, có thể khác kiểu. */ ds?: DimStyle; ov?: DimOver; /** Hệ số nhân giá trị đo (DIMLFAC), khi ghi kích thước trên giấy cho hình qua khung nhìn. */ lf?: number; /** Chỗ bám của các điểm vào hình (DIMASSOC = 2). */ bond?: Pin[] }
export type { SplineS, LeadS, ViewportS, ImageS };
/** Vùng che (WIPEOUT): đa giác tô bằng màu nền, che mọi thứ vẽ trước nó. */
export interface WipeS { type: 'wipe'; v: Pt[] }
export type Shape = (ImageS | WipeS | XlineS | SplineS | LineS | CircleS | ArcS | EllipseS | PolyS | PointS | TextS | DimS | HatchS | InsertS | LeadS | ViewportS) & { /** Cao độ, độ dày, độ nghiêng; không có là nằm trên mặt phẳng vẽ. */ lift?: Lift };
export type Entity = Shape & Props & { id: number };

export const TYPE_NAMES: Record<Shape['type'], string> = {
  line: tr('Đoạn thẳng'), circle: tr('Đường tròn'), arc: tr('Cung tròn'), ellipse: tr('Elip'), poly: tr('Đa tuyến'), spline: tr('Đường cong spline'), xline: tr('Đường dựng hình'), point: tr('Điểm'), text: tr('Chữ'), dim: tr('Kích thước'), hatch: tr('Gạch mặt cắt'), insert: tr('Khối'), leader: tr('Đường dẫn'), viewport: tr('Khung nhìn', 'vp'), wipe: tr('Vùng che'), image: tr('Ảnh', 'img'),
};

export const line = (a: Pt, b: Pt): LineS => ({ type: 'line', a, b });
export const poly = (ps: Pt[], closed = false): PolyS => ({ type: 'poly', closed, v: ps.map(p => ({ x: p.x, y: p.y, b: 0 })) });
export const isClosed = (e: Shape) =>
  e.type === 'circle' || e.type === 'viewport' || e.type === 'wipe' || e.type === 'image' || ((e.type === 'poly' || e.type === 'spline') && e.closed) || (e.type === 'ellipse' && sweep(e.a0, e.a1) === TAU);

/** Nửa chiều dài dùng khi tính toán với đường vô hạn. */
export const FAR = 1e7;
export const xline = (p: Pt, u: Pt, ray = false): XlineS => ({ type: 'xline', p, u: unit(u), ray });
/** Sai số tham số khi so sánh vị trí trên đường. */
export const uTol = (e: Shape) => (e.type === 'xline' ? 2e-14 : 1e-8);

/** Các đoạn cong gốc tạo nên đối tượng; rỗng với chữ/điểm/kích thước. */
export function prims(e: Shape): Prim[] {
  switch (e.type) {
    case 'line': return [{ k: 's', a: e.a, b: e.b }];
    case 'viewport': return prims({ type: 'poly', closed: true, v: vpLoop(e) });
    case 'image': return prims({ type: 'wipe', v: imgFrame(e) });
    case 'wipe': return e.v.map((p, i) => ({ k: 's', a: p, b: e.v[(i + 1) % e.v.length] }));
    case 'xline': return [{ k: 's', a: e.ray ? e.p : add(e.p, mul(e.u, -FAR)), b: add(e.p, mul(e.u, FAR)), o: e.p, d: e.u }];
    case 'spline': return bezOf(e);
    case 'circle': return [{ k: 'a', c: e.c, r: e.r, a0: 0, sw: TAU }];
    case 'arc': return [{ k: 'a', c: e.c, r: e.r, a0: e.a0, sw: sweep(e.a0, e.a1) }];
    case 'ellipse': return [{ k: 'e', c: e.c, mj: e.mj, ratio: e.ratio, a0: e.a0, sw: sweep(e.a0, e.a1) }];
    case 'poly': {
      const n = e.v.length, out: Prim[] = [];
      for (let i = 0; i < (e.closed ? n : n - 1); i++) out.push(bulgePrim(e.v[i], e.v[(i + 1) % n], e.v[i].b));
      return out;
    }
    default: return [];
  }
}

/** Như prims, nhưng mở cả khối: dùng làm đường cắt, đường biên. */
export const edges = (e: Shape): Prim[] => (e.type === 'insert' ? expand(e).flatMap(prims) : prims(e));
/** Mở khối thành các đối tượng con. */
export const flat = (es: Entity[]): Entity[] => es.flatMap(e => (e.type === 'insert' ? expand(e) : [e])).flatMap(e => (e.type === 'leader' ? leadEnts(e) : [e]));

/** Điểm tại tham số u = chỉ số đoạn + vị trí trong đoạn. */
export function curveAt(e: Shape, u: number): Pt {
  const ps = prims(e), i = Math.min(ps.length - 1, Math.max(0, Math.floor(u)));
  return primAt(ps[i], u - i);
}

export function nearest(e: Shape, q: Pt): { u: number; p: Pt; d: number } | null {
  let best: { u: number; p: Pt; d: number } | null = null;
  prims(e).forEach((p, i) => { const n = primNearest(p, q); if (!best || n.d < best.d) best = { u: i + n.s, p: n.p, d: n.d }; });
  return best;
}

/** Chiều dài; bằng 0 với chữ, khối và đường vô hạn. */
export const curveLen = (e: Shape): number => (e.type === 'xline' ? 0 : prims(e).reduce((s, p) => s + primLen(p), 0));

/** Diện tích hình kín (đa tuyến hở được khép bằng đoạn thẳng); null nếu không có nghĩa. */
export function area(e: Shape): number | null {
  if (e.type === 'circle') return Math.PI * e.r * e.r;
  if (e.type === 'ellipse') { const w = isClosed(e) ? TAU : sweep(e.a0, e.a1); return (dot(e.mj, e.mj) * e.ratio * (w - Math.sin(w))) / 2; } // cung elip, spline hở: khép bằng dây cung, như AutoCAD
  if (e.type === 'spline') { // tích phân Green, Gauss 3 điểm trên 16 khoảng
    let s = 0;
    for (const p of bezOf(e)) for (let i = 0; i < 16; i++) for (const [x, w] of [[-0.7745966692414834, 5], [0, 8], [0.7745966692414834, 5]]) { const t = (i + 0.5 + x / 2) / 16; s += w * cross(sub(primAt(p, t), e.c[0]), bezDeriv(p, t)); }
    return Math.abs(s) / 576;
  }
  if (e.type === 'wipe' || e.type === 'image') return area(poly(e.type === 'wipe' ? e.v : imgFrame(e), true));
  if (e.type !== 'poly' || e.v.length < 2) return null;
  let s = 0;
  e.v.forEach((p, i) => {
    const q = e.v[(i + 1) % e.v.length];
    s += cross(p, q) / 2;
    if (p.b && (e.closed || i < e.v.length - 1)) { const g = bulgePrim(p, q, p.b); if (g.k === 'a') s += (g.r * g.r * (g.sw - Math.sin(g.sw))) / 2; }
  });
  return Math.abs(s);
}

/** Trọng tâm phần diện tích của đa tuyến kín hoặc spline kín. */
export function centroid(e: Shape): Pt | null {
  if ((e.type !== 'poly' && e.type !== 'spline') || !e.closed) return null;
  const ps = prims(e), o = primAt(ps[0], 0);
  let A = 0, X = 0, Y = 0;
  const tri = (a: Pt, b: Pt) => { const p = sub(a, o), q = sub(b, o), s = cross(p, q) / 2; A += s; X += (s * (p.x + q.x)) / 3; Y += (s * (p.y + q.y)) / 3; };
  for (const p of ps) {
    if (p.k === 'b') { for (let i = 0; i < 64; i++) tri(primAt(p, i / 64), primAt(p, (i + 1) / 64)); continue; }
    tri(primAt(p, 0), primAt(p, 1));
    if (p.k !== 'a') continue;
    const s = (p.r * p.r * (p.sw - Math.sin(p.sw))) / 2, m = sub(polar(p.c, (4 * p.r * Math.sin(p.sw / 2) ** 3) / (3 * (p.sw - Math.sin(p.sw))), p.a0 + p.sw / 2), o); // hình viên phân
    A += s; X += s * m.x; Y += s * m.y;
  }
  return Math.abs(A) > 1e-12 ? add(o, pt(X / A, Y / A)) : null;
}

/** Đo chữ; giao diện thay bằng phép đo thật của canvas. cap: chiều cao chữ hoa so với cỡ chữ. */
/** raw: bề rộng và mép nét của chữ TrueType so với chiều cao chữ hoa. lead, trail: khoảng trống trước nét đầu và sau nét cuối. */
export const metrics = { raw: (s: string, _f: Face): Ink => ({ w: s.length * 0.7, top: 1, low: 0, lead: 0, trail: 0 }), width: (s: string, h: number, t: Styled) => setText(s, t).w * h, capOf: (_f: Face) => 0.716, cap: (t: Styled): number => metrics.capOf(faceOf(t)) };
/** Hệ số rộng và độ nghiêng mà kiểu chữ áp cho chữ mới. */
export const styled = (st?: TextStyle): Styled => (st ? { st, ...(st.wf !== 1 && { wf: st.wf }), ...(st.ob && { ob: st.ob }) } : {});
export const LINE_GAP = 5 / 3;

/** Khung chữ trong hệ tọa độ riêng (trước khi xoay quanh p). */
export function textBox(t: TextS): Box {
  const ls = layout(t), total = ls[ls.length - 1].y + ls[ls.length - 1].low, x0 = Math.min(...ls.map(l => l.x));
  const f = t.va === 1 && !t.rich && !t.mt && ls.length < 2 ? faceOf(t).shx : undefined, top = t.va === 0 ? ls[0].y : t.va === 1 ? ls[ls.length - 1].y + (f ? (t.h * f.below) / f.above : ls[ls.length - 1].low) : t.va === 2 ? total / 2 : 0;
  return { x0, x1: Math.max(x0 + t.h * 0.3, ...ls.map(l => l.x + l.w)), y0: top - total, y1: top };
}
export function textCorners(t: TextS): Pt[] {
  const b = textBox(t), c = Math.cos(t.rot), s = Math.sin(t.rot);
  return [pt(b.x0, b.y0), pt(b.x1, b.y0), pt(b.x1, b.y1), pt(b.x0, b.y1)].map(p => pt(t.p.x + p.x * c - p.y * s, t.p.y + p.x * s + p.y * c));
}

/** Vùng nền hoặc khung của chữ: rộng bằng khung MTEXT nếu có, cao theo chữ, lề (k - 1) lần cỡ chữ. */
export function textBack(t: TextS): Pt[] | null {
  if (!t.bg) return null;
  const b = textBox(t), w = Math.max(frameOut(t).w, b.x1 - b.x0), x = frameOut(t).w > b.x1 - b.x0 ? (-w * t.ha) / 2 : b.x0, m = (t.bg.k - 1) * t.h, c = Math.cos(t.rot), s = Math.sin(t.rot);
  return [pt(x - m, b.y0 - m), pt(x + w + m, b.y0 - m), pt(x + w + m, b.y1 + m), pt(x - m, b.y1 + m)].map(p => pt(t.p.x + p.x * c - p.y * s, t.p.y + p.x * s + p.y * c));
}

/** Góc chữ luôn đọc được từ dưới lên hoặc từ phải sang. */
export const readable = (a: number) => { const n = norm(a); return n > Math.PI / 2 + 1e-6 && n <= Math.PI * 1.5 + 1e-6 ? n - Math.PI : n > Math.PI ? n - TAU : n; };

export function dimValue(d: DimS): number {
  if (d.arc) return (d.lf ?? 1) * dist(d.p4!, d.p1) * dimArc(d).sw;
  if (d.kind === 'angular') return (dimArc(d).sw * 180) / Math.PI;
  const k = d.lf ?? 1;
  if (d.kind === 'linear') return k * Math.abs(dot(sub(d.p2, d.p1), polar(pt(0, 0), 1, d.rot)));
  if (d.kind === 'ordinate') return k * Math.abs(dot(sub(d.p1, d.p4!), polar(pt(0, 0), 1, d.rot)));
  return k * dist(d.p1, d.p2);
}
/** Cung của kích thước góc, luôn ngược chiều kim đồng hồ và đi qua p3. */
export function dimArc(d: DimS): ArcP {
  const c = d.p4!, a = ang(sub(d.p1, c)), b = ang(sub(d.p2, c)), q = ang(sub(d.p3, c)), first = norm(q - a) <= norm(b - a);
  return { k: 'a', c, r: dist(c, d.p3), a0: first ? a : b, sw: first ? norm(b - a) : norm(a - b) };
}
/** Hai đường tạo góc, nếu còn đúng với ba điểm của kích thước. */
export function angLines(d: DimS): [Pt, Pt, Pt, Pt] | null {
  const l = d.ln, c = d.p4; if (!l || !c || d.kind !== 'angular' || d.arc) return null;
  const T = 1e-7 * Math.max(1, ...l.flatMap(p => [Math.abs(p.x), Math.abs(p.y)])), on = (p: Pt, a: Pt, b: Pt) => dist(a, b) > 1e-9 && Math.abs(cross(sub(p, a), unit(sub(b, a)))) <= T * Math.max(1, dist(p, a) / dist(a, b));
  return on(d.p1, l[0], l[1]) && on(c, l[0], l[1]) && on(d.p2, l[2], l[3]) && on(c, l[2], l[3]) ? l : null;
}
/** Chọn trên hai đường (cắt nhau tại c) hai điểm thuộc hai tia ôm lấy q; null nếu song song. */
export function rays(c: Pt, l1: Pt[], l2: Pt[], q: Pt): [Pt, Pt] | null {
  const u = unit(sub(l1[1], l1[0])), v = unit(sub(l2[1], l2[0])), d = cross(u, v), w = sub(q, c);
  if (Math.abs(d) < 1e-9) return null;
  const end = (l: Pt[], u: Pt, s: number) => { const g = s < 0 ? -1 : 1, best = l.map(p => ({ p, t: g * dot(sub(p, c), u) })).sort((a, b) => b.t - a.t)[0]; return best.t > 1e-6 ? best.p : add(c, mul(u, g * len(w))); };
  return [end(l1, u, cross(w, v) / d), end(l2, v, cross(u, w) / d)];
}
export { dimGeo };
export type { DimGeo };

let boxes = new WeakMap<Shape, Box>(); FONTS.reset.push(() => { boxes = new WeakMap(); });
export function bbox(e: Shape): Box {
  let b = boxes.get(e);
  if (!b) boxes.set(e, (b = calcBox(e)));
  return b;
}
/** Mọi điểm điều khiển nằm trong khung của hai đầu: đường cong cũng vậy, không phải tìm cực trị. */
function calm(p: BezP) {
  const c = p.c, a = c[0], b = c[c.length - 1], x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
  return c.every(q => q.x >= x0 && q.x <= x1 && q.y >= y0 && q.y <= y1) && !p.w?.some(w => !(w > 0));
}
function calcBox(e: Shape): Box {
  if (e.type === 'line') return { x0: Math.min(e.a.x, e.b.x), y0: Math.min(e.a.y, e.b.y), x1: Math.max(e.a.x, e.b.x), y1: Math.max(e.a.y, e.b.y) };
  if (e.type === 'point') return boxOf([e.p]);
  if (e.type === 'text') return boxOf(textCorners(e));
  if (e.type === 'dim') { const g = dimGeo(e); return boxOf([...g.segs.flat(), ...g.deco.flat(), ...g.tris.flat(), ...[g.text, ...g.more].flatMap(textCorners), ...g.arcs.flatMap(a => Array.from({ length: 33 }, (_, i) => primAt(a, i / 32)))]); }
  if (e.type === 'leader') return leadBox(e);
  if (e.type === 'hatch') return boxOf(flatLoops(e).flat());
  if (e.type === 'insert') { const bs = expand(e).map(bbox); return bs.length ? boxOf(bs.flatMap(b => [pt(b.x0, b.y0), pt(b.x1, b.y1)])) : boxOf([e.p]); }
  const ps: Pt[] = isWide(e) ? bands(e).flat() : [];
  for (const p of prims(e)) {
    ps.push(primAt(p, 0), primAt(p, 1));
    if (p.k === 's' || (p.k === 'b' && calm(p))) continue;
    if (p.k === 'b' && !p.w && p.c.length === 4) { // bậc 3: đạo hàm là phương trình bậc hai
      for (const ax of ['x', 'y'] as const) {
        const [q0, q1, q2, q3] = p.c.map(q => q[ax]), a = q3 - 3 * q2 + 3 * q1 - q0, b = q0 - 2 * q1 + q2, c = q1 - q0, D = b * b - a * c;
        if (D < 0) continue;
        const r = -(b + (b < 0 ? -1 : 1) * Math.sqrt(D)); // dạng tránh trừ hai số gần nhau
        for (const t of [r / a, c / r]) if (t > 0 && t < 1) ps.push(primAt(p, t));
      }
      continue;
    }
    if (p.k === 'b') { // cực trị theo từng trục
      const N = 24;
      for (const ax of ['x', 'y'] as const) {
        let f0 = bezDeriv(p, 0)[ax];
        for (let i = 1; i <= N; i++) {
          const f1 = bezDeriv(p, i / N)[ax];
          if (f0 * f1 < 0) { let lo = (i - 1) / N, hi = i / N; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (bezDeriv(p, m)[ax] * f0 > 0) lo = m; else hi = m; } ps.push(primAt(p, lo)); }
          else if (!f1) ps.push(primAt(p, i / N));
          f0 = f1;
        }
      }
      continue;
    }
    const inSw = (t: number) => norm((t - p.a0) * Math.sign(p.sw)) <= Math.abs(p.sw);
    if (p.k === 'a') { for (let i = 0; i < 4; i++) { const t = (i * Math.PI) / 2; if (inSw(t)) ps.push(polar(p.c, p.r, t)); } }
    else {
      const mn = mul(perp(p.mj), p.ratio);
      for (const t of [Math.atan2(mn.x, p.mj.x), Math.atan2(mn.y, p.mj.y)]) for (const k of [t, t + Math.PI]) if (inSw(k)) ps.push(ellAt(p, k));
    }
  }
  return boxOf(ps);
}

function inQuad(c: Pt[], q: Pt) { return c.every((p, i) => cross(sub(c[(i + 1) % 4], p), sub(q, p)) >= 0); }
const segShapes = (g: DimGeo): Shape[] => [...g.segs.map(([a, b]) => line(a, b)), ...g.arcs.map(arcShape)];
export const arcShape = (p: ArcP): ArcS => ({ type: 'arc', c: p.c, r: p.r, a0: norm(p.sw > 0 ? p.a0 : p.a0 + p.sw), a1: norm(p.sw > 0 ? p.a0 + p.sw : p.a0) });

/** Khoảng cách từ q tới đối tượng, dùng khi chọn. */
export function hitDist(e: Shape, q: Pt): number {
  if (e.type === 'point') return dist(e.p, q);
  if (e.type === 'text') return inQuad(textCorners(e), q) ? 0 : Infinity;
  if (e.type === 'dim') { const g = dimGeo(e); return Math.min(hitDist(g.text, q), ...segShapes(g).map(s => nearest(s, q)!.d)); }
  if (e.type === 'leader') return Math.min(...leadParts(e).map(s => hitDist(s, q)), Infinity);
  if (e.type === 'hatch') return inHatch(e, q) ? 0 : Infinity;
  if (e.type === 'insert') { let d = Infinity; for (const c of expand(e)) if (overlap(bbox(c), { x0: q.x, y0: q.y, x1: q.x, y1: q.y }, d)) d = Math.min(d, hitDist(c, q)); return d; }
  const c = nearest(e, q)?.d ?? Infinity;
  return isWide(e) ? bands(e).reduce((d, b) => (inRing(b, q) ? 0 : Math.min(d, nearest(ringPoly(b), q)!.d)), c) : c;
}

/** Chân đường gióng của điểm đo p trên đường kích thước (ngang, đứng, song song). */
export function dimFoot(e: DimS, p: Pt): Pt {
  const u = e.kind === 'aligned' ? unit(sub(e.p2, e.p1)) : polar(pt(0, 0), 1, e.rot), n = e.ob === undefined ? perp(u) : polar(pt(0, 0), 1, e.ob), d = cross(n, u);
  return Math.abs(d) < 1e-9 ? p : add(p, mul(n, cross(sub(e.p3, p), u) / d));
}
/** Các điểm đo của kích thước. AutoCAD vẽ chúng thành điểm ẩn trong khối kích thước, nên khung chọn chạm vào một điểm là chọn được kích thước. */
export function dimPts(e: DimS): Pt[] {
  const o = e.p4 ? [e.p4] : []; if (e.kind === 'radius' || e.kind === 'diameter') return [e.p1, e.p2]; if (e.kind === 'ordinate') return [e.p1, e.p2, ...o];
  return e.kind === 'angular' ? [...(angLines(e) ?? [e.p1, e.p2, ...o]), e.p3] : [e.p1, e.p2, dimFoot(e, e.p2)];
}
/** Đối tượng so với đa giác hoặc đường gấp khúc v: in là nằm gọn bên trong, touch là nằm trong hoặc chạm, cut là chỉ tính chạm vào nét (chọn kiểu hàng rào). */
export function inPoly(e: Shape, v: Pt[], how: 'in' | 'touch' | 'cut'): boolean {
  const eb = bbox(e), vb = boxOf(v); if (e.type === 'dim' && how !== 'cut') { const on = (p: Pt) => inRing(v, p), ps = dimPts(e); if (how === 'in' ? !ps.every(on) : ps.some(on)) return how === 'touch'; } if (!overlap(eb, vb)) return false; if (how === 'in' && !(eb.x0 >= vb.x0 && eb.x1 <= vb.x1 && eb.y0 >= vb.y0 && eb.y1 <= vb.y1)) return false;
  const all = (es: Shape[]) => (how === 'in' ? es.length > 0 && es.every(c => inPoly(c, v, how)) : es.some(c => inPoly(c, v, how))), ring = (ps: Pt[]) => all([ringPoly(ps)]), has = (p: Pt) => how !== 'cut' && inRing(v, p);
  if (e.type === 'point') return how === 'cut' ? v.some((p, i) => i > 0 && nearest(line(v[i - 1], p), e.p)!.d < 1e-9) : has(e.p);
  if (e.type === 'dim') { const g = dimGeo(e); return all([...segShapes(g), ...(g.text.s ? [g.text as Shape] : [])]); }
  if (e.type === 'leader') return all(leadParts(e)); if (e.type === 'insert') { const c = expand(e); return c.length ? all(c) : has(e.p); }
  if (e.type === 'hatch') return all(e.loops.map((v): Shape => ({ type: 'poly', closed: true, v }))) || (how !== 'in' && inHatch(e, v[0]));
  if (e.type === 'text') { const c = textCorners(e); return ring(c) || (how !== 'in' && inQuad(c, v[0])); }
  if (isWide(e)) { const b = bands(e); if (how === 'in' ? b.every(ring) : b.some(r => ring(r) || inRing(r, v[0]))) return true; if (how === 'in') return false; }
  const ps = prims(e), es = v.slice(how === 'cut' ? 1 : 0).map((b, i): Prim => ({ k: 's', a: how === 'cut' ? v[i] : v[(i || v.length) - 1], b })), hit = ps.some(p => es.some(s => intersect(p, s).length > 0));
  return how === 'in' ? !hit && ps.length > 0 && ps.every(p => has(primAt(p, 0))) : hit || ps.some(p => has(primAt(p, 0)));
}
/** Đối tượng nằm trong (window) hoặc chạm (crossing) khung chọn. */
export function inWindow(e: Shape, b: Box, crossing: boolean): boolean {
  const eb = bbox(e); if (e.type === 'dim') { const ps = dimPts(e); if (crossing ? ps.some(p => inBox(b, p)) : !ps.every(p => inBox(b, p))) return crossing; }
  if (eb.x0 >= b.x0 && eb.x1 <= b.x1 && eb.y0 >= b.y0 && eb.y1 <= b.y1) return true;
  if (!crossing || !overlap(eb, b)) return false;
  if (e.type === 'dim') { const g = dimGeo(e); return segShapes(g).some(s => inWindow(s, b, true)) || inWindow(g.text, b, true); }
  if (e.type === 'leader') return leadParts(e).some(c => inWindow(c, b, true));
  if (e.type === 'insert') return expand(e).some(c => inWindow(c, b, true));
  if (e.type === 'hatch') return e.loops.some(v => inWindow({ type: 'poly', closed: true, v }, b, true)) || inHatch(e, pt(b.x0, b.y0));
  if (isWide(e) && bands(e).some(r => inWindow(ringPoly(r), b, true) || inRing(r, pt(b.x0, b.y0)))) return true;
  const cs = e.type === 'text' ? textCorners(e) : null;
  const ps = cs ? prims(poly(cs, true)) : prims(e), edges = boxSegs(b);
  return ps.some(p => inBox(b, primAt(p, 0)) || edges.some(s => intersect(p, s).length > 0)) || (!!cs && inQuad(cs, pt(b.x0, b.y0)));
}
