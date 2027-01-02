/** Kích thước và tùy chọn lệnh, số đo lấy từ AutoCAD 2027: cùng lệnh, cùng điểm gõ thì phải ra cùng hình. */
import { describe, expect, it } from 'vitest';
import { Doc } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { Scr } from '../src/core/scr';
import { readDxf, writeDxf } from '../src/core/dxf';
import { type CircleS, type DimS, type Entity, type InsertS, type LineS, type PolyS, type TextS, bbox, dimFoot, dimGeo, dimValue, textBox } from '../src/core/entities';
import { jogPts } from '../src/core/dimx';
import { seat } from '../src/core/dimgeo';
import { grips, moveGrip, scaling, stretch, transform } from '../src/core/ops';
import { trueArea } from '../src/core/true3';
import type { Pt } from '../src/core/geom';

const play = (d: Doc, ...ls: string[]) => {
  const h = new Runner(d); h.register(COMMANDS); h.view.box = () => ({ x0: -60, y0: -60, x1: 160, y1: 120 });
  for (const l of ls) { const s = new Scr(h, l.replace('@L', 'L').split('|').join('\n') + '\n'); s.begin(); for (;;) { const r = s.step(); if (r.at === 'end') break; if (r.at === 'stop') throw new Error(`${l}: ${r.why}`); if (r.at === 'act') r.go(); } if (h.active) h.cancel(); }
  return d;
};
const run = (...ls: string[]) => play(new Doc(), ...ls), last = <T>(d: Doc) => d.list().at(-1) as Entity & T, dim = (d: Doc) => last<DimS>(d);
const again = (d: Doc) => { const r = readDxf(writeDxf(d)); expect(r.skipped).toEqual({}); return r.doc; };
const near = (p: Pt, x: number, y: number, t = 0.01) => { expect(Math.abs(p.x - x), `${p.x},${p.y}`).toBeLessThan(t); expect(Math.abs(p.y - y), `${p.x},${p.y}`).toBeLessThan(t); };
const rad = Math.PI / 180, L = 'DIMLINEAR|10,10|80,20|H|50,60', A = 'DIMALIGNED|10,10|80,40|50,60';
/** Chọn đối tượng cuối rồi chạy lệnh với phần đang chọn. */
const edit = (d: Doc, cmd: string, ...k: string[]) => { const h = new Runner(d); h.register(COMMANDS); h.sel.add(d.list().at(-1)!.id); h.start(cmd); k.forEach(x => h.submit(x)); if (h.active) h.cancel(); return d; };

