import { expect, it } from 'vitest';
import { readDxf } from '../src/core/dxf';
import { Entity, HatchS, InsertS, PolyS, hitDist, textCorners } from '../src/core/entities';
import { writeDxf } from '../src/core/dxf';
import { Doc } from '../src/core/doc';
import { pt } from '../src/core/geom';
import { explode, grips, moveGrip, rotation, scaling, stretch, transform } from '../src/core/ops';
import { LeadS, addTip, dropTip, landEnd, leadParts, mkLead, retext, sizeLead } from '../src/core/leader';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
const dxf = (ents: string, tables = '', blocks = '') => ['0,SECTION,2,TABLES', tables, '0,ENDSEC,0,SECTION,2,BLOCKS', blocks, '0,ENDSEC,0,SECTION,2,ENTITIES', ents, '0,ENDSEC,0,EOF'].filter(Boolean).join(',').split(',').join('\n');
const DS = '0,TABLE,2,DIMSTYLE,0,DIMSTYLE,2,A,40,2,41,3,0,ENDTAB', L = '0,LEADER,8,0,3,A,71,1,72,0,10,0,20,0,10,50,20,0,10,80,20,30';
const leads = (d: Doc) => d.list().filter(e => e.type === 'leader') as (Entity & LeadS)[];
const tipX = (e: Entity & LeadS) => Math.max(...(leadParts(e)[0] as HatchS).loops[0].map(v => v.x));
it('LEADER: cỡ mũi tên theo kiểu, ghi đè và không mũi tên', () => {
  const one = (s: string) => leads(readDxf(dxf(s, DS)).doc)[0], r = readDxf(dxf(L, DS)); expect(r.skipped).toEqual({}); expect(r.converted).toEqual({}); expect(r.doc.list()).toHaveLength(1);
  const e = leads(r.doc)[0]; expect(e).toMatchObject({ old: true, arms: [{ p: { x: 80, y: 30 }, lines: [[{ x: 0, y: 0 }, { x: 50, y: 0 }]] }] }); expect(tipX(e)).toBeCloseTo(6); expect(leadParts(e).map(s => s.type)).toEqual(['hatch', 'poly']);
  expect(tipX(one(L + ',1001,ACAD,1000,DSTYLE,1002,{,1070,41,1040,5,1002,}'))).toBeCloseTo(10);
  expect(leadParts(one(L.replace('71,1', '71,0'))).map(s => s.type)).toEqual(['poly']); expect(leadParts(one(L.replace('72,0', '72,1'))).map(s => s.type)).toEqual(['hatch', 'spline']);
});
it('LEADER ghép chữ đi kèm khi cùng layer, khác layer thì báo', () => {
  const mt = (l: string) => `,340,AB,0,MTEXT,5,AB,8,${l},10,82,20,31,40,2,71,1,1,Ghi chú`, a = readDxf(dxf(L + mt('0'), DS)); expect(a.doc.list()).toHaveLength(1); expect(leads(a.doc)[0].text).toMatchObject({ s: 'Ghi chú', p: { x: 82, y: 31 } });
  const b = readDxf(dxf(L + mt('KHAC'), DS)); expect(b.doc.list().map(e => e.type)).toEqual(['leader', 'text']); expect(Object.values(b.converted)).toEqual([1]);
});
it('MULTILEADER: hai nét, đoạn ngang và chữ', () => {
  const ln = (x: number) => `304,LEADER_LINE{,10,${x},20,-50,91,0,305,}`;
  const e = leads(readDxf(dxf(`0,MULTILEADER,8,0,300,CONTEXT_DATA{,40,1,10,0,20,0,41,5,140,4,290,1,304,Bu lông\\PM16,12,20,22,3,13,1,23,0,171,1,302,LEADER{,290,1,291,1,10,10,20,0,11,1,21,0,40,8,${ln(-30)},${ln(-60)},303,},301,},170,1,342,0`)).doc)[0], ps = leadParts(e);
  expect(ps.map(s => s.type)).toEqual(['hatch', 'poly', 'hatch', 'poly', 'text']); expect((ps[1] as PolyS).v.map(v => [v.x, v.y])).toEqual([[-30, -50], [10, 0], [18, 0]]); expect((ps[3] as PolyS).v[0].x).toBe(-60); expect(e.text).toMatchObject({ s: 'Bu lông\nM16', h: 5, p: { x: 20, y: 3 }, ha: 0, va: 3 });
});
const lead = (x = 0) => mkLead([pt(x, 0), pt(x + 30, 30)], 5, { s: 'M16' });
it('ghi rồi đọc lại DXF giữ nguyên mọi loại đường dẫn', () => {
  const d = new Doc(), all: LeadS[] = [lead(), addTip(addTip(lead(100), pt(110, -20)), pt(300, 0)), { ...lead(400), tip: '_DOT' }, { ...lead(500), tip: '_NONE', curved: true }, mkLead([pt(0, 100), pt(-30, 130)], 5, { s: 'Trái {a}\\\nhai' }), mkLead([pt(0, 200), pt(30, 230)], 4), { ...mkLead([pt(200, 200), pt(230, 230), pt(260, 230)], 4), old: true, tip: '_DOTSMALL' }];
  for (const e of all) d.add(e);
  const s = writeDxf(d), a = readDxf(s), b = readDxf(writeDxf(a.doc)); expect(s).toContain('AC1024');
  for (const r of [a, b]) { expect([r.skipped, r.converted]).toEqual([{}, {}]); leads(r.doc).forEach((e, i) => { const w = all[i]; expect(e.arms).toHaveLength(w.arms.length); expect([e.tip, e.curved, e.old, e.z, e.text?.s, e.text?.ha]).toEqual([w.tip, w.curved, w.old, w.z, w.text?.s, w.text?.ha]); e.arms.forEach((m, k) => { expect(m.p.x).toBeCloseTo(w.arms[k].p.x, 6); expect(m.land).toBeCloseTo(w.arms[k].land, 6); expect(m.lines).toEqual(w.arms[k].lines); }); if (w.text) { expect(e.text!.p.x).toBeCloseTo(w.text.p.x, 6); expect(e.text!.p.y).toBeCloseTo(w.text.p.y, 6); } }); expect(leads(r.doc)).toHaveLength(all.length); }
  const plain = new Doc(); plain.add(mkLead([pt(0, 0), pt(9, 9)], 1).arms.length ? { type: 'point', p: pt(0, 0) } : lead()); expect(writeDxf(plain)).toContain('AC1018');
});
it('kéo chữ thì mũi tên đứng yên; sang phía kia thì đoạn ngang đổi bên', () => {
  const e = lead(), n = grips(e).length - 1, t = e.text!.p, a = moveGrip(e, n, pt(t.x + 10, t.y + 5)) as LeadS; expect(a.arms[0]).toMatchObject({ p: { x: 40, y: 35 }, u: { x: 1 }, lines: [[{ x: 0, y: 0 }]] });
  const b = moveGrip(e, n, pt(t.x - 120, t.y)) as LeadS, x1 = Math.max(...textCorners(b.text!).map(p => p.x)); expect(b.arms[0].u.x).toBe(-1); expect(landEnd(b.arms[0]).x - x1).toBeCloseTo(2.5); expect(b.arms[0].lines[0][0]).toEqual(pt(0, 0));
  expect((moveGrip(e, 0, pt(7, 8)) as LeadS).arms[0]).toMatchObject({ p: { x: 30, y: 30 }, lines: [[{ x: 7, y: 8 }]] });
  const s = stretch(e, { x0: 20, y0: 20, x1: 90, y1: 90 }, pt(5, 0)) as LeadS; expect(s.arms[0].p.x).toBe(35); expect(s.text!.p.x).toBeCloseTo(t.x + 5); expect(s.arms[0].lines[0][0].x).toBe(0);
});
it('xoay, đổi cỡ, sửa chữ, phân rã', () => {
  const e = lead(), r = transform(e, rotation(pt(0, 0), Math.PI / 2)) as LeadS; expect(r.arms[0].u.y).toBeCloseTo(1); expect(r.arms[0].land).toBeCloseTo(10); expect(r.text!.rot).toBeCloseTo(Math.PI / 2);
  const z = sizeLead(e, 10); expect(z).toMatchObject({ z: 10, text: { h: 10 } }); expect(z.arms[0].p).toEqual(e.arms[0].p); expect(z.arms[0].land).toBe(20); expect(z.text!.p.x - landEnd(z.arms[0]).x).toBeCloseTo(5);
  expect(explode(e)!.map(s => s.type)).toEqual(['hatch', 'poly', 'text']); expect(hitDist(e, pt(15, 15))).toBeCloseTo(0);
  const two = addTip(e, pt(200, 0)), long = retext(two, { ...two.text!, s: 'M16 x 120 mạ kẽm' }); expect(two.arms.map(a => a.u.x)).toEqual([1, -1]); expect(long.arms[0].p).toEqual(two.arms[0].p); expect(long.arms[1].p.x).toBeGreaterThan(two.arms[1].p.x); expect(dropTip(two, pt(190, 5))!.arms).toHaveLength(1); expect(dropTip(e, pt(0, 0))).toBeNull();
});
it('lệnh LE, MLD, MLE, MLA, ED, FIND', () => {
  const h = new Runner(new Doc()), errs: string[] = []; h.register(COMMANDS); h.log = (s, e) => { if (e) errs.push(s); };
  const go = (...s: string[]) => { for (const x of s) h.submit(x); return leads(h.doc); };
  expect(go('LE', '0,0', '10,10', '20,10', '', 'Lỗ\\P2x')).toHaveLength(1); expect(leads(h.doc)[0].text!.s).toBe('Lỗ\n2x'); expect(leads(h.doc)[0].arms[0].lines[0]).toHaveLength(2);
  expect(go('MLD', '0,50', '20,70', 'M16')).toHaveLength(2); expect(go('MLD', 'L', '30,130', '0,100', 'M20')[2].arms[0]).toMatchObject({ p: { x: 30, y: 130 }, lines: [[{ x: 0, y: 100 }]] });
  h.doc.undo(); expect(leads(h.doc)).toHaveLength(2); h.doc.redo();
  const [, b, c] = leads(h.doc); h.sel = new Set([b.id]); go('MLE', '5,40', '');  expect((h.doc.get(b.id) as unknown as LeadS).arms[0].lines).toHaveLength(2);
  h.sel = new Set([b.id, c.id]); go('MLA'); h.pick(b.id, pt(20, 70)); h.submit('20,200'); expect((h.doc.get(c.id) as unknown as LeadS).arms[0]).toMatchObject({ p: { x: 20 }, lines: [[{ x: 0, y: 100 }]] });
  h.sel = new Set([b.id]); go('ED', 'M24'); expect((h.doc.get(b.id) as unknown as LeadS).text!.s).toBe('M24'); h.sel.clear(); go('FIND', 'M24', 'M30'); expect((h.doc.get(b.id) as unknown as LeadS).text!.s).toBe('M30'); expect(errs).toEqual([]);
});
it('ACAD_TABLE thành khối đặt đúng chỗ', () => {
  const e = readDxf(dxf('0,ACAD_TABLE,8,0,2,*T1,10,100,20,50,11,1,21,0', '', '0,BLOCK,2,*T1,70,1,10,0,20,0,0,LINE,8,0,10,0,20,0,11,30,21,0,0,ENDBLK')).doc.list()[0] as unknown as InsertS;
  expect(e).toMatchObject({ type: 'insert', p: { x: 100, y: 50 }, rot: 0 }); expect(e.def).toMatchObject({ name: 'BANG_ACAD_1' }); expect(e.def.ents).toHaveLength(1);
});
it('LEADER: màu và bề dày nét theo DIMCLRD, DIMLWD; cỡ mũi tên không đổi khi SCALE', () => {
  const ov = ',1001,ACAD,1000,DSTYLE,1002,{,1070,176,1070,1,1070,371,1070,35,1002,}', e = leads(readDxf(dxf(L + ov, DS)).doc)[0]; expect([e.color, e.lw]).toEqual([1, 35]);
  expect(leads(readDxf(dxf(L.replace('8,0,', '8,0,62,3,'), DS)).doc)[0].color).toBe(3); expect(transform(e, scaling({ x: 0, y: 0 }, 3))).toMatchObject({ z: e.z, arms: [{ p: { x: 240, y: 90 } }] });
});
