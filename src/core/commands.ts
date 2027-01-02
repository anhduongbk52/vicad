/** Danh mục lệnh vẽ và hiệu chỉnh. */
import { UCSCMDS } from './ucscmd';
import { turned } from './tiles';
import { alike, axes, flatOf as planeOf, levelOf, withLift, xf3 } from './lift';
import { tr } from './lang';
import { DIMCMDS } from './dimcmd';
import { offsets } from './offset';
import { G, askDir, askNum, askOpt, askPt, askText, circle, clone, deg, erased, isPt, moved, num, others, rect, select, strip, swap, askAng, askDist, lenOr, askTurn, back, applied, DIMOPTS, DimOwn, dimOwn } from './ask';
import { MORE, atLength, isPick, pickAs, pickOne, round, straight, tanTanRadius, tangentBulge } from './commands2';
import { arced, regOf } from './bool';
import { MEASURE, areaCmd, distCmd } from './measure';
import { MORE3 } from './commands3';
import { MORE4 } from './commands4';
import { MORE5 } from './commands5';
import { LEADERS } from './commands6';
import { LAYOUTS } from './commands7';
import { MORE8 } from './commands8';
import { MORE9 } from './commands9';
import { CMDLINE, askFrame } from './cmdline';
import { MORE10 } from './commands10';
import { XCLIP } from './xclip';
import { SETUP } from './setup';
import { DIMEXTRA } from './dimextra';
import { DIMASSOCS } from './dimassoc';
import { addDim } from './dimbond';
import { ARRAYS, ArrSpec, flatArray, mkArray } from './array';
import { SPLINEDIT, join3 } from './splinedit';
import { MLINES } from './mline';
import { BLOCKATT } from './blockatt';
import { retext, sizeLead } from './leader';
import { generated } from './clip';
import { Pt, TAU, intersect, primAt, add, ang, bulgePrim, circle3, dist, len, mid, mul, norm, cross, dot, overlap, perp, polar, primTangent, pt, sub, unit, boxOf, same } from './geom';
import { styled, textBox, TextS, CircleS, DimS, EllipseS, Entity, LineS, PolyS, Shape, Vtx, arcShape, isClosed, bbox, curveLen, prims, dimValue, inWindow, line, nearest, poly } from './entities';
import { bare, wid } from './width';
import * as O from './ops';
import { flatOf } from './ucs';
import { bridge, cornerPair } from './corners';
import { InsertS, HatchS, edges } from './entities';
import { type Coded, coded, editOf, retyped, symbols } from './mtext';
import { PATTERNS, hatchSegs, mkHatch } from './hatch';
import { Regions, buildRegions, islandsAt, regionAt } from './region';
import { Rim, blockEnts, mkBond, rimFlags, rimsOf } from './bond';
import { squashed, type BlockDef, askedTags, badName, makeAtts, tagsOf } from './blocks';
import { dragDyn, flipDyn, gripsOf, place, setDyn } from './dyneval';
import { dimGeo } from './dimgeo';
import { evalTpl, fldOf, type Fld } from './field';
import { Easy } from './easy';
import { dimTxt, fieldCmd, seenEnv, tabNames, unflip } from './table';
import type { Ans, Cmd, Command, Draft, Req, Runner } from './runner';

/** Đầu cuối của nét vẽ gần nhất và hướng đi ra, để vẽ nối tiếp. */
function lastEnd(h: Runner): { p: Pt; t: Pt; arc: boolean } | null {
  const e = h.doc.visible().filter(e => e.type === 'line' || e.type === 'arc' || (e.type === 'poly' && !e.closed)).at(-1);
  if (!e) return null;
  const ps = prims(e), arc = e.type === 'arc', a = { arc, p: primAt(ps[0], 0), t: mul(primTangent(ps[0], 0), -1) }, b = { arc, p: primAt(ps[ps.length - 1], 1), t: primTangent(ps[ps.length - 1], 1) };
  return same(h.last, a.p) && !same(h.last, b.p) ? a : b;
}
function* cLine(h: Runner): Cmd {
  let p0 = yield* askPt(tr('Điểm đầu, Enter để nối tiếp nét vừa vẽ')), first: number | null = null;
  if (!p0) {
    const l = lastEnd(h); if (!l) throw new O.OpError(tr('Chưa có nét nào để nối tiếp.')); p0 = h.last = l.p;
    // Nối sau cung thì đoạn đi theo tiếp tuyến, chỉ hỏi dài bao nhiêu, như AutoCAD
    if (l.arc) { const at = (q: Pt) => line(l.p, add(l.p, mul(l.t, dist(q, l.p)))), a = yield* askPt(tr('Chiều dài đoạn, theo tiếp tuyến của cung'), { base: l.p, num: true, preview: q => [at(q)] }); if (!a || !(isPt(a) || 'num' in a)) return; const g = isPt(a) ? dist(a, l.p) : a.num; if (Math.abs(g) < 1e-9) return; const q = add(l.p, mul(l.t, g)); first = h.doc.add(line(l.p, q)); h.last = q; }
  }
  if (!isPt(p0)) return;
  const ps = [p0], ids: number[] = []; if (first !== null) { ids.push(first); ps.push(h.last); }
  for (;;) {
    const base = ps[ps.length - 1];
    const a = yield* askPt(tr('Điểm tiếp theo'), { base, opts: { ...(ps.length > 2 && { C: tr('Đóng') }), ...(ids.length && { U: tr('Lùi') }) }, preview: q => [line(base, q)] });
    if (!a) return;
    if (isPt(a)) { if (!same(a, base, 1e-9)) { ids.push(h.doc.add(line(base, a))); ps.push(a); } }
    else if ('opt' in a) {
      if (a.opt === 'C') { h.doc.add(line(base, p0)); return; }
      h.doc.remove(ids.pop()!); ps.pop(); h.last = ps[ps.length - 1];
    }
  }
}

/** Độ phình của cung từ a tới b, rời a theo hướng t. */
/** Độ phình của cung a → b đi qua s; null nếu thẳng hàng nhưng s nằm ngoài. */
const bulge3 = (a: Pt, s: Pt, b: Pt) => { const u = sub(a, s), w = sub(b, s), k = cross(u, w), th = Math.atan2(Math.abs(k), dot(u, w)); return th < 1e-6 ? null : Math.tan((Math.PI - th) / 2) * (cross(sub(b, a), sub(s, a)) > 0 ? -1 : 1); };
function* cPline(h: Runner): Cmd {
  const p0 = yield* askPt(tr('Điểm đầu'));
  if (!isPt(p0)) return;
  let v: Vtx[] = [{ ...p0, b: 0 }], arc = false, closed = false, cur = { a: h.mem.plw, z: h.mem.plw };
  h.log(tr`Bề rộng nét hiện tại: ${num(cur.a)}.`);
  /** Đa tuyến với cạnh cuối có độ phình b, bề rộng đang đặt, tới điểm q. */
  const grow = (b: number, q: Pt): Vtx[] => { const { x, y } = v[v.length - 1]; return [...v.slice(0, -1), { x, y, b, ...wid(cur.a, cur.z) }, { x: q.x, y: q.y, b: 0 }]; };
  /** Cạnh vừa vẽ xong thì cạnh sau tiếp tục bằng bề rộng cuối của nó. */
  const accept = (n: Vtx[]) => { v = n; cur = { a: cur.z, z: cur.z }; };
  const bulge = (q: Pt) => {
    const n = v.length, a = v[n - 1];
    let d = polar(pt(0, 0), 1, h.ucs.a);
    if (n > 1) d = primTangent(bulgePrim(v[n - 2], a, v[n - 2].b), 1);
    let t = ang(sub(q, a)) - ang(d);
    t = norm(t); if (t > Math.PI) t -= TAU;
    return arc ? Math.tan(Math.max(1e-4 - Math.PI, Math.min(Math.PI - 1e-4, t)) / 2) : 0;
  };
  const heading = () => (v.length > 1 ? primTangent(bulgePrim(v[v.length - 2], v[v.length - 1], v[v.length - 2].b), 1) : polar(pt(0, 0), 1, h.ucs.a));
  /** Hỏi điểm cuối của cung có độ phình tính theo f (null: không tạo được) rồi nối vào. */
  const arcTo = function* (base: Pt, f: (q: Pt) => number | null, msg = tr('Điểm cuối cung')): G<void> {
    for (;;) {
      const q = yield* askPt(msg, { base, preview: q => { const b = same(q, base) ? null : f(q); return b === null ? [] : [{ type: 'poly', closed: false, v: grow(b, q) }]; } });
      if (!isPt(q) || same(q, base)) return;
      const b = f(q);
      if (b !== null) { accept(grow(b, q)); return; }
      h.log(tr('Không có cung nào thỏa các giá trị này.'), true);
    }
  };
  /** Cung quay quanh tâm c một góc g (radian). */
  const spin = (base: Pt, c: Pt, g: number) => { const q = add(c, turned(sub(base, c), g)); accept(grow(Math.tan(g / 4), q)); h.last = q; };
  /** Cung bán kính r, góc ở tâm g, hỏi hướng của dây cung. */
  const swing = function* (base: Pt, r: number, g: number): G<void> {
    const end = (u: Pt) => add(base, mul(u, 2 * r * Math.sin(Math.abs(g) / 2))), u = yield* askDir(h, tr('Hướng dây cung'), base, q => (same(q, base) ? [] : [{ type: 'poly', closed: false, v: grow(Math.tan(g / 4), end(unit(sub(q, base)))) }]));
    if (u) { const q = end(u); accept(grow(Math.tan(g / 4), q)); h.last = q; }
  };
  const withNext = (q: Pt): Vtx[] => grow(bulge(q), q);
  try {
    for (;;) {
      const base = v[v.length - 1];
      const a = yield* askPt(arc ? tr('Điểm cuối cung') : tr('Điểm tiếp theo'), {
        base, opts: { ...(arc ? { L: tr('Đoạn thẳng'), CE: tr('Tâm'), S: tr('Điểm thứ hai'), R: tr('Bán kính'), D: tr('Hướng'), A: tr('Góc ở tâm') } : { A: tr('Cung'), L: tr('Độ dài') }), H: tr('Nửa bề rộng'), W: tr('Bề rộng'), ...(arc ? v.length > 1 && { CL: tr('Đóng') } : v.length > 2 && { C: tr('Đóng') }), ...(v.length > 1 && { U: tr('Lùi') }) }, also: !arc && v.length > 2 ? { CL: 'C' } : undefined,
        preview: q => [{ type: 'poly', closed: false, v: withNext(q) }],
      });
      if (!a) return;
      if (isPt(a)) { if (!same(a, base, 1e-9)) accept(withNext(a)); }
      else if ('opt' in a) {
        if (a.opt === 'W' || a.opt === 'H') {
          const k = a.opt === 'H' ? 2 : 1, n = k === 2 ? tr('Nửa bề rộng') : tr('Bề rộng');
          const s = (yield* askDist(h, tr`${n} đầu`, cur.a / k, x => x >= 0))!, e = (yield* askDist(h, tr`${n} cuối`, s, x => x >= 0))!;
          cur = { a: s * k, z: e * k }; h.last = base;
        } else if (!arc && a.opt === 'A') arc = true;
        else if (arc && a.opt === 'L') arc = false;
        else if (a.opt === 'L') { const l = yield* askDist(h, tr('Chiều dài đoạn, theo hướng đoạn trước'), undefined, x => x !== 0); if (l) { const q = add(base, mul(heading(), l)); accept(withNext(q)); h.last = q; } }
        else if (a.opt === 'A') { const g = yield* askNum(tr('Góc ở tâm (độ, âm là cùng chiều kim đồng hồ)'), undefined, x => x !== 0 && Math.abs(x) < 360);
          if (g) {
            const a = yield* askPt(tr('Điểm cuối cung'), { base, opts: { CE: tr('Tâm'), R: tr('Bán kính') }, preview: q => (same(q, base) ? [] : [{ type: 'poly', closed: false, v: grow(Math.tan((g * deg) / 4), q) }]) });
            if (isPt(a) && !same(a, base)) accept(grow(Math.tan((g * deg) / 4), a));
            else if (a && 'opt' in a && a.opt === 'CE') { const c = yield* askPt(tr('Tâm cung'), { base, preview: q => [line(base, q)] }); if (isPt(c) && !same(c, base)) spin(base, c, g * deg); }
            else if (a && 'opt' in a) { const r = yield* askDist(h, tr('Bán kính'), h.mem.polyR, x => x > 0); if (r) { h.mem.polyR = r; yield* swing(base, r, g * deg); } }
          } }
        else if (a.opt === 'R') {
          const r = yield* askDist(h, tr('Bán kính'), h.mem.polyR, x => x > 0);
          if (r) {
            h.mem.polyR = r; const f = (q: Pt) => { const s = dist(base, q) / 2 / r; return s > 1 + 1e-9 ? null : Math.tan(Math.asin(Math.min(1, s)) / 2); };
            for (;;) {
              const q = yield* askPt(tr('Điểm cuối cung'), { base, opts: { A: tr('Góc ở tâm') }, preview: q => { const b = same(q, base) ? null : f(q); return b === null ? [] : [{ type: 'poly', closed: false, v: grow(b, q) }]; } });
              if (q && 'opt' in q) { const g = yield* askNum(tr('Góc ở tâm (độ, âm là cùng chiều kim đồng hồ)'), undefined, x => x !== 0 && Math.abs(x) < 360); if (g) yield* swing(base, r, g * deg); break; }
              if (!isPt(q) || same(q, base)) break; const b = f(q); if (b !== null) { accept(grow(b, q)); break; } h.log(tr('Không có cung nào thỏa các giá trị này.'), true);
            }
          } // luôn ngược chiều kim đồng hồ, như AutoCAD
        } else if (a.opt === 'D') {
          const t = yield* askDir(h, tr('Hướng tiếp tuyến tại điểm đầu'), base);
          if (t) { h.last = base; yield* arcTo(base, q => tangentBulge(base, t, q)); }
        } else if (a.opt === 'S') {
          const s = yield* askPt(tr('Điểm thứ hai trên cung'), { base, preview: q => [line(base, q)] });
          if (isPt(s) && !same(s, base)) yield* arcTo(base, q => bulge3(base, s, q));
        } else if (a.opt === 'CE') {
          const c = yield* askPt(tr('Tâm cung'), { base, preview: q => [line(base, q)] });
          if (isPt(c) && !same(c, base)) {
            const r = dist(c, base), a0 = ang(sub(base, c)), end = (q: Pt) => polar(c, r, ang(sub(q, c))), b = (q: Pt) => Math.tan(norm(ang(sub(q, c)) - a0) / 4);
            const put = (q: Pt): Vtx[] => grow(b(q), end(q));
            const q = yield* askPt(tr('Điểm cuối cung (ngược chiều kim đồng hồ)'), { base: c, opts: { A: tr('Góc ở tâm'), L: tr('Độ dài dây cung') }, preview: q => (same(q, c) || same(end(q), base) ? [] : [{ type: 'poly', closed: false, v: put(q) }]) });
            if (q && 'opt' in q) { const g = q.opt === 'A' ? yield* askNum(tr('Góc ở tâm (độ, âm là cùng chiều kim đồng hồ)'), undefined, x => x !== 0 && Math.abs(x) < 360) : yield* askDist(h, tr('Độ dài dây cung'), undefined, x => x !== 0 && Math.abs(x) <= 2 * r + 1e-9); if (g) { const s = q.opt === 'A' ? g * deg : 2 * Math.asin(Math.min(1, Math.abs(g) / 2 / r)); spin(base, c, q.opt === 'L' && g < 0 ? TAU - s : s); } continue; }
            if (isPt(q) && !same(q, c) && !same(end(q), base)) { accept(put(q)); h.last = end(q); }
          }
        }
        else if (a.opt === 'C' || a.opt === 'CL') { accept(grow(bulge(p0), p0).slice(0, -1)); closed = true; return; }
        else { const { x, y, w0 = 0, w1 = 0 } = v[v.length - 2]; v = [...v.slice(0, -2), { x, y, b: 0 }]; cur = { a: w0, z: w1 }; h.last = v[v.length - 1]; }
      }
    }
  } finally { h.mem.plw = cur.z; if (v.length > 1) h.doc.add({ type: 'poly', closed, v }); }
}