describe('kích thước', () => {
  it('DIMARC đặt ngoài góc của cung thì ghi phần còn lại, qua DXF vẫn vậy', () => {
    for (const [q, v] of [['50,85', 64.571], ['50,10', 243.342], ['95,60', 243.342], ['81,49', 243.342]] as const) { const d = run('ARC|20,50|45,60|80,50', `DIMARC|45,60|${q}`); expect(dimValue(dim(d))).toBeCloseTo(v, 3); expect(dimValue(dim(again(d)))).toBeCloseTo(v, 3); }
    expect(dimValue(dim(run('ARC|20,50|50,90|80,50', 'DIMARC|50,90|P|30,80|60,85|50,10')))).toBeCloseTo(161.378, 3);
  });
  it('góc chữ từ 90 tới 270 độ giữ đúng như gõ, xoay và lật cũng không đổi', () => {
    for (const a of [60, 120, 161, 250]) { const d = edit(run(L), 'DIMTEDIT', 'A', String(a)); expect(dimGeo(dim(d)).text.rot).toBeCloseTo(a * rad, 9); expect(dim(again(d)).ta).toBeCloseTo(a * rad, 9); }
    for (const m of ['ROTATE|ALL||0,0|30', 'ROTATE|ALL||0,0|100', 'MIRROR|ALL||0,0|10,10|Y']) expect(dim(run(L, 'DIMEDIT|R|120|ALL|', m)).ta).toBeCloseTo(120 * rad, 9);
  });
  it('DIMTEDIT bằng điểm: đường kích thước đi qua điểm bấm, chữ nằm trên', () => {
    const t = (c: string, q: string, tad = 1) => { const d = run(`SETVAR|DIMTAD|${tad}`, c); return edit(d, 'DIMTEDIT', q); };
    const a = t(L, '40,70'); expect(dim(a).p3.y).toBeCloseTo(70); near(dimGeo(dim(a)).at, 40, 71.875); near(dimGeo(dim(t(L, '40,45', 4))).at, 40, 43.125); near(dimGeo(dim(t(L, '40,45', 0))).at, 40, 45);
    near(dimGeo(dim(t(A, '40,45'))).at, 39.261, 46.723); near(dimGeo(dim(t('DIMANGULAR||10,10|80,10|60,60|60,30', '40,45'))).at, 41.22, 46.424); near(dimGeo(dim(t('DIMANGULAR||10,10|80,10|60,60|60,30', '-10,-5'))).at, -8.5, -3.875);
    near(dimGeo(edit(a, 'DIMTEDIT', '55,48') && dim(a)).at, 55, 49.875);
  });
  it('kéo giãn chỉ phần chữ: điểm giữ là tâm chữ, chữ đã dời thì đi đúng đoạn kéo', () => {
    const d = run(L, 'STRETCH|C|40,57|50,67||0,0|3,12'); expect(dim(d).p3.y).toBeCloseTo(73.875); near(dimGeo(dim(d)).at, 48, 75.75);
    play(d, 'STRETCH|C|40,70|52,80||0,0|1,2'); near(dimGeo(dim(d)).at, 49, 77.75);
  });
  it('điểm chữ trong DXF nằm trên đường kích thước như AutoCAD ghi; file cũ ghi tâm chữ vẫn đúng chỗ', () => {
    const d = edit(run(L), 'DIMTEDIT', '40,70'), s = writeDxf(d), k = s.lastIndexOf('\r\nDIMENSION\r\n'), at = /\r\n11\r\n([^\r]*)\r\n21\r\n([^\r]*)/.exec(s.slice(k))!; expect([Number(at[1]), Number(at[2])]).toEqual([40, 70]);
    near(dimGeo(dim(readDxf(s).doc)).at, 40, 71.875); near(dimGeo(dim(readDxf(s.slice(0, k) + s.slice(k).replace(at[0], '\r\n11\r\n40.0\r\n21\r\n71.875')).doc)).at, 40, 71.875);
  });
  it('đường gióng nghiêng: khe hở và phần nhô ra đo vuông góc với đường kích thước', () => {
    const g = dimGeo(dim(run(L, 'DIMEDIT|O|ALL||60'))); near(g.segs[0][0], 10.361, 10.625); near(g.segs[0][1], 39.589, 61.25); near(g.segs[1][0], 80.361, 20.625);
    // Góc nghiêng (52) ghi ở phần AcDbDimension, tính từ đường kích thước; đặt sau điểm 14 thì AutoCAD bỏ cả bản vẽ. AutoCAD không ghi mã này, chỉ có điểm 10
    for (const [c, a, rel] of [[L, 60, 60], [A, 75, 75 - 23.1985905], ['DIMLINEAR|10,10|80,20|V|90,60', 20, -70], ['DIMLINEAR|10,10|80,20|R|30|90,60', 100, 70]] as const) {
      const d = run(c, `DIMEDIT|O|ALL||${a}`), s = writeDxf(d), k = s.lastIndexOf('\r\nDIMENSION\r\n'), m = /\r\n52\r\n([^\r]*)/.exec(s.slice(k))!; expect(Number(m[1])).toBeCloseTo(rel, 5); expect(m.index).toBeLessThan(s.slice(k).indexOf('AcDbAlignedDimension'));
      const bare = s.slice(0, k) + s.slice(k).replace(m[0], ''), old = bare.slice(0, k) + bare.slice(k).replace(/\r\n34\r\n0\.0/, x => `${x}\r\n52\r\n${a}`); for (const t of [s, bare, old]) expect(dim(readDxf(t).doc).ob).toBeCloseTo(a * rad, 6);
    }
    expect(dim(again(run(L))).ob).toBeUndefined(); expect(dim(again(run('DIMLINEAR|10,10|80,20|H|50,20'))).ob).toBeUndefined();
  });
  it('DIMJOGGED: điểm trên cung, chữ và chỗ gập', () => {
    for (const [c, q, j, f, m, t] of [
      ['-10,20', '20,0', '-17.53,17.61', [30, 0], [-12, 10], [20, 0]], ['-10,20', '20,0', '-6.09,52.8', [30, 0], [10, 10], [20, 0]], ['-10,20', '1.5,2.598076', '0,10', [15, 25.981], [-3.018, 13.433], [1.5, 2.598]],
      ['33,40', '30.1,0', '29.51,28.55', [30, 0], [28, 20], [30.1, 0]], ['48.61,-39.13', '26.65,46.97', '2.83,20.18', [27.663, 11.609], [38.136, -13.76], [23.256, 9.76]],
    ] as [string, string, string, number[], number[], number[]][]) {
      const e = dim(run('CIRCLE|0,0|30', `DIMJOGGED|${f[0]},${f[1]}|${c}|${q}|${j}`)); near(e.p2, f[0], f[1], 0.05); near(e.x!.jog!.j, m[0], m[1], 0.05); if (c !== '33,40') near(e.p3, t[0], t[1], 0.05);
    }
    const e = dim(run('CIRCLE|50,50|30', 'DIMJOGGED|80,50|88.86,40.06|42.21,42.99|61.86,47.69')), g = jogPts(e, Math.PI / 4)!; near(g.q, 67.237, 65.511); near(jogPts(dim(run('CIRCLE|50,50|30', 'DIMJOGGED|80,50|15.4,79.46|35.44,45.77|55.18,59.92')), Math.PI / 4)!.q, 3.113, 51.686);
  });
  it('MOVE giữ góc chữ', () => {
    const d = edit(run(L), 'DIMTEDIT', 'A', '130.28'); play(d, 'MOVE|ALL||0,0|5,7'); expect(dim(d).ta).toBeCloseTo(130.28 * rad, 9);
  });
  it('chữ đã dời: phóng giữ khoảng cách tới đường kích thước, xoay và lật thì chữ vẫn nằm trên đường', () => {
    const t = (b: string, q: string, m: string) => { const d = edit(run(b), 'DIMTEDIT', q); play(d, m); return seat(dim(again(d))); }, H = 'DIMLINEAR|20,10|80,25|H|50,60', G = 'DIMANGULAR||10,10|80,10|60,60|60,30';
    for (const [b, q, m, x, y] of [[H, '40,70', 'SCALE|ALL||0,0|1.7', 68, 119], [H, '40,70', 'ROTATE|ALL||0,0|100', -75.882, 27.237], [H, '40,70', 'ROTATE|ALL||0,0|200', -13.646, -79.459], [H, '40,70', 'MIRROR|ALL||0,0|10,10|Y', 70, 40],
      [A, '40,45', 'SCALE|ALL||0,0|1.7', 68, 76.5], [A, '40,45', 'ROTATE|ALL||0,0|100', -51.262, 31.578], [G, '40,45', 'SCALE|ALL||0,0|1.7', 68, 76.5], [G, '40,45', 'ROTATE|ALL||0,0|200', -22.197, -55.967], [G, '-10,-5', 'ROTATE|ALL||0,0|200', 7.687, 8.119]] as [string, string, string, number, number][]) near(t(b, q, m), x, y);
  });
  it('chữ kéo ra còn đè đầu đường kích thước thì bị đẩy hẳn ra ngoài mũi tên', () => {
    const t = (q: string) => seat(dim(edit(run('DIMLINEAR|20,10|80,25|H|50,60'), 'DIMTEDIT', q))).x; for (const [q, x] of [[77, 77], [80.5, 84.918], [82, 84.918], [84, 84.918], [85.3, 85.3], [19.5, 15.082], [16, 15.082], [14.7, 14.7]]) expect(Math.abs(t(`${q},63`) - x)).toBeLessThan(0.06);
    for (const q of [82, 99, 106, 51]) expect(seat(dim(edit(run('DIMLINEAR|20,10|80,25|H|50,60', 'DIMEDIT|O|ALL||60'), 'DIMTEDIT', `${q},60`))).x).toBeCloseTo(q); // đường gióng nghiêng: đầu đường ở chỗ khác chân gióng
    // Chữ kéo lệch khỏi đường cũ: hai đầu trượt theo, trong hay ngoài xét theo đầu cũ, đẩy theo đầu mới
    for (const [q, x] of [['47,60', 43.949], ['101,60', 105.125], ['96,50', 96], ['99,50', 89.516], ['39,50', 38.176], ['101,50', 101], ['48,70', 48], ['52,70', 59.559], ['110,70', 110.899]] as const) expect(Math.abs(seat(dim(edit(run('DIMLINEAR|20,10|80,25|H|50,60', 'DIMEDIT|O|ALL||60'), 'DIMTEDIT', q))).x - x), q).toBeLessThan(0.06);
    expect(Math.abs(seat(dim(run('DIMLINEAR|20,10|80,25|H|50,60', 'STRETCH|C|44,57|56,67||0,0|31,0'))).x - 84.918)).toBeLessThan(0.06);
  });
  it('DIMJOGGED: góc gập đặt riêng trong DXF là radian, file HeronCAD cũ ghi độ; chữ mang cờ đã dời', () => {
    const d = run('CIRCLE|50,50|30', 'DIMJOGGED|80,50|55,60|72,62|66,61'), e = dim(d); d.replace(e.id, { ...e, ov: { ...e.ov, jog: 30 } } as never); const s = writeDxf(d), k = s.lastIndexOf('LARGE_RADIAL_DIMENSION'), z = /\r\n1070\r\n50\r\n1040\r\n([^\r]*)/.exec(s.slice(k))!;
    expect(Number(z[1])).toBeCloseTo(Math.PI / 6, 8); expect(/\r\n70\r\n(\d+)/.exec(s.slice(k))![1]).toBe('169');
    for (const v of ['0.5235987756', '30.0']) expect(dim(readDxf(s.slice(0, k) + s.slice(k).replace(z[0], `\r\n1070\r\n50\r\n1040\r\n${v}`)).doc).ov!.jog).toBeCloseTo(30, 6);
  });
  it('DIMORDINATE xong một kích thước thì thôi', () => { const d = run('DIMORDINATE|20,30|X|20,60', 'LINE|0,0|10,10|'); expect(d.list().map(e => e.type)).toEqual(['dim', 'line']); });
});

