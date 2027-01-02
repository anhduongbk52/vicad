/** Tài liệu bản vẽ: đối tượng, layer, kiểu nét và lịch sử hoàn tác. */
import type { Held } from './viewkeep';
import { ImgDef, imgKey } from './image';
import { tr } from './lang';
import { type DwgProps, NO_PROPS } from './dwgprops';
import { DimS, dimPts, Entity, InsertS, Props, Shape, Color, bbox, ownLw, styled } from './entities';
import type { Box, Pt } from './geom';
import { STANDARD, TextStyle } from './style';
import { DimKind, DimOver, DimStyle, CHILD, freshDim, textH } from './dimstyle';
import { dressed, redress } from './dimgeo';
import { type Vis, faceIn, topOn } from './blocks';
import { BlockDef, makeAtts, same, uses, tagsOf } from './blocks';
import { depOf, isDep } from './refs';
import type { Cam, Tile, TileSet } from './tiles';
import type { NamedUcs, NamedView } from './views';
import { regrow, stampAll, tiedDown } from './dyneval';
import { Layout, ViewportS, mkLayout, vpBox } from './vport';
import { boxOf, inBox, pt } from './geom';
import { TabStyle, reRef, stdStyle } from './table';
import { FldEnv, HOST, isLocal, local } from './field';
import type { MlStyle } from './mline';
import { follow, rebond } from './bond';
import { settle } from './lift';
import { Pin, attach, followDim, pinIds, rebondDims } from './dimbond';

/** lw: bề dày nét theo 1/100 mm, -3 là mặc định. */
export interface Layer { name: string; color: Color; ltype: string; lw: number; visible: boolean; locked: boolean; /** Đóng băng: ẩn như khi tắt, nhưng riêng với bật/tắt như AutoCAD. */ frozen?: boolean; /** Hiện trên màn hình nhưng không in, như Defpoints. */ noPlot?: boolean; /** Độ trong suốt như AutoCAD ghi trong AcCmTransparency; chỉ giữ để ghi lại. */ tra?: number; desc?: string }
export interface Setup { name: string; c: readonly (readonly [number, string])[] }
/** Bộ thiết lập layer có tên (LAYERSTATE). mask: những gì được khôi phục, theo mã của AutoCAD; không có là tất cả. */
export interface LayerState { name: string; desc?: string; current?: string; mask?: number; layers: Omit<Layer, 'desc'>[] }
/** Phần của một layer mà bộ thiết lập trả lại. */
const MASK: [number, (l: LayerState['layers'][number]) => Partial<Layer>][] = [[1, l => ({ visible: l.visible })], [2, l => ({ frozen: l.frozen })], [4, l => ({ locked: l.locked })], [8, l => ({ noPlot: l.noPlot })], [32, l => ({ color: l.color })], [64, l => ({ ltype: l.ltype })], [128, l => ({ lw: l.lw })]];
export const isOn = (l: Layer) => l.visible && !l.frozen;
/** AutoCAD bắt buộc layer Defpoints không in. */
export const printable = (l: Layer) => !l.noPlot && !same(l.name, 'Defpoints');
/** Các bề dày nét của AutoCAD, 1/100 mm. */
export const LWEIGHTS = [0, 5, 9, 13, 15, 18, 20, 25, 30, 35, 40, 50, 53, 60, 70, 80, 90, 100, 106, 120, 140, 158, 200, 211];
export const nearLw = (v: number) => LWEIGHTS.reduce((b, x) => (Math.abs(x - v) < Math.abs(b - v) ? x : b));
export const mkLayer = (name: string, color: Color = 7, ltype = 'CONTINUOUS'): Layer => ({ name, color, ltype, lw: -3, visible: true, locked: false });

/** Mẫu nét: dương = nét, âm = khoảng trống (đơn vị bản vẽ, trước LTSCALE). */
export const LTYPES: Record<string, number[]> = {
  CONTINUOUS: [], DASHED: [12, -6], HIDDEN: [6, -3], CENTER: [30, -6, 6, -6], PHANTOM: [30, -6, 6, -6, 6, -6], DOT: [0, -5],
};

interface Tx { /** Các lần ghi theo thứ tự, để lùi từng bước ngay trong lệnh. */ log: [number, Entity | undefined][]; ents: Map<number, [Entity | undefined, Entity | undefined]>; state: [State, State]; rev: number; /** LAYERP đã lùi về trước bước này. */ lp?: number; /** Khung nhìn đang được thu phóng: các lần liên tiếp gộp thành một bước. */ look?: number }
/** Sửa khối tại chỗ: đối tượng của bản vẽ chính đã đưa vào khối, và đối tượng của khối đã trả ra bản vẽ chính. */
export interface Work { out: readonly number[]; put: readonly Entity[] }
type Vars = Record<string, [number, string][]>;
interface State { /** Thiết lập trang có tên (PAGESETUP): tên và các mã của nó, chỉ giữ để ghi lại. */ setups?: readonly Setup[]; tileSets?: TileSet[]; views?: NamedView[]; held?: readonly Held[]; ucss?: NamedUcs[]; mlStyles: MlStyle[]; mlCur: string; vars: Vars; units: number; work?: Work; /** Bảng CTB khi in từ Model. */ modelCtb?: string; layers: Layer[]; current: string; ltscale: number; blocks: BlockDef[]; layouts: Layout[]; /** PSLTSCALE: nét đứt trong khung nhìn dài theo giấy. */ pslt: boolean; styles: TextStyle[]; dimStyles: DimStyle[]; groups: Group[]; states: LayerState[]; /** WIPEOUTFRAME: 0 ẩn khung vùng che, 1 hiện và in, 2 hiện mà không in. */ wipeFrame: 0 | 1 | 2; /** IMAGEFRAME, cùng nghĩa với wipeFrame. */ imageFrame: 0 | 1 | 2; /** Layer dành cho kích thước (DIMLAYER) và mặt cắt (HPLAYER) mới; rỗng là theo layer hiện hành. */ layerFor: { dim: string; hatch: string }; base: Pt; /** Thuộc tính bản vẽ (DWGPROPS). */ info: DwgProps }
/** Nhóm đối tượng của lệnh GROUP. anon: không đặt tên; off: bấm một đối tượng thì không chọn cả nhóm. Id của đối tượng đã xóa vẫn nằm trong ids để hoàn tác được. */
export interface Group { name: string; desc?: string; anon?: boolean; off?: boolean; ids: number[] }
/** Chỉ mục của một không gian: mô hình hoặc một layout. */
interface Index { es: (Entity | undefined)[]; at: Map<number, number>; b: Float64Array; last: number }
interface Space { list: Entity[] | null; ix: Index | null }
export type Vp = Entity & ViewportS;

/** Thiết lập hiện hành, không nằm trong hoàn tác. */
const NOW = ['tab', 'vp', 'color', 'ltype', 'lw', 'lts', 'textStyle', 'tabStyle', 'dimStyle', 'dimOver'] as const;