function* cCircle(h: Runner): Cmd {
  const a = yield* askPt(tr('Tâm đường tròn'), { opts: { '2P': tr('2 điểm'), '3P': tr('3 điểm'), T: tr('Tiếp xúc 2 đường') } });
  if (!a) return;
  if ('opt' in a && a.opt === 'T') return yield* tanTanRadius(h);
  if (isPt(a)) {
    let k = 1;
    for (;;) {
      const r = yield* askPt(`${k === 1 ? tr('Bán kính') : tr('Đường kính')}${h.mem.radius ? ` <${num(h.mem.radius / k)}>` : ''}`, { base: a, num: true, opts: k === 1 ? { D: tr('Đường kính') } : undefined, preview: q => (dist(a, q) > 0 ? [circle(a, dist(a, q) * k), line(a, q)] : []) });
      if (!r && !h.mem.radius) return;
      if (r && 'opt' in r) { k = 0.5; continue; }
      const v = !r ? h.mem.radius : (isPt(r) ? dist(a, r) : r.num) * k;
      if (v > 0) { h.mem.radius = v; h.doc.add(circle(a, v)); return; }
      h.log(tr('Bán kính phải lớn hơn 0.'), true);
    }
  }
  if (!('opt' in a)) return;
  const p = yield* askPt(tr('Điểm thứ nhất'));
  if (!isPt(p)) return;
  const two = (q: Pt) => circle(mid(p, q), dist(p, q) / 2);
  const q = yield* askPt(tr('Điểm thứ hai'), { base: p, preview: q => (a.opt === '2P' ? (same(p, q) ? [] : [two(q)]) : [line(p, q)]) });
  if (!isPt(q) || same(p, q)) return;
  if (a.opt === '2P') { h.doc.add(two(q)); return; }
  const three = (s: Pt) => { const o = circle3(p, q, s); return o ? [circle(o.c, o.r)] : []; };
  const s = yield* askPt(tr('Điểm thứ ba'), { base: q, preview: three });
  if (!isPt(s)) return;
  if (!three(s).length) throw new O.OpError(tr('Ba điểm thẳng hàng.'));
  h.doc.add(three(s)[0]);
}

/** Cung tâm c bắt đầu tại s, góc quét w (âm là cùng chiều kim đồng hồ). */
const arcBy = (c: Pt, s: Pt, w: number): Shape => arcShape({ k: 'a', c, r: dist(c, s), a0: ang(sub(s, c)), sw: w });
const arcEnd = (c: Pt, s: Pt, q: Pt) => arcBy(c, s, norm(ang(sub(q, c)) - ang(sub(s, c))) || TAU - 1e-9);
/** Đã có tâm và điểm đầu: hỏi điểm cuối, góc ở tâm hoặc dây cung. */
function* arcFrom(h: Runner, c: Pt, s: Pt): Cmd {
  const e = yield* askPt(tr('Điểm cuối (ngược chiều kim đồng hồ)'), { base: c, opts: { A: tr('Góc ở tâm'), L: tr('Dây cung') }, preview: q => (same(c, q) ? [] : [arcEnd(c, s, q)]) });
  if (isPt(e)) { if (!same(c, e)) h.doc.add(arcEnd(c, s, e)); return; }
  if (!e || !('opt' in e)) return;
  if (e.opt === 'A') { const g = yield* askNum(tr('Góc ở tâm (độ, âm là cùng chiều kim đồng hồ)'), undefined, v => v !== 0 && Math.abs(v) < 360); if (g) h.doc.add(arcBy(c, s, g * deg)); return; }
  const r = dist(c, s), l = yield* askDist(h, tr('Chiều dài dây cung (âm để lấy cung lớn)'), undefined, v => v !== 0 && Math.abs(v) <= 2 * r);
  if (l) { const w = 2 * Math.asin(Math.min(1, Math.abs(l) / 2 / r)); h.doc.add(arcBy(c, s, l > 0 ? w : TAU - w)); }
}
function* cArc(h: Runner): Cmd {
  const a = yield* askPt(tr('Điểm đầu của cung, Enter để nối tiếp nét vừa vẽ'), { opts: { C: tr('Tâm') } });
  const bow = (s: Pt, e: Pt, b: number | null): Shape[] => (b === null || same(s, e) ? [] : [O.arcFromBulge(s, e, b)]);
  if (!a) {
    const l = lastEnd(h);
    if (!l) throw new O.OpError(tr('Chưa có nét nào để nối tiếp.'));
    const q = yield* askPt(tr('Điểm cuối cung'), { base: l.p, preview: q => bow(l.p, q, tangentBulge(l.p, l.t, q)) });
    if (isPt(q)) bow(l.p, q, tangentBulge(l.p, l.t, q)).forEach(s => h.doc.add(s));
    return;
  }
  if (!isPt(a)) {
    const c = yield* askPt(tr('Tâm cung'));
    if (!isPt(c)) return;
    const s = yield* askPt(tr('Điểm đầu'), { base: c, preview: q => [line(c, q)] });
    if (isPt(s) && !same(c, s)) yield* arcFrom(h, c, s);
    return;
  }
  const b = yield* askPt(tr('Điểm thứ hai trên cung'), { base: a, opts: { C: tr('Tâm'), E: tr('Điểm cuối') }, preview: q => [line(a, q)] });
  if (!b) return;
  if (isPt(b)) {
    const mk = (q: Pt) => { const r = O.arc3(a, b, q); return r ? [r] : []; };
    const c = yield* askPt(tr('Điểm cuối'), { base: b, preview: mk });
    if (!isPt(c)) return;
    if (!mk(c).length) throw new O.OpError(tr('Ba điểm thẳng hàng.'));
    h.doc.add(mk(c)[0]);
    return;
  }
  if (!('opt' in b)) return;
  if (b.opt === 'C') { const c = yield* askPt(tr('Tâm cung'), { base: a, preview: q => [line(a, q)] }); if (isPt(c) && !same(c, a)) yield* arcFrom(h, c, a); return; }
  const e = yield* askPt(tr('Điểm cuối cung'), { base: a, preview: q => [line(a, q)] });
  if (!isPt(e) || same(a, e)) return;
  const c = yield* askPt(tr('Tâm cung'), { base: a, opts: { A: tr('Góc ở tâm'), D: tr('Hướng'), R: tr('Bán kính') }, preview: q => (same(q, a) || same(q, e) ? [] : [arcEnd(q, a, e)]) });
  if (isPt(c)) { if (!same(c, a) && !same(c, e)) h.doc.add(arcEnd(c, a, e)); return; }
  if (!c || !('opt' in c)) return;
  if (c.opt === 'A') { const g = yield* askNum(tr('Góc ở tâm (độ, âm là cùng chiều kim đồng hồ)'), undefined, v => v !== 0 && Math.abs(v) < 360); if (g) bow(a, e, Math.tan((g * deg) / 4)).forEach(s => h.doc.add(s)); }
  else if (c.opt === 'D') { const t = yield* askDir(h, tr('Hướng tiếp tuyến tại điểm đầu'), a, q => (same(q, a) ? [] : bow(a, e, tangentBulge(a, sub(q, a), e)))); if (t) bow(a, e, tangentBulge(a, t, e)).forEach(s => h.doc.add(s)); }
  else {
    const half = dist(a, e) / 2, r = yield* askDist(h, tr`Bán kính (tối thiểu ${num(half)}, âm để lấy cung lớn)`, undefined, v => Math.abs(v) >= half - 1e-9 && v !== 0);
    if (r) { const w = 2 * Math.asin(Math.min(1, half / Math.abs(r))); bow(a, e, Math.tan((r > 0 ? w : TAU - w) / 4)).forEach(s => h.doc.add(s)); }
  }
}

/** Hình chữ nhật từ góc a, cạnh w và h có dấu, xoay rot; góc được bo hoặc vát nếu cạnh đủ dài. */
export function rectShape(a: Pt, w: number, h: number, rot: number, { r, d1, d2, lw = 0 }: { r: number; d1: number; d2: number; lw?: number }): PolyS {
  const W = Math.abs(w), H = Math.abs(h), flip = w * h < 0, c = [pt(0, 0), pt(w, 0), pt(w, h), pt(0, h)], v: Vtx[] = [];
  const cut = r > 0 ? [r, r] : [d1, d2], ok = cut[0] + cut[1] > 0 && cut[0] + cut[1] <= Math.min(W, H) + 1e-9;
  c.forEach((q, i) => {
    if (!ok) { v.push({ ...q, b: 0 }); return; }
    const p = add(q, mul(unit(sub(c[(i + 3) % 4], q)), cut[0])), n = add(q, mul(unit(sub(c[(i + 1) % 4], q)), cut[1]));
    if (!v.length || !same(v[v.length - 1], p, 1e-9)) v.push({ ...p, b: 0 });
    v[v.length - 1].b = r > 0 ? Math.tan(Math.PI / 8) * (flip ? -1 : 1) : 0;
    v.push({ ...n, b: 0 });
  });
  if (v.length > 4 && same(v[0], v[v.length - 1], 1e-9)) v.pop();
  const x = pt(Math.cos(rot), Math.sin(rot));
  return { type: 'poly', closed: true, v: v.map(q => ({ x: a.x + q.x * x.x - q.y * x.y, y: a.y + q.x * x.y + q.y * x.x, b: q.b, ...wid(lw) })) };
}

/** RECTANG theo AutoCAD: bo, vát và góc xoay được nhớ cho lần vẽ sau. */
function* cRect(h: Runner): Cmd {
  const m = h.mem.rect, pos = (v: number) => v > 0, nonNeg = (v: number) => v >= 0;
  const modes = [m.r ? tr`bo R=${num(m.r)}` : '', !m.r && (m.d1 || m.d2) ? tr`vát ${num(m.d1)} × ${num(m.d2)}` : '', m.rot ? tr`xoay ${num(m.rot)}°` : '', m.lw ? tr`bề rộng nét ${num(m.lw)}` : ''].filter(Boolean);
  if (modes.length) h.log(tr`Đang dùng: ${modes.join(', ')}.`);
  let a: Pt;
  for (;;) {
    const q = yield* askPt(tr('Góc thứ nhất'), { opts: { C: tr('Vát góc'), F: tr('Bo góc'), W: tr('Bề rộng nét') } });
    if (!q) return;
    if (isPt(q)) { a = q; break; }
    if (!('opt' in q)) continue;
    if (q.opt === 'W') m.lw = (yield* askDist(h, tr('Bề rộng nét (0 là nét thường)'), m.lw, nonNeg))!;
    else if (q.opt === 'F') { m.r = (yield* askDist(h, tr('Bán kính bo (0 là không bo)'), m.r, nonNeg))!; m.d1 = m.d2 = 0; }
    else { m.d1 = (yield* askDist(h, tr('Khoảng vát thứ nhất (0 là không vát)'), m.d1, nonNeg))!; m.d2 = (yield* askDist(h, tr('Khoảng vát thứ hai'), m.d1, nonNeg))!; m.r = 0; }
  }
  const rot = () => m.rot * deg + h.ucs.a, local = (q: Pt) => { const d = sub(q, a), c = Math.cos(rot()), s = Math.sin(rot()); return pt(d.x * c + d.y * s, d.y * c - d.x * s); };
  const make = (w: number, t: number) => rectShape(a, w, t, rot(), m);
  for (;;) {
    const b = yield* askPt(tr('Góc đối diện'), { rect: a, rot: rot(), opts: { D: tr('Kích thước'), A: tr('Diện tích'), R: m.rot ? tr`Góc xoay, đang là ${num(m.rot)}°` : tr('Góc xoay') }, preview: q => { const d = local(q); return [make(d.x, d.y)]; } });
    if (!b) return;
    if (isPt(b)) {
      const d = local(b);
      if (Math.abs(d.x) > 1e-9 && Math.abs(d.y) > 1e-9) { h.doc.add(make(d.x, d.y)); return; }
      h.log(tr('Hình chữ nhật phải có chiều rộng và chiều cao.'), true); h.last = a;
    } else if (!('opt' in b)) continue;
    else if (b.opt === 'R') {
      const q = yield* askPt(tr('Góc xoay'), { base: a, num: true, turn: true, preview: q => (same(a, q) ? [] : [line(a, q)]) });
      if (q && 'num' in q) m.rot = q.num; else if (isPt(q) && !same(a, q)) m.rot = norm(ang(h.flat(sub(q, a)))) / deg;
      h.last = a;
    } else if (b.opt === 'A') {
      const s = (yield* askNum(tr('Diện tích'), m.w * m.h, pos))!, by = yield* askOpt(tr('Tính theo cạnh nào'), { L: tr('Cạnh theo X'), W: tr('Cạnh theo Y') }, 'L');
      const k = (yield* askDist(h, by === 'L' ? tr('Cạnh theo X') : tr('Cạnh theo Y'), by === 'L' ? m.w : m.h, pos))!;
      // Phần mất ở bốn góc được bù để diện tích đúng bằng số đã nhập
      const lost = m.r ? (4 - Math.PI) * m.r * m.r : 2 * m.d1 * m.d2, cut = m.r ? 2 * m.r : m.d1 + m.d2, full = (s + lost) / k, t = cut > 0 && cut <= Math.min(k, full) ? full : s / k;
      [m.w, m.h] = by === 'L' ? [k, t] : [t, k];
      h.doc.add(make(m.w, m.h)); return;
    } else {
      m.w = (yield* askDist(h, tr('Chiều rộng'), m.w, pos))!;
      m.h = (yield* askDist(h, tr('Chiều cao'), m.h, pos))!;
      const side = (q: Pt) => { const d = h.flat(sub(q, a)); /* dấu xét trên hệ trục đang dùng, không theo góc xoay của hình, như AutoCAD */ return make(d.x < 0 ? -m.w : m.w, d.y < 0 ? -m.h : m.h); };
      const q = yield* askPt(tr('Bấm chọn phía đặt hình, Enter để đặt lên trên bên phải'), { noSnap: true, preview: q => [side(q)] });
      h.doc.add(isPt(q) ? side(q) : make(m.w, m.h)); return;
    }
  }
}

