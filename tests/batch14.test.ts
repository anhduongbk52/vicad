/** Kích thước tự đặt chữ, đo nối tiếp, MEASURE, LENGTHEN và REGION: số đo lấy từ AutoCAD 2027, cùng lệnh và cùng điểm gõ. */
import { describe, expect, it } from 'vitest';
import { Doc } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { Scr } from '../src/core/scr';
import { readDxf, writeDxf } from '../src/core/dxf';
import { type Entity, dimGeo, dimValue } from '../src/core/entities';
import type { Pt } from '../src/core/geom';
import { type V3, axes, withLift, xf3 } from '../src/core/lift';

const play = (d: Doc, ...ls: string[]) => {
  const h = new Runner(d); h.register(COMMANDS); h.view.box = () => ({ x0: -60, y0: -60, x1: 160, y1: 120 });
  for (const l of ls) { const s = new Scr(h, l.replace('@L', 'L').split('|').join('\n') + '\n'); s.begin(); for (;;) { const r = s.step(); if (r.at === 'end') break; if (r.at === 'stop') throw new Error(`${l}: ${r.why}`); if (r.at === 'act') r.go(); } if (h.active) h.cancel(); }
  return d;
};
const run = (...ls: string[]) => play(new Doc(), ...ls), all = (d: Doc, t: string) => d.list().filter(e => e.type === t) as (Entity & any)[], last = (d: Doc) => d.list().at(-1) as Entity & any;
const near = (p: Pt, x: number, y: number, t = 0.01) => { expect(Math.hypot(p.x - x, p.y - y), `${p.x},${p.y} ≠ ${x},${y}`).toBeLessThan(t); };
const code = (d: Doc, c: number) => { const l = writeDxf(d).split(/\r?\n/), at = l.lastIndexOf('AcDbDimension'); for (let i = at + 1; i < l.length; i += 2) if (+l[i] === c) return pair(l, i); throw new Error(`${c}`); }, pair = (l: string[], i: number) => ({ x: +l[i + 1], y: +l[i + 3] });

describe('kích thước tự đặt chữ khi không đủ chỗ', () => {
  it('DIMTMOVE 1: chữ lên trên kèm đường dẫn, không có chỗ cho đường dẫn thì bỏ', () => {
    const g = dimGeo(last(run('SETVAR|DIMTMOVE|1', 'DIMALIGNED|0,0|1.6650,2.8839|-8.6603,5.0000')));
    const has = (a: Pt, b: Pt) => g.segs.some(([p, q]) => (Math.hypot(p.x - a.x, p.y - a.y) < 0.05 && Math.hypot(q.x - b.x, q.y - b.y) < 0.05) || (Math.hypot(q.x - a.x, q.y - a.y) < 0.05 && Math.hypot(p.x - b.x, p.y - b.y) < 0.05));
    expect(has({ x: -7.828, y: 6.442 }, { x: -10.309, y: 9.074 })).toBe(true);
    expect(dimGeo(last(run('SETVAR|DIMTMOVE|1', 'SETVAR|DIMASZ|3', 'DIMALIGNED|0,0|3.33,0|0,10'))).segs).toHaveLength(5);
  });
  it('DIMTMOVE 2 với số đo góc: chữ ra hẳn ngoài đầu đường gióng', () => near(dimGeo(last(run('SETVAR|DIMTMOVE|2', 'DIMANGULAR||0,0|35.640,18.160|33.547,21.786|10.392,6.000'))).at, 36.288, 20.951, 0.05));
  it('chữ bán kính, đường kính nằm đúng chỗ vẽ thật', () => near(code(run('ARC|4.72,75.73|41.1234,115.4304|85.13,84.37', 'DIMDIAMETER|19.706526,106.483834|21.68,47'), 11), 26.291, 52.405, 0.5));
});