export class Doc {
  private ents = new Map<number, Entity>();
  private cache: Entity[] | null = null;
  /** Mỗi không gian một danh sách và khung bao xếp theo thứ tự vẽ, để tìm đối tượng quanh con trỏ mà không phải mở từng đối tượng; ô trống có khung NaN. */
  private spaces = new Map<number, Space>();
  private nextLayout = 2;
  /** Tab đang mở: 0 là mô hình, còn lại là id layout. vp: khung nhìn đang làm việc bên trong. */
  tab = 0; vp = 0;
  /** Phần mô hình đang xem lúc lưu: tâm, chiều cao, tỷ lệ ngang trên đứng. Không nằm trong hoàn tác. */
  eye?: Cam;
  /** Các ô của tab Model khi vùng vẽ đang chia (VPORTS), từ hai ô trở lên; tile: ô đang làm việc. Cũng không nằm trong hoàn tác. */
  tiles?: Tile[]; tile = 0;
  /** Số chỗ chèn khối động còn giữ hình cũ sau các lần thay khối gốc; nơi báo cho người dùng tự đặt về 0 trước khi lưu. */
  behind = 0;
  private uses: { of: Entity[]; n: Map<string, number> } | null = null;
  private nextId = 1;
  /** Số id thấp dành cho đối tượng đưa xuống dưới cùng. */
  private lowId = 0;
  private st: State = { layers: [mkLayer('0')], current: '0', ltscale: 1, blocks: [], layouts: [mkLayout(1, 'Layout1')], pslt: true, styles: [STANDARD], dimStyles: [freshDim()], groups: [], states: [], vars: {}, units: 4, mlStyles: [], mlCur: 'STANDARD', wipeFrame: 1, imageFrame: 1, layerFor: { dim: '', hatch: '' }, base: pt(0, 0), info: NO_PROPS };
  get info() { return this.st.info; }
  setInfo(info: DwgProps) { this.setState({ info }); }
  /** Biến HEADER mà HeronCAD không dùng tới, giữ để ghi lại. */
  get vars() { return this.st.vars; }
  set vars(vars: Vars) { this.setState({ vars }); }
  /** Số chữ số lẻ theo LUPREC, AUPREC; undefined khi bản vẽ không ghi. */
  digits(k: 'LUPREC' | 'AUPREC'): number | undefined { const n = parseInt(this.vars[k]?.[0]?.[1] ?? '', 10); return n >= 0 && n <= 8 ? n : undefined; }
  /** Giới hạn bản vẽ (LIMITS); on: không nhận điểm nằm ngoài. */
  get limits(): Box & { on: boolean } { const g = (k: string, c: number, d: number) => { const n = parseFloat(this.vars[k]?.find(p => p[0] === c)?.[1] ?? ''); return Number.isFinite(n) ? n : d; }; return { x0: g('LIMMIN', 10, 0), y0: g('LIMMIN', 20, 0), x1: g('LIMMAX', 10, 420), y1: g('LIMMAX', 20, 297), on: this.vars.LIMCHECK?.[0]?.[1]?.trim() === '1' }; }
  /** Đơn vị bản vẽ theo mã INSUNITS; 4 là mm. */
  /** Kiểu của MLINE, không kể STANDARD; và kiểu đang dùng. */
  get mlStyles() { return this.st.mlStyles; }
  set mlStyles(mlStyles: MlStyle[]) { this.setState({ mlStyles }); }
  get mlCur() { return this.st.mlCur; }
  set mlCur(mlCur: string) { this.setState({ mlCur }); }
  /** Các cách chia ô đã đặt tên. */
  get tileSets() { return this.st.tileSets ?? []; }
  set tileSets(tileSets: TileSet[]) { this.setState({ tileSets }); }
  /** Khung nhìn có tên và hệ trục có tên. */
  get views() { return this.st.views ?? []; }
  set views(views: NamedView[]) { this.setState({ views }); }
  /** Dữ liệu của AutoCAD đi kèm khung nhìn: nền, mặt phẳng cắt, kiểu hiển thị. */
  get setups() { return this.st.setups ?? []; }
  set setups(setups: readonly Setup[]) { this.setState({ setups }); }
  get held() { return this.st.held ?? []; }
  set held(held: readonly Held[]) { this.setState({ held }); }
  get ucss() { return this.st.ucss ?? []; }
  set ucss(ucss: NamedUcs[]) { this.setState({ ucss }); }
  get units() { return this.st.units; }
  set units(units: number) { this.setState({ units }); }
  /** Thiết lập in của tab Model trong file AutoCAD, giữ để ghi lại. */
  modelPage?: [number, string][];
  ltypes: Record<string, number[]> = { ...LTYPES };
  /** Kiểu chữ của bản vẽ, kể cả kiểu chưa dùng; textStyle là kiểu hiện hành cho chữ mới. */
  get styles() { return this.st.styles; }
  set styles(v: TextStyle[]) { if (v !== this.st.styles) this.setState({ styles: v }); }
  textStyle = STANDARD;
  /** Kiểu kích thước; dimStyle là tên kiểu hiện hành, dimOver là các biến đang đặt khác kiểu đó cho kích thước vẽ mới. */
  get dimStyles() { return this.st.dimStyles; }
  set dimStyles(v: DimStyle[]) { if (v !== this.st.dimStyles) this.setState({ dimStyles: v }); }
  dimStyle = 'Standard';
  dimOver: DimOver = {};
  findDim(name: string) { return this.st.dimStyles.find(s => same(s.name, name)); }
  /** Kiểu hiện hành, hoặc kiểu con của nó dành cho loại kích thước kind. */
  dimCur(kind?: DimKind): DimStyle { const s = this.findDim(this.dimStyle) ?? this.findDim('Standard') ?? this.st.dimStyles[0]; return (kind && this.findDim(`${s.name}$${CHILD[kind]}`)) || s; }
  /** Các giá trị cho một kích thước mới. */
  dimProps(kind: DimKind) { return dressed(this.dimCur(kind), kind, this.dimOver); }
  /** Kiểu bảng của bản vẽ và kiểu hiện hành. */
  tabStyles: TabStyle[] = [stdStyle()];
  tabStyle = 'Standard';
  /** Đường dẫn file, cho trường Filename. */
  path = '';
  /** Bản vẽ chính của bản vẽ tạm lúc sửa khối tại chỗ. */
  outer?: Doc;
  env(): FldEnv { return { get: id => this.get(id) ?? this.outer?.get(id), file: this.path, user: HOST.user, now: HOST.now(), tab: this.layout?.name ?? 'Model', props: this.info }; }
  /** Màu, kiểu nét, bề dày nét hiện hành; undefined = ByLayer. */
  color?: Color;
  ltype?: string;
  lw?: number;
  /** CELTSCALE; undefined = 1. */
  lts?: number;
  /** Số bước hoàn tác giữ lại; file lệnh tạm bỏ giới hạn để gộp được cả lượt chạy. */
  limit = 300;
  private undos: Tx[] = [];
  private redos: Tx[] = [];
  private tx: Tx | null = null;
  private revs = 0;
  private saved = 0;
  /** Tăng mỗi khi nội dung đổi, để giao diện biết cần vẽ lại. */
  version = 0;

