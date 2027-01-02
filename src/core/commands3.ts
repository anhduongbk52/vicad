/** Lệnh nhóm ba: chép nét trong khối, sửa gạch, thứ tự vẽ, layer, kích thước nhanh và tọa độ. */
import { turned } from './tiles';
import { isDep } from './refs';
import { tr } from './lang';
import { Pt, add, dot, mul, polar, pt, sub, unit, same } from './geom';
import { DimS, Entity, HatchS, Shape } from './entities';
import { flatOf } from './ucs';
import { addDim } from './dimbond';
import * as O from './ops';
import { G, askNum, askOpt, askPt, deg, isPt, num, select, strip, askAng, nested, DIMOPTS, DimOwn, dimOwn } from './ask';
import { PATTERNS, hatchSegs, restyle } from './hatch';
import type { Cmd, Command, Runner } from './runner';

const askText = function* (msg: string, def?: string): G<string | null> { const a = yield { kind: 'text', msg, def }; return a && 'text' in a ? a.text.trim() : null; };

// ---------- NCOPY ----------
/** Nét lấy từ bản vẽ tham chiếu: layer, kiểu nét TEN|X không đứng riêng được nên thành TEN$0$X, như AutoCAD. */
function free(h: Runner, p: ReturnType<typeof strip>): typeof p {
  const own = (n: string) => n.replace(/\|/g, '$0$$'), lt = (n: string) => { const t = own(n).toUpperCase(); if (t !== n) h.doc.ltypes[t] ??= h.doc.ltypes[n] ?? []; return t; };
  if (isDep(p.layer)) { const l = h.doc.layer(p.layer), name = own(p.layer); h.doc.addLayer({ ...l, name, ltype: lt(l.ltype) }); p = { ...p, layer: name }; }
  return p.ltype && isDep(p.ltype) ? { ...p, ltype: lt(p.ltype) } : p;
}
function* cNcopy(h: Runner): Cmd {
  const got: Entity[] = [];
  for (;;) {
    const a = yield { kind: 'pick', msg: got.length ? tr`Chọn thêm nét trong khối, Enter để tiếp tục (đã chọn ${got.length})` : tr('Chọn nét cần chép, kể cả nét nằm trong khối'), preview: (id, p) => [...got, nested(h, h.doc.get(id)!, p)] };
    if (!a || !('id' in a)) break;
    got.push(nested(h, h.doc.get(a.id)!, a.p));
  }
  if (!got.length) return;
  const at = (q: Pt, o: Pt) => got.map(e => O.transform(e as Shape, O.translate(sub(q, o))));
  const o = yield* askPt(tr('Điểm gốc, Enter để chép ngay tại chỗ'));
  if (o !== null && !isPt(o)) return;
  const b = o ? yield* askPt(tr('Điểm đến'), { base: o, preview: q => at(q, o) }) : pt(0, 0);
  if (!isPt(b)) return;
  at(b, o ?? pt(0, 0)).forEach((s, i) => h.doc.add(s, free(h, strip(got[i]))));
  h.log(tr`Đã chép ${got.length} nét.`);
}