describe('tùy chọn lệnh', () => {
  it('-ARRAY tròn không xoay với ALL: điểm gốc theo hình vẽ đầu tiên', () => {
    const d = run('LINE|20,20|40,25|', 'CIRCLE|60,30|5', '-ARRAY|ALL||P|0,0|3|120|N'), l = d.list().filter((e): e is Entity & LineS => e.type === 'line').map(e => e.a); expect(l.some(p => Math.hypot(p.x + 27.3205, p.y - 7.3205) < 0.001)).toBe(true);
  });
  it('RECTANG nhớ góc xoay cho hình sau', () => { const h = run(), r = new Runner(h); r.register(COMMANDS); for (const k of ['RECTANG', '0,0', 'R', '30', '40,40', 'RECTANG', '50,50', '80,90']) k === 'RECTANG' ? r.start(k) : r.submit(k); near(last<PolyS>(h).v[1], 89.821, 72.99); });
  it('TEXT căn A và F vừa khít hai điểm', () => {
    const a = last<TextS>(run('TEXT|J|A|10,10|60,30|ABCDE')), f = last<TextS>(run('TEXT|J|F|60,30|10,10|5|ABCDE')), l = Math.hypot(50, 20);
    expect(a.rot).toBeCloseTo(0.3805, 4); expect(textBox(a).x1).toBeCloseTo(l); expect(a.wf ?? 1).toBe(1); near(a.p, 10, 10); expect(f.h).toBe(5); expect(textBox(f).x1).toBeCloseTo(l); near(f.p, 60, 30);
  });
  it('SCALETEXT giữ nguyên điểm căn đã chọn', () => {
    for (const [k, x, y] of [['E', 60, 50], ['TR', 60, 50], ['R', 60, 54], ['MR', 60, 52]] as const) near(last<TextS>(run('TEXT|J|TR|60,50|4|0|XYZW', `SCALETEXT|ALL||${k}|8`)).p, x, y);
    const t = last<TextS>(run('TEXT|10,10|3|30|ABC', 'SCALETEXT|ALL||TL|8')); near(t.p, 12.5, 5.67); expect(t.h).toBe(8);
  });
  it('CHANGE với một điểm', () => {
    const l = run('LINE|0,0|45,83|', 'CHANGE|ALL||50,30'); near(last<LineS>(l).b, 50, 30); near(last<LineS>(l).a, 0, 0); near(last<LineS>(run('LINE|0,0|45.08,83.77|', 'CHANGE|0,0||-28.37,-30.08')).a, -28.37, -30.08);
    expect(last<CircleS>(run('CIRCLE|50,50|20', 'CHANGE|ALL||84.23,94.41')).r).toBeCloseTo(56.071, 3); expect(last<CircleS>(run('CIRCLE|50,50|20', 'CHANGE|ALL|||7')).r).toBe(7);
    expect(last<TextS>(run('TEXT|10,10|3|0|ABC', 'CHANGE|ALL||50,30||5|45|DEF'))).toMatchObject({ p: { x: 50, y: 30 }, h: 5, s: 'DEF' });
    const i = last<InsertS>(run('LINE|0,0|10,0|', '-BLOCK|BB1|0,0|ALL|', '-INSERT|BB1|20,20|1|1|0', 'CHANGE|ALL||50,30|45')); near(i.p, 50, 30); expect(i.rot).toBeCloseTo(45 * rad);
    // Nhiều đối tượng: điểm chỉ dùng cho đường thẳng, cái khác hỏi riêng
    const q = run('LINE|0,0|20,20|', 'CIRCLE|10,40|3', 'CHANGE|ALL||50,30'); near((q.list()[0] as Entity & LineS).b, 50, 30); expect(last<CircleS>(q).r).toBe(3); // bỏ ngang ở câu hỏi của đường tròn: đường thẳng vẫn đổi
    const m = run('CIRCLE|10,40|3', 'LINE|0,0|20,20|', 'CHANGE|ALL||50,30|7'); expect((m.list()[0] as Entity & CircleS).r).toBe(7); near(last<LineS>(m).b, 50, 30);
  });
  it('ATTDEF: chế độ, kiểu căn, góc; chế độ được nhớ trong phiên', () => {
    const at = (...l: string[]) => last<TextS>(run(...l)); expect(at('ATTDEF||TAG1|Hoi|MD|3,3|2|0')).toMatchObject({ tag: 'TAG1', prompt: 'Hoi', s: 'MD', fix: true, h: 2 }); expect(at('ATTDEF|I||TAG1|Hoi|MD|3,3|2|0').hid).toBe(true);
    const c = at('ATTDEF|C||TAG1|MD|3,3|2|0'); expect([c.md, c.prompt, c.s]).toEqual([2, undefined, 'MD']); const p = at('ATTDEF|P||TAG1|Hoi|MD|J|MC|3,3|2|30'); expect(p).toMatchObject({ md: 8, ha: 1, va: 2 }); expect(p.rot).toBeCloseTo(30 * rad);
    const f = at('ATTDEF|L||TAG1|Hoi|MD|J|F|3,3|30,3|2'); expect(f.fix).toBeUndefined(); expect(textBox({ ...f, s: 'TAG1' }).x1).toBeCloseTo(27); // co theo mã thuộc tính
    const d = new Doc(), h = new Runner(d); h.register(COMMANDS); const go = (...k: string[]) => { h.start('ATTDEF'); k.forEach(s => h.submit(s)); }; go('I', '', 'T1', 'H', 'V', '3,3', '2', '0'); go('', 'T2', 'H', 'V', '3,13', '2', '0'); go('I', '', 'T3', 'H', 'V', '3,23', '2', '0'); expect(d.list().map(e => !!(e as TextS).hid)).toEqual([true, true, false]);
    const m = again(run('ATTDEF|M||TAG1|Hoi|mot|hai||3,3|H|2|W|0')); expect(last<TextS>(m)).toMatchObject({ s: 'mot\nhai', tag: 'TAG1' });
  });
});

