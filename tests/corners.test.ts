import { describe, expect, it } from 'vitest';
import { Pt, dist, primAt, primTangent, pt, same, dot, unit } from '../src/core/geom';
import { Entity, PolyS, Shape, Vtx, curveLen, line, prims } from '../src/core/entities';
import { Doc } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { cvSpline } from '../src/core/spline';

const setup = (...es: Shape[]) => { const doc = new Doc(), h = new Runner(doc), log: string[] = []; h.register(COMMANDS); h.log = s => { log.push(s); }; const ids = es.map(e => doc.add(e)); doc.commit(); return { doc, h, ids, log, all: () => doc.list() as Entity[] }; };
const P = (closed: boolean, ...v: number[][]): PolyS => ({ type: 'poly', closed, v: v.map(([x, y, b = 0]): Vtx => ({ x, y, b })) });
const vs = (e: Shape) => (e as PolyS).v.map(v => [v.x, v.y, v.b]);
const near = (a: number[][], b: number[][], tol = 0.002) => { expect(a.length).toBe(b.length); a.forEach((x, i) => x.forEach((y, k) => { if (b[i][k] !== undefined) expect(Math.abs(y - b[i][k]), `${i}.${k}: ${y} / ${b[i][k]}`).toBeLessThan(tol); })); };
const arc = (c: Pt, r: number, a: number, b: number): Shape => ({ type: 'arc', c, r, a0: (a * Math.PI) / 180, a1: (b * Math.PI) / 180 });
/** Các đoạn liền nhau phải nối trơn. */
const smooth = (e: PolyS, from = 1) => { const ps = prims(e); for (let i = from; i < ps.length; i++) expect(dot(unit(primTangent(ps[i - 1], 1)), unit(primTangent(ps[i], 0)))).toBeGreaterThan(1 - 1e-6); };

// Các con số trong test này đo từ AutoCAD, trừ chỗ có ghi
describe('LENGTHEN đa tuyến hở', () => {
  const run = (e: PolyS, opt: string, v: string, p: Pt) => { const s = setup(e); s.h.start('LENGTHEN'); s.h.submit(opt); s.h.submit(v); s.h.pick(s.ids[0], p); s.h.submit(''); return vs(s.all()[0]); };
  const a = P(false, [10, 10], [40, 10], [60, 30]), c = P(false, [10, 10], [40, 10, 0.4], [60, 30]);
  it('thêm, bớt, phần trăm, tổng', () => {
    near(run(a, 'DE', '7', pt(58, 28)), [[10, 10, 0], [40, 10, 0], [64.95, 34.95, 0]]); near(run(a, 'DE', '-7', pt(58, 28)), [[10, 10, 0], [40, 10, 0], [55.05, 25.05, 0]]);
    near(run(a, 'P', '40', pt(58, 28)), [[10, 10, 0], [33.314, 10, 0]]); near(run(a, 'T', '25', pt(58, 28)), [[10, 10, 0], [35, 10, 0]]);
    near(run(a, 'DE', '5', pt(12, 10)), [[5, 10, 0], [40, 10, 0], [60, 30, 0]]); // đầu kia, tự tính
  });
  it('cạnh cuối là cung', () => { near(run(c, 'DE', '7', pt(60, 29)), [[10, 10, 0], [40, 10, 0.503], [58.985, 36.892]]); near(run(c, 'DE', '-7', pt(60, 29)), [[10, 10, 0], [40, 10, 0.304], [58.65, 23.166]]); near(run(c, 'P', '150', pt(60, 29)), [[10, 10, 0], [40, 10, 0.938], [41.602, 50.898]]); });
  it('hình kín thì báo', () => { const s = setup({ ...a, closed: true }); s.h.start('LENGTHEN'); s.h.submit('DE'); s.h.submit('7'); s.h.pick(s.ids[0], pt(20, 10)); expect(s.log.join()).toContain('kín'); expect(s.h.active).toBeTruthy(); });
});

