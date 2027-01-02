/** Nhóm đối tượng, ẩn tạm, và các lệnh AutoCAD bổ sung cho sửa hình, layer, chữ, kích thước, khối. */
import { withLift } from './lift';
import { unflip } from './table';
import { mlLines, mlStyle } from './mline';
import { tr } from './lang';
import { G, applied, askNum, askOpt, askPt, askFree, askText, circle, clone, deg, erased, isPt, moved, num, select, strip, swap, askAng, askDist, back } from './ask';
import { Pt, add, ang, cross, dist, dot, mid, mul, perp, polar, primAt, primTangent, pt, same, sub, unit, norm } from './geom';
import { DimS, Entity, PolyS, Shape, TextS, bbox, isClosed, line, nearest, poly, prims, readable, textBox, textCorners, uTol } from './entities';
import { Picked, isPick, pickAs, pickOne } from './commands2';
import { isDep } from './refs';
import { swapped } from './mtext';
import { explodeInsert, squashed, makeAtts, nameOf, badName as badBlock } from './blocks';
import { VARS, textH, tipName, TIPS, DimOver, DimStyle } from './dimstyle';
import { applyDim, badName, setDimStyles, setTextStyles } from './dimcmd';
import { mkSpline } from './spline';
import { flipW } from './width';
import { type CalVal, feedCal, parseCal, showCal } from './cal';
import { SNAP_NAMES } from './snap';
import { LWEIGHTS, nearLw } from './doc';
import type { Doc, Group } from './doc';
import { addDim } from './dimbond';
import { placed, swung } from './dimgeo';
import * as O from './ops';
import type { Cmd, Command } from './runner';
import { Runner, parseNum } from './runner';

const err = (s: string): never => { throw new O.OpError(s); };
const ids = (es: Entity[]) => es.map(e => e.id);
const isText = (e: Entity): e is Entity & TextS => e.type === 'text' && !e.tag;
const isDim = (e: Entity): e is Entity & DimS => e.type === 'dim';
function* texts(h: Runner, msg = tr('Chọn chữ, Enter để tiếp tục')): G<(Entity & TextS)[]> { const es = (yield* select(h, msg)).filter(isText); return es.length ? es : err(tr('Phần chọn không có chữ nào.')); }
function* dims(h: Runner, msg = tr('Chọn kích thước, Enter để tiếp tục')): G<(Entity & DimS)[]> { const es = (yield* select(h, msg)).filter(isDim); return es.length ? es : err(tr('Phần chọn không có kích thước nào.')); }
/** Hỏi thêm một lần chọn, dù đang có sẵn phần chọn. */
function* again(h: Runner, msg: string): G<Entity[]> { h.sel.clear(); yield { kind: 'select', msg }; return [...h.sel].flatMap(i => h.doc.get(i) ?? []); }

// ---------- Nhóm ----------
const label = (g: Group) => (g.anon ? tr`${g.name} (không tên)` : g.name);
const badGroup = (h: Runner, n: string) => (badName(n) || n.startsWith('*') ? err(tr('Tên nhóm trống hoặc có ký tự không hợp lệ.')) : h.doc.group(n) ? err(tr`Đã có nhóm "${n}".`) : n);
function* cGroup(h: Runner): Cmd {
  let name = '', desc = '';
  while (!h.sel.size || name || desc) {
    const a = yield { kind: 'select', msg: name ? tr`Chọn đối tượng cho nhóm "${name}", Enter để tạo` : tr('Chọn đối tượng cần gộp nhóm, Enter để tạo'), opts: { N: tr('Đặt tên'), D: tr('Mô tả') } };
    if (!a || !('opt' in a)) break;
    if (a.opt === 'N') { const n = yield* askText(tr('Tên nhóm')); if (n) name = badGroup(h, n); } else desc = (yield* askFree(tr('Mô tả nhóm'), desc)) ?? desc;
  }
  const es = [...h.sel].sort((a, b) => a - b);
  if (!es.length) return;
  const n = h.doc.addGroup(es, name, desc ? { desc } : {});
  h.log(tr`Đã tạo nhóm ${label(h.doc.group(n)!)} gồm ${es.length} đối tượng.`);
}
/** Nhóm của đối tượng được bấm, hoặc theo tên. */
function* askGroup(h: Runner, msg: string): G<Group | null> {
  const all = h.doc.groups; if (!all.length) err(tr('Bản vẽ chưa có nhóm nào.'));
  const byName = function* (from: readonly Group[]): G<Group | null> { const n = yield* askText(tr`Tên nhóm (${from.map(g => g.name).join(', ')})`, from[0].name); return n ? from.find(g => g.name.toLowerCase() === n.toLowerCase()) ?? err(tr`Không có nhóm "${n}".`) : null; };
  const own = [...new Set([...h.sel].flatMap(i => h.doc.groupsOf(i)))];
  if (own.length === 1) return own[0];
  if (own.length) return yield* byName(own);
  const a = yield* pickOne(h, msg, { opts: { N: tr('Theo tên') } });
  if (!a) return null;
  const gs = isPick(a) ? h.doc.groupsOf(a.e.id) : all;
  if (!gs.length) err(tr('Đối tượng này không nằm trong nhóm nào.'));
  return isPick(a) && gs.length === 1 ? gs[0] : yield* byName(gs);
}
const without = (h: Runner, g: Group) => h.doc.groups.filter(x => x.name !== g.name);
function* cUngroup(h: Runner): Cmd {
  const own = new Set([...h.sel].flatMap(i => h.doc.groupsOf(i)).map(g => g.name));
  if (!own.size) { const g = yield* askGroup(h, tr('Chọn nhóm cần bỏ')); if (!g) return; own.add(g.name); }
  h.doc.setGroups(h.doc.groups.filter(g => !own.has(g.name)));
  h.log(tr`Đã bỏ ${own.size} nhóm, đối tượng vẫn giữ nguyên.`);
}
function* cGroupEdit(h: Runner): Cmd {
  const g = yield* askGroup(h, tr('Chọn nhóm cần sửa'));
  if (!g) return;
  const o = yield* askOpt(tr`Nhóm ${label(g)}, ${g.ids.length} đối tượng`, { A: tr('Thêm đối tượng'), R: tr('Bớt đối tượng'), REN: tr('Đổi tên'), S: g.off ? tr('Chọn cả nhóm khi bấm') : tr('Không chọn cả nhóm khi bấm') }, 'A');
  const put = (p: Partial<Group>) => { const { anon, ...r } = g; h.doc.setGroups([...without(h, g), { ...r, ...(anon && !p.name && { anon }), ...p }]); };
  if (o === 'REN') { const n = yield* askText(tr('Tên mới'), g.anon ? undefined : g.name); if (!n || n === g.name) return; if (n.toLowerCase() !== g.name.toLowerCase()) badGroup(h, n); put({ name: n }); return; }
  if (o === 'S') { put({ off: g.off ? undefined : true }); return; }
  h.solo = true;
  try {
    const es = yield* again(h, o === 'A' ? tr('Chọn đối tượng cần thêm vào nhóm, Enter để tiếp tục') : tr('Chọn đối tượng cần bớt khỏi nhóm, Enter để tiếp tục')), set = new Set(ids(es));
    const now = o === 'A' ? [...new Set([...g.ids, ...set])] : g.ids.filter(i => !set.has(i));
    if (now.length) put({ ids: now }); else h.doc.setGroups(without(h, g));
    h.log(tr`Nhóm ${label(g)} còn ${now.length} đối tượng.`); h.sel.clear();
  } finally { h.solo = false; }
}
function* cPickStyle(h: Runner): Cmd { Runner.groupPick = !Runner.groupPick; h.log(Runner.groupPick ? tr('Bấm một đối tượng sẽ chọn cả nhóm.') : tr('Bấm một đối tượng chỉ chọn riêng nó.')); }