  get layers() { return this.st.layers; }
  get states() { return this.st.states; }
  setStates(states: LayerState[]) { this.setState({ states }); }
  /** Ghi lại thiết lập của mọi layer dưới một tên; trùng tên thì thay. */
  saveLayers(name: string, desc = '') {
    const s: LayerState = { name, ...(desc && { desc }), current: this.current, layers: this.layers.map(({ desc: _, ...l }) => l) }, i = this.st.states.findIndex(x => same(x.name, name));
    this.setStates(i < 0 ? [...this.st.states, s] : this.st.states.map((x, k) => (k === i ? s : x)));
  }
  /** Trả các layer về bộ đã lưu. Layer tạo sau khi lưu thì giữ nguyên; gone: có trong bộ nhưng bản vẽ không còn. */
  restoreLayers(name: string): { n: number; gone: string[] } | null {
    const s = this.st.states.find(x => same(x.name, name)); if (!s) return null;
    const of = new Map(s.layers.map(l => [l.name.toLowerCase(), l])), mask = s.mask ?? 1023, names = new Set(this.layers.map(l => l.name.toLowerCase())); let n = 0;
    const cur = (s.current && this.layers.find(l => same(l.name, s.current!))?.name) || this.current;
    const layers = this.layers.map(l => { const o = of.get(l.name.toLowerCase()); if (!o) return l; n++; const r: Layer = Object.assign({ ...l }, ...MASK.filter(([b]) => mask & b).map(([, f]) => f(o))); for (const k of ['frozen', 'noPlot'] as const) if (!r[k]) delete r[k]; if (r.name === cur && r.frozen) delete r.frozen; return r; });
    this.setState({ layers, current: cur }); return { n, gone: s.layers.filter(l => !names.has(l.name.toLowerCase())).map(l => l.name) };
  }
  get modelCtb() { return this.st.modelCtb; }
  setModelCtb(modelCtb?: string) { this.setState({ modelCtb }); }
  get imageFrame() { return this.st.imageFrame; }
  setImageFrame(imageFrame: 0 | 1 | 2) { this.setState({ imageFrame }); }
  /** Đối tượng có khung ẩn (vùng che, ảnh) thì không chọn hay bắt điểm được. */
  framed(e: Shape) { return e.type === 'wipe' ? !!this.wipeFrame : e.type === 'image' ? !!this.imageFrame : true; }
  /** Các ảnh bản vẽ đang dùng, kể cả trong khối; refs: tính cả ảnh của bản vẽ tham chiếu và ảnh dán (OLE), là các hình cần nạp để vẽ. */
  images(refs = false): ImgDef[] {
    const m = new Map<string, ImgDef>(), done = new Set<BlockDef>(), see = (e: Entity) => { if (e.type === 'image' && e.def.ole && !refs) return; if (e.type === 'image' && !m.has(imgKey(e.def))) m.set(imgKey(e.def), e.def); else if (refs && e.type === 'insert') into(e.def); }, into = (b: BlockDef) => { if (done.has(b)) return; done.add(b); b.ents.forEach(see); };
    this.every().forEach(see); for (const b of this.blocks) if (refs || !b.xref) into(b); return [...m.values()];
  }
  imageCount(d: ImgDef) { const k = imgKey(d); return this.every().filter(e => e.type === 'image' && imgKey(e.def) === k).length; }
  /** Đổi định nghĩa ảnh ở mọi nơi dùng nó. */
  editImages(f: (d: ImgDef) => ImgDef) { const m = new Map<string, ImgDef>(); for (const d of this.images()) { const n = f(d); if (n !== d) m.set(imgKey(d), n); } if (m.size) this.mapEnts(e => { const n = e.type === 'image' && m.get(imgKey(e.def)); return n && n !== e.def ? { ...e, def: n } as Entity : e; }); }
  /** Thay nội dung một khối, giữ mọi thứ khác. */
  redefine(name: string, ents: Entity[]) { this.run(() => this.mapDefs(d => (same(d.name, name) ? { ...d, ents } : null))); }
  /** Thay cả hình lẫn thuộc tính của một đối tượng. */
  swapIn(id: number, e: Entity) { this.run(() => this.put(id, e)); }
  /** Bỏ ảnh cùng mọi chỗ chèn. */
  dropImages(ds: ImgDef[]) {
    const ks = new Set(ds.map(imgKey)), gone = (e: Entity) => e.type === 'image' && ks.has(imgKey(e.def));
    this.run(() => { this.remove(this.every().filter(gone).map(e => e.id)); if (this.blocks.some(b => !b.xref && b.ents.some(gone))) this.mapDefs(d => (!d.xref && d.ents.some(gone) ? { ...d, ents: d.ents.filter(e => !gone(e)) } : null)); });
  }
  get wipeFrame() { return this.st.wipeFrame; }
  setWipeFrame(wipeFrame: 0 | 1 | 2) { this.setState({ wipeFrame }); }
  /** Điểm gốc khi bản vẽ này được chèn hoặc tham chiếu vào bản vẽ khác (INSBASE). */
  get base() { return this.st.base; }
  setBase(base: Pt) { this.setState({ base }); }
  get layerFor() { return this.st.layerFor; }
  setLayerFor(kind: 'dim' | 'hatch', name: string) { this.setState({ layerFor: { ...this.st.layerFor, [kind]: name } }); }
  /** Layer nhận đối tượng mới vẽ. */
  private home(s: Shape) { const n = s.type === 'dim' ? this.st.layerFor.dim : s.type === 'hatch' ? this.st.layerFor.hatch : ''; return (n && this.layers.find(l => same(l.name, n))?.name) || this.current; }
  get current() { return this.st.current; }
  get ltscale() { return this.st.ltscale; }
  get blocks() { return this.st.blocks; }
  block(name: string) { return this.st.blocks.find(b => same(b.name, name)); }
  get layouts() { return this.st.layouts; }
  get pslt() { return this.st.pslt; }
  /** Layout đang mở; undefined khi ở tab Model. */
  get layout() { return this.tab ? this.st.layouts.find(l => l.id === this.tab) : undefined; }
  /** Khung nhìn đang làm việc bên trong. */
  get port(): Vp | undefined { const e = this.vp ? this.ents.get(this.vp) : undefined; return e?.type === 'viewport' ? e : undefined; }
  /** Không gian nhận đối tượng mới: 0 là mô hình. */
  get space() { return this.vp ? 0 : this.tab; }
  /** Đổi tab hoặc vào, ra khung nhìn. */
  go(tab: number, vp = 0) { this.tab = this.st.layouts.some(l => l.id === tab) ? tab : 0; this.vp = 0; const e = vp && this.tab ? this.ents.get(vp) : undefined; if (e?.type === 'viewport' && e.sp === this.tab) this.vp = vp; }
  /** Phông vừa đổi: đo lại khung bao của mọi chữ. */
  refit() { for (const s of this.spaces.values()) { s.list = this.list0(s); s.ix = null; } this.version++; }
  private list0(s: Space) { return s.list ?? (s.ix ? s.ix.es.filter((e): e is Entity => !!e) : null); }
  private sp(k: number): Space { let s = this.spaces.get(k); if (!s) this.spaces.set(k, (s = { list: null, ix: null })); return s; }
  /** Mọi đối tượng của bản vẽ, ở mô hình lẫn các layout. */
  every(): Entity[] { return (this.cache ??= [...this.ents.values()].sort((a, b) => a.id - b.id)); }
  /** Đối tượng của không gian đang làm việc, hoặc của không gian k. */
  list(k = this.space): Entity[] { const s = this.sp(k); return (s.list ??= s.ix ? s.ix.es.filter((e): e is Entity => !!e) : this.every().filter(e => (e.sp ?? 0) === k)); }
  viewports(tab = this.tab): Vp[] { return tab ? (this.list(tab).filter(e => e.type === 'viewport') as Vp[]) : []; }
  /** Khung nhìn dưới điểm p của tờ giấy; khung nhỏ hơn được ưu tiên. */
  portAt(p: { x: number; y: number }, tab = this.tab): Vp | undefined { return this.viewports(tab).filter(e => !e.off && inBox(vpBox(e), p)).sort((a, b) => a.w * a.h - b.w * b.h)[0]; }
  get(id: number) { return this.ents.get(id); }
  // ---------- Nhóm ----------
  private live: { v: number; gs: Group[]; of: Map<number, Group[]> } | null = null;
  private grp() {
    if (this.live?.v !== this.version) {
      const of = new Map<number, Group[]>(), gs = this.st.groups.map(g => ({ ...g, ids: g.ids.filter(i => this.ents.has(i)) })).filter(g => g.ids.length);
      for (const g of gs) for (const i of g.ids) { const l = of.get(i); if (l) l.push(g); else of.set(i, [g]); }
      this.live = { v: this.version, gs, of };
    }
    return this.live!;
  }
  /** Các nhóm còn đối tượng. */
  get groups(): readonly Group[] { return this.grp().gs; }
  groupsOf(id: number): readonly Group[] { return this.grp().of.get(id) ?? []; }
  group(name: string) { return this.groups.find(g => same(g.name, name)); }
  setGroups(gs: Group[]) { this.setState({ groups: gs }); }
  /** Tạo nhóm; không có tên thì đặt tên ẩn danh *A1, *A2... như AutoCAD. */
  addGroup(ids: number[], name = '', more: Partial<Group> = {}): string {
    const gs = this.groups; let i = 1;
    if (!name) while (gs.some(g => same(g.name, `*A${i}`))) i++;
    const g: Group = { ...more, name: name || `*A${i}`, ids: [...new Set(ids)] }; if (name) delete g.anon; else g.anon = true;
    this.setGroups([...gs, g]); return g.name;
  }
  /** from được chép thành to: nhóm nào có đủ mọi đối tượng trong đó thì bản chép cũng thành nhóm. src: bản vẽ nguồn. */
  regroup(from: readonly number[], to: readonly number[], src: Doc = this) {
    if (!src.groups.length) return;
    const m = new Map(from.map((a, i) => [a, to[i]]));
    for (const g of [...src.groups]) if (g.ids.every(i => m.has(i))) { const { name, ids, ...more } = g; this.addGroup(ids.map(i => m.get(i)!), src !== this && !g.anon && !this.group(name) ? name : '', more); }
  }
  /** Mảnh cắt ra từ id nằm cùng nhóm với nó. */
  joinGroups(id: number, more: number[]) { if (more.length && this.groupsOf(id).length) this.setGroups(this.st.groups.map(g => (g.ids.includes(id) ? { ...g, ids: [...g.ids, ...more] } : g))); }
  private renumber(m: Map<number, number>) {
    for (const id of [...this.bonds()]) { const e = this.ents.get(id); if (e?.type === 'dim' && e.bond?.some(p => pinIds(p).some(i => m.has(i)))) this.put(id, { ...e, bond: e.bond.map(p => ({ ...p, id: m.get(p.id) ?? p.id, ...(p.id2 !== undefined && { id2: m.get(p.id2) ?? p.id2 }), ...(p.vp !== undefined && { vp: m.get(p.vp) ?? p.vp }) })) }); else if (e?.type === 'hatch' && e.bond?.ids.some(l => l.some(i => m.has(i)))) this.put(id, { ...e, bond: { ...e.bond, ids: e.bond.ids.map(l => l.map(i => m.get(i) ?? i)) } }); }
    for (const e of this.every()) { const n = reRef(e, i => m.get(i) ?? i); if (n !== e) this.put(e.id, n); }
    for (const b of this.blocks) { const ents = b.ents.map(e => reRef(e, i => (i > 0 ? m.get(i) ?? i : i))); if (ents.some((e, i) => e !== b.ents[i])) this.redefine(b.name, ents); }
    if (this.hidden.size) this.hidden = new Set([...this.hidden].map(i => m.get(i) ?? i));
    if (this.st.groups.some(g => g.ids.some(i => m.has(i)))) this.setState({ groups: this.st.groups.map(g => ({ ...g, ids: g.ids.map(i => m.get(i) ?? i) })) });
  }
  // ---------- Ẩn tạm ----------
  /** Đối tượng đang ẩn tạm (HIDEOBJECTS); không ghi vào file. */
  hidden: ReadonlySet<number> = new Set();
  private veil: { v: number; src: unknown; es: (Entity | undefined)[] } | null = null;
  setHidden(ids: Iterable<number>) { this.hidden = new Set(ids); this.version++; }
  /** Trả lại những đối tượng vừa bị xóa, giữ id cũ. */
  revive(es: Entity[]): Entity[] { const back = es.filter(e => !this.ents.has(e.id)); for (const e of back) if (e.id >= this.nextId) this.nextId = e.id + 1; this.run(() => back.forEach(e => this.put(e.id, e))); return back; }
  /** Trả thiết lập layer về trước lần đổi gần nhất; false nếu không còn gì để trả. */
  layerBack(): boolean {
    const names = (s: State) => s.layers.map(l => l.name).sort().join('\n');
    for (let i = this.undos.length - 1; i >= 0; i--) {
      const t = this.undos[i], [a, b] = t.state;
      if (t.lp !== undefined) { i = Math.min(i, t.lp); continue; }
      if (names(a) !== names(this.st)) { if (names(a) !== names(b)) return false; continue; }
      if (a.layers === b.layers && a.current === b.current) continue;
      this.run(() => { this.setState({ layers: a.layers, current: a.current }); this.tx!.lp = i; }); return true;
    }
    return false;
  }
  renameBlock(old: string, name: string) { this.mapDefs(d => (same(d.name, old) ? { ...d, name } : null)); }
  layer(name: string) { return this.st.layers.find(l => l.name === name) ?? this.st.layers[0]; }
  /** Layer có hiện ở không gian đang làm việc không, kể cả bị ẩn riêng trong khung nhìn. */
  private shown(k = this.space) { return this.vis(k ? undefined : this.port?.frz); }
  private vised: { of?: readonly Layer[]; by: Map<string, Vis> } = { by: new Map() };
  /** Trạng thái các layer; frz: layer đóng băng riêng trong khung nhìn. Layer chưa đổi thì trả lại đúng Map cũ. */
  vis(frz?: readonly string[]): Vis {
    if (this.vised.of !== this.st.layers) this.vised = { of: this.st.layers, by: new Map() };
    const k = frz?.join('\n') ?? ''; let v = this.vised.by.get(k);
    if (!v) this.vised.by.set(k, (v = new Map(this.st.layers.map(l => [l.name, l.frozen || frz?.includes(l.name) ? 0 : l.visible ? 2 : 1]))));
    return v;
  }
  isVisible = (e: Entity) => topOn(e, this.vis()) && !this.hidden.has(e.id);
  isEditable = (e: Entity) => !this.hidden.has(e.id) && !this.layer(e.layer).locked && topOn(e, this.vis(this.vp ? this.port?.frz : undefined));
  /** Phần đang hiện của e ở không gian đang làm việc. */
  face = (e: Entity) => faceIn(e, this.shown());
  visible(k = this.space) {
    const m = this.shown(k);
    return this.list(k).filter(e => topOn(e, m) && !this.hidden.has(e.id));
  }
  private box({ b }: Index, i: number, e: Entity | undefined) { if (e) { const s = bbox(e), x = e.type === 'dim' ? boxOf([pt(s.x0, s.y0), pt(s.x1, s.y1), ...dimPts(e)]) : s; b[4 * i] = x.x0; b[4 * i + 1] = x.y0; b[4 * i + 2] = x.x1; b[4 * i + 3] = x.y1; } else b.fill(NaN, 4 * i, 4 * i + 4); }
  private index(k: number): Index {
    const s = this.sp(k), k0 = k;
    if (!s.ix) { const es = this.list(k0), ix: Index = (s.ix = { es: [...es], at: new Map(es.map((e, i) => [e.id, i])), b: new Float64Array(4 * es.length + 4096), last: es.at(-1)?.id ?? -Infinity }); es.forEach((e, i) => this.box(ix, i, e)); }
    return s.ix;
  }
  /** Đối tượng của không gian k theo thứ tự vẽ; chỗ đã xóa là undefined. Mảng được sửa tại chỗ khi bản vẽ đổi. */
  slots(k = this.space): readonly (Entity | undefined)[] {
    const src = this.index(k).es; if (!this.hidden.size) return src;
    if (this.veil?.v !== this.version || this.veil.src !== src) this.veil = { v: this.version, src, es: src.map(e => (e && this.hidden.has(e.id) ? undefined : e)) };
    return this.veil.es;
  }
  /** Duyệt theo thứ tự vẽ các đối tượng đang hiện có khung bao chạm b (nới thêm tol); size là cạnh dài của khung bao. */
  scan(b: Box, tol: number, f: (e: Entity, size: number) => void, k0 = this.space, on = this.shown(k0)) {
    const { es, b: v } = this.index(k0), x0 = b.x0 - tol, y0 = b.y0 - tol, x1 = b.x1 + tol, y1 = b.y1 + tol;
    for (let i = 0, k = 0; i < es.length; i++, k += 4) if (v[k] <= x1 && v[k + 2] >= x0 && v[k + 1] <= y1 && v[k + 3] >= y0) { const e = es[i]!; if (topOn(e, on) && !this.hidden.has(e.id)) f(e, Math.max(v[k + 2] - v[k], v[k + 3] - v[k + 1])); }
  }
  near(b: Box, tol = 0, k = this.space, on?: Vis): Entity[] { const out: Entity[] = []; this.scan(b, tol, e => { out.push(e); }, k, on); return out; }
  /** Đối tượng lấy ra khỏi khối: màu và nét đang theo layer của lần chèn thành giá trị riêng. */
  fixed(e: Entity): Entity { const { cl, tl, wl, under, ...r } = e; return { ...r, ...(cl && cl !== r.layer && { color: this.layer(cl).color }), ...(tl && { ltype: this.layer(tl).ltype }), ...(wl && { lw: this.layer(wl).lw }) } as Entity; }
  /** ByBlock ngoài khối: màu 7, nét liền, bề dày mặc định, như AutoCAD. */
  colorOf(e: Props): Color { return e.color === 0 ? 7 : e.color ?? this.layer(e.cl ?? e.layer).color; }
  ltypeOf(e: Props): string { return e.ltype === 'BYBLOCK' ? 'CONTINUOUS' : e.ltype ?? this.layer(e.tl ?? e.layer).ltype; }

