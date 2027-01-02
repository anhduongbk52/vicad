/** Dựng hình của kích thước theo kiểu kích thước, cách xếp chỗ theo AutoCAD. */
import { Pt, ArcP, TAU, add, ang, cross, dist, dot, mid, mul, norm, perp, polar, pt, sub, unit } from './geom';
import { DimS, TextS, angLines, dimArc, dimValue, readable, styled, textBox } from './entities';
import { dressX, jogPts, mapX } from './dimx';
import { layout, readRich, symbols } from './mtext';
import { DimOver, DimStyle, METRIC, dimText, textH, tipsOf } from './dimstyle';

/** ne: số đoạn đầu của segs là đường gióng. deco: nét của đầu mũi tên và khung chữ. more: hai dòng sai lệch. clr: màu đường kích thước, đường gióng, chữ. */
export interface DimGeo { arcs: ArcP[]; segs: [Pt, Pt][]; ne: number; deco: [Pt, Pt][]; tris: [Pt, Pt, Pt][]; text: TextS; more: TextS[]; /** Tâm khối chữ. */ at: Pt; def: Pt; clr: [number, number, number] }
/** Dấu cung đứng trước chiều dài cung. */
export const ARC_SIGN = '⌒';
const OLD: DimStyle = { ...METRIC, tix: 1 };
export function styleOf(d: DimS): { s: DimStyle; k: number } {
  if (!d.ds) return { s: OLD, k: d.h / 2.5 };
  const s = d.ov ? { ...d.ds, ...d.ov } : d.ds;
  return { s, k: s.scale || 1 };
}
const TICKS = ['_OBLIQUE', '_ARCHTICK', '_INTEGRAL', '_NONE'];
/** Đầu mũi tên cỡ a, chóp ở p, dir hướng vào thân. trim: phần đường kích thước phải chừa ra. */
export function tipShape(name: string, p: Pt, dir: Pt, a: number): { tris: [Pt, Pt, Pt][]; deco: [Pt, Pt][]; trim: number } {
  const n = perp(dir), at = (x: number, y: number) => add(p, add(mul(dir, x * a), mul(n, y * a))), tris: [Pt, Pt, Pt][] = [], deco: [Pt, Pt][] = []; let trim = 0;
  const ring = (ps: Pt[]) => ps.forEach((q, i) => deco.push([q, ps[(i + 1) % ps.length]])), circle = (r: number, m = 24) => Array.from({ length: m }, (_, i) => at(r * Math.cos((i * TAU) / m), r * Math.sin((i * TAU) / m)));
  const disc = (r: number) => { const c = circle(r, 16); c.forEach((q, i) => tris.push([p, q, c[(i + 1) % c.length]])); }, fork = (x: number, y: number) => deco.push([p, at(x, y)], [p, at(x, -y)]);
  switch (name) {
    case '_NONE': break;
    case '_DOT': disc(0.5); break; case '_DOTSMALL': disc(0.125); break;
    case '_DOTBLANK': ring(circle(0.5)); trim = 0.5; break; case '_ORIGIN': ring(circle(0.5)); break; case '_ORIGIN2': ring(circle(0.5)); ring(circle(0.25)); trim = 0.5; break;
    case '_OPEN': fork(1, 1 / 6); break; case '_OPEN90': fork(0.5, 0.5); break; case '_OPEN30': fork(1, Math.tan(Math.PI / 12)); break;
    case '_CLOSED': ring([p, at(1, 1 / 6), at(1, -1 / 6)]); break; case '_CLOSEDBLANK': ring([p, at(1, 1 / 6), at(1, -1 / 6)]); trim = 1; break;
    case '_OBLIQUE': deco.push([at(-0.5, -0.5), at(0.5, 0.5)]); break;
    case '_ARCHTICK': { const w = 0.053, c = [at(-0.5 - w, -0.5 + w), at(-0.5 + w, -0.5 - w), at(0.5 + w, 0.5 - w), at(0.5 - w, 0.5 + w)]; tris.push([c[0], c[1], c[2]], [c[0], c[2], c[3]]); break; }
    case '_BOXFILLED': tris.push([at(-0.5, -0.5), at(0.5, -0.5), at(0.5, 0.5)], [at(-0.5, -0.5), at(0.5, 0.5), at(-0.5, 0.5)]); break;
    case '_BOXBLANK': ring([at(-0.5, -0.5), at(0.5, -0.5), at(0.5, 0.5), at(-0.5, 0.5)]); trim = 0.5; break;
    case '_DATUMFILLED': tris.push([at(0, 0.5774), at(0, -0.5774), at(1, 0)]); break; case '_DATUMBLANK': ring([at(0, 0.5774), at(0, -0.5774), at(1, 0)]); trim = 1; break;
    case '_INTEGRAL': { const f = (t: number) => at(0.18 * Math.sin(t * Math.PI), t * 0.5), m = 12; for (let i = 0; i < m; i++) deco.push([f(-1 + (2 * i) / m), f(-1 + (2 * (i + 1)) / m)]); break; }
    default: tris.push([p, at(1, 1 / 6), at(1, -1 / 6)]);
  }
  return { tris, deco, trim };
}