describe('DIMCONTINUE', () => {
  it('số đo góc đi tiếp từ cạnh có điểm đo gần điểm bấm', () => {
    const a = last(run('DIMANGULAR||94.78,86.69|50.04,28.19|77.37,69.3|17.52,80.47', 'DIMCONTINUE|21.23,48.96||')); expect(dimValue(a) * Math.PI / 180).toBeCloseTo(0.44392, 3); near(code(play(new Doc(), 'DIMANGULAR||94.78,86.69|50.04,28.19|77.37,69.3|17.52,80.47', 'DIMCONTINUE|21.23,48.96||'), 13), 21.23, 48.96);
    expect(dimValue(last(run('DIMANGULAR||50.63,60.59|55.44,88.7|10.16,38.27|37.76,89.11', 'DIMCONTINUE|92.96,19.96||'))) * Math.PI / 180).toBeCloseTo(2.16623, 3);
  });
  it('kích thước nối tiếp được ghi DIMTMOVE 1, như AutoCAD', () => { const d = run('DIMLINEAR|0,0|20,0|0,10', 'DIMCONTINUE|21.11,0||'), r = readDxf(writeDxf(d)); expect(r.skipped).toEqual({}); expect(last(d).ov?.tmove).toBe(1); expect(last(r.doc).ov?.tmove).toBe(1); expect(all(d, 'dim')[0].ov?.tmove).toBeUndefined(); });
});

describe('kéo giãn kích thước có chữ đã dời', () => {
  it('chữ giữ chỗ so với đường kích thước', () => {
    near(code(run('DIMALIGNED|93.92,41.11|94.47,79.38|15.68,84.56', 'DIMTEDIT|@L|16.6,40.59', 'STRETCH|C|-60,43.98|160,120||0,0|-2.51,2.12'), 11), 14.355, 29.852, 0.2);
    near(code(run('DIMLINEAR|38.61,43.38|72.37,24.23|V|20.95,51.12', 'DIMTEDIT|@L|81.11,80.44', 'STRETCH|C|-60,-60|43.37,44.44||0,0|-1.58,2.12'), 11), 81.11, 80.44, 0.05);
  });
});

describe('MEASURE, LENGTHEN, JOIN', () => {
  it('MEASURE chọn đầu bắt đầu theo số đoạn, không theo chiều dài', () => {
    near(all(run('PLINE|0,0|100,0|50,20|C', 'MEASURE|93.53112,2.58755|31.33'), 'point')[0].p, 31.33, 0);
    near(all(run('PLINE|10,10|20,60|90,70|80,15|50,0|30,5|C', 'MEASURE|74.45431,67.77919|38.07'), 'point')[0].p, 17.466, 47.331);
  });
  it('LENGTHEN rút ngắn spline, không kéo dài', () => {
    const S = 'SPLINE|0,0|20,10|40,0|60,20|', len = (e: any) => { let n = 0; const d = new Doc(); d.add(e); play(d, 'DIVIDE|' + `${e.c[0].x},${e.c[0].y}` + '|400'); const p = [e.c[0], ...all(d, 'point').map(x => x.p), e.c.at(-1)]; for (let i = 1; i < p.length; i++) n += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y); return n; };
    const full = len(last(run(S))), a = last(run(S, 'LENGTHEN|P|50|60,20|')), b = last(run(S, 'LENGTHEN|P|50|0,0|')); near(a.c[0], 0, 0); near(b.c.at(-1), 60, 20); expect(len(a) / full).toBeCloseTo(0.5, 3); expect(len(b) / full).toBeCloseTo(0.5, 3);
    expect(() => run(S, 'LENGTHEN|P|150|60,20|')).toThrow(/rút ngắn/);
  });
  it('JOIN các đoạn cùng nằm trên một đường, đoạn ngắn nhất chọn trước', () => { const d = run('LINE|28.779333,125.587274|28.78214,125.607076|', 'LINE|24.767252,97.280185|30.353854,136.696248|', 'LINE|22.484057,81.171184|32.242717,150.023055|', 'JOIN|ALL|'); expect(d.list()).toHaveLength(1); });
});