// ---------- Ẩn tạm ----------
function* cHide(h: Runner): Cmd { const es = yield* select(h, tr('Chọn đối tượng cần ẩn, Enter để tiếp tục')); if (!es.length) return; h.doc.setHidden([...h.doc.hidden, ...ids(es)]); h.sel.clear(); h.log(tr`Đã ẩn tạm ${es.length} đối tượng. Gõ UNISOLATE để hiện lại.`); }
function* cIsolate(h: Runner): Cmd {
  const es = yield* select(h, tr('Chọn đối tượng cần giữ lại, Enter để tiếp tục')), keep = new Set(ids(es));
  if (!es.length) return;
  h.doc.setHidden([...h.doc.hidden, ...h.doc.list().filter(e => !keep.has(e.id) && e.type !== 'viewport').map(e => e.id)]);
  h.log(tr`Chỉ hiện ${es.length} đối tượng. Gõ UNISOLATE để hiện lại.`);
}
function* cUnisolate(h: Runner): Cmd { const n = [...h.doc.hidden].filter(i => h.doc.get(i)).length; h.doc.setHidden([]); h.log(n ? tr`Đã hiện lại ${n} đối tượng.` : tr('Không có đối tượng nào đang ẩn tạm.')); }

// ---------- Sửa hình ----------
/** Đảo chiều đi của đường; null nếu loại này không có chiều. Cao độ từng điểm đi theo điểm của nó. */
export function reverse(e: Shape): Shape | null {
  const l = e.lift; if (l) { const r = reverse({ ...e, lift: undefined } as Shape), s = l.s && reverse(l.s); return r && withLift(r, { ...l, ...(e.type === 'line' && { z: l.z1, z1: l.z }), ...(l.zs && { zs: [...l.zs].reverse() }), ...(s && { s }) }); }
  if (e.type === 'line') return { ...e, a: e.b, b: e.a };
  if (e.type === 'poly') { const n = e.v.length; return { ...e, v: e.v.map((_, i) => { const k = n - 1 - i, s = e.v[(k - 1 + n) % n], end = !e.closed && !k; return { x: e.v[k].x, y: e.v[k].y, ...(e.v[k].z !== undefined && { z: e.v[k].z }), b: end ? 0 : -s.b, ...(!end && flipW(s)) }; }) }; }
  if (e.type === 'spline') { const m = e.knots[0] + e.knots[e.knots.length - 1]; return { ...e, c: [...e.c].reverse(), knots: e.knots.map(k => m - k).reverse(), ...(e.w && { w: [...e.w].reverse() }), ...(e.fit && { fit: [...e.fit].reverse() }), ...(e.tan && { tan: [e.tan[1] && mul(e.tan[1], -1), e.tan[0] && mul(e.tan[0], -1)] }) }; }
  return null;
}
function* cReverse(h: Runner): Cmd {
  let n = 0; for (const e of yield* select(h, tr('Chọn đường cần đảo chiều, Enter để tiếp tục'))) { const r = reverse(e); if (r) { h.doc.replace(e.id, r); n++; } }
  h.log(tr`Đã đảo chiều ${n} đường.`);
}
/** Đầu của đường nằm gần q và hướng đi ra khỏi đường. */
function endOf(e: Entity, q: Pt): { p: Pt; u: Pt } {
  const ps = prims(e), at = nearest(e, q);
  if (!ps.length || !at || isClosed(e) || e.type === 'xline') return err(tr('Hãy chọn một đường hở: đoạn thẳng, cung, đa tuyến hoặc spline.'));
  const last = at.u > ps.length / 2, k = last ? ps[ps.length - 1] : ps[0], s = last ? 1 : 0;
  return { p: primAt(k, s), u: unit(mul(primTangent(k, s), last ? 1 : -1)) };
}
export function blend(a: { p: Pt; u: Pt }, b: { p: Pt; u: Pt }): Shape { const L = dist(a.p, b.p) / 3; return mkSpline(3, [0, 0, 0, 0, 1, 1, 1, 1], [a.p, add(a.p, mul(a.u, L)), add(b.p, mul(b.u, L)), b.p])!; }
function* cBlend(h: Runner): Cmd {
  const a = yield* pickOne(h, tr('Chọn đường thứ nhất, bấm gần đầu cần nối')); if (!isPick(a)) return;
  const p = endOf(a.e, a.p), b = yield* pickOne(h, tr('Chọn đường thứ hai, bấm gần đầu cần nối')); if (!isPick(b)) return;
  const q = endOf(b.e, b.p); if (same(p.p, q.p)) err(tr('Hai đầu này đã chạm nhau.'));
  h.doc.add(blend(p, q), strip(a.e));
}
function* cBreakPoint(h: Runner): Cmd {
  const a = yield* pickOne(h, tr('Chọn đối tượng cần ngắt')); if (!isPick(a)) return;
  if (isClosed(a.e)) err(tr('Hình kín cần hai điểm ngắt khác nhau.'));
  const p = yield* askPt(tr('Điểm ngắt')); if (!isPt(p)) return;
  const parts = O.breakAt(a.e, p, p); if (parts.length < 2) err(tr('Điểm ngắt trùng đầu của đối tượng.'));
  swap(h, a.e, parts);
}
/** Các phần của e còn lại sau khi bỏ mọi thứ nằm cùng phía với q so với đường cắt; null nếu không cắt nhau. */
export function trimSide(e: Shape, edge: Shape, q: Pt): Shape[] | null {
  if (e.type === 'wipe' || e.type === 'image') return null;
  const us = O.cutsOf(e, [edge]), n = prims(e).length, side = O.sideOf(edge, q), loop = isClosed(e);
  if (us.length < (loop ? 2 : 1)) return null;
  const at = (u: number) => { const v = ((u % n) + n) % n, i = Math.min(n - 1, Math.floor(v)); return primAt(prims(e)[i], v - i); }, cuts = loop ? [...us, us[0] + n] : [0, ...us, n], out: Shape[] = [];
  let gone = false;
  for (let i = 1; i < cuts.length; i++) { const [u, v] = [cuts[i - 1], cuts[i]]; if (v - u <= uTol(e)) continue; if (O.sideOf(edge, at((u + v) / 2)) === side) gone = true; else out.push(O.subCurve(e, u, loop && v > n ? v - n : v)); }
  return gone ? out : null;
}
function* cExtrim(h: Runner): Cmd {
  const a = yield* pickOne(h, tr('Chọn đường làm biên cắt')); if (!isPick(a)) return;
  if (!prims(a.e).length) err(tr('Đối tượng này không làm biên cắt được.'));
  const q = yield* askPt(tr('Bấm về phía cần cắt bỏ'), { noSnap: true }); if (!isPt(q)) return;
  let n = 0;
  for (const e of h.doc.near(bbox(a.e), 1e-6)) { if (e.id === a.e.id || !h.doc.isEditable(e) || !prims(e).length || e.type === 'viewport') continue; const r = trimSide(e, a.e, q); if (r) { swap(h, e, r); n++; } }
  h.log(tr`Đã cắt ${n} đối tượng.`);
}
const DRAW: Partial<Record<Shape['type'], string>> = { line: 'LINE', circle: 'CIRCLE', arc: 'ARC', ellipse: 'ELLIPSE', poly: 'PLINE', spline: 'SPLINE', xline: 'XLINE', point: 'POINT', text: 'TEXT', hatch: 'HATCH', insert: 'INSERT', leader: 'MLEADER', wipe: 'WIPEOUT', image: 'IMAGEATTACH' };
const DRAWDIM: Record<DimS['kind'], string> = { linear: 'DIMLINEAR', aligned: 'DIMALIGNED', radius: 'DIMRADIUS', diameter: 'DIMDIAMETER', angular: 'DIMANGULAR', ordinate: 'DIMORDINATE' };
function* cAddSelected(h: Runner): Cmd {
  const one = h.sel.size === 1 ? h.doc.get([...h.sel][0]) : undefined, a = one ? { e: one } : yield* pickOne(h, tr('Chọn đối tượng mẫu'));
  if (!a || typeof a === 'string') return;
  const e = a.e, c = h.find(e.type === 'dim' ? (e.arc ? 'DIMARC' : DRAWDIM[e.kind]) : DRAW[e.type] ?? '')?.run ?? err(tr('Không vẽ thêm được loại đối tượng này.')), d = h.doc, was = { layer: d.current, color: d.color, ltype: d.ltype, lw: d.lw, lts: d.lts };
  h.sel.clear(); if (e.type === 'insert' && !e.def.tab) h.mem.block = nameOf(e.def); if (e.type === 'text') h.mem.textH = e.h; if (e.type === 'hatch') { h.mem.hatch = e.pattern; h.mem.hScale = e.scale; h.mem.hAngle = (e.angle - h.ucs.a) / deg; }
  const set = (p: typeof was) => { if (d.current !== p.layer) d.setCurrent(p.layer); d.color = p.color; d.ltype = p.ltype; d.lw = p.lw; d.lts = p.lts; };
  set({ layer: e.layer, color: e.color, ltype: e.ltype, lw: e.lw, lts: e.lts });
  try { yield* c(h); } finally { set(was); }
}
function* cOops(h: Runner): Cmd { const es = erased.get(h.doc), back = es ? h.doc.revive(es) : []; h.log(back.length ? tr`Đã trả lại ${back.length} đối tượng.` : tr('Không có gì để trả lại.'), !back.length); erased.delete(h.doc); }
function* cMocoro(h: Runner): Cmd {
  const es = yield* select(h); if (!es.length) return;
  const b = O.boundsOf(es as Shape[])!, first = yield* askPt(tr('Điểm gốc')); let o = isPt(first) ? first : mid(pt(b.x0, b.y0), pt(b.x1, b.y1));
  const now = () => es.flatMap(e => h.doc.get(e.id) ?? []), go = (m: O.Mat) => now().forEach(e => h.doc.replace(e.id, applied(e, m)));
  for (;;) {
    const k = yield* askOpt(tr('Việc cần làm với phần chọn'), { M: tr('Di chuyển'), C: tr('Sao chép'), R: tr('Xoay'), S: tr('Tỷ lệ'), B: tr('Điểm gốc'), X: tr('Xong') }, 'X');
    if (k === 'X') return;
    if (k === 'S') { const f = yield* askNum(tr('Hệ số tỷ lệ'), 1, v => v > 0); if (f) go(O.scaling(o, f)); continue; }
    if (k === 'R') { const a = yield* askPt(tr('Góc xoay (độ)'), { base: o, num: true, turn: true, preview: q => [line(o, q), ...moved(now(), O.rotation(o, ang(h.flat(sub(q, o)))))] }); if (a && !('opt' in a)) go(O.rotation(o, isPt(a) ? ang(h.flat(sub(a, o))) : a.num * deg)); continue; }
    const q = yield* askPt(k === 'B' ? tr('Điểm gốc') : tr('Điểm đến'), { base: o, ...(k !== 'B' && { preview: (q: Pt) => moved(now(), O.translate(sub(q, o))) }) });
    if (!isPt(q)) continue;
    if (k === 'M') go(O.translate(sub(q, o))); else if (k === 'C') { clone(h, now(), O.translate(sub(q, o))); continue; }
    o = q;
  }
}
let mlW = 20, mlJ = 'Z';
function* cMline(h: Runner): Cmd {
  const ps: Pt[] = [], show = (l: Pt[], c = false): Shape[] => { try { return l.length > 1 ? mlLines(l, mlW, mlJ, c, mlStyle(h.doc)).map(x => x.s) : []; } catch { return [poly(l, c)]; } };
  let closed = false;
  for (;;) {
    const a = yield* askPt(ps.length ? tr('Điểm tiếp theo, Enter để kết thúc') : tr`Điểm đầu (rộng ${num(mlW)}, căn ${mlJ})`, { ...(ps.length && { base: ps[ps.length - 1] }), opts: ps.length ? { U: tr('Lùi'), ...(ps.length > 2 && { C: tr('Đóng') }) } : { J: tr('Căn theo'), S: tr('Bề rộng') }, preview: q => show([...ps, q]) });
    if (!a) break;
    if (isPt(a)) { if (!ps.length || !same(a, ps[ps.length - 1])) ps.push(a); continue; }
    if (!('opt' in a)) continue;
    if (a.opt === 'U') ps.pop(); else if (a.opt === 'C') { closed = true; break; } else if (a.opt === 'S') mlW = (yield* askDist(h, tr('Khoảng cách hai nét'), mlW, v => v > 0))!; else mlJ = yield* askOpt(tr('Đường chỉ nằm ở'), { T: tr('Nét trên'), Z: tr('Tim', 'hai nét'), B: tr('Nét dưới') }, mlJ);
  }
  if (ps.length > 1) h.doc.addGroup(mlLines(ps, mlW, mlJ, closed, mlStyle(h.doc)).map(x => h.doc.add(x.s, x.p)));
}