describe('JOIN qua khoảng hở', () => {
  const run = (...es: Shape[]) => { const s = setup(...es); s.h.start('JOIN'); s.ids.forEach(i => s.h.sel.add(i)); s.h.submit(''); return s.all(); };
  it('đường thẳng hàng', () => { const r = run(line(pt(10, 10), pt(30, 10)), line(pt(40, 10), pt(70, 10))); expect(r.length).toBe(1); expect(r[0]).toMatchObject({ type: 'line', a: pt(10, 10), b: pt(70, 10) }); });
  // Nối ngược chiều kim đồng hồ từ cung chọn trước, như AutoCAD
  it('cung cùng đường tròn', () => { for (const [n, ...l] of [[150, 0, 60, 90, 150], [330, 90, 150, 0, 60]]) { const r = run(arc(pt(30, 30), 20, l[0], l[1]), arc(pt(30, 30), 20, l[2], l[3])); expect(r.length).toBe(1); expect(r[0]).toMatchObject({ type: 'arc', r: 20 }); expect(curveLen(r[0])).toBeCloseTo((20 * Math.PI * n) / 180, 6); } });
  it('các cung khép kín thành hình tròn; song song thì không nối', () => { expect(run(arc(pt(0, 0), 5, 0, 180), arc(pt(0, 0), 5, 180, 360))[0].type).toBe('circle'); expect(run(arc(pt(0, 0), 5, 0, 200), arc(pt(0, 0), 5, 100, 150)).map(e => Math.round(curveLen(e)! * 100))).toEqual([Math.round((500 * Math.PI * 200) / 180)]); const s = setup(line(pt(0, 0), pt(5, 0)), line(pt(7, 1), pt(9, 1))); s.h.start('JOIN'); s.ids.forEach(i => s.h.sel.add(i)); s.h.submit(''); expect(s.all().length).toBe(2); });
});