describe('lỗi cũ sau bản 0.1.11', () => {
  it('DIMLINEAR góc xoay: chỗ đặt vẫn chọn đo theo góc đó hay vuông góc với nó', () => {
    for (const [l, v] of [['20,10|80,25|R|60|50,60', 44.462], ['20,10|80,25|R|90|50,60', 60], ['10,20|30,80|R|0|120,30', 60], ['10,20|30,80|R|-20|50,60', 63.222], ['60,40|20,20|R|60|50,60', 24.641], ['10,20|30,80|R|0|45,20', 20], ['10,20|30,80|45,20', 20], ['10,20|30,80|45,50', 60], ['20,10|80,25|R|30|50,60', 59.462]] as const) expect(dimValue(dim(run(`DIMLINEAR|${l}`))), l).toBeCloseTo(v, 2);
  });
  it('STRETCH qua một phần vùng gạch: không méo, chỉ theo đường bao liên kết', () => {
    const go = (assoc: number, shape: string) => { const d = run(shape, `HPASSOC|${assoc}`, '-HATCH|P|ANSI31|1|0|S|ALL||', 'STRETCH|C|15,-15|45,45||0,0|10,0'); return d.list().find(e => e.type === 'hatch')!; };
    for (const a of [0, 1]) expect(trueArea(go(a, 'CIRCLE|10,10|20') as never)).toBeCloseTo(400 * Math.PI, 0);
    expect((go(1, 'CIRCLE|10,10|20') as { bond?: unknown }).bond).toBeTruthy();
    // Không liên kết: tâm khung bao nằm trong khung chọn thì dời nguyên. Liên kết: theo đường bao, không đường bao nào đổi mà tâm ở trong khung thì dời một mình
    const at = (assoc: number, box: string, ...shapes: string[]) => { const e = run(...shapes, `HPASSOC|${assoc}`, '-HATCH|P|ANSI31|1|0|S|ALL||', `STRETCH|C|${box}||0,0|7,4`).list().find(e => e.type === 'hatch')!, b = bbox(e); return [b.x0, b.y0, b.x1, b.y1].map(v => Math.round(v * 100) / 100).join(); };
    const R = 'RECTANG|0,0|60,40', P2 = ['RECTANG|0,0|20,20', 'RECTANG|60,30|80,50'];
    for (const a of [0, 1]) for (const box of ['-5,-5|70,50', '26,16|34,24']) expect(at(a, box, R), box).toBe('7,4,67,44');
    expect(at(0, '35,20|90,60', ...P2)).toBe('7,4,87,54'); expect(at(0, '55,25|90,60', ...P2)).toBe('0,0,80,50'); expect(at(1, '55,25|90,60', ...P2)).toBe('0,0,87,54'); expect(at(1, '35,20|90,60', ...P2)).toBe('0,0,87,54');
    expect(trueArea(go(0, 'RECTANG|0,0|20,20') as never)).toBeCloseTo(400, 3); expect(trueArea(go(1, 'RECTANG|0,0|20,20') as never)).toBeCloseTo(600, 3);
  });
});