// ---------- Thuộc tính và layer ----------
const layerNamed = (d: Doc, n: string) => d.layers.find(l => l.name.toLowerCase() === n.toLowerCase())?.name ?? err(tr`Không có layer "${n}".`);
const NONE = 'BYLAYER';
export function* askColor(def?: string): G<{ v?: number | string } | null> {
  const s = (yield* askText(tr('Màu: số 1-255, #rrggbb hoặc BYLAYER'), def ?? NONE))?.toUpperCase(); if (!s) return null;
  if (s === NONE) return {}; if (s === 'BYBLOCK') return { v: 0 };
  const named = ['RED', 'YELLOW', 'GREEN', 'CYAN', 'BLUE', 'MAGENTA', 'WHITE'].indexOf(s) + 1; if (named) return { v: named };
  return /^\d+$/.test(s) && +s >= 1 && +s <= 255 ? { v: +s } : /^#[0-9A-F]{6}$/.test(s) ? { v: s.toLowerCase() } : err(tr`Màu "${s}" không hợp lệ.`);
}
export function* askLtype(d: Doc, def?: string): G<{ v?: string } | null> {
  const s = (yield* askText(tr`Kiểu nét (${[NONE, ...Object.keys(d.ltypes)].join(', ')})`, def ?? NONE))?.toUpperCase(); if (!s) return null;
  return s === NONE ? {} : s === 'BYBLOCK' ? { v: s } : { v: Object.keys(d.ltypes).find(k => k.toUpperCase() === s) ?? err(tr`Không có kiểu nét "${s}".`) };
}
export function* askLw(def?: number): G<{ v?: number } | null> {
  const s = (yield* askText(tr`Bề dày nét theo mm (${LWEIGHTS.map(v => (v / 100).toFixed(2)).join(', ')}) hoặc BYLAYER`, def === undefined ? NONE : def === -2 ? 'BYBLOCK' : def < 0 ? 'DEFAULT' : String(def / 100)))?.toUpperCase(); if (!s) return null;
  const v = parseFloat(s); return s === NONE ? {} : s === 'BYBLOCK' ? { v: -2 } : s === 'DEFAULT' ? { v: -3 } : v >= 0 && v <= 2.11 ? { v: nearLw(Math.round(v * 100)) } : err(tr`Giá trị "${s}" không hợp lệ.`);
}
function* cColor(h: Runner): Cmd { const c = yield* askColor(h.doc.color === undefined ? undefined : h.doc.color === 0 ? 'BYBLOCK' : String(h.doc.color)); if (c) h.doc.color = c.v; }
function* cLinetype(h: Runner): Cmd { const c = yield* askLtype(h.doc, h.doc.ltype); if (c) h.doc.ltype = c.v; }
function* cLweight(h: Runner): Cmd { const c = yield* askLw(h.doc.lw); if (c) h.doc.lw = c.v; }
function* cCeltscale(h: Runner): Cmd { const v = yield* askNum(tr('Tỷ lệ kiểu nét của đối tượng vẽ mới'), h.doc.lts ?? 1, v => v > 0); if (v) h.doc.lts = v === 1 ? undefined : v; }
function* cChprop(h: Runner): Cmd {
  const es = yield* select(h); if (es.length) yield* props(h, es);
}
export function* props(h: Runner, es: Entity[]): Cmd {
  for (;;) {
    const o = yield* askOpt(tr('Thuộc tính cần đổi'), { C: tr('Màu'), LA: 'Layer', LT: tr('Kiểu nét'), LW: tr('Bề dày nét'), S: tr('Tỷ lệ kiểu nét'), T: tr('Độ dày'), X: tr('Xong') }, 'X');
    if (o === 'X') return;
    if (o === 'T') { if (yield* askNum(tr('Độ dày'), 0)) h.log(tr('HeronCAD vẽ phẳng nên không có độ dày; các đối tượng giữ nguyên.'), true); continue; }
    if (o === 'C') { const c = yield* askColor(); if (c) h.doc.setProps(ids(es), { color: c.v }); }
    else if (o === 'LT') { const c = yield* askLtype(h.doc); if (c) h.doc.setProps(ids(es), { ltype: c.v }); }
    else if (o === 'LW') { const c = yield* askLw(); if (c) h.doc.setProps(ids(es), { lw: c.v }); }
    else if (o === 'S') { const v = yield* askNum(tr('Tỷ lệ kiểu nét'), es.every(e => e.lts === es[0].lts) ? es[0].lts ?? 1 : undefined, v => v > 0); if (v) h.doc.setProps(ids(es), { lts: v }); }
    else { const n = yield* askText(tr('Tên layer'), es[0].layer); if (n) h.doc.setProps(ids(es), { layer: layerNamed(h.doc, n) }); }
  }
}
function* cByLayer(h: Runner): Cmd { const es = yield* select(h); h.doc.setProps(ids(es), { color: undefined, ltype: undefined, lw: undefined }); if (es.length) h.log(tr`Đã đưa màu, kiểu nét, bề dày của ${es.length} đối tượng về theo layer.`); }
function* cCopyToLayer(h: Runner): Cmd {
  const es = yield* select(h); if (!es.length) return;
  const a = yield* pickOne(h, tr('Chọn đối tượng trên layer đích'), { opts: { N: tr('Theo tên') } }); if (!a) return;
  let to: string; if (isPick(a)) to = a.e.layer; else { const n = yield* askText(tr('Tên layer'), h.doc.current); if (!n) return; to = layerNamed(h.doc, n); }
  h.doc.setProps(clone(h, es, O.translate(pt(0, 0))), { layer: to }); h.log(tr`Đã chép ${es.length} đối tượng sang layer ${to}.`);
}
function* cLayerP(h: Runner): Cmd { if (h.doc.layerBack()) h.log(tr('Đã trả thiết lập layer về trước lần đổi gần nhất.')); else h.log(tr('Không còn thay đổi layer nào để trả lại.'), true); }

