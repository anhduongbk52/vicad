/** Kích thước tự đặt chữ, đo nối tiếp, MEASURE, LENGTHEN và REGION: số đo lấy từ AutoCAD 2027, cùng lệnh và cùng điểm gõ. */
import { describe, expect, it } from 'vitest';
import { Doc } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { Scr } from '../src/core/scr';
import { readDxf, writeDxf } from '../src/core/dxf';
import { type Entity, dimGeo, dimValue } from '../src/core/entities';
import type { Pt } from '../src/core/geom';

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
});
