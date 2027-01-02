/** Đọc và ghi DXF (ghi định dạng AutoCAD 2004, AC1018; có MULTILEADER, bảng hoặc trường thì 2010, AC1024; có khung chữ hoặc khối động thì 2018, AC1032, vì dữ liệu giữ nguyên có thể lấy từ bản đó). */
import type { NamedView } from './views';
import { HoldIn, HoldOut, SECTION } from './viewkeep';
import { TileSet, fits, oneTile, plainRec, recOf as tileRec, tileOf } from './tiles';
import { ImgDef, UNIT, boxy, imgKey } from './image';
import { locale, tr } from './lang';
import { evenWidth, wid } from './width';
import { same, intersect, Pt, TAU, add, ang, cross, dist, mul, norm, polar, pt, sub, sweep, boxOf, dot, unit, mid } from './geom';
import { angLines, dimArc, dimValue, AttS, Color, Cut, DimS, Entity, Grad, HatchS, InsertS, Props, Shape, TextBg, TextS, Vtx, arcShape, bbox, textBox, xline, dimGeo, line, rays, poly, readable } from './entities';
import { bezOf, fitSpline, mkSpline } from './spline';
import { XD, aimed, aims, atHome, xdOut, xdXf } from './xdata';
import { arced } from './bool';
import { type DwgProps, STD } from './dwgprops';
import { codeOf, coded, fldOut, frameOut, pct, readRich, real, richOut, uchar } from './mtext';
import { STANDARD, Styled, TextStyle } from './style';
import { BlockDef, Xref, blank, expand, inner, insertMat } from './blocks';
import { keyhole } from './xclip';
import { packX, readX } from './dimx';
import { packArr, readArr } from './array';
import { ATAG, BTAG, ETAG, GRAPH, isH, type Keep, KeepIn, NET, KeepOut, stampOf, up, xdataOf } from './dynkeep';
import { ML_STD, type MlStyle, mlStyle as mlNow } from './mline';
import { isStb } from './ctb';
import { Ref, depOf, isDep, refPath, stem } from './refs';
import { Layout, ViewportS, mkLayout, paperName, rawCtb, withCtb } from './vport';
import { Arm, LeadS, NO_TIP, landEnd } from './leader';
import { oleCodes, readOle } from './ole';
import { tolDef } from './tol';
import { HatchLine, PATTERNS, boundOf, gradExact, loopFlags, mkHatch } from './hatch';
import { narrow, seedsOf } from './bond';
import { IMAGE_CLASSES, WIPE_CLASSES } from './dxftab';
import { Doc, Layer, LayerState, mkLayer, nearLw, printable, LTYPES } from './doc';
import { ACAD, CHILD, DimKind, DimOver, DimStyle, METRIC, VARS, decOf, parentName, textH, tipName, famOf } from './dimstyle';
import { ARC_SIGN, arcSpan, dimCode, seat, seated, sling, slingAt, styleOf, tipShape } from './dimgeo';
import * as O from './ops';
import { type Lift, type V3, axes, flatOf, solidDef, toPlane, toWorld, withLift, xf3 } from './lift';
import { nearestAci } from './color';
import { isLocal, local, rawNow, refsIn } from './field';
import { Cell, TAB, Tab, cellTexts, covers, dimTxt, fieldsOf, isTab, reRef, scaleTab, stdStyle, tabDef, wrap } from './table';
import { type AssocOut, type Assoc, pinsOf, readAssoc, usedBy, writeAssoc } from './dxfassoc';
import { type DimE } from './dimbond';
import { CLASSES, Extras, TabOut, linkRefs, plainTab } from './dxftab';

type Pair = [number, string];
interface Rec { type: string; c: Pair[]; sub: Rec[]; /** Phần sau "Embedded Object". */ tail?: Pair[] }
const R = 180 / Math.PI;
const MAX = 500000;

/** Kiểu giá trị của mã nhóm trong DXF nhị phân. */
export function kindOf(c: number): 's' | 'd' | 'h' | 'i' | 'l' | 'b' | 'x' {
  if ((c >= 310 && c < 320) || c === 1004) return 'x';
  if ((c >= 10 && c < 60) || (c >= 110 && c < 150) || (c >= 210 && c < 240) || (c >= 460 && c < 470) || (c >= 1010 && c < 1060)) return 'd';
  if ((c >= 60 && c < 80) || (c >= 170 && c < 180) || (c >= 270 && c < 290) || (c >= 370 && c < 390) || (c >= 400 && c < 410) || (c >= 1060 && c < 1071)) return 'h';
  if ((c >= 90 && c < 100) || (c >= 420 && c < 430) || (c >= 440 && c < 460) || c === 1071) return 'i';
  return c >= 160 && c < 170 ? 'l' : c >= 290 && c < 300 ? 'b' : 's';
}
export const isBinary = (buf: ArrayBuffer) => new TextDecoder('latin1').decode(buf.slice(0, 18)) === 'AutoCAD Binary DXF';
/** Bảng mã chữ của DXF trước 2007 theo $DWGCODEPAGE; tên lạ thì coi như chữ Tây Âu. */
const CJK: Record<string, string> = { 932: 'shift_jis', 936: 'gbk', gb2312: 'gbk', 949: 'euc-kr', ksc5601: 'euc-kr', 950: 'big5', big5: 'big5' };
const codePage = (s = ''): string => { const n = s.trim().toLowerCase().replace(/^ansi_/, ''); return CJK[n] ?? (/^(125[0-8]|874)$/.test(n) ? `windows-${n}` : 'windows-1252'); };
/** Chuyển DXF nhị phân sang dạng chữ để dùng chung một bộ đọc. */
function decodeBinary(buf: ArrayBuffer, soft: boolean): string {
  const u = new Uint8Array(buf), d = new DataView(buf), out: string[] = [];
  const wide = u[23] === 0; // R13 trở đi dùng mã nhóm 2 byte, R12 dùng 1 byte
  let i = 22, dec = new TextDecoder('windows-1252'), name = '';
  try {
    while (i < u.length) {
      let c = wide ? d.getUint16(i, true) : u[i];
      i += wide ? 2 : 1;
      if (!wide && c === 255) { c = d.getUint16(i, true); i += 2; }
      let v: string;
      switch (kindOf(c)) {
        case 'd': v = String(d.getFloat64(i, true)); i += 8; break;
        case 'h': v = String(d.getInt16(i, true)); i += 2; break;
        case 'i': v = String(d.getInt32(i, true)); i += 4; break;
        case 'l': v = String(d.getBigInt64(i, true)); i += 8; break;
        case 'b': v = String(d.getUint8(i)); i += 1; break;
        case 'x': i += 1 + d.getUint8(i); v = ''; break; // ảnh xem trước, dữ liệu riêng: không dùng tới
        default: {
          const e = u.indexOf(0, i);
          if (e < 0) throw new RangeError();
          v = dec.decode(u.subarray(i, e)).replace(/[\r\n]+/g, ' '); i = e + 1;
          if (name === '$ACADVER' && c === 1 && v >= 'AC1021') dec = new TextDecoder('utf-8');
          else if (name === '$DWGCODEPAGE' && c === 3 && dec.encoding !== 'utf-8') dec = new TextDecoder(codePage(v));
          name = c === 9 ? v : '';
        }
      }
      out.push(String(c), v);
      if (c === 0 && v === 'EOF') break;
    }
  } catch (e) {
    if (soft && out.length > 20) return out.join('\n') + '\n';
    if (e instanceof RangeError) throw new Error(tr('File DXF nhị phân bị cụt hoặc hỏng.'));
    throw e;
  }
  return out.join('\n') + '\n';
}

/** soft: file nhị phân bị cụt thì trả về phần đọc được. */
export function decodeDxf(buf: ArrayBuffer, soft = false): string {
  const head = new TextDecoder('latin1').decode(buf.slice(0, 20000));
  if (isBinary(buf)) return decodeBinary(buf, soft);
  const ver = /\$ACADVER\s+1\s+(AC\d+)/.exec(head)?.[1] ?? '', cp = /\$DWGCODEPAGE\s+3\s+(\S+)/i.exec(head)?.[1];
  let enc = 'utf-8';
  if (ver && ver < 'AC1021') enc = codePage(cp);
  if (enc !== 'utf-8') { try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { /* không phải UTF-8, dùng bảng mã khai báo */ } }
  return new TextDecoder(enc).decode(buf);
}