  lwOf(e: Props): number { return ownLw(e) ?? this.layer(e.wl ?? e.layer).lw; }

  // ---------- Gạch mặt cắt, kích thước liên kết ----------
  /** Id các vùng gạch và kích thước có liên kết; null là chưa lập. */
  private tied: Set<number> | null = null;
  /** Số vùng gạch vừa mất liên kết, chờ báo cho người dùng. */
  loosened = 0;
  /** Số đối tượng vừa mất phần ngoài mặt phẳng (cao độ, độ dày, độ nghiêng) do lệnh sửa. */
  flattened = 0;
  /** Số kích thước vừa rời khỏi hình của nó. */
  unpinned = 0;
  /** DIMASSOC của bản vẽ: 2 là kích thước mới bám vào hình. */
  get dimAssoc() { const n = parseInt(this.vars.DIMASSOC?.find(p => p[0] === 280)?.[1] ?? '2', 10); return n === 0 || n === 1 ? 1 : 2; }
  set dimAssoc(n: number) { this.setState({ vars: { ...this.st.vars, DIMASSOC: [[280, String(n)]] } }); }
  private bonds() { if (!this.tied) { this.tied = new Set(); for (const e of this.ents.values()) if ((e.type === 'hatch' || e.type === 'dim') && e.bond) this.tied.add(e.id); } return this.tied; }
  /** Cuối một bước: vùng gạch có đường bao vừa đổi thì tính lại, ngay trong bước đó. */
  private follow(t: Tx) {
    if (!t.ents.size) return;
    const hit = (id: number) => t.ents.has(id), had = (id: number) => { const r = t.ents.get(id); return r ? r[0] : this.ents.get(id); };
    const get = (i: number) => this.ents.get(i), mine = [...this.bonds()]; let more: { fresh: Entity[]; live: Entity[] } | null = null;
    const news = () => (more ??= (() => { const l = [...t.ents].filter(([i, r]) => r[0] !== this.ents.get(i) && this.ents.has(i)); return { fresh: l.filter(([, r]) => !r[0]).map(([i]) => this.ents.get(i)!), live: l.filter(([, r]) => r[0]).map(([i]) => this.ents.get(i)!) }; })());
    for (const id of mine) {
      const e = this.ents.get(id); if (e?.type !== 'dim' || !e.bond || !(hit(id) || e.bond.some(p => pinIds(p).some(hit)))) continue;
      const n = followDim(e, { get, had, hit, get fresh() { return news().fresh; }, get live() { return news().live; }, find: (d, s) => attach(this, d, undefined, [s])[0] as Pin | undefined });
      if (n !== e) { this.put(id, n); if (!n.bond) this.unpinned++; }
    }
    for (const id of mine) {
      const e = this.ents.get(id); if (e?.type !== 'hatch' || !e.bond || !(hit(id) || e.bond.ids.some(l => l.some(hit)))) continue;
      const n = follow(e, i => this.ents.get(i), had, hit); if (n !== e) { this.put(id, n); if (!n.bond) this.loosened++; }
    }
  }
  /** from vừa được chép thành các đối tượng to: vùng gạch, kích thước chép cùng hình của nó thì liên kết với bản chép của hình. */
  retie(from: readonly Entity[], to: readonly number[]) {
    if (!from.some(e => (e.type === 'hatch' || e.type === 'dim') && e.bond)) return;
    const was = to.map(i => this.ents.get(i)!), es = [...was]; this.loosened += rebond(from, es); rebondDims(from, es, i => this.ents.get(i), new Map(from.map((e, i) => [e.id, to[i]])));
    this.run(() => es.forEach((e, i) => { if (e !== was[i]) this.put(e.id, e); }));
  }
  /** Hình vừa lấy ra khỏi khối: trường trỏ tới hình cùng khối nối lại theo id mới, không còn thì thành chữ thường. from: id của từng hình trong khối; id lặp lại là bản thứ hai, thứ ba... của mảng. */
  unlocal(from: readonly (number | undefined)[], to: readonly number[]) {
    if (!to.some(i => { const e = this.ents.get(i); return e && reRef(e, r => (isLocal(r) ? undefined : r)) !== e; })) return;
    const nth = new Map<number, number>(), at: Map<number, number>[] = [], lap = from.map((o, i) => { if (o === undefined) return 0; const k = nth.get(o) ?? 0; nth.set(o, k + 1); (at[k] ??= new Map()).set(local(o), to[i]); return k; });
    this.run(() => to.forEach((i, j) => { const e = this.ents.get(i), n = e && reRef(e, r => (isLocal(r) ? at[lap[j]]?.get(r) : r)); if (n && n !== e) this.put(i, n); }));
  }
  /** Chừa các id nhỏ hơn n cho bản vẽ khác. */
  startAt(n: number) { this.nextId = Math.max(this.nextId, n); this.lowId = n; }
  begin() { this.tx ??= { log: [], ents: new Map(), state: [this.st, this.st], rev: ++this.revs }; }
  commit() {
    const t = this.tx;
    if (t) this.follow(t);
    this.tx = null;
    if (!t) return;
    t.state[1] = this.st; t.log = [];
    for (const [id, [a, b]] of t.ents) if (a === b) t.ents.delete(id);
    if (!t.ents.size && t.state[0] === t.state[1]) return;
    this.undos.push(t);
    if (this.undos.length > this.limit) this.undos.shift();
    this.redos = [];
  }
  rollback() { const t = this.tx; this.tx = null; if (t) this.play(t, 0); }
  /** Số bước hoàn tác đang có; squash(n) gộp các bước từ n thành một, abandon(n) bỏ hẳn chúng. */
  get depth() { return this.undos.length; }
  squash(n: number) {
    this.commit();
    const ts = this.undos.splice(n), last = ts.at(-1);
    if (!last) return;
    const ents: Tx['ents'] = new Map();
    for (const t of ts) for (const [id, [a, b]] of t.ents) { const r = ents.get(id); if (r) r[1] = b; else ents.set(id, [a, b]); }
    for (const [id, [a, b]] of ents) if (a === b) ents.delete(id);
    if (ents.size || ts[0].state[0] !== last.state[1]) this.undos.push({ log: [], ents, state: [ts[0].state[0], last.state[1]], rev: last.rev });
  }
  abandon(n: number) { this.rollback(); while (this.undos.length > n) this.play(this.undos.pop()!, 0); }
  /** Mốc trong lệnh đang chạy; back(mốc) trả các đối tượng về đúng lúc đó. */
  mark() { return this.tx?.log.length ?? 0; }
  /** Các đối tượng được ghi kể từ mốc n. */
  since(n: number) { return new Set(this.tx?.log.slice(n).map(l => l[0])); }
  back(n: number) { const t = this.tx; while (t && t.log.length > n) { const [id, e] = t.log.pop()!; t.ents.get(id)![1] = e; this.write(id, e); } }
  /** Đang đọc file: chưa có gì để hoàn tác nên không ghi lại từng bước. settle() kết thúc việc này. */
  loading = false;
  /** Đang ghi thay cho trợ lý AI. */
  private byAi = false;
  /** Đối tượng người dùng đã đụng tới từ lần trợ lý xem gần nhất, kèm bản trước đó. */
  private touched = new Map<number, Entity | undefined>();
  asAi<T>(f: () => T): T { this.byAi = true; try { return f(); } finally { this.byAi = false; } }
  /** Người dùng đã thêm, sửa, xóa gì từ lần gọi trước; gọi xong thì tính lại từ đầu. */
  userEdits() {
    const added: Entity[] = [], changed: Entity[] = [], deleted: Entity[] = [];
    for (const [id, o] of this.touched) { const e = this.ents.get(id); if (e === o) continue; if (!o) added.push(e!); else if (e) changed.push(e); else deleted.push(o); }
    this.touched.clear();
    return { added, changed, deleted };
  }
  /** Đang giữa một lệnh. */
  get inTx() { return !!this.tx; }
  /** Bản sao để thử thay đổi mà không đụng bản này; đối tượng là bất biến nên chỉ chép danh sách. */
  fork(): Doc {
    const d = new Doc();
    d.ents = new Map(this.ents); d.tied = null; d.nextId = this.nextId; d.lowId = this.lowId; d.nextLayout = this.nextLayout; d.st = this.st; d.modelPage = this.modelPage; d.path = this.path; d.eye = this.eye; d.tiles = this.tiles && [...this.tiles]; d.tile = this.tile;
    d.ltypes = { ...this.ltypes }; d.tabStyles = [...this.tabStyles];
    for (const k of NOW) (d as unknown as Record<string, unknown>)[k] = this[k];
    d.from = Object.fromEntries(NOW.map(k => [k, this[k]]));
    return d;
  }
  /** Id mà đối tượng kế tiếp sẽ nhận. */
  get top() { return this.nextId; }
  get work() { return this.st.work; }
  setWork(work: Work) { this.setState({ work }); }
  /** Bản vẽ tạm chỉ chứa es (id bắt đầu từ from, lớn hơn mọi id ở đây) với đủ thiết lập của bản này. */
  stage(es: Entity[], from: number, blocks: BlockDef[]): Doc {
    const t = this.fork(); t.ents = new Map(es.map(e => [e.id, e])); t.tied = null; t.nextId = from + es.length; t.lowId = from; t.st = { ...this.st, blocks, groups: [] }; t.tab = t.vp = 0; t.outer = this; t.settle(); return t;
  }
  /** Nhận màu, nét, kiểu chữ... hiện hành của d. */
  settings(d: Doc) { this.color = d.color; this.ltype = d.ltype; this.lw = d.lw; this.lts = d.lts; this.textStyle = d.textStyle; this.tabStyle = d.tabStyle; this.dimStyle = d.dimStyle; this.dimOver = d.dimOver; this.tabStyles = d.tabStyles; Object.assign(this.ltypes, d.ltypes); }
  private from: Partial<Record<(typeof NOW)[number], unknown>> = {};
  /** Bản sao d khác bản này ở những đối tượng nào. */
  compare(d: Doc) {
    const added: number[] = [], changed: number[] = [], deleted: number[] = [];
    for (const [id, e] of d.ents) { const o = this.ents.get(id); if (!o) added.push(id); else if (o !== e) changed.push(id); }
    for (const id of this.ents.keys()) if (!d.ents.has(id)) deleted.push(id);
    return { added, changed, deleted };
  }
  /** Nhập kết quả của bản sao thành một bước hoàn tác. Chỉ dùng khi bản này chưa đổi từ lúc fork(). */
  absorb(d: Doc) {
    const r = this.compare(d);
    d.commit();
    this.run(() => { for (const id of r.deleted) this.put(id, undefined); for (const id of [...r.changed, ...r.added]) this.put(id, d.ents.get(id)); if (this.st !== d.st) { this.st = d.st; this.version++; } });
    this.nextId = d.nextId; this.lowId = d.lowId; this.nextLayout = d.nextLayout; this.modelPage = d.modelPage; this.ltypes = d.ltypes; this.tabStyles = d.tabStyles;
    for (const k of NOW) if (d[k] !== d.from[k]) (this as unknown as Record<string, unknown>)[k] = d[k];
    this.go(this.tab, this.vp);
    return r;
  }
  /** Gộp các thay đổi trong f thành một bước hoàn tác. */
  run<T>(f: () => T): T {
    if (this.loading) return f();
    const own = !this.tx;
    this.begin();
    const r = f();
    if (own) this.commit();
    return r;
  }
  private put(id: number, e: Entity | undefined) {
    if (this.loading) { this.write(id, e); return; }
    const t = this.tx!, old = this.ents.get(id), rec = t.ents.get(id);
    t.log.push([id, old]);
    if (rec) rec[1] = e; else t.ents.set(id, [old, e]);
    this.write(id, e);
  }
  private write(id: number, e: Entity | undefined) {
    const s = this.sp((e ?? this.ents.get(id))?.sp ?? 0);
    if (!this.loading && !this.byAi && !this.touched.has(id)) this.touched.set(id, this.ents.get(id));
    if (e) this.ents.set(id, e); else this.ents.delete(id);
    if (this.tied) { if ((e?.type === 'hatch' || e?.type === 'dim') && e.bond) this.tied.add(id); else this.tied.delete(id); }
    this.cache = s.list = null; this.version++;
    const x = s.ix;
    if (!x) return;
    let i = x.at.get(id);
    if (i === undefined) {
      if (!e) return;
      if (id < x.last) { s.ix = null; return; } // chen vào giữa thứ tự vẽ: dựng lại khi cần
      i = x.es.length; x.at.set(id, i); x.last = id;
      if (4 * i + 4 > x.b.length) { const n = new Float64Array(x.b.length * 2); n.set(x.b); x.b = n; }
    }
    x.es[i] = e; this.box(x, i, e);
  }
  private play(t: Tx, side: 0 | 1) {
    for (const [id, r] of t.ents) this.write(id, r[side]);
    this.st = t.state[side]; this.version++; if (!this.styles.includes(this.textStyle)) this.textStyle = this.styles.find(s => same(s.name, this.textStyle.name)) ?? this.styles[0]; this.go(this.tab, this.vp);
  }
  undo() { this.commit(); const t = this.undos.pop(); if (!t) return false; this.play(t, 0); this.redos.push(t); return true; }
  redo() { const t = this.redos.pop(); if (!t) return false; this.play(t, 1); this.undos.push(t); return true; }
  get canUndo() { return this.undos.length > 0; }
  get canRedo() { return this.redos.length > 0; }
  private get rev() { return this.undos.at(-1)?.rev ?? 0; }
  get dirty() { return this.rev !== this.saved || !!this.tx?.ents.size; }
  markSaved() { this.saved = this.rev; }
  /** Bản khôi phục: coi như chưa lưu cho tới khi người dùng lưu. */
  markUnsaved() { this.saved = -1; }