// ---------- Chữ ----------
export const JUST: Record<string, [TextS['ha'], TextS['va']]> = { L: [0, 0], C: [1, 0], R: [2, 0], TL: [0, 3], TC: [1, 3], TR: [2, 3], ML: [0, 2], MC: [1, 2], MR: [2, 2], BL: [0, 1], BC: [1, 1], BR: [2, 1] };
const world = (t: TextS, x: number, y: number) => add(t.p, add(mul(polar(pt(0, 0), 1, t.rot), x), mul(polar(pt(0, 0), 1, t.rot + Math.PI / 2), y)));
/** Đổi cách căn mà chữ không xê dịch. */
export function justify<T extends TextS>(t: T, ha: TextS['ha'], va: TextS['va']): T { const b = textBox(t); return { ...t, ha, va, p: world(t, b.x0 + ((b.x1 - b.x0) * ha) / 2, va === 3 ? b.y1 : va === 2 ? (b.y0 + b.y1) / 2 : va === 1 ? b.y0 : b.y1 - t.h) }; }
function* cTjust(h: Runner): Cmd { const es = yield* texts(h), o = yield* askOpt(tr('Căn chữ theo'), Object.fromEntries(Object.keys(JUST).map(k => [k, k])), 'L'); es.forEach(e => h.doc.replace(e.id, justify(e, ...JUST[o]))); }
/** Gộp nhiều chữ thành một, dòng trên trước. */
export function mergeTexts(es: (Entity & TextS)[]): TextS {
  const r = es[0].rot, up = polar(pt(0, 0), 1, r + Math.PI / 2), x = polar(pt(0, 0), 1, r), tl = (t: TextS) => { const b = textBox(t); return world(t, b.x0, b.y1); }, k = es.map(e => ({ e, p: tl(e) })).sort((a, b) => { const d = dot(sub(b.p, a.p), up); return Math.abs(d) > a.e.h * 0.5 ? d : dot(sub(a.p, b.p), x); });
  const { fld, ...t } = k[0].e, left = Math.min(...k.map(a => dot(sub(a.p, k[0].p), x)));
  return { ...t, s: k.map(a => a.e.s).join('\n'), ha: 0, va: 3, p: add(k[0].p, mul(x, left)) };
}
function* cTxt2Mtxt(h: Runner): Cmd { const es = yield* texts(h); if (es.length < 2) err(tr('Cần chọn ít nhất hai chữ.')); const t = mergeTexts(es); h.doc.replace(es[0].id, t); h.doc.remove(ids(es.slice(1))); h.log(tr`Đã gộp ${es.length} chữ thành một.`); }
function* cTorient(h: Runner): Cmd {
  const es = yield* texts(h), s = yield* askText(tr('Góc chữ (độ), Enter để xoay về chiều dễ đọc')), a = s ? parseNum(s) ?? parseFloat(s) : NaN; if (s && Number.isNaN(a)) err(tr`Giá trị "${s}" không hợp lệ.`);
  for (const e of es) { const q = textCorners(e), c = mid(q[0], q[2]); h.doc.replace(e.id, O.transform(e as TextS, O.rotation(c, (s ? a * deg : readable(e.rot)) - e.rot))); }
}
function* cTcount(h: Runner): Cmd {
  const es = yield* texts(h), by = yield* askOpt(tr('Thứ tự đánh số'), { X: tr('Trái sang phải'), Y: tr('Trên xuống dưới'), S: tr('Theo thứ tự chọn') }, 'S'), a = yield* askNum(tr('Số đầu'), 1), d = yield* askNum(tr('Bước tăng'), 1); if (a === null || d === null) return;
  const how = yield* askOpt(tr('Đặt số'), { P: tr('Trước chữ'), S: tr('Sau chữ'), O: tr('Thay chữ') }, 'P'), order = by === 'X' ? [...es].sort((p, q) => p.p.x - q.p.x) : by === 'Y' ? [...es].sort((p, q) => q.p.y - p.p.y) : [...h.sel].flatMap(i => es.find(e => e.id === i) ?? []);
  order.forEach((e, i) => { const n = num(a + i * d), { fld, ...t } = e; h.doc.replace(e.id, swapped(t, s => (how === 'O' ? n : how === 'P' ? `${n} ${s}` : `${s} ${n}`))); });
}
function* cTcircle(h: Runner): Cmd {
  const es = yield* texts(h), k = yield* askNum(tr('Khoảng hở so với chiều cao chữ'), 0.35, v => v >= 0), o = yield* askOpt(tr('Khung quanh chữ'), { C: tr('Tròn'), R: tr('Chữ nhật'), S: tr('Hai đầu tròn') }, 'C');
  for (const e of es) {
    const b = textBox(e), g = k! * e.h, x0 = b.x0 - g, x1 = b.x1 + g, y0 = b.y0 - g, y1 = b.y1 + g, m = (y0 + y1) / 2, q = (y1 - y0) / 2, P = (x: number, y: number) => world(e, x, y);
    h.doc.add(o === 'C' ? circle(P((b.x0 + b.x1) / 2, m), Math.hypot(b.x1 - b.x0, b.y1 - b.y0) / 2 + g) : o === 'R' ? poly([P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)], true) : { type: 'poly', closed: true, v: [{ ...P(b.x0, m - q), b: 0 }, { ...P(b.x1, m - q), b: 1 }, { ...P(b.x1, m + q), b: 0 }, { ...P(b.x0, m + q), b: 1 }] }, strip(e));
  }
}
function* cTextFit(h: Runner): Cmd {
  const a = yield* pickOne(h, tr('Chọn chữ cần co giãn')); if (!isPick(a)) return; const e = a.e; if (!isText(e)) return err(tr('Phần chọn không có chữ nào.'));
  const b = textBox(e), o = world(e, b.x0, b.y0), u = polar(pt(0, 0), 1, e.rot), w = b.x1 - b.x0, fit = (q: Pt): TextS | null => { const l = dot(sub(q, o), u); if (l < w * 0.05) return null; const t = { ...e, wf: ((e.wf ?? 1) * l) / w }, n = textBox(t); return { ...t, p: add(t.p, mul(u, b.x0 - n.x0)) }; };
  const q = yield* askPt(tr('Điểm cuối mới của chữ'), { base: o, preview: q => { const t = fit(q); return t ? [t] : []; } }); if (isPt(q)) h.doc.replace(e.id, fit(q) ?? err(tr('Chữ quá ngắn.')));
}