describe('chữ và đường gióng của kích thước, đợt 13', () => {
  const H = 'DIMLINEAR|20,10|80,25|H|50,60', P = 'DIMALIGNED|10,10|80,40|50,60', def = (d: Doc) => dimFoot(dim(d), dim(d).p2);
  it('STRETCH kích thước song song: đường gióng nghiêng giữ góc với đường kích thước, đường kích thước qua chân gióng cũ', () => {
    near(def(run(P, 'DIMEDIT|O|ALL||60', 'STRETCH|C|5,5|15,15||0,0|7,4')), 106.256, 84.093); near(def(run(P, 'DIMEDIT|O|ALL||60', 'STRETCH|C|75,35|85,45||0,0|-5,9')), 83.957, 70.91);
    near(def(run(P, 'DIMEDIT|O|ALL||60', 'STRETCH|C|75,35|110,85||0,0|7,4')), 111.367, 87.289);
    // Chân gióng thứ nhất tính từ chân thứ hai lùi về đúng số đo
    near(def(run(H, 'DIMEDIT|O|ALL||30', 'STRETCH|C|90,50|110,70||0,0|7,4')), 140.622, 60); near(def(run(H, 'DIMEDIT|O|ALL||60', 'STRETCH|C|40,55|60,70||0,0|7,4')), 102.517, 64);
  });
  it('DIMTEDIT bán kính gập: xoay theo chữ, chữ đè chỗ gập hoặc mũi tên thì bị đẩy vào giữa', () => {
    const at = (jog: string, q: string) => dim(edit(run('CIRCLE|0,0|30', `DIMJOGGED|30,0|-20,-10|20,4|${jog}`), 'DIMTEDIT', q));
    for (const [jog, q, x, y] of [['15,0', '22,3', 22, 3], ['15,0', '9,0', 9, 0], ['15,0', '33,0', 33, 0], ['30,10', '18,6', 26.627, 8.876], ['30,10', '28,0', 27.898, 0], ['30,10', '33,0', 33, 0], ['15,0', '5,-25', 5, -25]] as const) { const d = at(jog, q); near(d.p3, x, y); expect(Math.abs(d.p2.x * y - d.p2.y * x), q).toBeLessThan(0.5); }
    const d = at('15,0', '40,25'), g = jogPts(d, Math.PI / 4)!; expect(Math.hypot(d.p3.x, d.p3.y)).toBeLessThan(25); expect(Math.hypot(g.q.x, g.q.y)).toBeCloseTo(11.01, 1); // chỗ gập vẫn liền với đường kích thước
  });
  it('kích thước góc: điểm giữ cung tránh nửa cung có chữ, file ghi điểm đó', () => {
    const N = 'DIMANGULAR||10,10|80,10|60,60|60,30', p = (q: string) => { const d = edit(run(N), 'DIMTEDIT', q), m = dim(again(d)); near(m.p3, dim(d).p3.x, dim(d).p3.y); return Math.atan2(m.p3.y - 10, m.p3.x - 10) * 180 / Math.PI; };
    expect(p('40,45')).toBeCloseTo(15, 3); expect(p('60,20')).toBeCloseTo(30, 3);
    const e = dim(edit(run(N), 'DIMTEDIT', '60,20')), w = stretch(e, { x0: 55, y0: 55, x1: 65, y1: 65 }, { x: -10, y: 0 }) as DimS, a = (q: Pt) => Math.atan2(q.y - 10, q.x - 10); expect(w.tp).toBeUndefined(); expect(a(w.p3)).toBeCloseTo(a(w.p2) / 3, 6); near((stretch(e, { x0: 0, y0: 0, x1: 90, y1: 90 }, { x: 5, y: 7 }) as DimS).p3, e.p3.x + 5, e.p3.y + 7); // kéo giãn: chữ về chỗ mặc định, điểm giữ về một phần ba
  });
  it('STRETCH góc hai đường mà không đường nào trong khung: số đo giữ nguyên', () => {
    const d = run('LINE|65.97,52.25|33.2233,29.2793|', 'LINE|65.97,52.25|105.8405,49.0334|', 'DIMANGULAR|37.3166,32.1507|100.8566,49.4354|52.7983,64.5181'), e = dim(edit(d, 'DIMTEDIT', '68.0321,34.5396')), v = dimValue(e);
    expect(v).toBeCloseTo(140.34, 2); expect(dimValue(stretch(e, { x0: -60, y0: 56.17, x1: 160, y1: 120 }, { x: 4.07, y: 4.36 }) as DimS)).toBeCloseTo(v, 6);
  });
  it('kéo điểm nắm của chữ: chữ đè đầu đường kích thước thì bị đẩy ra như DIMTEDIT', () => {
    const d = dim(run(H)), i = grips(d).length - 1, c = grips(d)[i];
    near(seat(moveGrip(d, i, { x: 82, y: c.y }) as DimS), 84.9, 60, 0.1); near((moveGrip(d, i, { x: 40, y: c.y }) as DimS).tp!, 40, c.y); near(seat(moveGrip(d, i, { x: 90, y: c.y + 5 }) as DimS), 90, 65, 0.05);
  });
});