describe('phân rã vùng có elip', () => {
  it('trả lại đúng cung elip chứ không phải nhiều cung tròn nhỏ', () => {
    const d = run('PLINE|64.57,80.95|12.29,67.75|45.89,32.47|C', 'ELLIPSE|C|50,50|50.1587,29.1506|7.51', 'REGION|ALL|', 'SUBTRACT|42.272195,36.268695||45.335365,33.898824|', 'EXPLODE|ALL|'), e = all(d, 'ellipse');
    expect(e).toHaveLength(1); expect(all(d, 'arc')).toHaveLength(0); near(e[0].c, 50, 50, 1e-4); expect(Math.hypot(e[0].mj.x, e[0].mj.y)).toBeCloseTo(20.85, 3); expect(e[0].ratio).toBeCloseTo(0.36019, 4);
  });
  it('elip nguyên vẹn thành một elip kín; đa tuyến cung thường không bị nhận nhầm', () => {
    const d = run('ELLIPSE|C|50,50|80,60|12', 'REGION|ALL|', 'EXPLODE|ALL|'), e = all(d, 'ellipse'); expect(d.list()).toHaveLength(1); expect(e[0].a1 - e[0].a0).toBeCloseTo(2 * Math.PI, 6);
    expect(all(run('PLINE|0,0|A|10,5|20,0|30,5|40,0|50,5|60,0|70,5|80,0|', 'EXPLODE|ALL|'), 'ellipse')).toHaveLength(0);
    expect(all(run('CIRCLE|0,0|20', 'REGION|ALL|', 'EXPLODE|ALL|'), 'ellipse')).toHaveLength(0);
  });
  it('đoạn elip ngắn vẫn là cung elip, kể cả sau khi dời, xoay, lật vùng', () => {
    const P = ['ELLIPSE|C|50.1385,30.0714|32.8972,50.0924|18.4952', 'ELLIPSE|C|44.419,36.2019|27.7745,63.1522|4.7514', 'PLINE|16.9539,44.061|12.8539,29.4723|18.831,8.5975|32.8054,9.5139|45.2587,16.9568|48.7828,33.3243|39.7725,44.2491|C', 'REGION|ALL|', 'UNION|ALL|'];
    for (const x of [[], ['MOVE|ALL||0,0|7,3'], ['ROTATE|ALL||0,0|33'], ['MIRROR|ALL||0,0|10,3|Y'], ['SCALE|ALL||0,0|0.5']]) { const d = run(...P, ...x, 'EXPLODE|ALL|'); expect(all(d, 'arc'), x[0]).toHaveLength(0); expect(d.list(), x[0]).toHaveLength(8); }
  });
  it('vùng tròn phân rã thành đường tròn; đa tuyến hai cung thường vẫn là hai cung', () => {
    const d = run('ELLIPSE|C|47.3861,36.0942|22.0329,8.3303|35.7182', 'CIRCLE|47.6803,26.9895|19.4002', 'REGION|ALL|', 'INTERSECT|ALL|', 'EXPLODE|ALL|'); expect(d.list()).toHaveLength(1); expect(last(d)).toMatchObject({ type: 'circle' }); expect(last(d).r).toBeCloseTo(19.4002, 6);
    const r = new Doc(); r.add({ type: 'poly', closed: true, v: [{ x: 0, y: 0, b: 1 }, { x: 10, y: 0, b: 1 }] }); expect(all(play(r, 'EXPLODE|ALL|'), 'arc')).toHaveLength(2);
    const e = run('ELLIPSE|C|56.2721,39.4353|45.5496,66.0814|24.2252', 'CIRCLE|54.9457,44.5182|8.262', 'REGION|ALL|', 'UNION|ALL|', 'EXPLODE|ALL|'); expect(e.list()).toHaveLength(1); expect(last(e).a1 - last(e).a0).toBeCloseTo(2 * Math.PI, 6);
  });
});