// ---------- Kích thước ----------
function* cDimArc(h: Runner): Cmd {
  const bend = (a: Picked) => { const ps = prims(a.e), k = ps[Math.min(ps.length - 1, Math.floor(nearest(a.e, a.p)?.u ?? 0))]; return a.e.type === 'circle' || k?.k !== 'a' ? null : k; };
  const a = yield* pickAs(h, tr('Chọn cung cần ghi chiều dài'), bend, tr('Hãy chọn một cung tròn hoặc đoạn cong của đa tuyến.')); if (!isPick(a)) return;
  const k = a.v;
  const full = Math.abs(k.sw), from = k.sw > 0 ? k.a0 : k.a0 + k.sw; let a0 = from, sw = full, part = false, lead = false; const { h: th, ds, ov, st, lf, dec } = h.doc.dimProps('aligned');
  // Đặt ngoài góc của cung thì ghi phần còn lại của vòng tròn, như AutoCAD
  const at = (a: number) => polar(k.c, k.r, a), mk = (q: Pt): DimS => ({ type: 'dim', kind: 'angular', arc: true, ...((part || lead) && { x: { ...(lead && { lead }), ...(part && { part }) } }), p1: at(a0), p2: at(a0 + sw), p3: polar(k.c, Math.max(dist(k.c, q), 1e-6), a0 + sw / 2 + (norm(ang(sub(q, k.c)) - a0) > sw + 1e-9 ? Math.PI : 0)), p4: k.c, rot: 0, h: th, dec, ds, ...(ov && { ov }), ...(st && { st }), ...(lf !== undefined && { lf }) });
  for (;;) {
    const q = yield* askPt(tr('Vị trí đường kích thước'), { noSnap: true, opts: { P: tr('Một phần cung'), ...(full > Math.PI / 2 && { L: lead ? tr('Bỏ đường dẫn') : tr('Đường dẫn') }) }, preview: q => [mk(q)] });
    if (isPt(q)) { addDim(h.doc, mk(q)); return; } if (!q || !('opt' in q)) return;
    if (q.opt === 'L') { lead = !lead; continue; }
    // Hai điểm được chiếu lên cung, theo thứ tự nào cũng được
    const on = (p: Pt) => { const t = norm(ang(sub(p, k.c)) - from); return t <= full ? t : t - full < 2 * Math.PI - t ? full : 0; };
    const u = yield* askPt(tr('Điểm đầu của phần cung')); if (!isPt(u)) return; const v = yield* askPt(tr('Điểm cuối của phần cung')); if (!isPt(v)) return;
    const [s, e] = [on(u), on(v)].sort((x, y) => x - y); if (e - s < 1e-6) { h.log(tr('Hai điểm trùng nhau trên cung.'), true); continue; }
    a0 = from + s; sw = e - s; part = true;
  }
}
const straightDim = (e: Entity): e is Entity & DimS => isDim(e) && (e.kind === 'linear' || e.kind === 'aligned');
const dirOf = (d: DimS) => (d.kind === 'linear' ? polar(pt(0, 0), 1, d.rot) : unit(sub(d.p2, d.p1)));
function* cDimSpace(h: Runner): Cmd {
  const a = yield* pickOne(h, tr('Chọn kích thước làm chuẩn')); if (!isPick(a)) return; const b = a.e; if (!straightDim(b)) return err(tr('Hãy chọn một kích thước thẳng.'));
  const u = dirOf(b), n = perp(u), es = (yield* again(h, tr('Chọn các kích thước cần giãn đều, Enter để tiếp tục'))).filter(straightDim).filter(e => e.id !== b.id && Math.abs(cross(dirOf(e), u)) < 1e-6); if (!es.length) err(tr('Không có kích thước nào song song với kích thước chuẩn.'));
  const s = yield* askText(tr('Khoảng cách, A là tự động (hai lần cỡ chữ), 0 là thẳng hàng'), 'A'); if (!s) return;
  const g = /^a$/i.test(s) ? b.h * 2 : parseNum(s) ?? parseFloat(s); if (!(g >= 0)) err(tr`Giá trị "${s}" không hợp lệ.`);
  const off = (e: DimS) => dot(sub(e.p3, b.p3), n);
  for (const side of [1, -1]) es.filter(e => (off(e) >= 0 ? 1 : -1) === side).sort((p, q) => Math.abs(off(p)) - Math.abs(off(q))).forEach((e, i) => { const v = mul(n, side * g * (i + 1) - off(e)); h.doc.replace(e.id, { ...e, p3: add(e.p3, v), ...(e.tp && { tp: add(e.tp, v) }) }); });
}
const home = <T extends DimS>(e: T): T => { const { tp, ta, ...g } = e; return g as T; };
/** Góc chữ; 0 là trả về hướng mặc định, như AutoCAD. */
const leaned = (e: DimS, v: number, h: Runner): DimS => { const { ta, ...g } = e; return v ? { ...g, ta: norm(v * deg + h.ucs.a) } : g; };
function* cDimTedit(h: Runner): Cmd {
  const one = h.sel.size === 1 ? h.doc.get([...h.sel][0]) : undefined, a = one ? { e: one } : yield* pickOne(h, tr('Chọn kích thước')); if (!a || typeof a === 'string') return;
  const e = a.e; if (!isDim(e) || e.kind === 'ordinate') return err(tr('Hãy chọn một kích thước.'));
  const put = (q: Pt) => (e.kind === 'radius' || e.kind === 'diameter' ? (e.x?.jog ? swung(e, q) : O.moveDimText(e, q)) : O.third(placed(e, q)));
  const q = yield* askPt(tr('Vị trí mới của chữ'), { noSnap: true, opts: { L: tr('Trái'), R: tr('Phải'), C: tr('Giữa'), H: tr('Về chỗ cũ'), A: tr('Góc') }, preview: q => [put(q)] }); if (!q) return;
  if (isPt(q)) { h.doc.replace(e.id, put(q)); return; }
  if (!('opt' in q)) return;
  if (q.opt === 'A') { const v = yield* askAng(h, tr('Góc chữ (độ)'), 0); if (v !== null) h.doc.replace(e.id, leaned(e, v, h)); return; }
  h.doc.replace(e.id, q.opt === 'H' ? home(e) : { ...home(e), ov: { ...e.ov, just: q.opt === 'L' ? 1 : q.opt === 'R' ? 2 : 0 } });
}
function* cDimEdit(h: Runner): Cmd {
  const o = yield* askOpt(tr('Sửa kích thước'), { H: tr('Chữ về chỗ cũ'), N: tr('Chữ mới'), R: tr('Xoay chữ'), O: tr('Nghiêng đường gióng') }, 'H');
  const s = o === 'N' ? yield* askFree(tr('Chữ kích thước (<> là giá trị đo)'), '<>') : null, v = o === 'R' ? yield* askAng(h, tr('Góc chữ (độ)'), 0) : null;
  const es = yield* dims(h), w = o === 'O' ? (yield* askAng(h, tr('Góc đường gióng so với trục X (độ), 0 để trở lại vuông góc'), 0)) ?? 0 : 0;
  for (const e of es) {
    if (o === 'H') h.doc.replace(e.id, home(e)); else if (o === 'N') { const { text, ...g } = e; h.doc.replace(e.id, s && s !== '<>' ? { ...g, text: s } : (g as DimS)); }
    else if (o === 'R') h.doc.replace(e.id, leaned(e, v ?? 0, h)); else if (straightDim(e)) { const { ob, ...g } = e; h.doc.replace(e.id, w ? { ...g, ob: w * deg + h.ucs.a } : (g as DimS)); }
  }
}
/** Đặt riêng một biến cho một kích thước. */
export function override(e: DimS, v: (typeof VARS)[number], x: DimOver[keyof DimOver]): DimS {
  const s: DimStyle = { ...e.ds!, ...e.ov }, k = v.k;
  if (k === 'txt' || k === 'scale') { const n = { ...s, [k]: x } as DimStyle; return { ...e, h: k === 'scale' ? (e.h * (n.scale || 1)) / (s.scale || 1) : textH(n), ...(k === 'scale' && { ov: { ...e.ov, scale: x as number } }) }; }
  if (k === 'dec' || k === 'adec') return (k === 'adec') === (e.kind === 'angular' && !e.arc) ? { ...e, dec: x as number } : e;
  if (k === 'lfac') return e.kind === 'angular' && !e.arc ? e : { ...e, lf: x as number };
  if (k === 'st') return { ...e, st: x as DimS['st'] };
  return { ...e, ov: { ...e.ov, [k]: x } };
}
function* cDimOverride(h: Runner): Cmd {
  const put: [(typeof VARS)[number], DimOver[keyof DimOver]][] = []; let clear = false;
  for (;;) {
    const n = (yield* askText(put.length ? tr('Biến tiếp theo, Enter để chọn kích thước') : tr('Tên biến cần đặt riêng (ví dụ DIMTXT), C để xóa các giá trị đặt riêng'), ''))?.toUpperCase(); if (!n) { if (put.length) break; return; }
    if (n === 'C' && !put.length) { clear = true; break; }
    const v = VARS.find(x => x.v === n || x.v === 'DIM' + n) ?? err(tr`Không có biến kích thước "${n}".`), now = h.dim[v.k as keyof DimStyle], s = yield* askText(`${v.label} (${v.v})`, v.t === 'y' ? h.dim.st?.name ?? 'Standard' : v.t === 't' ? tipName(now as string) || '.' : String(now) || '.'); if (!s) continue;
    if (v.t === 'y') put.push([v, h.doc.styles.find(x => x.name.toLowerCase() === s.toLowerCase()) ?? err(tr('Không có kiểu chữ này. Dùng ST để tạo.'))]);
    else if (v.t === 't') put.push([v, s === '.' ? '' : TIPS.find(t => t[0] === s.toUpperCase() || t[0] === '_' + s.toUpperCase())?.[0] ?? h.doc.block(s)?.name.toUpperCase() ?? err(tr`Giá trị "${s}" không hợp lệ.`)]);
    else if (v.t === 's') put.push([v, s === '.' ? '' : s]);
    else { const x = Number(s), [lo, hi] = v.t === 'b' ? [0, 1] : [v.min ?? -Infinity, v.max ?? Infinity]; if (!(x >= lo && x <= hi) || (v.t !== 'r' && !Number.isInteger(x))) err(tr`Giá trị "${s}" không hợp lệ.`); put.push([v, x]); }
  }
  const es = yield* dims(h);
  if (clear) { const over = h.doc.dimOver; h.doc.dimOver = {}; try { for (const e of es) { const cur = h.doc.dimStyle; h.doc.dimStyle = e.ds?.name.replace(/\$\d$/, '') ?? cur; applyDim(h.doc, [e.id]); h.doc.dimStyle = cur; } } finally { h.doc.dimOver = over; } } else es.forEach(e => h.doc.replace(e.id, put.reduce((d, [v, x]) => override(d, v, x), e as DimS)));
  h.log(tr`Đã áp dụng cho ${es.length} kích thước.`);
}
function* cDimUpdate(h: Runner): Cmd { const es = yield* dims(h); h.log(tr`Đã áp dụng cho ${applyDim(h.doc, ids(es))} kích thước.`); }