function* cPolygon(h: Runner): Cmd {
  const n = yield* askNum(tr('Số cạnh'), h.mem.sides, v => Number.isInteger(v) && v >= 3 && v <= 1024);
  if (!n) return;
  h.mem.sides = n;
  const c = yield* askPt(tr('Tâm đa giác'), { opts: { E: tr('Theo cạnh') } });
  if (c && 'opt' in c) {
    const a = yield* askPt(tr('Đầu thứ nhất của cạnh'));
    if (!isPt(a)) return;
    const mk = (q: Pt) => { const l = dist(a, q), t = ang(sub(q, a)), ps = [a]; for (let i = 0; i < n - 1; i++) ps.push(polar(ps[i], l, t + (i * TAU) / n)); return poly(ps, true); };
    const b = yield* askPt(tr('Đầu thứ hai của cạnh'), { base: a, preview: q => (same(a, q) ? [] : [mk(q)]) });
    if (isPt(b) && !same(a, b)) h.doc.add(mk(b));
    return;
  }
  if (!isPt(c)) return;
  const kind = yield* askOpt(tr('Nội tiếp hay ngoại tiếp đường tròn?'), { I: tr('Nội tiếp'), C: tr('Ngoại tiếp') }, 'I');
  const mk = (r: number, a: number) => {
    const k = kind === 'I' ? 0 : Math.PI / n, R = r / Math.cos(k);
    return poly(Array.from({ length: n }, (_, i) => polar(c, R, a + k + (i * TAU) / n)), true);
  };
  const r = yield* askPt(tr('Bán kính'), { base: c, num: true, preview: q => (same(q, c) ? [] : [mk(dist(c, q), ang(sub(q, c)))]) });
  if (isPt(r)) { if (!same(r, c)) h.doc.add(mk(dist(c, r), ang(sub(r, c)))); }
  else if (r && 'num' in r && r.num > 0) h.doc.add(mk(r.num, h.ucs.a - Math.PI / 2 + (kind === 'I' ? Math.PI / n : 0))); // gõ số thì cạnh dưới nằm ngang, như AutoCAD
}

function* cEllipse(h: Runner): Cmd {
  let arc = false, a = yield* askPt(tr('Đầu trục thứ nhất'), { opts: { A: tr('Cung elip'), C: tr('Tâm') } });
  if (a && 'opt' in a && a.opt === 'A') { arc = true; a = yield* askPt(tr('Đầu trục thứ nhất của cung elip'), { opts: { C: tr('Tâm') } }); }
  if (!a) return;
  let c: Pt, u: Pt;
  if (isPt(a)) {
    const p = a, b = yield* askPt(tr('Đầu kia của trục'), { base: p, preview: q => [line(p, q)] });
    if (!isPt(b) || same(p, b)) return;
    c = mid(p, b); u = sub(p, c); // trục lớn hướng về điểm chỉ trước, như AutoCAD
  } else {
    const o = yield* askPt(tr('Tâm elip'));
    if (!isPt(o)) return;
    const b = yield* askPt(tr('Đầu trục'), { base: o, preview: q => [line(o, q)] });
    if (!isPt(b) || same(b, o)) return;
    c = o; u = sub(b, o);
  }
  const l = len(u);
  const mk = (r: number): EllipseS => (r <= l ? { type: 'ellipse', c, mj: u, ratio: r / l, a0: 0, a1: TAU } : { type: 'ellipse', c, mj: mul(perp(unit(u)), r), ratio: l / r, a0: 0, a1: TAU });
  const b = yield* askPt(tr('Bán trục thứ hai'), { base: c, num: true, opts: { R: tr('Góc nghiêng') }, preview: q => (same(q, c) ? [] : [mk(dist(q, c))]) });
  let r = isPt(b) ? dist(b, c) : b && 'num' in b ? b.num : 0;
  if (b && 'opt' in b) { const g = yield* askNum(tr('Góc nghiêng của đường tròn quanh trục (0 đến 89.4 độ)'), undefined, v => Math.abs(v) <= 89.4); if (g === null) return; r = l * Math.cos(g * deg); }
  if (!(r > 0)) return;
  const e = mk(r);
  if (!arc) { h.doc.add(e); return; }
  // Góc gõ vào đo từ trục lớn; tham số elip khác góc thật nên phải đổi
  const par = (dir: number) => { const w = dir - ang(e.mj); return norm(Math.atan2(Math.sin(w) / e.ratio, Math.cos(w))); }, a0 = ang(e.mj);
  const s = yield* askPt(tr('Góc đầu (độ, tính từ trục lớn)'), { base: c, num: true, preview: q => [e, line(c, q)] });
  if (!s || 'opt' in s) return;
  const d0 = isPt(s) ? ang(sub(s, c)) : a0 + s.num * deg, t0 = par(d0), cut = (d: number): EllipseS => ({ ...e, a0: t0, a1: par(d) });
  const t = yield* askPt(tr('Góc cuối (độ)'), { base: c, num: true, opts: { I: tr('Góc quét') }, preview: q => (same(q, c) ? [] : [cut(ang(sub(q, c)))]) });
  if (!t) return;
  if ('opt' in t) { const g = yield* askNum(tr('Góc quét (độ)'), 180, v => v > 0 && v <= 360); if (g) h.doc.add(cut(d0 + g * deg)); return; }
  h.doc.add(cut(isPt(t) ? ang(sub(t, c)) : a0 + t.num * deg));
}

function* cPoint(h: Runner): Cmd { for (;;) { const p = yield* askPt(tr('Vị trí điểm')); if (!isPt(p)) return; h.doc.add({ type: 'point', p }); if (h.scripted) return; } }

/** Kiểu căn chữ như AutoCAD: tên, căn ngang, căn đứng. */
const JUST: Record<string, [string, 0 | 1 | 2, 0 | 1 | 2 | 3]> = {
  L: [tr('trái'), 0, 0], C: [tr('giữa'), 1, 0], R: [tr('phải'), 2, 0], M: [tr('chính giữa'), 1, 2], TL: [tr('trên trái'), 0, 3], TC: [tr('trên giữa'), 1, 3], TR: [tr('trên phải'), 2, 3],
  ML: [tr('giữa trái'), 0, 2], MC: [tr('tâm'), 1, 2], MR: [tr('giữa phải'), 2, 2], BL: [tr('dưới trái'), 0, 1], BC: [tr('dưới giữa'), 1, 1], BR: [tr('dưới phải'), 2, 1],
};
/** Hai cách căn chữ nằm vừa giữa hai điểm. */
const SPAN = { A: tr('vừa khít, đổi cỡ chữ'), F: tr('vừa khít, đổi bề rộng chữ') };
/** Chữ bắt đầu ở t.p và kết thúc ở cách đó d: đổi bề rộng chữ (wide) hoặc cả cỡ chữ. */
const spread = <T extends TextS>(t: T, d: number, wide: boolean): T => { const w = textBox(t).x1, k = w > 1e-9 && d > 1e-9 ? d / w : 1; return wide ? { ...t, wf: (t.wf ?? 1) * k } : { ...t, h: t.h * k }; };
/** Hỏi hai đầu của dòng chữ vừa khít, và cỡ chữ nếu chỉ đổi bề rộng. */
function* askSpan(h: Runner, wide: boolean): G<{ p: Pt; rot: number; h: number; fit: <T extends TextS>(t: T) => T } | null> {
  const a = yield* askPt(tr('Điểm đầu của dòng chữ')); if (!isPt(a)) return null;
  const b = yield* askPt(tr('Điểm cuối của dòng chữ'), { base: a, preview: q => [line(a, q)] }); if (!isPt(b) || same(a, b)) return null;
  const fixed = h.doc.textStyle.h, z = wide ? fixed || (yield* askDist(h, tr('Chiều cao chữ'), h.mem.textH, v => v > 0)) : h.mem.textH; if (!z) return null;
  if (wide && !fixed) h.mem.textH = z; return { p: a, rot: norm(ang(sub(b, a))), h: z, fit: t => spread(t, dist(a, b), wide) };
}
function* cText(h: Runner): Cmd {
  let p: Pt;
  for (;;) {
    const a = yield* askPt(tr`Điểm chèn chữ (căn ${JUST[h.mem.just][0]}, kiểu ${h.doc.textStyle.name})`, { opts: { J: tr('Căn lề'), S: tr('Kiểu chữ') } });
    if (!a) return;
    if (isPt(a)) { p = a; break; }
    if (!('opt' in a)) continue;
    if (a.opt === 'J') {
      const j = yield* askOpt(tr('Căn theo'), { ...Object.fromEntries(Object.entries(JUST).map(([k, v]) => [k, v[0]])), ...SPAN }, h.mem.just); if (!(j in SPAN)) { h.mem.just = j; continue; }
      const s = yield* askSpan(h, j === 'F'); if (s) yield* newText(h, { type: 'text', p: s.p, h: s.h, rot: s.rot, s: '', ha: 0, va: 0 }, undefined, s.fit); return;
    }
    const n = yield { kind: 'text', msg: tr`Tên kiểu chữ (${h.doc.styles.map(s => s.name).join(', ')})`, def: h.doc.textStyle.name }, s = n && 'text' in n && h.doc.styles.find(s => s.name.toLowerCase() === n.text.trim().toLowerCase());
    if (s) h.doc.textStyle = s; else h.log(tr('Không có kiểu chữ này. Dùng ST để tạo.'), true);
  }
  const fixed = h.doc.textStyle.h, height = fixed || (yield* askDist(h, tr('Chiều cao chữ'), h.mem.textH, v => v > 0)); // kiểu chữ có chiều cao cố định thì không hỏi, như AutoCAD
  if (!height) return;
  if (!fixed) h.mem.textH = height;
  const rot = (yield* askTurn(h, tr('Góc xoay (độ)'), p, h.mem.textRot)) ?? 0;
  h.mem.textRot = rot;
  const t: TextS = { type: 'text', p, h: height, rot: norm(rot * deg + h.ucs.a), s: '', ha: JUST[h.mem.just][1], va: JUST[h.mem.just][2] };
  yield* newText(h, t);
}
/** Gõ chữ có thể xen trường, viết {=công thức}. Trả về null khi bỏ hoặc không sửa gì; t là mẫu khi có trường, v là chữ của mẫu. */
function* askWords(h: Runner, msg: string, old: { s: string; fld?: Fld }, plain: string | undefined, o: { at: TextS & { id?: number }; once?: boolean; free?: boolean; empty?: string }, redo: (d: Draft) => Cmd, d?: Draft): G<{ s: string; t?: string; v: string } | null> {
  const f = fldOf(old), z = d?.z ?? new Easy(tabNames(h.doc)), was = d?.was ?? (f ? z.show(f.t, true) ?? f.t : plain ?? ''), { empty, ...r } = o;
  const a = yield { kind: 'text', msg, ...((f || plain !== undefined) && { def: was.replace(/\n/g, '\\P') }), ...r, fld: { z, was, redo, s: d?.s ?? was, a: d?.a ?? 0, b: d?.b ?? was.length, ...(empty && { empty }) } };
  if (!a || !('text' in a)) return null;
  const s = a.text.replace(/\\P/g, '\n'); if (!s.trim() || s === was) return null;
  const c = z.read(s, true, false); if (c === null) return { s, v: s };
  if (z.miss.length) h.log(tr`Không có ${[...new Set(z.miss)].join(', ')} trong bản vẽ.`, true);
  const t = symbols(c); return { s, t, v: evalTpl(t, seenEnv(h.doc.env())()) ?? '----' };
}
function* newText(h: Runner, t: TextS, d?: Draft, fit: <T extends TextS>(t: T) => T = t => t): Cmd {
  const r = yield* askWords(h, tr('Nội dung (gõ \\P để xuống dòng)'), { s: '' }, undefined, { at: { ...t, ...styled(h.doc.textStyle) } }, d => newText(h, t, d, fit), d), look = styled(h.doc.textStyle);
  if (r) h.doc.add(fit({ ...look, ...(r.t ? { ...t, s: r.v, fld: { t: r.t, v: r.v } } : retyped(t, r.s)) }));
}
/** Sửa chữ của một đối tượng chữ hoặc kích thước. */
function* editWords(h: Runner, id: number, d?: Draft): Cmd {
  const e = h.doc.get(id), redo = (d: Draft) => editWords(h, id, d);
  if (e?.type === 'text') {
    const r = yield* askWords(h, tr('Nội dung mới'), e, editOf(e), { at: e, once: !e.s.includes('\n') && !e.ff }, redo, d);
    if (r?.t) yield* fieldCmd(h, r.t, r.v, id); else if (r) { const { fld, ...o } = e; h.doc.replace(id, retyped(o as typeof e, r.s)); }
  } else if (e?.type === 'dim') {
    const r = yield* askWords(h, tr('Chữ kích thước (<> là giá trị đo)'), dimTxt(e), e.text ?? '<>', { at: { ...dimGeo(e).text, id }, once: !e.text?.includes('\n'), free: true, empty: '<>' }, redo, d);
    if (r?.t) yield* fieldCmd(h, r.t, r.v, id); else if (r) { const { fld, ...o } = e; h.doc.replace(id, { ...o, text: r.s.trim() === '<>' ? undefined : r.s } as typeof e); }
  }
}
function* cEditText(h: Runner): Cmd {
  let e = h.sel.size === 1 ? h.doc.get([...h.sel][0]) : undefined;
  if (e?.type !== 'text' && e?.type !== 'dim' && e?.type !== 'insert' && e?.type !== 'leader') {
    const a = yield { kind: 'pick', msg: tr('Chọn chữ, kích thước hoặc khối có thuộc tính') };
    if (!a || !('id' in a)) return;
    e = h.doc.get(a.id);
  }
  if (e?.type === 'text' || e?.type === 'dim') yield* editWords(h, e.id);
  else if (e?.type === 'leader') {
    const p = e.arms[0].p, t: TextS = e.text ?? { type: 'text', p: add(p, pt(((e.arms[0].u.x < 0 ? -1 : 1) * e.z) / 2, e.z / 2)), h: e.z, rot: 0, s: '', ha: e.arms[0].u.x < 0 ? 2 : 0, va: 3 };
    const a = yield { kind: 'text', msg: tr('Nội dung mới'), def: t.s.replace(/\n/g, '\\P'), at: t };
    if (a && 'text' in a && a.text.trim()) h.doc.replace(e.id, retext(e, { ...t, s: symbols(a.text.replace(/\\P/g, '\n')) }));
  } else if (e?.type === 'insert' && e.att?.length) {
    const att = [...e.att];
    for (let i = 0; i < att.length; i++) { const t = tagsOf(e.def).find(x => x.tag === att[i].tag), a = yield { kind: 'text', free: true, msg: t?.prompt || att[i].tag, def: editOf(att[i]) }; if (a && 'text' in a) att[i] = retyped(att[i], a.text); }
    h.doc.replace(e.id, { ...e, att });
  } else throw new O.OpError(tr('Đối tượng không có chữ để sửa.'));
}