/** Mã định dạng của chữ gõ, nếu chữ chưa bị sửa. */
export const dimCode = (d: DimS) => (d.code && d.code.s === d.text ? d.code.raw : undefined);

export const dimGeo = (d: DimS): DimGeo => { const g = d.hx ? spun(d, d.hx) : plainGeo(d); return d.x && (d.x.brk || d.x.line || d.x.insp) ? dressX(d, g) : g; };
/** Chữ dễ đọc theo phương ngang riêng: dựng khi phương đó nằm ngang rồi xoay lại. */
function spun(d: DimS, a: number): DimGeo {
  const by = (t: number) => { const c = Math.cos(t), s = Math.sin(t); return (p: Pt): Pt => pt(p.x * c - p.y * s, p.x * s + p.y * c); }, I = by(-a), B = by(a), { hx, ...e } = d;
  const g = plainGeo({ ...e, p1: I(d.p1), p2: I(d.p2), p3: I(d.p3), rot: d.rot - a, ...(d.p4 && { p4: I(d.p4) }), ...(d.ln && { ln: d.ln.map(I) as DimS['ln'] }), ...(d.tp && { tp: I(d.tp) }), ...(d.ta !== undefined && { ta: d.ta - a }), ...(d.ob !== undefined && { ob: d.ob - a }), ...(d.x && { x: mapX(d.x, I, 1) }) });
  const two = ([p, q]: [Pt, Pt]): [Pt, Pt] => [B(p), B(q)], text = (t: TextS): TextS => ({ ...t, p: B(t.p), rot: norm(t.rot + a) });
  return { ...g, arcs: g.arcs.map(k => ({ ...k, c: B(k.c), a0: k.a0 + a })), segs: g.segs.map(two), deco: g.deco.map(two), tris: g.tris.map(([p, q, r]): [Pt, Pt, Pt] => [B(p), B(q), B(r)]), text: text(g.text), more: g.more.map(text), at: B(g.at), def: B(g.def) };
}
/** Góc quét của đường kích thước cung như được vẽ. Chiều dài cung dưới 90 độ có hai đường gióng song song nên góc hẹp hơn góc của cung. */
export function arcSpan(d: DimS) {
  const { c, r, sw } = dimArc(d), yh = dist(c, d.p1) * Math.sin(sw / 2), along = !!d.arc && sw < Math.PI / 2 - 1e-9 && r > yh, xh = along ? Math.sqrt(r * r - yh * yh) : 0;
  return { along, xh, sw: along ? 2 * Math.atan2(yh, xh) : sw };
}
function plainGeo(d: DimS): DimGeo {
  const { s, k } = styleOf(d), h = d.h, [t1, t2] = tipsOf(s), asz = (s.tsz > 0 ? 2 * s.tsz : s.asz) * k, gap = Math.abs(s.gap) * k, exo = s.exo * k, exe = s.exe * k;
  const exts: [Pt, Pt][] = [], lines: [Pt, Pt][] = [], deco: [Pt, Pt][] = [], tris: [Pt, Pt, Pt][] = [];
  // ----- Khối chữ
  const signed = d.arc && s.arcsym !== 2, raw = dimCode(d), T = dimText(s, d.arc ? 'linear' : d.kind, dimValue(d), d.dec, signed ? (raw ?? d.text ?? '').replace(ARC_SIGN, '') || undefined : raw ?? d.text), look = styled(d.st), lim = T.limits && raw === undefined ? T.s.split('\n') : undefined, hT = T.limits ? h * s.tfac : h, bare: TextS = { type: 'text', mt: true, p: pt(0, 0), h: hT, rot: 0, s: lim ? '' : symbols(T.s), ha: 1, va: 2, ...look }, base: TextS = { ...bare, ...(raw !== undefined && readRich(T.s, hT, d.st, { exact: true })) }, rows = layout(base);
  const box = textBox(base), W0 = lim ? 0 : box.x1 - box.x0, ht = h * s.tfac, span = (t: TextS) => { const b = textBox(t); return t.s ? b.x1 - b.x0 : 0; }, tail = (lim ?? (T.stacks ?? []).flatMap(t => [t.up, t.low])).map((t): TextS => ({ ...bare, h: ht, s: t, ha: 0, va: 0 })), sep = lim ? 0 : h * 0.2;
  // Mỗi dung sai hai tầng, rồi phần chữ sau nó: x là chỗ bắt đầu tính từ mép trái của khối
  const next = (T.stacks ?? []).map((t): TextS => ({ ...bare, s: symbols(t.next), ha: 0, va: 0 })), xs: { x: number; n: number }[] = []; let W1 = lim ? Math.max(...tail.map(span)) : 0;
  if (!lim) next.forEach((t, i) => { const x = W0 + W1 + sep, n = x + Math.max(span(tail[2 * i]), span(tail[2 * i + 1])); xs.push({ x, n }); W1 = n + span(t) - W0; });
  const W = W0 + W1, H0 = lim ? 0 : box.y1 - box.y0, sag = Math.max(0, ...tail.map(t => layout(t)[0].low)), pitch = (ht * 4) / 3 + sag, HT = tail.length ? ht + pitch + sag : 0, H = Math.max(H0, HT);
  const label = (c: Pt, a: number): { text: TextS; more: TextS[]; at: Pt } => {
    const r = a, x = polar(pt(0, 0), 1, r), y = perp(x), at = (px: number, py: number) => add(c, add(mul(x, px), mul(y, py)));
    if (s.gap < 0) { const w = W / 2 + gap, v = H / 2 + gap, q = [at(-w, -v), at(w, -v), at(w, v), at(-w, v)]; q.forEach((p, i) => deco.push([p, q[(i + 1) % 4]])); }
    // Dấu cung là nét vẽ, đặt trước chữ hoặc trùm phía trên; chữ vẫn nằm đúng chỗ như khi không có dấu
    if (signed) { const top = s.arcsym === 1, R = h * (top ? 1.11 : 0.817), o = top ? pt(0, 0) : pt(-W / 2 - R - 0.15 * h, -R / 2), g = top ? 0.761 : Math.PI / 2, q = Array.from({ length: 13 }, (_, i) => { const t = Math.PI / 2 + g * (1 - i / 6); return at(o.x + R * Math.cos(t), o.y + R * Math.sin(t)); }); q.slice(1).forEach((p, i) => deco.push([q[i], p])); }
    // Theo AutoCAD: căn đáy thì chân hàng dưới ngang chân số chính, căn đỉnh thì hai đỉnh ngang nhau
    const mid = s.tolj === 0 ? (H0 - H) / 2 : s.tolj === 2 ? (H - H0) / 2 : 0, low = lim || s.tolj === 0 ? -H / 2 : s.tolj === 2 ? H / 2 - ht - pitch : sag - pitch;
    if (lim) { const [up, dn] = tail.map((t, i) => ({ ...t, p: at(-W / 2, low + (i ? 0 : pitch)), rot: r })); return { at: c, text: dn, more: [up] }; }
    return { at: c, text: { ...base, p: at(-W1 / 2, mid), rot: r }, more: [...tail.map((t, i) => ({ ...t, p: at(-W / 2 + xs[i >> 1].x, low + (i % 2 ? 0 : pitch)), rot: r })), ...next.map((t, i) => ({ ...t, p: at(-W / 2 + xs[i].n, mid + box.y1 - rows[0].y), rot: r })).filter(t => t.s)] };
  };
  /** Nửa chiều dài mà khối chữ chiếm trên đường nghiêng góc a so với chữ. */
  const half = (a: number) => { const c = Math.abs(Math.cos(a)), v = Math.abs(Math.sin(a)); return Math.min(c > 1e-9 ? (W / 2 + gap) / c : Infinity, v > 1e-9 ? (H / 2 + gap) / v : Infinity); };
  const tip = (name: string, p: Pt, dir: Pt) => { if (asz <= 0) return; const t = tipShape(name, p, dir, asz); tris.push(...t.tris); deco.push(...t.deco); };
  const trimOf = (name: string) => tipShape(name, pt(0, 0), pt(1, 0), 1).trim * asz;
  /** z: đường gióng nghiêng thì khe hở và phần nhô ra dài thêm z lần, để vẫn đúng khi đo vuông góc với đường kích thước. */
  const ext = (p: Pt, q: Pt, z = 1) => { const l = dist(p, q); if (l <= exo * z + 1e-9) return; const w = unit(sub(q, p)), from = s.fxlon ? Math.max(exo * z, l - s.fxl * k) : exo * z; exts.push([add(p, mul(w, from)), add(q, mul(w, exe * z))]); };
  const done = (l: { text: TextS; more: TextS[]; at: Pt }, def: Pt, arcs: ArcP[] = []): DimGeo => ({ arcs, segs: [...exts, ...lines], ne: exts.length, deco, tris, ...l, def, clr: [s.clrd, s.clre, s.clrt] });
  /** Xếp chữ và mũi tên trên đường dài l; a: góc chữ so với đường khi nằm trong, nằm ngoài. */
  const fit = (l: number, inA: number, outA: number, pin?: { c: number; off: number }) => {
    // Chữ nằm trên hoặc dưới đường kích thước thì không tranh chỗ với mũi tên: xét riêng từng thứ, như AutoCAD
    const tick = [t1, t2].every(t => t === '_DOTSMALL' || TICKS.includes(t)), room = tick ? 0 : 2 * asz, over = !!s.tad && Math.abs(Math.sin(inA)) < 1e-6, w = 2 * half(inA), fitsT = l >= w - 1e-9, need = room + 2 * gap, fitsA = l > need + 1e-9, all = over ? fitsT && (tick || fitsA) : (tick ? l >= w - 1e-9 : l > w + need + 1e-9); // đúng bằng ngưỡng thì AutoCAD coi là không vừa
    let text = all, arrows = all;
    if (!all && s.atfit === 1) text = fitsT; else if (!all && s.atfit === 2) arrows = fitsA; else if (!all && s.atfit === 3) { if (over) { text = fitsT; arrows = fitsA; } else { text = fitsT && (!fitsA || w > need); arrows = fitsA && !text; } } // chữ giữa đường: giữ bên trong thứ rộng hơn
    if (s.tix) { text = true; arrows = fitsA; }
    if (pin) { text = pin.c > -1e-9 && pin.c < l + 1e-9; arrows = fitsA; }
    if (tick) arrows = true;
    const a = text ? inA : outA, flat = Math.abs(Math.sin(a)) < 1e-6, off = pin ? pin.off : flat && s.tad ? gap + H / 2 : flat && s.tvp ? s.tvp * h : 0, wide = half(a), cut = Math.abs(off) < gap + H / 2 - 1e-9;
    const none = !arrows && s.tix && s.soxd, stub = !arrows && !none ? 2 * asz : 0, near = asz + half(inA), c = pin ? pin.c : text ? (s.just === 1 || s.just === 3 ? Math.min(near, l / 2) : s.just === 2 || s.just === 4 ? Math.max(l - near, l / 2) : l / 2) : l + stub + (flat ? wide + (arrows ? asz : 0) : gap + Math.abs(Math.cos(a)) * W / 2);
    const segs: [number, number][] = [], x1 = arrows && TICKS.includes(t1) ? s.dle * k : 0, x2 = arrows && TICKS.includes(t2) ? s.dle * k : 0, lo = arrows ? trimOf(t1) - x1 : 0, hi = l - (arrows ? trimOf(t2) - x2 : 0), push = (p: number, q: number) => { if (q - p > 1e-9) segs.push([p, q]); };
    if (arrows || s.tofl) {
      const m = text ? c : l / 2;
      if (!s.sd1) push(lo, text && cut ? c - wide : m); if (!s.sd2) push(text && cut ? c + wide : m, hi);
      if (!s.sd1 && !s.sd2 && segs.length === 2 && Math.abs(segs[0][1] - segs[1][0]) < 1e-9) segs.splice(0, 2, [segs[0][0], segs[1][1]]);
    }
    if (stub) { if (!s.sd1) push(-stub, -trimOf(t1)); if (!s.sd2) push(l + trimOf(t2), l + stub); }
    // Chữ đặt ngoài đường gióng: kéo đường kích thước ra tới chữ, trừ khi chữ nằm hẳn chỗ khác
    if (!text && (!pin || Math.abs(off) < 2 * gap + H)) { if (c > l / 2) push(l + stub, cut ? c - wide : c + W / 2 + gap); else push(cut ? c + wide : c - W / 2 - gap, -stub); }
    return { segs, arrows, a1: !s.sd1 && !none, a2: !s.sd2 && !none, c, off, a, text };
  };
  if (d.kind === 'linear' || d.kind === 'aligned') {
    const u = d.kind === 'linear' ? polar(pt(0, 0), 1, d.rot) : unit(sub(d.p2, d.p1)), o0 = d.ob === undefined ? perp(u) : polar(pt(0, 0), 1, d.ob), o = Math.abs(cross(u, o0)) < 1e-3 ? perp(u) : o0, onto = (p: Pt) => add(d.p3, mul(u, cross(sub(p, d.p3), o) / cross(u, o))), q1 = onto(d.p1), q2 = onto(d.p2);
    const lean = 1 / Math.abs(cross(u, o)); if (!s.se1) ext(d.p1, q1, lean); if (!s.se2) ext(d.p2, q2, lean);
    const l = dist(q1, q2), w = l > 1e-9 ? unit(sub(q2, q1)) : u, r = readable(ang(u)), up = polar(pt(0, 0), 1, r + Math.PI / 2), own = d.ta === undefined ? undefined : r - d.ta, f = fit(l, own ?? (s.tih ? r : 0), own ?? (s.toh ? r : 0), d.tp && { c: dot(sub(d.tp, q1), w), off: dot(sub(d.tp, q1), up) }), P = (t: number) => add(q1, mul(w, t));
    f.segs.forEach(([a, b]) => lines.push([P(a), P(b)]));
    if (f.a1) tip(t1, q1, mul(w, f.arrows ? 1 : -1)); if (f.a2) tip(t2, q2, mul(w, f.arrows ? -1 : 1));
    const face = d.ta ?? (f.a ? 0 : r);
    if (d.tp) { if (s.tmove === 1 && Math.abs(f.off) > 2 * gap + H) { const m = P(l / 2); lines.push([m, add(d.tp, mul(unit(sub(m, d.tp)), H / 2 + gap))]); } return done(label(d.tp, face), q2); }
    const away = s.tad === 2 && dot(sub(q1, d.p1), up) < 0 ? -1 : s.tad === 4 ? -1 : 1;
    return done(label(add(P(f.c), mul(up, f.off * away)), face), q2);
  }
  if (d.kind === 'angular') {
    const base = dimArc(d), { c, r } = base, am = base.a0 + base.sw / 2, R0 = dist(c, d.p1), { sw, along, xh } = arcSpan(d);
    const a0 = am - sw / 2, slide = mul(polar(pt(0, 0), 1, am), xh - R0 * Math.cos(base.sw / 2)), tilt = readable(am - Math.PI / 2), own = d.ta === undefined ? undefined : tilt - d.ta, turn = d.tp ? norm(ang(sub(d.tp, c)) - a0) : 0, f = fit(r * sw, own ?? (s.tih ? tilt : 0), own ?? (s.toh ? tilt : 0), d.tp && { c: (turn - sw > TAU - turn ? turn - TAU : turn) * r, off: dist(c, d.tp) - r }), at = (t: number) => a0 + t / Math.max(r, 1e-9), lean = asz / 2 / Math.max(r, asz || 1);
    // Góc giữa hai đường: gióng từ đầu gần nhất của chính đường đó, hoặc từ đỉnh nếu cung nằm phía không có đường; cung chạm vào đường thì không gióng
    const ln = angLines(d), from = (p: Pt, a: Pt, b: Pt) => { const q = polar(c, r, ang(sub(p, c))), u = unit(sub(b, a)), t = dot(sub(q, a), u), l = dist(a, b), e = t < 0 ? a : b; if (t < 0 || t > l) ext(dot(sub(e, c), sub(q, c)) > 0 ? e : c, q); };
    if (ln) { if (!s.se1) from(d.p1, ln[0], ln[1]); if (!s.se2) from(d.p2, ln[2], ln[3]); }
    else for (const [p, no] of [[d.p1, s.se1], [d.p2, s.se2]] as const) if (!no) ext(p, along ? add(p, slide) : polar(c, r, ang(sub(p, c))));
    if (d.arc && d.x?.lead) { const e = polar(c, R0, am), q = polar(c, r, am); if (dist(e, q) > 1e-9) { lines.push([q, e]); tip(tipsOf(s)[0], e, unit(sub(q, e))); } }
    const point = (name: string, a: number, g: number) => tip(name, polar(c, r, a), polar(pt(0, 0), 1, a + g * (Math.PI / 2 + lean)));
    if (f.a1) point(t1, a0, f.arrows ? 1 : -1); if (f.a2) point(t2, a0 + sw, f.arrows ? -1 : 1);
    const ta = at(f.c), rot = d.ta ?? (f.a ? 0 : readable(ta - Math.PI / 2)), out = dot(polar(pt(0, 0), 1, ta), polar(pt(0, 0), 1, rot + Math.PI / 2)) < 0 ? -1 : 1, side = s.tad === 2 ? 1 : (s.tad === 4 ? -1 : 1) * out;
    return done(label(d.tp ?? polar(c, r + f.off * side, ta), rot), polar(c, r, am), f.segs.map(([p, q]): ArcP => ({ k: 'a', c, r, a0: at(p), sw: Math.min(TAU, (q - p) / Math.max(r, 1e-9)) })));
  }
  if (d.kind === 'ordinate') { // đường dẫn vuông góc phương đo, gấp khúc nếu chữ lệch sang bên
    const u = polar(pt(0, 0), 1, d.rot), n = perp(u), v = sub(d.p2, d.p1), g = dot(v, n) < 0 ? -1 : 1, w = mul(n, g), off = dot(v, u), over = s.tad !== 0;
    const a = add(d.p1, mul(w, exo)), end = over ? add(d.p2, mul(w, W + 2 * gap)) : d.p2;
    if (Math.abs(off) < 1e-6 * Math.max(1, h)) lines.push([a, end]);
    else { const q2 = sub(d.p2, mul(w, 2 * asz)), q1 = sub(sub(q2, mul(w, 2 * asz)), mul(u, off)); lines.push([a, q1], [q1, q2], [q2, end]); }
    const r = readable(ang(w)), up = polar(pt(0, 0), 1, r + Math.PI / 2);
    return done(label(add(add(d.p2, mul(w, gap + W / 2)), mul(up, over ? (gap + H / 2) * (s.tad === 4 ? -1 : 1) : 0)), r), d.p4!);
  }
  // Bán kính / đường kính: đường kích thước đi qua tâm
  const c = d.kind === 'radius' ? d.p1 : mid(d.p1, d.p2), r = d.kind === 'radius' ? dist(d.p1, d.p2) : dist(d.p1, d.p2) / 2, u = unit(sub(d.p2, c)), t = dot(sub(d.p3, c), u), outside = t > r, turn = readable(ang(u)), lie = outside ? s.toh : s.tih, a = lie ? turn : 0, P = (x: number) => add(c, mul(u, x));
  const bent = d.kind === 'radius' ? jogPts(d, s.jog ? (s.jog * Math.PI) / 180 : Math.PI / 4) : null, from = bent ? dot(sub(bent.q, c), u) : d.kind === 'radius' ? 0 : -r, off = Math.abs(Math.sin(a)) < 1e-6 && s.tad ? gap + H / 2 : 0, wide = half(a), inner = outside && !bent ? !!s.tofl : true, trim = trimOf(t2), put = (p: number, q: number) => {
    if (!off && t + wide > p && t - wide < q) { if (t - wide > p + 1e-9) lines.push([P(p), P(t - wide)]); if (t + wide < q - 1e-9) lines.push([P(t + wide), P(q)]); } else if (q > p + 1e-9) lines.push([P(p), P(q)]);
  }, start = d.kind === 'diameter' ? from + trimOf(t1) : from;
  // Theo AutoCAD: chữ trong thì chỉ một mũi tên và đường chạy hết chữ, chữ ngoài thì mũi tên chĩa vào từ ngoài; chữ luôn chừa đủ chỗ cho mũi tên
  if (!bent) {
    const w = off ? W / 2 + gap : wide, n = outside ? 1 : -1, x = outside ? Math.max(t, r + 2 * asz + w) : Math.min(t, r - 2 * asz - w), end = x + (off ? n : -n) * w, seg = (p: number, q: number) => { if (Math.abs(q - p) > 1e-9) lines.push([P(p), P(q)]); };
    seg(r + n * trim, end); tip(t2, P(r), mul(u, n));
    if (outside && s.tofl) { if (d.kind === 'diameter') { const k = trimOf(t1); if (k || !(TICKS.includes(t1) || t1 === '_DOTSMALL')) seg(-r - k, -r - 2 * asz); tip(t1, P(-r), mul(u, -1)); seg(-r, r); } else seg(0, r); } else if (outside && s.cen > 0) { const z = s.cen * k; deco.push([add(c, pt(-z, 0)), add(c, pt(z, 0))], [add(c, pt(0, -z)), add(c, pt(0, z))]); }
    return done(label(add(P(x), mul(polar(pt(0, 0), 1, turn + Math.PI / 2), off * (s.tad === 4 ? -1 : 1))), lie ? 0 : turn), d.kind === 'radius' ? c : P(-r));
  }
  if (outside) { const end = off ? Math.max(t + W / 2, r + 2 * asz) : t; if (inner) put(start, trim ? r : end); if (!inner || trim) put(r + trim, end); tip(t2, P(r), u); if (d.kind === 'diameter' && inner) tip(t1, P(-r), u); }
  else { put(start, r - trim); tip(t2, P(r), mul(u, -1)); if (d.kind === 'diameter') tip(t1, P(-r), u); }
  if (bent) lines.push([bent.q, bent.z], [bent.z, d.x!.jog!.c]);
  return done(label(add(P(t), mul(polar(pt(0, 0), 1, turn + Math.PI / 2), off * (s.tad === 4 ? -1 : 1))), lie ? 0 : turn), d.kind === 'radius' ? c : P(-r));
}