// ---------- Khối và tên ----------
function* cBurst(h: Runner): Cmd {
  let n = 0; for (const e of yield* select(h, tr('Chọn khối cần phá, Enter để tiếp tục'))) if (e.type === 'insert' && !e.def.tab && !e.def.tol && !e.def.xref) { const src: (Entity | undefined)[] = []; h.doc.flattened += squashed(e as Shape); swapAll(h, e, explodeInsert(e, false, src).map(c => h.doc.fixed(c)), src); n++; }
  h.log(tr`Đã phá ${n} khối, giá trị thuộc tính thành chữ.`);
}
const swapAll = (h: Runner, e: Entity, parts: Entity[], src: (Entity | undefined)[] = []) => { const to = parts.map((p, i) => h.doc.add(src[i] ? unflip(p as Shape, src[i] as Shape) : (p as Shape), strip(p))); h.doc.joinGroups(e.id, to); h.doc.remove(e.id); back(h, src, to); };
function* cAttSync(h: Runner): Cmd {
  const a = yield* pickOne(h, tr('Chọn một khối có thuộc tính')); if (!isPick(a)) return; const b = a.e; if (b.type !== 'insert' || !b.def.ents.some(e => e.type === 'text' && e.tag)) return err(tr('Khối này không có thuộc tính.'));
  let n = 0; for (const e of h.doc.every()) if (e.type === 'insert' && nameOf(e.def) === nameOf(b.def) && h.doc.isEditable(e)) { h.doc.replace(e.id, { ...e, att: makeAtts(e, (t, v) => e.att?.find(x => x.tag === t)?.s ?? v) }); n++; }
  h.log(tr`Đã cập nhật thuộc tính của ${n} lần chèn khối ${nameOf(b.def)}.`);
}
function* cRename(h: Runner): Cmd {
  const d = h.doc, o = yield* askOpt(tr('Đổi tên loại nào'), { B: tr('Khối'), LA: 'Layer', S: tr('Kiểu chữ'), D: tr('Kiểu kích thước'), LO: 'Layout', G: tr('Nhóm') }, 'B');
  const all = { B: d.blocks.filter(b => !b.xref).map(b => b.name), LA: d.layers.map(l => l.name).filter(n => n !== '0' && !isDep(n)), S: d.styles.map(s => s.name).filter(n => n !== 'Standard'), D: d.dimStyles.map(s => s.name).filter(n => n !== 'Standard' && !/\$\d$/.test(n)), LO: d.layouts.map(l => l.name), G: d.groups.map(g => g.name) }[o]!;
  if (!all.length) err(tr('Không có tên nào đổi được.'));
  const a = yield* askText(tr`Tên cũ (${all.slice(0, 40).join(', ')})`); if (!a) return; const old = all.find(n => n.toLowerCase() === a.toLowerCase()) ?? err(tr`Không có tên "${a}".`);
  const n = yield* askText(tr('Tên mới'), old); if (!n || n === old) return;
  const taken = all.some(x => x !== old && x.toLowerCase() === n.toLowerCase()) || (o !== 'B' && o !== 'G' && o !== 'LO' && n.toLowerCase() === (o === 'LA' ? '0' : 'standard')), bad = o === 'B' ? badBlock(n) : o === 'LO' ? d.badLayout(n, d.layouts.find(l => l.name === old)!.id) : badName(n) ? tr('Tên trống, có ký tự không dùng được, hoặc đã tồn tại.') : null;
  if (bad || taken) err(bad || tr('Tên trống, có ký tự không dùng được, hoặc đã tồn tại.'));
  if (o === 'B') { d.renameBlock(old, n); if (h.mem.block === old) h.mem.block = n; }
  else if (o === 'LA') d.updateLayer(old, { name: n }); else if (o === 'LO') d.updateLayout(d.layouts.find(l => l.name === old)!.id, { name: n });
  else if (o === 'G') d.setGroups(d.groups.map(g => { if (g.name !== old) return g; const { anon, ...r } = g; return { ...r, name: n }; }));
  else if (o === 'S') { const s = d.styles.find(s => s.name === old)!, t = { ...s, name: n }; setTextStyles(d, d.styles.map(x => (x === s ? t : x)), new Map([[t, s]])); }
  else { const m = new Map<DimStyle, DimStyle>(), l = d.dimStyles.map(s => { if (s.name !== old && !s.name.startsWith(old + '$')) return s; const t = { ...s, name: n + s.name.slice(old.length) }; m.set(t, s); return t; }), cur = d.dimStyle === old; setDimStyles(d, l, m); if (cur) d.dimStyle = n; }
  h.log(tr`Đã đổi tên ${old} thành ${n}.`);
}