function* cErase(h: Runner): Cmd { const es = yield* select(h); if (es.length) erased.set(h.doc, es); h.doc.remove(es.map(e => e.id)); if (es.length) h.log(tr`Đã xóa ${es.length} đối tượng.`); }

/** Độ dời nhập thẳng dạng x,y, tính từ gốc tọa độ. */
/** Độ dời Z giữa hai điểm gõ vào, a: điểm gốc; điểm gốc bấm chuột thì không biết cao độ nên bỏ và báo. */
type P3 = Pt & { z?: number; rise?: number };
function rise(h: Runner, a: P3 | null, b: P3): number { if (b.rise !== undefined) return b.rise; if (!a) return b.z ?? 0; if (b.z === undefined) { if (a.z) h.log(tr('Điểm đến không gõ cao độ nên đã bỏ phần Z của điểm gốc.'), true); return 0; } if (a.z !== undefined) return b.z - a.z; if (b.z) h.log(tr('Điểm gốc không gõ cao độ nên đã bỏ phần Z. Gõ @dx,dy,dz để dời theo Z.'), true); return 0; }
const shift3 = (h: Runner, es: Entity[], d: Pt, dz: number): O.Mat => { const n = dz ? es.filter(e => !O.hasZ(e)).length : 0; if (n) h.log(tr`${n} đối tượng không có cao độ nên chỉ dời trên mặt phẳng.`, true); return { ...O.translate(d), ...(dz && { dz }) }; };
function* shiftBy(es: Entity[]): G<Pt | null> { const q = yield* askPt(tr('Độ dời x,y'), { z: true, base: pt(0, 0), noSnap: true, preview: q => moved(es, O.translate(q)) }); return isPt(q) ? q : null; }
function* cMove(h: Runner): Cmd {
  const es = yield* select(h);
  if (!es.length) return;
  const go = (d: Pt, dz: number) => { const m = shift3(h, es, d, dz), m2 = O.translate(d); es.forEach(e => h.doc.replace(e.id, O.transform(e as Shape, O.hasZ(e) ? m : m2))); };
  const a = yield* askPt(tr('Điểm gốc'), { z: true, opts: { D: tr('Độ dời') } });
  if (!a) return;
  if (!isPt(a)) { h.last = pt(0, 0); const d = yield* shiftBy(es); if (d) go(d, rise(h, null, d)); return; }
  const b = yield* askPt(tr('Điểm đến, Enter để lấy điểm gốc làm độ dời'), { z: true, base: pt(a.x, a.y), preview: q => moved(es, O.translate(sub(q, a))) });
  if (!b) go(a, rise(h, null, a)); else if (isPt(b)) go(sub(b, a), rise(h, a, b));
}
/** Nhiều bản sao cách đều trên một đường thẳng. */
function* copyRow(h: Runner, es: Entity[], a: Pt): G<void> {
  const n = yield* askNum(tr('Số bản, kể cả bản gốc'), h.mem.copyN, v => Number.isInteger(v) && v > 1 && v * es.length <= 100000);
  if (!n) return;
  h.mem.copyN = n;
  let fit = false;
  for (;;) {
    const at = (q: Pt) => Array.from({ length: n - 1 }, (_, i) => O.translate(mul(sub(q, a), (i + 1) / (fit ? n - 1 : 1))));
    const b = yield* askPt(fit ? tr('Vị trí bản cuối cùng') : tr('Vị trí bản thứ hai'), { base: a, opts: fit ? { S: tr('Theo khoảng cách') } : { F: tr('Dàn đều tới điểm cuối') }, preview: q => at(q).slice(0, Math.max(1, Math.floor(400 / es.length))).flatMap(m => moved(es, m)) });
    if (!b) return;
    if (!isPt(b)) { fit = !fit; continue; }
    for (const m of at(b)) clone(h, es, m);
    h.log(tr`Đã sao chép thành ${n} bản.`);
    return;
  }
}
function* cCopy(h: Runner): Cmd {
  const es = yield* select(h);
  if (!es.length) return;
  const put = (d: Pt, dz: number) => { const m = shift3(h, es, d, dz), up = es.filter(e => !dz || O.hasZ(e)), low = es.filter(e => dz && !O.hasZ(e)); if (up.length) clone(h, up, m); if (low.length) clone(h, low, O.translate(d)); };
  let a: Pt, one = h.scripted || h.mem.copyOne; // trong file lệnh, COPY chép một lần trừ khi có M
  for (;;) {
    const q = yield* askPt(tr`Điểm gốc (chép ${one ? tr('một lần') : tr('nhiều lần')})`, { z: true, opts: { D: tr('Độ dời'), ...(h.scripted && { M: tr('Chép nhiều lần') }), O: one ? tr('Chép nhiều lần') : tr('Chép một lần') } });
    if (!q) return;
    if (isPt(q)) { a = q; break; }
    if (!('opt' in q)) continue;
    if (q.opt === 'M') { one = false; continue; }
    if (q.opt === 'O') { if (h.scripted) one = (yield* askOpt(tr('Cách chép'), { S: tr('Chép một lần'), M: tr('Chép nhiều lần') }, 'M')) === 'S'; else one = h.mem.copyOne = !h.mem.copyOne; continue; }
    h.last = pt(0, 0);
    const d = yield* shiftBy(es);
    if (d) put(d, rise(h, null, d));
    return;
  }
  const marks: number[] = [];
  for (;;) {
    const b = yield* askPt(marks.length ? tr('Điểm đến, Enter để kết thúc') : tr('Điểm đến, Enter để lấy điểm gốc làm độ dời'), { z: true, base: pt(a.x, a.y), opts: { A: tr('Sao chép đều'), ...(marks.length && { U: tr('Lùi') }) }, preview: q => moved(es, O.translate(sub(q, a))) });
    if (!b) { if (!marks.length) put(a, rise(h, null, a)); return; }
    if ('opt' in b && b.opt === 'U') { h.doc.back(marks.pop()!); continue; }
    marks.push(h.doc.mark());
    if (isPt(b)) put(sub(b, a), rise(h, a, b)); else yield* copyRow(h, es, a);
    if (one) return;
  }
}
function* cRotate(h: Runner): Cmd {
  const es = yield* select(h);
  if (!es.length) return;
  const o = yield* askPt(tr('Tâm xoay'));
  if (!isPt(o)) return;
  const u = h.ucs.a; let copy = false, ref = u, fresh = true; // góc đo từ trục X của hệ trục đang dùng
  for (;;) {
    const a = yield* askPt(!fresh ? tr('Góc mới (độ)') : tr('Góc xoay (độ)'), { base: o, num: true, turn: true, opts: { ...(!copy && { C: tr('Sao chép') }), R: tr('Tham chiếu') }, preview: q => [line(o, q), ...moved(es, O.rotation(o, ang(sub(q, o)) - ref))] });
    if (!a) return;
    if ('opt' in a) {
      if (a.opt === 'C') { copy = true; continue; }
      const r = yield* askPt(tr('Góc tham chiếu (độ), hoặc điểm thứ nhất'), { num: true });
      if (!r) return;
      if (isPt(r)) { const s = yield* askPt(tr('Điểm thứ hai'), { base: r, preview: q => [line(r, q)] }); if (!isPt(s) || same(r, s)) return; ref = ang(sub(s, r)); } else if ('num' in r) ref = r.num * deg + u;
      fresh = false;
      continue;
    }
    const m = O.rotation(o, (isPt(a) ? ang(sub(a, o)) : a.num * deg + u) - ref);
    if (copy) clone(h, es, m); else es.forEach(e => h.doc.replace(e.id, applied(e, m)));
    return;
  }
}
function* cScale(h: Runner): Cmd {
  const es = yield* select(h);
  if (!es.length) return;
  const o = yield* askPt(tr('Điểm gốc'));
  if (!isPt(o)) return;
  let copy = false, k = 0;
  while (!k) {
    const a = yield* askPt(tr('Hệ số tỷ lệ'), { base: o, num: true, opts: { ...(!copy && { C: tr('Sao chép') }), R: tr('Tham chiếu') }, preview: q => (same(q, o) ? [] : [line(o, q), ...moved(es, O.scaling(o, dist(o, q)))]) });
    if (!a) return;
    if (!('opt' in a)) { const v = isPt(a) ? dist(o, a) : a.num; if (v > 0) k = v; else h.log(tr('Hệ số phải lớn hơn 0.'), true); continue; }
    if (a.opt === 'C') { copy = true; continue; }
    const r = yield* askPt(tr('Chiều dài tham chiếu, hoặc điểm thứ nhất'), { num: true });
    let d0 = 0;
    if (isPt(r)) { const s = yield* askPt(tr('Điểm thứ hai'), { base: r, preview: q => [line(r, q)] }); if (isPt(s)) d0 = dist(r, s); } else if (r && 'num' in r) d0 = r.num;
    if (d0 <= 0) return;
    const n = yield* askPt(tr('Chiều dài mới'), { base: o, num: true, preview: q => (same(q, o) ? [] : [line(o, q), ...moved(es, O.scaling(o, dist(o, q) / d0))]) });
    const d1 = isPt(n) ? dist(o, n) : n && 'num' in n ? n.num : 0;
    if (d1 <= 0) return;
    k = d1 / d0;
  }
  if (copy) clone(h, es, O.scaling(o, k)); else es.forEach(e => h.doc.replace(e.id, applied(e, O.scaling(o, k))));
}
function* cMirror(h: Runner): Cmd {
  const es = yield* select(h);
  if (!es.length) return;
  const a = yield* askPt(tr('Điểm thứ nhất của trục đối xứng'));
  if (!isPt(a)) return;
  const b = yield* askPt(tr('Điểm thứ hai'), { base: a, preview: q => (same(a, q) ? [] : [line(a, q), ...moved(es, O.mirroring(a, q))]) });
  if (!isPt(b) || same(a, b)) return;
  const del = yield* askOpt(tr('Xóa đối tượng gốc?'), { Y: tr('Có'), N: tr('Không') }, 'N');
  if (del !== 'Y') clone(h, es, O.mirroring(a, b)); else es.forEach(e => h.doc.replace(e.id, applied(e, O.mirroring(a, b))));
}

function* cOffset(h: Runner): Cmd {
  const m = h.mem;
  let d: number | null = m.offset;
  for (;;) {
    const a = yield* lenOr(h, tr`Khoảng cách (${m.offErase ? tr('xóa') : tr('giữ')} đối tượng gốc, layer ${m.offCur ? tr('hiện hành') : tr('của gốc')})`, m.offset, { T: tr('Qua điểm'), E: tr('Xóa gốc'), L: 'Layer' });
    if (!a) break;
    if ('num' in a) { if (a.num <= 0) throw new O.OpError(tr('Khoảng cách phải lớn hơn 0.')); d = m.offset = a.num; break; }
    if (!('opt' in a)) continue;
    if (a.opt === 'T') { d = null; break; }
    if (a.opt === 'E') m.offErase = (yield* askOpt(tr('Xóa đối tượng gốc sau khi tạo?'), { Y: tr('Có'), N: tr('Không') }, m.offErase ? 'Y' : 'N')) === 'Y';
    else m.offCur = (yield* askOpt(tr('Đặt đối tượng mới lên layer'), { C: tr('Hiện hành'), S: tr('Của gốc') }, m.offCur ? 'C' : 'S')) === 'C';
  }
  const marks: number[] = [];
  for (;;) {
    const s = yield { kind: 'pick', msg: tr('Chọn đối tượng cần tạo song song, Enter để kết thúc'), opts: marks.length ? { U: tr('Lùi') } : undefined };
    if (!s) return;
    if ('opt' in s) { h.doc.back(marks.pop()!); continue; }
    if (!('id' in s)) continue;
    const src = h.doc.get(s.id)!;
    let e: Shape = src, multi = false;
    const mk = (q: Pt) => offsets(e, O.sideOf(e, q) * (d ?? nearest(e, q)?.d ?? 0));
    for (;;) {
      const q = yield* askPt((d === null ? tr('Điểm đi qua') : tr('Chọn phía')) + (multi ? tr(', Enter để chọn đối tượng khác') : ''), { noSnap: d !== null, opts: multi ? { ...(marks.length && { U: tr('Lùi') }) } : { M: tr('Tạo nhiều lần') }, preview: q => { try { return mk(q); } catch { return []; } } });
      if (!q) break;
      if (!isPt(q)) { if ('opt' in q && q.opt === 'M') multi = true; else if (marks.length) { h.doc.back(marks.pop()!); e = src; if (!marks.length) break; } continue; }
      try {
        const n = mk(q), at = h.doc.mark(), p = strip(src);
        for (const s of n) h.doc.add(s, m.offCur ? { ...p, layer: h.doc.current } : p);
        marks.push(at); e = n[0];
      } catch (x) { if (!(x instanceof O.OpError)) throw x; h.log(x.message, true); }
      if (!multi) break;
    }
    if (m.offErase && e !== src) h.doc.remove(src.id);
  }
}