/** Dấu mũ trong DXF: "^ " là chính dấu ^, ^I ^J ^M là tab, xuống dòng. Dấu ^ đứng trước ký tự khác thì để nguyên, vì có phần mềm không ghi theo quy ước này. */
const caret = (s: string) => (s.includes('^') ? s.replace(/\^([IJM ])/g, (_, c) => ({ I: '\t', J: '\n', M: '', ' ': '^' })[c as string]!) : s);
/** Dấu chú thích theo tỷ lệ của AutoCAD: số thứ hai khác 0 là đang bật. */
const annotative = (c: readonly Pair[]) => xdataOf(c, 'AcadAnnotative').filter(p => p[0] === 1070)[1]?.[1].trim() === '1';
const ANNO = [1001, 'AcadAnnotative', 1000, 'AnnotativeData', 1002, '{', 1070, 1, 1070, 1, 1002, '}'];
/** XDATA mà HeronCAD tự đọc và dựng lại; của phần mềm khác thì giữ nguyên. */
const OWN_XD = /^(ACAD|ACAD_.*|HERONCAD|VICAD|AcadAnnotative|AcDbBlock.*|AcDbDynamic.*|GradientColor.*)$/i;
/** Mục trong từ điển mở rộng mà HeronCAD hiểu, hoặc AutoCAD tự dựng lại được. */
const OWN_KEY = /^(ACAD_|ACDB|ADSK_|HERONCAD)/i;
/** Các mã cao độ của kích thước, theo thứ tự trong Lift.zs. */
const DIM_Z = [30, 31, 33, 34, 35, 36];
const FLAT = new Set(['LINE', 'CIRCLE', 'ARC', 'POINT', 'TEXT', 'MTEXT', 'INSERT', 'LWPOLYLINE', 'POLYLINE', 'HATCH', 'ELLIPSE', 'SPLINE', 'SOLID', 'TRACE', 'ATTDEF']);
const uni = (s: string) => uchar(caret(s));
/** Bỏ mã định dạng của MTEXT, chỉ giữ nội dung. */
export const plainMtext = (s: string): string => plainText(caret(s));
/** Như trên, với chuỗi đã đổi dấu mũ (đã qua uni). */
function plainText(s: string): string {
  s = real(s); let o = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '{' || ch === '}') continue;
    if (ch !== '\\') { o += ch; continue; }
    const n = s[++i];
    if (n === 'P' || n === 'X') o += '\n';
    else if (n === '~') o += ' ';
    else if (n === '\\' || n === '{' || n === '}') o += n;
    else if (n === 'U' && /^\+[0-9a-f]{4}/i.test(s.slice(i + 1))) { o += String.fromCharCode(parseInt(s.slice(i + 2, i + 6), 16)); i += 5; }
    else if (n === 'S') { const e = s.indexOf(';', i), t = s.slice(i + 1, e < 0 ? undefined : e); o += t.replace(/^[\^#]|[\^#]$/, '').replace(/[\^#]/, '/'); i = e < 0 ? s.length : e; }
    else if (n && 'ACcfFHQTWp'.includes(n)) { const e = s.indexOf(';', i); i = e < 0 ? s.length : e; }
  }
  return pct(o);
}

/** Phần chuyển màu của HATCH; mỗi mã 463 mở đầu một màu. */
function gradOf(c: Pair[]): Grad {
  const at = c.findIndex(p => p[0] === 450), l = c.slice(at), n = (k: number, d = 0) => { const v = parseFloat(l.find(p => p[0] === k)?.[1] ?? ''); return Number.isFinite(v) ? v : d; }, cols: Grad['cols'] = [];
  for (const [k, t] of l) { const v = parseFloat(t); if (!Number.isFinite(v)) continue; if (k === 463) cols.push({ v }); else if (k === 63 && cols.length) cols[cols.length - 1].aci = v; else if (k === 421 && cols.length) cols[cols.length - 1].rgb = v & 0xffffff; }
  return { name: (l.find(p => p[0] === 470)?.[1].trim() || 'LINEAR').toUpperCase(), ang: norm(n(460)), shift: n(461), ...(n(452) === 1 && { one: true as const }), tint: n(462), cols };
}
/** Hình của bảng xoay quanh điểm gốc. */
const turned = (d: BlockDef, a: number): BlockDef => (Math.abs(Math.sin(a / 2)) < 1e-9 ? d : { ...d, ents: d.ents.map(e => ({ ...O.transform(e, O.rotation(d.base, a)), id: e.id, layer: e.layer }) as Entity) });
/** Mọi số trong hình đều hữu hạn. */
export function finite(o: object): boolean {
  if (Array.isArray(o)) { for (const v of o) if (typeof v === 'number' ? !Number.isFinite(v) : v && typeof v === 'object' && !finite(v)) return false; return true; }
  for (const k in o) { const v = (o as Record<string, unknown>)[k]; if (typeof v === 'number' ? !Number.isFinite(v) : k !== 'def' && v && typeof v === 'object' && !finite(v)) return false; }
  return true;
}

export interface ImportResult { doc: Doc; skipped: Record<string, number>; converted: Record<string, number> }

/** Vị trí từng cặp mã nhóm và giá trị trong file. */
function lines(text: string) {
  let cap = Math.max(1024, text.length >> 4), n = 0, code = new Int32Array(cap), from = new Int32Array(cap), to = new Int32Array(cap);
  const L = text.length;
  const next = (i: number) => { while (i < L) { const c = text.charCodeAt(i); if (c === 10 || c === 13) break; i++; } return i; };
  const skip = (i: number) => (text.charCodeAt(i) === 13 && text.charCodeAt(i + 1) === 10 ? i + 2 : i + 1);
  /** Mã nhóm viết bằng chữ số thường; dạng khác trả NaN để parseInt xử lý. */
  const digits = (i: number, e: number) => { while (i < e && text.charCodeAt(i) === 32) i++; if (i === e || e - i > 6) return NaN; let v = 0; for (; i < e; i++) { const c = text.charCodeAt(i) - 48; if (c < 0 || c > 9) return NaN; v = v * 10 + c; } return v; };
  for (let i = 0; i < L;) {
    const e = next(i);
    if (e >= L) { if (Number.isNaN(parseInt(text.slice(i, e), 10)) && text.slice(i, e).trim()) throw new Error(tr`File DXF hỏng tại dòng ${2 * n + 1}.`); break; }
    const a = skip(e), z = next(a), q = digits(i, e), v = Number.isNaN(q) ? parseInt(text.slice(i, e), 10) : q;
    if (Number.isNaN(v)) { if (!text.slice(i, e).trim() && !text.slice(a).trim()) break; throw new Error(tr`File DXF hỏng tại dòng ${2 * n + 1}.`); }
    if (n === cap) { cap *= 2; const grow = (o: Int32Array) => { const x = new Int32Array(cap); x.set(o); return x as typeof code; }; code = grow(code); from = grow(from); to = grow(to); }
    code[n] = v; from[n] = a; to[n++] = z;
    i = z < L ? skip(z) : L;
  }
  return { n, code, from, to };
}
/** Bản ghi trỏ vào file gốc. Dừng trước "Embedded Object": phần đó dùng lại các mã 10, 11... với nghĩa khác. */
class Span implements Rec {
  sub: Rec[] = [];
  constructor(public type: string, private text: string, private code: Int32Array, private from: Int32Array, private to: Int32Array, private a: number, private z: number) {
    for (let i = a; i < z; i++) if (code[i] === 101 && text.startsWith('Embedded', from[i])) { this.z = i; this.end = z; break; }
  }
  private end = 0;
  get tail(): Pair[] | undefined { if (!this.end) return undefined; const out: Pair[] = []; for (let i = this.z; i < this.end; i++) out.push([this.code[i], this.text.slice(this.from[i], this.to[i])]); return out; }
  first(c: number): string | undefined { for (let i = this.a; i < this.z; i++) if (this.code[i] === c) return this.text.slice(this.from[i], this.to[i]); return undefined; }
  has(c: number) { for (let i = this.a; i < this.z; i++) if (this.code[i] === c) return true; return false; }
  private all?: Pair[];
  /** Bỏ bản đã tách, khi đã dùng xong bản ghi. */
  drop() { this.all = undefined; this.sub.forEach(r => (r as Span).drop?.()); }
  get c(): Pair[] { if (this.all) return this.all; const out: Pair[] = (this.all = []); for (let i = this.a; i < this.z; i++) out.push([this.code[i], this.text.slice(this.from[i], this.to[i])]); return out; }
}

/** Xref đang tắt nạp: DXF không có chỗ ghi nên để trong dữ liệu mở rộng của bản ghi khối. */
const OFF = 'XREF_UNLOADED', EXT = 'DATAEXTRACTION';
/** soft: đối tượng nào dựng không được thì bỏ riêng nó và báo lại, không dừng cả file. */
export function readDxf(text: string, soft = false): ImportResult {
  const { n: total, code, from, to } = lines(text), at = (i: number) => text.slice(from[i], to[i]);
  const S = (r: Rec, c: number, d = '') => (r instanceof Span ? r.first(c) : r.c.find(p => p[0] === c)?.[1]) ?? d;
  const N = (r: Rec, c: number, d = 0) => { const v = parseFloat(S(r, c)); return Number.isFinite(v) ? v : d; };
  const has = (r: Rec, c: number) => (r instanceof Span ? r.has(c) : r.c.some(p => p[0] === c));
  const P = (r: Rec, c: number) => pt(N(r, c), N(r, c + 10));

  // Chia thành section -> bản ghi; nội dung bản ghi chỉ được tách ra khi cần để file lớn không ngốn bộ nhớ
  const secs: Record<string, Rec[]> = {}, header: Record<string, string> = {}, heads: [string, Pair[]][] = [], is = (i: number, t: string) => code[i] === 0 && at(i).trim() === t;
  let found = false;
  for (let i = 0; i < total; i++) {
    if (!is(i, 'SECTION')) continue;
    found = true;
    const name = i + 1 < total ? at(i + 1).trim() : '', recs: Rec[] = [];
    i += 2;
    let v = '', head = -1;
    const close = () => { if (head >= 0) recs.push(new Span(at(head).trim(), text, code, from, to, head + 1, i)); };
    for (; i < total; i++) {
      if (name === 'HEADER') { if (is(i, 'ENDSEC')) break; if (code[i] === 9) { v = at(i).trim(); heads.push([v, []]); } else { heads.at(-1)?.[1].push([code[i], at(i)]); header[v] ??= at(i).trim(); if (code[i] === 20) header[v + '/20'] ??= at(i).trim(); } }
      else if (code[i] === 0) { close(); head = -1; if (is(i, 'ENDSEC')) break; head = i; }
    }
    close();
    secs[name] = recs;
  }
  if (!found) throw new Error(tr('Đây không phải file DXF.'));
  const cutOff = !soft && !Array.from({ length: Math.min(4, total) }, (_, i) => total - 1 - i).some(i => is(i, 'EOF'));
  // POLYLINE/INSERT kèm các bản ghi con tới SEQEND
  const nest = (rs: Rec[]) => {
    const out: Rec[] = [];
    let par: Rec | null = null;
    for (const r of rs) {
      if (r.type === 'SEQEND') par = null;
      else if (par && (r.type === 'VERTEX' || r.type === 'ATTRIB')) par.sub.push(r);
      else { out.push(r); par = r.type === 'POLYLINE' || (r.type === 'INSERT' && N(r, 66)) ? r : null; }
    }
    return out;
  };

  const doc = new Doc(); doc.loading = true;
  const skipped: Record<string, number> = {}, converted: Record<string, number> = {};
  if (cutOff) converted[tr('File không có đoạn kết, có thể đã bị cụt: thử lệnh RECOVER')] = 1;
  let mute = false; // hình sinh sẵn của bảng: nội dung thật nằm ở ô, không báo gì
  const note = (m: Record<string, number>, k: string) => { if (!mute) m[k] = (m[k] ?? 0) + 1; };
  const styles = new Map<string, { h: number; dec: number; tx: string; lf?: number; k?: number; asz?: number; tip?: string }>(), blockAt = new Map<string, string>(), offs = new Set<string>(), texts = new Map<string, TextStyle>(), byHandle = new Map<string, TextStyle>(), dimRecs: [string, Rec][] = [], ltAt = new Map<string, string>();
  const colorOf = (r: Rec): Color | undefined => {
    if (has(r, 420)) return '#' + (N(r, 420) & 0xffffff).toString(16).padStart(6, '0');
    const c = Math.abs(N(r, 62, 256));
    return c === 256 ? undefined : c;
  };
  for (const r of secs.TABLES ?? []) {
    const name = uni(S(r, 2)).trim();
    if (r.type === 'LTYPE' && name) { ltAt.set(S(r, 5).trim().toUpperCase(), name);
      const k = name.toUpperCase();
      if (['BYLAYER', 'BYBLOCK', 'CONTINUOUS'].includes(k)) continue;
      doc.ltypes[k] = r.c.filter(p => p[0] === 49).map(p => parseFloat(p[1]) || 0);
    } else if (r.type === 'LAYER' && name) {
      const c = N(r, 62, 7), f = N(r, 70), l: Layer = { ...mkLayer(name, has(r, 420) ? colorOf(r)! : Math.abs(c) || 7, S(r, 6, 'CONTINUOUS').trim().toUpperCase()), lw: N(r, 370, -3), visible: c >= 0, ...(f & 1 && { frozen: true }), locked: !!(f & 4), ...(has(r, 290) && !N(r, 290) && { noPlot: true }) }, clear = parseInt(xdataOf(r.c, 'AcCmTransparency').find(p => p[0] === 1071)?.[1] ?? '', 10), x = r.c.findIndex(p => p[0] === 1001 && p[1].trim() === 'AcAecLayerStandard'), desc = x < 0 ? '' : uni(r.c.slice(x + 1).filter(p => p[0] === 1000)[1]?.[1] ?? '').trim();
      if (desc) l.desc = desc; if (clear) l.tra = clear;
      if (name === '0') doc.updateLayer('0', l); else doc.addLayer(l);
    } else if (r.type === 'DIMSTYLE') { if (name) dimRecs.push([name, r]); const k = N(r, 40, 1) || 1; styles.set(name.toUpperCase(), { h: N(r, 140, 2.5) * k, dec: N(r, 271, 2), tx: S(r, 340).trim(), lf: N(r, 144, 1), k, asz: N(r, 41, 2.5) * k, tip: S(r, 341).trim() }); }
    else if (r.type === 'BLOCK_RECORD') { blockAt.set(S(r, 5).trim().toUpperCase(), name.toUpperCase()); if (r.c.some(p => p[0] === 1000 && p[1].trim() === OFF)) offs.add(S(r, 2).trim().toUpperCase()); }
    else if (r.type === 'STYLE' && name && !(N(r, 70) & 1)) {
      const x = r.c.findIndex(p => p[0] === 1001 && p[1].trim() === 'ACAD'), own = x < 0 ? [] : r.c.slice(x + 1), end = own.findIndex(p => p[0] === 1001), xd = end < 0 ? own : own.slice(0, end);
      const fam = uni(xd.find(p => p[0] === 1000)?.[1] ?? '').trim(), fl = parseInt(xd.find(p => p[0] === 1071)?.[1] ?? '', 10);
      const t: TextStyle = { name, font: uni(S(r, 3)).trim(), big: uni(S(r, 4)).trim(), h: N(r, 40), wf: N(r, 41, 1) || 1, ob: N(r, 50), gen: N(r, 71), bits: N(r, 70) & 4, ...(fam && { family: fam, flags: fl || 0 }), ...(annotative(r.c) && { anno: true as const }) };
      if (!texts.has(name.toUpperCase())) { texts.set(name.toUpperCase(), t); byHandle.set(S(r, 5).trim().toUpperCase(), t); }
    }
  }
  if (texts.size) {
    doc.styles = [...texts.values()]; if (!texts.has('STANDARD')) doc.styles.unshift(STANDARD);
    doc.textStyle = texts.get(uni(header.$TEXTSTYLE ?? '').trim().toUpperCase()) ?? texts.get('STANDARD') ?? STANDARD;
  }
  // Kiểu kích thước đọc sau cùng vì trỏ tới kiểu chữ và khối mũi tên ở các bảng khác
  const tipBy = (s: string) => { const n = s.trim().toUpperCase(); return !n || n === '.' || n === '_CLOSEDFILLED' || n === '_CLOSED FILLED' ? '' : n; }, tipAt = (h: string) => tipBy(blockAt.get(h.trim().toUpperCase()) ?? '');
  const R12: Record<string, number> = { blk: 5, blk1: 6, blk2: 7 };
  const dimStyle = (name: string, r: Rec): DimStyle => {
    const s = { ...ACAD, name } as unknown as Record<string, unknown>, lt = [345, 346, 347].map(c => ltAt.get(S(r, c).trim().toUpperCase()) ?? 'ByBlock');
    if (lt.some(n => n.toUpperCase() !== 'BYBLOCK')) s.lt = lt; if (has(r, 50)) s.jog = N(r, 50);
    { const fill = N(r, 69), ink = r.c.filter(p => p[0] === 70)[1]?.[1], k: [number, string][] = [...(fill ? [[69, String(fill)] as [number, string], ...(ink ? [[70, ink.trim()] as [number, string]] : [])] : []), ...(N(r, 294) ? [[294, '1'] as [number, string]] : [])]; if (k.length) s.keep = k; if (annotative(r.c)) s.anno = true; }
    for (const v of VARS) {
      if (v.t === 'y') { const t = byHandle.get(S(r, 340).trim().toUpperCase()); if (t) s.st = t; continue; }
      if (v.t === 't') { s[v.k] = has(r, v.code) ? tipAt(S(r, v.code)) : R12[v.k] && has(r, R12[v.k]) ? tipBy(uni(S(r, R12[v.k]))) : ''; continue; }
      if (has(r, v.code)) s[v.k] = v.t === 's' ? uni(S(r, v.code)).trim() : N(r, v.code);
    }
    if (!((s.txt as number) > 0)) s.txt = ACAD.txt;
    return s as unknown as DimStyle;
  };
  if (dimRecs.length) {
    const list = new Map<string, DimStyle>(); for (const [n, r] of dimRecs) if (!/^HERONCAD_|^VICAD_/.test(n) && !list.has(n.toUpperCase())) list.set(n.toUpperCase(), dimStyle(n, r));
    if (!list.has('STANDARD')) list.set('STANDARD', { ...METRIC });
    doc.dimStyles = [...list.values()]; const cur = doc.findDim(uni(header.$DIMSTYLE ?? '').trim()); doc.dimStyle = cur?.name ?? 'Standard';
    if (cur) { // biến trong phần đầu khác kiểu hiện hành là giá trị người dùng đang đặt riêng
      const o: Record<string, unknown> = {};
      for (const v of VARS) { const t = header['$' + v.v]; if (t === undefined) continue; if (v.t === 'y') { const st = texts.get(uni(t).trim().toUpperCase()); if (st && st.name !== (cur.st?.name ?? 'Standard')) o.st = st; continue; } const x = v.t === 't' ? tipBy(uni(t)) : v.t === 's' ? uni(t).trim() : parseFloat(t), y = cur[v.k]; if (typeof x === 'number' ? Number.isFinite(x) && Math.abs(x - (y as number)) > 1e-6 : x !== y) o[v.k] = x; }
      doc.dimOver = o as DimOver;
    }
  }
  /** Giá trị đặt riêng của một kích thước, nằm trong dữ liệu mở rộng DSTYLE: cặp 1070 mã biến, giá trị. */
  const dimOver = (r: Rec): DimOver => {
    // Góc gập (50) ở đây là radian, trong bảng kiểu lại là độ; HeronCAD trước đây ghi độ, mà góc gập nhỏ nhất là 5 độ, lớn nhất là 90 độ
    const i = r.c.findIndex(p => p[0] === 1000 && p[1].trim() === 'DSTYLE'), o: Record<string, unknown> = {}; if (i < 0) return o;
    for (let j = i + 2; j + 1 < r.c.length && r.c[j][0] === 1070; j += 2) {
      const code = parseInt(r.c[j][1], 10), v = VARS.find(v => v.code === code), t = r.c[j + 1][1];
      if (code === 50) { const a = parseFloat(t); o.jog = a > 1.6 ? a : a * R; } else if (code >= 345 && code <= 347) { const n = ltAt.get(t.trim().toUpperCase()); if (n) { const l = (o.lt ??= ['', '', '']) as string[]; l[code - 345] = n; } } else if (code === 69 || code === 70 || code === 294) ((o.keep ??= []) as [number, string][]).push([code, t.trim()]);
      if (!v) continue;
      if (v.t === 'y') { const st = byHandle.get(t.trim().toUpperCase()); if (st) o.st = st; } else o[v.k] = v.t === 't' ? tipAt(t) : v.t === 's' ? uni(t).trim() : parseFloat(t);
    }
    return o as DimOver;
  };
  const textSt = (r: Rec) => texts.get(uni(S(r, 7, 'Standard')).trim().toUpperCase()) ?? texts.get('STANDARD');
  const look = (st: TextStyle | undefined, wf: number, ob: number, ff?: string): Styled => ({ ...(st && { st }), ...(Math.abs(wf - 1) > 1e-9 && wf > 0 && { wf }), ...(ob && { ob }), ...(ff && { ff }) });
  doc.setLtscale(parseFloat(header.$LTSCALE) || 1);
  readHead(doc, heads);
  if (header.$PSLTSCALE === '0') doc.setPslt(false);
  { const x = parseFloat(header.$INSBASE), y = parseFloat(header['$INSBASE/20']); if ((x || y) && Number.isFinite(x + y)) doc.setBase(pt(x, y)); const u = parseInt(header.$INSUNITS, 10); if (u >= 0 && u <= 24) doc.units = u; }

  /** Định nghĩa ảnh theo handle; tên nằm trong từ điển ảnh. */
  const imgDefs = new Map<string, ImgDef>();
  { const os = secs.OBJECTS ?? [], named = new Map<string, string>(); for (const r of os) if (r.type === 'DICTIONARY') { let n = ''; for (const [c, v] of r.c) if (c === 3) n = uni(v); else if (c === 350 || c === 360) named.set(v.trim().toUpperCase(), n); }
    for (const r of os) if (r.type === 'IMAGEDEF') { const h = S(r, 5).trim().toUpperCase(), path = uni(S(r, 1)).trim(); imgDefs.set(h, { name: named.get(h) || stem(path) || 'IMAGE', path, w: Math.round(N(r, 10, 1)) || 1, h: Math.round(N(r, 20, 1)) || 1, state: N(r, 280, 1) ? 'missing' : 'unloaded' }); } }
  const blocks = new Map<string, { name: string; base: Pt; bz?: number; recs: Rec[]; xref?: Xref; rec: string }>();
  // File đời 2000 đến 2007: AutoCAD giấu khối động dưới tên *U…, tên thật nằm trong dữ liệu mở rộng
  const trueName = new Map<string, string>(), taken = new Set((secs.BLOCKS ?? []).filter(r => r.type === 'BLOCK').map(r => uni(S(r, 2)).trim().toUpperCase()));
  for (const r of secs.TABLES ?? []) if (r.type === 'BLOCK_RECORD' && /^\*U\d*$/i.test(S(r, 2).trim())) { const i = r.c.findIndex(p => p[0] === 1001 && p[1].trim() === 'AcDbDynamicBlockTrueName'), n = i < 0 || r.c[i + 1]?.[0] !== 1000 ? '' : uni(r.c[i + 1][1]).trim(); if (n && !n.startsWith('*') && !taken.has(n.toUpperCase())) { taken.add(n.toUpperCase()); trueName.set(S(r, 2).trim().toUpperCase(), n); } }
  { let cur: Rec[] | null = null, b: Rec | null = null;
    for (const r of secs.BLOCKS ?? []) {
      if (r.type === 'BLOCK') { b = r; cur = []; }
      else if (r.type === 'ENDBLK') { if (b && cur) blocks.set(S(b, 2).trim().toUpperCase(), { name: trueName.get(S(b, 2).trim().toUpperCase()) ?? uni(S(b, 2)).trim(), base: P(b, 10), ...(N(b, 30) && { bz: N(b, 30) }), recs: nest(cur), ...(N(b, 70) & 4 && { xref: { path: uni(S(b, 1)).trim(), ...(N(b, 70) & 8 && { overlay: true }), state: offs.has(S(b, 2).trim().toUpperCase()) ? 'unloaded' : 'missing' } as Xref }), rec: S(b, 330).trim().toUpperCase() }); cur = null; }
      else cur?.push(r);
    } }

  const byH = new Map((secs.OBJECTS ?? []).filter(r => r.type === 'DICTIONARY' || r.type === 'XRECORD').map(r => [S(r, 5).trim().toUpperCase(), r]));
  // Bản 2013 trở về trước: thuộc tính nhiều dòng bị tách mỗi dòng một thuộc tính (GHICHU_001, _002...), tên và nội dung thật nằm trong từ điển của dòng đầu
  const longs = new Map<string, Pair[]>(), pieces = new Set<string>();
  for (const [h, d] of byH) if (d.type === 'DICTIONARY') { const k = d.c.findIndex(p => p[0] === 3 && p[1].trim() === 'ACAD_MLATT'), x = k < 0 ? undefined : byH.get(up(d.c[k + 1]?.[1] ?? '')); if (x?.c.some(p => p[0] === 1 && p[1].trim() === 'Embedded Object')) { longs.set(h, x.c); for (const [c, v] of x.c) if (c === 340) pieces.add(up(v)); } }
  const longRec = (r: Rec) => { if (!longs.size) return undefined; const i = r.c.findIndex(p => p[0] === 102 && p[1].trim() === '{ACAD_XDICTIONARY'); return i < 0 ? undefined : longs.get(up(r.c[i + 1]?.[1] ?? '')); };
  if (pieces.size) { const drop = (l: Rec[]) => { const keep = l.filter(r => !((r.type === 'ATTDEF' || r.type === 'ATTRIB') && pieces.has(S(r, 5).trim().toUpperCase()))); if (keep.length < l.length) l.splice(0, l.length, ...keep); }; for (const b of blocks.values()) { drop(b.recs); for (const r of b.recs) if (r.sub.length) drop(r.sub); } if (secs.ENTITIES) drop(secs.ENTITIES); }
  const tagOf = (r: Rec) => (uni(longRec(r)?.find(p => p[0] === 2)?.[1] ?? S(r, 2)).trim() || 'TAG').replace(/\s+/g, '_');
  const tagAt = new Map<string, string>(), objs = secs.OBJECTS ?? [];
  if (objs.some(r => r.type === 'TABLESTYLE')) for (const b of blocks.values()) for (const r of b.recs) if (r.type === 'ATTDEF') tagAt.set(S(r, 5).trim().toUpperCase(), tagOf(r));
  const ex = new Extras(objs, { uni, plain: plainText, styleBy: n => texts.get(n.trim().toUpperCase()), styleAt: h => byHandle.get(h), defAt: h => { const n = blockAt.get(h); return n ? defOf(n) : null; }, tagAt: h => tagAt.get(h), tc: n => Math.abs(n) }), ids = new Map<string, number>();
  if (ex.styles.size) { doc.tabStyles = [...ex.styles.values()]; doc.tabStyle = (doc.tabStyles.find(s => s.name.toLowerCase() === 'standard') ?? doc.tabStyles[0]).name; }
  const withField = <T extends TextS>(r: Rec, t: T, mt = false): T => { const fld = ex.of(r, t.s, mt); return fld ? { ...t, fld } : t; };
  // Nhóm của lệnh GROUP: tên nằm ở từ điển ACAD_GROUP, thành viên là danh sách handle
  const inGrp = new Map<string, number[]>(), grpNames = new Map<string, string>(), grpRecs = (secs.OBJECTS ?? []).filter(r => r.type === 'GROUP');
  if (grpRecs.length) { const own = new Set(grpRecs.map(r => S(r, 5).trim().toUpperCase())); for (const r of grpRecs) for (const [c, v] of r.c) if (c === 340) inGrp.set(v.trim().toUpperCase(), []); for (const r of secs.OBJECTS ?? []) if (r.type === 'DICTIONARY') { let n = ''; for (const [c, v] of r.c) if (c === 3) n = uni(v).trim(); else if ((c === 350 || c === 360) && own.has(v.trim().toUpperCase())) grpNames.set(v.trim().toUpperCase(), n); } }
  const noField = () => note(converted, tr('Trường (FIELD) → chữ thường'));

  // Gạch mặt cắt liên kết: handle các đường bao, theo từng vòng. Đường bao có thể nằm sau vùng gạch nên nối sau khi đọc xong
  const rims = new Set<string>(), tied = new Map<Rec, { hs: string[][]; flags: number[]; px: number }>(), kins = new Map<Entity[] | null, { at: Map<string, number>; ties: [number, { hs: string[][]; flags: number[]; px: number }][]; pins: [number, Assoc, Rec][] }>();
  const assoc = new Map<string, Assoc>(); for (const r of objs) if (r.type === 'DIMASSOC') { const a = readAssoc(r.c); if (a) { assoc.set(a.dim, a); for (const x of a.refs) for (const h of [...x.hs, ...(x.h2 ? [x.h2] : [])]) rims.add(h); } }
  const kin = (k: Entity[] | null) => { let v = kins.get(k); if (!v) kins.set(k, (v = { at: new Map(), ties: [], pins: [] })); return v; };
  for (const l of [secs.ENTITIES ?? [], ...[...blocks.values()].map(b => b.recs)]) for (const r of l) if (r.type === 'HATCH' && N(r, 71) === 1) {
    const hs: string[][] = [], flags: number[] = []; let i = r.c.findIndex(p => p[0] === 91); const n = parseInt(r.c[i]?.[1] ?? '', 10);
    for (i++; i > 0 && i < r.c.length && r.c[i][0] !== 75; i++) { const [c, v] = r.c[i]; if (c === 92) { hs.push([]); flags.push(parseInt(v, 10) || 0); } else if (c === 330) hs.at(-1)?.push(v.trim().toUpperCase()); }
    if (hs.length === n && hs.every(l => l.length)) { tied.set(r, { hs, flags, px: N(r, 47) }); hs.flat().forEach(h => rims.add(h)); }
  }
  /** Vùng gạch id kèm liên kết; giữ nguyên nếu thiếu đường bao. */
  const bonded = (k: Entity[] | null, get: (id: number) => Entity | undefined, put: (id: number, e: Entity) => void) => {
    const v = kins.get(k); if (!v) return;
    for (const [id, a, r] of v.pins) { const d = get(id); if (d?.type !== 'dim') continue; const pins = pinsOf(d, a, v.at, get, (N(r, 70) & 7) === 2 ? [P(r, 13), P(r, 14), P(r, 15), P(r, 10)] : undefined); if (pins.length) put(id, { ...d, bond: pins }); if (!pins.length || (d.kind !== 'radius' && d.kind !== 'diameter' && pins.length < a.refs.length)) note(converted, tr('Kích thước không bám được vào hình')); }
    for (const [id, { hs, flags, px }] of v.ties) { const e = get(id); if (e?.type !== 'hatch' || e.loops.length !== hs.length) continue; const ids = hs.map(l => l.map(h => v.at.get(h) ?? -1)), es = ids.map(l => l.map(get)); if (es.every(l => l.every(x => x))) { const w = px > 0 ? narrow(e.loops) : 0; put(id, { ...e, bond: { loops: e.loops, ids, es: es as Entity[][], flags, ...(w > 0 && Number.isFinite(w) && { px: px / w }) } }); } }
  };
  let count = 0;
  type Ctx = { m: O.Mat | null; layer?: string; color?: Color; ltype?: string; lw?: number; depth: number; sink?: Entity[] };
  // Dữ liệu của phần mềm khác trỏ tới đối tượng: số của từng đối tượng theo handle, và các chỗ trỏ cần xét lại khi đọc xong
  const xids = new Map<string, number>(), xaims: [number, string][][] = []; const home = (x: XD | undefined) => { if (!x) return; atHome(x, { doc, to: xids }); if (aims(x).length) xaims.push(x as [number, string][]); };
  const emit = (r: Rec, s: Shape, ctx: Ctx, att?: AttS[], pen?: Partial<Props>) => {
    if (++count > MAX) throw new Error(tr`Bản vẽ vượt quá ${MAX.toLocaleString(locale)} đối tượng.`);
    s = raised(r, s); if (att && s.type === 'insert') s = { ...s, att };
    if (ctx.m) s = O.transform(s, ctx.m);
    if (!finite(s)) { note(skipped, r.type + tr(' (tọa độ hỏng)')); return; }
    loss(r, s);
    if (ex.fields && s.type !== 'insert') {
      if (ex.has(r) && !fieldsOf(s as Entity).length) noField();
    }
    const p = { ...propsOf(r, ctx), ...pen }; home(p.xd); if (p.xd && ctx.m) p.xd = xdXf(p.xd, ctx.m);
    const mine = !ctx.sink && !ctx.depth && inGrp.get(S(r, 5).trim().toUpperCase());
    const tie = s.type === 'hatch' && !ctx.depth && !ctx.m ? tied.get(r) : undefined, own = !ctx.depth && rims.size ? S(r, 5).trim().toUpperCase() : '', link = s.type === 'dim' && own && !ctx.m ? assoc.get(own) : undefined;
    const mark = ctx.sink && !ctx.depth ? stamps.get(ctx.sink) : undefined;
    if (ctx.sink) { if (!ctx.depth && ex.wanted.size) { const h = S(r, 5).trim().toUpperCase(); if (ex.wanted.has(h)) { let l = inside.get(ctx.sink); if (!l) inside.set(ctx.sink, (l = new Map())); l.set(h, local(ctx.sink.length + 1)); } } ctx.sink.push({ ...s, ...p, id: ctx.sink.length + 1, ...(mark && { tie: stampOf(r.c, mark) }) } as Entity); if (rims.has(own)) kin(ctx.sink).at.set(own, ctx.sink.length); if (tie) kin(ctx.sink).ties.push([ctx.sink.length, tie]); if (link) kin(ctx.sink).pins.push([ctx.sink.length, link, r]); } else { const id = doc.add(s, p); if (!ctx.depth) { const h = S(r, 5).trim().toUpperCase(); if (h) xids.set(h, id); } if (rims.has(own)) kin(null).at.set(own, id); if (tie) kin(null).ties.push([id, tie]); if (link) kin(null).pins.push([id, link, r]); if (mine) mine.push(id); if (!ctx.depth && ex.wanted.size) { const h = S(r, 5).trim().toUpperCase(); if (ex.wanted.has(h)) ids.set(h, id); } }
  };
  const normal = (r: Rec): V3 => { const n: V3 = [N(r, 210), N(r, 220), N(r, 230, 1)], l = Math.hypot(...n); return l > 1e-9 ? [n[0] / l, n[1] / l, n[2] / l] : [0, 0, 1]; }, leans = (n: V3) => Math.hypot(n[0], n[1]) > 1e-9;
  /** Gắn cho s phần ngoài mặt phẳng ghi trong r: cao độ, độ dày, mặt phẳng nghiêng. */
  const raised = (r: Rec, s: Shape): Shape => {
    const n = normal(r), up = n[2] < 0 ? -1 : 1, t = N(r, 39), z = N(r, r.type === 'LWPOLYLINE' ? 38 : 30), flip = (x: Shape) => (n[2] < 0 && !['viewport', 'line', 'ellipse', 'point', 'dim', 'spline', 'xline', 'leader'].includes(x.type) ? O.transform(x, O.scaling(pt(0, 0), -1, 1)) : x);
    if (r.type === 'DIMENSION' && s.type === 'dim') { return leans(n) ? s : withLift(s, { zs: DIM_Z.map(c => N(r, c) * (c === 31 ? up : 1)) }); }
    if (!FLAT.has(r.type) && r.type !== 'ATTRIB' || s.type === 'viewport') return flip(s);
    if (r.type === 'LINE') return withLift(s, { z, z1: N(r, 31), ...(leans(n) ? { t, n } : { t: t * up }) });
    if (r.type === 'POINT') return withLift(s, { z, ...(leans(n) ? { t, n } : { t: t * up }) });
    if (s.type === 'spline') { const zs = r.c.filter(p => p[0] === 30).map(p => parseFloat(p[1])); return zs.length === s.c.length ? withLift(zs.every(v => Math.abs(v - zs[0]) < 1e-9) ? s : { ...s, fit: undefined, tan: undefined }, zs.every(v => Math.abs(v - zs[0]) < 1e-9) ? { z: zs[0] } : { zs }) : s; }
    if (r.type === 'POLYLINE' && N(r, 70) & 8 && s.type === 'poly') { const w = s.v.map(({ w0, w1, ...q }) => q); return w.some(q => q.z) ? withLift({ ...s, v: w.map(q => ({ ...q, b: 0 })) }, { d3: true }) : withLift({ ...s, v: w.map(({ z, ...q }) => ({ ...q, b: 0 })) }, { d3: true }); }
    // AutoCAD bỏ mã 43 khi tỷ lệ Z bằng 1; khối phẳng thì tỷ lệ Z không có nghĩa nên thôi
    const solid = s.type === 'insert' && solidDef(s.def), sz = s.type === 'insert' && (has(r, 43) || solid) && (Math.abs((N(r, 43, 1) || 1) - Math.abs(s.sx)) > 1e-9 || (up < 0 && solid)) ? { sz: N(r, 43, 1) || 1 } : {};
    if (up < 0 && !leans(n) && r.type === 'MTEXT' && s.type === 'text') s = { ...s, p: pt(-s.p.x, s.p.y), ...((has(r, 11) || !has(r, 50)) && { rot: norm(Math.atan2(N(r, 21), -N(r, 11, 1))) }) }; // điểm đặt và hướng ghi bằng tọa độ bản vẽ, flip sẽ đổi dấu lại
    if (!leans(n)) return r.type === 'ELLIPSE' ? withLift(s, { z }) : r.type === 'MTEXT' ? withLift(flip(s), { z }) : withLift(flip(s), { z: z * up, t: s.type === 'hatch' ? 0 : t * up, ...(sz.sz && { sz: sz.sz * up }) });
    let e = s, h = z; const local = (c: number) => toPlane(n, [N(r, c), N(r, c + 10), N(r, c + 20)]); // MTEXT và ELLIPSE ghi bằng tọa độ bản vẽ
    if (s.type === 'text' && r.type === 'MTEXT') { const p = local(10), d = has(r, 11) ? local(11) : toPlane(n, [1, 0, 0]); h = p[2]; e = { ...s, p: pt(p[0], p[1]), rot: norm(has(r, 11) || !has(r, 50) ? Math.atan2(d[1], d[0]) : N(r, 50) / R) }; }
    if (s.type === 'ellipse') { const p = local(10), d = local(11), a0 = N(r, 41), a1 = N(r, 42, TAU); h = p[2]; e = { ...s, c: pt(p[0], p[1]), mj: pt(d[0], d[1]), a0: norm(a0), a1: Math.abs(a1 - a0) >= TAU - 1e-9 ? norm(a0) + TAU : norm(a1) }; }
    return xf3(withLift(e, { z: h, t: s.type === 'hatch' ? 0 : t, ...sz }), axes(n));
  };
  const layerAt = new Map<string, string>();
  const headOf = (r: Rec) => {
    let lts: number | undefined, tra: number | undefined; const bare = !r.c.some(p => p[0] === 100);
    if (bare && (r.type === 'MTEXT' || r.type === 'MULTILEADER')) return { lts, tra };
    let k = 0; for (const [c, v] of r.c) { if (c === 100 && k++) break; if (c === 48) { const x = parseFloat(v); if (x > 0 && Number.isFinite(x) && x !== 1) lts = x; } else if (c === 440) { const x = parseInt(v, 10); if (x) tra = x; } }
    return { lts, tra };
  };
  const strange = () => note(converted, tr('Dữ liệu riêng của phần mềm khác'));
  /** XDATA của phần mềm khác. Nhóm trỏ tới handle và nhóm mang tọa độ được đổi theo lúc ghi: xem xdata.ts. */
  const xdOf = (r: Rec): Pick<Props, 'xd'> => {
    const c = r.tail ? [...r.c, ...r.tail.slice(Math.max(0, r.tail.findIndex(p => p[0] === 1001)) || r.tail.length)] : r.c; let i = c.findIndex(p => p[0] === 1001); if (i < 0) return {}; const out: [number, string][] = [];
    while (i < c.length) {
      let j = i + 1; while (j < c.length && c[j][0] !== 1001) j++;
      const app = uni(c[i][1]).trim(), g = c.slice(i + 1, j); i = j;
      if (app === 'AcadAnnotative') { if (annotative(c)) note(converted, tr('Chú thích theo tỷ lệ → cỡ cố định')); continue; }
      if (!app || OWN_XD.test(app)) continue;
      out.push([1001, app], ...g.filter(([c]) => c >= 1000 && c <= 1071).map(([c, v]): [number, string] => [c, c === 1000 || c === 1003 ? uni(v) : v.trim()]));
    }
    return out.length ? { xd: out } : {};
  };
  /** Những gì của r không có chỗ trong bản vẽ phẳng, hoặc nằm trong từ điển của phần mềm khác: phải báo. */
  const loss = (r: Rec, s?: Shape) => {
    const x = r.c.findIndex(p => p[0] === 102 && p[1].trim() === '{ACAD_XDICTIONARY'); if (x >= 0 && byH.get(up(r.c[x + 1]?.[1] ?? ''))?.c.some(([c, v]) => c === 3 && !OWN_KEY.test(v.trim()))) strange();
    const ml = r.type === 'MULTILEADER' || r.type === 'MLEADER'; if (ml ? Math.abs(N(r, 130)) > 1e-6 : ['LEADER', 'MLINE', 'TOLERANCE', 'XLINE', 'RAY', 'DIMENSION', 'IMAGE', 'WIPEOUT'].includes(r.type) && !s?.lift && r.c.some(([c, v]) => (c === 30 || (c > 32 && c < 37 && r.type === 'DIMENSION')) && Math.abs(parseFloat(v)) > 1e-6)) note(converted, tr('Cao độ Z → 0'));
    if (!FLAT.has(r.type)) return; let z = false, t = false, tilt = false; const kept = s?.lift;
    for (const [c, v] of r.c) { if (c === 101) break; if ((c >= 30 && c <= 33) || c === 38) { if (Math.abs(parseFloat(v)) > 1e-6) z = true; } else if (c === 39) { if (Math.abs(parseFloat(v)) > 1e-6) t = true; } else if (c === 230 && Math.abs(Math.abs(parseFloat(v)) - 1) > 1e-6) tilt = true; }
    if (tilt && !kept?.n && (r.type !== 'LINE' && r.type !== 'POINT' || t)) note(converted, tr('Đối tượng nằm nghiêng trong không gian → hình chiếu phẳng')); else if (z && !kept) note(converted, tr('Cao độ Z → 0'));
    if (t && !kept?.t) note(converted, tr('Độ dày (THICKNESS) → 0'));
  };
  const propsOf = (r: Rec, ctx: Ctx): Props => {
    let layer = uni(S(r, 8, '0')).trim() || '0';
    if (layer === '0' && ctx.layer) layer = ctx.layer;
    let color = colorOf(r), ltype: string | undefined = S(r, 6, 'BYLAYER').trim().toUpperCase();
    // ByBlock chỉ nhận giá trị khi khối đang được mở ra tại chỗ; trong định nghĩa khối và ngoài khối thì giữ nguyên
    if (color === 0 && ctx.m) color = ctx.color;
    if (ltype === 'BYBLOCK' && ctx.m) ltype = ctx.ltype;
    if (ltype === 'BYLAYER') ltype = undefined;
    let lw: number | undefined = N(r, 370, -1);
    if (lw === -2 && ctx.m) lw = ctx.lw;
    if (lw !== undefined && lw !== -2 && lw !== -3) lw = lw < 0 ? undefined : nearLw(lw);
    let known = layerAt.get(layer);
    if (!known) { known = doc.layers.find(l => l.name.toLowerCase() === layer.toLowerCase())?.name; if (!known) { known = layer; doc.addLayer(mkLayer(layer)); } layerAt.set(layer, known); }
    layer = known;
    // Mã 48 và 440 chỉ thuộc phần chung; MTEXT, MULTILEADER... dùng lại số mã này cho việc khác
    const { lts, tra } = headOf(r);
    return { layer, color, ltype, ...(lw !== undefined && { lw }), ...(lts !== undefined && { lts }), ...(tra !== undefined && { tra }), ...xdOf(r), ...(N(r, 60) && { inv: true as const }) };
  };
  const modeOf = (r: Rec) => ({ ...(N(r, 70) & 1 && { hid: true }), ...(N(r, 70) & 14 && { md: N(r, 70) & 14 }), ...(r.c.filter(p => p[0] === 280)[1]?.[1].trim() === '1' && { fix: true as const }) });
  /** Nội dung đầy đủ của thuộc tính nhiều dòng: nằm sau mã 101 (bản 2018), hoặc trong từ điển mở rộng (bản cũ hơn). */
  const longOf = (r: Rec): TextS | undefined => {
    const old = r.tail ? undefined : longRec(r), c = (r.tail ?? old?.slice(old.findIndex(p => p[0] === 1)))?.slice(1).filter(p => p[0] < 1000);
    const t = c && mtext({ type: 'MTEXT', c: [...(c.some(p => p[0] === 7) ? [] : [[7, S(r, 7, 'Standard')] as Pair]), ...c], sub: [] }); return t && { ...t, mt: true };
  };
  const textOf = (r: Rec): TextS => {
    if (r.type === 'ATTRIB' || r.type === 'ATTDEF') { const l = longOf(r); if (l) return l; }
    const h72 = N(r, 72), v = N(r, r.type === 'ATTRIB' || r.type === 'ATTDEF' ? 74 : 73), fit = h72 === 3 || h72 === 5, just = !fit && (h72 || v);
    return { type: 'text', p: P(r, just ? 11 : 10), h: N(r, 40, 2.5) || 2.5, rot: norm(N(r, 50) / R), ...coded(uni(S(r, 1))), ha: fit ? 0 : h72 === 4 ? 1 : (Math.min(2, h72) as 0 | 1 | 2), va: fit ? 0 : h72 === 4 ? 2 : (Math.min(3, v) as 0 | 1 | 2 | 3), ...look(textSt(r), N(r, 41, 1), N(r, 51)) };
  };
  /** Chữ của LEADER: handle của MTEXT đi kèm. */
  const joined = new Map<string, Rec>();
  /** LEADER cũ: màu và bề dày nét theo DIMCLRD, DIMLWD của kiểu kích thước; theo khối (0, -2) là của chính đối tượng. */
  const leadPen = (r: Rec) => { const o = dimOver(r), s = doc.findDim(uni(S(r, 3)).trim()), c = o.clrd ?? s?.clrd ?? 0, w = o.lwd ?? s?.lwd ?? -2; return { ...(c !== 0 && { color: (c === 256 ? undefined : c) as Props['color'] }), ...(w !== -2 && { lw: w === -1 ? undefined : w }) }; };
  for (const rs of [secs.ENTITIES ?? [], ...[...blocks.values()].map(b => b.recs)]) {
    const want = new Map(rs.filter(r => r.type === 'LEADER' && has(r, 340)).map(r => [S(r, 340).trim().toUpperCase(), r]));
    if (want.size) for (const r of rs) {
      if (['LINE', 'ARC', 'CIRCLE', 'SPLINE', 'LWPOLYLINE', 'ELLIPSE'].includes(r.type)) continue;
      const l = want.get(S(r, 5).trim().toUpperCase());
      if (!l) continue;
      if (r.type === 'MTEXT' && [6, 8, 62, 420, 60].every(c => S(r, c).trim().toUpperCase() === S(l, c).trim().toUpperCase()) && S(r, 1).trim() && !('color' in leadPen(l))) joined.set(S(r, 5).trim().toUpperCase(), r); else note(converted, tr('Chữ của LEADER → đối tượng rời'));
    }
  }
  const bgOf = (r: Rec): { bg?: TextBg } => {
    const on = N(r, 90) & 19; if (!on) return {};
    const k = N(r, 45, 1.5), v = N(r, 63, 7), rgb = has(r, 421) ? '#' + (N(r, 421) & 0xffffff).toString(16).padStart(6, '0') : undefined, c = on & 2 ? undefined : rgb ?? (v > 0 && v < 256 ? v : 7);
    return { bg: { on, k: k >= 1 && k <= 5 ? k : 1.5, ...(on & 1 && c !== undefined && { c }), ...(N(r, 441) && { tra: N(r, 441) }) } };
  };
  const mtext = (r: Rec): TextS | undefined => {
    const raw = r.c.filter(p => p[0] === 3).map(p => p[1]).join('') + S(r, 1);
    if (mute && !plainMtext(raw).trim() && !ex.has(r)) return; // chữ trống ngoài hình bảng vẫn giữ như AutoCAD
    const st = textSt(r), at = N(r, 71, 1) - 1, d = P(r, 11), h0 = N(r, 40, 2.5) || 2.5, room = N(r, 41), gap = N(r, 44, 1);
    const { s, h, wf, ob, ff, rich } = readRich(caret(raw), h0, st, { ...(room > 0 && { w: room }), ...(gap >= 0.25 && gap <= 4 && gap !== 1 && { gap }), ...(N(r, 73, 1) === 2 && { exact: true }) });
    const t: TextS = { type: 'text', p: P(r, 10), h, rot: norm(has(r, 11) ? ang(d) : N(r, 50) / R), s, ha: (at % 3) as 0 | 1 | 2, va: (3 - Math.floor(at / 3)) as 1 | 2 | 3, ...look(st, wf, ob, ff && uni(ff)), ...(rich && { rich }), ...bgOf(r) };
    // Chữ trong hình của bảng: ngắt dòng theo bề rộng ô, nội dung thật vẫn nằm nguyên ở ô
    return mute && N(r, 41) > 0 ? { ...t, s: wrap(t.s, h, t, N(r, 41)).join('\n') } : t;
  };
  const conv = (r: Rec, ctx: Ctx): void => { if (!soft) return make(r, ctx); try { make(r, ctx); } catch { note(skipped, tr`${r.type} hỏng`); } };
  const make = (r: Rec, ctx: Ctx): void => {
    if (N(r, 60) && (mute || ctx.m || r.type === 'VIEWPORT')) return note(skipped, tr('Đối tượng ẩn')); // còn lại giữ để ghi ra
    switch (r.type) {
      case 'LINE': return emit(r, line(P(r, 10), P(r, 11)), ctx);
      case 'POINT': return emit(r, { type: 'point', p: P(r, 10) }, ctx);
      case 'CIRCLE': return N(r, 40) > 0 ? emit(r, { type: 'circle', c: P(r, 10), r: N(r, 40) }, ctx) : note(skipped, tr('CIRCLE bán kính 0'));
      case 'ARC': return N(r, 40) > 0 ? emit(r, { type: 'arc', c: P(r, 10), r: N(r, 40), a0: norm(N(r, 50) / R), a1: norm(N(r, 51) / R) }, ctx) : note(skipped, tr('ARC bán kính 0'));
      case 'ELLIPSE': {
        let a0 = N(r, 41), a1 = N(r, 42, TAU);
        if (N(r, 230, 1) < 0) [a0, a1] = [-a1, -a0];
        return emit(r, { type: 'ellipse', c: P(r, 10), mj: P(r, 11), ratio: N(r, 40, 1), a0: norm(a0), a1: Math.abs(a1 - a0) >= TAU - 1e-9 ? norm(a0) + TAU : norm(a1) }, ctx);
      }
      case 'LWPOLYLINE': {
        const v: Vtx[] = [];
        const all = N(r, 43);
        for (const [c, t] of r.c) { const x = parseFloat(t), l = v[v.length - 1]; if (c === 10) v.push({ x, y: 0, b: 0, ...wid(all) }); else if (l && c === 20) l.y = x; else if (l && c === 42) l.b = x; else if (l && x > 1e-9 && c === 40) l.w0 = x; else if (l && x > 1e-9 && c === 41) l.w1 = x; else if (l && x > 0 && c === 91) l.id = x; }
        if (v[0]?.id && !r.c.some(p => p[0] === 102 && p[1].trim() === '{ACAD_REACTORS')) for (const q of v) delete q.id;
        return v.length > 1 ? emit(r, { type: 'poly', closed: !!(N(r, 70) & 1), v }, ctx) : note(skipped, r.type);
      }
      case 'POLYLINE': {
        const f = N(r, 70);
        if (f & (16 | 64)) return note(skipped, tr('Lưới 3D')); if (f & 8 && f & 4) note(converted, tr('Đa tuyến 3D làm trơn → các đoạn thẳng nối đỉnh'));
        const v = r.sub.filter(x => x.type === 'VERTEX' && !(N(x, 70) & 16)).map(x => ({ ...P(x, 10), ...(f & 8 && { z: N(x, 30) }), b: N(x, 42), ...wid(N(x, 40, N(r, 40)), N(x, 41, N(r, 41))) }));
        return v.length > 1 ? emit(r, { type: 'poly', closed: !!(f & 1), v }, ctx) : note(skipped, r.type);
      }
      case 'TEXT': case 'ATTRIB': if (r.type === 'ATTRIB' && N(r, 70) & 1) return; return S(r, 1).trim() || ex.has(r) || (r.type === 'TEXT' && !mute) ? emit(r, withField(r, textOf(r)), ctx) : undefined;
      case 'MTEXT': { if (joined.has(S(r, 5).trim().toUpperCase())) return; const s = mtext(r); return s ? emit(r, withField(r, s, true), ctx) : undefined; }
      case 'SOLID': case 'TRACE': {
        const v = [P(r, 10), P(r, 11), P(r, 13), P(r, 12)].filter((q, i, l) => dist(q, l[(i + 1) % 4]) > 1e-9);
        return v.length > 2 ? emit(r, mkHatch([poly(v, true).v], 'SOLID', 1, 0), ctx) : undefined;
      }
      case 'IMAGE': {
        const u = P(r, 11), v = P(r, 12), W = N(r, 13), H = N(r, 23), d = imgDefs.get(S(r, 340).trim().toUpperCase()), nums = (c: number) => r.c.filter(p => p[0] === c).map(p => parseFloat(p[1]));
        if (!d || !(W > 0 && H > 0) || Math.abs(u.x * v.y - u.y * v.x) < 1e-300) return note(skipped, tr('Ảnh hỏng'));
        const ys = nums(24); let q = nums(14).map((x, i) => pt((x + 0.5) / W, (H - 0.5 - ys[i]) / H)); const type = N(r, 71, 1), fl = N(r, 70);
        if (type === 1 && q.length === 2) { const [a, b] = q, x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y); q = [pt(x0, y0), pt(x1, y0), pt(x1, y1), pt(x0, y1)]; } else if (q.length > 1 && same(q[0], q[q.length - 1], 1e-9)) q.pop();
        const whole = q.length < 3 || (type === 1 && q.every(p => [p.x, p.y].every(t => Math.abs(t) < 1e-6 || Math.abs(t - 1) < 1e-6)));
        let cut = whole ? undefined : q; if (cut && N(r, 290)) { note(converted, tr('Ảnh cắt bỏ phần bên trong → hiện đủ hình')); cut = undefined; }
        const bri = N(r, 281, 50), con = N(r, 282, 50), fade = N(r, 283);
        return emit(r, { type: 'image', def: d, o: P(r, 10), u: mul(u, W), v: mul(v, H), ...(cut && { clip: cut }), ...(cut && (!N(r, 280) || !(fl & 4)) && { uncut: true }), ...(bri !== 50 && { bri }), ...(con !== 50 && { con }), ...(fade && { fade }), ...(fl & 8 && { clear: true }), ...(!(fl & 1) && { off: true }) }, ctx);
      }
      case 'OLE2FRAME': { const e = readOle(r.c); return e ? emit(r, e, ctx) : note(skipped, r.type); }
      case 'WIPEOUT': { // khung ảnh 1 × 1 điểm ảnh: đỉnh vùng che tính từ tâm điểm ảnh, trục Y hướng xuống
        const o = P(r, 10), u = P(r, 11), v = P(r, 12), H = N(r, 23, 1) || 1, W = N(r, 13, 1) || 1, xs = r.c.filter(p => p[0] === 14).map(p => parseFloat(p[1])), ys = r.c.filter(p => p[0] === 24).map(p => parseFloat(p[1]));
        let q = xs.map((x, i) => pt(x, ys[i])); if (N(r, 290)) return note(skipped, tr('WIPEOUT che phía ngoài'));
        if (N(r, 71) === 1 && q.length === 2) q = [q[0], pt(q[1].x, q[0].y), q[1], pt(q[0].x, q[1].y)]; else if (!q.length || !N(r, 280, 1)) q = [pt(-0.5, -0.5), pt(W - 0.5, -0.5), pt(W - 0.5, H - 0.5), pt(-0.5, H - 0.5)];
        if (q.length > 1 && same(q[0], q[q.length - 1], 1e-9)) q.pop();
        return q.length > 2 ? emit(r, { type: 'wipe', v: q.map(p => add(o, add(mul(u, p.x + 0.5), mul(v, H - 0.5 - p.y)))) }, ctx) : note(skipped, r.type);
      }
      case 'XLINE': case 'RAY': { const u = P(r, 11); return dist(u, pt(0, 0)) > 1e-9 ? emit(r, xline(P(r, 10), u, r.type === 'RAY'), ctx) : note(skipped, r.type + tr(' vuông góc mặt vẽ')); }
      case 'SPLINE': {
        const nums = (c: number) => r.c.filter(p => p[0] === c).map(p => parseFloat(p[1])), pts = (c: number) => { const y = nums(c + 10); return nums(c).map((x, i) => pt(x, y[i] ?? 0)); };
        const ws = nums(41), fit = pts(11), shut = !!(N(r, 70) & 1);
        const end = (c: number) => { const t = P(r, c); return Math.hypot(t.x, t.y) > 1e-9 ? t : null; };
        let own = fit.length > 1 ? fitSpline(fit, shut, [end(12), end(13)]) : null;
        const s = mkSpline(N(r, 71, 3), nums(40), pts(10), ws.length ? ws : undefined);
        // Điểm đi qua chỉ giữ khi dựng lại từ chúng ra đúng đường cong trong file
        if (s && !own && s.deg === 3 && !s.w && s.knots[0] === s.knots[3]) { // điểm nối giữa các đoạn có thể chính là các điểm đi qua
          const bs = bezOf(s);
          if (bs.length < 5000) own = fitSpline([bs[0].c[0], ...bs.map(q => q.c[3])], s.closed);
        }
        if (s) { const b = bbox(s), tol = 1e-5 * Math.max(1e-3, b.x1 - b.x0, b.y1 - b.y0); return emit(r, own && own.c.length === s.c.length && own.c.every((p, i) => dist(p, s.c[i]) < tol) ? { ...s, fit: own.fit, ...(own.tan && { tan: own.tan }) } : s, ctx); }
        if (own) return emit(r, own, ctx);
        // Dữ liệu nút không chuẩn: đổi thành đa tuyến
        const v = spline(r);
        if (!v) return note(skipped, r.type); note(converted, tr('SPLINE → đa tuyến')); return emit(r, poly(v, !!(N(r, 70) & 1)), ctx);
      }
      case 'HATCH': { const e = hatch(r); return e ? emit(r, e, ctx) : note(skipped, r.type); }
      case 'ATTDEF': return emit(r, { ...withField(r, textOf(r)), tag: tagOf(r), prompt: uni(S(r, 3)) || undefined, ...modeOf(r) }, ctx);
      case 'INSERT': return insert(r, ctx);
      case 'MLINE': return mline(r, ctx);
      case 'DIMENSION': case 'LARGE_RADIAL_DIMENSION': case 'ARC_DIMENSION': return dimension(r, ctx);
      case 'TOLERANCE': return tolerance(r, ctx);
      case 'VIEWPORT': return viewport(r, ctx);
      case 'LEADER': return leader(r, ctx);
      case 'MULTILEADER': case 'MLEADER': return mleader(r, ctx);
      case 'ACAD_TABLE': return table(r, ctx);
      case 'SECTIONOBJECT': if (!ctx.m && doc.held.some(o => o.h === up(S(r, 5)))) return note(converted, tr('Mặt phẳng cắt 3D: giữ khi lưu, không hiện trên màn hình')); return note(skipped, r.type);
      default: note(skipped, r.type);
    }
  };
  const into = (name: string, m: O.Mat, r: Rec, ctx: Ctx) => {
    const b = blocks.get(name.trim().toUpperCase());
    if (N(r, 60)) return note(skipped, tr('Đối tượng ẩn'));
    if (!b || ctx.depth > 16) return note(skipped, r.type + tr(' (thiếu block)'));
    const p = propsOf(r, ctx), full = O.compose(m, O.translate(mul(b.base, -1)));
    const c: Ctx = { m: ctx.m ? O.compose(ctx.m, full) : full, layer: p.layer, color: p.color, ltype: p.ltype, lw: p.lw, depth: ctx.depth + 1, sink: ctx.sink };
    for (const x of b.recs) if (x.type !== 'ATTDEF') conv(x, c);
  };
  const defs = new Map<string, BlockDef | null>();
  // Khối động: chỉ dựng bảng tra khi trong file có
  const brec = new Map<string, Rec>(), keep = objs.some(r => r.type === 'DICTIONARY' && r.c.some(p => p[0] === 3 && p[1].trim() === GRAPH)) ? new KeepIn(objs, secs.CLASSES ?? []) : null, stamps = new Map<Entity[], string>();
  if (keep) for (const r of secs.TABLES ?? []) if (r.type === 'BLOCK_RECORD') brec.set(up(S(r, 5)), r);
  /** Định nghĩa khối, dựng khi cần; null nếu thiếu, hoặc tự chứa chính nó. */
  /** Trường trong khối trỏ tới hình cùng khối thì nối ngay; trỏ ra ngoài thì chờ đọc hết bản vẽ. */
  const inside = new Map<Entity[], Map<string, number>>();
  const defOf = (raw: string): BlockDef | null => {
    const k = raw.trim().toUpperCase(), old = defs.get(k), b = blocks.get(k);
    if (old !== undefined) return old;
    defs.set(k, null);
    if (!b) return null;
    if (b.xref) { const d = blank(b.name, b.base, b.xref); defs.set(k, d); return d; }
    const ents: Entity[] = [], br = keep && brec.get(b.rec), dyn = br && keep.def(br), tag = br ? up(xdataOf(br.c, BTAG).find(p => p[0] === 1005)?.[1] ?? '') : '', of = tag && tag !== b.rec ? defOf(blockAt.get(tag) ?? '') : null;
    const own = br && of?.dyn && keep.variant(br, of.dyn.h);
    if (dyn || of?.dyn) stamps.set(ents, b.rec);
    for (const x of ordered(b.recs)) conv(x, { m: null, depth: 0, sink: ents });
    bonded(ents, i => ents[i - 1], (i, e) => { ents[i - 1] = e; });
    if (ex.fields) { const at = inside.get(ents); ents.forEach((e, i) => { ents[i] = linkRefs(e, h => (/^0+$/.test(h) ? 0 : at?.get(h))); }); }
    const d: BlockDef = { name: b.name, base: b.base, ...(b.bz && { bz: b.bz }), ents, ...(dyn && { dyn }), ...(of?.dyn && { of, ...(own && { net: own }) }) };
    defs.set(k, d);
    return d;
  };
  // INSERT bị cắt: từ điển của nó có ACAD_FILTER, trong đó có SPATIAL_FILTER
  const clips = new Set<string>();
  if (objs.some(r => r.type === 'SPATIAL_FILTER')) { const up = new Map(objs.map(r => [S(r, 5).trim().toUpperCase(), S(r, 330).trim().toUpperCase()])); for (const r of objs) if (r.type === 'SPATIAL_FILTER') { const f = S(r, 330).trim().toUpperCase(); clips.add(up.get(f) ?? ''); clips.add(f); } clips.delete(''); }
  /** Kiểu MLINE; STANDARD là kiểu có sẵn. */
  const mlRead = new Map<string, MlStyle>(), mlSets: number[][] = [];
  for (const r of objs) if (r.type === 'MLINESTYLE') {
    const els: MlStyle['els'] = [], fl = N(r, 70), name = uni(S(r, 2)).trim(); let on = false;
    for (const [c, v] of r.c) if (c === 71) on = true; else if (!on) continue; else if (c === 49) els.push({ o: parseFloat(v) || 0 }); else if (!els.length) continue; else if (c === 62) { const k = parseInt(v, 10); if (k !== 256) els[els.length - 1].color = k; } else if (c === 420) els[els.length - 1].color = '#' + (parseInt(v, 10) & 0xffffff).toString(16).padStart(6, '0'); else if (c === 6 && !/^BYLAYER$/i.test(v.trim())) els[els.length - 1].ltype = v.trim().toUpperCase();
    if (name && els.length) mlRead.set(name.toUpperCase(), { name, ...(S(r, 3) && { desc: uni(S(r, 3)) }), els, ...((fl & 16 || fl & 256) && { cap: ((fl & 16 ? 1 : 0) + (fl & 256 ? 2 : 0)) as 1 | 2 | 3 }) });
  }
  /** Vùng cắt theo handle của từ điển mở rộng của INSERT; null là loại chưa đọc được. */
  const cuts = new Map<string, Cut | null>();
  if (clips.size) {
    const up = new Map(objs.map(r => [S(r, 5).trim().toUpperCase(), S(r, 330).trim().toUpperCase()]));
    const read = (r: Rec): Cut | null => {
      const g = (c: number) => r.c.filter(p => p[0] === c).map(p => parseFloat(p[1])), k = g(40).slice(-24), box = (v: Pt[]) => (v.length === 2 ? [v[0], pt(v[1].x, v[0].y), v[1], pt(v[0].x, v[1].y)] : v);
      if (k.length < 24 || k.some(x => !Number.isFinite(x)) || Math.abs(N(r, 230, 1) - 1) > 1e-6) return null;
      const mat = (i: number): O.Mat => ({ a: k[i], c: k[i + 1], e: k[i + 3], b: k[i + 4], d: k[i + 5], f: k[i + 7] }), t = O.invert(mat(12)); if (!t) return null;
      const put = (x: number[], y: number[]) => box(x.map((v, i) => O.apply(mat(0), O.apply(t, pt(v, y[i]))))), v = put(g(10), g(20)); if (v.length < 3 || v.some(p => !Number.isFinite(p.x + p.y))) return null;
      const size = (p: Pt[]) => { const b = boxOf(p); return (b.x1 - b.x0) * (b.y1 - b.y0); }, h = S(r, 5).trim().toUpperCase(), x = objs.find(o => o.type === 'XRECORD' && o.c.some(p => p[0] === 102 && p[1].trim() === 'ACAD_INVERTEDCLIP_ROUNDTRIP') && up.get(up.get(S(o, 5).trim().toUpperCase()) ?? '') === h), off = !N(r, 71, 1);
      if (!x) return { v, ...(off && { off: true as const }) };
      // Vùng cắt đảo: đường bao thật nằm ở một trong hai chỗ, là cái nhỏ hơn
      const i = x.c.findIndex(p => p[0] === 102 && p[1].trim() === 'ACAD_INVERTEDCLIP_ROUNDTRIP') + 1, j = x.c.findIndex((p, n) => n >= i && p[0] === 102), s = x.c.slice(i, j < 0 ? undefined : j), of = (c: number) => s.filter(p => p[0] === c).map(p => parseFloat(p[1])), w = put(of(10), of(20));
      return { v: w.length > 2 && size(w) < size(v) ? w : v, inv: true, ...(off && { off: true as const }) };
    };
    for (const r of objs) if (r.type === 'SPATIAL_FILTER') { const f = S(r, 330).trim().toUpperCase(), c = read(r); cuts.set(up.get(f) ?? '', c); cuts.set(f, c); }
  }
  if (objs.some(r => r.type === 'BREAKDATA')) note(converted, tr('Chỗ ngắt kích thước (DIMBREAK) của AutoCAD → nét liền'));
  const insert = (r: Rec, ctx: Ctx) => {
    const def = defOf(S(r, 2));
    if (!def) return note(skipped, tr('INSERT (thiếu khối)'));
    const xd = clips.size ? r.c.find(p => p[0] === 360 && cuts.has(p[1].trim().toUpperCase())) : undefined, cut = xd && !(N(r, 70, 1) > 1 || N(r, 71, 1) > 1) ? cuts.get(xd[1].trim().toUpperCase()) : null;
    if (xd && !cut) note(converted, tr('Khối bị cắt bằng XCLIP → hiện đủ hình'));
    const nc = Math.min(1000, Math.max(1, N(r, 70, 1))), nr = Math.min(1000, Math.max(1, N(r, 71, 1))), rot = norm(N(r, 50) / R), o = P(r, 10);
    // Thuộc tính nằm sẵn trong tọa độ bản vẽ
    const att = r.sub.map((a): AttS => { const t = raised(a, textOf(a)) as TextS, p = propsOf(a, { ...ctx, m: null, sink: [] }); home(p.xd); return { ...withField(a, t), ...p, tag: tagOf(a), ...modeOf(a) }; }).filter(finite);
    for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) {
      const d = O.apply(O.rotation(pt(0, 0), rot), pt(j * N(r, 44), i * N(r, 45)));
      let e: InsertS = { type: 'insert', def, p: add(o, d), sx: N(r, 41, 1) || 1, sy: N(r, 42, 1) || 1, rot, ...(cut && { cut }) };
      const arr = nc * nr === 1 && readArr(r.c, e); if (arr) e.arr = arr;
      const rep = keep && nc * nr === 1 && (def.of ?? def).dyn && keep.rep(r); if (rep && rep.to === (def.of ?? def).dyn!.h) e.rep = rep;
      emit(r, e, ctx, att.length && !i && !j ? att : undefined);
    }
  };
  /** Đường cong f (0 tới 1) thành q cung nhỏ, mỗi cung đi qua ba điểm của đường. */
  const arcsOf = (f: (u: number) => Pt, q: number): Vtx[] => Array.from({ length: q + 1 }, (_, a) => { const p = f(a / q); if (a === q) return { ...p, b: 0 }; const m = f((a + 0.5) / q), z = f((a + 1) / q), u = sub(m, p), v = sub(z, m); return { ...p, b: Math.tan(Math.atan2(cross(u, v), dot(u, v)) / 2) }; });
  /** Đọc HATCH: mã nhóm lặp lại nên phải đi tuần tự. */
  const hatch = (r: Rec): HatchS | null => {
    const c = r.c, F = (i: number) => parseFloat(c[i]?.[1]), loops: Vtx[][] = [], fl: number[] = [], lines: HatchLine[] = [];
    let i = c.findIndex(p => p[0] === 91);
    const next = (code: number) => { while (i < c.length && c[i][0] !== code) i++; return F(i++); };
    if (i < 0) return null;
    const n = F(i++);
    for (let k = 0; k < n && i < c.length; k++) {
      const flag = next(92), v: Vtx[] = [];
      if (flag & 2) {
        next(73);
        const m = next(93);
        for (let j = 0; j < m && i < c.length; j++) { const x = next(10), y = next(20); let b = 0; if (c[i]?.[0] === 42) b = F(i++); v.push({ x, y, b }); }
      } else {
        const m = next(93);
        let end: Pt | null = null; const parts: Vtx[][] = [], join = (w: Vtx[]) => void parts.push(w);
        const link = (w: Vtx[]) => { // w gồm cả điểm cuối; đảo chiều nếu nối ngược
          const rev = w.map((_, a): Vtx => { const q = w.length - 1 - a; return { x: w[q].x, y: w[q].y, b: q > 0 ? -w[q - 1].b : 0 }; });
          const use = end && dist(end, w[w.length - 1]) < dist(end, w[0]) - 1e-9 ? rev : w;
          v.push(...use.slice(0, -1)); end = use[use.length - 1];
        };
        for (let j = 0; j < m && i < c.length; j++) {
          const t = next(72);
          if (t === 1) { const a = pt(next(10), next(20)), b = pt(next(11), next(21)); join([{ ...a, b: 0 }, { ...b, b: 0 }]); }
          else if (t === 2 || t === 3) {
            const o = pt(next(10), next(20)), mj = t === 3 ? pt(next(11), next(21)) : pt(next(40), 0), ratio = t === 3 ? next(40) : 1, par = (a: number) => { if (t === 2 || !(ratio > 0)) return a; const u = Math.atan2(Math.sin(a) / ratio, Math.cos(a)); return u + TAU * Math.round((a - u) / TAU); }, s = par(next(50) / R), e = par(next(51) / R), /* cạnh elip của hatch ghi góc thật, không phải tham số như ELLIPSE */ ccw = next(73) !== 0, g = ccw ? 1 : -1;
            const sw = sweep(s, e) * g, a0 = s * g, q = t === 2 ? Math.max(1, Math.ceil(Math.abs(sw) / 3)) : Math.max(8, Math.ceil((96 * Math.abs(sw)) / TAU));
            const at = (u: number) => { const x = Math.cos(u), y = Math.sin(u) * ratio; return pt(o.x + mj.x * x - mj.y * y, o.y + mj.y * x + mj.x * y); };
            join(t === 3 ? arcsOf(u => at(a0 + sw * u), q) : Array.from({ length: q + 1 }, (_, a) => ({ ...at(a0 + (sw * a) / q), b: a < q ? Math.tan(sw / q / 4) : 0 })));
          } else if (t === 4) {
            const deg = next(94), nk = next(95), np = next(96), w: Pair[] = [[71, String(deg)]];
            for (let a = 0; a < nk; a++) w.push([40, String(next(40))]);
            for (let a = 0; a < np; a++) { w.push([10, String(next(10))], [20, String(next(20))]); if (c[i]?.[0] === 42) w.push([41, String(F(i++))]); }
            const g = (k: number) => w.filter(p => p[0] === k).map(p => parseFloat(p[1])), ys = g(20), ws = g(41), cp = g(10).map((x, a) => pt(x, ys[a])), sp = mkSpline(deg, g(40), cp, ws.length === cp.length ? ws : undefined);
            if (sp) { const e = arced({ ...sp, closed: false }); if (e.type === 'poly') join(e.v); }
            else { const p = spline({ type: 'SPLINE', c: w, sub: [] }); if (p) join(p.map(q => ({ ...q, b: 0 }))); }
          } else return null;
        }
        // AutoCAD đôi khi ghi thừa một cạnh đi ngược, ngay trước cạnh thật nối đúng hai điểm đó
        const near = (p: Pt, q: Pt) => dist(p, q) < 1e-5, tip = (w: Vtx[]) => w[w.length - 1];
        for (let j = 1; j + 1 < parts.length; j++) { const o = parts[j - 1], w = parts[j], z = parts[j + 1]; if (near(tip(o), z[0]) && near(w[0], tip(z)) && near(tip(w), z[0]) && !near(w[0], z[0]) && near(tip(z), (parts[j + 2] ?? parts[0])[0])) parts.splice(j, 1); }
        parts.forEach(link);
      }
      if (v.length > 1) { loops.push(v); fl.push(flag & 17); }
    }
    if (!loops.length) return null;
    const name = S(r, 2).trim().toUpperCase(), solid = N(r, 70) === 1 || N(r, 450) === 1;
    const at78 = c.findIndex((p, a) => a >= i && p[0] === 78);
    if (!solid && at78 >= 0) {
      const m = F(at78); i = at78 + 1;
      for (let k = 0; k < m && i < c.length; k++) { const a = next(53) / R, p = pt(next(43), next(44)), d = pt(next(45), next(46)), q = next(79), dash: number[] = []; for (let a2 = 0; a2 < q; a2++) dash.push(next(49)); lines.push({ a, p, d, dash }); }
    }
    if (!solid && !lines.length) return null;
    const isl = N(r, 75); const grad = N(r, 450) === 1 ? gradOf(c) : undefined; if (grad && !gradExact(grad)) note(converted, tr`Kiểu chuyển màu ${grad.name} → tô gần đúng`);
    return { type: 'hatch', loops, pattern: solid ? 'SOLID' : name || 'USER', scale: solid ? 1 : N(r, 41, 1) || 1, angle: solid ? 0 : norm(N(r, 52) / R), lines, ...(grad && { grad }), ...((isl === 1 || isl === 2) && { isl }), ...((loops.length > 1 || fl[0] !== 1) && { fl }) };
  };
  /** Giá trị ghi đè kiểu kích thước, nằm trong dữ liệu mở rộng: cặp 1070 mã biến, giá trị. */
  const override = (r: Rec, code: number) => { const i = r.c.findIndex(([c, t], i) => c === 1070 && parseInt(t, 10) === code && [1040, 1005].includes(r.c[i + 1]?.[0])); return i < 0 ? undefined : r.c[i + 1][1].trim(); };
  // Chỗ đang xem lúc lưu và các ô của tab Model; hướng nhìn nghiêng thì thôi. Bản ghi *Active đầu tiên là ô đang làm việc
  const vps = (secs.TABLES ?? []).filter(r => r.type === 'VPORT').map(r => ({ n: uni(S(r, 2)).trim(), c: r.c })), act = vps.filter(v => /^\*active$/i.test(v.n)).map(v => tileOf(v.c));
  if (act.length > 1 && fits(act.map(t => t.r))) { doc.tiles = act; doc.tile = 0; }
  { const t = act[0]; if (t && t.h > 0 && [t.h, t.k, t.c.x, t.c.y].every(Number.isFinite)) doc.eye = { c: t.c, h: t.h, k: t.k, ...(t.tw && { tw: t.tw }) }; }
  { const m = new Map<string, TileSet>(); for (const v of vps) if (v.n && !v.n.startsWith('*')) { const k = v.n.toLowerCase(), s = m.get(k) ?? { name: v.n, recs: [] }; s.recs.push(plainRec(v.c)); m.set(k, s); } if (m.size) doc.tileSets = [...m.values()]; }
  const layerName = new Map((secs.TABLES ?? []).filter(r => r.type === 'LAYER').map(r => [S(r, 5).trim().toUpperCase(), uni(S(r, 2)).trim()]));
  /** Biên của khung nhìn cắt theo hình: handle của đa tuyến hoặc đường tròn đi kèm. */
  const edgeOf = (r: Rec | undefined): Vtx[] | undefined => {
    let v: Vtx[] | undefined;
    if (r) conv(r, { m: null, depth: 0, sink: { push: (e: Entity) => { v = e.type === 'poly' && (e.v.length > 2 || e.v.some(p => p.b)) ? e.v.map(({ x, y, b }) => ({ x, y, b })) : e.type === 'circle' ? [0, Math.PI].map(a => ({ ...polar(e.c, e.r, a), b: 1 })) : undefined; return 0; }, length: 0 } as unknown as Entity[] });
    return v;
  };
  let edges = new Map<string, Rec>();
  const viewport = (r: Rec, ctx: Ctx) => {
    const w = N(r, 40), h = N(r, 41), vh = N(r, 45), flag = N(r, 90), d = has(r, 16) ? P(r, 16) : pt(0, 0), tw = norm(N(r, 51) / R);
    if (!(w > 0 && h > 0 && vh > 0)) return note(skipped, tr('Khung nhìn hỏng'));
    if (Math.hypot(d.x, d.y) > 1e-9 || N(r, 36, 1) <= 0 || flag & 1) return note(skipped, tr('Khung nhìn 3D'));
    const v = P(r, 12), t = P(r, 17), vc = pt(t.x + v.x * Math.cos(tw) + v.y * Math.sin(tw), t.y - v.x * Math.sin(tw) + v.y * Math.cos(tw)), clip = flag & 0x10000 ? edgeOf(edges.get(S(r, 340).trim().toUpperCase())) : undefined;
    if (flag & 0x10000 && !clip) note(converted, tr('Biên khung nhìn → hình chữ nhật'));
    const frz = r.c.filter(p => p[0] === 331).map(p => layerName.get(p[1].trim().toUpperCase())).filter((n): n is string => !!n);
    const s: ViewportS = { type: 'viewport', c: P(r, 10), w, h, vc, k: h / vh, ...(tw > 1e-9 && tw < TAU - 1e-9 && { tw }), ...(clip && { clip }), ...(flag & 0x4000 && { lock: true }), ...((has(r, 90) ? flag & 0x20000 : N(r, 68, 1) === 0) && { off: true }), ...(frz.length && { frz }) };
    emit(r, s, ctx);
  };
  const tipOf = (h: string) => blockAt.get(h.trim().toUpperCase()) ?? '';
  /** LEADER; chữ đi kèm là một MTEXT riêng, được ghép vào nếu cùng layer và màu. */
  const leader = (r: Rec, ctx: Ctx) => {
    const ps: Pt[] = [];
    for (const [c, t] of r.c) { if (c === 10) ps.push(pt(parseFloat(t), 0)); else if (c === 20 && ps.length) ps[ps.length - 1] = pt(ps[ps.length - 1].x, parseFloat(t)); }
    const v = ps.filter((p, i) => !i || dist(p, ps[i - 1]) > 1e-9);
    if (v.length < 2) return note(skipped, r.type);
    // Giá trị ghi đè kiểu kích thước nằm trong dữ liệu mở rộng: cặp 1070 mã biến, giá trị
    const own = (code: number) => override(r, code);
    const ds = styles.get(uni(S(r, 3)).trim().toUpperCase()), k = own(40), size = own(41), z = size !== undefined ? parseFloat(size) * (k !== undefined ? parseFloat(k) || 1 : (ds?.k ?? 1)) : ds?.asz ?? 2.5;
    const tip = N(r, 71, 1) ? tipOf(own(341) ?? ds?.tip ?? '') : NO_TIP, x = joined.get(S(r, 340).trim().toUpperCase()), text = x && mtext(x), a = v[v.length - 2], p = v[v.length - 1];
    emit(r, { type: 'leader', old: true, arms: [{ p, u: pt(p.x < a.x ? -1 : 1, 0), land: 0, lines: [v.slice(0, -1)] }], z, ...(tip && { tip }), ...(N(r, 72) === 1 && { curved: true }), ...(text && { text }) }, ctx, undefined, leadPen(r));
  };
  /** MULTILEADER: nét dẫn và chữ nằm trong khối CONTEXT_DATA, mã nhóm có nghĩa tùy theo ngoặc đang mở. */
  const mleader = (r: Rec, ctx: Ctx) => {
    const top: Pair[] = [], arms: Arm[] = [], open: string[] = [];
    let land: Pair[] = [], lines: Pt[][] = [];
    for (const p of r.c) {
      const [c, t] = p, s = t.trim();
      if ([300, 302, 304].includes(c) && /^(CONTEXT_DATA|LEADER|LEADER_LINE)\{$/.test(s)) { open.push(s); if (s === 'LEADER{') { land = []; lines = []; } if (s === 'LEADER_LINE{') lines.push([]); continue; }
      if ([301, 303, 305].includes(c) && s === '}') {
        if (open.pop() !== 'LEADER{') continue;
        const g = (k: number) => parseFloat(land.find(q => q[0] === k)?.[1] ?? '0'), u = pt(g(11), g(21)), own = lines.filter(l => l.length > (g(290) ? 0 : 1));
        if (own.length && g(290)) arms.push({ p: pt(g(10), g(20)), u: dist(u, pt(0, 0)) > 1e-9 ? unit(u) : pt(1, 0), land: g(291) && g(40) > 0 ? g(40) : 0, lines: own });
        else for (const l of own) arms.push({ p: l[l.length - 1], u: pt(1, 0), land: 0, lines: [l.slice(0, -1)] }); // chưa có điểm nối: nét tự kết thúc ở đỉnh cuối
        continue;
      }
      const at = open[open.length - 1];
      if (at === 'CONTEXT_DATA{') top.push(p); else if (at === 'LEADER{') land.push(p);
      else if (at === 'LEADER_LINE{') { const l = lines[lines.length - 1]; if (c === 10) l.push(pt(parseFloat(t), 0)); else if (c === 20 && l.length) l[l.length - 1] = pt(l[l.length - 1].x, parseFloat(t)); }
    }
    const q: Rec = { type: r.type, c: top, sub: [] }, i = r.c.findIndex(p => p[0] === 301), rest: Rec = { type: r.type, c: r.c.slice(i + 1), sub: [] };
    const kind = N(rest, 170, 1), raw = S(q, 304), tip = tipOf(S(rest, 342));
    if (N(q, 296)) note(skipped, tr('Ký hiệu trong MULTILEADER'));
    let text: TextS | undefined;
    if (N(q, 290) && plainMtext(raw).trim()) {
      const st = byHandle.get(S(q, 340).trim().toUpperCase()) ?? texts.get('STANDARD'), ha = Math.max(0, Math.min(2, N(q, 171, 1) - 1)) as 0 | 1 | 2, m = readRich(caret(raw), N(q, 41, 2.5) || 2.5, st);
      text = { type: 'text', p: P(q, 12), h: m.h, rot: norm(has(q, 13) ? ang(P(q, 13)) : N(q, 42)), s: m.s, ha, va: 3, ...look(st, m.wf, m.ob, m.ff), ...(m.rich && { rich: m.rich }) };
    }
    if (!kind || !arms.length) return text ? emit(r, text, ctx) : note(skipped, r.type); // không có nét dẫn: chỉ còn là chữ
    emit(r, { type: 'leader', arms, z: N(q, 140, 2.5), ...(tip && { tip }), ...(kind === 2 && { curved: true }), ...(text && { text }) }, ctx);
  };
  /** Bảng của AutoCAD kèm sẵn hình vẽ trong một khối ẩn danh. */
  const tables = new Map<string, BlockDef>();
  /** Ô không ghi chữ mà hình có chữ: lấy chữ trong hình, để vẽ lại bảng không mất số. Hình có thể đã xoay sẵn hoặc lật chiều, nên chỉ lấy khi các ô đã biết chữ khớp với hình. */
  const fromPicture = (t: Tab, pic: BlockDef, rot: number) => {
    const cov = covers(t), empty = (c: Tab['cells'][0][0], i: number, j: number) => !c.s && !c.blk && !cov.has(`${i},${j}`);
    if (!t.cells.some((r, i) => r.some((c, j) => empty(c, i, j)))) return;
    const sum = (v: number[]) => { let s = 0; return [0, ...v.map(x => (s += x))]; }, X = sum(t.cols), Y = sum(t.rows), at = (v: number[], q: number) => { let k = 0; while (k < v.length - 2 && q >= v[k + 1]) k++; return q < -1e-6 || q > v.at(-1)! + 1e-6 ? -1 : k; };
    const txt = pic.ents.filter((e): e is Entity & TextS => e.type === 'text' && !!e.s.trim()).map(e => { const b = bbox(e); return { e, x: (b.x0 + b.x1) / 2 - pic.base.x, y: (b.y0 + b.y1) / 2 - pic.base.y }; }), flat = (s: string) => s.replace(/\s+/g, '');
    const read = (up: boolean, a: number) => {
      const m = new Map<string, { e: TextS; x: number; y: number }[]>(), C = Math.cos(a), Z = Math.sin(a);
      for (const o of txt) { const x = o.x * C + o.y * Z, y = o.y * C - o.x * Z, i = at(Y, up ? y : -y), j = at(X, x); if (i < 0 || j < 0) continue; const k = cov.get(`${i},${j}`)?.join() ?? `${i},${j}`; m.set(k, [...(m.get(k) ?? []), { e: o.e, x, y }]); }
      const got = new Map([...m].map(([k, l]) => [k, l.sort((p, q) => q.y - p.y || p.x - q.x).map(o => o.e.s).join('\n')]));
      let all = 0, ok = 0; t.cells.forEach((r, i) => r.forEach((c, j) => { if (!c.s.trim() || c.blk || cov.has(`${i},${j}`)) return; all++; if (flat(got.get(`${i},${j}`) ?? '') === flat(c.s)) ok++; })); return { got, fit: all ? ok / all : 0 };
    };
    const up = t.up ?? t.style.up ?? false, best = [read(up, 0), read(!up, 0), ...(rot ? [read(up, rot), read(!up, rot)] : [])].reduce((a, b) => (b.fit > a.fit ? b : a));
    if (best.fit < 0.8) return;
    t.cells.forEach((r, i) => r.forEach((c, j) => { const s = empty(c, i, j) && best.got.get(`${i},${j}`); if (!s) return; c.s = s; if (c.fld) c.fld = { ...c.fld, v: s, ...(c.fld.vals && { vals: { ...c.fld.vals, of: s } }) }; }));
  };
  /** AutoCAD ghi hình của bảng đã xoay sẵn; HeronCAD giữ hình chưa xoay và xoay theo chỗ đặt. File HeronCAD cũ ghi hình chưa xoay nên phải xem hình khớp khung nào hơn. */
  const flatPic = (t: Tab, pic: BlockDef, rot: number): BlockDef => {
    if (Math.abs(Math.sin(rot / 2)) < 1e-9) return pic;
    const W = t.cols.reduce((a, b) => a + b, 0), H = t.rows.reduce((a, b) => a + b, 0), up = t.up ?? t.style.up, back = turned(pic, -rot), ls = (d: BlockDef) => { const l = d.ents.filter(e => e.type === 'line' || e.type === 'poly'); return l.length ? l : d.ents; };
    const off = (d: BlockDef) => { const l = ls(d); if (!l.length) return 0; const b = boxOf(l.flatMap(e => { const x = bbox(e); return [pt(x.x0, x.y0), pt(x.x1, x.y1)]; })); return Math.abs(b.x0 - d.base.x) + Math.abs(b.x1 - d.base.x - W) + Math.abs(b.y0 - d.base.y + (up ? 0 : H)) + Math.abs(b.y1 - d.base.y - (up ? H : 0)); };
    return off(back) < off(pic) ? back : pic;
  };
  const table = (r: Rec, ctx: Ctx) => {
    const got = ex.table(r); mute = !!got; if (got) { const i = r.c.findIndex((p, i) => p[0] === 1000 && p[1].trim() === EXT && r.c[i - 1]?.[0] === 1001 && r.c[i - 1][1].trim() === 'HERONCAD'); if (i > 0) { let s = ''; for (let k = i + 1; r.c[k]?.[0] === 1000; k++) s += r.c[k][1].trim(); if (s) got.t.ex = s; } }
    const n = S(r, 2), own = defOf(n), d = P(r, 11); mute = false;
    const rot = dist(d, pt(0, 0)) > 1e-9 ? norm(ang(d)) : 0;
    if (got) {
      if (own) fromPicture(got.t, own, rot);
      for (const c of got.t.cells.flat()) if (c.fld?.m && !c.mt && !c.num) { const t = rawNow(c.fld); if (t) c.mt = { t, v: c.s }; } // trường con không ghi giá trị: chữ lấy từ hình bảng, định dạng lấy từ mẫu
      for (let i = 0; i < got.lost; i++) noField();
      if (ex.linked(r)) note(converted, tr('Bảng liên kết dữ liệu ngoài → bảng thường'));
      const ents = own && flatPic(got.t, own, rot).ents.filter(e => e.layer.toLowerCase() !== 'defpoints').map(e => { if (e.type !== 'text') return e; const { fld, ...o } = e; return { ...o, mt: true } as Entity; }).map(e => (e.layer === '0' ? e : { ...e, layer: '0', color: e.color ?? doc.layers.find(l => l.name === e.layer)?.color ?? 0 }));
      return emit(r, { type: 'insert', def: ents?.length ? { name: TAB, base: own!.base, ents, tab: got.t, asis: true } : tabDef(got.t), p: P(r, 10), sx: 1, sy: 1, rot }, ctx);
    }
    if (!own) return note(skipped, r.type);
    if (!tables.has(n)) { let i = tables.size + 1; while (blocks.has(`BANG_ACAD_${i}`)) i++; tables.set(n, { ...own, name: `BANG_ACAD_${i}` }); }
    note(converted, tr('Bảng AutoCAD → khối'));
    emit(r, { type: 'insert', def: tables.get(n)!, p: P(r, 10), sx: 1, sy: 1, rot }, ctx);
  };
  const tols = new Map<string, BlockDef>();
  const tolerance = (r: Rec, ctx: Ctx) => {
    const s = uni(S(r, 1)), ds = styles.get(uni(S(r, 3)).trim().toUpperCase()), st = ds && byHandle.get(ds.tx), o = dimOver(r), own = doc.findDim(uni(S(r, 3)).trim()), h = own || o.txt !== undefined || o.scale !== undefined ? textH({ ...ACAD, txt: ds?.h ?? 2.5, ...own, ...o }) : ds?.h ?? 2.5, k = `${h}|${st?.name ?? ''}|${s}`, d = P(r, 11);
    if (!s.trim()) return note(skipped, r.type);
    if (!tols.has(k)) { let i = tols.size + 1; while (blocks.has(`DUNG_SAI_${i}`)) i++; tols.set(k, tolDef(`DUNG_SAI_${i}`, s, h, st)); }
    emit(r, { type: 'insert', def: tols.get(k)!, p: P(r, 10), sx: 1, sy: 1, rot: has(r, 11) ? norm(ang(d)) : 0 }, ctx);
  };
  const dimension = (r: Rec, ctx: Ctx) => {
    // Chiều dài cung: AutoCAD ghi loại 5, ODA ghi loại 8, nên nhận theo tên đối tượng
    const bow = r.type === 'ARC_DIMENSION', t = bow ? 5 : N(r, 70) & 7, nm = uni(S(r, 3)).trim(), old = styles.get(nm.toUpperCase()), kind = ({ 0: 'linear', 1: 'aligned', 2: 'angular', 3: 'diameter', 4: 'radius', 5: 'angular', 6: 'ordinate' } as Record<number, DimKind>)[t] ?? 'linear', fam: DimKind = bow ? 'aligned' : kind;
    // File do bản HeronCAD cũ ghi có một kiểu riêng cho mỗi cỡ chữ: đưa về Standard với giá trị đặt riêng
    const mine = /^HERONCAD_|^VICAD_/.test(nm) && old, ds = (!mine && (doc.findDim(`${nm}$${CHILD[fam]}`) ?? doc.findDim(nm))) || doc.findDim('Standard')!, ov: DimOver = dimOver(r);
    if (mine) Object.assign(ov, { txt: ds.txt, scale: old.h / ds.txt, dec: old.dec, adec: old.dec, lfac: old.lf ?? 1, ...(byHandle.get(old.tx.toUpperCase()) && { st: byHandle.get(old.tx.toUpperCase()) }) });
    const eff = { ...ds, ...ov }, st = eff.st ?? texts.get('STANDARD');
    // Cỡ chữ thật nằm trong hình vẽ sẵn: kiểu annotative hoặc kích thước có thiết lập riêng không theo DIMSTYLE
    const drawn = blocks.get(S(r, 2).trim().toUpperCase())?.recs.find(x => x.type === 'MTEXT' || x.type === 'TEXT'), th = drawn && N(drawn, 40) > 0 && !/\\H/.test(S(drawn, 1)) ? N(drawn, 40) / (eff.lim ? eff.tfac || 1 : 1) : textH(eff), dec = decOf(eff, fam);
    if (Math.abs(th - textH(eff)) > 1e-6 * th) ov.scale = th / (eff.st?.h || eff.txt);
    const { txt: _t, dec: _d, adec: _a, st: _s, lfac: _l, ...rest } = ov, own = Object.fromEntries(Object.entries(rest).filter(([k, v]) => v !== ds[k as keyof DimStyle])) as DimOver;
    const lf = eff.lfac || 1, k = lf < 0 ? (doc.space ? -lf : 1) : lf; // số âm: chỉ áp dụng trên giấy
    const plus = readX(r.c, uni), hx = norm(-N(r, 51) / R), raw = S(r, 1), base = { type: 'dim' as const, ...(plus && { x: plus }), ...(hx > 1e-9 && hx < 2 * Math.PI - 1e-9 && { hx }), rot: 0, h: th, dec, ds, ...(Object.keys(own).length && { ov: own }), ...((k !== 1 || doc.space) && { lf: k }), ...(st && { st }), ...(raw && raw !== '<>' && { text: plainMtext(raw), ...(/[{}]|\\[^PX]/.test(raw) && { code: { raw: real(caret(raw)), s: plainMtext(raw) } }) }) };
    if (base.text) { const fld = ex.of(r, base.text, true); if (fld) Object.assign(base, { fld }); }
    // Chữ người dùng đã dời hoặc xoay; góc lấy theo hình vẽ sẵn nếu có
    if (kind === 'linear' || kind === 'aligned' || kind === 'angular') {
      if (N(r, 70) & 128 && has(r, 11)) Object.assign(base, { tp: P(r, 11) });
      if (N(r, 53)) { const x = drawn && has(drawn, 11) && drawn.type === 'MTEXT' ? ang(P(drawn, 11)) : drawn && drawn.type === 'MTEXT' && has(drawn, 50) ? N(drawn, 50) / R : N(r, 53) / R + (base.hx ?? 0); Object.assign(base, { ta: norm(x) }); }
      if (kind !== 'angular') {
        // Phương đường gióng nghiêng là hướng từ chân gióng thứ hai tới điểm 10; AutoCAD không ghi mã 52, khi đó xem đường đã vẽ có đúng phương ấy không.
        // Mã 52 tính từ đường kích thước, riêng bản HeronCAD cũ ghi góc tuyệt đối, đặt sau điểm 14
        const p2 = P(r, 14), q = P(r, 10), along = kind === 'aligned' ? ang(sub(p2, P(r, 13))) : N(r, 50) / R, o = N(r, 52) / R, far = dist(p2, q) > 1e-6, a = far ? ang(sub(q, p2)) : 0;
        const old = o && r.c.findIndex(x => x[0] === 52) > r.c.findIndex(x => x[0] === 14), leaning = far && Math.abs(Math.cos(a - along)) > 1e-6;
        if (!far ? o : leaning && (o || blocks.get(S(r, 2).trim().toUpperCase())?.recs.some(x => x.type === 'LINE' && Math.abs(Math.sin(ang(sub(P(x, 11), P(x, 10))) - a)) < 1e-6))) Object.assign(base, { ob: norm(far ? a : old ? o : o + along) % Math.PI });
      }
    }
    // Điểm chữ của AutoCAD nằm trên đường kích thước, chữ vẽ phía trên nó; file ghi thẳng tâm chữ thì để nguyên
    const sit = (e: DimS): DimS => { if (!e.tp) return e; const s = seated(e, e.tp), c = drawn && (drawn.type === 'MTEXT' ? N(drawn, 71) === 5 && P(drawn, 10) : N(drawn, 72) === 1 && N(drawn, 73) === 2 && P(drawn, 11)), q = c ? add(c, has(r, 12) ? P(r, 12) : pt(0, 0)) : s.tp!; return dist(q, s.tp!) < dist(q, e.tp) ? s : e; };
    // Bản vẽ gốc trong hệ trục lật thì dùng hình vẽ sẵn của kích thước
    if (N(r, 230, 1) > 0) {
      if (r.type === 'LARGE_RADIAL_DIMENSION') {
        const c = P(r, 10), b = P(r, 15), u = unit(sub(b, c)), w = has(r, 11) ? add(c, mul(u, dot(sub(P(r, 11), c), u))) : mid(c, b);
        if (has(r, 13) && has(r, 15) && dist(c, b) > 1e-9) return emit(r, { ...base, kind: 'radius', p1: c, p2: b, p3: w, x: { ...plus, jog: { c: P(r, 13), j: P(r, 14) } } }, ctx);
      }
      if (t === 0 || t === 1) return emit(r, sit({ ...base, kind: t ? 'aligned' : 'linear', p1: P(r, 13), p2: P(r, 14), p3: P(r, 10), rot: t ? 0 : norm(N(r, 50) / R) }), ctx);
      if (t === 5) {
        const e: DimS = { ...base, kind: 'angular', p1: P(r, 13), p2: P(r, 14), p3: P(r, 10), p4: P(r, 15) };
        if (bow) { // chạy ngược chiều kim đồng hồ từ góc 40 tới góc 41
          const own = r.c.slice(r.c.findIndex(p => p[0] === 100 && p[1].trim() === 'AcDbArcDimension') + 1), v = (k: number) => parseFloat(own.find(p => p[0] === k)?.[1] ?? '0') || 0, from = v(40), x = { ...plus, ...(v(71) === 1 && { lead: true }), ...(v(70) === 1 && { part: true }) }, w = norm(v(41) - from), a: DimS = { ...e, arc: true, ...(Object.keys(x).length && { x }) };
          const g = dimArc(a), R1 = dist(a.p4!, a.p1), m = N(r, 42), far = m > 0 && Math.abs(m - R1 * (TAU - w)) < Math.abs(m - R1 * w); // số đo cho biết ghi phía cung hay phía còn lại của vòng tròn
          if (w > 1e-9 && Math.abs(g.sw - (far ? TAU - w : w)) > 1e-4) a.p3 = polar(a.p4!, g.r, from + w / 2 + (far ? Math.PI : 0)); return emit(r, sit(a), ctx);
        }
        // Bản HeronCAD cũ ghi chiều dài cung thành góc 3 điểm: chữ đúng bằng dấu cung và chiều dài tính lại được
        if (e.text?.startsWith(ARC_SIGN)) { const { text, fld, code, ...g } = e, a: DimS = { ...g, arc: true, dec: eff.dec }; if (ARC_SIGN + dimGeo(a).text.s === text) return emit(r, a, ctx); }
        return emit(r, sit(e), ctx);
      }
      if (t === 6) return emit(r, { ...base, kind: 'ordinate', p1: P(r, 13), p2: P(r, 14), p3: P(r, 14), p4: P(r, 10), rot: norm(-N(r, 51) / R + (N(r, 70) & 64 ? 0 : Math.PI / 2)) }, ctx);
      if (t === 2) { // góc giữa hai đường: đổi về đỉnh và hai tia chứa cung
        const l = [[P(r, 13), P(r, 14)], [P(r, 15), P(r, 10)]], q = P(r, 16), c = intersect({ k: 's', a: l[0][0], b: l[0][1] }, { k: 's', a: l[1][0], b: l[1][1] }, true, true)[0];
        const e = c && rays(c, l[0], l[1], q);
        if (e) return emit(r, sit({ ...base, kind: 'angular', p1: e[0], p2: e[1], p3: q, p4: c, ln: [l[0][0], l[0][1], l[1][0], l[1][1]] }), ctx);
      }
      if (t === 3 || t === 4) {
        const a = P(r, 10), b = P(r, 15), c = t === 4 ? a : mid(a, b);
        // Chữ nằm cạnh đường kích thước: chiếu về đường để lấy vị trí
        const u = unit(sub(b, c)), w = has(r, 11) ? add(c, mul(u, dot(sub(P(r, 11), c), u))) : c;
        const near = dot(sub(w, c), u) >= -1e-9 * dist(a, b);
        const [p1, p2] = t === 4 || near ? [a, b] : [b, a];
        if (dist(a, b) > 1e-9) return emit(r, { ...base, kind: t === 4 ? 'radius' : 'diameter', p1, p2, p3: w, ...(() => { const e = has(r, 11) && sling({ ...base, kind: t === 4 ? 'radius' : 'diameter', p1, p2, p3: w }, P(r, 11)); return e && e.tp ? { p3: e.p3, tp: e.tp } : {}; })() }, ctx);
      }
    }
    if (!S(r, 2)) return note(skipped, 'DIMENSION');
    note(converted, tr('Kích thước → đối tượng rời'));
    into(S(r, 2), O.translate(pt(0, 0)), r, ctx);
  };
  /** MLINE: mỗi nét thành một đa tuyến, cả bộ thành một nhóm. Khoảng cách từng nét đã có sẵn ở mỗi đỉnh. */
  const mline = (r: Rec, ctx: Ctx) => {
    const c = r.c, vs: { p: Pt; m: Pt; o: number[] }[] = [], F = (i: number) => parseFloat(c[i]?.[1]); let n = 0;
    for (let i = c.findIndex(p => p[0] === 11); i >= 0 && i < c.length; i++) {
      if (c[i][0] === 11) vs.push({ p: pt(F(i), F(i + 1)), m: pt(1, 0), o: [] }); else if (c[i][0] === 13) vs[vs.length - 1].m = pt(F(i), F(i + 1));
      else if (c[i][0] === 74) { const k = F(i); vs[vs.length - 1].o.push(k > 0 ? F(i + 1) : 0); if (k > 2) n++; }
    }
    const els = vs[0]?.o.length ?? 0; if (vs.length < 2 || !els || vs.some(v => v.o.length !== els)) return note(skipped, 'MLINE');
    note(converted, n ? tr('MLINE → đa tuyến (chỗ đã cắt bằng MLEDIT hiện liền)') : tr('MLINE → đa tuyến')); const st = mlRead.get(S(r, 2).trim().toUpperCase()), ids: number[] = [];
    for (let k = 0; k < els; k++) { const e = st?.els.length === els ? st.els[k] : undefined, x: Rec = { ...r, c: [...(e?.color !== undefined && !has(r, 62) ? [typeof e.color === 'number' ? [62, String(e.color)] : [420, String(parseInt(e.color.slice(1), 16))]] : []) as [number, string][], ...(e?.ltype && !has(r, 6) ? [[6, e.ltype] as [number, string]] : []), ...r.c] }, top = doc.top; emit(x, poly(vs.map(v => add(v.p, mul(v.m, v.o[k]))), !!(N(r, 71) & 2)), ctx); if (!ctx.sink && doc.top > top) ids.push(top); }
    if (ids.length > 1) mlSets.push(ids);
  };
  const spline = (r: Rec): Pt[] | null => {
    const g = (c: number) => r.c.filter(p => p[0] === c).map(p => parseFloat(p[1]));
    const k = N(r, 71, 3), U = g(40), xs = g(10), ys = g(20), ws = g(41), n = xs.length;
    if (n < k + 1 || U.length < n + k + 1) { const fx = g(11), fy = g(21); return fx.length > 1 ? fx.map((x, i) => pt(x, fy[i])) : null; }
    const at = (u: number, s: number) => {
      const d = Array.from({ length: k + 1 }, (_, j) => { const i = j + s - k, w = ws[i] ?? 1; return [xs[i] * w, ys[i] * w, w]; });
      for (let q = 1; q <= k; q++) for (let j = k; j >= q; j--) { const i = j + s - k, den = U[i + k - q + 1] - U[i], a = den ? (u - U[i]) / den : 0; d[j] = d[j].map((v, z) => (1 - a) * d[j - 1][z] + a * v); }
      return pt(d[k][0] / d[k][2], d[k][1] / d[k][2]);
    };
    const out: Pt[] = [];
    for (let s = k; s < n; s++) { if (U[s + 1] <= U[s]) continue; for (let i = 0; i < 16; i++) out.push(at(U[s] + ((U[s + 1] - U[s]) * i) / 16, s)); if (s === n - 1 || U[s + 1] >= U[n]) out.push(at(U[s + 1], s)); }
    return out.length > 1 ? out : null;
  };

  const edgeOfUse = (r: Rec) => { const h = S(r, 5).trim().toUpperCase(), e = edges.get(h); return !!e && !!edgeOf(e); };
  /** Các layout của file, kèm handle của BLOCK_RECORD chứa đối tượng. */
  const layouts = () => {
    const found: { l: Layout; rec: string; order: number; h?: string }[] = [];
    for (const r of secs.OBJECTS ?? []) {
      if (r.type !== 'LAYOUT') continue;
      const at = r.c.findIndex(p => p[0] === 100 && p[1].trim() === 'AcDbLayout'), a = r.c.findIndex(p => p[0] === 100 && p[1].trim() === 'AcDbPlotSettings');
      if (at < 0) continue;
      const plot: Rec = { type: '', c: r.c.slice(a + 1, at), sub: [] }, own: Rec = { type: '', c: r.c.slice(at + 1), sub: [] }, name = uni(S(own, 1)).trim(), raw = plot.c.filter(p => p[0] < 330 || p[0] >= 390).map(([c, v]): Pair => [c, v.trim()]);
      if (name.toLowerCase() === 'model') { if (N(plot, 44) > 0) doc.modelPage = raw; const c = rawCtb(raw); if (c && !isStb(c)) doc.setModelCtb(uni(c)); continue; }
      const sw = N(plot, 73) % 2 === 1, pw = N(plot, 44), ph = N(plot, 45), u0 = ((N(plot, 72) === 0 ? 25.4 : 1) * (N(plot, 142, 1) || 1)) / (N(plot, 143, 1) || 1), ok = pw > 0 && ph > 0;
      const l: Layout = { ...mkLayout(found.length + 1, name), fresh: true };
      if (ok) {
        const [w, h] = sw ? [ph, pw] : [pw, ph], lo = P(own, 10), hi = P(own, 11), fits = Math.abs((hi.x - lo.x) * u0 - w) < 1 && Math.abs((hi.y - lo.y) * u0 - h) < 1;
        // Gốc tọa độ là góc vùng in được: lùi lề và độ dời khi in để ra góc tờ giấy
        const c = rawCtb(raw);
        Object.assign(l, { w, h, u: u0, raw, ...(c && !isStb(c) && { ctb: uni(c) }), o: fits ? lo : pt(-((sw ? N(plot, 41) : N(plot, 40)) + N(plot, 46)) / u0, -((sw ? N(plot, 42) : N(plot, 41)) + N(plot, 47)) / u0) });
      }
      const hs = own.c.filter(p => p[0] === 330).map(p => p[1].trim().toUpperCase());
      found.push({ l, rec: hs[hs.length - 1] ?? '', order: N(own, 71), h: S(r, 5).trim().toUpperCase() });
    }
    // File đời cũ không có danh sách layout
    if (!found.length) found.push({ l: mkLayout(1, 'Layout1'), rec: blocks.get('*PAPER_SPACE')?.rec ?? '', order: 1 });
    found.sort((a, b) => a.order - b.order);
    doc.setLayouts(found.map(p => p.l));
    return found;
  };

  // Thứ tự vẽ của AutoCAD: đối tượng được xếp theo khóa trong SORTENTSTABLE, thiếu thì theo handle của chính nó
  const keys = new Map<string, number>(), hex = (s: string) => parseInt(s, 16);
  for (const r of secs.OBJECTS ?? []) if (r.type === 'SORTENTSTABLE') r.c.forEach(([c, v], i) => { if (c === 331 && r.c[i + 1]?.[0] === 5) keys.set(v.trim().toUpperCase(), hex(r.c[i + 1][1])); });
  const ordered = (rs: Rec[]) => {
    const hd = (r: Rec) => S(r, 5).trim().toUpperCase();
    if (!keys.size || !rs.some(r => keys.has(hd(r)))) return rs;
    return rs.map((r, i) => ({ r, i, k: keys.get(hd(r)) ?? hex(hd(r)) })).sort((a, b) => a.k - b.k || a.i - b.i).map(o => o.r);
  };
  const pages = layouts();
  { const rows = (t: string) => (secs.TABLES ?? []).filter(r => r.type === t && S(r, 2).trim()), hx = (r: Rec, k: number) => S(r, k).trim().toUpperCase(), us = rows('UCS'), at = new Map(us.map(r => [hx(r, 5), uni(S(r, 2)).trim()])), vs = rows('VIEW');
    const objs = new Map(vs.length ? (secs.OBJECTS ?? []).map(r => [hx(r, 5), r]) : []), KNOWN = new Set([5, 102, 330, 100, 280, 294, 300, 302]);
    if (us.length) doc.ucss = us.map(r => ({ name: uni(S(r, 2)).trim(), rec: plainRec(r.c) }));
    const acver = /\$ACADVER\s+1\s+(AC\d+)/.exec(text.slice(0, 5000))?.[1] ?? '';
    const hold = new HoldIn(secs.OBJECTS ?? [], secs.ENTITIES ?? [], secs.CLASSES ?? [], acver >= 'AC1032');
    if (vs.length) doc.views = vs.map(r => {
      const { link, lost } = hold.view(r.c);
      const d = objs.get(hx(r, 360)), kids = d ? d.c.flatMap(([k, v], i) => (k === 3 && [350, 360].includes(d.c[i + 1]?.[0]) ? [[v.trim(), objs.get(d.c[i + 1][1].trim().toUpperCase())] as const] : [])) : [], info = kids.find(k => k[0] === 'ADSK_XREC_VTRVIEWINFO')?.[1], home = info?.c.filter(p => p[0] === 330).map(p => pages.find(q => q.h === p[1].trim().toUpperCase())).find(Boolean), ucs = at.get(hx(r, 345)), snap = info ? uni(S(info, 302)).trim() : '', cat = info ? uni(S(info, 300)).trim() : '', mark = info && N(info, 294) === 1 ? (true as const) : undefined;
      // Nền, mặt cắt đi kèm: không giữ được thì phải báo. Trạng thái layer là một bộ thiết lập layer có tên
      if (lost || kids.some(k => k[0] !== 'ADSK_XREC_VTRVIEWINFO' && k[0] !== 'ADSK_XREC_VTR_ANNOSCALE_DATA') || info?.c.some(([k, v]) => !KNOWN.has(k) && !([290, 292, 293].includes(k) && v.trim() === '0'))) note(converted, tr('Khung nhìn có tên: bỏ phần kèm theo (nền, mặt cắt)'));
      return { name: uni(S(r, 2)).trim(), rec: plainRec(r.c), ...(ucs && { ucs }), ...(home && { tab: home.l.id }), ...(snap && { snap }), ...(cat && { cat }), ...(mark && { mark }), ...(link.length && { link }) };
    });
    if (hold.held.length) doc.held = hold.held;
    const sets = (secs.OBJECTS ?? []).filter(r => r.type === 'PLOTSETTINGS' && S(r, 1).trim()); if (sets.length) doc.setups = sets.map(r => { const c = r.c.slice(r.c.findIndex(p => p[0] === 100)), x = c.findIndex(p => p[0] === 1001); return { name: uni(S(r, 1)).trim(), c: (x < 0 ? c : c.slice(0, x)).filter(([k]) => !isH(k) && k !== 102).map(([k, v]): [number, string] => [k, uni(v).trim()]) }; }); }
  const all = nest(secs.ENTITIES ?? []), sheets = all.filter(r => N(r, 67));
  for (const r of ordered(sheets.length ? all.filter(r => !N(r, 67)) : all)) { conv(r, { m: null, depth: 0 }); (r as Span).drop?.(); }
  // Layout đang mở nằm trong ENTITIES, các layout khác nằm trong khối *Paper_Space0, 1...
  for (const { l, rec } of pages) {
    const home = [...blocks].find(([k, b]) => k.startsWith('*PAPER_SPACE') && b.rec === rec), main = home ? home[0] === '*PAPER_SPACE' : pages.length === 1;
    const mine = [...(home?.[1].recs ?? []), ...sheets.filter(r => { const o = S(r, 330).trim().toUpperCase(); return o && pages.some(p => p.rec === o) ? o === rec : main; })];
    // Khung nhìn đầu tiên của AutoCAD là chính tờ giấy, không phải khung người dùng vẽ
    const vs = mine.filter(r => r.type === 'VIEWPORT'), self = vs.find(r => N(r, 69) === 1) ?? vs[0], linked = new Set(vs.filter(r => N(r, 90) & 0x10000).map(r => S(r, 340).trim().toUpperCase()));
    edges = new Map(linked.size ? mine.filter(r => linked.has(S(r, 5).trim().toUpperCase())).map(r => [S(r, 5).trim().toUpperCase(), r]) : []);
    if (mine.length) l.fresh = undefined;
    doc.go(l.id);
    for (const r of ordered(mine)) if (r !== self && !edgeOfUse(r)) conv(r, { m: null, depth: 0 });
    doc.go(0);
  }
  // Khối có sẵn nhưng chưa chèn ở đâu vẫn được giữ
  for (const [k, b] of blocks) if (!k.startsWith('*') && !(isDep(k) && blocks.get(depOf(k))?.xref)) { const d = defOf(k); if (d && !doc.block(d.name)) doc.defineBlock(d); }
  const cur = uni(header.$CLAYER ?? '0');
  if (doc.layers.some(l => l.name === cur)) doc.setCurrent(cur);
  if (header.$PSTYLEMODE?.trim() === '0') note(converted, tr('Kiểu in theo tên (STB) chưa hỗ trợ: bản in giữ màu của đối tượng'));
  if (header.$TILEMODE === '0') { const p = pages.find(p => blocks.get('*PAPER_SPACE')?.rec === p.rec) ?? pages[0]; if (p && !p.l.fresh) doc.go(p.l.id); }
  // Chỉ theo được đối tượng vẽ ngoài khối; trỏ tới thứ khác thì bỏ cả phần của phần mềm đó và báo
  for (const x of xaims) for (let i = 0; i < x.length; ) { let j = i + 1; while (j < x.length && x[j][0] !== 1001) j++; if (aims(x.slice(i, j)).every(h => xids.has(h))) i = j; else { x.splice(i, j - i); strange(); } }
  // Handle không có trong file là đối tượng đã xóa (AutoCAD ghi như vậy ở lần lưu đầu); có mà không đọc được thì là -1
  let known: Set<string> | undefined; const inFile = (h: string) => (known ??= new Set(Object.values(secs).flatMap(l => (l ?? []).map(r => (r.c.find(p => p[0] === (r.type === 'DIMSTYLE' ? 105 : 5))?.[1] ?? '').trim().toUpperCase())))).has(h), refAt = (h: string) => ids.get(h) ?? (/^0+$/.test(h) || !inFile(h) ? 0 : -1);
  if (ex.fields) for (const e of doc.every()) { const n = linkRefs(e, refAt); if (n !== e) { doc.replace(e.id, n); if (fieldsOf(n).some(f => refsIn(f.t).includes(-1))) noField(); } }
  if (ex.fields) for (const b of doc.blocks) { const ents = b.ents.map(e => { const n = reRef(linkRefs(e, refAt), i => (i === -1 ? undefined : i)); if (fieldsOf(n).length < fieldsOf(e).length) noField(); return n; }); if (ents.some((e, i) => e !== b.ents[i])) doc.redefine(b.name, ents); }
  bonded(null, i => doc.get(i), (i, e) => doc.replace(i, e));
  doc.mlStyles = [...mlRead.values()].filter(s => s.name.toUpperCase() !== 'STANDARD');
  if (grpRecs.length) doc.setGroups([...grpRecs.flatMap((r, i) => {
    const members = r.c.filter(p => p[0] === 340).flatMap(p => inGrp.get(p[1].trim().toUpperCase()) ?? []), anon = !!N(r, 70), desc = uni(S(r, 300)).trim();
    return members.length ? [{ name: grpNames.get(S(r, 5).trim().toUpperCase()) || `*A${i + 1}`, ...(desc && { desc }), ...(anon && { anon }), ...(!N(r, 71, 1) && { off: true }), ids: [...new Set(members)] }] : [];
  })]); // rồi tới các bộ nét của MLINE
  for (const ids of mlSets) doc.addGroup(ids);
  // Từ điển ACAD_LAYERSTATES của bảng layer: mỗi bộ thiết lập là một XRECORD, từng layer bắt đầu bằng mã 330
  const objAt = (h: string) => objs.find(r => S(r, 5).trim().toUpperCase() === h.trim().toUpperCase()), inDict = (d: Rec | undefined) => { const out: [string, string][] = []; let n = ''; for (const [c, v] of d?.c ?? []) if (c === 3) n = uni(v).trim(); else if ((c === 350 || c === 360) && n) { out.push([n, v.trim()]); n = ''; } return out; };
  const dicts = objs.filter(r => r.type === 'DICTIONARY'), dict = (name: string) => { for (const r of dicts) { const e = inDict(r).find(([n]) => n === name); if (e) return objAt(e[1]); } return undefined; };
  const states = inDict(dict('ACAD_LAYERSTATES')).flatMap(([name, h]): LayerState[] => {
    const r = objAt(h), c = r?.c ?? [], z = c.findIndex(p => p[0] === 1001), exact = new Map<string, Color>(); if (!r) return [];
    if (z >= 0) for (let i = z; i + 1 < c.length; i++) if (c[i][0] === 1005 && c[i + 1][0] === 1071) exact.set(c[i][1].trim().toUpperCase(), '#' + (parseInt(c[i + 1][1], 10) & 0xffffff).toString(16).padStart(6, '0'));
    const top = c.slice(c.findIndex(p => p[0] === 100) + 1, z < 0 ? undefined : z), T = (k: number) => top.find(p => p[0] === k)?.[1].trim() ?? '', layers: LayerState['layers'] = []; let l: LayerState['layers'][number] | null = null;
    for (const [k, v] of top) {
      if (k === 330) { const n = layerName.get(v.trim().toUpperCase()); l = n ? { ...mkLayer(n), ...(exact.has(v.trim().toUpperCase()) && { color: exact.get(v.trim().toUpperCase())! }) } : null; if (l) layers.push(l); continue; }
      if (!l) continue; const n = parseInt(v, 10);
      if (k === 90) { l.visible = !(n & 1); l.locked = !!(n & 4); if (n & 2) l.frozen = true; if (!(n & 8)) l.noPlot = true; } else if (k === 62) { if (typeof l.color === 'number') l.color = Math.abs(n) || 7; } else if (k === 420) l.color = '#' + (n & 0xffffff).toString(16).padStart(6, '0'); else if (k === 370) l.lw = n; else if (k === 331) l.ltype = (ltAt.get(v.trim().toUpperCase()) ?? 'CONTINUOUS').toUpperCase();
    }
    const mask = parseInt(T(91), 10), desc = uni(T(301)); return layers.length ? [{ name, ...(desc && { desc }), ...(T(302) && { current: uni(T(302)) }), ...(Number.isFinite(mask) && mask !== 1023 && { mask }), layers }] : [];
  });
  if (states.length) doc.setStates(states);
  // Biến của bản vẽ không có trong phần đầu
  for (const [n, h] of inDict(dict('AcDbVariableDictionary'))) { const k = ({ DIMLAYER: 'dim', HPLAYER: 'hatch' } as const)[n.toUpperCase()]; if (!k) continue; const v = uni(S(objAt(h) ?? { type: '', c: [], sub: [] }, 1)).trim(); if (v && v !== '.') doc.setLayerFor(k, doc.layers.find(l => l.name.toLowerCase() === v.toLowerCase())?.name ?? v); }
  const rv = objs.find(r => r.type === 'RASTERVARIABLES'); if (rv) { const v = N(rv, 70, 1); doc.setImageFrame(v === 0 || v === 2 ? v : 1); }
  const wv = objs.find(r => r.type === 'WIPEOUTVARIABLES'); if (wv) { const v = N(wv, 70, 1); doc.setWipeFrame(v === 0 || v === 2 ? v : 1); }
  doc.settle();
  return { doc, skipped, converted };
}