// ---------- Sửa gạch, thứ tự vẽ ----------
function* cHatchEdit(h: Runner): Cmd {
  let ids = [...h.sel].filter(i => h.doc.get(i)?.type === 'hatch');
  if (!ids.length) {
    const a = yield { kind: 'pick', msg: tr('Chọn gạch mặt cắt cần sửa') };
    if (!a || !('id' in a)) return;
    if (h.doc.get(a.id)!.type !== 'hatch') throw new O.OpError(tr('Đối tượng không phải gạch mặt cắt.'));
    ids = [a.id];
  }
  const cur = () => h.doc.get(ids[0]) as Entity & HatchS;
  const set = (f: (e: HatchS) => HatchS) => { for (const i of ids) h.doc.replace(i, f(h.doc.get(i) as Entity & HatchS)); const e = cur(); if (e.pattern !== 'SOLID' && !hatchSegs(e)) h.log(tr('Mẫu quá dày so với vùng này nên hiện dạng tô mờ. Hãy tăng tỷ lệ mẫu.'), true); };
  for (;;) {
    const e = cur(), k = yield* askOpt(tr`${PATTERNS[e.pattern]?.label ?? e.pattern}, tỷ lệ ${num(e.scale)}, góc ${num((e.angle - h.ucs.a) / deg)}°. Đổi`, { P: tr('Mẫu'), C: tr('Tỷ lệ'), G: tr('Góc'), Q: tr('Xong') }, 'Q');
    if (k === 'Q') return;
    if (k === 'P') { const ks = Object.keys(PATTERNS), i = +(yield* askOpt(tr('Mẫu gạch'), Object.fromEntries(ks.map((k, i) => [String(i + 1), PATTERNS[k].label])), String(Math.max(0, ks.indexOf(e.pattern)) + 1))) - 1; set(({ grad, ...x }) => restyle(x, ks[i], x.pattern === 'SOLID' ? h.mem.hScale : x.scale, x.angle)); }
    else if (k === 'C') { const v = yield* askNum(tr('Tỷ lệ mẫu'), Number(num(e.scale)), v => v > 0); if (v) set(x => restyle(x, x.pattern, v, x.angle)); }
    else { const v = yield* askAng(h, tr('Góc thêm (độ)'), Number(num((e.angle - h.ucs.a) / deg))); if (v !== null) set(x => restyle(x, x.pattern, x.scale, v * deg + h.ucs.a)); }
  }
}
function* cDrawOrder(h: Runner): Cmd {
  const ids = (yield* select(h, tr('Chọn đối tượng cần đổi thứ tự, Enter để tiếp tục'))).map(e => e.id);
  if (!ids.length) return;
  const k = yield* askOpt(tr('Đưa'), { F: tr('Lên trên cùng'), B: tr('Xuống dưới cùng'), A: tr('Lên trên đối tượng'), U: tr('Xuống dưới đối tượng') }, 'B');
  let ref: number | undefined;
  if (k === 'A' || k === 'U') {
    h.sel.clear();
    const a = yield { kind: 'pick', msg: tr('Chọn đối tượng làm mốc') };
    if (!a || !('id' in a)) return;
    if (ids.includes(a.id)) throw new O.OpError(tr('Mốc phải là đối tượng khác.'));
    ref = a.id;
  }
  h.sel = new Set(h.doc.order(ids, ({ F: 'front', B: 'back', A: 'above', U: 'under' } as const)[k as 'F'], ref));
}

// ---------- Layer ----------
/** Chọn một layer qua đối tượng trên bản vẽ hoặc gõ tên. */
function* askLayer(h: Runner, msg: string): G<string | null> {
  const a = yield { kind: 'pick', msg, opts: { N: tr('Gõ tên') } };
  if (!a) return null;
  if ('id' in a) return h.doc.get(a.id)!.layer;
  if (!('opt' in a)) return null;
  const n = yield* askText(tr`Tên layer (${h.doc.layers.slice(0, 12).map(l => l.name).join(', ')}${h.doc.layers.length > 12 ? '...' : ''})`);
  if (!n) return null;
  const l = h.doc.layers.find(l => l.name.toLowerCase() === n.toLowerCase());
  if (!l) throw new O.OpError(tr`Không có layer "${n}".`);
  return l.name;
}
const removable = (h: Runner, n: string) => { if (isDep(n)) throw new O.OpError(tr`Layer "${n}" thuộc bản vẽ tham chiếu.`); if (n === '0') throw new O.OpError(tr('Không xóa được layer 0.')); if (n === h.doc.current) throw new O.OpError(tr`"${n}" đang là layer hiện hành. Hãy chuyển sang layer khác trước.`); };
function* cLayMatch(h: Runner): Cmd {
  const es = yield* select(h, tr('Chọn đối tượng cần chuyển layer, Enter để tiếp tục'));
  if (!es.length) return;
  h.sel.clear();
  const n = yield* askLayer(h, tr('Chọn đối tượng nằm trên layer đích'));
  if (!n) return;
  h.doc.setProps(es.map(e => e.id), { layer: n }); h.log(tr`Đã chuyển ${es.length} đối tượng sang layer ${n}.`);
}
function* cLayDel(h: Runner): Cmd {
  const n = yield* askLayer(h, tr('Chọn đối tượng trên layer cần xóa'));
  if (!n) return;
  removable(h, n);
  const c = h.doc.every().filter(e => e.layer === n).length, b = h.doc.blocks.filter(b => b.ents.some(e => e.layer === n)).length;
  if ((yield* askOpt(tr`Xóa layer "${n}" cùng ${c} đối tượng${b ? tr` và các nét của nó trong ${b} khối` : ''}?`, { Y: tr('Xóa'), N: tr('Không') }, 'N')) !== 'Y') return;
  h.doc.relayer(n, null); h.log(tr`Đã xóa layer ${n} và ${c} đối tượng. Ctrl+Z để lấy lại.`);
}
function* cLayMerge(h: Runner): Cmd {
  const from: string[] = [];
  for (;;) { const n = yield* askLayer(h, from.length ? tr`Sẽ gộp: ${from.join(', ')}. Chọn thêm, Enter để tiếp tục` : tr('Chọn đối tượng trên layer cần gộp')); if (!n) break; removable(h, n); if (!from.includes(n)) from.push(n); }
  if (!from.length) return;
  const to = yield* askLayer(h, tr('Chọn đối tượng trên layer đích'));
  if (!to) return;
  if (from.includes(to)) throw new O.OpError(tr('Layer đích phải khác các layer cần gộp.'));
  if ((yield* askOpt(tr`Gộp ${from.join(', ')} vào "${to}" và xóa layer cũ?`, { Y: tr('Gộp'), N: tr('Không') }, 'N')) !== 'Y') return;
  from.forEach(n => h.doc.relayer(n, to)); h.log(tr`Đã gộp ${from.length} layer vào ${to}.`);
}