function* trimExtend(h: Runner, extend: boolean): Cmd {
  const [act, alt] = extend ? [tr('kéo dài'), tr('cắt')] : [tr('cắt'), tr('kéo dài')], marks: number[] = [];
  let edge: Set<number> | null = null; // null: mọi đối tượng đều là biên
  const ask = function* (): G<void> { h.sel.clear(); const es = yield* select(h, tr('Chọn các đường biên, Enter để dùng mọi đối tượng')); edge = es.length ? new Set(es.map(e => e.id)) : null; h.sel.clear(); };
  const bounds = (e: Entity, near: boolean) => { const b = near ? others(h, e) : h.doc.visible().filter(o => o.id !== e.id); return edge ? b.filter(o => edge!.has(o.id)) : b; };
  const ext = (e: Entity, p: Pt) => O.extendTo(e as Shape, p, bounds(e, false));
  /** Cắt hoặc kéo dài một đối tượng tại p; false nếu không có biên phù hợp. */
  const one = (e: Entity, p: Pt, ex: boolean): boolean => {
    if (ex) { const r = ext(e, p); if (r) h.doc.replace(e.id, r); return !!r; }
    const r = O.trimAt(e, p, bounds(e, true));
    if (!r) return false;
    const at = h.doc.mark(); swap(h, e, r.keep);
    if (edge?.has(e.id)) for (const x of h.doc.since(at)) edge.add(x); // phần còn lại vẫn là biên
    return true;
  };
  /** Làm lần lượt tại mọi chỗ các đoạn ps cắt qua đối tượng. */
  const sweepOver = (ps: Pt[], inside?: Pt[]) => {
    const segs = ps.slice(1).map((b, i) => line(ps[i], b)).flatMap(prims), hits: Pt[] = [];
    for (const e of h.doc.visible()) if (h.doc.isEditable(e) && e.type !== 'hatch') {
      const on = prims(e).flatMap(p => segs.flatMap(s => intersect(p, s)));
      if (on.length) hits.push(...on); else if (inside && inWindow(e, boxOf(inside), false)) { const n = nearest(e, mid(inside[0], inside[1])); if (n) hits.push(n.p); }
    }
    const at = h.doc.mark();
    let done = 0;
    for (const p of hits) { const e = h.hit(p, 1e-6); if (e && one(e, p, extend)) done++; }
    if (done) marks.push(at);
    h.log(done ? tr`Đã ${act} ${done} chỗ.` : tr`Không có chỗ nào ${act} được.`, !done);
  };
  if (h.scripted) yield* ask(); // file lệnh viết theo kiểu Standard: chọn biên trước
  for (;;) {
    const a = yield {
      kind: 'pick', msg: tr`Chọn phần cần ${act} (Shift+chọn để ${alt}), Enter để kết thúc`,
      opts: { T: edge ? tr('Đổi biên') : tr('Chọn biên'), F: tr('Đường quét'), C: tr('Khung quét'), ...(!extend && { R: tr('Xóa đối tượng') }), ...(marks.length && { U: tr('Lùi') }) },
      preview: (id, p, shift) => { const e = h.doc.get(id)!; if (extend !== shift) { const r = ext(e, p); return r ? [r] : []; } const r = O.trimAt(e, p, bounds(e, true)); return r ? [r.cut] : []; },
    };
    if (!a) return;
    if ('opt' in a) {
      if (a.opt === 'U') h.doc.back(marks.pop()!);
      else if (a.opt === 'T') yield* ask();
      else if (a.opt === 'R') { h.sel.clear(); const es = yield* select(h, tr('Chọn đối tượng cần xóa, Enter để tiếp tục')); if (es.length) { marks.push(h.doc.mark()); h.doc.remove(es.map(e => e.id)); } h.sel.clear(); }
      else if (a.opt === 'C') {
        const p = yield* askPt(tr('Góc thứ nhất của khung quét'), { noSnap: true });
        if (!isPt(p)) continue;
        const q = yield* askPt(tr('Góc đối diện'), { box: p, noSnap: true });
        if (isPt(q)) sweepOver([p, pt(q.x, p.y), q, pt(p.x, q.y), p], [p, q]);
      } else {
        const ps: Pt[] = [];
        for (;;) { const q = yield* askPt(ps.length ? tr('Điểm tiếp theo, Enter để thực hiện') : tr('Điểm đầu của đường quét'), { noSnap: true, base: ps.at(-1), preview: q => (ps.length ? [poly([...ps, q])] : []) }); if (!isPt(q)) break; ps.push(q); }
        if (ps.length > 1) sweepOver(ps);
      }
      continue;
    }
    if (!('id' in a)) continue;
    const ex = extend !== a.shift, at = h.doc.mark();
    if (one(h.doc.get(a.id)!, a.p, ex)) marks.push(at);
    else h.log(ex ? tr('Không có đường biên phía này để kéo dài tới.') : tr('Đối tượng không có giao điểm phù hợp để cắt. Dùng R để xóa.'), true);
  }
}

function* cornerCmd(h: Runner, fillet: boolean): Cmd {
  const m = h.mem, marks: number[] = [];
  const spec = (sharp = false): O.Corner => (sharp ? { d1: 0, d2: 0 } : fillet ? { r: m.fillet } : m.chAng ? { d1: m.chLen, a: m.chAng * deg } : { d1: m.ch1, d2: m.ch2 });
  type Side = { e: Entity; p: Pt };
  /** Tính kết quả cho hai cạnh; ném OpError kèm lý do nếu không làm được. */
  const solve = (f: Side, s: Side, sharp: boolean): { put: [number, Shape][]; join: Shape | null; drop?: number } => {
    if (f.e.id !== s.e.id) {
      const r = cornerPair(f.e, f.p, s.e, s.p, sharp && fillet ? { r: 0 } : spec(sharp)); if (!r.poly) return { put: [[f.e.id, r.a], [s.e.id, r.b]], join: r.join };
      const [keep, drop] = f.e.type === 'poly' ? [f.e, s.e] : [s.e, f.e]; return { put: [[keep.id, r.poly]], join: m.noTrim && !sharp ? r.join : null, drop: drop.id };
    }
    if (s.e.type === 'poly' && f.e.id === s.e.id) {
      const e = s.e, n = e.v.length, i = Math.min(n - 1, Math.floor(nearest(e, f.p)!.u)), j = Math.min(n - 1, Math.floor(nearest(e, s.p)!.u));
      const k = (i + 1) % n === j ? j : (j + 1) % n === i ? i : -1;
      if (k < 0) throw new O.OpError(tr('Hai cạnh phải kề nhau.'));
      const r = O.cornerPoly(e, k, spec(sharp), k === i);
      return { put: [[e.id, r]], join: m.noTrim && r !== e ? O.arcFromBulge(r.v[k], r.v[k + 1], r.v[k].b) : null };
    }
    throw new O.OpError(tr('Hãy chọn hai đối tượng khác nhau, hoặc hai cạnh kề của cùng một đa tuyến.'));
  };
  let first: Side | null = null, whole = false, multi = false;
  for (;;) {
    const cur = `${fillet ? `R = ${num(m.fillet)}` : m.chAng ? tr`dài ${num(m.chLen)}, góc ${num(m.chAng)}°` : `D = ${num(m.ch1)} × ${num(m.ch2)}`}${m.noTrim ? tr(', không cắt cạnh') : ''}`, f: Side | null = first;
    const a: Ans = yield {
      kind: 'pick', msg: whole ? tr`Chọn đa tuyến (${cur})` : f ? tr`Chọn cạnh thứ hai, Shift+chọn để nối thành góc nhọn (${cur})` : tr`Chọn cạnh thứ nhất${multi ? tr(', Enter để kết thúc') : ''} (${cur})`,
      opts: f || whole ? undefined : { ...(fillet ? { R: tr('Bán kính') } : { D: tr('Khoảng vát'), A: tr('Theo góc') }), P: tr('Cả đa tuyến'), T: m.noTrim ? tr('Cắt cạnh') : tr('Không cắt cạnh'), ...(!multi && { M: tr('Nhiều góc') }), ...(marks.length && { U: tr('Lùi') }) },
      preview: f ? (id, p, shift) => { try { const r = solve(f, { e: h.doc.get(id)!, p }, shift); return r.join ? [r.join] : r.put.map(x => x[1]); } catch { return []; } } : undefined,
    };
    if (!a) return;
    if ('opt' in a) {
      if (a.opt === 'R') m.fillet = (yield* askDist(h, tr('Bán kính bo'), m.fillet, v => v >= 0))!;
      else if (a.opt === 'T' && h.scripted) m.noTrim = (yield* askOpt(tr('Cắt cạnh khi nối?'), { T: tr('Cắt cạnh'), N: tr('Không cắt cạnh') }, m.noTrim ? 'N' : 'T')) === 'N';
      else if (a.opt === 'D') { m.ch1 = (yield* askDist(h, tr('Khoảng vát thứ nhất'), m.ch1, v => v >= 0))!; m.ch2 = (yield* askDist(h, tr('Khoảng vát thứ hai'), m.ch1, v => v >= 0))!; m.chAng = 0; }
      else if (a.opt === 'A') { m.chLen = (yield* askDist(h, tr('Khoảng vát trên cạnh thứ nhất'), m.chLen, v => v >= 0))!; m.chAng = (yield* askNum(tr('Góc vát so với cạnh thứ nhất (độ)'), m.chAng || 45, v => v > 0 && v < 180))!; }
      else if (a.opt === 'T') m.noTrim = !m.noTrim;
      else if (a.opt === 'M') multi = true;
      else if (a.opt === 'U') h.doc.back(marks.pop()!);
      else whole = true;
      if (h.scripted && /^[RDA]$/.test(a.opt)) return; // đặt xong là hết lệnh, phải gọi lại
      continue;
    }
    if (!('id' in a)) continue;
    const e: Entity = h.doc.get(a.id)!;
    if (whole) {
      if (e.type !== 'poly') { h.log(tr('Hãy chọn một đa tuyến.'), true); continue; }
      const r = O.cornerPolyAll(e, spec());
      marks.push(h.doc.mark()); h.doc.replace(e.id, r.e); h.log(tr`Đã xử lý ${r.done} góc.`);
      if (!multi) return;
      whole = false; continue;
    }
    if (!/^(line|poly|arc|circle)$/.test(e.type)) { h.log(tr('Chỉ bo được đoạn thẳng, cung, hình tròn và đa tuyến.'), true); continue; }
    if (!f) { first = { e, p: a.p }; continue; }
    try {
      const r = solve(f, { e, p: a.p }, a.shift), at = h.doc.mark();
      if (!m.noTrim || a.shift) { r.put.forEach(([id, s]) => h.doc.replace(id, s)); if (r.drop) h.doc.remove([r.drop]); }
      if (r.join && (r.put.length > 1 || m.noTrim)) h.doc.add(r.join, strip(f.e));
      marks.push(at);
    } catch (x) { if (!multi || !(x instanceof O.OpError)) throw x; h.log(x.message, true); }
    if (!multi) return;
    first = null;
  }
}

