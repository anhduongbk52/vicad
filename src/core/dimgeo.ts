/** Dựng hình của kích thước theo kiểu kích thước, cách xếp chỗ theo AutoCAD. */
import { Pt, ArcP, TAU, add, ang, cross, dist, dot, mid, mul, norm, perp, polar, pt, sub, unit } from './geom';
import { DimS, TextS, angLines, dimArc, dimFoot, dimValue, readable, styled, textBox } from './entities';
import { dressX, jogPts, mapX } from './dimx';
import { layout, readRich, symbols } from './mtext';
import { DimOver, DimStyle, METRIC, dimText, textH, tipsOf } from './dimstyle';

/** ne: số đoạn đầu của segs là đường gióng. deco: nét của đầu mũi tên và khung chữ. more: hai dòng sai lệch. clr: màu đường kích thước, đường gióng, chữ. */
export interface DimGeo { arcs: ArcP[]; segs: [Pt, Pt][]; ne: number; deco: [Pt, Pt][]; tris: [Pt, Pt, Pt][]; text: TextS; more: TextS[]; /** Tâm khối chữ. */ at: Pt; /** Điểm chữ AutoCAD ghi vào file khi khác tâm chữ: đầu đoạn gạch chân. */ mark?: Pt; def: Pt; clr: [number, number, number] }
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
/** Góc quét của đường kích thước cung như được vẽ. Chiều dài cung dưới 90 độ có hai đường gióng song song nên góc hẹp hơn góc của cung; đặt phía trong cung thì cả cung tịnh tiến, giữ nguyên bán kính. */
export function arcSpan(d: DimS) {
  const { c, r, a0, sw } = dimArc(d), R0 = dist(c, d.p1), yh = R0 * Math.sin(sw / 2); if (d.arc && sw < Math.PI / 2 - 1e-9 && r < R0 - 1e-9) return { along: true, xh: R0 * Math.cos(sw / 2) + r - R0, sw, c: add(c, polar(pt(0, 0), r - R0, a0 + sw / 2)), r: R0 };
  const along = !!d.arc && sw < Math.PI / 2 - 1e-9 && r > yh, xh = along ? Math.sqrt(r * r - yh * yh) : 0;
  return { along, xh, c, r, sw: along ? 2 * Math.atan2(yh, xh) : sw };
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
  const ext = (p: Pt, q: Pt, z = 1, dir?: Pt) => { const l = dist(p, q); if (l <= exo * z + 1e-9 && (l + exe * z <= exo * z + 1e-9 || (l < 1e-9 && !dir))) return; const w = l < 1e-9 ? dir! : unit(sub(q, p)), // điểm đo sát đường kích thước: AutoCAD vẫn vẽ phần nhô ra
    from = s.fxlon ? Math.max(exo * z, l - s.fxl * k) : exo * z; exts.push([add(p, mul(w, from)), add(q, mul(w, exe * z))]); };
  const done = (l: { text: TextS; more: TextS[]; at: Pt }, def: Pt, arcs: ArcP[] = []): DimGeo => ({ arcs, segs: [...exts, ...lines], ne: exts.length, deco, tris, ...l, def, clr: [s.clrd, s.clre, s.clrt] });
  /** Chữ nằm bên cạnh điểm E, cách một đoạn ngang: chữ trên đường thì đoạn ngang chạy dưới chữ. wide: nửa chỗ của chữ có góc riêng. */
  const aside = (E: Pt, g: number, wide: number, step = 0) => {
    const own = d.ta !== undefined, tad = !own && !!s.tad; if (own && !step) return label(add(E, pt(g * wide, 0)), d.ta!);
    const hook = tad ? W + gap : asz, x = tad ? W / 2 + gap : asz + W / 2 + gap; if (hook > 1e-9) lines.push([E, add(E, pt(g * hook, 0))]);
    return label(add(E, pt(g * x, tad ? (gap + H / 2) * (s.tad === 4 ? -1 : 1) : 0)), d.ta ?? 0);
  };
  /** Xếp chữ và mũi tên trên đường dài l; a: góc chữ so với đường khi nằm trong, nằm ngoài. */
  const fit = (l: number, inA: number, outA: number, pin?: { c: number; off: number; bare?: boolean; whole?: boolean }, air = gap, lone = false) => {
    // Chữ nằm trên hoặc dưới đường kích thước thì không tranh chỗ với mũi tên: xét riêng từng thứ, như AutoCAD
    const tick = [t1, t2].every(t => t === '_DOTSMALL' || TICKS.includes(t)), room = tick ? 0 : 2 * asz, over = d.ta === undefined && !!s.tad && !(lone && d.kind === 'angular') && Math.abs(Math.sin(inA)) < 1e-6, w = d.ta === undefined ? 2 * half(inA) + (signed && s.arcsym === 0 ? h * 1.784 : 0) : Math.abs(Math.cos(inA)) * W + Math.abs(Math.sin(inA)) * H + 2 * gap, fitsT = l >= w - 1e-9, need = room + 2 * air, fitsA = l > need + 1e-9, all = over ? fitsT && (tick || fitsA) : (tick ? l >= w - 1e-9 : l > w + need + 1e-9); // đúng bằng ngưỡng thì AutoCAD coi là không vừa
    let text = all, arrows = all;
    if (!all && s.atfit === 1) text = fitsT; else if (!all && s.atfit === 2) arrows = fitsA; else if (!all && s.atfit === 3) { if (over) { text = fitsT; arrows = fitsA; } else { text = fitsT && (!fitsA || w > need); arrows = fitsA && !text; } } // chữ giữa đường: giữ bên trong thứ rộng hơn
    if (s.tix) { text = true; arrows = fitsA; }
    if (pin) { text = pin.c > -1e-9 && pin.c < l + 1e-9; arrows = fitsA; }
    if (tick) arrows = true;
    const a = text ? inA : outA, flat = d.ta === undefined && Math.abs(Math.sin(a)) < 1e-6, // góc chữ đặt riêng thì chữ không còn nằm trên đường, như AutoCAD
      off = pin ? pin.off : flat && s.tad ? gap + H / 2 : flat && s.tvp ? s.tvp * h : 0, wide = half(a), cut = !pin?.whole && Math.abs(off) < gap + H / 2 - 1e-9;
    const none = !arrows && s.tix && s.soxd, stub = !arrows && !none ? 2 * asz : 0, near = asz + half(inA), c = pin ? pin.c : text ? (s.just === 1 || s.just === 3 ? Math.min(near, l / 2) : s.just === 2 || s.just === 4 ? Math.max(l - near, l / 2) : l / 2) : l + stub + (flat ? wide + (arrows ? asz : 0) : gap + Math.abs(Math.cos(a)) * W / 2);
    const segs: [number, number][] = [], x1 = arrows && TICKS.includes(t1) ? s.dle * k : 0, x2 = arrows && TICKS.includes(t2) ? s.dle * k : 0, lo = arrows ? trimOf(t1) - x1 : 0, hi = l - (arrows ? trimOf(t2) - x2 : 0), push = (p: number, q: number) => { if (q - p > 1e-9) segs.push([p, q]); };
    if (arrows || s.tofl) {
      const m = text ? c : l / 2;
      if (!s.sd1) push(lo, text && cut ? c - wide : m); if (!s.sd2) push(text && cut ? c + wide : m, hi);
      if (!s.sd1 && !s.sd2 && segs.length === 2 && Math.abs(segs[0][1] - segs[1][0]) < 1e-9) segs.splice(0, 2, [segs[0][0], segs[1][1]]);
    }
    if (stub) { if (!s.sd1) push(-stub, -trimOf(t1)); if (!s.sd2) push(l + trimOf(t2), l + stub); }
    // Chữ đặt ngoài đường gióng: kéo đường kích thước ra tới chữ, trừ khi chữ nằm hẳn chỗ khác
    if (!text && !lone && (!pin || (!pin.bare && Math.abs(off) < 2 * gap + H))) { if (c > l / 2) push(l + stub, cut ? c - wide : c + W / 2 + gap); else push(cut ? c + wide : c - W / 2 - gap, -stub); }
    return { segs, arrows, a1: !s.sd1 && !none, a2: !s.sd2 && !none, c, off, a, text };
  };
  const free = s.tmove > 0 && !d.tp && d.ta === undefined; // chữ thiếu chỗ thì nâng lên khỏi đường kích thước thay vì đẩy sang bên
  if (d.kind === 'linear' || d.kind === 'aligned') {
    const u = d.kind === 'linear' ? polar(pt(0, 0), 1, d.rot) : unit(sub(d.p2, d.p1)), o0 = d.ob === undefined ? perp(u) : polar(pt(0, 0), 1, d.ob), o = Math.abs(cross(u, o0)) < 1e-3 ? perp(u) : o0, onto = (p: Pt) => add(d.p3, mul(u, cross(sub(p, d.p3), o) / cross(u, o))), q1 = onto(d.p1), q2 = onto(d.p2);
    const lean = 1 / Math.abs(cross(u, o)); if (!s.se1) ext(d.p1, q1, lean, unit(o)); if (!s.se2) ext(d.p2, q2, lean, unit(o));
    const l = dist(q1, q2), w = l > 1e-9 ? unit(sub(q2, q1)) : u, r = readable(ang(u)), up = polar(pt(0, 0), 1, r + Math.PI / 2), own = d.ta === undefined ? undefined : r - d.ta, away = s.tad === 2 && dot(sub(q1, d.p1), up) < 0 ? -1 : s.tad === 4 ? -1 : 1, lift = s.tad ? (gap + H / 2) * away : 0, f = fit(l, own ?? (s.tih ? r : 0), own ?? (s.toh ? r : 0), d.tp && { c: dot(sub(d.tp, q1), w), off: dot(sub(d.tp, q1), up), bare: s.tmove > 1 || (s.tmove === 1 && Math.abs(dot(sub(d.tp, q1), up) - lift) > 1e-6 * h), whole: s.tmove === 1 && !!s.tad }, gap, free), P = (t: number) => add(q1, mul(w, t));
    f.segs.forEach(([a, b]) => lines.push([P(a), P(b)]));
    if (f.a1) tip(t1, q1, mul(w, f.arrows ? 1 : -1)); if (f.a2) tip(t2, q2, mul(w, f.arrows ? -1 : 1));
    const face = d.ta ?? (f.a ? 0 : r);
    if (free && !f.text) { // như AutoCAD: chữ vượt qua đầu đường gióng; DIMTMOVE = 1 thì nghiêng ra một chút và có đường dẫn nếu đủ dài
      const out = unit(sub(d.p3, d.p1)), N = mul(perp(w), dot(perp(w), dot(perp(w), out) ? out : up) < 0 ? -1 : 1), rise = dot(N, up) > 1e-9, L = exe + H * (rise ? 0 : 1) + (s.toh ? H + gap / 2 : H / 2 + 1.5 * gap), D = Math.max(L, asz), M = P(l / 2);
      if (s.tmove > 1) return done(label(add(M, mul(N, D)), s.toh ? 0 : r), q2);
      const X = s.toh ? pt(N.x < -1e-6 ? -1 : 1, 0) : polar(pt(0, 0), 1, r), Y = s.toh ? pt(0, 1) : up, E = add(add(M, mul(N, D)), mul(X, s.toh ? 0 : 0.3 * D)), led = L - gap > asz, hook = s.tad ? W + 2 * gap : H / 2;
      if (led) lines.push([M, E], [E, add(E, mul(X, hook))]);
      const Q = (x: number) => add(add(E, mul(X, x)), mul(Y, lift ? (gap + H / 2) * (s.tad === 4 ? -1 : 1) : 0));
      return { ...done(label(Q(gap + (led ? W / 2 + (s.tad ? 0 : hook) : 0)), s.toh ? 0 : r), q2), mark: Q(gap) };
    }
    if (!d.tp && !f.text && (d.ta !== undefined || Math.abs(Math.sin(f.a)) > 1e-6)) { // chữ ngoài không nằm dọc đường: hết mũi tên thì sang ngang, như AutoCAD
      const E = P(l + (f.arrows ? 1 : 2) * asz), g = Math.abs(w.x) < Math.abs(w.y) - 1e-9 || w.x > 0 ? 1 : -1; lines.splice(lines.length - f.segs.filter(([a]) => a >= l - 1e-9).length); lines.push([P(l + (f.arrows ? 0 : trimOf(t2))), E]);
      return done(aside(E, g, half(f.a)), q2);
    }
    if (d.tp) {
      const m = P(l / 2), flat = Math.abs(Math.sin(f.a)) < 1e-6;
      if (s.tmove === 1 && !flat && Math.abs(f.off) > 2 * gap + H) lines.push([m, add(d.tp, mul(unit(sub(m, d.tp)), H / 2 + gap))]);
      else if (s.tmove === 1 && flat && Math.abs(f.off - lift) > H + gap + 1e-9) { // đường dẫn tới đầu chữ gần đường kích thước; chữ nằm trên đường thì gạch chân, nằm giữa thì một móc ngắn
        const X = polar(pt(0, 0), 1, r), x = dot(sub(d.tp, m), X), g = x >= W / 2 - 1e-6 || (x > -W / 2 + 1e-6 && x >= 0) ? 1 : -1, e = add(add(d.tp, mul(up, -lift)), mul(X, -g * (W / 2 + gap))), q = s.tad ? e : add(e, mul(X, (-g * H) / 2));
        lines.push([m, q], [q, s.tad ? add(q, mul(X, g * (W + 2 * gap))) : e]);
      }
      return done(label(d.tp, face), q2);
    }
    return done(label(add(P(f.c), mul(up, f.off * away)), face), q2);
  }
  if (d.kind === 'angular') {
    const base = dimArc(d), { c: c0, r: r0 } = base, am = base.a0 + base.sw / 2, R0 = dist(c0, d.p1), { sw, along, xh, c, r } = arcSpan(d);
    const a0 = am - sw / 2, slide = mul(polar(pt(0, 0), 1, am), xh - R0 * Math.cos(base.sw / 2)), tilt = readable(am - Math.PI / 2), own = d.ta === undefined ? undefined : tilt - d.ta, turn = d.tp ? norm(ang(sub(d.tp, c0)) - a0) : 0, f = fit(r * sw, own ?? (s.tih ? tilt : 0), own ?? (s.toh ? tilt : 0), d.tp && { c: (turn - sw > TAU - turn ? turn - TAU : turn) * r, off: dist(c0, d.tp) - r0, bare: true, whole: s.tmove === 1 }, s.tad ? 0 : gap, free && !(d.arc && r < R0)), at = (t: number) => a0 + t / Math.max(r, 1e-9), lean = asz / 2 / Math.max(r, asz || 1);
    // Góc giữa hai đường: gióng từ đầu gần nhất của chính đường đó, hoặc từ đỉnh nếu cung nằm phía không có đường; cung chạm vào đường thì không gióng
    const ln = angLines(d), from = (p: Pt, a: Pt, b: Pt) => { const q = polar(c, r, ang(sub(p, c))), u = unit(sub(b, a)), t = dot(sub(q, a), u), l = dist(a, b), e = t < 0 ? a : b; if (t < 0 || t > l) ext(dot(sub(e, c), sub(q, c)) > 0 ? e : c, q); };
    if (ln) { if (!s.se1) from(d.p1, ln[0], ln[1]); if (!s.se2) from(d.p2, ln[2], ln[3]); }
    else for (const [p, no] of [[d.p1, s.se1], [d.p2, s.se2]] as const) if (!no) ext(p, along ? add(p, slide) : polar(c, r, ang(sub(p, c))), 1, unit(sub(p, c)));
    if (d.arc && d.x?.lead) { const e = polar(c, R0, am), q = polar(c, r, am); if (dist(e, q) > 1e-9) { lines.push([q, e]); tip(tipsOf(s)[0], e, unit(sub(q, e))); } }
    const point = (name: string, a: number, g: number) => tip(name, polar(c, r, a), polar(pt(0, 0), 1, a + g * (Math.PI / 2 + lean)));
    if (f.a1) point(t1, a0, f.arrows ? 1 : -1); if (f.a2) point(t2, a0 + sw, f.arrows ? -1 : 1);
    const arcs = (s: [number, number][]) => s.map(([p, q]): ArcP => ({ k: 'a', c, r, a0: at(p), sw: Math.min(TAU, (q - p) / Math.max(r, 1e-9)) }));
    // Chữ không lọt trong cung: AutoCAD luôn đặt trước đầu cung thứ nhất, hết mũi tên thì đi thẳng theo tiếp tuyến, chiều đọc lấy theo giữa cung
    if (!d.tp && !f.text && r > 1e-9 && d.ta !== undefined) {
      const n = asz > 0 ? 2 * Math.asin(Math.min(1, asz / 2 / r)) : 0, e = a0 - (f.arrows ? 1 : 2) * n, T = polar(pt(0, 0), 1, e - Math.PI / 2), g = Math.abs(T.x) < Math.abs(T.y) - 1e-9 || T.x > 0 ? 1 : -1;
      const own = f.segs.filter(([p, q]) => p > -1e-9 && q < r * sw + 1e-9); own.push([-(f.arrows ? 1 : 2) * n * r, f.arrows ? 0 : -n * r]); if (!f.arrows) own.push([r * sw + n * r, r * sw + 2 * n * r]);
      return done(aside(polar(c, r, e), g, 0, 1), polar(c, r, am), arcs(own));
    }
    if (free && !f.text && !(d.arc && r < R0)) { // như trên: chữ đặt ngoài cung và ngoài các điểm đo, cách hai lần mũi tên
      const v = polar(pt(0, 0), 1, am), R = Math.max(R0, dist(c0, d.p2)), far = s.tmove > 1 ? Math.max(r + 2 * asz, R + gap + H / 2) : Math.max(r, R) + 2 * asz, M = polar(c, r, am), rot = s.toh ? 0 : tilt, drop = s.tad && dot(polar(pt(0, 0), 1, tilt + Math.PI / 2), v) < 0 ? H : 0;
      if (s.tmove > 1) return done(label(polar(c, far, am), rot), M, arcs(f.segs));
      const E = polar(c, far + drop, am), g = v.x > 1e-6 || (v.x > -1e-6 && v.y > 0) ? 1 : -1; lines.push([M, E]);
      return done(s.toh ? aside(E, g, 0) : label(add(E, mul(v, gap + H / 2)), rot), M, arcs(f.segs));
    }
    if (!d.tp && !f.text && r > 1e-9) {
      const l = r * sw, step = asz > 0 ? 2 * r * Math.asin(Math.min(1, asz / 2 / r)) : 0, z = asz > 0 ? step / asz : 1, S = f.arrows ? step : 2 * step, over = (x: number) => (x < 0 ? x * z : x > l ? l + (x - l) * z : x);
      const e = at(-S), turned = Math.cos(tilt - am + Math.PI / 2) < 0, T = polar(pt(0, 0), 1, e - Math.PI / 2), flat = Math.abs(Math.sin(f.a)) < 1e-6, rot = d.ta ?? (flat ? norm(e - Math.PI / 2 + (turned ? Math.PI : 0)) : 0), E = polar(c, r, e), up = s.tad === 2 ? polar(pt(0, 0), -1, e) : polar(pt(0, 0), s.tad === 4 ? -1 : 1, rot + Math.PI / 2);
      const tail = flat ? W / 2 + gap : gap + Math.abs(Math.cos(rot - e - Math.PI / 2)) * W / 2; if (Math.abs(f.off) >= gap + H / 2 - 1e-9) lines.push([E, add(E, mul(T, 2 * tail))]);
      const own = f.segs.filter(([, q]) => q < l + (f.arrows ? 1e-9 : 2 * asz + 1e-9)).map(([p, q]): [number, number] => [over(p), over(q)]); if (f.arrows && S > 1e-9) own.push([-S, 0]);
      return done(label(add(add(E, mul(T, tail)), mul(up, f.off)), rot), polar(c, r, am), arcs(own));
    }
    const ta = at(f.c), rot = d.ta ?? (f.a ? 0 : readable(ta - Math.PI / 2)), out = dot(polar(pt(0, 0), 1, ta), polar(pt(0, 0), 1, rot + Math.PI / 2)) < 0 ? -1 : 1, side = s.tad === 2 ? -1 : (s.tad === 4 ? -1 : 1) * out;
    if (d.tp && s.tmove === 1) { // chữ nằm ngang; đường dẫn từ giữa cung tới móc dài bằng mũi tên, chữ còn sát cung thì cung chừa chỗ cho chữ
      const q = d.tp, m = polar(c, r, am), g = q.x >= m.x ? -1 : 1, e = pt(q.x + g * (W / 2 + gap), q.y), z = pt(e.x + g * asz, q.y); let cut: [number, number][] = f.segs;
      const xs = [q.x - W / 2 - gap - c.x, q.x + W / 2 + gap - c.x], ys = [q.y - H * 0.42 - c.y, q.y + H * 0.42 - c.y], low = Math.hypot(...[xs, ys].map(([a, b]) => (a < 0 && b > 0 ? 0 : Math.min(Math.abs(a), Math.abs(b))))), top = Math.hypot(...[xs, ys].map(l => Math.max(...l.map(Math.abs))));
      if (low - r > H + gap || r - top > H + gap) lines.push([m, z], [z, e]); else cut = parted(cut, pt(q.x - c.x, q.y - c.y), W / 2 + gap, H / 2 + gap, r, a0);
      return done(label(q, d.ta ?? 0), m, arcs(cut));
    }
    return done(label(d.tp ?? polar(c, r + f.off * side, ta), rot), polar(c, r, am), arcs(f.segs));
  }
  if (d.kind === 'ordinate') { // đường dẫn vuông góc phương đo, gấp khúc nếu chữ lệch sang bên
    const u = polar(pt(0, 0), 1, d.rot), n = perp(u), v = sub(d.p2, d.p1), g = dot(v, n) < 0 ? -1 : 1, w = mul(n, g), off = dot(v, u), over = s.tad !== 0 && d.ta === undefined;
    const a = add(d.p1, mul(w, exo)), end = over ? add(d.p2, mul(w, W + 2 * gap)) : d.p2;
    if (Math.abs(off) < 1e-6 * Math.max(1, h)) lines.push([a, end]);
    else { const q2 = sub(d.p2, mul(w, 2 * asz)), q1 = sub(sub(q2, mul(w, 2 * asz)), mul(u, off)); lines.push([a, q1], [q1, q2], [q2, end]); }
    const r = readable(ang(w)), up = polar(pt(0, 0), 1, r + Math.PI / 2); if (d.ta !== undefined) return done(label(add(d.p2, mul(w, half(d.ta - r))), d.ta), d.p4!);
    return done(label(add(add(d.p2, mul(w, gap + W / 2)), mul(up, over ? (gap + H / 2) * (s.tad === 4 ? -1 : 1) : 0)), r), d.p4!);
  }
  // Bán kính / đường kính: đường kích thước đi qua tâm
  const c = d.kind === 'radius' ? d.p1 : mid(d.p1, d.p2), r = d.kind === 'radius' ? dist(d.p1, d.p2) : dist(d.p1, d.p2) / 2, u = unit(sub(d.p2, c)), t = dot(sub(d.p3, c), u), outside = t > r, turn = readable(ang(u)), lie = outside ? s.toh : s.tih, a = lie ? turn : 0, P = (x: number) => add(c, mul(u, x));
  const bent = d.kind === 'radius' ? jogPts(d, s.jog ? (s.jog * Math.PI) / 180 : Math.PI / 4) : null, from = bent ? dot(sub(bent.q, c), u) : d.kind === 'radius' ? 0 : -r, off = Math.abs(Math.sin(a)) < 1e-6 && s.tad ? gap + H / 2 : 0, wide = half(a), inner = outside && !bent ? !!s.tofl : true, trim = trimOf(t2), put = (p: number, q: number) => {
    if (!off && t + wide > p && t - wide < q) { if (t - wide > p + 1e-9) lines.push([P(p), P(t - wide)]); if (t + wide < q - 1e-9) lines.push([P(t + wide), P(q)]); } else if (q > p + 1e-9) lines.push([P(p), P(q)]);
  }, start = d.kind === 'diameter' ? from + trimOf(t1) : from;
  // Theo AutoCAD: chữ trong thì chỉ một mũi tên và đường chạy hết chữ, chữ ngoài thì mũi tên chĩa vào từ ngoài; chữ luôn chừa đủ chỗ cho mũi tên
  const sl = !bent && slingOf(d, s, pt(0, 1));
  if (sl) { // chữ nằm ngang hoặc có góc riêng: đường kích thước tới chỗ gập rồi sang ngang tới chữ
    const far = sl.t > r, n = far ? 1 : -1, x = far ? Math.max(sl.t, r + 2 * asz) : Math.min(sl.t, r - 2 * asz), E = P(x), on = !!s.tad && d.ta === undefined, lift = on ? (gap + H / 2) * (s.tad === 4 ? -1 : 1) : 0, least = (on && far ? 0 : asz) + W / 2 + gap;
    let g = (dot(polar(pt(0, 0), 1, turn), u) < 0 ? -1 : 1) * n, run = least; if (d.tp) { const v = d.tp.x - P(sl.t).x; if (Math.abs(v) > 1e-9) g = v < 0 ? -1 : 1; run = Math.max(least, Math.abs(v)); }
    if (Math.abs(x - r) > 1e-9) lines.push([P(r + n * trim), E]); tip(t2, P(r), mul(u, n)); lines.push([E, add(E, pt(g * (on ? run + W / 2 : run - W / 2 - gap), 0))]);
    if (far && s.tofl) { if (d.kind === 'diameter') { lines.push([P(-r - trimOf(t1)), P(-r - 2 * asz)]); tip(t1, P(-r), mul(u, -1)); lines.push([P(-r), P(r)]); } else lines.push([c, P(r)]); } else if (far && s.cen > 0) { const z = s.cen * k; deco.push([add(c, pt(-z, 0)), add(c, pt(z, 0))], [add(c, pt(0, -z)), add(c, pt(0, z))]); }
    return done(label(add(E, pt(g * run, lift)), d.ta ?? 0), d.kind === 'radius' ? c : P(-r));
  }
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

/** Bỏ phần cung nằm trong khung chữ nằm ngang, nửa cạnh w và v, tâm q tính từ tâm cung. */
function parted(segs: [number, number][], q: Pt, w: number, v: number, r: number, a0: number): [number, number][] {
  const at = [q.x - w, q.x + w].flatMap(x => (Math.abs(x) < r ? [1, -1].map(g => pt(x, g * Math.sqrt(r * r - x * x))) : [])).concat([q.y - v, q.y + v].flatMap(y => (Math.abs(y) < r ? [1, -1].map(g => pt(g * Math.sqrt(r * r - y * y), y)) : []))).filter(p => Math.abs(p.x - q.x) <= w + 1e-9 && Math.abs(p.y - q.y) <= v + 1e-9).map(p => norm(ang(p) - a0) * r);
  return segs.flatMap(([a, b]) => { const t = [a, ...at.filter(x => x > a && x < b).sort((x, y) => x - y), b]; return t.slice(1).flatMap((e, i): [number, number][] => { const m = polar(pt(0, 0), r, a0 + (t[i] + e) / 2 / r); return Math.abs(m.x - q.x) < w && Math.abs(m.y - q.y) < v ? [] : [[t[i], e]]; }); });
}
/** Kích thước bán kính, đường kính có chữ nằm ngang hoặc có góc riêng: t là chỗ đường kích thước gập sang ngang, tính từ tâm; null là chữ nằm dọc đường. y: phương đứng của chữ. */
function slingOf(d: DimS, s: DimStyle, y: Pt): { t: number } | null {
  const c = d.kind === 'radius' ? d.p1 : mid(d.p1, d.p2), r = dist(c, d.p2), u = unit(sub(d.p2, c)), v = dot(u, y), t = d.tp && Math.abs(v) > 1e-6 ? dot(sub(d.tp, c), y) / v : dot(sub(d.p3, c), u);
  return d.ta !== undefined || (t > r ? s.toh : s.tih) ? { t } : null;
}
const upOf = (d: DimS) => polar(pt(0, 0), 1, (d.hx ?? 0) + Math.PI / 2);
/** Điểm chữ của kích thước bán kính, đường kính khi chữ không nằm dọc đường (mã 11 của file): chỗ giữa chữ trên đoạn ngang; null là chữ nằm dọc đường. */
export function slingAt(d: DimS): Pt | null {
  if ((d.kind !== 'radius' && d.kind !== 'diameter') || d.x?.jog) return null; const y = upOf(d), { s } = styleOf(d), t = slingOf(d, s, y); if (!t) return null;
  const c = d.kind === 'radius' ? d.p1 : mid(d.p1, d.p2); if (d.tp) return d.tp; const at = dimGeo(d).at, k = s.tad && d.ta === undefined ? (Math.abs(s.gap) * (s.scale || 1) + textH(s) / 2) * (s.tad === 4 ? -1 : 1) : 0; return dist(c, at) ? add(at, mul(y, -k)) : at;
}
/** Kích thước bán kính, đường kính mới: chữ bấm sát đường tròn thì điểm chữ lùi ra chỗ thật sự đặt chữ. */
export function roundSeat(d: DimS): DimS {
  if ((d.kind !== 'radius' && d.kind !== 'diameter') || d.x?.jog || d.tp || slingOf(d, styleOf(d).s, upOf(d))) return d;
  const c = d.kind === 'radius' ? d.p1 : mid(d.p1, d.p2), u = unit(sub(d.p2, c)); return { ...d, p3: add(c, mul(u, dot(sub(dimGeo(d).at, c), u))) };
}
/** Đặt chữ của kích thước bán kính, đường kính vào q. */
export function sling(d: DimS, q: Pt): DimS {
  const { tp, ...g } = d, w: DimS = { ...g, p3: q, tp: q }, t = d.x?.jog ? null : slingOf(w, styleOf(d).s, upOf(d)); if (!t) return { ...g, p3: q };
  const c = d.kind === 'radius' ? d.p1 : mid(d.p1, d.p2); return { ...w, p3: add(c, mul(unit(sub(d.p2, c)), t.t)) };
}
/** Kích thước có chữ kéo theo đường kích thước (DIMTMOVE = 0). */
const rides = (d: DimS) => (d.kind === 'linear' || d.kind === 'aligned' || d.kind === 'angular') && !((d.ov?.tmove ?? d.ds?.tmove ?? 0) > 0);
const lineUp = (d: DimS) => perp(d.kind === 'linear' ? polar(pt(0, 0), 1, d.rot) : unit(sub(d.p2, d.p1)));
/** Từ điểm q trên đường kích thước tới tâm chữ: bằng 0 nếu chữ nằm giữa đường. */
function rise(d: DimS, q: Pt): Pt {
  const { tp, ...g } = d, at = dimGeo(d.kind === 'angular' ? { ...g, ov: { ...g.ov, tix: 1 } } : g).at; // số đo góc: lấy chỗ chữ khi nằm trong cung
  if (d.kind !== 'angular') { const n = lineUp(d); return mul(n, dot(sub(at, d.p3), n)); }
  const c = d.p4!, k = Math.abs(dist(c, at) - dist(c, d.p3)), u = unit(sub(q, c)), tad = styleOf(d).s.tad, hx = d.hx ?? 0, r = d.ta ?? readable(ang(u) - Math.PI / 2 - hx) + hx, out = dot(u, polar(pt(0, 0), 1, r + Math.PI / 2)) < 0 ? -1 : 1;
  return mul(u, k * (tad === 2 ? -1 : tad === 4 ? -out : out));
}
/** DIMTMOVE = 1: chữ rời đường kích thước, q là đầu gần của chữ trên đường dẫn; còn sát đường kích thước thì q là giữa chữ, nằm hẳn ngoài đầu thì về đúng đường. */
function hung(d: DimS, q: Pt): DimS {
  const { tp, ...g } = d, { s, k } = styleOf(d), t = dimGeo(g).text, b = textBox(t), u = polar(pt(0, 0), 1, t.rot), n = lineUp(d); if (Math.abs(dot(u, n)) > 1e-6) return { ...d, tp: q };
  const w = (b.x1 - b.x0) / 2, gap = Math.abs(s.gap) * k, off = dot(sub(q, d.p3), n), up = rise(d, q), foot = [d.p1, d.p2].map(p => dot(dimFoot(d, p), u)).sort((a, c) => a - c), x = dot(q, u) - (foot[0] + foot[1]) / 2;
  if (Math.abs(off) > b.y1 - b.y0 + gap + 1e-9) return { ...d, tp: add(add(q, mul(u, x > 1e-9 || (x > -1e-9 && u.x > 1e-6) ? w : -w)), up) };
  return { ...d, tp: add(add(q, up), Math.abs(x) > (foot[1] - foot[0]) / 2 + w + gap ? mul(n, -off) : pt(0, 0)) };
}
/** Đặt chữ sao cho đường kích thước đi qua q, chữ nằm trên đường nếu kiểu kích thước đặt như vậy: cách AutoCAD hiểu điểm chữ (mã 11). */
export function seated(d: DimS, q: Pt): DimS {
  if (!rides(d)) return (d.kind === 'linear' || d.kind === 'aligned') && styleOf(d).s.tmove === 1 ? hung(d, q) : { ...d, tp: q };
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
/** Bán kính gập: chỗ gập theo điểm q, cách đầu xa của đoạn gập bằng khoảng từ đó tới q; quá tầm thì về giữa, như AutoCAD. */
export function jogTo(d: DimS, q: Pt): DimS {
  const g = d.x?.jog; if (!g) return d; const o = d.p1, r = dist(o, d.p2), u = unit(sub(d.p2, o)), n = perp(u), v = sub(g.c, o), { s } = styleOf(d), t = s.jog ? (s.jog * Math.PI) / 180 : Math.PI / 4, side = r > dot(v, u) ? 1 : -1, p = dot(v, n) / 2, k = (side * Math.abs(p)) / Math.tan(t);
  const P = (a: number) => add(o, add(mul(u, a), mul(n, p))), x = dot(v, u) - k, X = P(x), E = P(r + k), l = dist(X, E); return { ...d, x: { ...d.x, jog: { c: g.c, j: dist(q, X) < l && dist(q, E) < l ? P(x + side * dist(q, X)) : mid(g.c, d.p2) } } };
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