/** Chữ ghi ra file: xuống dòng thành ^J, tab thành ^I. Tên thì dùng plainName. */
const esc = (s: string) => s.replace(/\^/g, '^ ').replace(/\r?\n|\r/g, '^J').replace(/\t/g, '^I').replace(/[^\x20-\x7e]/g, c => '\\U+' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));
/** Tên lấy từ bản vẽ tham chiếu (XREF|TÊN) không được phép đứng riêng trong file: đổi như lệnh BIND của AutoCAD. */
const oneLine = (s: string) => esc(s.replace(/[\r\n]+/g, ' ')), plainName = (s: string) => oneLine(s.replace(/\|/g, '$0$'));
const f = (v: number) => { const s = v.toFixed(10).replace(/0+$/, ''); return s.endsWith('.') ? s + '0' : s === '-0.0' ? '0.0' : s; };

/** Tỷ lệ trong khung vùng che: giữ đủ chữ số vì còn nhân với cỡ khung. */
const fine = (v: number) => { const s = v.toFixed(16).replace(/0+$/, ''); return s.endsWith('.') ? s + '0' : s; };
/** Số đối tượng AutoCAD phải đếm được trong file ghi ra, ở mọi không gian, không kể khung nhìn. */
export const countDxf = (doc: Doc) => doc.every().reduce((n, e) => n + (e.type === 'viewport' ? (e.clip && e.sp ? 1 : 0) : e.type === 'leader' && e.old ? e.arms.reduce((k, a) => k + a.lines.length, 0) + (e.text ? 1 : 0) : 1), doc.held.filter(o => o.t === SECTION).length);

