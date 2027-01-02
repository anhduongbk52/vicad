/**
 * Bộ máy lệnh. Mỗi lệnh là một generator: `yield` một yêu cầu (điểm, chọn, số...) và nhận câu trả lời
 * từ chuột hoặc dòng lệnh. Không phụ thuộc giao diện nên kiểm thử được trực tiếp.
 */
import { type Ucs, WORLD, toUcs, toWorld, ucsOf } from './ucs';
import { type Frame, frameBox, inFrame } from './ops';
import { type Cam, turned } from './tiles';
import type { ImgDef } from './image';
import type { Easy } from './easy';
import { lang, tr } from './lang';
import { parseNum } from './calc';
import { EN } from './en';
import { DimOver, DimStyle, textH } from './dimstyle';
import { Box, Pt, add, boxOf, dist, dot, mid, mul, pt, polar, sub, unit } from './geom';
import { Entity, Shape, TextS, hitDist, bbox, inPoly, nearest } from './entities';
import { isWide } from './width';
import { overlap } from './geom';
import type { RefEdit } from './refedit';
import { Doc } from './doc';
import { Mat, OpError, arcFromBulge } from './ops';
import { SNAP_MODES, SnapMode, findSnap } from './snap';
import { expand } from './blocks';
import { parseScale } from './scale';
import { mkVp, sheetOf } from './vport';
import { boundsOf } from './ops';

type Opts = Record<string, string>;
/** Chữ đang gõ dở. was: chữ lúc mở, để biết có sửa không. */
export interface Draft { s: string; a: number; b: number; was: string; z: Easy }
/** Ô gõ chữ có trường. empty: chữ gửi đi khi xóa trống. redo: mở lại ô với chữ đang gõ dở, sau khi bấm chọn trên bản vẽ. */
export interface Typing extends Draft { empty?: string; redo: (d: Draft) => Cmd }
export type Req =
  | { kind: 'point'; msg: string; /** Nhận cả cao độ Z gõ vào. */ z?: true; /** Cách gõ khác của một lựa chọn, không hiện ra: CL là C của PLINE. */ also?: Record<string, string>; /** Giá trị mặc định khi hỏi độ dài hoặc góc. */ def?: string; base?: Pt; opts?: Opts; num?: boolean; turn?: boolean; preview?: (p: Pt) => (Shape | Ghost)[]; box?: Pt; rect?: Pt; /** Góc xoay của rect, radian. */ rot?: number; noSnap?: boolean; /** Chữ hiện cạnh con trỏ, như địa chỉ ô bảng đang trỏ. */ tag?: (p: Pt) => string | undefined }
  | { kind: 'select'; msg: string; opts?: Opts; /** Áp dụng ngay sau mỗi lần chọn, không chờ Enter. */ live?: boolean; /** Chọn trong bản vẽ khác với bản đang sửa: phần nền lúc sửa khối tại chỗ. */ from?: Doc }
  | { kind: 'pick'; msg: string; /** Nhận nét nằm trong khối, tô riêng nét đó. */ deep?: boolean; opts?: Opts; num?: boolean; preview?: (id: number, p: Pt, shift: boolean) => Shape[] }
  | { kind: 'value'; msg: string; opts?: Opts; def?: string; num?: boolean }
  | { kind: 'text'; msg: string; def?: string; /** Nội dung tự do: trong file lệnh, dấu cách là ký tự chứ không phải Enter. */ free?: boolean; /** Chữ đang được soạn: giao diện mở ô gõ ngay trên bản vẽ. once: Enter là xong. */ at?: TextS & { id?: number }; once?: boolean; /** Phần hình đã có, vẽ kèm trong lúc gõ chữ. */ ghost?: Shape[]; /** Chữ nhận trường xen giữa, viết dạng {=...}. */ fld?: Typing };
/** Hình xem trước của rất nhiều đối tượng: giữ nguyên danh sách, chỉ thêm phép biến đổi. */
export interface Ghost { type: 'ghost'; es: Entity[]; m: Mat }
/** point: num nhận một số (turn: số đó là góc); rect: góc đầu của hình chữ nhật; box: khung quét. */
export type Ans = { pt: Pt } | { num: number; /** Số gõ kèm XP: tỷ lệ so với giấy. */ xp?: boolean } | { opt: string } | { text: string } | { id: number; p: Pt; shift: boolean } | null;
export type Cmd = Generator<Req, void, Ans>;
export interface Command { name: string; aliases: string[]; label: string; group: string; run?: (h: Runner) => Cmd; act?: () => void; key?: string; /** Chạy được giữa lệnh khác ('CAL): lệnh kia đứng chờ rồi nhận kết quả. */ over?: true }
/** Lệnh đang chạy. under: lệnh đứng chờ bên dưới, cùng những gì phải trả lại cho nó. */
export interface Active { cmd: Command; gen: Cmd; req: Req; /** Cách nhập một điểm qua nhiều bước: FROM, M2P, lọc .X .Y, khóa góc; pts là các điểm đã có. */ hold?: { k: 'FROM' | 'M2P' | '.X' | '.Y' | '<'; pts: Pt[]; a?: number } | null; under?: { act: Active; last: Pt; show: Runner['show']; snapOnce: Runner['snapOnce']; dropping: boolean } }
export interface ViewApi { extents(): void; window(a: Pt, b: Pt): void; previous(): void; pan(d: Pt): void; box(): Box; /** Ghi chỗ đang nhìn vào bản vẽ (doc.eye hoặc ô đang làm việc) trước khi lệnh đọc nó. */ keep?(): void; /** Chỗ đang nhìn của tab Model kèm góc xoay; undefined khi đang ở trên giấy. */ cam?(): Cam | undefined; look?(c: Cam): void }