function* cBreak(h: Runner): Cmd {
  const s = yield { kind: 'pick', msg: tr('Chọn đối tượng cần ngắt') };
  if (!s || !('id' in s)) return;
  const e = h.doc.get(s.id)!;
  let a = s.p, b = yield* askPt(tr('Điểm ngắt thứ hai, Enter để ngắt tại một điểm'), { opts: { F: tr('Chọn lại điểm thứ nhất') } });
  if (b && 'opt' in b) {
    const f = yield* askPt(tr('Điểm ngắt thứ nhất'));
    if (!isPt(f)) return;
    a = f; b = yield* askPt(tr('Điểm ngắt thứ hai, Enter để ngắt tại một điểm'), { base: a });
  }
  swap(h, e, O.breakAt(e, a, isPt(b) ? b : a));
}
function* cJoin(h: Runner): Cmd {
  let es = yield* select(h, tr('Chọn các đoạn cần nối, Enter để tiếp tục'));
  if (!es.length) return;
  const top = h.doc.get([...h.sel][0]) ?? es[0];
  if (es.some(e => levelOf(e as Shape) === null)) {
    const l = [top, ...es.filter(e => e.id !== top.id)], r = join3(l as Shape[]), had = r?.used.map(i => l[i]); // có hình dốc hay 3D: nối trong không gian
    if (r && had!.some(e => levelOf(e as Shape) === null)) { h.doc.replace(top.id, r.s); h.doc.remove(had!.slice(1).map(e => e.id)); return h.log(r.s.type === 'spline' ? tr`Đã nối ${had!.length} đối tượng thành spline 3D.` : r.s.type === 'line' ? tr`Đã nối ${had!.length} đối tượng thành một.` : tr`Đã nối ${had!.length} đối tượng thành đa tuyến 3D${r.s.type === 'poly' && r.s.closed ? tr(' kín') : ''}.`); }
  }
  es = O.level(es, top);
  const at = [...h.sel], by = [...es].sort((a, b) => at.indexOf(a.id) - at.indexOf(b.id)), one = bridge(by); // cung nối từ cái được chọn trước
  if (one) { h.doc.replace(by[0].id, one); h.doc.remove(by.slice(1).map(e => e.id)); h.log(tr`Đã nối ${es.length} đối tượng thành một.`); return; }
  const r = O.join(es);
  h.doc.replace(es[0].id, r.poly);
  h.doc.remove(r.used.slice(1).map(i => es[i].id));
  h.log(tr`Đã nối ${r.used.length} đối tượng thành đa tuyến${r.poly.closed ? tr(' kín') : ''}.`);
}
function* cExplode(h: Runner): Cmd {
  if (h.scripted && !h.sel.size) yield { kind: 'select', msg: tr('Chọn đối tượng, Enter để tiếp tục'), live: true }; // file lệnh: nhận một lần chọn rồi làm ngay
  const es = yield* select(h);
  let n = 0;
  for (const e of es) { const src: (Entity | undefined)[] = [], all: typeof src = [], ps = e.type === 'insert' && e.arr ? flatArray(e, all) : O.explode(e, src), of = all.length ? all : src; if (ps) { h.doc.flattened += squashed(e); h.doc.remove(e.id); const own = e.type === 'insert' && !e.def.tab && !e.def.tol; back(h, src, ps.map((p, i) => h.doc.add(of[i] ? unflip(p, of[i] as Shape) : p, strip(own ? (p as Entity) : e))), of); n++; } }
  h.sel.clear();
  if (es.some(e => e.type === 'insert' && e.def.xref)) h.log(tr('Bản vẽ tham chiếu không phân rã được. Nhập hẳn nó vào bản vẽ trước bằng lệnh XREF.'), true); else if (es.length) h.log(n ? tr`Đã phân rã ${n} đối tượng.` : tr('Không có đối tượng nào phân rã được.'), !n);
}
function* cStretch(h: Runner): Cmd {
  if (!h.cuts(true)) h.sel.clear();
  const es = yield* select(h, tr('Quét khung từ phải sang trái qua phần cần kéo giãn, Enter để tiếp tục')); if (!es.length) return;
  const w = h.cuts(), part = es.filter(e => w?.cut.has(e.id)), whole = es.filter(e => !w?.cut.has(e.id)), cut = (e: Entity) => w!.cut.get(e.id)!, by = new Map(es.map(e => [e.id, e])), moves = (e: Entity, d: Pt) => !w?.cut.has(e.id) || !alike(O.stretchIn(e as Shape, cut(e), d), e as Shape),
    free = (e: Entity, d: Pt): Entity => { if (e.type !== 'hatch' || !e.bond || e.bond.ids.flat().some(i => { const x = by.get(i); return x && moves(x, d); })) return e; const { bond, ...r } = e; return r as Entity; }, // không đường bao nào đổi: kéo như vùng gạch không liên kết
    pull = (e: Entity, d: Pt): Entity => { const f = free(e, d), q = O.stretchIn(f as Shape, cut(e), d) as Entity; return f !== e && f.type === 'hatch' && q.type === 'hatch' && same(f.loops[0][0], q.loops[0][0]) ? e : q; }; // mỗi đối tượng chỉ theo khung đầu tiên chọn được nó
  let o = yield* askPt(tr`${es.length} đối tượng. Điểm gốc`, { z: true, opts: { D: tr('Độ dời') } });
  if (!o) return;
  const way = !isPt(o); if (!isPt(o)) o = h.last = pt(0, 0);
  const s = o, t = yield* askPt(o === h.last && same(o, pt(0, 0)) ? tr('Độ dời x,y') : tr('Điểm đến'), { z: true, base: pt(o.x, o.y), preview: q => [...part.slice(0, 400).map(e => pull(e, sub(q, s))), ...moved(whole, O.translate(sub(q, s)))] });
  if (!isPt(t)) return;
  const d = sub(t, s), stay = part.filter(e => O.part3(e as Shape, w!.cut.get(e.id)!, d)).length, dz = rise(h, way ? null : s, t), m = shift3(h, whole, d, dz); part.forEach(e => h.doc.replace(e.id, e.type === 'hatch' && !dz ? pull(e, d) : O.stretchZ(e as Shape, cut(e), d, O.hasZ(e) ? dz : 0))); if (part.some(e => e.type === 'spline' && e.lift?.zs && !alike(h.doc.get(e.id) as Shape, e as Shape))) h.log(tr('Spline 3D được kéo theo điểm điều khiển: dáng cong có thể hơi khác AutoCAD.'), true); if (dz && part.some(e => O.keepsZ(e as Shape, w!.cut.get(e.id)!))) h.log(tr('Giữ nguyên cao độ: đa tuyến phẳng kín hoặc nằm một phần trong khung, kích thước bán kính nằm một phần trong khung.'), true); if (stay) h.log(tr`${stay} hình nằm nghiêng trong không gian chỉ nằm một phần trong khung nên giữ nguyên.`, true); whole.forEach(e => h.doc.replace(e.id, O.transform(e as Shape, O.hasZ(e) ? m : O.translate(d))));
}
/** Điểm của đối tượng nằm trên vòng khi -ARRAY tròn không xoay, theo AutoCAD; null: lấy tâm khung bao. */
function refPt(e: Entity | undefined): Pt | null {
  switch (e?.type) {
    case 'line': return e.a;
    case 'circle': case 'arc': case 'ellipse': return e.c;
    case 'poly': case 'wipe': return e.v[0];
    case 'spline': return e.c[0];
    case 'text': case 'insert': case 'point': case 'xline': return e.p;
    case 'dim': return e.p1;
    default: return null;
  }
}
function* cArray(h: Runner, want?: 'R' | 'PA' | 'PO', line = false): Cmd {
  const es = yield* select(h);
  if (!es.length) return;
  const kind = line ? ((yield* askOpt(tr('Kiểu mảng'), { R: tr('Chữ nhật'), P: tr('Tròn') }, 'R')) === 'P' ? 'PO' : 'R') : want ?? (yield* askOpt(tr('Kiểu mảng'), { R: tr('Chữ nhật'), PA: tr('Theo đường'), PO: tr('Tròn') }, 'R'));
  const whole = (v: number) => Number.isInteger(v) && v >= 1 && v <= 10000, ms: O.Mat[] = []; let spec: ArrSpec | null = null;
  if (kind === 'R') {
    const r = yield* askNum(tr('Số hàng'), 1, whole), c = yield* askNum(tr('Số cột'), 1, whole);
    if (!r || !c) return;
    const dy = r > 1 ? yield* askDist(h, tr('Khoảng cách hàng'), 10) : 0, dx = c > 1 ? yield* askDist(h, tr('Khoảng cách cột'), 10) : 0;
    if (r * c * es.length > 100000) throw new O.OpError(tr('Mảng quá lớn (tối đa 100.000 đối tượng).'));
    for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) if (i || j) ms.push(O.translate(turned(pt(j * dx!, i * dy!), h.ucs.a)));
    spec = { k: 'R', rows: r, cols: c, dx: dx!, dy: dy!, ...(h.ucs.a && { a: h.ucs.a }) };
  } else if (kind === 'PA') {
    const a = yield* pickOne(h, tr('Chọn đường dẫn'));
    if (!isPick(a)) return;
    const L = curveLen(a.e), closed = isClosed(a.e);
    if (!L) throw new O.OpError(tr('Đối tượng này không dùng làm đường dẫn được.'));
    const back = !closed && dist(atLength(a.e, L).p, a.p) < dist(atLength(a.e, 0).p, a.p), how = yield* askOpt(tr('Bố trí'), { D: tr('Chia đều'), M: tr('Theo khoảng cách') }, 'D');
    let n: number, gap: number;
    if (how === 'D') { n = (yield* askNum(tr('Số phần tử (kể cả gốc)'), 6, v => whole(v) && v > 1))!; gap = L / (closed ? n : n - 1); }
    else { gap = (yield* askDist(h, tr('Khoảng cách'), h.mem.measure, v => v > 0))!; n = Math.floor(L / gap + 1e-9) + (closed && L / gap - Math.floor(L / gap + 1e-9) < 1e-9 ? 0 : 1); }
    if (n * es.length > 100000) throw new O.OpError(tr('Mảng quá lớn (tối đa 100.000 đối tượng).'));
    const turn = (yield* askOpt(tr('Xoay theo đường?'), { Y: tr('Có'), N: tr('Không') }, 'Y')) === 'Y', at = (i: number) => atLength(a.e, back ? L - i * gap : i * gap), o = at(0);
    for (let i = 1; i < n; i++) { const q = at(i); ms.push(O.compose(O.translate(sub(q.p, o.p)), O.rotation(o.p, turn ? ang(q.t) - ang(o.t) : 0))); }
  } else {
    let c = yield* askPt(tr('Tâm mảng'), line ? { opts: { B: tr('Điểm gốc') } } : {}), own = line ? refPt(h.doc.get([...h.sel].at(h.byAll ? 0 : -1)!) ?? undefined) : null; // nhiều đối tượng: theo cái chọn sau cùng; ALL thì đó là cái vẽ đầu tiên
    if (c && 'opt' in c) { const q = yield* askPt(tr('Điểm gốc')); if (!isPt(q)) return; own = q; c = yield* askPt(tr('Tâm mảng')); }
    if (!isPt(c)) return;
    const o = c;
    const n = yield* askNum(tr('Số phần tử (kể cả gốc)'), 6, whole);
    const f = yield* askNum(tr('Góc quét (độ)'), 360, v => v !== 0 && Math.abs(v) <= 360);
    if (!n || !f || n < 2) return;
    if (n * es.length > 100000) throw new O.OpError(tr('Mảng quá lớn (tối đa 100.000 đối tượng).'));
    const turn = (yield* askOpt(tr('Xoay từng phần tử theo tâm?'), { Y: tr('Có'), N: tr('Không') }, 'Y')) === 'Y', b = O.boundsOf(es as Shape[]), g = own ?? (b && mid(pt(b.x0, b.y0), pt(b.x1, b.y1)));
    for (let i = 1; i < n; i++) { const r = O.rotation(o, (f * deg * i) / (Math.abs(f) === 360 ? n : n - 1)); ms.push(turn || !g ? r : O.translate(sub(O.apply(r, g), g))); }
    spec = { k: 'PO', c: o, n, fill: f, turn: turn || !g, o: g ?? o };
  }
  if (h.mem.arrAssoc && !spec) h.log(tr('Mảng theo đường luôn tạo các bản sao rời.'));
  if (h.mem.arrAssoc && spec && !es.some(e => e.type === 'viewport' || e.type === 'xline')) { const id = mkArray(h, es, spec); h.sel = new Set([id]); return h.log(tr('Đã tạo mảng liên kết. Gõ ARRAYEDIT để sửa, X để tách rời.')); }
  for (const m of ms) clone(h, es, m);
}

const regionCache = new WeakMap<object, { v: number; r: Regions; es: Entity[] }>();
function network(h: Runner) {
  let c = regionCache.get(h.doc);
  if (!c || c.v !== h.doc.version) {
    const es = h.doc.visible(), own: number[] = [], ps = es.flatMap((e, i) => edges(e as Shape).map(p => { own.push(i); return p; }));
    if (ps.length > 20000) throw new O.OpError(tr('Bản vẽ có quá nhiều đường để dò vùng. Hãy ẩn bớt layer, hoặc dùng cách chọn đối tượng (S).'));
    regionCache.set(h.doc, (c = { v: h.doc.version, r: buildRegions(ps, own), es }));
  }
  return c;
}
/** Các vòng của vùng sẽ được tô khi bấm tại q. */
const shown = (h: Runner, q: Pt): Vtx[][] => { const { r, es } = network(h), k = h.mem.hIsl; return (k === 0 ? islandsAt(r, q, o => edges(es[o] as Shape))?.map(l => l.v) : regionAt(r, q)?.slice(0, k === 2 ? 1 : undefined)) ?? []; };
const rimsAt = (h: Runner, q: Pt): Rim[] | null => { const n = network(h), l = islandsAt(n.r, q, o => edges(n.es[o] as Shape)); return l && rimsOf(l, n.es).map((r, i) => ({ ...r, pick: true, at: q, top: !i })); };
/** Bấm thêm điểm: như AutoCAD, vòng đã có với cùng vai trò (ngoài hay đảo) thì không lấy lại. */
const fresh = (r: Rim[], had: Rim[]) => r.filter(x => !had.some(y => y.pick && y.top === x.top && y.v.length === x.v.length && y.of.length === x.of.length && y.of.every(e => x.of.includes(e)) && y.v.every(p => x.v.some(q => same(p, q)))));
/** Các biên kín do những đối tượng đã chọn tạo thành. */
function loopsIn(es: Entity[]): Rim[] {
  const loops: Rim[] = [];
  let open = es.filter(e => ['line', 'arc', 'poly'].includes(e.type) ? !(e.type === 'poly' && e.closed) : (e.type === 'ellipse' || e.type === 'spline') && !isClosed(e));
  for (const e of es) if (e.type === 'poly' && e.closed) loops.push({ v: bare(e.v), of: [e] }); else if (e.type === 'circle' || (e.type === 'spline' && e.closed) || (e.type === 'ellipse' && isClosed(e))) { const c = arced(e as Shape); if (c.type === 'poly') { loops.push({ v: c.v, of: [e] }); continue; } const r = buildRegions(edges(e)); if (r.length) loops.push({ v: r.find(l => l.area > 0)!.v, of: [e] }); }
  while (open.length > 1) { const j = O.join(open.map(e => arced(e as Shape))); if (!j.poly.closed) throw new O.OpError(tr('Các đường đã chọn không khép kín.')); loops.push({ v: j.poly.v, of: j.used.map(i => open[i]) }); open = open.filter((_, i) => !j.used.includes(i)); }
  return loops;
}
function addHatch(h: Runner, rims: Rim[]) {
  const m = h.mem, e: HatchS = mkHatch(rims.map(r => r.v), m.hatch, m.hScale, m.hAngle * deg + h.ucs.a); if (m.hIsl) e.isl = m.hIsl as 1 | 2;
  if (rims.length > 1) e.fl = rimFlags(e.loops, rims);
  const id = h.addUnder(e); // nằm sau đường biên, như AutoCAD
  if (m.hAssoc) h.doc.replace(id, { ...e, bond: mkBond(e.loops, rims, e.fl) });
  if (e.pattern !== 'SOLID' && !hatchSegs(e)) h.log(tr('Mẫu quá dày so với vùng này nên hiện dạng tô mờ. Hãy tăng tỷ lệ mẫu.'), !h.scripted);
}
/** -HATCH: hỏi đúng thứ tự của AutoCAD. Mọi vùng đã chỉ gộp thành một hatch khi Enter. */
function* cHatchLine(h: Runner): Cmd {
  const m = h.mem, loops: Rim[] = [];
  for (;;) {
    const a = yield* askPt(tr`Điểm bên trong vùng kín (${PATTERNS[m.hatch].label}, tỷ lệ ${num(m.hScale)}, góc ${num(m.hAngle)}°)`, { noSnap: true, opts: { P: tr('Mẫu'), S: tr('Chọn đối tượng') } });
    if (!a) break;
    if (isPt(a)) { const r = rimsAt(h, a); if (r) loops.push(...fresh(r, loops)); else h.log(tr('Điểm này không nằm trong vùng kín. Kiểm tra khe hở giữa các đường biên.'), true); continue; }
    if (!('opt' in a)) continue;
    if (a.opt === 'S') { h.sel.clear(); loops.push(...loopsIn(yield* select(h, tr('Chọn các đường biên, Enter để tiếp tục')))); h.sel.clear(); continue; }
    const n = ((yield* askText(tr`Tên mẫu hoặc S để tô đặc (${Object.keys(PATTERNS).join(', ')})`, m.hatch)) ?? m.hatch).toUpperCase().replace(/^_/, ''), k = n === 'S' ? 'SOLID' : n;
    if (!Object.hasOwn(PATTERNS, k)) { h.log(tr`Không có mẫu gạch "${n}".`, true); continue; }
    m.hatch = k; if (k === 'SOLID') continue;
    m.hScale = (yield* askNum(tr('Tỷ lệ mẫu'), m.hScale, v => v > 0))!; m.hAngle = (yield* askAng(h, tr('Góc thêm (độ)'), m.hAngle))!;
  }
  if (loops.length) addHatch(h, loops);
}
function* cHatch(h: Runner): Cmd {
  const m = h.mem, add = (loops: Rim[]) => addHatch(h, loops);
  for (;;) {
    const a = yield* askPt(tr`Điểm bên trong vùng kín (${PATTERNS[m.hatch].label}, tỷ lệ ${num(m.hScale)}, góc ${num(m.hAngle)}°)`, {
      noSnap: true, opts: { P: tr('Mẫu'), C: tr('Tỷ lệ'), G: tr('Góc'), S: tr('Chọn đối tượng') },
      preview: q => shown(h, q).map((v): PolyS => ({ type: 'poly', closed: true, v })),
    });
    if (!a) return;
    if (isPt(a)) { const r = rimsAt(h, a); if (r) add(r); else h.log(tr('Điểm này không nằm trong vùng kín. Kiểm tra khe hở giữa các đường biên.'), true); continue; }
    if (!('opt' in a)) continue;
    if (a.opt === 'P') { const ks = Object.keys(PATTERNS); m.hatch = ks[+(yield* askOpt(tr('Mẫu gạch'), Object.fromEntries(ks.map((k, i) => [String(i + 1), PATTERNS[k].label])), String(ks.indexOf(m.hatch) + 1))) - 1]; }
    else if (a.opt === 'C') m.hScale = (yield* askNum(tr('Tỷ lệ mẫu'), m.hScale, v => v > 0))!;
    else if (a.opt === 'G') m.hAngle = (yield* askAng(h, tr('Góc thêm (độ)'), m.hAngle))!;
    else {
      h.sel.clear();
      const es = yield* select(h, tr('Chọn các đường biên, Enter để tiếp tục')), loops = loopsIn(es);
      if (loops.length) add(loops); else if (es.length) throw new O.OpError(tr('Không tìm được biên kín trong các đối tượng đã chọn.'));
      h.sel.clear();
      return;
    }
  }
}

