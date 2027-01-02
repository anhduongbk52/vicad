import { describe, expect, it } from 'vitest';
import { readDxf, writeDxf } from '../src/core/dxf';
import { compose, rotation, scaling, stretch, transform, translate } from '../src/core/ops';
import { COMMANDS } from '../src/core/commands';
import { Runner } from '../src/core/runner';
import { Scr } from '../src/core/scr';
import type { Entity } from '../src/core/entities';
const file = (...ents: (string | number)[]) => [0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1032', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES', ...ents, 0, 'ENDSEC', 0, 'EOF'].join('\n');
const src = (to = '2A') => file(0, 'LINE', 5, '20', 8, '0', 10, 1, 20, 100, 11, 11, 21, 100, 1001, 'MYAPP', 1000, 'a', 1010, 1, 1020, 2, 1030, 0, 1011, 3, 1021, 100, 1031, 0, 1012, 4, 1022, 1, 1032, 0, 1013, 1, 1023, 0, 1033, 0, 1040, 7, 1041, 8, 1042, 9, 1005, to, 0, 'CIRCLE', 5, '2A', 8, '0', 10, 50, 20, 50, 40, 3);
/** XDATA của nét đầu và handle của đường tròn trong file ghi ra. */
const out = (d: ReturnType<typeof readDxf>['doc']) => {
  const t = writeDxf(d).split(/\r?\n/), i = t.indexOf('MYAPP', t.indexOf('ENTITIES')), x: Record<string, (number | string)[]> = {}; let j = i + 1; for (; +t[j].trim() >= 1000; j += 2) { const c = t[j].trim(); (x[c] ??= []).push(+c === 1005 ? t[j + 1].trim() : Math.round(parseFloat(t[j + 1]) * 1e6) / 1e6); }
  const k = t.lastIndexOf('CIRCLE'); return { x: (c: number) => [x[c]?.[0], x[c + 10]?.[0]], one: (c: number) => x[c]?.[0], tron: t[t.indexOf('  5', k) + 1 || t.findIndex((v, n) => n > k && v.trim() === '5') + 1]?.trim() };
};
describe('XDATA của phần mềm khác đi theo hình', () => {
  const edit = (f: (e: Entity) => unknown) => { const r = readDxf(src()); expect(r.converted).toEqual({}); const d = r.doc, e = d.list()[0]; d.replace(e.id, f(e) as Entity); return out(d); };
  it('dời, xoay, co giãn, lật như AutoCAD; 1010 giữ nguyên', () => {
    const a = edit(e => transform(e, translate({ x: 5, y: 7 }))); expect([a.x(1010), a.x(1011), a.x(1012), a.x(1013), a.one(1041)]).toEqual([[1, 2], [8, 107], [4, 1], [1, 0], 8]);
    const b = edit(e => transform(e, rotation({ x: 0, y: 0 }, Math.PI / 2))); expect([b.x(1011), b.x(1012), b.x(1013)]).toEqual([[-100, 3], [-1, 4], [0, 1]]);
    const c = edit(e => transform(e, scaling({ x: 0, y: 0 }, 2))); expect([c.x(1011), c.x(1012), c.x(1013), c.one(1040), c.one(1041), c.one(1042)]).toEqual([[6, 200], [8, 2], [1, 0], 7, 16, 18]);
    const m = edit(e => transform(e, compose(translate({ x: 0, y: 0 }), scaling({ x: 0, y: 0 }, -1, 1)))); expect([m.x(1011), m.x(1012)]).toEqual([[-3, 100], [-4, 1]]);
  });
  it('kéo giãn: điểm đi theo đầu gần nó', () => {
    expect(edit(e => stretch(e, { x0: 9, y0: 99, x1: 12, y1: 101 }, { x: 5, y: 7 })).x(1011)).toEqual([3, 100]); expect(edit(e => stretch(e, { x0: 0, y0: 99, x1: 4, y1: 101 }, { x: 5, y: 7 })).x(1011)).toEqual([8, 107]);
  });
  it('qua lệnh: COPY, MIRROR, ROTATE, lùi lệnh', () => {
    const go = (...ls: string[]) => { const d = readDxf(src()).doc, h = new Runner(d); h.register(COMMANDS); h.view.box = () => ({ x0: -200, y0: -200, x1: 200, y1: 200 }); for (const l of ls) { const s = new Scr(h, l.split('|').join('\n') + '\n'); s.begin(); while (s.step().at !== 'end'); } return { d, e: d.list().filter(e => e.type === 'line') }; };
    const at = (e: Entity) => [1011, 1021, 1012, 1022].map(c => Math.round(+e.xd!.find(p => p[0] === c)![1] * 1e6) / 1e6);
    const c = go('COPY|5,100||0,0|5,7|'); expect(c.e.map(at)).toEqual([[3, 100, 4, 1], [8, 107, 4, 1]]); const o = out(c.d); expect(o.one(1005)).toBe(o.tron);
    expect(at(go('MIRROR|5,100||0,0|0,1|Y').e[0])).toEqual([-3, 100, -4, 1]); expect(at(go('ROTATE|5,100||0,0|90').e[0])).toEqual([-100, 3, -1, 4]); expect(at(go('STRETCH|C|-1,99|4,101||0,0|5,7').e[0])).toEqual([8, 107, 4, 1]);
    const u = go('MOVE|5,100||0,0|5,7'); u.d.undo(); expect(at(u.d.list()[0])).toEqual([3, 100, 4, 1]);
  });
  it('1005 trỏ đúng handle mới, đối tượng đã xóa thì về 0, trỏ ra ngoài thì báo', () => {
    const o = edit(e => e); expect(o.tron).toMatch(/^[0-9A-F]+$/); expect(o.one(1005)).toBe(o.tron);
    const d = readDxf(src()).doc; d.remove(d.list()[1].id); expect(out(d).one(1005)).toBe('0');
    const r = readDxf(src('FF')); expect(Object.values(r.converted)).toEqual([1]); expect(writeDxf(r.doc)).not.toContain('\r\n1005\r\n');
    const again = readDxf(writeDxf(readDxf(src()).doc)); expect(again.converted).toEqual({}); const z = out(again.doc); expect(z.one(1005)).toBe(z.tron);
  });
});

it('file đời cũ giấu khối động dưới *U…: lấy lại tên thật, không trùng tên khối khác', () => {
  const f = (other: string) => [0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'BLOCK_RECORD', 0, 'BLOCK_RECORD', 5, '30', 2, '*U17', 1001, 'AcDbDynamicBlockTrueName', 1000, 'CUA', 0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'BLOCKS',
    ...['*U17', other].flatMap(n => [0, 'BLOCK', 2, n, 70, 0, 10, 0, 20, 0, 0, 'LINE', 8, '0', 10, 0, 20, 0, 11, 9, 21, 0, 0, 'ENDBLK']), 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES', 0, 'INSERT', 8, '0', 2, '*U17', 10, 0, 20, 0, 0, 'ENDSEC', 0, 'EOF'].join('\n');
  const name = (o: string) => (readDxf(f(o)).doc.list()[0] as unknown as { def: { name: string } }).def.name; expect(name('KHAC')).toBe('CUA'); expect(name('cua')).toBe('*U17');
});