/** Kích thước có chữ kéo theo đường kích thước (DIMTMOVE = 0). */
const rides = (d: DimS) => (d.kind === 'linear' || d.kind === 'aligned' || d.kind === 'angular') && !((d.ov?.tmove ?? d.ds?.tmove ?? 0) > 0);
const lineUp = (d: DimS) => perp(d.kind === 'linear' ? polar(pt(0, 0), 1, d.rot) : unit(sub(d.p2, d.p1)));
/** Từ điểm q trên đường kích thước tới tâm chữ: bằng 0 nếu chữ nằm giữa đường. */
function rise(d: DimS, q: Pt): Pt {
  const { tp, ...g } = d, at = dimGeo(g).at;
  if (d.kind !== 'angular') { const n = lineUp(d); return mul(n, dot(sub(at, d.p3), n)); }
  const c = d.p4!, k = Math.abs(dist(c, at) - dist(c, d.p3)), u = unit(sub(q, c)), tad = styleOf(d).s.tad, hx = d.hx ?? 0, r = d.ta ?? readable(ang(u) - Math.PI / 2 - hx) + hx, out = dot(u, polar(pt(0, 0), 1, r + Math.PI / 2)) < 0 ? -1 : 1;
  return mul(u, k * (tad === 2 ? 1 : tad === 4 ? -out : out));
}
/** Đặt chữ sao cho đường kích thước đi qua q, chữ nằm trên đường nếu kiểu kích thước đặt như vậy: cách AutoCAD hiểu điểm chữ (mã 11). */
export function seated(d: DimS, q: Pt): DimS {
  if (!rides(d)) return { ...d, tp: q };
  if (d.kind === 'angular') { const c = d.p4!, r = dist(c, q); if (r < 1e-9) return { ...d, tp: q }; return { ...d, p3: add(c, mul(unit(sub(d.p3, c)), r)), tp: add(q, rise(d, q)) }; }
  const n = lineUp(d); return { ...d, p3: add(d.p3, mul(n, dot(sub(q, d.p3), n))), tp: add(q, rise(d, q)) };
}
/** Chữ người dùng vừa đặt tại q mà còn đè lên đầu đường kích thước thì AutoCAD đẩy hẳn ra ngoài mũi tên. Đường gióng nghiêng thì đường kích thước dời theo chữ kéo hai đầu trượt đi: xét chữ ở trong hay ngoài theo đầu cũ, đẩy theo đầu mới. */
export function placed(d: DimS, q: Pt): DimS {
  const e = seated(d, q); if (!rides(d) || d.kind === 'angular') return e;
  const u = d.kind === 'linear' ? polar(pt(0, 0), 1, d.rot) : unit(sub(d.p2, d.p1)), g = dimGeo(e).text; if (Math.abs(cross(polar(pt(0, 0), 1, g.rot), u)) > 1e-6) return e;
  const { s, k } = styleOf(d), b = textBox(g), t = dot(q, u), n = perp(u), o = d.ob === undefined ? n : polar(pt(0, 0), 1, d.ob), on = dot(o, n);
  const ends = (x: DimS) => [d.p1, d.p2].map(p => dot(p, u) + (Math.abs(on) < 1e-9 ? 0 : (dot(sub(x.p3, p), n) * dot(o, u)) / on)).sort((a, c) => a - c), [l0, h0] = ends(d), [lo, hi] = ends(e), near = (b.x1 - b.x0) / 2 + Math.abs(s.gap) * k, w = near + s.asz * k;
  const to = t > h0 ? Math.max(t, hi + w) : t < l0 ? Math.min(t, lo - w) : t > hi + near ? hi - w : t < lo - near ? lo + w : t; return to === t ? e : seated(d, add(q, mul(u, to - t)));
}
/** Bán kính gập: dời chữ tới q thì cả kích thước xoay về phía q, chỗ gập xoay theo; chữ đè chỗ gập hoặc mũi tên thì bị đẩy vào giữa hai chỗ đó, như AutoCAD. */
export function swung(d: DimS, q: Pt): DimS {
  const g = d.x?.jog, o = d.p1; if (!g || dist(q, o) < 1e-9) return { ...d, p3: q };
  const { s, k } = styleOf(d), turn = s.jog ? (s.jog * Math.PI) / 180 : Math.PI / 4, r = dist(o, d.p2), was = unit(sub(d.p2, o)), u = unit(sub(q, o)), n = perp(u), old = jogPts(d, turn), v = sub(g.c, o), side = r > dot(v, u) ? 1 : -1, p = dot(v, n) / 2;
  const at = (old ? dot(sub(old.q, o), was) : 0) * Math.max(0, dot(was, u)), e: DimS = { ...d, p2: add(o, mul(u, r)), p3: q, x: { ...d.x, jog: { c: g.c, j: add(o, add(mul(u, at + (side * Math.abs(p)) / Math.tan(turn)), mul(n, p))) } } };
  const b = textBox(dimGeo(e).text), near = (b.x1 - b.x0) / 2 + Math.abs(s.gap) * k, w = near + s.asz * k, t = dot(sub(q, o), u), a = at + w, z = r - w; if (side < 0 || (a > z ? t > at + near && t <= r + near : t >= at - near && t <= r + near)) return e;
  return { ...e, p3: add(o, mul(u, a > z ? (at + r - s.asz * k) / 2 : t > r ? z : a)) };
}
/** Ngược lại với seated: điểm trên đường kích thước ứng với chữ dời tay; chữ nằm chỗ khác thì là chính tâm chữ. */
export function seat(d: DimS): Pt {
  const p = d.tp ?? dimGeo(d).at; if (!d.tp || !rides(d)) return p;
  let q: Pt; if (d.kind === 'angular') { const c = d.p4!; if (dist(c, p) < 1e-9) return p; q = add(c, mul(unit(sub(p, c)), dist(c, d.p3))); } else { const n = lineUp(d); q = sub(p, mul(n, dot(sub(p, d.p3), n))); }
  return dist(add(q, rise(d, q)), p) < 1e-4 * d.h ? q : p;
}