/** Lệnh chỉ đổi chỗ nhìn: không đụng tới phần đang chọn. */
const LOOK = new Set(['ZOOM', 'PAN', 'VIEW', '-VIEW', 'PLAN', 'SELECT']);
const SNAP_WORDS: Record<string, SnapMode | 'none'> = { ...Object.fromEntries(SNAP_MODES.map(m => [m.word, m.id])), ENDP: 'end', CENTER: 'cen', NODE: 'node', QUAD: 'quad', PERP: 'per', NEAR: 'near', PAL: 'par', NON: 'none', NONE: 'none' };

export { parseNum };
/** Số gõ ở dòng lệnh: 3-1/2 là ba rưỡi như AutoCAD, còn lại là phép tính. */
const typedNum = (s: string) => { const m = /^\s*([-+]?)(\d+)-(\d+)\/(\d+)\s*$/.exec(s); return m && +m[4] ? (m[1] === '-' ? -1 : 1) * (+m[2] + +m[3] / +m[4]) : parseNum(s); };
/** Góc gõ kiểu AutoCAD, ra độ: 45, 45d30'15", 50g (grad), 0.5r (radian), N45d30'E (hướng so với bắc nam). */
export function parseAngle(s: string): number | null {
  const t = s.trim(), b = /^([NS])(.+)([EW])$/i.exec(t); if (b) { const a = parseAngle(b[2]); if (a === null || a < 0 || a > 90) return null; const e = b[3].toUpperCase() === 'E'; return b[1].toUpperCase() === 'N' ? (e ? 90 - a : 90 + a) : e ? 270 + a : 270 - a; }
  const d = /^([-+]?)(\d+(?:\.\d+)?)d(?:(\d+(?:\.\d+)?)')?(?:(\d+(?:\.\d+)?)")?$/i.exec(t); if (d) return (d[1] === '-' ? -1 : 1) * (+d[2] + +(d[3] ?? 0) / 60 + +(d[4] ?? 0) / 3600);
  const u = /^([-+]?\d*\.?\d+)([gr])$/i.exec(t); return u ? +u[1] * (u[2].toLowerCase() === 'g' ? 0.9 : 180 / Math.PI) : parseNum(t);
}
/** Phân tích tọa độ: "x,y", "@dx,dy", "@r<góc", "r<góc", "#x,y". Mỗi số có thể là phép tính. */
export function parsePoint(s: string, last: Pt): Pt | null {
  const m = /^([@#]?)([^,;<]+)([,;<])([^,;<]+)$/.exec(s.trim()), a = m && typedNum(m[2]), b = m && (m[3] === '<' ? parseAngle(m[4]) : typedNum(m[4]));
  if (!m || a === null || b === null) return null;
  const v = m[3] === '<' ? polar(pt(0, 0), a, (b * Math.PI) / 180) : pt(a, b);
  return m[1] === '@' ? add(last, v) : v;
}

/** Chữ gõ ứng với lựa chọn nào: mã của nó, hoặc phần đầu tên tiếng Anh dài hơn mã (Close, WINDOW). Dấu _ ở đầu là cách AutoCAD ghi tên gốc. */
export function optOf(opts: Opts | undefined, s: string): string | null {
  const w = s.trim().toUpperCase().replace(/^_/, ''); if (!opts || !w) return null; if (Object.hasOwn(opts, w)) return w;
  return w.length > 2 && /^[A-Z ]+$/.test(w) ? Object.keys(opts).filter(k => w.startsWith(k) && (lang === 'en' ? opts[k] : EN[opts[k]] ?? '').toUpperCase().startsWith(w)).sort((a, b) => b.length - a.length)[0] ?? null : null;
}
/** Nơi đọc được file: gắn, nạp lại, đổi đường dẫn bản vẽ tham chiếu. */
export interface RefHost { attachImage(path?: string): void; reloadImages(defs: ImgDef[]): void; attach(o: { overlay?: boolean; path?: string }): void; reload(names: string[]): void; relink(name: string, path: string): void }
/** Điểm đầu của đường dóng tới con trỏ, như AutoCAD kéo từ điểm gốc; null khi không cần hoặc hình xem trước đã có nét đó. */
export function rubber(q: Req | null, ps: readonly (Shape | Ghost)[] = []): Pt | null {
  if (q?.kind !== 'point' || !q.base || q.rect || q.box || q.noSnap) return null;
  const b = q.base, at = (p: Pt) => Math.abs(p.x - b.x) + Math.abs(p.y - b.y) < 1e-9 * (1 + Math.abs(b.x) + Math.abs(b.y));
  return ps.slice(0, 3).some(s => (s.type === 'line' && (at(s.a) || at(s.b)) && !('id' in s)) || (s.type === 'poly' && !('id' in s) && s.v.some(at))) ? null : b;
}
export class Runner {
  refs: RefHost | null = null;
  /** Nơi mở được bản vẽ khác: other để đọc một file (không vào thẻ), show để hiện bản vẽ mới trong thẻ riêng. */
  io: { other(f: (d: Doc, name: string) => void): void; show(d: Doc, name: string): void } | null = null;
  sel = new Set<number>();
  /** Vùng chọn mà lệnh đang chạy đã lấy làm đầu vào. */
  used: Set<number> | null = null;
  /** Phần đang chọn lúc lệnh bắt đầu, và lệnh đã hỏi người dùng lần nào chưa. */
  private held: { sel: Set<number>; ids: number[]; asked: boolean } | null = null;
  /** Nhóm đối tượng của lệnh trước, gọi lại bằng P khi được hỏi chọn. */
  prevSel = new Set<number>();
  active: Active | null = null;
  /** Đang ở trong lệnh chạy giữa lệnh khác. */
  get nested() { return !!this.active?.under; }
  /** Kết quả mà lệnh chạy giữa lệnh khác để lại cho lệnh đang chờ. */
  yields: string | null = null;
  /** Trả lời thay người dùng; giao diện thay bằng cách nhập của dòng lệnh. */
  feed: (s: string) => void = s => { const r = this.req; if (this.scripted && r?.kind === 'point' && r.base) this.cursor = r.base; this.submit(s); };
  lastCmd = '';
  /** File lệnh đang chạy: vài lệnh hỏi ngắn hơn, đúng như AutoCAD khi đọc .scr. */
  scripted = false;
  /** Điểm nhập gần nhất, gốc cho tọa độ @. */
  last: Pt = pt(0, 0);
  /** Vị trí con trỏ sau khi bắt điểm/vuông góc. */
  cursor: Pt = pt(0, 0);
  snapOnce: SnapMode | 'none' | null = null;
  /** Hình kết quả đo, chỉ hiện trong lúc lệnh còn chạy; px là số đơn vị bản vẽ của một pixel. */
  show: ((px: number) => Shape[]) | null = null;
  /** Đang bật chế độ vuông góc (F8). */
  ortho: () => boolean = () => false;
  view: ViewApi = { extents() {}, window() {}, previous() {}, pan() {}, box: () => ({ x0: 0, y0: 0, x1: 100, y1: 100 }) };
  commands = new Map<string, Command>();
  /** Giá trị nhớ giữa các lần chạy lệnh. */
  mem = { offset: 10, arrAssoc: 0, fillet: 5, ch1: 5, ch2: 5, textH: 3.5, textRot: 0, hatch: 'ANSI31', hScale: 1, hAngle: 0, /** HPASSOC: hatch mới liên kết với đường bao. */ hAssoc: 1, /** HPISLANDDETECTION. */ hIsl: 1, block: '', lenMode: 'DE', lenVal: 10, divide: 4, measure: 10, donutIn: 5, donutOut: 10, cloud: 10, splineCv: false, radius: 0, polyR: 10, /** Bề rộng nét của lần vẽ đa tuyến gần nhất. */ plw: 0, just: 'L', copyOne: false, offErase: false, offCur: false, noTrim: false, chLen: 5, chAng: 0, leadCurve: false, leadBare: false, leadLand: false, sides: 6, /** Bo, vát, góc xoay (độ) và kích thước hình chữ nhật gần nhất. */ /** Chế độ của ATTDEF: ẩn, các cờ của md, khóa vị trí, nhiều dòng. */ att: { hid: false, md: 0, fix: true, long: false }, rect: { lw: 0, r: 0, d1: 0, d2: 0, rot: 0, w: 10, h: 10 }, copyN: 5, qdim: 'C', /** Gốc của kích thước tọa độ; null là gốc của hệ trục đang dùng. */ ord: null as Pt | null };
  log: (s: string, err?: boolean) => void = () => {};
  /** Lệnh ném lỗi ngoài dự tính, và tên lệnh vừa gọi: cho log lỗi. */
  onError: (e: unknown) => void = () => {};
  onRun: (name: string) => void = () => {};
  onChange: () => void = () => {};
  constructor(public doc: Doc) {}
  /** Biến kích thước đang có hiệu lực: kiểu hiện hành cộng các giá trị đặt riêng. */
  get dim(): DimStyle { return { ...this.doc.dimCur(), ...this.doc.dimOver }; }
  /** Đặt biến kích thước cho các kích thước vẽ sau đó, không đụng tới kiểu. */
  setDim(p: DimOver) { const s = this.doc.dimCur(), o = { ...this.doc.dimOver, ...p }; this.doc.dimOver = Object.fromEntries(Object.entries(o).filter(([k, v]) => v !== s[k as keyof DimStyle])); }
  /** Cỡ chữ kích thước đã nhân tỷ lệ chung. */
  get dimH() { return textH(this.dim); }
  get dimCen() { const s = this.dim; return s.cen * (s.scale || 1); }

  register(cs: Command[]) { for (const c of cs) this.commands.set(c.name, c); }
  find(word: string): Command | undefined {
    const w = word.trim().toUpperCase().replace(/^['._]+(?=.)/, ''); // '_ZOOM, _.LINE: tiền tố của AutoCAD
    return this.commands.get(w) ?? [...this.commands.values()].find(c => c.aliases.includes(w));
  }
  get req() { return this.active?.req ?? null; }
  /** Đang sửa khối tại chỗ. */
  ref: RefEdit | null = null;
  /** Đang sửa khối tại chỗ: đối tượng bên ngoài khối đã chọn sẵn để đưa vào khối (REFSET). Không lệnh nào khác dùng tới. */
  far: ReadonlySet<number> = new Set();
  /** Chọn thêm hoặc bỏ chọn đối tượng bên ngoài khối. */
  takeFar(ids: Iterable<number>, remove = false) { const b = this.ref?.back, s = new Set(this.far); if (b) for (const i of ids) if (remove) s.delete(i); else { const e = b.get(i); if (e && b.isEditable(e) && e.type !== 'viewport') s.add(i); } this.far = s; }
  /** Bản vẽ mà việc chọn đang nhắm tới. */
  get pool(): Doc { const r = this.req; return r?.kind === 'select' && r.from ? r.from : this.doc; }

  start(word: string) {
    const c = this.find(word);
    if (!c) { this.log(tr`Không có lệnh "${word}".`, true); return; }
    const a = this.active;
    if (c.over && a && (a.under || a.req.kind !== 'text')) {
      if (a.under) return this.log(tr`Lệnh ${a.cmd.name} đang chạy rồi.`, true);
      const under = { act: a, last: this.last, show: this.show, snapOnce: this.snapOnce, dropping: this.dropping };
      this.active = { cmd: c, gen: null as unknown as Cmd, req: null as unknown as Req, under }; this.active.gen = c.run!(this); this.onRun(c.name); return this.step(null, true);
    }
    this.cancel(true);
    this.lastCmd = c.name; this.onRun(c.name);
    if (c.act) { c.act(); this.onChange(); return; }
    this.exec(c, c.run!(this));
  }
  exec(cmd: Command, gen: Cmd) {
    if (this.sel.size) this.prevSel = new Set(this.sel);
    if (this.far.size && cmd.name !== 'REFSET') this.far = new Set();
    this.doc.begin();
    this.used = null; this.held = LOOK.has(cmd.name) ? null : { sel: this.sel, ids: [...this.sel], asked: false }; this.active = { cmd, gen, req: null as unknown as Req };
    this.step(null, true);
  }
  /** Cách phần đang chọn được chọn: các khung cắt đã quét, và đối tượng do khung đó bắt; đối tượng khác là chọn nguyên cái. STRETCH cần biết. */
  private how = { sel: this.sel, v: -1, /** Khung cắt đầu tiên chọn được từng đối tượng; vắng mặt là chọn nguyên cả. */ cut: new Map<number, Frame>(), /** Chọn bằng ALL. */ all: false };
  /** Phần đang chọn lấy bằng ALL: AutoCAD xếp đối tượng mới nhất lên đầu. */
  get byAll() { return this.how.all && this.how.sel === this.sel; }
  /** Đang bỏ bớt (gõ R lúc chọn), gõ A để thêm lại. */
  dropping = false;
  /** Thêm hoặc bỏ đối tượng khỏi phần đang chọn. box: khung cắt đã dùng. */
  take(ids: Iterable<number>, box?: Frame, remove = this.dropping) {
    if (remove) { for (const i of ids) this.sel.delete(i); return; }
    if (!this.sel.size || this.how.sel !== this.sel || (!this.active && this.how.v !== this.doc.version)) this.how = { sel: this.sel, v: this.doc.version, cut: new Map(), all: false };
    for (const i of ids) if (!this.sel.has(i)) { this.sel.add(i); if (box) this.how.cut.set(i, box); else this.how.cut.delete(i); }
  }
  /** Tọa độ gõ vào luôn theo hệ trục gốc: trợ lý AI và lệnh tự cài làm việc theo hệ trục này. */
  wcs = false;
  /** Hệ trục đang dùng: tọa độ và góc gõ vào, đọc ra đều theo nó. */
  get ucs(): Ucs { return this.wcs ? WORLD : ucsOf(this.ref?.main ?? this.doc); }
  inU = (p: Pt) => toUcs(this.ucs, p);
  /** Véc tơ của bản vẽ nhìn theo trục của hệ trục đang dùng. */
  flat(v: Pt) { return turned(v, -this.ucs.a); }
  /** Bốn góc hình chữ nhật có đường chéo ab, cạnh song song với hệ trục đang dùng. */
  corners(a: Pt, b: Pt): Pt[] { const u = this.ucs, p = toUcs(u, a), q = toUcs(u, b); return [a, toWorld(u, pt(q.x, p.y)), b, toWorld(u, pt(p.x, q.y))]; }
  /** Điểm gõ vào: theo hệ trục đang dùng; có dấu * ở đầu là theo hệ trục gốc. */
  private typed(s: string, raw = false): Pt | null { const z = /^(\s*[@#]?\*?[^,;<]+[,;<][^,;<]+)[,;]([^,;<]+)$/.exec(s); if (z) { const h = parseNum(z[2]), q = h === null ? null : this.typed(z[1], true); if (q && this.wantZ()) return /^\s*@/.test(s) ? { ...q, rise: h! } as Pt : { ...q, z: h! } as Pt; if (q && h) this.log(tr`Đã bỏ cao độ Z = ${z[2].trim()}: HeronCAD vẽ trên mặt phẳng.`); return q; } if (!raw && this.wantZ()) { const q = this.typed(s, true); return q && { ...q, ...(/^\s*@/.test(s) ? { rise: 0 } : { z: 0 }) } as Pt; } if (s.trim() === '@') return this.last; const w = /^\s*(@?)\*(.*)$/.exec(s); if (w) return parsePoint(w[1] + w[2], this.last); const u = this.ucs, p = parsePoint(s, toUcs(u, this.last)); return p && toWorld(u, p); }
  /** Điểm đang hỏi nhận cả cao độ gõ vào: z là cao độ tuyệt đối (gõ thiếu là 0), rise là phần cộng thêm khi gõ với @. */
  private wantZ() { return this.req?.kind === 'point' && !!this.req.z && !this.hold && !this.snapOnce; }
  /** Khung chọn có hai góc a, b chỉ trên màn hình. */
  zone(a: Pt, b: Pt): Frame { const tw = this.view.cam?.()?.tw; return tw ? { ...boxOf([turned(a, tw), turned(b, tw)]), tw } : boxOf([a, b]); }
  /** Các khung cắt và đối tượng chúng bắt; null khi phần đang chọn không do take() lập. fresh: bản vẽ cũng phải chưa đổi từ lúc đó. */
  cuts(fresh = false) { const w = this.how; return w.sel === this.sel && (!fresh || w.v === this.doc.version) ? w : null; }
  private step(a: Ans, first = false) {
    const cur = this.active;
    if (!cur) return;
    this.snapOnce = null; this.frame = null; this.dropping = false; cur.hold = null;
    if (cur.req?.kind === 'select' && this.sel.size) this.prevSel = new Set(this.sel);
    try {
      const r = first ? cur.gen.next() : cur.gen.next(a);
      if (r.done) this.finish(); else { cur.req = r.value; if (this.held && !cur.under) this.held.asked = true; }
    } catch (e) {
      if (e instanceof OpError) this.log(e.message, true);
      else { this.log(tr('Lỗi nội bộ, đã hủy thay đổi của lệnh: ') + (e as Error).message, true); console.error(e); if (!cur.under) this.doc.rollback(); this.onError(e); }
      this.yields = null;
      this.finish();
    }
    this.onChange();
  }
  /** Đang chọn bằng khung W, C, đa giác WP, CP hoặc hàng rào F; pts là các điểm đã có. */
  frame: { how: 'W' | 'C' | 'WP' | 'CP' | 'F'; pts: Pt[] } | null = null;
  private finish() {
    const u = this.active?.under, v = this.yields; this.yields = null;
    if (u) { this.frame = null; this.active = u.act; this.last = u.last; this.show = u.show; this.snapOnce = u.snapOnce; this.dropping = u.dropping; if (v !== null) { this.snapOnce = null; this.feed(v); } return; } // giá trị đã tính xong, không bắt điểm lần nữa
    // Lệnh đã dùng vùng chọn thì bỏ chọn, như AutoCAD; lệnh tự đặt vùng chọn mới thì giữ. Lấy lại bằng P.
    // Lệnh có hỏi mà không dùng vùng chọn (LINE, TRIM...) cũng vậy; lệnh xem hình và lệnh làm xong ngay (ZE, SAVE...) thì giữ.
    const w = this.held; this.held = null; if (w?.asked && w.sel === this.sel && w.ids.length === this.sel.size && w.ids.every(i => this.sel.has(i))) this.used = this.sel;
    if (this.used === this.sel && this.sel.size) { this.prevSel = new Set(this.sel); this.sel.clear(); } this.used = null;
    this.frame = null; this.active = null; this.show = null; this.doc.commit(); this.told(); this.prune();
  }
  /** Báo các vùng gạch vừa mất liên kết. */
  told() { const gone = this.doc.flattened; this.doc.flattened = 0; if (gone) this.log(tr`${gone} đối tượng 3D đã thành hình phẳng: lệnh này không giữ được cao độ, độ dày hay độ nghiêng của chúng.`, true); const n = this.doc.loosened; this.doc.loosened = 0; if (n) this.log(n === 1 ? tr('Đã bỏ liên kết của vùng gạch với đường bao.') : tr`Đã bỏ liên kết của ${n} vùng gạch với đường bao.`); const k = this.doc.unpinned; this.doc.unpinned = 0; if (k) this.log(k === 1 ? tr('Kích thước không còn bám vào hình.') : tr`${k} kích thước không còn bám vào hình.`); }
  prune() { if (this.far.size) { const b = this.ref?.back; if (![...this.far].every(i => b?.get(i))) this.far = new Set([...this.far].filter(i => b?.get(i))); } for (const id of this.sel) { const e = this.doc.get(id); if (!e || !this.doc.isEditable(e)) this.sel.delete(id); } }

  /** Esc: dừng lệnh, giữ phần đã hoàn thành; không có lệnh thì bỏ chọn. */
  cancel(keepSel = false) {
    if (this.active) { for (let a: Active | undefined = this.active; a; a = a.under?.act) { this.active = a; a.gen.return(); } this.yields = null; this.finish(); this.log(tr('*Hủy*')); }
    else if (!keepSel) { this.sel.clear(); this.far = new Set(); }
    this.snapOnce = null;
    this.onChange();
  }
  /** Phím Esc: đang ở lệnh chạy giữa lệnh khác thì chỉ bỏ lệnh đó, quay về lệnh đang chờ. */
  esc() { if (!this.nested) return this.cancel(); const u = this.active!.under!.act; this.active!.gen.return(); this.yields = null; this.finish(); this.log(tr`Trở lại lệnh ${u.cmd.name}.`); this.onChange(); }
  undo() { if (this.active) this.cancel(); if (!this.doc.undo()) this.log(tr('Không còn gì để hoàn tác.')); this.prune(); this.onChange(); }
  redo() { if (this.active) this.cancel(); if (!this.doc.redo()) this.log(tr('Không còn gì để làm lại.')); this.prune(); this.onChange(); }

  /** Sang tab khác (0 là Model), hoặc vào khung nhìn vp của layout. Lần đầu mở một layout thì tạo sẵn một khung nhìn. */
  go(tab: number, vp = 0) {
    const d = this.doc;
    if (d.tab === tab && d.vp === vp) return;
    if (this.ref) { this.log(tr('Đang sửa khối tại chỗ: lưu hoặc bỏ (REFCLOSE) rồi mới chuyển layout.'), true); return; }
    d.go(tab, vp); this.sel.clear();
    const l = d.layout;
    if (!l?.fresh) return;
    const own = !this.active, s = sheetOf(l), g = 10 / l.u;
    d.begin(); d.updateLayout(l.id, { fresh: undefined });
    if (!d.viewports().length) d.add(mkVp({ x0: s.x0 + g, y0: s.y0 + g, x1: s.x1 - g, y1: s.y1 - g }, boundsOf(d.visible(0)), l.u));
    if (own) d.commit();
  }

  private give(p: Pt): void { if (this.req?.kind === 'point') {
    const l = this.doc.limits; if (l.on && !this.doc.space && !this.req.noSnap && this.active?.cmd.name !== 'LIMITS' && (p.x < l.x0 || p.x > l.x1 || p.y < l.y0 || p.y > l.y1)) return this.log(tr('Điểm nằm ngoài giới hạn bản vẽ. Gõ LIMITS rồi OFF để tắt kiểm tra.'), true);
    this.last = pt(p.x, p.y); this.step({ pt: p }); } }
  /** Nhận một điểm bấm hoặc gõ. */
  point(p: Pt): void { if (this.req?.kind === 'point') {
    const k = this.hold; if (!k || (k.k === 'FROM' && k.pts[0])) return this.give(p);
    // Điểm này mới là một phần của điểm đang hỏi
    this.snapOnce = null; this.last = p; const u = this.ucs, a = k.pts[0];
    if (k.k === 'FROM') { k.pts.push(p); this.log(tr('Khoảng dời từ điểm gốc, dạng @dx,dy hoặc @dài<góc')); return this.onChange(); }
    if (k.k === '<') { const d = polar(pt(0, 0), 1, k.a!), o = this.req.base!; return this.give(add(o, mul(d, dot(sub(p, o), d)))); }
    if (!a) { k.pts.push(p); this.log(k.k === 'M2P' ? tr('Điểm thứ hai của đoạn cần lấy điểm giữa') : tr`Điểm lấy tọa độ ${k.k === '.X' ? 'Y' : 'X'}`); return this.onChange(); }
    const s = toUcs(u, a), t = toUcs(u, p); this.give(k.k === 'M2P' ? mid(a, p) : toWorld(u, k.k === '.X' ? pt(s.x, t.y) : pt(t.x, s.y))); } }
  private get hold() { return this.active?.hold ?? null; }
  private set hold(v: NonNullable<Active['hold']> | null) { if (this.active) this.active.hold = v; }
  /** Bắt trượt: bỏ kiểu bắt vừa gõ và hỏi lại điểm đó, như AutoCAD. */
  missed() { this.snapOnce = null; this.log(tr('Không tìm thấy điểm bắt tại đây.'), true); this.onChange(); }
  /** Điểm bắt theo từ vừa gõ (mid, end...) tại chỗ q gõ bằng tọa độ: lấy trên đối tượng nằm ở đó, như AutoCAD. */
  snapTyped(q: Pt, mode: SnapMode, base?: Pt, tol = this.aper()): Pt | null {
    const ms = new Set([mode]), es = this.pool.near({ x0: q.x, y0: q.y, x1: q.x, y1: q.y }, tol), s = findSnap(es, q, tol, ms, base); if (s || mode === 'int' || mode === 'app' || mode === 'par') return s?.p ?? null;
    let b: Shape | null = null, bd = tol; for (const e of es) { const l = e.type === 'insert' ? expand(e) : [e]; for (const x of l) { const n = nearest(x, q); if (n && n.d <= bd) { bd = n.d; b = x; } } } if (!b) return null;
    if (b.type === 'poly' && (mode === 'mid' || mode === 'end')) { const i = Math.min(Math.floor(nearest(b, q)!.u), b.v.length - 1), w = b.v[(i + 1) % b.v.length]; b = arcFromBulge(b.v[i], w, b.v[i].b); }
    return findSnap([b], q, 1e9, ms, base)?.p ?? null;
  }
  pick(id: number, p: Pt, shift = false) { if (this.req?.kind === 'pick') this.step({ id, p, shift }); }
  /** Gọi sau khi người dùng vừa đổi tập chọn. */
  selected() { const r = this.req; if (r?.kind === 'select' && r.live && this.sel.size) this.step(null); else this.onChange(); }
  option(k: string) { this.step({ opt: k }); }

  private grab(l: Entity[], box?: Frame) { if (!l.length) return this.log(tr('Không có đối tượng nào ở đó.')); this.take(l.flatMap(e => this.kin(e.id)), box); this.selected(); }
  /** Thêm một góc cho khung, đa giác hoặc hàng rào đang chọn dở. */
  corner(q: Pt) {
    const f = this.frame!; f.pts.push(q); this.last = q; if (f.how !== 'W' && f.how !== 'C') return this.onChange(); if (f.pts.length < 2) { this.log(tr('Góc đối diện')); return this.onChange(); }
    this.frame = null; const b = this.zone(f.pts[0], q), cross = f.how === 'C'; this.grab(this.pool.near(frameBox(b)).filter(e => this.pool.isEditable(e) && inFrame(this.pool.face(e), b, cross)).sort((x, y) => y.id - x.id), cross ? b : undefined); // cái mới vẽ đứng trước, như AutoCAD
  }
  /** Enter: xong đa giác hoặc hàng rào. */
  private fence() {
    const { how, pts } = this.frame!; this.frame = null; if (pts.length < (how === 'F' ? 2 : 3)) { this.log(how === 'F' ? tr('Hàng rào cần ít nhất hai điểm.') : tr('Đa giác chọn cần ít nhất ba đỉnh.'), true); return this.onChange(); }
    const b = boxOf(pts); this.grab(this.pool.near(b).filter(e => this.pool.isEditable(e) && inPoly(this.pool.face(e), pts, how === 'F' ? 'cut' : how === 'WP' ? 'in' : 'touch')).sort((x, y) => y.id - x.id), how === 'CP' ? { ...b, ring: pts } : undefined);
  }

  /** Xử lý một dòng nhập từ bàn phím. */
  submit(raw: string) {
    const s = raw.trim(), up = s.toUpperCase().replace(/^_/, ''), r = this.req, op = r && 'opts' in r ? ('also' in r && r.also?.[up]) || optOf(r.opts, s) : null;
    if (!r) { if (s) this.start(s); else if (this.lastCmd) this.start(this.lastCmd); return; }
    if (r.kind === 'text') return this.step({ text: raw === '' && r.def !== undefined ? r.def : raw });
    if (!op && !this.nested && /^['._]*[a-z]+$/i.test(s) && !(up in SNAP_WORDS) && this.find(s)?.over) return this.start(s);
    if (r.kind === 'select') {
      if (!s) return this.frame && this.frame.how.length + +(this.frame.how === 'F') > 1 ? this.fence() : this.step(null);
      if (op && !this.frame) return this.step({ opt: op });
      if (!this.frame && /^(W(INDOW)?|C(ROSSING)?)$/.test(up)) { this.frame = { how: up[0] as 'W', pts: [] }; return this.log(tr('Góc thứ nhất của khung chọn, dạng x,y')); }
      if (!this.frame && /^(WP(OLYGON)?|CP(OLYGON)?|F(ENCE)?)$/.test(up)) { this.frame = { how: (up[0] === 'F' ? 'F' : up.slice(0, 2)) as 'F', pts: [] }; return this.log(up[0] === 'F' ? tr('Các điểm của hàng rào, Enter để chọn những gì nó cắt qua') : tr('Các đỉnh của đa giác chọn, Enter để kết thúc')); }
      if (this.frame?.pts.length && up === 'U') { this.frame.pts.pop(); return this.onChange(); }
      const q = this.typed(s);
      if (q) {
        this.last = q; if (this.frame) return this.corner(q); const e = this.hit(q, this.aper()); return this.grab(e ? [e] : []);
      }
      if (/^R(EMOVE)?$/.test(up) || /^A(DD)?$/.test(up)) { this.dropping = up[0] === 'R'; return this.log(this.dropping ? tr('Chọn đối tượng cần bỏ ra. Gõ A để thêm lại.') : tr('Chọn đối tượng cần thêm.')); }
      if (up === 'ALL') { const none = !this.sel.size && !this.dropping; this.take(this.pool.list().filter(e => this.pool.isEditable(e)).map(e => e.id)); if (none) this.how.all = true; return this.selected(); }
      const free = (id: number) => { const e = this.pool.get(id); return !!e && this.pool.isEditable(e); };
      if (up === 'L') { const e = this.newest(); if (e) this.take(this.kin(e.id)); return this.selected(); }
      if (up === 'P') { const ids = [...this.prevSel].filter(free); if (!ids.length) return this.log(tr('Chưa có nhóm chọn trước đó.'), true); this.take(ids); return this.selected(); }
      return this.log(tr('Hãy chọn đối tượng rồi nhấn Enter. Có thể gõ ALL (tất cả), L (cuối cùng), P (nhóm trước), W hoặc C rồi hai góc khung, WP, CP hoặc F rồi các điểm.'), true);
    }
    if (!s) return this.step(null);
    if (op) return this.step({ opt: op });
    if (r.kind === 'pick') { if (up === 'L') { const e = this.newest(); return e ? this.step({ id: e.id, p: nearest(e, this.cursor)?.p ?? this.cursor, shift: false }) : this.log(tr('Không có đối tượng nào ở đó.'), true); }
      const q = this.typed(s); if (q) { this.last = q; const e = this.hit(q, this.aper()); return e ? this.step({ id: e.id, p: q, shift: false }) : this.log(tr('Không có đối tượng nào ở đó.'), true); } }
    const n = typedNum(s);
    if (r.kind === 'point') {
      const p = this.typed(s), way = /^\.[XY]$/.test(up) || up === 'FROM' || up === 'FRO' ? up.slice(0, 4).replace(/^FRO$/, 'FROM') : up === 'M2P' || up === 'MTP' ? 'M2P' : null, lock = /^<(.+)$/.exec(s), la = lock && !r.turn ? parseAngle(lock[1]) : null;
      if (p && this.snapOnce && this.snapOnce !== 'none') { const q = this.snapTyped(p, this.snapOnce, r.base); return q ? this.point(q) : this.missed(); }
      if (p) return this.point(p);
      if (way) { this.hold = { k: way as 'FROM', pts: [] }; this.log(way === 'FROM' ? tr('Điểm gốc') : way === 'M2P' ? tr('Điểm thứ nhất của đoạn cần lấy điểm giữa') : tr`Điểm lấy tọa độ ${way[1]}`); return this.onChange(); }
      if (la !== null && r.base) { this.hold = { k: '<', pts: [], a: la * Math.PI / 180 + this.ucs.a }; this.log(tr`Đã khóa góc ${lock![1]}°, nhập độ dài`); return this.onChange(); }
      if (this.hold?.k === '<' && n !== null && r.base) { const o = add(r.base, mul(polar(pt(0, 0), 1, this.hold.a!), n)); return this.give(o); }
      if (r.turn && n === null) { const a = parseAngle(s.replace(/^</, '')); if (a !== null) return this.step({ num: a }); }
      if (n !== null && r.num) return this.step({ num: n });
      if (r.turn && s.startsWith('<') && parseNum(s.slice(1)) !== null) return this.step({ num: parseNum(s.slice(1))! });
      if (r.num && /^[\d.(].*X$/.test(up)) { const k = parseNum(up.slice(0, -1)); if (k !== null) return this.step({ num: k }); } // 2X khi thu phóng
      if (r.num && /^[\d.]+(\/[\d.]+)?XP$/.test(up)) { const k = parseScale(up.slice(0, -2)); if (k) return this.step({ num: k, xp: true }); }
      const o = this.hold?.k === 'FROM' ? this.hold.pts[0] : r.base;
      if (n !== null && o) {
        if (dist(this.cursor, o) < 1e-9) return this.log(tr('Hãy đưa con trỏ về hướng cần vẽ rồi nhập khoảng cách.'), true);
        return this.point(add(o, mul(unit(sub(this.cursor, o)), n)));
      }
      if (up in SNAP_WORDS) { this.snapOnce = SNAP_WORDS[up]; return this.onChange(); }
      return this.log(tr`Không hiểu "${s}". Nhập điểm dạng x,y hoặc @dx,dy hoặc @dài<góc.`, true);
    }
    if (n !== null && r.num) return this.step({ num: n });
    this.log(tr`Giá trị "${s}" không hợp lệ.`, true);
  }

  /** Đối tượng tạo ra sau cùng (L), không theo thứ tự trước sau: hatch nằm dưới đường biên vẫn là cái mới nhất. */
  private newest(): Entity | undefined {
    const b = this.sunk.get(this.pool); let m: Entity | undefined, top = -Infinity;
    for (const e of this.pool.visible()) { const k = (e.type === 'hatch' ? b?.get(e.id) : undefined) ?? e.id; if (k > top && this.pool.isEditable(e)) { m = e; top = k; } }
    return m;
  }
  /** Hatch vừa vẽ được đưa xuống dưới nên đổi id; nhớ id lúc tạo để biết cái nào mới hơn. */
  private sunk = new WeakMap<Doc, Map<number, number>>();
  addUnder(s: Shape) { const id = this.doc.add(s), [to] = this.doc.order([id], 'back'); let m = this.sunk.get(this.doc); if (!m) this.sunk.set(this.doc, m = new Map()); m.set(to, id); return to; }

  /** Ô chọn khi gõ tọa độ thay cho bấm chuột: 1/200 bề rộng khung nhìn. */
  private aper() { const b = this.view.box(); return (b.x1 - b.x0) / 200; }

  /** PICKSTYLE: bấm một đối tượng thì chọn cả nhóm chứa nó. solo tạm tắt việc đó khi sửa chính nhóm. */
  static groupPick = true;
  solo = false;
  /** id cùng những đối tượng phải được chọn chung với nó. */
  kin(id: number, d: Doc = this.pool): number[] {
    if (!Runner.groupPick || this.solo) return [id];
    return [id, ...d.groupsOf(id).filter(g => !g.off).flatMap(g => g.ids).filter(i => { const e = d.get(i); return !!e && d.isEditable(e) && (e.sp ?? 0) === d.space; })];
  }

  /** Đối tượng gần q nhất trong dung sai. */
  hit(q: Pt, tol: number, editable = true, d0: Doc = this.pool): Entity | null {
    let best: Entity | null = null, under: Entity | null = null, bd = tol;
    for (const e of d0.near({ x0: q.x, y0: q.y, x1: q.x, y1: q.y }, tol)) {
      if ((editable && !d0.isEditable(e)) || !d0.framed(e)) continue; // khung ẩn thì không bấm trúng được, như AutoCAD
      const d = hitDist(d0.face(e), q);
      if (e.type === 'hatch') { if (d === 0) under = e; continue; } // gạch chỉ được chọn khi không có gì khác
      if (d === 0 && isWide(e) && nearest(e, q)!.d > bd) { under = e; continue; } // trong lòng nét rộng: nhường đối tượng nằm gần con trỏ hơn
      if (d <= bd) { bd = d; best = e; }
    }
    return best ?? under;
  }
  /** Mọi đối tượng nằm dưới q, cái hit() chọn đứng đầu, rồi tới gần dần ra xa; gạch và lòng nét rộng ở cuối. Mỗi nhóm chỉ có một đại diện. */
  hits(q: Pt, tol: number, editable = true): Entity[] {
    const first = this.hit(q, tol, editable); if (!first) return [];
    const near: { e: Entity; d: number; i: number }[] = [];
    this.pool.near({ x0: q.x, y0: q.y, x1: q.x, y1: q.y }, tol).forEach((e, i) => {
      if (e.id === first.id || (editable && !this.pool.isEditable(e)) || !this.pool.framed(e)) return;
      const d = hitDist(this.pool.face(e), q); if (d <= tol) near.push({ e, d: e.type === 'hatch' || (d === 0 && isWide(e) && nearest(e, q)!.d > tol) ? Infinity : d, i });
    });
    const seen = new Set(this.kin(first.id)), out = [first];
    for (const { e } of near.sort((a, b) => (a.d === b.d ? b.i - a.i : a.d - b.d))) { if (seen.has(e.id)) continue; this.kin(e.id).forEach(i => seen.add(i)); out.push(e); }
    return out;
  }
}