describe('UNION, SUBTRACT, INTERSECT theo mặt phẳng', () => {
  const C = ['CIRCLE|40,30|20', 'CIRCLE|55,30|20', 'CIRCLE|48,45|20'], z = (d: Doc) => d.list().map(e => (e as any).lift?.z ?? 0).sort();
  it('giữ cao độ', () => { for (const op of ['UNION|ALL|', 'INTERSECT|ALL|', 'SUBTRACT|40,10||55,50|', 'XOR|ALL|']) { const d = run(...C.slice(0, 2), 'MOVE|ALL||0,0,0|0,0,7', 'REGION|ALL|', op); expect(new Set(z(d)), op).toEqual(new Set([7])); expect(new Set(z(readDxf(writeDxf(d)).doc))).toEqual(new Set([7])); } });
  it('khác cao độ thì báo và giữ nguyên', () => {
    for (const op of ['UNION|ALL|', 'INTERSECT|ALL|', 'SUBTRACT|40,10||55,50|']) { const d = run(...C.slice(0, 2), 'REGION|ALL|', 'MOVE|55,50||0,0,0|0,0,7'); expect(() => play(d, op)).toThrow(/cùng một mặt phẳng/); expect(z(d)).toEqual([0, 7]); }
  });
  it('chỉ ghép những hình cùng mặt phẳng, như AutoCAD', () => {
    const d = run(...C, 'REGION|ALL|', 'MOVE|48,65||0,0,0|0,0,7', 'UNION|ALL|'); expect(z(d)).toEqual([0, 7]); play(d, 'EXPLODE|ALL|'); expect(all(d, 'arc')).toHaveLength(2); expect(last(d)).toBeTruthy(); expect(all(d, 'circle')[0].lift.z).toBe(7);
    expect(z(run(...C, 'REGION|ALL|', 'MOVE|55,50||0,0,0|0,0,7', 'MOVE|48,65||0,0,0|0,0,7', 'UNION|ALL|'))).toEqual([0, 7]);
  });
  it('mặt phẳng nghiêng: ra đúng hình phẳng đem xoay, kể cả hai pháp tuyến ngược nhau', () => {
    const n: V3 = [0, -0.5, Math.sqrt(0.75)], m: V3 = [-n[0], -n[1], -n[2]], circ = (x: number) => withLift({ type: 'circle', c: { x, y: 30 }, r: 20 } as any, { z: 4 }), A = xf3(circ(40), axes(n)), B = xf3(circ(55), axes(n));
    const go = (...es: any[]) => { const d = new Doc(); es.forEach(e => d.add(e)); return play(d, 'UNION|ALL|'); }, one = go(A, B), e = last(one); expect(one.list()).toHaveLength(1); expect(e.lift.z).toBeCloseTo(4, 9); [0, 1, 2].forEach(i => expect(e.lift.n[i]).toBeCloseTo(n[i], 9));
    const flat = last(run('CIRCLE|40,30|20', 'CIRCLE|55,30|20', 'UNION|ALL|')); expect(e.lift.s.v.length).toBe(flat.v.length); e.lift.s.v.forEach((p: Pt) => expect(Math.min(...flat.v.map((q: Pt) => Math.hypot(p.x - q.x, p.y - q.y)))).toBeLessThan(1e-6));
    // Cùng hình B nhưng ghi theo pháp tuyến ngược lại: trục X và cao độ đổi dấu
    const gx = axes(n), gm = axes(m), to = (p: Pt) => { const W = [0, 1, 2].map(i => gx[0][i] * p.x + gx[1][i] * p.y + n[i] * 4), dt = (a: V3) => a[0] * W[0] + a[1] * W[1] + a[2] * W[2]; return { x: dt(gm[0]), y: dt(gm[1]), z: dt(m) }; }, q = to({ x: 55, y: 30 });
    const Bm = xf3(withLift({ type: 'circle', c: { x: q.x, y: q.y }, r: 20 } as any, { z: q.z }), gm), two = last(go(A, Bm)); expect(Bm.lift.n[2]).toBeLessThan(0); expect(two.lift.s.v).toHaveLength(flat.v.length); two.lift.s.v.forEach((p: Pt) => expect(Math.min(...flat.v.map((r: Pt) => Math.hypot(p.x - r.x, p.y - r.y)))).toBeLessThan(1e-6));
    expect(() => go(A, circ(55))).toThrow(/cùng một mặt phẳng/);
  });
});