describe('FILLET và CHAMFER', () => {
  const run = (cmd: string, set: (m: Runner['mem']) => void, es: Shape[], picks: [number, Pt][], whole = false) => { const s = setup(...es); set(s.h.mem); s.h.mem.noTrim = false; s.h.start(cmd); if (whole) s.h.submit('P'); picks.forEach(([i, p]) => s.h.pick(s.ids[i], p)); s.h.cancel(); return s.all(); }, R = (r: number) => (m: Runner['mem']) => { m.fillet = r; };
  it('hai đường song song: nửa đường tròn, không kể bán kính', () => {
    const r = run('FILLET', R(5), [line(pt(10, 10), pt(60, 10)), line(pt(20, 30), pt(70, 30))], [[0, pt(50, 10)], [1, pt(60, 30)]]); expect(r.length).toBe(3); expect(r[1]).toMatchObject({ a: pt(20, 30), b: pt(60, 30) });
    expect(r[2]).toMatchObject({ type: 'arc', c: pt(60, 20), r: 10 }); expect(primAt(prims(r[2])[0], 0.5).x).toBeCloseTo(70, 6);
  });
  it('đường với đầu đa tuyến: thành một đa tuyến', () => { const r = run('FILLET', R(6), [P(false, [10, 10], [50, 10], [50, 40]), line(pt(20, 60), pt(80, 60))], [[0, pt(50, 30)], [1, pt(70, 60)]]); expect(r.length).toBe(1); near(vs(r[0]), [[10, 10, 0], [50, 10, 0], [50, 54, -0.4142], [56, 60, 0], [80, 60, 0]]); });
  it('cả đa tuyến có cạnh cung', () => {
    const e = P(true, [10, 10], [50, 10, 1], [50, 40], [10, 40, 0.5]); const turn = (l: number[][]) => l; // thứ tự đỉnh như AutoCAD near(turn(vs(run('FILLET', R(5), [e], [[0, pt(30, 10)]], true)[0])), [[11.813, 10, 0], [50, 10, 1], [50, 40, 0], [11.813, 40, 0.191], [8.381, 38.636, 0.431], [8.381, 11.364, 0.191]]);
    near(turn(vs(run('CHAMFER', m => { m.ch1 = m.ch2 = 4; m.chAng = 0; }, [e], [[0, pt(30, 10)]], true)[0])), [[14, 10, 0], [46, 10, 0], [50, 14, 2.291], [50, 36, 0], [46, 40, 0], [14, 40, 0], [10, 36, 0.324], [10, 14, 0]]);
  });
  it('đường với cung, cung với cung, hình tròn: tiếp xúc cả hai (tự tính)', () => {
    const check = (es: Shape[], ps: [number, Pt][], r: number, keep: Pt[]) => { const l = run('FILLET', R(r), es, ps); expect(l.length).toBe(3); const f = prims(l[2])[0]; [0, 1].forEach(k => { const x = primAt(f, k), n = l.slice(0, 2).flatMap(e => prims(e)).flatMap(p => [0, 1].map(s => ({ d: dist(primAt(p, s), x), t: primTangent(p, s) }))).filter(q => q.d < 1e-6); if (l.slice(0, 2).every(e => e.type !== 'circle')) { expect(n.length).toBe(1); expect(Math.abs(dot(unit(n[0].t), unit(primTangent(f, k))))).toBeGreaterThan(1 - 1e-6); } }); expect((l[2] as { r: number }).r).toBeCloseTo(r, 6); keep.forEach((p, i) => expect([0, 1].some(s => same(primAt(prims(l[i])[0], s), p))).toBe(true)); };
    check([line(pt(0, 0), pt(50, 0)), arc(pt(50, 20), 20, 180, 300)], [[0, pt(5, 0)], [1, primAt(prims(arc(pt(50, 20), 20, 180, 300))[0], 0.05)]], 3, [pt(0, 0), pt(30, 20)]);
    check([arc(pt(0, 0), 20, 0, 90), arc(pt(30, 0), 20, 90, 180)], [[0, pt(0, 20)], [1, pt(30, 20)]], 4, [pt(0, 20), pt(30, 20)]);
    check([line(pt(-40, 30), pt(40, 30)), { type: 'circle', c: pt(0, 0), r: 20 }], [[0, pt(-30, 30)], [1, pt(-15, 13)]], 10, []);
  });
  it('bán kính 0 nối cung với đường tại giao điểm; bán kính quá lớn thì không đổi gì', () => {
    const es = [line(pt(-10, 0), pt(40, 0)), arc(pt(0, 0), 20, -30, 90)]; const r = run('FILLET', R(0), es, [[0, pt(5, 0)], [1, pt(0, 20)]]); expect(r.length).toBe(2); expect(same((r[0] as { b: Pt }).b, pt(20, 0))).toBe(true); expect((r[1] as { a0: number }).a0).toBeCloseTo(0, 6);
    const s = setup(P(false, [0, 0], [10, 0, 0.3], [10, 10])); s.h.mem.fillet = 500; s.h.start('FILLET'); s.h.pick(s.ids[0], pt(5, 0)); s.h.pick(s.ids[0], pt(12, 5)); expect(vs(s.all()[0]).length).toBe(3);
  });
  it('cạnh giữa đa tuyến: giữ phía được bấm, bỏ phía kia, như AutoCAD', () => { const e = P(false, [0, 0], [20, 0], [20, 20], [40, 20]), s = setup(e, line(pt(30, 5), pt(60, 5))); s.h.mem.fillet = 2; s.h.start('FILLET'); s.h.pick(s.ids[0], pt(20, 10)); s.h.pick(s.ids[1], pt(50, 5)); const l = s.all(); expect(l.length).toBe(1); const v = (l[0] as PolyS).v.map(p => [+p.x.toFixed(6), +p.y.toFixed(6)]); expect([v, [...v].reverse()]).toContainEqual([[60, 5], [22, 5], [20, 7], [20, 20], [40, 20]]); });
  it('cạnh giữa đa tuyến với cung rời hay đường song song thì báo, không làm hỏng hình', () => { for (const o of [line(pt(30, 5), pt(30, 15)), { type: 'arc', c: pt(30, 10), r: 12, a0: 2, a1: 4 } as Shape]) { const e = P(false, [0, 0], [20, 0], [20, 20], [40, 20]), s = setup(e, o); s.h.mem.fillet = 2; s.h.start('FILLET'); s.h.pick(s.ids[0], pt(20, 10)); s.h.pick(s.ids[1], o.type === 'line' ? pt(30, 10) : pt(18, 10)); expect(s.all().length).toBe(2); expect(vs(s.all()[0])).toEqual(vs(e)); } });
  it('đầu tự do nằm gần góc hơn điểm tiếp giáp vẫn nối đúng đầu', () => { const r = run('FILLET', R(2.844), [line(pt(93.762, 57.633), pt(31.216, 46.254)), P(false, [77.786, 53.143], [79.946, 56.612], [54.61, 23.998])], [[0, pt(70.924, 53.478)], [1, pt(63.015, 34.818)]]); expect(r.length).toBe(1); smooth({ ...(r[0] as PolyS), v: (r[0] as PolyS).v.slice(0, 4) }); });
  it('chỗ gặp nằm phía sau cạnh của đa tuyến: bỏ phần đa tuyến bên kia, như AutoCAD', () => { const e = P(false, [0, 20], [20, 20], [20, 40]), s = setup(e, line(pt(0, 5), pt(60, 5))); s.h.mem.fillet = 2; s.h.start('FILLET'); s.h.pick(s.ids[0], pt(20, 30)); s.h.pick(s.ids[1], pt(50, 5)); const l = s.all(); expect(l.length).toBe(1); const v = (l[0] as PolyS).v.map(p => [+p.x.toFixed(6), +p.y.toFixed(6)]); expect([v, [...v].reverse()]).toContainEqual([[60, 5], [22, 5], [20, 7], [20, 40]]); });
});