describe('kéo giãn kích thước đã dời chữ và chữ của góc nhỏ, đợt 14', () => {
  const two = ['LINE|50.99,59.42|12.6140,70.7020|', 'LINE|50.99,59.42|12.2453,49.4778|', 'DIMANGULAR|17.4110,69.2917|17.0884,50.7205|33.0732,57.6909'], deg = (v: number) => (v * Math.PI) / 180, P = (r: number, a: number) => `${(r * Math.cos(deg(a))).toFixed(4)},${(r * Math.sin(deg(a))).toFixed(4)}`;
  const small = (a0: number, sw: number, r: number) => dim(run(`DIMANGULAR||0,0|${P(40, a0)}|${P(40, a0 + sw)}|${P(r, a0 + sw / 2)}`));
  it('DIMALIGNED đã dời chữ: chữ đi đúng đoạn kéo, đường kích thước đi qua chữ', () => {
    const d = dim(edit(run('DIMALIGNED|62.14,15.57|19.99,5.31|19.0,66.38'), 'DIMTEDIT', '83.93,11.0')), e = stretch(d, { x0: -60, y0: -60, x1: 34.63, y1: 48.22 }, { x: -4.11, y: 6.97 }) as DimS;
    near(seat(e), 79.82, 17.97, 0.02); near(dimFoot(e, e.p2), 15.8, 13.42, 0.02);
  });
  it('chữ ở chỗ mặc định trong khung mà có điểm đo cùng đi: đường kích thước đứng yên', () => {
    const e = dim(run('DIMLINEAR|39.56,41.85|75.9,42.42|H|72.85,29.37', 'STRETCH|C|-60,30.19|160,120||0,0|-3,-1.26')); near(dimFoot(e, e.p2), 72.9, 29.37); near(e.p2, 72.9, 41.16);
  });
  it('góc: chỉ dời một phần thì chữ dời tay về chỗ mặc định', () => {
    const d = edit(run('DIMANGULAR||70.78,46.71|47.2842,55.2508|62.2056,23.2264|61.5343,31.2660'), 'DIMTEDIT', '43.4750,42.4846'), e = stretch(dim(d), { x0: -60, y0: -60, x1: 67.56, y1: 49.39 }, { x: 6.76, y: 7.97 }) as DimS; expect(e.tp).toBeUndefined(); near(dimGeo(e).at, 57.57, 38.56, 0.3);
  });
  it('chữ không lọt trong cung: đặt trước đầu cung thứ nhất theo tiếp tuyến, điểm giữ ở hai phần ba', () => {
    for (const [a0, sw, r, x, y] of [[0, 25, 9, 7.57, -8.44], [80, 25, 9, 9.62, 5.99], [200, 25, 9, -6.28, 4.54], [320, 12, 20, 8.15, -16.45], [0, 40, 9, 9.62, -6.01]] as const) near(dimGeo(small(a0, sw, r)).at, x, y, 0.4);
    const e = small(0, 30, 9); near(e.p3, 9 * Math.cos(deg(20)), 9 * Math.sin(deg(20)), 0.01);
  });
  it('kéo sang phần góc bên kia: kích thước theo phần góc đó và vẫn bám hai đường', () => {
    const d = run(...two, 'STRETCH|C|-60,-60|46.26,120||0,0|7.9,-6.08'), e = dim(d); expect(dimValue(e)).toBeCloseTo(142.86, 1); expect(e.bond?.map(p => p.s)).toEqual(['a1', 'a2', 'b1', 'b2']);
  });
});