/** pathTo: đường dẫn cần ghi cho một bản vẽ tham chiếu hay ảnh. */
/** Biến HEADER ghi lại nguyên văn: AutoCAD 2004 trở lên đều hiểu, không trỏ tới đối tượng nào. */
const KEEP = new Set('LASTSAVEDBY FINGERPRINTGUID ORTHOMODE REGENMODE FILLMODE QTEXTMODE MIRRTEXT ATTMODE TEXTSIZE TRACEWID DISPSILH LIMMIN LIMMAX LIMCHECK LUNITS LUPREC SKETCHINC FILLETRAD AUNITS AUPREC ELEVATION PELEVATION THICKNESS CHAMFERA CHAMFERB CHAMFERC CHAMFERD SKPOLY TDCREATE TDUCREATE TDINDWG TDUSRTIMER USRTIMER ANGBASE ANGDIR PDMODE PDSIZE PLINEWID SPLFRAME SPLINETYPE SPLINESEGS SURFTAB1 SURFTAB2 SURFTYPE SURFU SURFV UCSNAME UCSORG UCSXDIR UCSYDIR PUCSNAME PUCSORG PUCSXDIR PUCSYDIR USERI1 USERI2 USERI3 USERI4 USERI5 USERR1 USERR2 USERR3 USERR4 USERR5 WORLDVIEW SHADEDGE SHADEDIF MAXACTVP PINSBASE PLIMCHECK PLIMMIN PLIMMAX UNITMODE VISRETAIN PLINEGEN TREEDEPTH CMLJUST CMLSCALE PROXYGRAPHICS MEASUREMENT ENDCAPS JOINSTYLE LWDISPLAY STYLESHEET XEDIT EXTNAMES PSVPSCALE OLESTARTUP SORTENTS INDEXCTL HIDETEXT XCLIPFRAME HALOGAP OBSCOLOR OBSLTYPE INTERSECTIONDISPLAY INTERSECTIONCOLOR DIMASSOC PROJECTNAME DIMASO DIMSHO'.split(' '));
/** Giá trị nhiều dòng ghi bằng ^J. */
const encProp = esc;
function readHead(doc: Doc, heads: [string, Pair[]][]) {
  const info: DwgProps = { custom: [] }, vars: Doc['vars'] = {}; let tag: string | null = null;
  for (const [k, ps] of heads) {
    const n = k.slice(1).toUpperCase(), v = ps[0]?.[1] ?? '', std = STD.find(s => s[0].toUpperCase() === n);
    if (n === 'CUSTOMPROPERTYTAG') tag = uni(v); else if (n === 'CUSTOMPROPERTY') { if (tag !== null) info.custom.push([tag, uni(v)]); tag = null; }
    else if (std) { if (v) info[std[0]] = uni(v); }
    else if (n === 'CECOLOR') { const c = parseInt(v, 10), rgb = ps.find(p => p[0] === 420); doc.color = rgb ? '#' + (parseInt(rgb[1], 10) & 0xffffff).toString(16).padStart(6, '0') : c >= 0 && c < 256 ? c : undefined; }
    else if (n === 'CELTYPE') { const l = uni(v).trim().toUpperCase(), own = Object.keys(doc.ltypes).find(x => x.toUpperCase() === l); doc.ltype = l === 'BYBLOCK' ? l : own; }
    else if (n === 'CELTSCALE') { const x = parseFloat(v); doc.lts = x > 0 && x !== 1 && Number.isFinite(x) ? x : undefined; }
    else if (n === 'CMLSTYLE') doc.mlCur = uni(v).trim() || 'STANDARD';
    else if (n === 'CELWEIGHT') { const w = parseInt(v, 10); doc.lw = w === -2 || w === -3 ? w : w >= 0 ? nearLw(w) : undefined; }
    else if (KEEP.has(n) && ps.length) vars[n] = n === 'XCLIPFRAME' ? [[280, ps[0][1]]] : ps; // bản 2004, 2007 ghi bằng mã 290; để nguyên thì AutoCAD từ chối file của bản mới hơn
  }
  if (info.custom.length || STD.some(s => info[s[0]])) doc.setInfo(info);
  doc.vars = vars;
}
export function writeDxf(doc: Doc, pathTo: (x: Ref, img: boolean) => string = x => refPath(x, doc.path)): string {
  const out: string[] = [];
  let handle = 0x100;
  // Bản vẽ tham chiếu chỉ ghi đường dẫn; tên TEN|LAYER đi kèm khối TEN thì được giữ nguyên
  const live = new Set<BlockDef>(); { const see = (es: readonly Entity[]) => { for (const e of es) if (e.type === 'insert' && !live.has(e.def)) { live.add(e.def); see(e.def.ents); } }; see(doc.every()); for (const b of doc.blocks) if (!b.of) see(b.ents); }
  const blocks = doc.blocks.filter(b => !b.xref && (!b.of || live.has(b))), mine = doc.blocks.filter(b => b.xref), own = new Set(mine.map(b => b.name.toLowerCase()));
  // Xref lồng cũng có trong danh sách khối, như AutoCAD, để layer của nó có chỗ dựa
  const deep = [...new Map(mine.flatMap(b => [...inner(b)])).values()].filter(b => !doc.block(b.name)); deep.forEach(b => own.add(b.name.toLowerCase()));
  const dep = (s: string) => isDep(s) && own.has(depOf(s).toLowerCase()), nameOf = (s: string) => (dep(s) ? oneLine(s) : plainName(s));
  const H = () => (handle++).toString(16).toUpperCase();
  const w = (...xs: (string | number)[]) => { for (let i = 0; i < xs.length; i += 2) out.push(String(xs[i]), String(xs[i + 1])); };
  const xy = (c: number, p: Pt) => w(c, f(p.x), c + 10, f(p.y), c + 20, '0.0');
  // Khung nhìn chỉ có nghĩa trên giấy
  const ents = doc.list(0).filter(e => e.type !== 'viewport'), every = [...ents, ...doc.layouts.flatMap(l => doc.list(l.id))], dims = [...every, ...blocks.flatMap(b => b.ents)].filter(e => e.type === 'dim') as (Entity & DimS)[];
  const styleName = (d: DimS) => `HERONCAD_${String(d.h).replace('.', '_')}_${d.dec}${d.st && d.st.name !== 'Standard' ? '_' + d.st.name : ''}${d.lf !== undefined && d.lf !== 1 ? `_L${f(d.lf).replace('.', '_')}` : ''}`;
  const tolStyle = (e: InsertS) => ({ h: Number((e.def.tol!.h * Math.abs(e.sx)).toFixed(6)), dec: 2, ...(e.def.tol!.st && { st: e.def.tol!.st }) }) as DimS;
  const all = [...every, ...blocks.flatMap(b => b.ents)], leads = all.filter(e => e.type === 'leader') as (Entity & LeadS)[], leadStyle = (e: LeadS) => ({ h: Number(e.z.toFixed(6)), dec: 2 }) as DimS;
  const styles = new Map([...dims.filter(d => !d.ds), ...all.flatMap(e => (e.type === 'insert' && e.def.tol ? [tolStyle(e)] : e.type === 'leader' && e.old ? [leadStyle(e)] : []))].map(d => [styleName(d), d]));
  // Trong file của AutoCAD, ô và chữ của nó trong hình bảng dùng chung một trường, trường thuộc về chữ. Để trường riêng ở ô thì AutoCAD xóa nó khi lưu thành DWG
  const inCell = new Map<object, { c: Cell; t: Tab }>();
  // Mỗi bảng một khối ẩn danh; bảng bị lật hoặc co lệch chỉ ghi được thành khối thường
  const tabs = new Map<object, { name: string; rec: string; def: BlockDef }>(), odd = new Map<object, BlockDef>();
  for (const e of all) if (isTab(e)) if (plainTab(e)) { const d = Math.abs(e.sx - 1) < 1e-12 ? e.def : tabDef(scaleTab(e.def.tab, e.sx)) as typeof e.def, def = turned(d, e.rot); for (const [k, c] of cellTexts(d)) { const x = def.ents[k]; inCell.set(x, { c, t: d.tab }); } tabs.set(e, { name: `*T${tabs.size + 1}`, rec: H(), def }); } else { let i = odd.size + 1; while (doc.block(`BANG_${i}`)) i++; odd.set(e, { ...e.def, name: `BANG_${i}`, tab: undefined }); }
  // Handle phải biết trước: đối tượng được trường trỏ tới, định nghĩa thuộc tính của khối nằm trong ô bảng
  const fixed = new Map<object, string>();
  for (const id of new Set(all.flatMap(fieldsOf).flatMap(x => refsIn(x.t)))) { const e = doc.get(id); if (e) fixed.set(e, H()); }
  const xdOf = (p: Props) => [p.xd, ...((p as Entity).type === 'insert' ? (p as Entity & InsertS).att ?? [] : []).map(a => a.xd)];
  for (const e of all) for (const x of xdOf(e)) if (x) for (const id of aimed(x, doc)) { const o = doc.get(id); if (o && !fixed.has(o) && o.type !== 'viewport' && !(o.type === 'leader' && o.old)) fixed.set(o, H()); }
  for (const { def } of tabs.values()) for (const c of def.tab!.cells.flat()) if (c.blk) for (const e of doc.block(c.blk.def.name)?.ents ?? []) if (e.type === 'text' && e.tag && !fixed.has(e)) fixed.set(e, H());
  // Trong mỗi không gian hay khối có gạch liên kết, handle được cấp trước theo đúng thứ tự vẽ: bảng SORTENTSTABLE coi đối tượng không có trong bảng là xếp theo handle
  /** Hình cùng khối theo số trong trường, của khối và của khối hình từng bảng trong đó; scope: của khối đang ghi. */
  const scopes = new Map<object, Map<number, Entity>>(); let scope: Map<number, Entity> | undefined;
  const slots = new Map<object, string[]>(), nTied = (l: readonly Entity[]) => l.some(e => e.type === 'hatch' && e.bond), twice = new Set<object>();
  { const seen = new Set<object>(), lists = [ents, ...doc.layouts.map(l => doc.list(l.id)), ...blocks.map(b => b.ents)]; for (const l of lists) for (const e of l) if (seen.has(e)) twice.add(e); else seen.add(e);
    // Trường trong khối trỏ tới hình cùng khối
    for (const b of blocks) { let m: Map<number, Entity> | undefined; for (const e of b.ents) for (const i of fieldsOf(e).flatMap(x => refsIn(x.t))) if (isLocal(i)) { m ??= new Map(b.ents.map(e => [local(e.id), e])); const o = m.get(i); if (o && !twice.has(o) && !fixed.has(o)) fixed.set(o, H()); } if (m) for (const e of b.ents) { scopes.set(b, m); if (tabs.has(e)) scopes.set(tabs.get(e)!, m); } }
    for (const l of lists) if (nTied(l) && !(twice.size && l.some(e => twice.has(e)))) for (const e of l) { const n = e.type === 'viewport' ? 2 : e.type === 'leader' && e.old ? e.arms.reduce((k, a) => k + a.lines.length, 1) : 1, hs = Array.from({ length: n }, H); slots.set(e, hs); if (n === 1) fixed.set(e, hs[0]); } }
  const ties = new Map<object, Entity[][]>(), ofEdge = new Map<object, string[]>();
  { const tie = (l: readonly Entity[], get: (id: number) => Entity | undefined) => { for (const e of l) if (e.type === 'hatch' && e.bond) { const b = boundOf(e, get); if (!b || twice.has(e) || b.flat().some(x => twice.has(x))) continue; ties.set(e, b); const h = fixed.get(e) ?? H(); fixed.set(e, h); for (const x of new Set(b.flat())) { if (!fixed.has(x)) fixed.set(x, H()); const o = ofEdge.get(x); if (o) o.push(h); else ofEdge.set(x, [h]); } } };
    tie(every, i => doc.get(i)); for (const b of blocks) if (b.ents.some(e => e.type === 'hatch' && e.bond)) { const m = new Map(b.ents.map(e => [e.id, e])); tie(b.ents, i => m.get(i)); } }
  // Kích thước liên kết: đối tượng DIMASSOC trỏ tới hình, và hình báo lại cho nó khi đổi
  const pinned = new Map<object, { h: string; o: AssocOut; dict?: string }>();
  { const tie = (l: readonly Entity[], get: (id: number) => Entity | undefined) => { for (const d of l) if (d.type === 'dim' && d.bond && !twice.has(d)) {
      for (const e of usedBy(d.bond, get)) if (!fixed.has(e) && !twice.has(e)) fixed.set(e, H());
      const o = writeAssoc(d as DimE, get, e => (twice.has(e) ? undefined : fixed.get(e)), f); if (!o) continue; const h = H(); pinned.set(d, { h, o }); if (!fixed.has(d)) fixed.set(d, H()); for (const e of [d, ...o.on]) { const l = ofEdge.get(e); if (l) l.push(h); else ofEdge.set(e, [h]); }
    } };
    tie(every, i => doc.get(i)); for (const b of blocks) if (b.ents.some(e => e.type === 'dim' && e.bond)) { const m = new Map(b.ents.map(e => [e.id, e])); tie(b.ents, i => m.get(i)); } }
  // Đường bao phải đứng trước gạch của nó trong file: gặp đường bao nạp sau, AutoCAD dò lại vùng theo khung nhìn lúc mở và có khi làm mất liên kết hoặc mất lỗ.
  // Gạch thường vẽ dưới đường bao nên được dời xuống sau, còn thứ tự vẽ thật ghi trong SORTENTSTABLE.
  const sorts = new Map<string, { dict: string; h: string; pairs: [string, string][] }>();
  const queue = (es: readonly Entity[]): { list: readonly Entity[]; moved: Set<Entity> } => {
    if (!es.some(e => ties.has(e))) return { list: es, moved: new Set() };
    const at = new Map(es.map((e, i) => [e, i])), to = es.map((e, i) => { const b = ties.get(e); let m = i; for (const l of b ?? []) for (const x of l) m = Math.max(m, at.get(x) ?? -1); return m; }), moved = new Set<Entity>();
    let end = -1; const from = to.map((t, i) => (t > i ? i : Infinity)); for (let i = 0; i < es.length; i++) { if (from[i] === i) end = Math.max(end, to[i]); if (i <= end) moved.add(es[i]); }
    return { list: es.map((e, i) => ({ e, i, t: to[i] })).sort((a, b) => a.t - b.t || (a.t > a.i ? 1 : 0) - (b.t > b.i ? 1 : 0) || a.i - b.i).map(o => o.e), moved };
  };
  const sorted = (es: readonly Entity[], rec: string) => { if (!sorts.has(rec) && queue(es).moved.size) sorts.set(rec, { dict: H(), h: H(), pairs: [] }); };
  let got: { rec: string; hs: string[] } | null = null;
  // Khối động: tham số trỏ tới đối tượng trong khối bằng handle nên handle của chúng cũng phải biết trước
  for (const b of blocks) if (b.dyn || b.of) for (const e of b.ents) if (e.tie && !fixed.has(e) && !twice.has(e) && !(e.type === 'leader' && e.old)) fixed.set(e, H());
  /** Ghi các đối tượng của một không gian hay khối. */
  const spill = (es: readonly Entity[], rec: string, one: (e: Entity) => void) => {
    const { list, moved } = queue(es), s = sorts.get(rec);
    for (const e of list) { if (!s) { one(e); continue; } got = { rec, hs: [] }; one(e); const hs = got.hs, k = slots.get(e); got = null; hs.forEach((h, i) => { const key = k?.[i] ?? h; if (moved.has(e) || key !== h) s.pairs.push([h, key]); }); }
  };
  const xdNow = (x: XD) => xdOut(x, doc, id => { const o = doc.get(id); return o && fixed.get(o); });
  const hOf = (p: object) => fixed.get(p) ?? H();
  const blk = new Map<object, { name: string; rec: string }>(dims.map((d, i) => [d, { name: `*D${i + 1}`, rec: H() }]));
  const recs = new Map([...doc.blocks.filter(b => !b.tol && (!b.of || live.has(b))), ...deep, ...odd.values()].map(b => [b, H()]));
  const MS = H(), PS = H(), plotDict = H(), plotNormal = H(), texts = new Map(doc.styles.map(s => [s, H()])), std = doc.styles.find(s => s.name.toLowerCase() === 'standard') ?? doc.styles[0];
  // Đầu mũi tên khác loại đặc là một khối tên bắt đầu bằng gạch dưới; file chưa có khối đó thì tạo
  const tips = new Map<string, string>(), tipDefs: { name: string; rec: string; r: number; k?: string }[] = [], TIPS: Record<string, [string, number]> = { _DOT: ['_Dot', 0.5], _DOTSMALL: ['_DotSmall', 0.125], [NO_TIP]: ['_None', 0] };
  const TICK = (k: string) => tipShape(k, pt(0, 0), pt(-1, 0), 1), dimUsed = [...doc.dimStyles]; for (const d of dims) if (d.ds && !dimUsed.some(s => s.name.toLowerCase() === d.ds!.name.toLowerCase())) dimUsed.push(d.ds);
  const tipsIn = (s: DimOver) => [s.blk, s.blk1, s.blk2, s.ldr].filter((x): x is string => !!x), late = [...dimUsed, ...dims.map(d => d.ov ?? {})].some(s => s.fxlon || 'lt' in s || 'jog' in s || s.keep || s.arcsym), ltH = new Map<string, string>();
  for (const k of [...leads.map(e => e.tip?.toUpperCase()), ...dimUsed.flatMap(tipsIn), ...dims.flatMap(d => (d.ov ? tipsIn(d.ov) : []))]) {
    if (!k || tips.has(k)) continue;
    const b = doc.block(k), own = b && recs.get(b);
    if (own) tips.set(k, own); else if (TIPS[k]) { const rec = H(); tips.set(k, rec); tipDefs.push({ name: TIPS[k][0], rec, r: TIPS[k][1] }); } else if (tipName(k) !== k) { const rec = H(); tips.set(k, rec); tipDefs.push({ name: tipName(k), rec, r: 0, k }); }
  }
  const byBlock = H(), mlStyle = H(), mlDict = H(), layerH = new Map(doc.layers.map(l => [l.name, H()]));
  // Bản vẽ chưa đụng tới layout thì để AutoCAD tự tạo Layout1. Layout đang mở (hoặc đầu tiên) giữ tên khối *Paper_Space
  const plain = doc.layouts.length === 1 && doc.layouts[0].fresh && !doc.layouts[0].raw && !doc.layouts[0].ctb && !doc.modelCtb && doc.layouts[0].name === 'Layout1' && !doc.modelPage && every.length === ents.length, first = doc.layout ?? doc.layouts[0], layDict = H(), modelLay = H();
  const pages = plain ? [] : [first, ...doc.layouts.filter(l => l !== first)].map((l, i) => ({ l, h: H(), rec: i ? H() : PS, block: i ? `*Paper_Space${i - 1}` : '*Paper_Space' }));
  sorted(ents, MS); for (const p of pages) sorted(doc.list(p.l.id), p.rec); for (const [b, rec] of recs) if (!b.xref) sorted(b.ents, rec);
  const ko = new KeepOut(w, H), kept = new Map<BlockDef, { map: Map<string, string>; dict: string; roots: [string, string][] }>(), xdictOf = new Map<string, string>([...sorts].map(([r, s]) => [r, s.dict]));
  // Khối gốc trước, rồi các biến thể có mạng ràng buộc riêng: biến thể dùng chung bảng handle với khối gốc vì ràng buộc của nó trỏ sang tham số của khối gốc
  const keepOf = (b: BlockDef) => b.dyn ?? b.net, group = new Map<Keep, { ks: Keep[]; map: Map<string, string> }>();
  for (const [b, rec] of [...recs].sort((x, y) => +!x[0].dyn - +!y[0].dyn)) {
    const k = keepOf(b), home = b.dyn ? undefined : (b.of && group.get((doc.block(b.of.name) ?? b.of).dyn!)); if (!k || b.xref || (!b.dyn && (!home || home.ks[0].h !== k.to))) continue;
    const own = new Map<string, string>(), byH = new Map(b.ents.flatMap(e => (e.tie?.d === k.h ? [[e.tie.h, e] as const] : []))); for (const [h, e] of byH) { const n = fixed.get(e); if (n) own.set(h, n); }
    if (home && !ko.whole(k, new Map([...home.map, ...own]))) continue;
    const map = home?.map ?? new Map<string, string>(), dict = xdictOf.get(rec) ?? H(); map.set(k.h, rec).set(k.x, dict); xdictOf.set(rec, dict); for (const [h, n] of own) if (!map.has(h)) map.set(h, n);
    if (home) home.ks.push(k); else group.set(k, { ks: [k], map });
    kept.set(b, { map, dict, roots: ko.plan(k, map) });
    const mine = new Set(k.raws.map(o => up(o.c.find(p => p[0] === 5)?.[1] ?? ''))), on = (e: Entity, h: string) => ofEdge.get(e)?.includes(h), add = (e: Entity, h: string) => { if (!on(e, h)) ofEdge.set(e, [...(ofEdge.get(e) ?? []), h]); };
    for (const e of byH.values()) for (const h of e.tie!.re ?? []) { const me = mine.has(h) && map.get(h); if (me) add(e, me); }
    for (const [h, me] of ko.links(k, map)) { const e = byH.get(h); if (e) add(e, me); }
  }
  for (const g of group.values()) ko.chain(g.ks, g.map);
  const net = ko.net([...kept].map(([b, k]) => ({ k: keepOf(b)!, map: k.map })));
  const recOf = (d: BlockDef) => recs.get(d) ?? recs.get(doc.block(d.name)!), reps: { id: string; e: InsertS; dict: string }[] = [];
  let sheet = '';
  const styleH = (s?: TextStyle) => texts.get(s ?? std) ?? texts.get(std)!, styleN = (t: Styled) => nameOf((t.st ?? std).name);
  const byRef = (id: number) => (isLocal(id) ? scope?.get(id) : doc.get(id));
  const xt = new TabOut({ w, H, esc, f, styleN: st => styleN({ st }), recOf: d => recs.get(d) ?? recs.get(doc.block(d.name)!), refOf: id => { const e = byRef(id); return e && fixed.get(e); }, attOf: (d, tag) => { const e = doc.block(d.name)?.ents.find(e => e.type === 'text' && e.tag === tag); return e && fixed.get(e); }, env: { ...doc.env(), get: byRef } });

  const layTab = H(), layXd = doc.states.length ? H() : '';
  const table = (name: string, rows: ((owner: string) => void)[], extra?: () => void) => {
    const h = name === 'LAYER' ? layTab : H();
    w(0, 'TABLE', 2, name, 5, h, ...(name === 'LAYER' && layXd ? [102, '{ACAD_XDICTIONARY', 360, layXd, 102, '}'] : []), 330, 0, 100, 'AcDbSymbolTable', 70, rows.length); extra?.();
    rows.forEach(r => r(h));
    w(0, 'ENDTAB');
  };
  const row = (type: string, cls: string, name: string, h = H()) => (o: string) =>
    w(0, type, type === 'DIMSTYLE' ? 105 : 5, h, ...(xdictOf.has(h) ? [102, '{ACAD_XDICTIONARY', 360, xdictOf.get(h)!, 102, '}'] : []), 330, o, 100, 'AcDbSymbolTableRecord', 100, cls, 2, nameOf(name));

  const grpOut = doc.groups.map(g => ({ g, h: H(), hs: [] as string[] })), grpOf = new Map<object, typeof grpOut>();
  for (const o of grpOut) for (const i of o.g.ids) { const e = doc.get(i)!, l = grpOf.get(e); if (l) l.push(o); else grpOf.set(e, [o]); }
  const imgs = new Map<string, { h: string; d: ImgDef; name: string; /** Ảnh dùng nó và bộ báo đổi đi kèm. */ on: [string, string][] }>();
  const common = (e: Props, owner: string, h = hOf(e), by?: string, xd?: string) => {
    const gs = grpOf.get(e), hs = ofEdge.get(e); gs?.forEach(g => g.hs.push(h)); if (got?.rec === owner) got.hs.push(h);
    w(5, h); if (xd) w(102, '{ACAD_XDICTIONARY', 360, xd, 102, '}'); if (by || gs || hs) w(102, '{ACAD_REACTORS', ...(by ? [330, by] : []), ...(hs ?? []).flatMap(x => [330, x]), ...(gs ?? []).flatMap(g => [330, g.h]), 102, '}');
    w(330, owner, 100, 'AcDbEntity'); if (sheet) w(67, 1, 410, esc(sheet));
    w(8, nameOf(e.layer));
    if (e.ltype) w(6, e.ltype === 'BYBLOCK' ? 'ByBlock' : nameOf(e.ltype));
    if (e.color !== undefined) { w(62, nearestAci(e.color)); if (typeof e.color === 'string') w(420, parseInt(e.color.slice(1), 16)); }
    if (e.lw !== undefined) w(370, e.lw);
    if (e.lts !== undefined) w(48, f(e.lts));
    if (e.inv) w(60, 1);
    if (e.tra !== undefined) w(440, e.tra);
  };
  const cutOut: { id: string; hs: string[]; e: InsertS; more?: (string | number)[] }[] = [];
  const attrib = (type: 'ATTRIB' | 'ATTDEF', a: TextS & { tag: string }, p: Props, owner: string) => {
    const long = a.mt || a.rich || a.s.includes('\n'), id = hOf(p); w(0, type); common(p, owner, id, undefined, xt.attach(a, id)); w(100, 'AcDbText'); xy(10, a.p); w(40, f(a.h), 1, esc(long ? a.s.split('\n')[0] : codeOf(a)), 50, f(a.rot * R), 41, f(a.wf ?? 1), 51, f(a.ob ?? 0), 7, styleN(a), 72, a.ha);
    if (a.ha || a.va) xy(11, a.p);
    w(100, type === 'ATTDEF' ? 'AcDbAttributeDefinition' : 'AcDbAttribute');
    if (type === 'ATTDEF') w(3, esc(a.prompt ?? ''));
    if (a.fix || long) w(280, 0); w(2, esc(a.tag), 70, (a.hid ? 1 : 0) + (a.md ?? 0), 74, a.va); if (a.fix || long) w(280, a.fix ? 1 : 0);
    if (long) { const { tag, prompt, fld, ...t } = a, top = mtop(t); framed = true; w(71, type === 'ATTRIB' ? 2 : 4, 72, 0); xy(11, top); w(101, 'Embedded Object'); xy(10, top); mbody(t); } // chỗ này chỉ có từ bản 2018
  };
  const topOf = (e: TextS) => (e.va === 3 ? e.p : add(e.p, mul(polar(pt(0, 0), 1, e.rot + Math.PI / 2), textBox(e).y1))); // MTEXT trong đường dẫn luôn căn theo đỉnh
  const codeOut = (raw: string) => [...raw.matchAll(/\\U\+[0-9A-Fa-f]{4}|\\[\s\S]|[\s\S]/gu)].map(([c]) => (c === '\n' ? '^J' : esc(c)));
  const mcode = (e: TextS) => {
    const r = richOut(e); if (r) return codeOut(r.raw);
    const cs = [...e.s].map(c => (c === '\n' ? '\\P' : '\\{}'.includes(c) ? '\\' + c : esc(c))), st = e.st ?? std, wf = e.wf ?? 1, ob = e.ob ?? 0;
    if (e.ff) cs.unshift(esc(e.ff));
    if (wf !== st.wf) cs.unshift(`\\W${wf};`);
    if (ob !== st.ob) cs.unshift(`\\Q${ob};`);
    return cs;
  };
  const mtop = (e: TextS) => (e.va === 0 ? add(e.p, mul(polar(pt(0, 0), 1, e.rot + Math.PI / 2), e.h)) : e.p); // MTEXT không có căn theo đường chân: đổi sang căn đỉnh
  let framed = false; // khung chữ chỉ có từ AutoCAD 2018: ghi bản cũ hơn thì AutoCAD từ chối cả file
  const mtext = (e: TextS, p: Props, owner: string, h = hOf(p), by?: string) => {
    const cf = inCell.get(e);
    w(0, 'MTEXT'); common(p, owner, h, by, cf ? xt.attachCell(cf.c, h, owner, cf.t) : xt.attach({ s: e.s, fld: fldOut(e) }, h, true)); w(100, 'AcDbMText'); xy(10, mtop(e)); mbody(e);
  };
  const mbody = (e: TextS) => {
    const r = richOut(e), q = frameOut(e); w(40, f(r?.h ?? e.h), 41, f(q.w), 71, [0, 6, 3, 0][e.va] + e.ha + 1, 72, 1);
    let buf = '';
    for (const c of mcode(e)) { if (buf.length + c.length > 249) { w(3, buf); buf = ''; } buf += c; }
    w(1, buf, 7, styleN(e), 50, f(e.rot * R)); if (q.gap !== 1 || q.exact) w(73, q.exact ? 2 : 1, 44, f(q.gap));
    if (e.bg) { const { on, k, c, tra } = e.bg; if (on & 16) framed = true; w(90, on, 63, on & 2 ? 256 : nearestAci(c ?? 7)); if (typeof c === 'string') w(421, parseInt(c.slice(1), 16)); w(45, f(k), 441, tra ?? 0); }
  };
  const BY_BLOCK = -1056964608, BY_LAYER = -1073741824;
  const mleader = (e: LeadS, p: Props, owner: string) => {
    const t = e.text, a0 = e.arms[0], o = a0.lines[0][0], tip = e.tip && tips.get(e.tip.toUpperCase()), h = (t && richOut(t)?.h) ?? t?.h ?? e.z, end = landEnd(a0), at = t ? topOf(t) : end, u = t ? polar(pt(0, 0), 1, t.rot) : pt(1, 0);
    const gap = t ? Math.max(0, Math.min(...e.arms.map(a => { const b = bbox({ ...t, rot: 0 }), x = landEnd(a).x; return a.u.x < 0 ? x - b.x1 : b.x0 - x; }))) : h / 2, vec = (c: number, q: Pt) => w(c, f(q.x), c + 10, f(q.y), c + 20, '0.0');
    w(0, 'MULTILEADER'); common(p, owner); w(100, 'AcDbMLeader', 270, 2, 300, 'CONTEXT_DATA{', 40, '1.0'); vec(10, end);
    w(41, f(h), 140, f(e.z), 145, f(gap), 174, 1, 175, 1, 176, t ? t.ha : 0, 177, 0, 290, t ? 1 : 0);
    if (t) {
      w(304, mcode(t).join('')); vec(11, pt(0, 0)); out[out.length - 1] = '1.0'; w(340, styleH(t.st)); vec(12, at); vec(13, u);
      w(42, f(t.rot), 43, '0.0', 44, '0.0', 45, '1.0', 170, 1, 90, BY_BLOCK, 171, t.ha + 1, 172, 5, 91, BY_LAYER, 141, '0.0', 92, 0, 291, 0, 292, 0, 173, 0, 293, 0, 142, '0.0', 143, '0.0', 294, 0, 295, 0);
    }
    w(296, 0); vec(110, o); vec(111, pt(1, 0)); vec(112, pt(0, 1)); w(297, 0);
    e.arms.forEach((a, i) => {
      w(302, 'LEADER{', 290, 1, 291, 1); vec(10, a.p); vec(11, a.u); w(90, i, 40, f(a.land));
      a.lines.forEach((l, j) => { w(304, 'LEADER_LINE{'); l.forEach(q => vec(10, q)); w(91, j, 305, '}'); });
      w(271, 0, 303, '}');
    });
    w(272, 9, 273, 9, 301, '}', 340, mlStyle, 90, 0xffff | 0x10000, 170, e.curved ? 2 : 1, 91, BY_BLOCK, 341, byBlock, 171, -2, 290, 1, 291, e.arms.some(a => a.land > 0) ? 1 : 0, 41, f(a0.land));
    if (tip) w(342, tip);
    w(42, f(e.z), 172, t ? 2 : 0, 343, styleH(t?.st), 173, 1, 95, 1, 174, 1, 175, t ? t.ha : 0, 92, BY_BLOCK, 292, 0, 93, BY_BLOCK, 10, '1.0', 20, '1.0', 30, '1.0', 43, '0.0', 176, 0, 293, 0, 294, 0, 178, 0, 179, 1, 45, '1.0', 271, 0, 272, 9, 273, 9, 295, 0);
  };
  const oldLeader = (e: LeadS, p: Props, owner: string) => {
    const t = e.text, bare = e.tip === NO_TIP, tip = !bare && e.tip && tips.get(e.tip.toUpperCase());
    for (const a of e.arms) for (const l of a.lines) {
      const id = H(), note = t && a === e.arms[0] && l === a.lines[0] ? H() : '', v = [...l, a.p, ...(a.land > 0 ? [landEnd(a)] : [])];
      w(0, 'LEADER'); common(p, owner, id); w(100, 'AcDbLeader', 3, esc(styleName(leadStyle(e))), 71, bare ? 0 : 1, 72, e.curved ? 1 : 0, 73, note ? 0 : 3, 74, note && t!.p.x < a.p.x ? 1 : 0, 75, 0, 40, f(t?.h ?? e.z), 41, '0.0', 76, v.length);
      v.forEach(q => xy(10, q));
      if (note) w(340, note);
      w(210, '0.0', 220, '0.0', 230, '1.0', 211, '1.0', 221, '0.0', 231, '0.0');
      if (tip || note) w(1001, 'ACAD', 1000, 'DSTYLE', 1002, '{', ...(note ? [1070, 77, 1070, 0] : []), ...(tip ? [1070, 341, 1005, tip] : []), 1002, '}'); // 77 = 0: chữ nằm ngang hàng, không gạch chân
      if (note) mtext(t!, p, owner, note, id);
    }
  };
  const vport = (e: ViewportS, p: Props, owner: string, id: number) => {
    const edge = e.clip && H(), tw = e.tw ?? 0, at = pt(e.vc.x * Math.cos(tw) - e.vc.y * Math.sin(tw), e.vc.x * Math.sin(tw) + e.vc.y * Math.cos(tw)), h = hOf(p);
    w(0, 'VIEWPORT'); common(p, owner, h); w(100, 'AcDbViewport'); xy(10, e.c);
    w(40, f(e.w), 41, f(e.h), 68, e.off ? 0 : id, 69, id, 12, f(at.x), 22, f(at.y), 13, '0.0', 23, '0.0', 14, '10.0', 24, '10.0', 15, '10.0', 25, '10.0', 16, '0.0', 26, '0.0', 36, '1.0', 17, '0.0', 27, '0.0', 37, '0.0', 42, '50.0', 43, '0.0', 44, '0.0', 45, f(e.h / e.k), 50, '0.0', 51, f(tw * R), 72, 1000);
    for (const n of e.frz ?? []) { const x = layerH.get(n); if (x) w(331, x); }
    w(90, 0x8060 | (e.lock ? 0x4000 : 0) | (edge ? 0x10000 : 0) | (e.off ? 0x20000 : 0)); if (edge) w(340, edge);
    w(1, '', 281, 0, 71, 1, 74, 0, 110, '0.0', 120, '0.0', 130, '0.0', 111, '1.0', 121, '0.0', 131, '0.0', 112, '0.0', 122, '1.0', 132, '0.0', 79, 0, 146, '0.0');
    if (!edge) return;
    w(0, 'LWPOLYLINE'); common(p, owner, edge, h); w(100, 'AcDbPolyline', 90, e.clip!.length, 70, 1);
    for (const v of e.clip!) { w(10, f(v.x), 20, f(v.y)); if (v.b) w(42, f(v.b)); }
  };
  /** Nội dung một layout: khung số 1 là chính tờ giấy, rồi tới các khung nhìn và đối tượng trên giấy. */
  const putSheet = ({ l, rec }: { l: Layout; rec: string }) => {
    const es = doc.list(l.id);
    if (l.fresh && !es.length) return; // AutoCAD tự tạo khung nhìn khi mở lần đầu
    sheet = l.name;
    const pw = l.w / l.u, ph = l.h / l.u, c = pt(l.o.x + pw / 2, l.o.y + ph / 2);
    vport({ type: 'viewport', c, w: pw * 1.1, h: ph * 1.1, vc: c, k: 1 }, { layer: '0' }, rec, 1);
    let i = 2;
    spill(es, rec, e => { put(e, e, rec, e.type === 'viewport' ? i++ : undefined); });
    sheet = '';
  };
  /** XDATA phải đứng cuối bản ghi của chính đối tượng, trước các bản ghi con của nó. */
  const put = (e: Shape, p: Props, owner: string, view?: number): void => {
    const n = out.length; if (view && e.type === 'viewport') vport(e, p, owner, view); else { const g = e.lift?.s ? flatOf(e) : e; shape(g, p, owner, e); if (e.lift) lifted(n, e.lift); } if (!p.xd || n >= out.length) return;
    let i = n + 2; while (i < out.length && out[i] !== '0') i += 2; out.splice(i, 0, ...xdNow(p.xd).flatMap(([c, v]) => [String(c), c === 1000 || c === 1001 || c === 1003 ? esc(v) : v]));
  };
  /** Điền cao độ, độ dày, pháp tuyến vào bản ghi vừa ghi ở vị trí n; các bản ghi con đã tự lo phần của chúng. */
  const lifted = (n: number, l: Lift) => {
    const type = out[n + 1]; let end = n + 2, body = end; while (end < out.length && out[end] !== '0' && out[end] !== '1001') end += 2; const r = out.slice(n, end);
    const at = (c: number, from = 0) => { for (let i = from; i < r.length; i += 2) if (r[i] === String(c)) return i; return -1; }, set = (c: number, v: number) => { const i = at(c, body); if (i >= 0) r[i + 1] = f(v); }, put3 = (i: number, v: V3) => { for (let k = 0; k < 3; k++) r[i + 2 * k + 1] = fine(v[k]); };
    body = at(100, at(100) + 2); const num = (c: number) => parseFloat(r[at(c, body) + 1]), z = l.z ?? 0, n3: string[] = l.n ? ['210', fine(l.n[0]), '220', fine(l.n[1]), '230', fine(l.n[2])] : [], norm3 = () => { const i = at(210, body); if (i >= 0 && l.n) put3(i, l.n); };
    if (type === 'DIMENSION') { DIM_Z.forEach((c, i) => set(c, l.zs?.[i] ?? 0)); }
    else if (type === 'SPLINE') { let i = at(30, body), k = 0; for (; i >= 0; i = at(30, i + 2)) r[i + 1] = f(l.zs ? l.zs[k++] : z); if (!l.zs) for (i = at(31, body); i >= 0; i = at(31, i + 2)) r[i + 1] = f(z); }
    else if (type === 'ELLIPSE') { if (l.n) { const c = toWorld(l.n, pt(num(10), num(20)), z), d = toWorld(l.n, pt(num(11), num(21))); put3(at(10, body), c); put3(at(11, body), d); norm3(); } else set(30, z); }
    else if (type === 'MTEXT') {
      if (l.n) { const a = num(50) / R, i = at(50, body); put3(at(10, body), toWorld(l.n, pt(num(10), num(20)), z)); const d = toWorld(l.n, pt(Math.cos(a), Math.sin(a))); r.splice(i, 2, ...n3, '11', fine(d[0]), '21', fine(d[1]), '31', fine(d[2])); } else set(30, z);
    } else if (type === 'LWPOLYLINE') { const i = at(10, body); r.push(...n3); r.splice(i, 0, ...(z ? ['38', f(z)] : []), ...(l.t ? ['39', f(l.t)] : [])); }
    else if (type !== 'POLYLINE') {
      if (type === 'ATTRIB' || type === 'ATTDEF') { for (let i = at(30, body); i >= 0; i = at(30, i + 2)) r[i + 1] = f(z); for (let i = at(31, body); i >= 0; i = at(31, i + 2)) r[i + 1] = f(z); } else { set(30, z); set(31, type === 'LINE' ? l.z1 ?? 0 : z); }
      if (l.sz !== undefined) set(43, l.sz); if (at(210, body) >= 0) norm3(); else if (n3.length) { const i = at(100, body + 2); r.splice(i < 0 ? r.length : i, 0, ...n3); }
      if (l.t) r.splice(body + 2, 0, '39', f(l.t));
    }
    out.splice(n, end - n, ...r);
  };
  const shape = (e: Shape, p: Props, owner: string, src: Shape = e): void => {
    switch (e.type) {
      case 'viewport': return vport(e, p, owner, 2);
      case 'leader': if (e.old) oldLeader(e, p, owner); else mleader(e, p, owner); return;
      case 'line': w(0, 'LINE'); common(p, owner); w(100, 'AcDbLine'); xy(10, e.a); xy(11, e.b); return;
      case 'point': w(0, 'POINT'); common(p, owner); w(100, 'AcDbPoint'); xy(10, e.p); return;
      case 'circle': w(0, 'CIRCLE'); common(p, owner); w(100, 'AcDbCircle'); xy(10, e.c); w(40, f(e.r)); return;
      case 'arc': w(0, 'ARC'); common(p, owner); w(100, 'AcDbCircle'); xy(10, e.c); w(40, f(e.r), 100, 'AcDbArc', 50, f(e.a0 * R), 51, f(e.a1 * R)); return;
      case 'ellipse': w(0, 'ELLIPSE'); common(p, owner); w(100, 'AcDbEllipse'); xy(10, e.c); xy(11, e.mj); w(210, '0.0', 220, '0.0', 230, '1.0', 40, f(e.ratio), 41, f(e.a0), 42, f(e.a0 + sweep(e.a0, e.a1))); return;
      case 'xline': w(0, e.ray ? 'RAY' : 'XLINE'); common(p, owner); w(100, e.ray ? 'AcDbRay' : 'AcDbXline'); { const u = unit(e.u); xy(10, e.p); w(11, u.x.toFixed(16), 21, u.y.toFixed(16), 31, '0.0'); } return; // 10 số lẻ thì AutoCAD coi là vector chưa chuẩn khi file đi qua DWG
      case 'spline': {
        const fit = e.closed ? undefined : e.fit; // spline kín: AutoCAD dựng lại từ điểm đi qua theo cách khác và làm lệch hình
        w(0, 'SPLINE'); common(p, owner); w(100, 'AcDbSpline', 210, '0.0', 220, '0.0', 230, '1.0', 70, 8 + (e.w ? 4 : 0) + (e.closed ? 3 : 0), 71, e.deg, 72, e.knots.length, 73, e.c.length, 74, fit?.length ?? 0, 42, '0.000000001', 43, '0.0000000001');
        if (fit) w(44, '0.0000000001');
        if (fit) e.tan?.forEach((t, i) => { if (t) xy(12 + i, t); });
        e.knots.forEach(k => w(40, f(k))); e.w?.forEach(k => w(41, f(k))); e.c.forEach(q => xy(10, q)); fit?.forEach(q => xy(11, q));
        return;
      }
      case 'poly': {
        if (e.lift?.d3) {
          const id = hOf(p), kid = () => w(5, H(), 330, id, 100, 'AcDbEntity', ...(sheet ? [67, 1] : []), 8, nameOf(p.layer)); w(0, 'POLYLINE'); common(p, owner, id); w(100, 'AcDb3dPolyline', 66, 1, 10, '0.0', 20, '0.0', 30, '0.0', 70, e.closed ? 9 : 8);
          for (const q of e.v) { w(0, 'VERTEX'); kid(); w(100, 'AcDbVertex', 100, 'AcDb3dPolylineVertex', 10, f(q.x), 20, f(q.y), 30, f(q.z ?? 0), 70, 32); }
          w(0, 'SEQEND'); kid(); return;
        }
        const even = evenWidth(e);
        w(0, 'LWPOLYLINE'); common(p, owner); w(100, 'AcDbPolyline', 90, e.v.length, 70, e.closed ? 1 : 0, ...(even !== null ? [43, f(even)] : []));
        const ids = p.tie && e.v.some(v => v.id) ? new Set<number>() : null; let top = ids ? Math.max(...e.v.map(v => v.id ?? 0)) : 0;
        for (const v of e.v) { w(10, f(v.x), 20, f(v.y)); if (ids) { const n = v.id && !ids.has(v.id) ? v.id : ++top; ids.add(n); w(91, n); } if (even === null) w(40, f(v.w0 ?? 0), 41, f(v.w1 ?? 0)); if (v.b) w(42, f(v.b)); }
        return;
      }
      case 'image': {
        if (e.def.ole) { w(0, 'OLE2FRAME'); common(p, owner); w(100, 'AcDbOle2Frame', ...oleCodes(e)); return; }
        const d = e.def, k = imgKey(d); let o = imgs.get(k); if (!o) imgs.set(k, (o = { h: H(), d, name: '', on: [] }));
        const W = d.w || 1, Ht = d.h || 1, id = hOf(p), re = H(), c = e.clip ?? UNIT, rect = boxy(c); o.on.push([id, re]);
        const px = c.map(q => pt(q.x * W - 0.5, Ht - 0.5 - q.y * Ht)), v = rect ? [pt(Math.min(px[0].x, px[2].x), Math.min(px[0].y, px[2].y)), pt(Math.max(px[0].x, px[2].x), Math.max(px[0].y, px[2].y))] : [...px, px[0]];
        const fin = (c: number, q: Pt) => w(c, fine(q.x), c + 10, fine(q.y), c + 20, '0.0'), cut = !!e.clip && !e.uncut;
        w(0, 'IMAGE'); common(p, owner, id); w(100, 'AcDbRasterImage', 90, 0); xy(10, e.o); fin(11, mul(e.u, 1 / W)); fin(12, mul(e.v, 1 / Ht));
        w(13, f(W), 23, f(Ht), 340, o.h, 70, (e.off ? 0 : 1) + 2 + (cut ? 4 : 0) + (e.clear ? 8 : 0), 280, cut ? 1 : 0, 281, e.bri ?? 50, 282, e.con ?? 50, 283, e.fade ?? 0, 360, re, 71, rect ? 1 : 2, 91, v.length);
        for (const q of v) w(14, fine(q.x), 24, fine(q.y));
        return;
      }
      case 'wipe': {
        const x = bbox(e), s = Math.max(x.x1 - x.x0, x.y1 - x.y0) || 1, v = [...e.v, e.v[0]];
        w(0, 'WIPEOUT'); common(p, owner); w(100, 'AcDbWipeout', 90, 0); xy(10, pt(x.x0, x.y0)); xy(11, pt(s, 0)); xy(12, pt(0, s)); w(13, '1.0', 23, '1.0', 340, 0, 70, 7, 280, 1, 281, 50, 282, 50, 283, 0, 290, 0, 360, 0, 71, 2, 91, v.length);
        for (const q of v) w(14, fine((q.x - x.x0) / s - 0.5), 24, fine(0.5 - (q.y - x.y0) / s));
        return;
      }
      case 'hatch': {
        const solid = e.pattern === 'SOLID', tie = ties.get(e), seed = tie ? seedsOf(e, tie) : null;
        w(0, 'HATCH'); common(p, owner); w(100, 'AcDbHatch', 10, '0.0', 20, '0.0', 30, '0.0', 210, '0.0', 220, '0.0', 230, '1.0', 2, esc(e.pattern), 70, solid ? 1 : 0, 71, tie ? 1 : 0, 91, e.loops.length);
        const fl = loopFlags(e); e.loops.forEach((v, i) => { w(92, (tie ? e.bond!.flags[i] & (seed ? 12 : 8) : 0) | fl[i] | 2, 72, 1, 73, 1, 93, v.length); for (const q of v) w(10, f(q.x), 20, f(q.y), 42, f(q.b)); w(97, tie?.[i].length ?? 0); tie?.[i].forEach(x => w(330, fixed.get(x)!)); });
        w(75, e.isl ?? 0, 76, PATTERNS[e.pattern] ? 1 : 2);
        if (!solid) {
          w(52, f(e.angle * R), 41, f(e.scale), 77, 0, 78, e.lines.length);
          for (const l of e.lines) { w(53, f(l.a * R), 43, f(l.p.x), 44, f(l.p.y), 45, f(l.d.x), 46, f(l.d.y), 79, l.dash.length); l.dash.forEach(d => w(49, f(d))); }
        }
        // Cờ "từ điểm bấm" (4), cỡ điểm ảnh (47) và điểm trong vùng phải đi cùng nhau: xem seedsOf
        if (seed) { w(47, f(seed.px)); w(98, seed.at.length); for (const q of seed.at) w(10, f(q.x), 20, f(q.y)); } else w(98, 0);
        if (e.grad) { const g = e.grad; /* thiếu mã 63 thì ODA bỏ mất chuyển màu */ w(450, 1, 451, 0, 460, f(g.ang), 461, f(g.shift), 452, g.one ? 1 : 0, 462, f(g.tint), 453, g.cols.length); for (const o of g.cols) { w(463, f(o.v)); w(63, o.aci ?? nearestAci(o.rgb === undefined ? 7 : '#' + o.rgb.toString(16).padStart(6, '0'))); if (o.rgb !== undefined) w(421, o.rgb); } w(470, esc(g.name)); }
        return;
      }
      case 'insert': {
        if (e.def.tol) { w(0, 'TOLERANCE'); common(p, owner); w(100, 'AcDbFcf', 3, esc(styleName(tolStyle(e)))); xy(10, e.p); w(1, esc(e.def.tol.s.replace(/\^J/g, '\n'))); xy(11, polar(pt(0, 0), 1, e.rot)); return; }
        const id = hOf(p), tb = tabs.get(src as InsertS), od = odd.get(src as InsertS);
        if (tb) { w(0, 'ACAD_TABLE'); common(p, owner, id); w(100, 'AcDbBlockReference', 2, tb.name); xy(10, e.p); xt.table(tb.def.tab!, id, tb.rec, e.rot, !!tb.def.asis); const x = tb.def.tab!.ex; if (x) { w(1001, 'HERONCAD', 1000, EXT); for (let i = 0; i < x.length; i += 240) w(1000, x.slice(i, i + 240)); } return; }
        const xc = e.cut && [H(), H(), H()], home = e.rep && (e.def.of ?? e.def), rp = home && !od && e.rep!.to === home.dyn?.h && kept.size && recOf(home) ? (xc?.[0] ?? H()) : ''; if (rp) reps.push({ id, e, dict: rp }); else if (xc) cutOut.push({ id, hs: xc, e });
        w(0, 'INSERT'); common(p, owner, id, undefined, rp || xc?.[0]); w(100, 'AcDbBlockReference'); if (e.att?.length) w(66, 1);
        w(2, nameOf((od ?? e.def).name)); xy(10, e.p); w(41, f(e.sx), 42, f(e.sy), 43, f(Math.abs(e.sx)), 50, f(e.rot * R)); if (e.arr) w(...packArr(e.arr, f));
        if (!e.att?.length) return;
        for (const a of e.att) { const n = out.length, l = (a as Shape).lift; attrib('ATTRIB', l?.s ? (flatOf(a as Shape) as AttS) : a, a, id); if (l) lifted(n, l); if (a.xd) w(...xdNow(a.xd).flatMap(([c, v]) => [c, c === 1000 || c === 1001 || c === 1003 ? esc(v) : v])); }
        w(0, 'SEQEND', 5, H(), 330, id, 100, 'AcDbEntity', 8, nameOf(p.layer));
        return;
      }
      case 'text': {
        if (e.tag) return attrib('ATTDEF', { ...e, tag: e.tag }, p, owner);
        if (e.s.includes('\n') || e.ff || e.rich || e.bg || inCell.has(e)) return mtext(e, p, owner);
        const just = e.ha || e.va;
        const id = hOf(p); w(0, 'TEXT'); common(p, owner, id, undefined, xt.attach(e, id)); w(100, 'AcDbText'); xy(10, e.p); w(40, f(e.h), 1, esc(codeOf(e)), 50, f(e.rot * R), 41, f(e.wf ?? 1), 51, f(e.ob ?? 0), 7, styleN(e), 72, e.ha);
        if (just) xy(11, e.p);
        w(100, 'AcDbText', 73, e.va);
        return;
      }
      case 'dim': return dimension(e, p, owner);
    }
  };

  /** Kiểu của kích thước là kiểu con dành cho loại của nó: AutoCAD ghi tên kiểu cha. */
  const childDim = (e: DimS) => e.ds!.name.endsWith(`$${CHILD[famOf(e)]}`);
  const dimXd = (e: DimS) => { dimSt(e); if (e.x) w(...packX(e.x, f, esc)); };
  const dimSt = (e: DimS) => {
    if (!e.ds) return;
    const { s, k } = styleOf(e), x: (string | number)[] = [], put = (code: number, t: (typeof VARS)[number]['t'], v: string | number) => { x.push(1070, code, t === 'r' ? 1040 : t === 's' ? 1000 : t === 't' || t === 'y' ? 1005 : 1070, t === 'r' ? f(v as number) : t === 's' ? esc(v as string) : v); };
    for (const v of VARS) { const o = e.ov?.[v.k]; if (o === undefined || v.t === 'y' || (v.late && !late)) continue; put(v.code, v.t, v.t === 't' ? tips.get(o as string) ?? '0' : (o as string | number)); }
    if (e.ov?.jog !== undefined) put(50, 'r', e.ov.jog / R); e.ov?.lt?.forEach((n, i) => { if (n) put(345 + i, 'y', ltH.get(n.toUpperCase()) ?? byBlock); }); e.ov?.keep?.forEach(([c, v]) => put(c, 'i', v));
    if (Math.abs(e.h - textH(s)) > 1e-9 * e.h) put(140, 'r', e.h / k);
    if (e.dec !== decOf(s, famOf(e))) put(famOf(e) === 'angular' && s.adec >= 0 ? 179 : 271, 'i', e.dec);
    if ((e.st ?? std).name !== (s.st ?? std).name) put(340, 'y', styleH(e.st));
    if ((e.kind !== 'angular' || e.arc) && Math.abs((e.lf ?? 1) - (s.lfac > 0 ? s.lfac : (e as DimS & Props).sp ? -s.lfac : 1)) > 1e-12) put(144, 'r', e.lf ?? 1);
    if (x.length) w(1001, 'ACAD', 1000, 'DSTYLE', 1002, '{', ...x, 1002, '}');
  };
  function dimension(e: DimS, p: Props, owner: string) {
        const g = dimGeo(e), k = e.kind, pin = pinned.get(p), two = pin?.o.two ?? angLines(e);
        const id = hOf(p), big = e.x?.jog; w(0, big ? 'LARGE_RADIAL_DIMENSION' : e.arc ? 'ARC_DIMENSION' : 'DIMENSION'); const xd = xt.attach(dimTxt(e), id, true, undefined, undefined, pin && ['ACAD_DIMASSOC', pin.h]); if (pin) pin.dict = xd; common(p, owner, id, undefined, xd); w(100, 'AcDbDimension', 2, blk.get(e)!.name);
        // Chiều dài cung: AutoCAD đặt điểm 10 ở một phần ba; để ở giữa thì cung trên 180 độ bị đo sang phía kia khi cập nhật
        const third = () => { const a = dimArc(e), { sw: s, c, r } = arcSpan(e); return polar(c, r, a.a0 + a.sw / 2 - s / 6); };
        xy(10, two ? two[3] : k === 'radius' ? e.p1 : e.arc ? third() : k === 'angular' ? e.p3 : g.def); const on = k === 'radius' || k === 'diameter', ray = !big && on, c0 = k === 'diameter' ? mid(e.p1, e.p2) : e.p1, u0 = unit(sub(e.p2, c0)); xy(11, on ? slingAt(e) ?? add(c0, mul(u0, dot(sub(e.p3, c0), u0))) : e.tp ? seat(e) : g.mark ?? g.at); // chữ bán kính luôn do người dùng đặt: AutoCAD nhận điểm trên tia, thiếu cờ 128 thì nó đưa chữ về chỗ mặc định khi tính lại
        const hx = e.hx ?? 0, side = norm(e.rot - hx) % Math.PI, isY = Math.abs(side - Math.PI / 2) < 1e-9, own = !isY && Math.min(side, Math.PI - side) > 1e-9, turn = k === 'ordinate' && own ? e.rot % Math.PI : hx; // kích thước tọa độ: X hoặc Y, phương lạ ghi bằng góc trục 51
        w(70, (e.tp || ray || big ? 160 : 32) + { linear: 0, aligned: 1, diameter: 3, radius: big ? 9 : 4, angular: two ? 2 : 5, ordinate: isY ? 6 : 70 }[k], 71, 5, 42, f(famOf(e) === 'angular' ? dimArc(e).sw : dimValue(e))); // số đo thật, đã nhân DIMLFAC; góc bằng radian
        { const t = e.arc && styleOf(e).s.arcsym !== 2 ? e.text?.replace(ARC_SIGN, '') : e.text; if (t) w(1, dimCode(e) !== undefined ? codeOut(dimCode(e)!).join('') : t.split('\n').map(esc).join('\\P')); } // dấu cung do kiểu kích thước vẽ, không nằm trong chữ
        if (e.ob !== undefined && (k === 'linear' || k === 'aligned')) w(52, f((e.ob - (k === 'linear' ? e.rot : ang(sub(e.p2, e.p1)))) * R || 180)); // phải đứng trong phần chung: để sau điểm 14 thì AutoCAD bỏ cả bản vẽ
        if (e.ta !== undefined) w(53, f((e.ta - hx) * R || 360));
        if (turn) w(51, f(norm(-turn) * R));
        w(3, esc(e.ds ? (childDim(e) ? parentName(e.ds.name) : e.ds.name) : styleName(e)));
        if (k === 'ordinate') { w(100, 'AcDbOrdinateDimension'); xy(13, e.p1); xy(14, e.p2); return dimXd(e); }
        if (two) { w(100, 'AcDb2LineAngularDimension'); xy(13, two[0]); xy(14, two[1]); xy(15, two[2]); xy(16, e.p3); return dimXd(e); }
        if (e.arc) { const a = dimArc(e), one = Math.abs(norm(ang(sub(e.p1, e.p4!)) - a.a0 + 1) - 1) < 1e-6, [q1, q2] = one ? [e.p1, e.p2] : [e.p2, e.p1]; w(100, 'AcDbArcDimension'); xy(13, e.p1); xy(14, e.p2); xy(15, e.p4!); w(70, e.x?.part ? 1 : 0, 40, f(norm(a.a0)), 41, f(norm(a.a0 + a.sw)), 71, e.x?.lead ? 1 : 0); xy(16, q1); xy(17, q2); return dimXd(e); }
        if (k === 'angular') { w(100, 'AcDb3PointAngularDimension'); xy(13, e.p1); xy(14, e.p2); xy(15, e.p4!); return dimXd(e); }
        if (big) { w(100, 'AcDbRadialDimensionLarge'); xy(13, big.c); xy(14, big.j); xy(15, e.p2); w(40, f(((styleOf(e).s.jog ?? 45) * Math.PI) / 180)); return dimXd(e); }
        if (k === 'radius' || k === 'diameter') { w(100, k === 'radius' ? 'AcDbRadialDimension' : 'AcDbDiametricDimension'); xy(15, e.p2); w(40, '0.0'); return dimXd(e); }
        w(100, 'AcDbAlignedDimension'); xy(13, e.p1); xy(14, e.p2);
        if (k === 'linear') w(50, f(e.rot * R), 100, 'AcDbRotatedDimension');
        dimXd(e);
  }

  // Phần thân được dựng trước để biết handle lớn nhất
  const b = ents.length ? boxOf(ents.flatMap(e => { const x = bbox(e); return [pt(x.x0, x.y0), pt(x.x1, x.y1)]; })) : { x0: 0, y0: 0, x1: 100, y1: 100 };
  w(0, 'SECTION', 2, 'TABLES');
  {
    const v = (n: string, c: [number, string][]) => (o: string) => { row('VPORT', 'AcDbViewportTableRecord', n)(o); w(...c.flat()); }, ts = doc.tiles;
    const eye = doc.eye ?? { c: pt((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2), h: Math.max(b.y1 - b.y0, (b.x1 - b.x0) / 1.6, 1) * 1.1, k: 1.6 };
    table('VPORT', [...(ts ? [ts[doc.tile], ...ts.filter((_, i) => i !== doc.tile)] : [oneTile(eye)]).map(t => v('*Active', tileRec(t, f))), ...doc.tileSets.flatMap(s => s.recs.map(c => v(s.name, c)))]);
  }
  const lts = Object.entries(doc.ltypes).filter(([n, p]) => n === 'CONTINUOUS' || p.length);
  const used = new Set([...doc.layers.map(l => l.ltype), ...doc.states.flatMap(s => s.layers.map(l => l.ltype)), ...[...all, ...[...tabs.values()].flatMap(t => t.def.ents)].map(e => e.ltype ?? ''), doc.ltype ?? '']); used.delete('BYBLOCK');
  for (const u of used) if (u && !lts.some(([n]) => n === u)) lts.push([u, LTYPES[u] ?? []]);
  table('LTYPE', [['ByBlock', []] as [string, number[]], ['ByLayer', []] as [string, number[]], ...lts].map(([n, p]) => o => {
    const lh = n === 'ByBlock' ? byBlock : H(); ltH.set(n.toUpperCase(), lh); row('LTYPE', 'AcDbLinetypeTableRecord', n, lh)(o); w(70, dep(n) ? 48 : 0, 3, '', 72, 65, 73, p.length, 40, f(p.reduce((s, x) => s + Math.abs(x), 0)));
    p.forEach(x => w(49, f(x), 74, 0));
  }));
  table('LAYER', doc.layers.map(l => o => {
    row('LAYER', 'AcDbLayerTableRecord', l.name, layerH.get(l.name))(o);
    w(70, (dep(l.name) ? 48 : 0) + (l.locked ? 4 : 0) + (l.frozen ? 1 : 0), 62, nearestAci(l.color) * (l.visible ? 1 : -1)); if (typeof l.color === 'string') w(420, parseInt(l.color.slice(1), 16));
    w(6, nameOf(l.ltype), 290, printable(l) ? 1 : 0, 370, l.lw, 390, plotNormal); // AutoCAD từ chối file nếu layer thiếu 390
    if (l.desc) w(1001, 'AcAecLayerStandard', 1000, '', 1000, esc(l.desc));
    if (l.tra) w(1001, 'AcCmTransparency', 1071, l.tra);
  }));
  table('STYLE', [...texts].map(([s, h]) => o => {
    row('STYLE', 'AcDbTextStyleTableRecord', s.name, h)(o); w(70, s.bits, 40, f(s.h), 41, f(s.wf), 50, f(s.ob), 71, s.gen, 42, f(s.h || 2.5), 3, esc(s.font), 4, esc(s.big));
    if (s.anno) w(...ANNO); if (s.family) w(1001, 'ACAD', 1000, esc(s.family), 1071, s.flags ?? 0);
  }));
  const exact = doc.states.some(s => s.layers.some(l => typeof l.color === 'string' && layerH.has(l.name)));
  const ucsH = new Map(doc.ucss.map(u => [u.name.toLowerCase(), H()])), viewX: { h: string; x: string; r: string; v: NamedView; lay?: string; snap?: string }[] = [];
  const hold = new HoldOut(doc.held, doc.views, H, MS, (c, n) => (c === 8 ? layerH.has(n) : /^by(layer|block)$/i.test(n) || ltH.has(n.toUpperCase())));
  table('VIEW', doc.views.map(v => o => {
    const h = H(), lay = pages.find(p => p.l.id === v.tab)?.h, u = v.ucs && ucsH.get(v.ucs.toLowerCase()), snap = doc.states.find(s => s.name.toLowerCase() === v.snap?.toLowerCase())?.name, i = v.rec.findIndex(p => p[0] === 79), at = i < 0 ? v.rec.length : i;
    if (lay || snap || v.cat || v.mark) { const x = { h, x: H(), r: H(), v, lay, snap }; viewX.push(x); xdictOf.set(h, x.x); }
    row('VIEW', 'AcDbViewTableRecord', v.name, h)(o); w(...v.rec.slice(0, at).flat(), ...(u ? [345, u] : []), ...v.rec.slice(at).flat(), ...hold.links(v, h));
  }));
  table('UCS', doc.ucss.map(u => o => { row('UCS', 'AcDbUCSTableRecord', u.name, ucsH.get(u.name.toLowerCase()))(o); w(...u.rec.flat()); }));
  /** Ứng dụng của dữ liệu giữ nguyên: tên nào cũng phải khai ở bảng APPID. */
  const apps = () => { const l = new Map<string, string>(), take = (o: { xd?: Props['xd'] }) => o.xd?.forEach(([c, v]) => { if (c === 1001 && !l.has(v.toLowerCase())) l.set(v.toLowerCase(), v); }); for (const e of all) { take(e); if (e.type === 'insert') e.att?.forEach(take); } for (const n of hold.apps) l.delete(n.toLowerCase()); return [...l.values(), ...(doc.layers.some(x => x.tra) ? ['AcCmTransparency'] : []), ...([...texts.keys()].some(x => x.anno) || dimUsed.some(x => x.anno) ? ['AcadAnnotative'] : [])]; };
  table('APPID', ['ACAD', ...new Set(blocks.some(b => b.dyn) ? [ETAG, BTAG, ATAG, ...[...blocks.map(b => b.dyn), ...all.map(e => (e.type === 'insert' ? e.rep : undefined))].flatMap(k => (k ? [...(k.xd ?? []), ...k.raws.flatMap(r => r.c)] : [])).flatMap(p => (p[0] === 1001 ? [p[1].trim()] : []))] : []), ...(doc.layers.some(l => l.desc) ? ['AcAecLayerStandard'] : []), ...hold.apps, ...apps(), ...(exact || mine.some(b => b.xref!.state === 'unloaded') || [...tabs.values()].some(t => t.def.tab!.ex) || dims.some(d => d.x) || all.some(e => e.type === 'insert' && e.arr) ? ['HERONCAD'] : [])].map(n => o => { row('APPID', 'AcDbRegAppTableRecord', n)(o); w(70, 0); }));
  const ds = (name: string, h: number, dec: number, st?: TextStyle, lf = 1) => (o: string) => {
    row('DIMSTYLE', 'AcDbDimStyleTableRecord', name)(o);
    w(70, 0, 41, f(h), 42, f(h * 0.25), 44, f(h * 0.5), 140, f(h), ...(lf === 1 ? [] : [144, f(lf)]), 147, f(h * 0.5), 73, 0, 74, 0, 77, 1, 78, 8, 271, dec, 179, dec, 79, 2, 340, styleH(st));
  };
  const dimRow = (s: DimStyle) => (o: string) => {
    row('DIMSTYLE', 'AcDbDimStyleTableRecord', s.name)(o); w(70, 0);
    for (const v of VARS) { if (v.late && !late) continue; const x = s[v.k]; if (v.t === 'y') w(340, styleH(s.st)); else if (v.t === 't') { const h = tips.get(x as string); if (h) w(v.code, h); } else if (v.t === 's') { if (x) w(v.code, esc(x as string)); } else w(v.code, v.t === 'r' ? f(x as number) : (x as number)); }
    if (late && s.jog !== undefined) w(50, f(s.jog));
    if (late && s.lt) s.lt.forEach((n, i) => w(345 + i, ltH.get(n.toUpperCase()) ?? byBlock));
    if (late && s.keep) w(...s.keep.flat()); if (s.anno) w(...ANNO);
  };
  table('DIMSTYLE', [...dimUsed.map(dimRow), ...(dimUsed.some(s => s.name.toLowerCase() === 'standard') ? [] : [dimRow({ ...METRIC })]), ...[...styles].map(([n, d]) => ds(n, d.h, d.dec, d.st, d.lf))], () => w(100, 'AcDbDimStyleTable'));
  const space = (name: string, h: string, lay?: string) => (o: string) => { row('BLOCK_RECORD', 'AcDbBlockTableRecord', name, h)(o); if (lay) w(340, lay); };
  table('BLOCK_RECORD', [space('*Model_Space', MS, plain ? undefined : modelLay), ...(plain ? [space('*Paper_Space', PS)] : pages.map(p => space(p.block, p.rec, p.h))), ...[...blk.values(), ...tabs.values()].map(v => row('BLOCK_RECORD', 'AcDbBlockTableRecord', v.name, v.rec)), ...[...recs].map(([b, h]) => (o: string) => { row('BLOCK_RECORD', 'AcDbBlockTableRecord', b.name, h)(o); if (b.xref?.state === 'unloaded') w(1001, 'HERONCAD', 1000, OFF); const k = kept.get(b), g = b.of && recOf(b.of); for (const [c, v] of (k && keepOf(b)!.br) || []) w(c, v); if (k && b.dyn?.xd) ko.xdata(b.dyn!.xd, k.map, nameOf(b.name)); if (g) w(1001, BTAG, 1070, 1, 1005, g); }), ...tipDefs.map(t => row('BLOCK_RECORD', 'AcDbBlockTableRecord', t.name, t.rec))]);
  w(0, 'ENDSEC', 0, 'SECTION', 2, 'BLOCKS');
  const block = (name: string, rec: string, body?: () => void, base = pt(0, 0), atts = false, x?: Xref, bz = 0) => {
    const flat = /^\*Paper/.test(name) ? [67, 1] : [];
    w(0, 'BLOCK', 5, H(), 330, rec, 100, 'AcDbEntity', ...flat, 8, '0', 100, 'AcDbBlockBegin', 2, nameOf(name), 70, (/^\*[^MP]/.test(name) ? 1 : 0) + (atts ? 2 : 0) + (x ? (x.overlay ? 12 : 4) : 0)); xy(10, base); if (bz) out[out.length - 1] = f(bz); w(3, nameOf(name), 1, x ? esc(deep.some(d => d.xref === x) ? x.path : pathTo(x, false)) : '');
    body?.();
    w(0, 'ENDBLK', 5, H(), 330, rec, 100, 'AcDbEntity', ...flat, 8, '0', 100, 'AcDbBlockEnd');
  };
  block('*Model_Space', MS);
  if (plain) block('*Paper_Space', PS); else pages.forEach((p, i) => block(p.block, p.rec, i ? () => putSheet(p) : undefined));
  for (const d of dims) {
    const { name, rec } = blk.get(d)!, g = dimGeo(d), tint = (i: number): Props => ({ layer: '0', ...(g.clr[i] !== 256 && { color: g.clr[i] }), ltype: 'ByBlock', lw: -2, ...(d.lts !== undefined && { lts: d.lts }), ...(d.tra !== undefined && { tra: d.tra }), ...(d.inv && { inv: d.inv }) }), pd = tint(0);
    block(name, rec, () => {
      const n0 = out.length; g.segs.forEach(([a, c], i) => put(line(a, c), i < g.ne ? tint(1) : pd, rec));
      g.deco.forEach(([a, c]) => put(line(a, c), pd, rec)); g.arcs.forEach(a => put(arcShape(a), pd, rec));
      g.tris.forEach(t => { w(0, 'SOLID'); common(pd, rec); w(100, 'AcDbTrace'); xy(10, t[0]); xy(11, t[1]); xy(12, t[2]); xy(13, t[2]); });
      put(g.text, tint(2), rec); g.more.forEach(t => put(t, tint(2), rec));
      const z = (d as Shape).lift?.zs?.[0]; if (z) for (let i = n0; i < out.length; i += 2) if (/^3[0-3]$/.test(out[i])) out[i + 1] = f(z);
    });
  }
  for (const v of tabs.values()) { scope = scopes.get(v); block(v.name, v.rec, () => v.def.ents.forEach(e => put(e, e, v.rec)), v.def.base); }
  for (const [b, rec] of recs) { scope = scopes.get(b); block(b.name, rec, () => { if (!b.xref) spill(b.ents, rec, e => { const n = out.length; put(e, e, rec); const h = e.tie?.i !== undefined && (b.dyn || b.of) && fixed.get(e); if (h && !out.some((c, i) => i > n && !((i - n) & 1) && c === '0')) w(1001, ETAG, 1070, 1, 1071, e.tie!.i!, 1005, h, ...(e.tie!.arr ? [1001, ATAG, 1070, 1] : [])); }); }, b.base, !b.xref && b.ents.some(e => e.type === 'text' && e.tag), b.xref, b.bz); }
  scope = undefined;
  for (const { name, rec, r, k } of tipDefs) block(name, rec, () => { if (k) { const p: Props = { layer: '0', color: 0, ltype: 'BYBLOCK', lw: -2 }, t = TICK(k); t.deco.forEach(([a, b]) => put(line(a, b), p, rec)); t.tris.forEach(v => { w(0, 'SOLID'); common(p, rec); w(100, 'AcDbTrace'); xy(10, v[0]); xy(11, v[1]); xy(12, v[2]); xy(13, v[2]); }); return; } if (r) { const p: Props = { layer: '0', color: 0, ltype: 'BYBLOCK', lw: -2 }; put({ type: 'poly', closed: true, v: [-r / 2, r / 2].map(x => ({ x, y: 0, b: 1, w0: r, w1: r })) }, p, rec); if (r === 0.5) put(line(pt(-0.5, 0), pt(-1, 0)), p, rec); } });
  w(0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
  spill(ents, MS, e => put(e, e, MS)); ko.put({ h: '', x: '', roots: [], raws: hold.ents }, hold.map);
  if (pages.length) putSheet(pages[0]);
  const vars: [string, string][] = [['DIMLAYER', doc.layerFor.dim], ['HPLAYER', doc.layerFor.hatch]].filter((v): v is [string, string] => !!v[1]), varDict = vars.length ? H() : '', varH = vars.map(() => H()), setDict = doc.setups.length ? H() : '';
  const pics = [...imgs.values()], imgDict = pics.length ? H() : '', imgVar = pics.length || doc.imageFrame !== 1 ? H() : '';
  { const used = new Set<string>(); for (const o of pics) { const b = plainName(o.d.name) || 'IMAGE'; let n = b; for (let i = 1; used.has(n.toLowerCase()); i++) n = `${b}_${i}`; used.add(n.toLowerCase()); o.name = n; } }
  const wipes = all.some(e => e.type === 'wipe') || doc.wipeFrame !== 1, wipeVar = wipes ? H() : '';
  const msOut = doc.mlStyles.length ? [ML_STD, ...doc.mlStyles].map(s => ({ s, h: H() })) : [], msDict = msOut.length ? H() : '';
  const root = H(), grp = H(), extra = xt.used || JSON.stringify(doc.tabStyles) !== JSON.stringify([stdStyle()]) ? xt.objects(root, doc.tabStyles) : null;
  w(0, 'ENDSEC', 0, 'SECTION', 2, 'OBJECTS', 0, 'DICTIONARY', 5, root, 330, 0, 100, 'AcDbDictionary', 281, 1, ...(net ? [3, NET, 350, net.dict] : []), 3, 'ACAD_GROUP', 350, grp, ...(plain ? [] : [3, 'ACAD_LAYOUT', 350, layDict]), 3, 'ACAD_MLEADERSTYLE', 350, mlDict, ...(msDict ? [3, 'ACAD_MLINESTYLE', 350, msDict] : []), 3, 'ACAD_PLOTSTYLENAME', 350, plotDict, ...(wipes ? [3, 'ACAD_WIPEOUT_VARS', 350, wipeVar] : []), ...(imgDict ? [3, 'ACAD_IMAGE_DICT', 350, imgDict] : []), ...(imgVar ? [3, 'ACAD_IMAGE_VARS', 350, imgVar] : []), ...(varDict ? [3, 'AcDbVariableDictionary', 350, varDict] : []), ...(extra?.entries ?? []), ...(setDict ? [3, 'ACAD_PLOTSETTINGS', 350, setDict] : []), ...hold.entries(root),
    0, 'DICTIONARY', 5, mlDict, 330, root, 100, 'AcDbDictionary', 281, 1, 3, 'Standard', 350, mlStyle,
    0, 'MLEADERSTYLE', 5, mlStyle, 330, mlDict, 100, 'AcDbMLeaderStyle', 179, 2, 170, 2, 171, 1, 172, 0, 90, 2, 40, '0.0', 41, '0.0', 173, 1, 91, BY_BLOCK, 340, byBlock, 92, -2, 290, 1, 42, '2.0', 291, 1, 43, '8.0', 3, 'Standard', 44, '4.0', 300, '', 342, styleH(), 174, 1, 178, 1, 175, 1, 176, 0, 93, BY_BLOCK, 45, '4.0', 292, 0, 297, 0, 46, '4.0', 94, BY_BLOCK, 47, '1.0', 49, '1.0', 140, '1.0', 293, 1, 141, '0.0', 294, 1, 177, 0, 142, '1.0', 295, 0, 296, 0, 143, '3.75', 271, 0, 272, 9, 273, 9, 298, 0,
    0, 'DICTIONARY', 5, grp, 330, root, 100, 'AcDbDictionary', 281, 1, ...grpOut.flatMap(o => [3, esc(o.g.name), 350, o.h]),
    ...grpOut.flatMap(o => [0, 'GROUP', 5, o.h, 102, '{ACAD_REACTORS', 330, grp, 102, '}', 330, grp, 100, 'AcDbGroup', 300, esc(o.g.desc ?? ''), 70, o.g.anon ? 1 : 0, 71, o.g.off ? 0 : 1, ...o.hs.flatMap(h => [340, h])]),
    0, 'ACDBDICTIONARYWDFLT', 5, plotDict, 330, root, 100, 'AcDbDictionary', 281, 1, 3, 'Normal', 350, plotNormal, 100, 'AcDbDictionaryWithDefault', 340, plotNormal,
    0, 'ACDBPLACEHOLDER', 5, plotNormal, 330, plotDict);
  if (!plain) {
    const std = [1, '', 2, 'none_device', 4, '', 6, '', 40, '0.0', 41, '0.0', 42, '0.0', 43, '0.0', 44, '0.0', 45, '0.0', 46, '0.0', 47, '0.0', 48, '0.0', 49, '0.0', 140, '0.0', 141, '0.0', 142, '1.0', 143, '1.0', 70, 1712, 72, 1, 73, 0, 74, 0, 7, '', 75, 0, 76, 0, 77, 2, 78, 300, 147, '1.0', 148, '0.0', 149, '0.0'];
    const flat7 = (r: (string | number)[], ctb?: string) => withCtb(Array.from({ length: r.length / 2 }, (_, i): [number, string | number] => [r[2 * i] as number, r[2 * i + 1]]), ctb && esc(ctb)).flat(), clean = (r?: [number, string][]) => r?.flatMap(([c, v]) => [c, c === 7 && isStb(v) ? '' : esc(v)]);
    /** Khổ ISO tràn lề của "DWG To PDF.pc3", để mở trong AutoCAD là in được ngay. */
    const page = (l: Layout) => { const iso = /^A\d$/.test(paperName(l)), n = (v: number) => v.toFixed(2); return [1, '', 2, iso ? 'DWG To PDF.pc3' : 'none_device', 4, iso ? `ISO_full_bleed_${paperName(l)}_(${n(l.w)}_x_${n(l.h)}_MM)` : '', 6, '', 40, '0.0', 41, '0.0', 42, '0.0', 43, '0.0', 44, f(l.w), 45, f(l.h), 46, '0.0', 47, '0.0', 48, '0.0', 49, '0.0', 140, '0.0', 141, '0.0', 142, f(l.u), 143, '1.0', 70, 688, 72, 1, 73, 0, 74, 5, 7, '', 75, l.u === 1 ? 16 : 0, 76, 0, 77, 2, 78, 300, 147, f(l.u), 148, '0.0', 149, '0.0']; };
    const lay = (h: string, name: string, order: number, rec: string, set: (string | number)[], lo: Pt, hi: Pt) => w(0, 'LAYOUT', 5, h, 102, '{ACAD_REACTORS', 330, layDict, 102, '}', 330, layDict, 100, 'AcDbPlotSettings', ...set, 100, 'AcDbLayout', 1, nameOf(name), 70, 1, 71, order, 10, f(lo.x), 20, f(lo.y), 11, f(hi.x), 21, f(hi.y), 12, '0.0', 22, '0.0', 32, '0.0', 14, f(lo.x), 24, f(lo.y), 34, '0.0', 15, f(hi.x), 25, f(hi.y), 35, '0.0', 146, '0.0', 13, '0.0', 23, '0.0', 33, '0.0', 16, '1.0', 26, '0.0', 36, '0.0', 17, '0.0', 27, '1.0', 37, '0.0', 76, 0, 330, rec);
    w(0, 'DICTIONARY', 5, layDict, 330, root, 100, 'AcDbDictionary', 281, 1, 3, 'Model', 350, modelLay); for (const p of pages) w(3, esc(p.l.name), 350, p.h);
    lay(modelLay, 'Model', 0, MS, flat7(clean(doc.modelPage) ?? std, doc.modelCtb), pt(0, 0), pt(420, 297));
    for (const { l, h, rec } of pages) lay(h, l.name, doc.layouts.indexOf(l) + 1, rec, flat7(clean(l.raw) ?? page(l), l.ctb), l.o, pt(l.o.x + l.w / l.u, l.o.y + l.h / l.u));
  }
  for (const [rec, s] of sorts) w(0, 'DICTIONARY', 5, s.dict, 330, rec, 100, 'AcDbDictionary', 280, 1, 281, 1, 3, 'ACAD_SORTENTS', 360, s.h, ...[...kept.values()].flatMap(k => (k.dict === s.dict ? k.roots.flatMap(([n, h]) => [3, n, 360, h]) : [])), 0, 'SORTENTSTABLE', 5, s.h, 102, '{ACAD_REACTORS', 330, s.dict, 102, '}', 330, s.dict, 100, 'AcDbSortentsTable', 330, rec, ...s.pairs.flatMap(([h, k]) => [331, h, 5, k]));
  if (net) { ko.root = root; net.write(); }
  if (setDict) { const hs = doc.setups.map(s => ({ s, h: H() })); w(0, 'DICTIONARY', 5, setDict, 330, root, 100, 'AcDbDictionary', 281, 1, ...hs.flatMap(({ s, h }) => [3, esc(s.name), 350, h])); for (const { s, h } of hs) w(0, 'PLOTSETTINGS', 5, h, 330, setDict, ...s.c.flatMap(([c, v]) => [c, c < 10 || c === 100 ? esc(v) : v])); }
  for (const d of hold.write(root, esc)) w(...d); ko.put({ h: '', x: '', roots: [], raws: hold.objs }, hold.map);
  for (const [b, k] of kept) { if (![...sorts.values()].some(s => s.dict === k.dict)) w(0, 'DICTIONARY', 5, k.dict, 330, recs.get(b)!, 100, 'AcDbDictionary', 280, 1, 281, 1, ...k.roots.flatMap(([n, h]) => [3, n, 360, h])); ko.put(keepOf(b)!, k.map); }
  for (const { id, e, dict } of reps) {
    const r = e.rep!, map = new Map([[r.h, id], [r.x, dict], [r.to!, recOf(e.def.of ?? e.def)!]]), roots = ko.plan(r, map).flatMap(([n, h]) => [3, n, 360, h]);
    if (e.cut) cutOut.push({ id, hs: [dict, H(), H()], e, more: roots }); else w(0, 'DICTIONARY', 5, dict, 330, id, 100, 'AcDbDictionary', 280, 1, 281, 1, ...roots);
    ko.put(r, map);
  }
  for (const { id, hs: [x, d, s], e, more } of cutOut) {
    const c = e.cut!, all = c.inv ? expand({ ...e, cut: undefined, att: undefined }) : [], back = O.invert(insertMat(e)) ?? O.translate(pt(0, 0)), seen = all.length ? boxOf(all.filter(k => k.type !== 'xline').flatMap(k => { const b = bbox(k); return [pt(b.x0, b.y0), pt(b.x1, b.y0), pt(b.x1, b.y1), pt(b.x0, b.y1)].map(q => O.apply(back, q)); }).concat(c.v)) : boxOf(c.v), v = c.inv ? keyhole(c.v, seen) : c.v, id4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0].flatMap(n => [40, f(n)]);
    w(0, 'DICTIONARY', 5, x, 330, id, 100, 'AcDbDictionary', 280, 1, 281, 1, 3, 'ACAD_FILTER', 360, d, ...(more ?? []), 0, 'DICTIONARY', 5, d, 102, '{ACAD_REACTORS', 330, x, 102, '}', 330, x, 100, 'AcDbDictionary', 280, 1, 281, 1, 3, 'SPATIAL', 360, s,
      0, 'SPATIAL_FILTER', 5, s, 102, '{ACAD_REACTORS', 330, d, 102, '}', 330, d, 100, 'AcDbFilter', 100, 'AcDbSpatialFilter', 70, v.length, ...v.flatMap(q => [10, f(q.x), 20, f(q.y)]), 210, '0.0', 220, '0.0', 230, '1.0', 11, '0.0', 21, '0.0', 31, '0.0', 71, c.off ? 0 : 1, 72, 0, 73, 0, ...id4, ...id4);
  }
  if (msDict) {
    w(0, 'DICTIONARY', 5, msDict, 330, root, 100, 'AcDbDictionary', 281, 1, ...msOut.flatMap(o => [3, esc(o.s.name), 350, o.h]));
    for (const { s, h } of msOut) { w(0, 'MLINESTYLE', 5, h, 102, '{ACAD_REACTORS', 330, msDict, 102, '}', 330, msDict, 100, 'AcDbMlineStyle', 2, esc(s.name), 70, (s.cap ?? 0) & 1 ? ((s.cap ?? 0) & 2 ? 272 : 16) : (s.cap ?? 0) & 2 ? 256 : 0, 3, esc(s.desc ?? ''), 62, 256, 51, '90.0', 52, '90.0', 71, s.els.length); for (const e of s.els) w(49, f(e.o), 62, e.color === undefined ? 256 : nearestAci(e.color), ...(typeof e.color === 'string' ? [420, parseInt(e.color.slice(1), 16)] : []), 6, e.ltype && doc.ltypes[e.ltype] ? nameOf(e.ltype) : 'BYLAYER'); }
  }
  if (imgDict) w(0, 'DICTIONARY', 5, imgDict, 330, root, 100, 'AcDbDictionary', 281, 1, ...pics.flatMap(o => [3, o.name, 350, o.h]));
  for (const { h, d, on } of pics) {
    w(0, 'IMAGEDEF', 5, h, 102, '{ACAD_REACTORS', 330, imgDict, ...on.flatMap(([, re]) => [330, re]), 102, '}', 330, imgDict, 100, 'AcDbRasterImageDef', 90, 0, 1, esc(pathTo(d, true)), 10, f(d.w || 1), 20, f(d.h || 1), 11, '0.01', 21, '0.01', 280, d.state === 'unloaded' ? 0 : 1, 281, 0);
    for (const [id, re] of on) w(0, 'IMAGEDEF_REACTOR', 5, re, 330, id, 100, 'AcDbRasterImageDefReactor', 90, 2, 330, id);
  }
  if (imgVar) w(0, 'RASTERVARIABLES', 5, imgVar, 102, '{ACAD_REACTORS', 330, root, 102, '}', 330, root, 100, 'AcDbRasterVariables', 90, 0, 70, doc.imageFrame, 71, 1, 72, 0);
  if (wipes) w(0, 'WIPEOUTVARIABLES', 5, wipeVar, 102, '{ACAD_REACTORS', 330, root, 102, '}', 330, root, 100, 'AcDbWipeoutVariables', 70, doc.wipeFrame);
  if (varDict) { w(0, 'DICTIONARY', 5, varDict, 330, root, 100, 'AcDbDictionary', 281, 1, ...vars.flatMap(([n], i) => [3, n, 350, varH[i]])); vars.forEach(([, v], i) => w(0, 'DICTIONARYVAR', 5, varH[i], 102, '{ACAD_REACTORS', 330, varDict, 102, '}', 330, varDict, 100, 'DictionaryVariables', 280, 0, 1, nameOf(v))); }
  if (layXd) {
    const d = H(), hs = doc.states.map(() => H());
    w(0, 'DICTIONARY', 5, layXd, 330, layTab, 100, 'AcDbDictionary', 280, 1, 281, 1, 3, 'ACAD_LAYERSTATES', 360, d, 0, 'DICTIONARY', 5, d, 330, layXd, 100, 'AcDbDictionary', 281, 1, ...doc.states.flatMap((s, i) => [3, esc(s.name), 350, hs[i]]));
    doc.states.forEach((s, i) => {
      const ls = s.layers.filter(l => layerH.has(l.name)), own = ls.filter(l => typeof l.color === 'string');
      w(0, 'XRECORD', 5, hs[i], 102, '{ACAD_REACTORS', 330, d, 102, '}', 330, d, 100, 'AcDbXrecord', 280, 1, 91, s.mask ?? 1023, 301, esc(s.desc ?? ''), 290, 0, 302, nameOf(s.current ?? doc.current));
      for (const l of ls) { const c = nearestAci(l.color); w(330, layerH.get(l.name)!, 90, (l.visible ? 0 : 1) + (l.frozen ? 2 : 0) + (l.locked ? 4 : 0) + (l.noPlot ? 0 : 8), 62, c, 370, l.lw, 331, ltH.get(l.ltype.toUpperCase()) ?? ltH.get('CONTINUOUS')!, 1, `Color_${c}`); }
      // Màu 24 bit đi kèm trong dữ liệu mở rộng của HeronCAD; phần mềm khác thấy màu gần nhất trong bảng màu
      if (own.length) w(1001, 'HERONCAD', ...own.flatMap(l => [1005, layerH.get(l.name)!, 1071, parseInt((l.color as string).slice(1), 16)]));
    });
  }
  for (const { h, x, r, v, lay, snap } of viewX) w(0, 'DICTIONARY', 5, x, 330, h, 100, 'AcDbDictionary', 280, 1, 281, 1, 3, 'ADSK_XREC_VTRVIEWINFO', 360, r, 0, 'XRECORD', 5, r, 102, '{ACAD_REACTORS', 330, x, 102, '}', 330, x, 100, 'AcDbXrecord', 280, 1, ...(v.cat ? [300, esc(v.cat)] : [290, 0]), ...(snap ? [302, esc(snap)] : [292, 0]), ...(lay ? [330, lay] : [293, 0]), 294, v.mark ? 1 : 0);
  if (extra) extra.write(); else xt.loose();
  for (const [d, { h, o, dict: x }] of pinned) if (x) w(0, 'DIMASSOC', 5, h, 102, '{ACAD_REACTORS', 330, x, 102, '}', 330, x, 100, 'AcDbDimAssoc', 330, fixed.get(d)!, 90, o.mask, 70, o.trans, 71, 0, ...o.body);
  w(0, 'ENDSEC', 0, 'EOF');
  const body = out.splice(0);
  const multi = leads.some(e => !e.old); // MULTILEADER chỉ có từ AutoCAD 2008: ghi AC1018 thì ODA bỏ mất đối tượng này
  const newer = multi || !!extra || late || framed || kept.size > 0 || hold.size > 0, now = { ...doc.dimCur(), ...doc.dimOver };
  const dimHead = VARS.flatMap((v): (string | number)[] => { if (v.late && !newer) return []; const x = now[v.k]; return [9, '$' + v.v, ...(v.t === 'y' ? [7, nameOf(now.st?.name ?? 'Standard')] : v.t === 't' ? [1, esc(tipName(x as string))] : v.t === 's' ? [1, esc(x as string)] : v.t === 'r' ? [40, f(x as number)] : [70, x as number])]; });
  // AutoCAD biến đối tượng thành proxy nếu lớp của nó khai báo 0 đối tượng (mã 91), nên phải đếm thật trong phần thân
  const count = new Map<string, number>(); for (let i = 0; i < body.length; i += 2) if (body[i] === '0') count.set(body[i + 1], (count.get(body[i + 1]) ?? 0) + 1);
  const classes: (string | number)[] = newer || wipes || imgVar || sorts.size || pinned.size || dims.some(d => d.x?.jog || d.arc) ? [0, 'SECTION', 2, 'CLASSES', ...ko.classes(), ...(dims.some(d => d.arc) ? [0, 'CLASS', 1, 'ARC_DIMENSION', 2, 'AcDbArcDimension', 3, 'ObjectDBX Classes', 90, 1025, 91, 0, 280, 0, 281, 1] : []), ...(pinned.size ? [0, 'CLASS', 1, 'DIMASSOC', 2, 'AcDbDimAssoc', 3, 'AcDbDimAssoc|Product Desc:     AcDim ARX App For Dimension|Company:          Autodesk, Inc.|WEB Address:      www.autodesk.com', 90, 0, 91, 0, 280, 0, 281, 0] : []), ...(sorts.size ? [0, 'CLASS', 1, 'SORTENTSTABLE', 2, 'AcDbSortentsTable', 3, 'ObjectDBX Classes', 90, 0, 91, 0, 280, 0, 281, 0] : []), ...(imgVar ? IMAGE_CLASSES : []), ...(wipes ? WIPE_CLASSES : []), ...(dims.some(d => d.x?.jog) ? [0, 'CLASS', 1, 'LARGE_RADIAL_DIMENSION', 2, 'AcDbRadialDimensionLarge', 3, 'ObjectDBX Classes', 90, 1025, 91, 0, 280, 0, 281, 1] : []), ...(newer ? [0, 'CLASS', 1, 'MULTILEADER', 2, 'AcDbMLeader', 3, 'ACDB_MLEADER_CLASS', 90, 1025, 91, 0, 280, 0, 281, 1, 0, 'CLASS', 1, 'MLEADERSTYLE', 2, 'AcDbMLeaderStyle', 3, 'ACDB_MLEADERSTYLE_CLASS', 90, 4095, 91, 0, 280, 0, 281, 0, ...(extra ? CLASSES : [])] : []), 0, 'ENDSEC'] : [];
  for (const [n, v] of ko.cls) count.set(n, v.n);
  for (let i = 0, n = ''; i < classes.length; i += 2) if (classes[i] === 1) n = String(classes[i + 1]); else if (classes[i] === 91) classes[i + 1] = count.get(n) ?? 0;
  const ver = framed || kept.size || hold.size ? 'AC1032' : newer ? 'AC1024' : 'AC1018';
  w(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, ver, 9, '$DWGCODEPAGE', 3, 'ANSI_1252', ...STD.flatMap(([k]) => (doc.info[k] ? [9, '$' + k.toUpperCase(), 1, encProp(doc.info[k]!)] : [])), ...doc.info.custom.flatMap(([k, v]) => [9, '$CUSTOMPROPERTYTAG', 1, encProp(k), 9, '$CUSTOMPROPERTY', 1, encProp(v)]),
    ...Object.entries({ MEASUREMENT: [[70, '1']] as Pair[], ...(pinned.size && { DIMASSOC: [[280, '2']] as Pair[] }), ...doc.vars }).flatMap(([k, ps]) => [9, '$' + k, ...ps.flat()]),
    9, '$CECOLOR', 62, doc.color === undefined ? 256 : nearestAci(doc.color), 9, '$CELTYPE', 6, !doc.ltype ? 'ByLayer' : doc.ltype === 'BYBLOCK' ? 'ByBlock' : nameOf(doc.ltype), 9, '$CELWEIGHT', 370, doc.lw ?? -1, 9, '$CELTSCALE', 40, f(doc.lts ?? 1), 9, '$HANDSEED', 5, H(), 9, '$INSUNITS', 70, doc.units, 9, '$INSBASE', 10, f(doc.base.x), 20, f(doc.base.y), 30, '0.0', 9, '$TILEMODE', 70, doc.tab && !plain ? 0 : 1, 9, '$PSLTSCALE', 70, doc.pslt ? 1 : 0, 9, '$PSTYLEMODE', 290, 1,
    9, '$LTSCALE', 40, f(doc.ltscale), 9, '$CLAYER', 8, nameOf(doc.current), 9, '$TEXTSTYLE', 7, nameOf(doc.textStyle.name), 9, '$DIMSTYLE', 2, nameOf(doc.dimCur().name), ...(msDict ? [9, '$CMLSTYLE', 2, esc(mlNow(doc).name)] : []), ...dimHead, 9, '$EXTMIN', 10, f(b.x0), 20, f(b.y0), 30, '0.0', 9, '$EXTMAX', 10, f(b.x1), 20, f(b.y1), 30, '0.0', 0, 'ENDSEC', ...classes);
  const text = [...out, ...body, ''].join('\r\n'); if (ver < 'AC1021') return text;
  // Từ bản 2007 DXF là UTF-8: ghi chữ thật, vì ODA để nguyên mã \U+ trong DWG. Nửa cặp thay thế đứng lẻ thì vẫn phải viết bằng mã
  return text.replace(/\\U\+D[89AB][0-9A-F]{2}\\U\+D[C-F][0-9A-F]{2}|\\U\+(?!00[0-9]|D[89A-F])[0-9A-F]{4}/g, m => String.fromCharCode(...m.slice(3).split('\\U+').map(h => parseInt(h, 16))));
}