describe('EXTEND và STRETCH đường cong', () => {
  const bound = line(pt(80, 0), pt(80, 90)), run = (e: Shape, p: Pt) => { const s = setup(bound, e); s.h.start('EXTEND'); s.h.pick(s.ids[1], p); s.h.submit(''); return s.all()[1]; };
  it('cung elip', () => { const r = run({ type: 'ellipse', c: pt(50, 40), mj: pt(40, 0), ratio: 0.5, a0: (200 * Math.PI) / 180, a1: (300 * Math.PI) / 180 }, pt(68.8, 22.3)) as { a0: number; a1: number }; expect(r.a0).toBeCloseTo(3.491, 3); expect(r.a1).toBeCloseTo(5.56, 3); });
  it('spline theo đúng đa thức của đoạn cuối, cả hai đầu', () => {
    const s = cvSpline([pt(10, 10), pt(30, 30), pt(60, 20)])!, r = run(s, pt(59, 20.4)), ps = prims(r), z = primAt(ps[ps.length - 1], 1); expect(dist(z, pt(80, 10.664))).toBeLessThan(0.01); expect(same(primAt(ps[0], 0), pt(10, 10))).toBe(true);
    const q = prims(run(cvSpline([pt(60, 20), pt(30, 30), pt(10, 10)])!, pt(59, 20.4))); expect(dist(primAt(q[0], 0), pt(80, 10.664))).toBeLessThan(0.01); expect(same(primAt(q[q.length - 1], 1), pt(10, 10))).toBe(true);
  });
  it('kéo giãn một đầu cung elip', () => {
    const s = setup({ type: 'ellipse', c: pt(40, 30), mj: pt(30, 0), ratio: 0.5, a0: 0, a1: (150 * Math.PI) / 180 }); s.h.start('STRETCH'); s.h.submit('C'); s.h.submit('80,40'); s.h.submit('60,20'); s.h.submit(''); s.h.submit('0,0'); s.h.submit('10,0');
    const r = s.all()[0] as { c: Pt; mj: Pt; ratio: number }; expect(dist(r.c, pt(44.815, 29.99))).toBeLessThan(0.002); expect(Math.hypot(r.mj.x, r.mj.y)).toBeCloseTo(35.193, 2); expect(r.ratio).toBeCloseTo(0.427, 3); const p = prims(s.all()[0])[0]; expect([0, 1].some(k => same(primAt(p, k), pt(80, 30)))).toBe(true);
  });
});

describe('PEDIT Fit và ALIGN', () => {
  const pedit = (e: PolyS, ...k: string[]) => { const s = setup(e); s.h.start('PEDIT'); s.h.pick(s.ids[0], pt(e.v[0].x, e.v[0].y)); k.forEach(x => s.h.submit(x)); s.h.submit(''); return s.all()[0] as Entity & PolyS; };
  const o = P(false, [10, 10], [30, 40], [55, 15], [80, 45], [95, 10]), c = P(true, [10, 10], [60, 10], [70, 50], [20, 60]);
  it('ra cung nối trơn, đi qua mọi đỉnh, sát AutoCAD', () => {
    const r = pedit(o, 'F'); expect(r.v.length).toBe(9); smooth(r); near(vs(r).filter((_, i) => i % 2 === 0), vs(o).map(v => v.slice(0, 2)), 1e-9);
    near(vs(r).map(v => v.slice(0, 2)), [[10, 10], [12.795, 29.838], [30, 40], [42.515, 27.74], [55, 15], [67.207, 31.214], [80, 45], [97.069, 31.642], [95, 10]], 0.7);
    const k = pedit(c, 'F'); expect(k.v.length).toBe(8); smooth(k); near(vs(k).map(v => v.slice(0, 2)), [[10, 10], [32.842, -0.388], [60, 10], [71.955, 29.829], [70, 50], [49.598, 65.998], [20, 60], [3.373, 34.923]], 0.7);
  });
  it('duỗi thẳng trả lại đỉnh gốc; đỉnh thẳng hàng vẫn được', () => { near(vs(pedit(o, 'F', 'D')), vs(o), 1e-9); const r = pedit(P(false, [0, 0], [10, 0], [20, 0], [30, 10]), 'F'); smooth(r); expect(r.v.every(v => Number.isFinite(v.x + v.y + v.b))).toBe(true); });
  const align = (...k: string[]) => { const s = setup(P(true, [10, 10], [60, 10], [60, 50], [10, 50])); s.h.start('ALIGN'); s.h.sel.add(s.ids[0]); s.h.submit(''); k.forEach(x => s.h.submit(x)); expect(s.h.active).toBeFalsy(); return vs(s.all()[0]).map(v => v.slice(0, 2)); };
  it('hỏi điểm thứ ba rồi mới hỏi co giãn', () => near(align('10,10', '80,20', '60,10', '100,60', '', 'Y'), [[80, 20], [100, 60], [68, 76], [48, 36]]));
  it('điểm thứ ba ở phía bên kia thì lật hình (tự tính)', () => { near(align('0,0', '0,0', '10,0', '10,0', '0,5', '0,-5'), [[10, -10], [60, -10], [60, -50], [10, -50]]); near(align('0,0', '0,0', '10,0', '10,0', '0,5', '0,5'), [[10, 10], [60, 10], [60, 50], [10, 50]]); });
});