// ---------- Kích thước ----------
const mk = (h: Runner, d: Pick<DimS, 'kind' | 'p1' | 'p2' | 'p3'> & Partial<DimS>): DimS => ({ type: 'dim', rot: 0, ...flatOf(h.ucs), ...h.doc.dimProps(d.kind), ...d });
const ordinate = (h: Runner, p: Pt, q: Pt, rot: number) => mk(h, { kind: 'ordinate', p1: p, p2: q, p3: q, p4: h.mem.ord ?? h.ucs.o, rot });
function* cOrdinate(h: Runner): Cmd {
  let force: number | null = null, own: DimOwn = {};
  for (;;) {
    const g = h.inU(h.mem.ord ?? h.ucs.o), p = yield* askPt(tr`Điểm cần ghi tọa độ (gốc ${num(g.x)}, ${num(g.y)})`, { opts: { O: tr('Đặt gốc') } });
    if (!p) return;
    if (!isPt(p)) { const o = yield* askPt(tr('Gốc tọa độ để ghi kích thước')); if (isPt(o)) h.mem.ord = o; continue; }
    const u = h.ucs.a, rot = (q: Pt) => { const d = h.flat(sub(q, p)); return u + (force ?? (Math.abs(d.y) >= Math.abs(d.x) ? 0 : Math.PI / 2)); };
    for (;;) {
      const q = yield* askPt(tr('Vị trí chữ'), { base: p, noSnap: true, opts: { X: tr('Tọa độ X'), Y: tr('Tọa độ Y'), ...DIMOPTS }, preview: q => (same(p, q) ? [] : [{ ...ordinate(h, p, q, rot(q)), ...own }]) });
      if (!q) return;
      if (isPt(q)) { if (same(p, q)) continue; addDim(h.doc, { ...ordinate(h, p, q, rot(q)), ...own }); return; }
      if ('opt' in q && q.opt in DIMOPTS) own = yield* dimOwn(h, q.opt, own);
      else if ('opt' in q) force = q.opt === 'X' ? 0 : Math.PI / 2;
    }
  }
}
const QK: Record<string, string> = { C: tr('Nối tiếp'), B: tr('Chung gốc'), O: tr('Tọa độ'), R: tr('Bán kính'), D: tr('Đường kính') };
/** Các kích thước tạo từ hình đã chọn khi con trỏ ở q. */
export function quickDims(h: Runner, es: Entity[], q: Pt, mode: string): DimS[] {
  if (mode === 'R' || mode === 'D') return es.flatMap(e => {
    if (e.type !== 'circle' && e.type !== 'arc') return [];
    const u = same(q, e.c) ? pt(1, 0) : unit(sub(q, e.c)), to = add(e.c, mul(u, e.r));
    return [mk(h, { kind: mode === 'R' ? 'radius' : 'diameter', p1: mode === 'R' ? e.c : sub(e.c, mul(u, e.r)), p2: to, p3: add(e.c, mul(u, e.r + 3 * h.dimH)) })];
  });
  const ps = es.flatMap((e): Pt[] => {
    switch (e.type) {
      case 'line': return [e.a, e.b];
      case 'poly': return e.v.map(v => pt(v.x, v.y));
      case 'circle': case 'ellipse': return [e.c];
      case 'arc': return [e.c, polar(e.c, e.r, e.a0), polar(e.c, e.r, e.a1)];
      case 'spline': return [e.c[0], e.c[e.c.length - 1]];
      case 'point': case 'insert': return [e.p];
      default: return [];
    }
  });
  if (ps.length < 2 && !(ps.length && mode === 'O')) return [];
  const U = h.ucs.a, fs = ps.map(p => h.flat(p)), Q = h.flat(q), xs = fs.map(p => p.x), ys = fs.map(p => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const vert = x1 - x0 < 1e-9 || (y1 - y0 >= 1e-9 && Math.max(x0 - Q.x, Q.x - x1) > Math.max(y0 - Q.y, Q.y - y1)), rot = U + (vert ? Math.PI / 2 : 0), u = polar(pt(0, 0), 1, rot), n = polar(pt(0, 0), 1, rot + Math.PI / 2);
  // Mỗi tọa độ lấy điểm gần đường kích thước nhất
  const pick: { t: number; p: Pt }[] = [];
  for (const p of [...ps].sort((a, b) => dot(a, u) - dot(b, u) || Math.abs(dot(sub(a, q), n)) - Math.abs(dot(sub(b, q), n)))) { const t = dot(p, u), l = pick[pick.length - 1]; if (!l || t - l.t > 1e-6) pick.push({ t, p }); else if (Math.abs(dot(sub(p, q), n)) < Math.abs(dot(sub(l.p, q), n)) - 1e-9) l.p = p; }
  if (mode === 'O') return pick.map(({ p }) => ordinate(h, p, add(p, mul(n, dot(sub(q, p), n))), rot)).filter(d => !same(d.p1, d.p2));
  const side = dot(sub(q, turned(pt((x0 + x1) / 2, (y0 + y1) / 2), U)), n) < 0 ? -1 : 1;
  return pick.slice(1).map(({ p }, i) => mk(h, { kind: 'linear', p1: (mode === 'B' ? pick[0] : pick[i]).p, p2: p, p3: mode === 'B' ? add(q, mul(n, side * i * h.dim.dli * (h.dim.scale || 1))) : q, rot }));
}
function* cQdim(h: Runner): Cmd {
  const es = yield* select(h, tr('Chọn hình cần ghi kích thước, Enter để tiếp tục'));
  if (!es.length) return;
  h.sel.clear();
  for (;;) {
    const a = yield* askPt(tr`Vị trí đường kích thước (${QK[h.mem.qdim].toLowerCase()})`, { noSnap: true, opts: QK, preview: q => quickDims(h, es, q, h.mem.qdim) });
    if (!a) return;
    if (!isPt(a)) { if ('opt' in a) h.mem.qdim = a.opt; continue; }
    const ds = quickDims(h, es, a, h.mem.qdim);
    if (!ds.length) throw new O.OpError(h.mem.qdim === 'R' || h.mem.qdim === 'D' ? tr('Trong phần đã chọn không có đường tròn hay cung.') : tr('Không đủ điểm để ghi kích thước.'));
    ds.forEach(d => addDim(h.doc, d)); h.log(tr`Đã ghi ${ds.length} kích thước.`);
    return;
  }
}

const M = tr('Hiệu chỉnh'), K = tr('Kích thước'), LA = 'Layer';
export const MORE3: Command[] = [
  { name: 'NCOPY', aliases: ['NC'], label: tr('Chép nét trong khối'), group: M, run: cNcopy },
  { name: 'HATCHEDIT', aliases: ['HE'], label: tr('Sửa gạch'), group: M, run: cHatchEdit },
  { name: 'DRAWORDER', aliases: ['DR'], label: tr('Thứ tự trên dưới'), group: M, run: cDrawOrder },
  { name: 'LAYMCH', aliases: [], label: tr('Chuyển sang layer'), group: LA, run: cLayMatch },
  { name: 'LAYMRG', aliases: [], label: tr('Gộp layer'), group: LA, run: cLayMerge },
  { name: 'LAYDEL', aliases: [], label: tr('Xóa layer'), group: LA, run: cLayDel },
  { name: 'QDIM', aliases: [], label: tr('Kích thước nhanh'), group: K, run: cQdim },
  { name: 'DIMORDINATE', aliases: ['DOR'], label: tr('Tọa độ'), group: K, run: cOrdinate },
];