describe('chữ có góc riêng, chữ nằm ngang, DIMTMOVE, đợt 14', () => {
  const vars = (o: Record<string, number>) => Object.entries({ DIMTMOVE: 0, DIMTAD: 1, DIMTOH: 0, DIMTIH: 0, ...o }).map(([k, v]) => `${k}|${v}`), C = 'CIRCLE|0,0|10';
  const ends = (d: DimS) => dimGeo(d).segs.slice(dimGeo(d).ne), has = (d: DimS, a: [number, number], b: [number, number], t = 0.02) => ends(d).some(([p, q]) => Math.hypot(p.x - a[0], p.y - a[1]) < t && Math.hypot(q.x - b[0], q.y - b[1]) < t);
  it('bán kính: đường kích thước gập ngang tới chữ, DXF ghi điểm chữ trên đoạn ngang', () => {
    const e = dim(run(...vars({ DIMTAD: 0, DIMTOH: 1 }), C, 'DIMRADIUS|10,0|20,10')); near(dimGeo(e).at, 26.11, 10, 0.4); expect(has(e, [20, 10], [22.5, 10])).toBe(true);
    for (const o of [{ DIMTAD: 0, DIMTOH: 1 }, { DIMTAD: 1, DIMTOH: 1 }, { DIMTAD: 1, DIMTIH: 1 }]) for (const q of ['20,10', '-20,-10', '5,3']) { const d = run(...vars(o), C, `DIMRADIUS|10,0|${q}`), g = dimGeo(dim(d)).at; near(dimGeo(dim(again(d))).at, g.x, g.y); }
    const t = dim(edit(run(...vars({ DIMTOH: 1, DIMTIH: 1 }), C, 'DIMRADIUS|10,0|20,10'), 'DIMTEDIT', '-25,8')); near(t.tp!, -25, 8); near(t.p3, 16, 8); near(dimGeo(t).at, -25, 9.875); near(dimGeo(stretch(t, { x0: -90, y0: -90, x1: 90, y1: 90 }, { x: 5, y: 5 }) as DimS).at, -20, 14.875);
  });
  it('lựa chọn T và A khi đặt kích thước; góc 0 là hướng mặc định', () => {
    const o = dim(run(...vars({}), 'DIMORDINATE|10,10|T|a<>|A|30|10,20')); expect([o.text, +(o.ta! / rad).toFixed(3)]).toEqual(['a<>', 30]); near(dimGeo(dim(run(...vars({}), 'DIMORDINATE|10,10|A|30|10,20'))).at, 10, 22.19, 0.05);
    expect(dim(run(...vars({}), 'DIMLINEAR|0,0|40,0|A|30|A|0|20,10')).ta).toBeUndefined(); near(dimGeo(dim(run(...vars({}), C, 'DIMDIAMETER|10,0|A|90|20,10'))).at, 26.11, 10, 0.5);
    const v = dim(run(...vars({}), 'DIMLINEAR|0,0|0,40|A|90|-10,20')); near(dimGeo(v).at, -10, 20); // góc riêng thì chữ nằm giữa đường
    near(dimGeo(dim(run(...vars({}), 'DIMLINEAR|0,0|0,4|V|A|30|T|abcd|-10,2'))).at, -7.81, 9, 0.05);
  });
  it('DIMTMOVE = 1: đường dẫn tới chữ khi chữ cách đường quá cỡ chữ cộng khe', () => {
    const at = (q: string, ...l: string[]) => dim(edit(run(...vars({ DIMTMOVE: 1 }), ...(l.length ? l : ['DIMLINEAR|0,0|40,0|H|20,10'])), 'DIMTEDIT', q));
    near(dimGeo(at('20,13')).at, 20, 14.875); expect(has(at('20,13'), [20, 10], [19.375, 13])).toBe(false); expect(has(at('20,13.5'), [20, 10], [19.375, 13.5])).toBe(true);
    const g = at('25.456,25.456', 'DIMANGULAR||0,0|40,0|0,40|15.5563,15.5563'); near(dimGeo(g).at, 25.456, 25.456); expect(dimGeo(g).text.rot).toBe(0); expect(ends(g).length).toBe(2);
  });
  it('điểm đo sát đường kích thước vẫn có phần nhô của đường gióng', () => {
    const e = dimGeo(dim(run(...vars({}), 'DIMLINEAR|0,0|40,10|H|20,10'))); expect(e.ne).toBe(2); near(e.segs[1][0], 40, 10.625); near(e.segs[1][1], 40, 11.25);
  });
});