// ---------- Tiện ích ----------
/** Biến đặt trong CAL (r1=25), giữ tới khi đóng chương trình. */
const calVars = new Map<string, CalVal>();
/** Bán kính của đường tròn, cung hoặc đoạn cong đa tuyến được bấm. */
function* askRad(h: Runner, msg: string): G<number | null> {
  for (;;) {
    const a = yield { kind: 'pick', msg }; if (!a || !('id' in a)) return null;
    const e = h.doc.get(a.id), n = e && nearest(e, a.p), ps = n ? prims(e) : [], p = ps[Math.min(ps.length - 1, Math.floor(n?.u ?? 0))]; if (p?.k === 'a') return p.r;
    h.log(tr('Hãy bấm đường tròn, cung hoặc đoạn cong của đa tuyến.'), true);
  }
}
/** Tính một biểu thức. Chạy giữa lệnh khác thì kết quả trả lời luôn cho lệnh đó. */
function* cCal(h: Runner): Cmd {
  const sub = h.nested, q = sub ? '>> ' : '';
  for (;;) {
    const s = yield* askFree(q + tr('Biểu thức cần tính')); if (!s) return;
    try {
      const last = h.inU(h.last), e = parseCal(s), got: CalVal[] = [];
      for (const [i, k] of e.asks.entries()) {
        const at = e.asks.length > 1 ? ` (${i + 1}/${e.asks.length})` : '';
        if (k === 'rad') { const r = yield* askRad(h, q + tr('Bấm đường tròn hoặc cung để lấy bán kính') + at); if (r === null) return; got.push(r); continue; }
        if (k !== 'cur') h.snapOnce = k;
        const a = yield { kind: 'point', msg: q + (k === 'cur' ? tr('Chỉ một điểm') : tr`Bắt điểm: ${SNAP_NAMES[k]}`) + at }; if (!a || !('pt' in a)) return; got.push(h.inU(a.pt));
      }
      const v = e.run({ got, last, vars: calVars }); if (e.set) calVars.set(e.set, v);
      h.log(`${s} = ${showCal(v)}`); if (sub) h.yields = feedCal(v); return;
    } catch (x) { if (!(x instanceof O.OpError) || h.scripted) throw x; h.log(x.message, true); }
  }
}
function* cSelect(h: Runner): Cmd { const es = yield* select(h); h.used = null; h.log(tr`Đang chọn ${es.length} đối tượng.`); }
function* cMultiple(h: Runner): Cmd {
  const n = yield* askText(tr('Tên lệnh cần lặp lại')); if (!n) return; const c = h.find(n); if (!c?.run || c.name === 'MULTIPLE') return err(tr`Không lặp được lệnh "${n}".`);
  for (;;) { h.sel.clear(); const g = c.run(h); let r = g.next(), asked = false; try { while (!r.done) { asked = true; r = g.next(yield r.value); } } finally { g.return(); } if (!asked) return; }
}
function* cSetvar(h: Runner): Cmd { const n = yield* askText(tr('Tên biến')); if (!n) return; const c = h.find(n); if (!c?.run || c.group !== tr('Biến')) return err(tr`Không có biến "${n}".`); yield* c.run(h); }
function* cStatus(h: Runner): Cmd {
  const d = h.doc, b = O.boundsOf(d.visible() as Shape[]);
  h.log(tr`${d.every().length} đối tượng, ${d.layers.length} layer, ${d.blocks.length} khối, ${d.groups.length} nhóm, ${d.layouts.length} layout`);
  if (b) h.log(tr`Phạm vi: (${num(b.x0)}, ${num(b.y0)}) đến (${num(b.x1)}, ${num(b.y1)})`);
  h.log(tr`Layer hiện hành: ${d.current}`);
}
/** Đưa mọi đối tượng thuộc loại ra trước hoặc sau. */
const orderAll = (f: (e: Entity) => boolean, where: 'front' | 'back') => function* (h: Runner): Cmd { const l = h.doc.visible().filter(e => h.doc.isEditable(e) && f(e)); if (l.length) h.doc.order(ids(l), where); h.sel.clear(); h.log(tr`Đã đổi thứ tự vẽ của ${l.length} đối tượng.`); };