/** Chỗ mặc định của chữ bán kính, đường kính khi nằm ngoài vòng tròn, trên đường kích thước; null nếu chữ không nằm ngoài. */
export function restAt(d: DimS): Pt | null {
  if (d.kind !== 'radius' && d.kind !== 'diameter') return null;
  const c = d.kind === 'radius' ? d.p1 : mid(d.p1, d.p2), r = dist(c, d.p2), u = unit(sub(d.p2, c)); if (!(dot(sub(d.p3, c), u) > r)) return null;
  return add(c, mul(u, dot(sub(dimGeo({ ...d, p3: add(c, mul(u, r * (1 + 1e-9))) }).at, c), u)));
}

// ---------- Gắn kiểu vào kích thước ----------
/** Phần của kích thước lấy từ kiểu. ov: giá trị đặt riêng. */
export function dressed(ds: DimStyle, kind: DimS['kind'], ov?: DimOver): Pick<DimS, 'ds' | 'ov' | 'h' | 'dec' | 'st' | 'lf'> {
  const e = ov ? { ...ds, ...ov } : ds, { txt, dec, adec, st, lfac, ...rest } = ov ?? {}, own = Object.fromEntries(Object.entries(rest).filter(([k, v]) => v !== undefined && v !== ds[k as keyof DimStyle])) as DimOver;
  return { ds, ...(Object.keys(own).length && { ov: own }), h: textH(e), dec: kind === 'angular' && e.adec >= 0 ? e.adec : e.dec, ...(e.st && { st: e.st }), ...(e.lfac !== 1 && e.lfac > 0 && kind !== 'angular' && { lf: e.lfac }) };
}
/** Đổi kiểu của kích thước. keep: giữ những gì đặt riêng cho nó, dùng khi chính kiểu vừa được sửa. */
export function redress(d: DimS, ds: DimStyle, keep: boolean): DimS {
  const { ds: _, ov, h, dec, st, lf, ...g } = d, kind = d.arc ? 'aligned' : d.kind, was = d.ds && dressed(d.ds, kind, ov), now = dressed(ds, kind, keep ? ov : undefined), same = (a?: number, b?: number) => a === b || (a !== undefined && b !== undefined && Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(a)));
  const lfKeep = was ? !same(lf, was.lf) : lf !== undefined, { lf: nf, st: ns, ...rest } = now, f = lfKeep ? lf : nf, t = keep && was && st !== was.st ? st : ns;
  return { ...g, ...rest, ...(keep && was && !same(h, was.h) && { h }), ...(keep && was && dec !== was.dec && { dec }), ...(t && { st: t }), ...(f !== undefined && { lf: f }) } as DimS;
}
