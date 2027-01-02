/** Lệnh dạng dòng lệnh, hỏi đúng thứ tự của AutoCAD để file .scr viết cho AutoCAD chạy được: -LAYER, -INSERT, -BLOCK, -LINETYPE, CLAYER, TEXTSTYLE, SOLID, CHANGE, -MTEXT. */
import { toUcs, toWorld } from './ucs';
import { poly } from './entities';
import { tr } from './lang';
import { Layer, mkLayer } from './doc';
import { InsertS, TextS, styled } from './entities';
import { blockEnts } from './bond';
import { type Pt, dist, norm, pt, same, sub } from './geom';
import { mkHatch } from './hatch';
import { updateFields, wrap } from './table';
import { STD, sameKey } from './dwgprops';
import { askedTags, badName, makeAtts } from './blocks';
import { type Coded, editOf, isMtext, retyped, symbols } from './mtext';
import { generated } from './clip';
import { G, askNum, askOpt, askPt, askFree, askText, deg, isPt, select, askAng, askDist, askTurn } from './ask';
import { askColor, askLtype, askLw, props } from './commands8';
import { OpError, compose, rotation, transform, translate } from './ops';
import type { Cmd, Command, Runner } from './runner';

const err = (s: string): never => { throw new OpError(s); };
const find = (h: Runner, n: string) => h.doc.layers.find(l => l.name.toLowerCase() === n.trim().toLowerCase());
/** Các layer theo danh sách tên cách nhau bằng dấu phẩy, có thể dùng * và ?. */
function match(h: Runner, s: string): Layer[] {
  const out = new Set<Layer>();
  for (const p of s.split(',').map(p => p.trim()).filter(Boolean)) {
    const re = new RegExp(`^${p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i'), l = h.doc.layers.filter(l => re.test(l.name));
    if (!l.length) err(tr`Không có layer "${p}".`); l.forEach(x => out.add(x));
  }
  return [...out];
}
function add(h: Runner, n: string) { if (/[<>/\\":;?*|=,`]/.test(n) || !n.trim()) err(tr`Tên layer "${n}" không hợp lệ.`); if (!find(h, n)) h.doc.addLayer(mkLayer(n.trim())); return find(h, n)!; }
function use(h: Runner, n: string) { const l = find(h, n) ?? err(tr`Không có layer "${n}".`); if (l.frozen) err(tr`Layer "${l.name}" đang đóng băng nên không đặt làm hiện hành được.`); h.doc.setCurrent(l.name); }
function* cLayer(h: Runner): Cmd {
  const names = function* (def?: string): G<Layer[]> { const s = yield* askText(tr('Tên layer, cách nhau bằng dấu phẩy, * là tất cả'), def); return s ? match(h, s) : []; };
  const set = (ls: Layer[], p: Partial<Layer>) => ls.forEach(l => h.doc.updateLayer(l.name, p));
  for (;;) {
    const a = yield { kind: 'value', msg: tr`Layer hiện hành ${h.doc.current}. Chọn việc, Enter để kết thúc`, opts: { M: tr('Tạo và dùng'), S: tr('Đặt hiện hành'), N: tr('Tạo mới'), R: tr('Đổi tên'), ON: tr('Bật'), OFF: tr('Tắt'), C: tr('Màu'), L: tr('Kiểu nét'), LW: tr('Bề dày nét'), P: tr('In'), F: tr('Đóng băng'), T: tr('Rã băng'), LO: tr('Khóa'), U: tr('Mở khóa') } };
    if (!a || !('opt' in a)) return; const o = a.opt, cur = h.doc.current;
    if (o === 'M' || o === 'S') { const n = yield* askText(tr('Tên layer'), cur); if (!n) continue; if (o === 'M') set([add(h, n)], { visible: true }); use(h, n); }
    else if (o === 'N') ((yield* askText(tr('Tên layer mới, cách nhau bằng dấu phẩy'))) ?? '').split(',').filter(n => n.trim()).forEach(n => add(h, n));
    else if (o === 'R') { const old = yield* askText(tr('Tên cũ')), l = find(h, old ?? '') ?? err(tr`Không có layer "${old ?? ''}".`), n = (yield* askText(tr('Tên mới'))) ?? ''; if (!n || /[<>/\\":;?*|=,`]/.test(n) || !h.doc.updateLayer(l.name, { name: n })) err(tr`Tên layer "${n}" không hợp lệ.`); }
    else if (o === 'C') { const c = yield* askColor('7'); if (c) set(yield* names(cur), { color: c.v || 7 }); }
    else if (o === 'L') { const c = yield* askLtype(h.doc, 'CONTINUOUS'); if (c) set(yield* names(cur), { ltype: c.v ?? 'CONTINUOUS' }); }
    else if (o === 'LW') { const c = yield* askLw(); if (c) set(yield* names(cur), { lw: c.v ?? -3 }); }
    else if (o === 'P') { const p = yield* askOpt(tr('In layer này?'), { P: tr('In'), N: tr('Không in') }, 'P'); set(yield* names(cur), { noPlot: p === 'N' || undefined }); }
    else {
      let ls = yield* names();
      if (o === 'F' && ls.some(l => l.name === cur)) { if (ls.length === 1) err(tr('Không đóng băng được layer hiện hành.')); ls = ls.filter(l => l.name !== cur); }
      if (o === 'OFF' && ls.some(l => l.name === cur) && (yield* askOpt(tr`"${cur}" đang là layer hiện hành. Vẫn tắt?`, { Y: tr('Có'), N: tr('Không') }, 'N')) !== 'Y') ls = ls.filter(l => l.name !== cur);
      set(ls, o === 'ON' ? { visible: true } : o === 'OFF' ? { visible: false } : o === 'F' ? { frozen: true } : o === 'T' ? { frozen: undefined } : { locked: o === 'LO' });
    }
  }
}
function* cInsert(h: Runner): Cmd {
  const n = yield* askText(tr('Tên khối'), h.mem.block || undefined); if (!n) return;
  const def = h.doc.block(n) ?? err(tr`Không có khối "${n}".`); if (generated(def)) err(tr`Không có khối "${n}".`); h.mem.block = def.name;
  let k: number | null = null, sx = 1, sy: number | null = null, rot: number | null = null, p;
  for (;;) {
    const a = yield* askPt(tr`Điểm chèn "${def.name}"`, { opts: { S: tr('Tỷ lệ'), X: tr('Tỷ lệ X'), Y: tr('Tỷ lệ Y'), R: tr('Góc xoay') }, preview: q => [{ type: 'insert', def, p: q, sx, sy: sy ?? sx, rot: rot ?? h.ucs.a }] }); if (!a) return;
    if (isPt(a)) { p = a; break; } if (!('opt' in a)) continue;
    if (a.opt === 'R') { rot = (yield* askAng(h, tr('Góc xoay (độ)'), 0))! * deg + h.ucs.a; continue; }
    const v = (yield* askNum(tr('Tỷ lệ'), 1, v => v !== 0))!; if (a.opt === 'S') k = sx = sy = v; else if (a.opt === 'X') k = sx = v; else sy = v;
  }
  if (k === null) { sx = (yield* askNum(tr('Tỷ lệ theo X (âm để lật)'), 1, v => v !== 0))!; sy ??= (yield* askNum(tr('Tỷ lệ theo Y (âm để lật)'), sx, v => v !== 0))!; }
  rot ??= ((yield* askTurn(h, tr('Góc xoay (độ)'), p, 0)) ?? 0) * deg + h.ucs.a;
  const e: InsertS = { type: 'insert', def, p, sx, sy: sy ?? sx, rot }, vals = new Map<string, Coded>();
  for (const t of askedTags(def)) { const r = yield { kind: 'text', free: true, msg: t.prompt || t.tag, def: editOf(t) }; vals.set(t.tag, r && 'text' in r ? retyped(t, r.text) : t); }
  h.doc.add({ ...e, att: makeAtts(e, (t, v) => vals.get(t) ?? v) });
}
function* cBlock(h: Runner): Cmd {
  const n = yield* askText(tr('Tên khối')); if (!n) return; const bad = badName(n); if (bad) err(bad); const old = h.doc.block(n);
  if (old?.xref) err(tr`"${old.name}" là bản vẽ tham chiếu. Hãy đặt tên khác.`);
  if (old && (yield* askOpt(tr`Khối "${old.name}" đã có. Định nghĩa lại và cập nhật mọi chỗ đã chèn?`, { Y: tr('Có'), N: tr('Không') }, 'N')) === 'N') return;
  const p = yield* askPt(tr('Điểm gốc của khối')); if (!isPt(p)) return; const es = yield* select(h, tr('Chọn đối tượng tạo khối, Enter để tiếp tục')); if (!es.length) return;
  if (es.some(e => e.type === 'viewport')) err(tr('Khối không chứa được khung nhìn.')); const e = h.doc.defineBlock({ name: old?.name ?? n, base: p, ents: blockEnts(h.ucs, es, p) }); if (e) err(e);
  h.doc.remove(es.map(e => e.id)); h.sel.clear(); h.mem.block = old?.name ?? n; h.log(tr`Đã tạo khối "${h.mem.block}" từ ${es.length} đối tượng.`);
}
function* cLinetype(h: Runner): Cmd {
  for (;;) {
    const a = yield { kind: 'value', msg: tr('Chọn việc, Enter để kết thúc'), opts: { S: tr('Đặt hiện hành'), L: tr('Nạp') } }; if (!a || !('opt' in a)) return;
    if (a.opt === 'S') { const c = yield* askLtype(h.doc, h.doc.ltype); if (c) h.doc.ltype = c.v; continue; }
    for (const s of ((yield* askText(tr('Kiểu nét cần nạp'))) ?? '').split(',')) if (s.trim() && !Object.keys(h.doc.ltypes).some(k => k.toUpperCase() === s.trim().toUpperCase())) err(tr`Không có kiểu nét "${s}".`);
    yield* askText(tr('File kiểu nét (HeronCAD dùng các kiểu có sẵn)'), 'acad.lin');
  }
}
function* cClayer(h: Runner): Cmd { const n = yield* askText(tr('Tên layer'), h.doc.current); if (n) use(h, n); }
function* cTextstyle(h: Runner): Cmd { const n = yield* askText(tr('Tên kiểu chữ'), h.doc.textStyle.name); if (n) h.doc.textStyle = h.doc.styles.find(s => s.name.toLowerCase() === n.toLowerCase()) ?? err(tr('Không có kiểu chữ này. Dùng ST để tạo.')); }
const V = tr('Biến'), c = (name: string, label: string, group: string, run: (h: Runner) => Cmd, aliases: string[] = []): Command => ({ name, aliases, label, group, run });
/** SOLID: tứ giác hoặc tam giác tô đặc. Điểm 3 nằm trên điểm 1, điểm 4 trên điểm 2; cặp cuối là cạnh đầu của hình sau. */
function* cSolid(h: Runner): Cmd {
  let a = yield* askPt(tr('Điểm thứ nhất')); if (!isPt(a)) return; let b = yield* askPt(tr('Điểm thứ hai'), { base: a }); if (!isPt(b)) return;
  for (;;) {
    const p: Pt = a, q: Pt = b, c = yield* askPt(tr('Điểm thứ ba, Enter để kết thúc'), { base: p }); if (!isPt(c)) return;
    const d = yield* askPt(tr('Điểm thứ tư, Enter để vẽ tam giác'), { base: c });
    const v = (isPt(d) ? [p, q, d, c] : [p, q, c]).filter((v, i, l) => !same(v, l[(i + 1) % l.length]));
    if (v.length > 2) h.doc.add(mkHatch([v.map(v => ({ x: v.x, y: v.y, b: 0 }))], 'SOLID', 1, 0));
    a = c; b = isPt(d) ? d : c; // bỏ trống điểm 4 thì vẫn hỏi tiếp điểm 3, như AutoCAD
  }
}
/** CHANGE: P đổi thuộc tính; một điểm thì đưa đầu gần của các đường thẳng về đó. Chọn một đối tượng khác thì điểm là chỗ đường tròn đi qua, chỗ đặt chữ hay khối; chọn nhiều thì hỏi riêng từng cái, như AutoCAD. */
function* cChange(h: Runner): Cmd {
  const es = yield* select(h); if (!es.length) return; if (h.byAll) es.reverse();
  const a = yield* askPt(tr('Điểm thay đổi, hoặc P để đổi thuộc tính'), { opts: { P: tr('Thuộc tính') } }); if (a && !isPt(a)) { yield* props(h, es); return; }
  const own = es.length === 1 ? a : null, way = (o: Pt, q: Pt) => { if (!h.ortho()) return q; const A = toUcs(h.ucs, o), B = toUcs(h.ucs, q); return toWorld(h.ucs, Math.abs(B.x - A.x) > Math.abs(B.y - A.y) ? pt(B.x, A.y) : pt(A.x, B.y)); }; let n = 0; // bật vuông góc thì đường thẳng thành ngang hoặc đứng
  for (const e of [...es.filter(x => x.type === 'line'), ...es.filter(x => x.type !== 'line')]) { // đường thẳng đổi ngay, rồi mới hỏi từng đối tượng còn lại
    if (e.type === 'line') { if (!a) continue; const near = dist(a, e.a) <= dist(a, e.b), o = near ? e.b : e.a, q = way(o, a); if (same(q, o)) continue; h.doc.replace(e.id, near ? { ...e, a: q } : { ...e, b: q }); n++; }
    else if (e.type === 'circle') { const r = own ? dist(own, e.c) : yield* askDist(h, tr('Bán kính mới'), e.r, v => v > 0); if (r && r > 1e-9) { h.doc.replace(e.id, { ...e, r }); n++; } }
    else if (e.type === 'insert') {
      const p = own ?? (yield* askPt(tr('Điểm chèn mới, Enter để giữ nguyên'))), to = isPt(p) ? p : e.p, v = yield* askTurn(h, tr('Góc xoay (độ)'), to, norm(e.rot - h.ucs.a) / deg), t = v === null ? 0 : v * deg + h.ucs.a - e.rot;
      h.doc.replace(e.id, transform(e, compose(translate(sub(to, e.p)), rotation(e.p, t)))); n++;
    } else if (e.type === 'text' && !isMtext(e)) {
      const p = own ?? (yield* askPt(tr('Điểm chèn mới, Enter để giữ nguyên'))), to = isPt(p) ? p : e.p; let t: typeof e = { ...e, p: to };
      const name = yield* askText(tr('Tên kiểu chữ'), (e.st ?? h.doc.textStyle).name), st = h.doc.styles.find(s => s.name.toLowerCase() === name?.toLowerCase()); if (!st && name && name !== e.st?.name) h.log(tr('Không có kiểu chữ này. Dùng ST để tạo.'), true);
      if (st && st.name !== e.st?.name) { const { wf, ob, ...g } = t; t = { ...g, ...styled(st) } as typeof e; }
      const z = st?.h || (yield* askDist(h, tr('Chiều cao chữ'), e.h, v => v > 0)) || e.h, v = yield* askTurn(h, tr('Góc xoay (độ)'), to, norm(e.rot - h.ucs.a) / deg); t = { ...t, h: z, ...(v !== null && { rot: norm(v * deg + h.ucs.a) }) };
      if (e.tag) { const k = (yield* askText(tr('Mã thuộc tính mới'), e.tag))?.toUpperCase(); if (k && !/\s/.test(k)) t = { ...t, tag: k }; if (!((e.md ?? 0) & 2)) { const q = yield* askFree(tr('Câu hỏi khi chèn khối'), e.prompt ?? ''); if (q) t = { ...t, prompt: q }; } }
      const was = editOf(e), s = yield* askFree(e.tag ? tr('Giá trị mặc định') : tr('Nội dung mới'), was); if (s && s !== was) { const { fld, ...g } = t; t = retyped(g as typeof e, s); }
      h.doc.replace(e.id, t); n++;
    }
  }
  if (!n) h.log(tr('Không đối tượng nào đổi được theo cách này.'), true);
}
/** MTEXT hỏi ở dòng lệnh: hai góc khung (hoặc bề rộng), rồi từng dòng chữ tới khi gặp dòng trống. */
function* cMtext(h: Runner): Cmd {
  const f = yield* askFrame(h, tr('Góc thứ nhất của khung chữ')); if (!f) return;
  const ls: string[] = []; for (;;) { const r = yield { kind: 'text', free: true, msg: tr('Dòng chữ, để trống để kết thúc') }; if (!r || !('text' in r) || !r.text.trim()) break; ls.push(...symbols(r.text.trimEnd()).split('\\P')); }
  if (ls.length) h.doc.add({ ...f.t, s: f.flow(ls.join('\n')) });
}
/** Hỏi khung của chữ nhiều dòng; flow ngắt dòng theo bề rộng khung. */
export function* askFrame(h: Runner, msg: string): G<{ t: TextS; flow: (s: string) => string } | null> {
  const a = yield* askPt(msg); if (!isPt(a)) return null;
  let st = h.doc.textStyle, z = st.h || h.mem.textH, rot = 0, j = 'TL', w = 0, p = a; const J = 'TL TC TR ML MC MR BL BC BR'.split(' ');
  for (;;) {
    const b = yield* askPt(tr('Góc đối diện của khung chữ'), { ...(h.ucs.a || rot ? { preview: q => { const u = { o: a, a: h.ucs.a + rot * deg }, B = toUcs(u, q); return [poly([pt(0, 0), pt(B.x, 0), B, pt(0, B.y)].map(k => toWorld(u, k)), true)]; } } : { box: a }), opts: { H: tr('Chiều cao chữ'), J: tr('Căn lề'), R: tr('Góc xoay (độ)'), S: tr('Kiểu chữ'), W: tr('Bề rộng') } }); if (!b) return null;
    if (isPt(b)) { const i = J.indexOf(j), f = (i % 3) / 2, g = Math.floor(i / 3) / 2, u = { o: h.ucs.o, a: h.ucs.a + rot * deg }, A = toUcs(u, a), B = toUcs(u, b), x0 = Math.min(A.x, B.x), y1 = Math.max(A.y, B.y); w = Math.abs(A.x - B.x); p = toWorld(u, { x: x0 + w * f, y: y1 - Math.abs(A.y - B.y) * g }); break; }
    if (!('opt' in b)) continue;
    if (b.opt === 'H') z = h.mem.textH = (yield* askDist(h, tr('Chiều cao chữ'), z, v => v > 0))!; else if (b.opt === 'R') rot = (yield* askTurn(h, tr('Góc xoay (độ)'), a, 0)) ?? 0;
    else if (b.opt === 'J') j = yield* askOpt(tr('Căn theo'), Object.fromEntries(J.map(k => [k, k])), j); else if (b.opt === 'W') { w = (yield* askDist(h, tr('Bề rộng (0: không ngắt dòng)'), 0, v => v >= 0))!; break; }
    else { const n = yield* askText(tr('Tên kiểu chữ'), st.name), s = h.doc.styles.find(s => s.name.toLowerCase() === (n ?? '').toLowerCase()); if (s) { st = h.doc.textStyle = s; z = s.h || z; } else h.log(tr('Không có kiểu chữ này. Dùng ST để tạo.'), true); }
  }
  const i = J.indexOf(j), t: TextS = { type: 'text', p, h: z, rot: rot * deg + h.ucs.a, s: '', ha: (i % 3) as 0 | 1 | 2, va: (3 - Math.floor(i / 3)) as 1 | 2 | 3 };
  return { t, flow: s => s.split('\n').flatMap(l => (w > 0 ? wrap(l, z, { ...t, ...styled(st) }, w) : [l])).join('\n') };
}
/** -DWGPROPS: đặt một thuộc tính bản vẽ từ dòng lệnh, dùng được trong file lệnh và cho AI. */
function* cProp(h: Runner): Cmd {
  const n = (yield* askText(tr('Tên thuộc tính (Title, Author... hoặc tên riêng)')))?.trim(); if (!n) return; const d = h.doc, o = d.info, std = STD.find(s => sameKey(s[1], n)), old = o.custom.find(c => sameKey(c[0], n));
  const r = yield { kind: 'text', free: true, msg: tr`Giá trị của ${old?.[0] ?? n}`, def: (std ? o[std[0]] : old?.[1]) ?? '' }; if (!r || !('text' in r)) return;
  d.setInfo(std ? { ...o, [std[0]]: r.text || undefined } : { ...o, custom: old ? o.custom.map(c => (c === old ? [c[0], r.text] : c)) : [...o.custom, [n, r.text]] });
  h.log(tr`Đã lưu thuộc tính bản vẽ, ${updateFields(d, true).changed} đối tượng có trường được cập nhật.`);
}
const D = tr('Vẽ');
export const CMDLINE: Command[] = [c('-DWGPROPS', tr('Đặt thuộc tính bản vẽ (dòng lệnh)'), tr('Biến'), cProp), c('SOLID', tr('Hình tô đặc'), D, cSolid, ['SO']), c('CHANGE', tr('Đổi thuộc tính (dòng lệnh)'), tr('Hiệu chỉnh'), cChange, ['-CH']), c('-MTEXT', tr('Chữ nhiều dòng (dòng lệnh)'), D, cMtext, ['-T']), c('-LAYER', tr('Layer (dòng lệnh)'), 'Layer', cLayer, ['-LA']), c('-INSERT', tr('Chèn khối (dòng lệnh)'), tr('Khối'), cInsert, ['-I']), c('-BLOCK', tr('Tạo khối (dòng lệnh)'), tr('Khối'), cBlock, ['-B']), c('-LINETYPE', tr('Kiểu nét (dòng lệnh)'), tr('Công cụ'), cLinetype, ['-LT']), c('CLAYER', tr('Layer hiện hành'), V, cClayer), c('TEXTSTYLE', tr('Kiểu chữ hiện hành'), V, cTextstyle)];