  add(s: Shape, p?: Partial<Props>): number {
    return this.run(() => {
      s = this.restyle(s);
      if (s.type === 'insert') s = { ...s, def: this.adopt(s.def) };
      if ((s.type === 'hatch' || s.type === 'dim') && s.bond) { const { bond, ...r } = s; s = r as Shape; } // bản chép không theo hình của bản gốc: xem retie
      if (s.lift) { const r = settle(s); s = r.s; if (r.lost) this.flattened++; }
      const id = this.nextId++;
      const props: Props = { layer: p?.layer ?? this.home(s) };
      const color = p ? p.color : this.color, ltype = p ? p.ltype : this.ltype, lw = p ? p.lw : this.lw, lts = p ? p.lts : this.lts;
      if (color !== undefined) props.color = color;
      if (ltype !== undefined) props.ltype = ltype;
      if (lw !== undefined) props.lw = lw;
      if (lts !== undefined && lts !== 1) props.lts = lts;
      if (p?.tra !== undefined) props.tra = p.tra;
      if (p?.xd && !(s as Partial<Props>).xd) props.xd = p.xd; // hình vừa biến đổi mang sẵn dữ liệu đã đổi theo
      if (p?.inv) props.inv = true;
      const e = { ...this.lens(s), ...props, id } as Entity, k = this.space;
      if (k) e.sp = k; else if ('sp' in e) delete e.sp;
      this.put(id, e);
      return id;
    });
  }
  /** Thay hình học, giữ layer/màu/kiểu nét. */
  replace(id: number, s: Shape) {
    const o = this.ents.get(id);
    if (!o) return;
    if (o.lift || s.lift) { const r = settle(s, o); s = r.s; if (r.lost) this.flattened++; }
    const e = { ...s, id, layer: o.layer } as Entity;
    if (o.tie && !e.tie && e.type === o.type) e.tie = o.tie; // vẫn là đối tượng đó của khối động
    if (o.sp) e.sp = o.sp; else if ('sp' in e) delete e.sp;
    if (o.color !== undefined) e.color = o.color; else delete e.color;
    if (o.ltype !== undefined) e.ltype = o.ltype; else delete e.ltype;
    if (o.lw !== undefined) e.lw = o.lw; else delete e.lw;
    if (o.lts !== undefined) e.lts = o.lts; else delete e.lts;
    if (o.tra !== undefined) e.tra = o.tra; else delete e.tra;
    if (!o.xd) delete e.xd; else e.xd ??= o.xd; // như trên: xem xdata.ts
    if (o.inv) e.inv = true; else delete e.inv;
    this.run(() => this.put(id, e));
  }
  setProps(ids: Iterable<number>, p: Partial<Props>) {
    this.run(() => {
      for (const id of ids) {
        const o = this.ents.get(id);
        if (!o) continue;
        const e = { ...o, ...p } as Entity;
        if (e.color === undefined) delete e.color;
        if (e.ltype === undefined) delete e.ltype;
        if (e.lw === undefined) delete e.lw;
        if (e.lts === undefined || e.lts === 1) delete e.lts;
        if (e.tra === undefined) delete e.tra;
        this.put(id, e);
      }
    });
  }
  remove(ids: number | Iterable<number>) {
    this.run(() => { for (const id of typeof ids === 'number' ? [ids] : [...ids]) if (this.ents.has(id)) this.put(id, undefined); });
  }
  /** Đổi thứ tự vẽ (thứ tự id); trả về id mới của các đối tượng được chuyển. */
  order(ids: number[], where: 'front' | 'back' | 'above' | 'under', ref?: number): number[] {
    const set = new Set(ids), moved = this.list().filter(e => set.has(e.id));
    return this.run(() => {
      const move = (e: Entity, id: number) => { this.put(id, { ...e, id }); return id; };
      if (where === 'front' || where === 'back') {
        moved.forEach(e => this.put(e.id, undefined));
        if (where === 'back') this.lowId -= moved.length;
        const out = moved.map((e, i) => move(e, where === 'front' ? this.nextId++ : this.lowId + i));
        this.renumber(new Map(moved.map((e, i) => [e.id, out[i]]))); return out;
      }
      const old = this.list(), seq = old.filter(e => !set.has(e.id)), slots = old.map(e => e.id), out: number[] = [];
      seq.splice(seq.findIndex(e => e.id === ref) + (where === 'above' ? 1 : 0), 0, ...moved);
      seq.forEach((e, i) => { if (set.has(e.id)) out.push(slots[i]); if (e.id !== slots[i]) move(e, slots[i]); }); this.renumber(new Map(seq.map((e, i) => [e.id, slots[i]])));
      return out;
    });
  }
  /** Chuyển mọi thứ trên layer name (kể cả trong khối) sang layer to rồi xóa layer đó; to = null thì xóa luôn đối tượng. */
  relayer(name: string, to: string | null) {
    this.run(() => { this.swapLayer(name, to); this.setState({ layers: this.st.layers.filter(l => l.name !== name) }); });
  }
  /** moved: layer được đổi tên chứ không phải gộp vào layer khác. */
  private swapLayer(name: string, to: string | null, moved = false) {
    const fix = (e: Entity): Entity | null => {
      if (e.layer === name && to === null) return null;
      const n = e.layer === name ? ({ ...e, layer: to! } as Entity) : e;
      if (n.type !== 'insert' || !n.att?.some(a => a.layer === name)) return n;
      const att = to === null ? n.att.filter(a => a.layer !== name) : n.att.map(a => (a.layer === name ? { ...a, layer: to } : a));
      return { ...n, att: att.length ? att : undefined };
    };
    for (const e of this.every()) { let n = fix(e); if (n?.type === 'viewport' && n.frz?.includes(name)) n = { ...n, frz: [...n.frz.filter(x => x !== name), ...(moved ? [to!] : [])] }; if (n !== e) this.put(e.id, n ?? undefined); }
    if (this.blocks.some(b => b.ents.some(e => fix(e) !== e))) this.mapDefs(d => (d.ents.some(e => fix(e) !== e) ? { ...d, ents: d.ents.map(fix).filter((e): e is Entity => !!e) } : null));
  }
  private setState(p: Partial<State>) { this.run(() => { this.st = { ...this.st, ...p }; this.version++; }); }
  /** Chữ từ bản vẽ khác: kiểu trùng tên thì dùng kiểu đang có, chưa có thì thêm vào. */
  private restyle<T extends Shape>(s: T): T {
    if (s.type === 'insert') return s.att ? { ...s, att: s.att.map(a => this.restyle(a)) } : s;
    if (s.type === 'leader') return s.text ? { ...s, text: this.restyle(s.text) } : s;
    if (s.type === 'dim') return this.redim(s) as T;
    if (s.type !== 'text') return s;
    if (!s.st) return this.textStyle === STANDARD ? s : { ...s, ...styled(this.textStyle) };
    const own = this.styles.find(x => same(x.name, s.st!.name));
    if (!own) this.styles = [...this.styles, s.st];
    return own && own !== s.st ? { ...s, st: own } : s;
  }
  /** Kiểu chữ trùng tên đang có, chưa có thì thêm vào. */
  private text(st: TextStyle) { const own = this.styles.find(x => same(x.name, st.name)); if (!own) this.styles = [...this.styles, st]; return own ?? st; }
  /** Kích thước từ nơi khác: như chữ, kiểu trùng tên của bản vẽ này được dùng. */
  private redim(s: DimS): DimS {
    if (s.ds && this.dimStyles.includes(s.ds) && (!s.st || this.styles.includes(s.st))) return s;
    if (!s.ds) { const ds = this.findDim('Standard') ?? this.dimStyles[0], k = s.h / textH(ds); s = { ...s, ds, ...(Math.abs(k - 1) > 1e-9 && { ov: { scale: (ds.scale || 1) * k } }) }; }
    else {
      let own = this.findDim(s.ds.name);
      if (!own) { own = s.ds.st ? { ...s.ds, st: this.text(s.ds.st) } : s.ds; this.dimStyles = [...this.dimStyles, own]; }
      s = redress(s, own, true);
    }
    return s.st ? { ...s, st: this.text(s.st) } : s;
  }
  /** Thay mọi đối tượng, kể cả trong khối, theo f; trả lại chính nó nghĩa là không đổi. */
  mapEnts(f: (e: Entity) => Entity) {
    this.run(() => {
      for (const e of this.every()) { const n = f(e); if (n !== e) this.put(e.id, n); }
      if (this.blocks.some(b => !b.xref && b.ents.some(e => f(e) !== e))) this.mapDefs(d => (!d.tab && !d.xref && d.ents.some(e => f(e) !== e) ? { ...d, ents: d.ents.map(f) } : null));
    });
  }
  /** Đưa định nghĩa khối (dán từ bản vẽ khác) vào tài liệu; trùng tên thì dùng bản đang có. */
  private adopt(d: BlockDef): BlockDef {
    if (d.xref) { const own = this.block(d.name); if (!own) this.setState({ blocks: [...this.blocks, d] }); return own ?? d; }
    if (d.tab) { // bảng mang nội dung riêng, chỉ các khối nằm trong ô mới vào danh sách
      const ents = d.ents.map(e => { const s = this.restyle(e); return s.type === 'insert' ? { ...s, def: this.adopt(s.def) } : s; });
      return ents.some((e, i) => e !== d.ents[i] && (e.type !== 'insert' || e.def !== (d.ents[i] as InsertS).def)) ? { ...d, ents } : d;
    }
    const own = this.block(d.name), anon = (d.of || /^\*U/i.test(d.name)) && own && own.ents !== d.ents;
    if (own && !anon) return own;
    if (anon) { // khối ẩn danh trùng tên chưa chắc trùng nội dung
      const k = (b: BlockDef) => JSON.stringify([b.base, b.ents]), s = k(d), twin = this.blocks.find(b => /^\*U/i.test(b.name) && b.of?.name === d.of?.name && b.ents.length === d.ents.length && k(b) === s); if (twin) return twin;
      let i = 1; while (this.block(`*U${i}`)) i++; d = { ...d, name: `*U${i}` };
    }
    const def = { ...d, ents: d.ents.map(e => { const s = this.restyle(e); return s.type === 'insert' ? { ...s, def: this.adopt(s.def) } : s; }), ...(d.of && { of: this.adopt(d.of) }) };
    this.setState({ blocks: [...this.blocks, def] });
    return def;
  }
  /** Tạo hoặc định nghĩa lại khối; mọi chỗ đã chèn được cập nhật, giữ giá trị thuộc tính. Trả về lý do nếu không được. */
  defineBlock(def: BlockDef): string | null {
    if (uses(def, def.name)) return tr('Khối không thể chứa chính nó.');
    const was = this.block(def.name), held = def.dyn && was?.dyn === def.dyn && was.ents !== def.ents ? tiedDown(was, def.ents) : null; if (held) return held;
    if (def.dyn) def = stampAll(def);
    this.run(() => {
      const was = this.block(def.name); if (!was) return this.setState({ blocks: [...this.blocks, def] });
      const after = was.dyn && was.ents !== def.ents ? regrow(this, def) : null; this.mapDefs(d => (same(d.name, def.name) ? def : null)); after?.();
    });
    // Khối con chưa có trong bản vẽ (thường là khối ẩn danh) phải được ghi nhận, nếu không khi lưu sẽ mất hình
    const inner = new Map<string, BlockDef>(), walk = (d: BlockDef) => { if (d.xref) return; if (d.of && !inner.has(d.of.name.toLowerCase())) { inner.set(d.of.name.toLowerCase(), d.of); walk(d.of); } for (const e of d.ents) if (e.type === 'insert' && e.def.tab) walk(e.def); else if (e.type === 'insert' && !inner.has(e.def.name.toLowerCase())) { inner.set(e.def.name.toLowerCase(), e.def); walk(e.def); } };
    walk(def);
    const extra = [...inner.values()].filter(d => !this.block(d.name));
    if (extra.length) this.setState({ blocks: [...this.blocks, ...extra] });
    return null;
  }
  /** Thay định nghĩa theo f (null = giữ, chỉ cập nhật khối con) rồi nối lại mọi tham chiếu. */
  private mapDefs(f: (d: BlockDef) => BlockDef | null) {
    const memo = new Map<string | BlockDef, BlockDef>();
    const relink = <T extends InsertS>(e: T, d: BlockDef): T => { const n = { ...e, def: d }, o = tagsOf(e.def), w = tagsOf(d);
      if (o.length === w.length && o.every((x, i) => x === w[i]) && e.def.base.x === d.base.x && e.def.base.y === d.base.y) return n; // định nghĩa thuộc tính không đổi: giữ nguyên chữ của từng chỗ chèn, kể cả chỗ đã dời
      return { ...n, att: makeAtts(n, (t, v) => e.att?.find(a => a.tag === t)?.s ?? v)?.map(a => { const o = e.att?.find(x => x.tag === a.tag); return o?.fld ? { ...a, fld: o.fld } : a; }) ?? e.att }; };
    const go = (d: BlockDef): BlockDef => {
      const k = d.tab ? d : d.name.toLowerCase(), hit = memo.get(k);
      if (hit) return hit;
      if (d.xref) { const r = f(d) ?? d; memo.set(k, r); return r; } // hình của xref không thuộc bản vẽ này
      const base = f(d) ?? d, ents = base.ents.map(e => { if (e.type !== 'insert') return e; const n = go(e.def); return n === e.def ? e : relink(e, n); });
      let r = ents.some((e, i) => e !== base.ents[i]) ? { ...base, ents } : base;
      if (r.of) { const o = go(r.of); if (o !== r.of) r = { ...r, of: o }; }
      memo.set(k, r);
      return r;
    };
    this.setState({ blocks: this.blocks.map(go) });
    for (const e of this.every()) if (e.type === 'insert') { const n = go(e.def); if (n !== e.def) this.put(e.id, relink(e, n)); }
  }
  /** Layer thuộc các xref names, trừ những cái xref khác còn dùng. */
  private depLayers(names: Set<string>, but?: string) {
    const live = new Set<string>(), walk = (d: BlockDef) => { if (d.xref) live.add(d.name.toLowerCase()); for (const e of d.ents) if (e.type === 'insert') walk(e.def); };
    for (const b of this.blocks) if (b.xref && !same(b.name, but ?? '')) walk(b);
    return new Set(this.layers.map(l => l.name).filter(n => { const p = depOf(n).toLowerCase(); return p && names.has(p) && !live.has(p); }));
  }
  private kids(d: BlockDef, out = new Set<string>()) { if (d.xref) out.add(d.name.toLowerCase()); for (const e of d.ents) if (e.type === 'insert' && !out.has(e.def.name.toLowerCase())) this.kids(e.def, out); return out; }
  /** Đưa hình vừa đọc của các xref vào bản vẽ. Layer của xref đã có thì giữ thiết lập của bản vẽ này, như VISRETAIN = 1. */
  setRefs(parts: { def: BlockDef; layers: Layer[]; ltypes: Record<string, number[]> }[]) {
    if (!parts.length) return;
    this.run(() => {
      const by = new Map(parts.map(p => [p.def.name.toLowerCase(), p]));
      for (const p of parts) if (!this.block(p.def.name)) this.setState({ blocks: [...this.blocks, p.def] });
      this.mapDefs(d => by.get(d.name.toLowerCase())?.def ?? null);
      const old = new Map(this.layers.map(l => [l.name.toLowerCase(), l])), fresh = parts.flatMap(p => p.layers), has = new Set(fresh.map(l => l.name.toLowerCase())), add = new Map(fresh.filter(l => !old.has(l.name.toLowerCase())).map(l => [l.name.toLowerCase(), l]));
      const whole = new Set(parts.filter(p => p.def.xref?.state === 'ok').map(p => p.def.name.toLowerCase())); // layer không còn trong file tham chiếu
      const keep = this.layers.filter(l => !whole.has(depOf(l.name).toLowerCase()) || has.has(l.name.toLowerCase()));
      if (add.size || keep.length !== this.layers.length) this.setState({ layers: [...keep, ...add.values()] });
      for (const p of parts) for (const [n, v] of Object.entries(p.ltypes)) this.ltypes[n] = v;
      // Xref lồng được AutoCAD ghi cả trong danh sách khối của bản vẽ chính; nó đi theo bản vẽ mẹ nên không đứng riêng
      const nested = new Set(parts.flatMap(p => [...this.kids(p.def)].filter(n => n !== p.def.name.toLowerCase())));
      const lone = this.blocks.filter(b => b.xref && nested.has(b.name.toLowerCase()) && !this.blockCount(b.name) && !this.blocks.some(o => !o.xref && uses(o, b.name)));
      if (lone.length) this.setState({ blocks: this.blocks.filter(b => !lone.includes(b)) });
    });
  }
  /** Đổi thông tin của một xref: đường dẫn, kiểu gắn, tắt nạp. */
  editRef(name: string, f: (d: BlockDef) => BlockDef) { this.run(() => this.mapDefs(d => (d.xref && same(d.name, name) ? f(d) : null))); }
  /** Bỏ hình của xref khỏi bộ nhớ nhưng giữ chỗ chèn và layer của chính nó. */
  unloadRef(name: string) {
    this.run(() => { const d = this.block(name)!, sub = this.kids(d); sub.delete(d.name.toLowerCase()); const gone = this.depLayers(sub, d.name); this.editRef(name, d => ({ ...d, ents: [], xref: { ...d.xref!, state: 'unloaded' } })); if (gone.size) this.setState({ layers: this.layers.filter(l => !gone.has(l.name)) }); });
  }
  /** Gỡ xref cùng mọi chỗ chèn và layer của nó. Trả về lý do nếu không được. */
  dropRef(name: string): string | null {
    const d = this.block(name); if (!d?.xref) return tr`Không có bản vẽ tham chiếu "${name}".`;
    const by = this.blocks.find(b => !b.xref && uses(b, name)); if (by) return tr`"${d.name}" đang nằm trong khối "${by.name}".`;
    this.run(() => {
      this.remove(this.every().filter(e => e.type === 'insert' && same(e.def.name, name)).map(e => e.id));
      const gone = this.depLayers(this.kids(d), d.name);
      this.setState({ blocks: this.blocks.filter(b => b !== d), layers: this.layers.filter(l => !gone.has(l.name)) });
    });
    return null;
  }
  /** Thay xref bằng khối thường def cùng tên; layers: layer của nó dưới tên mới. */
  bindRef(def: BlockDef, layers: Layer[]) {
    this.run(() => {
      const d = this.block(def.name)!, gone = this.depLayers(this.kids(d), d.name);
      const add = layers.filter((l, i) => !this.layers.some(o => same(o.name, l.name)) && layers.findIndex(o => same(o.name, l.name)) === i);
      this.setState({ layers: [...this.layers.filter(l => !gone.has(l.name)), ...add] });
      const real = new Map(this.layers.map(l => [l.name.toLowerCase(), l.name])), ents = def.ents.map(e => { const s = this.restyle(e); return s.type === 'insert' ? { ...s, def: this.adopt(s.def) } : s; });
      this.mapDefs(o => (same(o.name, def.name) ? { ...def, ents } : null));
      // Insert: tên layer trùng nhưng khác hoa thường
      this.mapEnts(e => { const n = real.get(e.layer.toLowerCase()); return n && n !== e.layer ? { ...e, layer: n } : e; });
    });
  }
  blockCount(name: string) {
    const of = this.every();
    if (this.uses?.of !== of) { const n = new Map<string, number>(); const see = (e: Entity) => { if (e.type !== 'insert') return; if (e.def.tab) return e.def.ents.forEach(see); for (const d of e.def.of ? [e.def, e.def.of] : [e.def]) { const k = d.name.toLowerCase(); n.set(k, (n.get(k) ?? 0) + 1); } }; of.forEach(see); this.uses = { of, n }; }
    return this.uses!.n.get(name.toLowerCase()) ?? 0;
  }
  removeBlock(name: string): string | null {
    if (this.block(name)?.xref) return tr`"${name}" là bản vẽ tham chiếu. Dùng lệnh XREF để gỡ.`;
    if (this.blockCount(name)) return tr`Khối "${name}" đang được dùng trong bản vẽ.`;
    // Hình riêng của lần chèn khối động không còn ai dùng thì đi theo khối gốc
    const gone = this.blocks.filter(b => b.of && same(b.of.name, name) && !this.blockCount(b.name) && !this.blocks.some(o => uses(o, b.name)));
    const by = this.blocks.find(b => !gone.includes(b) && uses(b, name));
    if (by) return tr`Khối "${name}" đang nằm trong khối "${by.name}".`;
    this.setState({ blocks: this.blocks.filter(b => !same(b.name, name) && !gone.includes(b)) });
    return null;
  }
  /** Kích thước đặt trên giấy, đo hình thấy qua một khung nhìn: nhân ngược tỷ lệ để ra số đo thật. */
  lens<T extends Shape>(s: T): T {
    if (s.type !== 'dim' || s.lf !== undefined || !this.space || (s.kind === 'angular' && !s.arc)) return s;
    const v = this.portAt(s.p1), w = v && inBox(vpBox(v), s.p2) ? v : undefined;
    return w && Math.abs(w.k - 1) > 1e-12 ? { ...s, lf: 1 / w.k } : s;
  }
  /** Đổi phần nhìn thấy của khung nhìn; các lần liên tiếp là một bước hoàn tác. */
  look(id: number, s: ViewportS) {
    if (this.tx) return this.replace(id, s);
    this.begin(); this.tx!.look = id; this.replace(id, s); this.commit();
    const b = this.undos.at(-1), a = this.undos.at(-2);
    if (a && b?.look === id && a.look === id) { for (const [k, [o, n]] of b.ents) { const r = a.ents.get(k); if (r) r[1] = n; else a.ents.set(k, [o, n]); } a.rev = b.rev; this.undos.pop(); }
  }
  setPslt(on: boolean) { this.setState({ pslt: on }); }
  /** Thay toàn bộ danh sách layout khi đọc file. */
  setLayouts(ls: Layout[]) { this.nextLayout = Math.max(0, ...ls.map(l => l.id)) + 1; this.setState({ layouts: ls }); }
  layoutName(base = 'Layout', end = '') { let i = end ? 2 : 1; while (this.st.layouts.some(l => same(l.name, `${base}${i}${end}`))) i++; return `${base}${i}${end}`; }
  /** Lý do tên layout không dùng được. */
  badLayout(name: string, self = 0): string | null {
    if (!name.trim() || /[<>/\\":;?*|,=`]/.test(name) || name.length > 255) return tr('Tên layout trống hoặc có ký tự không hợp lệ.');
    return same(name, 'Model') || this.st.layouts.some(l => l.id !== self && same(l.name, name)) ? tr`Đã có layout "${name}".` : null;
  }
  addLayout(name: string, like?: Partial<Layout>): number {
    const id = this.nextLayout++; this.setState({ layouts: [...this.st.layouts, { ...mkLayout(id, name), ...like, id, name }] });
    return id;
  }
  updateLayout(id: number, p: Partial<Layout>) { this.setState({ layouts: this.st.layouts.map(l => (l.id === id ? { ...l, ...p, id } : l)) }); }
  /** Chép layout kèm mọi đối tượng trên đó. */
  copyLayout(id: number, name: string): number {
    return this.run(() => { const l = this.st.layouts.find(l => l.id === id)!, n = this.addLayout(name, l); const es = this.list(id); const to = es.map(e => { const k = this.nextId++; this.put(k, { ...e, id: k, sp: n }); return k; }); this.regroup(es.map(e => e.id), to); this.retie(es, to); return n; });
  }
  /** Luôn còn ít nhất một layout. */
  removeLayout(id: number) {
    this.run(() => { this.remove(this.list(id).map(e => e.id)); const rest = this.st.layouts.filter(l => l.id !== id); this.setState({ layouts: rest.length ? rest : [mkLayout(this.nextLayout++, 'Layout1')] }); });
    this.go(this.tab, this.vp);
  }
  setLtscale(v: number) { if (v > 0) this.setState({ ltscale: v }); }
  setCurrent(name: string) { if (!isDep(name)) this.setState({ current: name }); }
  addLayer(l: Layer) { if (this.st.layers.some(x => x.name.toLowerCase() === l.name.toLowerCase())) return false; this.setState({ layers: [...this.st.layers, l] }); return true; }
  updateLayer(name: string, p: Partial<Layer>): boolean {
    const nn = p.name;
    if (nn !== undefined && nn !== name) {
      if (name === '0' || !nn || isDep(name) || isDep(nn) || this.st.layers.some(l => l.name !== name && l.name.toLowerCase() === nn.toLowerCase())) return false;
    }
    this.run(() => {
      this.setState({ layers: this.st.layers.map(l => (l.name === name ? { ...l, ...p } : l)), current: nn !== undefined && this.current === name ? nn : this.current });
      if (nn !== undefined && nn !== name) {
        if (this.st.states.some(s => s.current === name || s.layers.some(l => l.name === name))) this.setStates(this.st.states.map(s => ({ ...s, ...(s.current === name && { current: nn }), layers: s.layers.map(l => (l.name === name ? { ...l, name: nn } : l)) })));
        for (const k of ['dim', 'hatch'] as const) if (this.st.layerFor[k] === name) this.setLayerFor(k, nn);
      }
      if (nn !== undefined && nn !== name) this.swapLayer(name, nn, true);
    });
    return true;
  }
  /** Trả về lý do nếu không xóa được. */
  removeLayer(name: string): string | null {
    if (name === '0') return tr('Không xóa được layer 0.');
    if (name === this.current) return tr('Không xóa được layer hiện hành.');
    if (isDep(name)) return tr`Layer "${name}" thuộc bản vẽ tham chiếu.`;
    if (this.every().some(e => e.layer === name)) return tr`Layer "${name}" còn đối tượng.`;
    if (this.blocks.some(b => b.ents.some(e => e.layer === name))) return tr`Layer "${name}" đang được dùng trong khối.`;
    this.setState({ layers: this.st.layers.filter(l => l.name !== name) });
    return null;
  }
  /** Xóa lịch sử sau khi nạp file. */
  settle() { this.loading = false; this.commit(); this.undos = []; this.redos = []; this.saved = 0; this.touched.clear(); }
}