function* cBlock(h: Runner): Cmd {
  const a = yield { kind: 'text', msg: tr('Tên khối') }, name = a && 'text' in a ? a.text.trim() : '';
  if (!a) return;
  const bad = badName(name);
  if (bad) throw new O.OpError(bad);
  const old = h.doc.block(name);
  if (old?.xref) throw new O.OpError(tr`"${old.name}" là bản vẽ tham chiếu. Hãy đặt tên khác.`);
  if (old && (yield* askOpt(tr`Khối "${old.name}" đã có. Định nghĩa lại và cập nhật mọi chỗ đã chèn?`, { Y: tr('Có'), N: tr('Không') }, 'N')) === 'N') return;
  const es = yield* select(h, tr('Chọn đối tượng tạo khối, Enter để tiếp tục'));
  if (!es.length) return;
  if (es.some(e => e.type === 'viewport')) throw new O.OpError(tr('Khối không chứa được khung nhìn.'));
  const p = yield* askPt(tr('Điểm gốc của khối'));
  if (!isPt(p)) return;
  const err = h.doc.defineBlock({ name: old?.name ?? name, base: p, ents: blockEnts(h.ucs, es, p) });
  if (err) throw new O.OpError(err);
  const def = h.doc.block(name)!, ins: InsertS = { type: 'insert', def, p, sx: 1, sy: 1, rot: h.ucs.a };
  h.doc.remove(es.map(e => e.id));
  h.doc.add({ ...ins, att: makeAtts(ins, (_, v) => v) });
  h.sel.clear(); h.mem.block = def.name;
  h.log(tr`Đã tạo khối "${def.name}" từ ${es.length} đối tượng.`);
}
/** Chèn khối; name có sẵn khi bấm từ bảng Khối. */
/** Khối đưa từ ngoài vào: use được gọi khi đặt lần đầu để ghi khối vào bản vẽ. at: đặt ngay tại đây một lần. */
export interface InsertFrom { def: BlockDef; use(): BlockDef; k: number; rot: number; at?: Pt }
export function* insertCmd(h: Runner, name?: string, o?: InsertFrom): Cmd {
  if (o) name = o.def.name;
  if (!name && h.doc.blocks.every(generated)) throw new O.OpError(tr('Bản vẽ chưa có khối nào. Dùng lệnh B để tạo khối.'));
  if (!name) {
    const names = h.doc.blocks.filter(b => !generated(b) && !/^\*/.test(b.name)).map(b => b.name), def = names.find(n => n === h.mem.block) ?? names[0];
    const a = yield { kind: 'text', msg: tr`Tên khối (${names.slice(0, 8).join(', ')}${names.length > 8 ? '...' : ''})`, def };
    if (!a || !('text' in a)) return;
    name = a.text.trim();
  }
  let def = o?.def ?? h.doc.block(name)!, fresh = !!o;
  if (!def) throw new O.OpError(tr`Không có khối "${name}".`);
  if (!o) h.mem.block = def.name;
  const u = h.ucs.a; let k = o?.k ?? 1, ky = k, rot = (o?.rot ?? 0) + u;
  for (;;) {
    const mk = (p: Pt): InsertS => ({ type: 'insert', def, p, sx: k, sy: ky, rot });
    const a = o?.at ? o.at : yield* askPt(tr`Điểm chèn "${def.name}", Enter để kết thúc`, { opts: { S: tr('Tỷ lệ'), X: tr('Tỷ lệ X'), Y: tr('Tỷ lệ Y'), R: tr('Góc xoay') }, preview: q => [mk(q)] });
    if (!a) return;
    if (isPt(a)) {
      if (fresh) { def = o!.use(); fresh = false; h.mem.block = def.name; }
      const vals = new Map<string, Coded>();
      for (const t of askedTags(def)) { const r = yield { kind: 'text', free: true, msg: t.prompt || t.tag, def: editOf(t) }; vals.set(t.tag, r && 'text' in r ? retyped(t, r.text) : t); }
      h.doc.add({ ...mk(a), att: makeAtts(mk(a), (t, v) => vals.get(t) ?? v) });
      if (o?.at) return;
    } else if ('opt' in a) { if (a.opt === 'S') k = ky = (yield* askNum(tr('Tỷ lệ'), Math.abs(k), v => v > 0))!; else if (a.opt === 'X') k = (yield* askNum(tr('Tỷ lệ theo X (âm để lật)'), k, v => v !== 0))!; else if (a.opt === 'Y') ky = (yield* askNum(tr('Tỷ lệ theo Y (âm để lật)'), ky, v => v !== 0))!; else rot = (yield* askAng(h, tr('Góc xoay (độ)'), (rot - u) / deg))! * deg + u; }
  }
}
function* cAttdef(h: Runner): Cmd {
  const text = function* (msg: string, def?: string): G<string> { const a = yield { kind: 'text', msg, def, free: def !== undefined }; return a && 'text' in a ? a.text.trim() : ''; };
  const m = h.mem.att, MODES: Record<string, string> = { I: tr('Ẩn'), C: tr('Cố định'), V: tr('Kiểm lại'), P: tr('Đặt sẵn'), L: tr('Khóa vị trí'), M: tr('Nhiều dòng') }, bit: Record<string, number> = { C: 2, V: 4, P: 8 }; let long = false; // như AutoCAD: nhiều dòng chỉ dùng cho lần này
  for (;;) {
    const on = Object.keys(MODES).filter(k => (k === 'I' ? m.hid : k === 'L' ? m.fix : k === 'M' ? long : m.md & bit[k])).map(k => MODES[k]);
    const k = yield* askOpt(tr`Chế độ đang bật: ${on.join(', ') || tr('không có')}. Chọn để bật hoặc tắt, Enter để tiếp tục`, MODES, ''); if (!k) break;
    if (k === 'I') m.hid = !m.hid; else if (k === 'L') m.fix = !m.fix; else if (k === 'M') long = !long; else m.md ^= bit[k];
  }
  const tag = (yield* text(tr('Mã thuộc tính, không dấu cách (ví dụ TEN_BAN_VE)'))).toUpperCase();
  if (!tag) return;
  if (/\s/.test(tag)) throw new O.OpError(tr('Mã thuộc tính không được có dấu cách.'));
  const fixedVal = !!(m.md & 2), prompt = fixedVal ? undefined : (yield* text(tr('Câu hỏi khi chèn khối'), tag)) || tag; let s = yield* text(fixedVal ? tr('Giá trị cố định') : tr('Giá trị mặc định'), '');
  if (long && s) for (let l; (l = yield* text(tr('Dòng chữ tiếp theo, để trống để kết thúc'), '')); ) s += '\n' + l;
  const own = { tag, ...(prompt !== undefined && { prompt }), ...(m.hid && { hid: true as const }), ...(m.md && { md: m.md }), ...(m.fix && { fix: true as const }) }, done = () => h.log(tr`Đã đặt thuộc tính ${tag}. Chọn nó cùng các nét khi tạo khối (B).`);
  if (long) { const f = yield* askFrame(h, tr('Góc thứ nhất của khung chữ')); if (f) { h.doc.add({ ...f.t, mt: true, s: f.flow(symbols(s.replace(/\\P/g, '\n'))), ...own }); done(); } return; }
  let p: Pt | null = null, span: { p: Pt; rot: number; h: number; fit: <T extends TextS>(t: T) => T } | null = null, just = h.mem.just;
  while (!p) {
    const a = yield* askPt(tr`Vị trí chữ (căn ${JUST[just][0]}, kiểu ${h.doc.textStyle.name})`, { opts: { J: tr('Căn lề'), S: tr('Kiểu chữ') } });
    if (!a) { // như AutoCAD: Enter là đặt ngay dưới thuộc tính vừa có, cùng cách căn, cỡ và góc
      const o = h.doc.list().filter((e): e is Entity & TextS => e.type === 'text' && !!e.tag).pop(); if (!o) throw new O.OpError(tr('Chưa có thuộc tính nào để đặt tiếp bên dưới.'));
      const { mt, fld, lb, prompt: q, hid, md, fix, ...g } = o as TextS & { lb?: unknown }, { id, layer, color, ltype, lts, lw, ...t } = g as typeof g & Partial<Entity> & { id?: number; layer?: string }, b = textBox({ ...o, s: o.tag! });
      const z: TextS = { ...(t as TextS), s: tag, p: add(o.p, polar(pt(0, 0), lineStep(h.doc.textStyle) * o.h, o.rot - Math.PI / 2)), ...own };
      h.doc.add({ ...((o.wf ?? 1) !== (styled(h.doc.textStyle).wf ?? 1) ? spread(z, b.x1 - b.x0, true) : z), ...coded(s) }); done(); return;
    }
    if (isPt(a)) { p = a; break; } if (!('opt' in a)) continue;
    if (a.opt === 'S') { const n = yield* askText(tr('Tên kiểu chữ'), h.doc.textStyle.name), t = h.doc.styles.find(t => t.name.toLowerCase() === n?.toLowerCase()); if (t) h.doc.textStyle = t; else h.log(tr('Không có kiểu chữ này. Dùng ST để tạo.'), true); continue; }
    const j = yield* askOpt(tr('Căn theo'), { ...Object.fromEntries(Object.entries(JUST).map(([k, v]) => [k, v[0]])), ...SPAN }, just); if (!(j in SPAN)) { just = h.mem.just = j; continue; }
    span = yield* askSpan(h, j === 'F'); if (!span) return; p = span.p;
  }
  let height = span?.h, rot = span?.rot;
  if (!height) { const fixed = h.doc.textStyle.h; height = fixed || (yield* askDist(h, tr('Chiều cao chữ'), h.mem.textH, v => v > 0)) || 0; if (!height) return; if (!fixed) h.mem.textH = height; }
  rot ??= norm(((yield* askTurn(h, tr('Góc xoay (độ)'), p, h.mem.textRot)) ?? 0) * deg + h.ucs.a);
  const t: TextS = { type: 'text', p, h: height, rot, ...styled(h.doc.textStyle), ...coded(s), ha: JUST[just][1], va: JUST[just][2], ...own };
  h.doc.add(span ? { ...span.fit<TextS>({ ...t, s: tag }), s: t.s } : t); // như AutoCAD: co theo mã thuộc tính, là chữ hiện ra
  done();
}
/** Khoảng cách hai dòng chữ của AutoCAD tính theo chiều cao chữ: font .shx là 5/3, font TrueType nhỏ hơn một chút. */
const lineStep = (s: { font: string }) => (/\.(ttf|ttc|otf)$/i.test(s.font) ? 1.607 : 5 / 3);