const M = tr('Hiệu chỉnh'), T = tr('Công cụ'), K = tr('Kích thước'), D = tr('Vẽ'), L = 'Layer', B = tr('Khối');
const c = (name: string, aliases: string[], label: string, group: string, run: (h: Runner) => Cmd, key?: string): Command => ({ name, aliases, label, group, run, ...(key && { key }) });
export const MORE8: Command[] = [
  c('GROUP', ['G', 'CLASSICGROUP'], tr('Nhóm'), M, cGroup), c('UNGROUP', [], tr('Bỏ nhóm'), M, cUngroup), c('GROUPEDIT', [], tr('Sửa nhóm'), M, cGroupEdit), c('PICKSTYLE', [], tr('Bật/tắt chọn cả nhóm'), T, cPickStyle, 'Ctrl+H'),
  c('HIDEOBJECTS', ['HIDE'], tr('Ẩn đối tượng'), T, cHide), c('ISOLATEOBJECTS', ['ISOLATE'], tr('Cô lập đối tượng'), T, cIsolate), c('UNISOLATEOBJECTS', ['UNISOLATE', 'UNHIDE'], tr('Hiện lại đối tượng'), T, cUnisolate),
  c('REVERSE', [], tr('Đảo chiều đường'), M, cReverse), c('BLEND', ['BLE'], tr('Nối cong trơn'), M, cBlend), c('BREAKATPOINT', [], tr('Ngắt tại một điểm'), M, cBreakPoint), c('EXTRIM', [], tr('Cắt mọi thứ ở một phía'), M, cExtrim),
  c('MOCORO', [], tr('Dời, chép, xoay, tỷ lệ'), M, cMocoro), c('OOPS', [], tr('Trả lại phần vừa xóa'), M, cOops), c('ADDSELECTED', [], tr('Vẽ thêm như mẫu'), D, cAddSelected), c('MLINE', ['ML'], tr('Nét đôi'), D, cMline),
  c('CELTSCALE', [], tr('Tỷ lệ kiểu nét hiện hành'), T, cCeltscale), c('CHPROP', [], tr('Đổi thuộc tính'), M, cChprop), c('SETBYLAYER', [], tr('Đưa về theo layer'), M, cByLayer), c('COLOR', ['COL', 'COLOUR', 'DDCOLOR', '-COLOR', 'CECOLOR'], tr('Màu hiện hành'), T, cColor), c('LINETYPE', ['LT', 'LTYPE', 'CELTYPE'], tr('Kiểu nét hiện hành'), T, cLinetype), c('LWEIGHT', ['LW', 'LINEWEIGHT'], tr('Bề dày nét hiện hành'), T, cLweight),
  c('COPYTOLAYER', [], tr('Chép sang layer'), L, cCopyToLayer), c('LAYERP', [], tr('Trả layer về trước'), L, cLayerP),
  c('TJUST', ['JUSTIFYTEXT'], tr('Đổi cách căn chữ'), M, cTjust), c('TXT2MTXT', [], tr('Gộp chữ thành đoạn'), M, cTxt2Mtxt), c('TORIENT', [], tr('Xoay chữ dễ đọc'), M, cTorient), c('TCOUNT', [], tr('Đánh số chữ'), M, cTcount), c('TCIRCLE', [], tr('Khung quanh chữ'), M, cTcircle), c('TEXTFIT', [], tr('Co giãn chữ'), M, cTextFit),
  c('DIMARC', ['DAR'], tr('Chiều dài cung'), K, cDimArc), c('DIMSPACE', [], tr('Giãn đều kích thước'), K, cDimSpace), c('DIMTEDIT', ['DIMTED'], tr('Dời chữ kích thước'), K, cDimTedit), c('DIMEDIT', ['DED', 'DIMED'], tr('Sửa kích thước', 'lệnh'), K, cDimEdit), c('DIMOVERRIDE', ['DOV', 'DIMOVER'], tr('Đặt riêng biến kích thước'), K, cDimOverride), c('DIMUPDATE', [], tr('Cập nhật theo kiểu'), K, cDimUpdate),
  c('BURST', [], tr('Phá khối giữ thuộc tính'), B, cBurst), c('ATTSYNC', [], tr('Đồng bộ thuộc tính khối'), B, cAttSync), c('RENAME', ['REN'], tr('Đổi tên', 'lệnh'), T, cRename),
  c('HATCHTOBACK', [], tr('Đưa gạch ra sau'), M, orderAll(e => e.type === 'hatch', 'back')), c('TEXTTOFRONT', [], tr('Đưa chữ ra trước'), M, orderAll(e => e.type === 'text' || e.type === 'dim' || e.type === 'leader', 'front')),
  { ...c('CAL', ['QUICKCALC', 'QC'], tr('Máy tính'), T, cCal), over: true }, c('SELECT', [], tr('Chọn đối tượng'), T, cSelect), c('MULTIPLE', [], tr('Lặp lại một lệnh'), T, cMultiple), c('SETVAR', ['SET'], tr('Đặt biến'), T, cSetvar), c('STATUS', [], tr('Tình trạng bản vẽ'), T, cStatus),
];