describe('ATTDEF và CHANGE, đợt 14', () => {
  const T = 'ATTDEF||TAG1|Hoi|MD|';
  it('Enter ở vị trí chữ: đặt ngay dưới thuộc tính trước, cùng cách căn, cỡ, góc', () => {
    const d = run(T + 'J|MC|3,3|4|30', 'LINE|0,0|5,5|', 'ATTDEF||TAG2|Hoi|MD|'), t = last<TextS>(d); expect(t).toMatchObject({ tag: 'TAG2', s: 'MD', ha: 1, va: 2, h: 4 }); expect(t.rot).toBeCloseTo(30 * rad); near(t.p, 3 + 3.21, 3 - 5.56, 0.15);
    expect(textBox({ ...last<TextS>(run(T + 'J|F|3,3|30,3|2', 'ATTDEF||TAG2|Hoi|MD|')), s: 'TAG2' }).x1).toBeCloseTo(27); expect(last<TextS>(run('ATTDEF|M||TAG1|Hoi|a||3,3|H|3|J|MC|30,20', T + '9,9|2|0')).mt).toBeUndefined();
  });
  it('CHANGE khi bật vuông góc: đường thẳng thành ngang hoặc đứng', () => {
    const go = (q: string) => { const d = run('LINE|0,0|10,3|'), h = new Runner(d); h.register(COMMANDS); h.ortho = () => true; h.sel.add(1); h.start('CHANGE'); h.submit(q); return last<LineS>(d).b; }; near(go('20,8'), 20, 0); near(go('12,20'), 0, 20);
  });
});

describe('kéo giãn bán kính gập, hướng hai đầu SPLINE, CHAMFER đa tuyến kín, đợt 14', () => {
  const J = ['SETVAR|DIMTAD|1', 'CIRCLE|0,0|30', 'DIMJOGGED|30,0|-20,-10|20,0|10,5'], jog = (s: string, l = J) => { const e = dim(run(...l, s)); return { c: e.x!.jog!.c, j: e.x!.jog!.j, p2: e.p2 }; };
  it('dời tâm giả thì chỗ gập về giữa; dời đường tròn thì chỗ gập theo đầu mũi tên', () => {
    const a = jog('STRETCH|C|-25,-15|-15,15||0,0|5,4'); near(a.c, -15, -6); near(a.j, 7.5, -3); near(a.p2, 30, 0);
    const b = jog('STRETCH|C|28,-5|32,5||0,0|3,9'); near(b.c, -20, -10); near(b.j, 10.646, 0.631); near(b.p2, 28.943, 7.893);
    const c = jog('STRETCH|C|8,-8|15,-2||0,0|2,3'); near(c.c, -20, -10); near(c.j, 13.518, -5); near(c.p2, 30, 0);
  });
  it('SPLINE giữ hướng hai đầu khi lưu, khi sửa điểm và khi biến đổi', () => {
    const d = run('SPLINE|0,0|10,10|20,0|30,10||0,5|40,10'), e = d.list()[0] as Entity & { tan?: [Pt, Pt]; fit?: Pt[]; c: Pt[] }; expect(e.type).toBe('spline'); expect(e.tan).toBeTruthy();
    const b = readDxf(writeDxf(d)).doc.list()[0] as typeof e; expect(b.fit).toHaveLength(4); near(b.tan![0], e.tan![0].x, e.tan![0].y); near(b.tan![1], e.tan![1].x, e.tan![1].y);
    const r = transform(e, scaling({ x: 0, y: 0 }, 3)) as typeof e, m = moveGrip(r, 0, r.fit![0]) as typeof e; m.c.forEach((p, i) => near(p, r.c[i].x, r.c[i].y));
  });
});