const dim = (h: Runner, kind: DimS['kind'], p1: Pt, p2: Pt, p3: Pt, rot = 0): DimS => ({ type: 'dim', kind, p1, p2, p3, rot, ...flatOf(h.ucs), ...h.doc.dimProps(kind) });
const dimLinear = (kind: 'linear' | 'aligned') => function* (h: Runner): Cmd {
  let a = yield* askPt(tr('Gốc đường gióng thứ nhất, Enter để chọn đối tượng')), b: Awaited<typeof a> = null;
  if (!a) {
    const s = yield* pickAs(h, tr('Chọn đoạn thẳng, cung hoặc đường tròn'), a => (a.e.type === 'circle' || a.e.type === 'arc' ? line(a.p, a.p) : straight(a)), '');
    if (!isPick(s)) return;
    if (s.e.type === 'circle') { const u = kind === 'aligned' ? unit(sub(s.p, s.e.c)) : polar(pt(0, 0), 1, h.ucs.a); a = add(s.e.c, mul(u, -s.e.r)); b = add(s.e.c, mul(u, s.e.r)); }
    else if (s.e.type === 'arc') { const p = prims(s.e)[0]; a = primAt(p, 0); b = primAt(p, 1); }
    else { a = s.v.a; b = s.v.b; }
  }
  if (!isPt(a)) return;
  const p = a;
  if (!b) b = yield* askPt(tr('Gốc đường gióng thứ hai'), { base: p, preview: q => [line(p, q)] });
  if (!isPt(b) || same(p, b)) return;
  const r = b;
  const U = h.ucs.a, P = h.flat(p), R = h.flat(r); let own: DimOwn = {}, dir: number | null = null, turn = 0;
  // Kéo lên/xuống cho kích thước ngang, kéo sang bên cho kích thước đứng
  const mk = (q: Pt): DimS => {
    const f = (p: Pt) => turned(p, -turn), A = f(P), B = f(R), m = mid(A, B), Q = f(h.flat(q)), dx = Math.abs(A.x - B.x), dy = Math.abs(A.y - B.y), ox = Math.abs(Q.x - m.x) - dx / 2, oy = Math.abs(Q.y - m.y) - dy / 2;
    // Ngoài cả hai dải hoặc đúng mép dải đứng thì đo ngang, như AutoCAD; phương nào dài 0 thì lấy phương kia
    const e = 1e-9 * (1 + Math.abs(m.x) + Math.abs(m.y)), up = dx < 1e-9 || (dy >= 1e-9 && oy < -e && (ox >= -e || (!h.scripted && ox > oy)));
    return { ...dim(h, kind, p, r, q, dir ?? (kind === 'linear' ? U + turn + (up ? Math.PI / 2 : 0) : 0)), ...own };
  };
  for (;;) {
    const c = yield* askPt(tr('Vị trí đường kích thước'), { noSnap: true, opts: { ...DIMOPTS, ...(kind === 'linear' && { H: tr('Ngang'), V: tr('Đứng'), R: tr('Xoay') }) }, preview: q => [mk(q)] });
    if (!c) return;
    if (isPt(c)) { const d = mk(c); if (dimValue(d) < 1e-9) { h.log(tr('Kích thước theo phương này bằng 0.'), true); if (dir === null && !turn) return; dir = null; turn = 0; continue; } addDim(h.doc, d); return; }
    if (!('opt' in c)) continue;
    if (c.opt in DIMOPTS) own = yield* dimOwn(h, c.opt, own);
    else if (c.opt === 'H') dir = U;
    else if (c.opt === 'V') dir = U + Math.PI / 2;
    else { const g = yield* askAng(h, tr('Góc của đường kích thước (độ)'), num(ang(sub(R, P)) / deg) === '0' ? 0 : Number(num(ang(sub(R, P)) / deg))); if (g !== null) { dir = null; turn = g * deg; } } // như AutoCAD: chỉ xoay hệ trục, chỗ đặt vẫn chọn đo ngang hay đứng
  }
};
const dimRound = (kind: 'radius' | 'diameter') => function* (h: Runner): Cmd {
  const s = yield* pickAs(h, tr('Chọn đường tròn hoặc cung'), a => round(a.e, a.p), tr('Đối tượng không phải đường tròn hay cung.'));
  if (!isPick(s)) return;
  const { c, r } = s.v;
  const mk = (q: Pt) => { const u = same(q, c) ? pt(1, 0) : unit(sub(q, c)); return dim(h, kind, kind === 'radius' ? c : sub(c, mul(u, r)), add(c, mul(u, r)), q); };
  let own: DimOwn = {};
  const full = (q: Pt): DimS => ({ ...mk(q), ...own });
  for (;;) {
    const q = yield* askPt(tr('Vị trí chữ kích thước'), { noSnap: true, opts: DIMOPTS, preview: q => [full(q)] });
    if (!q) return;
    if (isPt(q)) { addDim(h.doc, full(q)); return; }
    if ('opt' in q) own = yield* dimOwn(h, q.opt, own);
  }
};
function* cLtscale(h: Runner): Cmd { const v = yield* askNum(tr('Tỷ lệ kiểu nét'), h.doc.ltscale, v => v > 0); if (v) h.doc.setLtscale(v); }
function* cZoom(h: Runner): Cmd {
  const a = yield* askPt(tr('Góc thứ nhất của khung nhìn, hoặc hệ số (2X, 0.5X)'), { noSnap: true, num: true, opts: { A: tr('Tất cả'), C: tr('Theo tâm'), E: tr('Toàn bộ'), O: tr('Đối tượng'), P: tr('Trước đó'), S: tr('Tỷ lệ'), W: tr('Khung') } });
  const by = (k: number) => { if (!(k > 0)) throw new O.OpError(tr('Hệ số phải lớn hơn 0.')); const b = h.view.box(), c = mid(pt(b.x0, b.y0), pt(b.x1, b.y1)), d = pt((b.x1 - b.x0) / 2 / k, (b.y1 - b.y0) / 2 / k); h.view.window(sub(c, d), add(c, d)); };
  if (!a) return;
  if ('num' in a && a.xp) { const v = h.doc.port; if (!v) throw new O.OpError(tr('Hệ số XP chỉ dùng khi đang ở trong khung nhìn (MS).')); if (v.lock) throw new O.OpError(tr('Khung nhìn đang khóa tỷ lệ.')); return h.doc.look(v.id, { ...v, k: a.num }); }
  if ('num' in a) return by(a.num);
  let p: Pt | null = isPt(a) ? a : null;
  if (!isPt(a)) {
    if (a.opt === 'P') return h.view.previous();
    if (a.opt === 'A' && h.doc.vars.LIMMAX && !h.doc.space) { // như AutoCAD: giới hạn hoặc toàn bộ hình, tùy cái nào rộng hơn
      const l = h.doc.limits, b = O.boundsOf(h.doc.visible() as Shape[]); return h.view.window(pt(Math.min(l.x0, b?.x0 ?? l.x0), Math.min(l.y0, b?.y0 ?? l.y0)), pt(Math.max(l.x1, b?.x1 ?? l.x1), Math.max(l.y1, b?.y1 ?? l.y1)));
    }
    if (a.opt === 'A' || a.opt === 'E') return h.view.extents();
    if (a.opt === 'S') { const k = yield { kind: 'point', msg: tr('Hệ số so với khung đang nhìn (2 hoặc 2X)'), num: true, noSnap: true }; if (k && 'num' in k) by(k.num); return; }
    if (a.opt === 'O') { const es = yield* select(h), b = es.length ? O.boundsOf(es as Shape[]) : null; if (b) { const g = Math.max(b.x1 - b.x0, b.y1 - b.y0, 1e-3) * 0.04; h.view.window(pt(b.x0 - g, b.y0 - g), pt(b.x1 + g, b.y1 + g)); } return; }
    if (a.opt === 'C') {
      const c = yield* askPt(tr('Tâm khung nhìn'));
      if (!isPt(c)) return;
      const b = h.view.box(), t = yield* askDist(h, tr('Chiều cao khung nhìn'), Number(num(b.y1 - b.y0)), v => v > 0);
      if (t) { const d = pt((t / 2) * ((b.x1 - b.x0) / (b.y1 - b.y0)), t / 2); h.view.window(sub(c, d), add(c, d)); }
      return;
    }
    const q = yield* askPt(tr('Góc thứ nhất'), { noSnap: true });
    p = isPt(q) ? q : null;
  }
  if (!p) return;
  const b = yield* askPt(tr('Góc đối diện'), { box: p, noSnap: true });
  if (isPt(b)) h.view.window(p, b);
}
/** Kéo điểm nắm của đối tượng đang chọn. */
export function* gripCmd(h: Runner, e: Entity, i: number): Cmd {
  const g = gripsOf(e)[i], d = g.dyn;
  if (d && e.type === 'insert') {
    if (d.kind === 'flip' || d.kind === 'list') { let n = d.kind === 'flip' ? flipDyn(e, d) : null; if (d.kind === 'list') { const o = d.prop!.opts!, v = yield* askText(tr`${d.prop!.label} (${o.map((x, i) => `${i + 1}. ${x}`).join(', ')})`, String(d.prop!.v)); if (!v) return; n = setDyn(e, d.prop!.id, d.prop!.key, o.find(x => x === v) ?? o[Number(v) - 1] ?? v); } if (n) place(h.doc, e.id, n); else throw new O.OpError(tr('Giá trị không có trong danh sách của khối động.')); return; }
    const a = yield* askPt(d.prop ? tr`Vị trí mới của điểm nắm ${d.prop.label}` : tr('Vị trí mới của điểm nắm'), { base: g, preview: q => { const n = dragDyn(e, d.id, q); return n ? [n] : []; } }), n = isPt(a) && dragDyn(e, d.id, a); if (n) place(h.doc, e.id, n); return;
  }
  const a = yield* askPt(tr('Vị trí mới của điểm nắm'), { base: g, preview: q => [O.moveGrip(e, i, q)] });
  if (isPt(a)) h.doc.replace(e.id, O.moveGrip(e, i, a));
}
export const GRIP: Command = { name: 'GRIP', aliases: [], label: tr('Điểm nắm'), group: '' };

/** REGION: các đường khép kín thành đa tuyến kín, dùng được cho cộng, trừ, giao và tính diện tích. */
function* cRegion(h: Runner): Cmd {
  const es = (yield* select(h, tr('Chọn các đường khép kín, Enter để tiếp tục'))).filter(e => e.type !== 'insert' && e.type !== 'viewport'); if (!es.length) return;
  // Hình nghiêng: dựng vùng trong mặt phẳng của nó; hình nằm ngang: vùng giữ cao độ, như AutoCAD
  const tilted = (e: Entity) => !!(e as Shape).lift?.s, made: { v: Vtx[]; of: Entity[]; put: (s: Shape) => Shape }[] = loopsIn(es.filter(e => !tilted(e))).map(l => {
    const z = l.of.map(e => levelOf(e as Shape)); if (z.some(x => x === null || Math.abs(x - z[0]!) > 1e-6)) throw new O.OpError(tr('Các đường đã chọn không nằm trong cùng một mặt phẳng ngang.')); return { ...l, of: l.of as Entity[], put: s => withLift(s, { z: z[0]! }) }; });
  for (const e of es.filter(tilted)) { const f = { ...planeOf(e as Shape), id: e.id } as Entity, n = (e as Shape).lift!.n!; for (const l of loopsIn([f])) made.push({ v: l.v, of: [e], put: s => xf3(withLift(s, { z: (f as Shape).lift?.z }), axes(n)) }); }
  const ls = made; if (!ls.length) throw new O.OpError(tr('Các đường đã chọn không khép kín.')); const used = new Set(ls.flatMap(l => l.of).map(e => e.id)), from = es.find(e => used.has(e.id))!;
  const ids = ls.map(l => h.doc.add(l.put({ type: 'poly', closed: true, v: l.v, reg: regOf(l.of) }), strip(l.of[0] ?? from))); h.doc.remove(used); h.sel = new Set(ids);
  h.log(tr`Đã tạo ${ids.length} vùng, là đa tuyến kín. Dùng UNION, SUBTRACT, INTERSECT để ghép.`);
}
const D = tr('Vẽ'), M = tr('Hiệu chỉnh'), K = tr('Kích thước'), T = tr('Công cụ');
export const COMMANDS: Command[] = [
  { name: 'LINE', aliases: ['L'], label: tr('Đoạn thẳng'), group: D, run: cLine },
  { name: 'PLINE', aliases: ['PL'], label: tr('Đa tuyến'), group: D, run: cPline },
  { name: 'CIRCLE', aliases: ['C', 'CI'], label: tr('Đường tròn'), group: D, run: cCircle },
  { name: 'ARC', aliases: ['A'], label: tr('Cung tròn'), group: D, run: cArc },
  { name: 'RECTANG', aliases: ['REC', 'RECTANGLE'], label: tr('Hình chữ nhật'), group: D, run: cRect },
  { name: 'POLYGON', aliases: ['POL'], label: tr('Đa giác đều'), group: D, run: cPolygon },
  { name: 'ELLIPSE', aliases: ['EL'], label: tr('Elip'), group: D, run: cEllipse },
  { name: 'POINT', aliases: ['PO'], label: tr('Điểm'), group: D, run: cPoint },
  { name: 'TEXT', aliases: ['T', 'DT', 'MT', 'MTEXT', 'DTEXT'], label: tr('Chữ'), group: D, run: cText },
  { name: 'HATCH', aliases: ['H', 'BH', 'BHATCH'], label: tr('Gạch mặt cắt'), group: D, run: cHatch },
  { name: 'INSERT', aliases: ['I'], label: tr('Chèn khối'), group: D, run: h => insertCmd(h) },
  { name: 'BLOCK', aliases: ['B'], label: tr('Tạo khối'), group: D, run: cBlock },
  { name: 'ATTDEF', aliases: ['ATT', '-ATTDEF'], label: tr('Thuộc tính khối'), group: D, run: cAttdef },
  { name: 'MOVE', aliases: ['M'], label: tr('Di chuyển'), group: M, run: cMove },
  { name: '-HATCH', aliases: ['-H'], label: tr('Gạch mặt cắt (dòng lệnh)'), group: D, run: cHatchLine },
  { name: 'COPY', aliases: ['CO', 'CP'], label: tr('Sao chép'), group: M, run: cCopy },
  { name: 'ROTATE', aliases: ['RO'], label: tr('Xoay'), group: M, run: cRotate },
  { name: 'MIRROR', aliases: ['MI'], label: tr('Đối xứng'), group: M, run: cMirror },
  { name: 'SCALE', aliases: ['SC'], label: tr('Tỷ lệ'), group: M, run: cScale },
  { name: 'STRETCH', aliases: ['S'], label: tr('Kéo giãn'), group: M, run: cStretch },
  { name: 'TRIM', aliases: ['TR'], label: tr('Cắt'), group: M, run: h => trimExtend(h, false) },
  { name: 'EXTEND', aliases: ['EX'], label: tr('Kéo dài'), group: M, run: h => trimExtend(h, true) },
  { name: 'OFFSET', aliases: ['O'], label: tr('Song song'), group: M, run: cOffset },
  { name: 'FILLET', aliases: ['F'], label: tr('Bo góc'), group: M, run: h => cornerCmd(h, true) },
  { name: 'CHAMFER', aliases: ['CHA'], label: tr('Vát góc'), group: M, run: h => cornerCmd(h, false) },
  { name: 'ARRAY', aliases: ['AR'], label: tr('Mảng'), group: M, run: h => cArray(h) },
  { name: '-ARRAY', aliases: ['-AR'], label: tr('Mảng (dòng lệnh)'), group: M, run: h => cArray(h, undefined, true) },
  { name: 'ARRAYRECT', aliases: [], label: tr('Mảng chữ nhật'), group: M, run: h => cArray(h, 'R') },
  { name: 'ARRAYPATH', aliases: [], label: tr('Mảng theo đường'), group: M, run: h => cArray(h, 'PA') },
  { name: 'ARRAYPOLAR', aliases: [], label: tr('Mảng tròn'), group: M, run: h => cArray(h, 'PO') },
  { name: 'BREAK', aliases: ['BR'], label: tr('Ngắt'), group: M, run: cBreak },
  { name: 'JOIN', aliases: ['J'], label: tr('Nối'), group: M, run: cJoin },
  { name: 'REGION', aliases: ['REG'], label: tr('Tạo vùng'), group: D, run: cRegion },
  { name: 'EXPLODE', aliases: ['X'], label: tr('Phân rã'), group: M, run: cExplode },
  { name: 'ERASE', aliases: ['E'], label: tr('Xóa'), group: M, run: cErase, key: 'Delete' },
  { name: 'DDEDIT', aliases: ['ED', 'TEXTEDIT', 'ATTEDIT', 'ATE', 'EATTEDIT'], label: tr('Sửa chữ'), group: M, run: cEditText },
  { name: 'DIMLINEAR', aliases: ['DLI'], label: tr('Ngang / đứng'), group: K, run: dimLinear('linear') },
  { name: 'DIMALIGNED', aliases: ['DAL'], label: tr('Song song đối tượng'), group: K, run: dimLinear('aligned') },
  { name: 'DIMRADIUS', aliases: ['DRA'], label: tr('Bán kính'), group: K, run: dimRound('radius') },
  { name: 'DIMDIAMETER', aliases: ['DDI'], label: tr('Đường kính'), group: K, run: dimRound('diameter') },
  { name: 'DIST', aliases: ['DI'], label: tr('Đo khoảng cách'), group: T, run: distCmd },
  { name: 'AREA', aliases: ['AA'], label: tr('Đo diện tích'), group: T, run: areaCmd },
  { name: 'LTSCALE', aliases: ['LTS'], label: tr('Tỷ lệ kiểu nét'), group: T, run: cLtscale },
  ...MORE, ...DIMCMDS, ...MORE3, ...MORE4, ...MORE5, ...LEADERS(tr('Kích thước')), ...LAYOUTS(tr('Layout', 'nhóm')), ...MORE8, ...MORE9, ...MORE10, ...XCLIP, ...SETUP, ...DIMEXTRA, ...DIMASSOCS, ...ARRAYS, ...UCSCMDS, ...SPLINEDIT, ...MLINES, ...BLOCKATT, ...CMDLINE, ...MEASURE,
  { name: 'ZOOM', aliases: ['Z'], label: tr('Phóng to khung chọn'), group: tr('Xem'), run: cZoom },
];
