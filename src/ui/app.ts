import { afterCrash, caught, ran, reportDialog, setBuiltin, watchErrors } from './report';
import { fontLine, fontManager, fontsFor, lostFonts, onFonts, swapped } from './fonts';
import { lackProps } from '../core/dwgprops';
import { propsDialog } from './dwgprops';
import { lang, locale, nextLang, saveLang, tr } from '../core/lang';
import { Box, Pt, add, ang, boxOf, dist, mul, polar, pt, sub, dot, unit } from '../core/geom';
import { Entity, Shape, TYPE_NAMES, bbox } from '../core/entities';
import { frameBox, inFrame } from '../core/ops';
import { turned } from '../core/tiles';
import { Doc } from '../core/doc';
import { faceIn, nameOf } from '../core/blocks';
import { NEW } from '../core/dimstyle';
import { Command, Runner, parseNum, rubber } from '../core/runner';
import { frameCmd, frameOf } from '../core/frame';
import { frameDialog } from './frame';
import { COMMANDS, GRIP, gripCmd, insertCmd } from '../core/commands';
import { active as modes, glyph, osnap, osnapDialog, osnapMenu, saveOsnap } from './osnap';
import { SNAP_NAMES, Snap, SnapMode, Tracker, findSnap, fromOsmode, toOsmode } from '../core/snap';
import { Grip, boundsOf } from '../core/ops';
import { type DynGrip, gripsOf, place, setDyn, whyDyn } from '../core/dyneval';
import { nested } from '../core/ask';
import { RefEdit, refcloseCmd, refeditCmd, refsetCmd, whyNot, inPlace } from '../core/refedit';
import { Clip, PasteMode, extract, generated, makeClip, openBlock, pack, pasteCmd, saveBlock, unpack } from '../core/clip';
import { BlockDef } from '../core/blocks';
import { askPt, isPt, select } from '../core/ask';
import { cellUnder } from '../core/tabpick';
import { type Tab as TableTab, isTab, tableCmd, tableOf, withTab } from '../core/table';
import { tolCmd } from '../core/tol';
import { layerManager } from './layers';
import { layerStates } from './lstates';
import { TextEditor, editText } from './textedit';
import { dimStyleDialog, styleBar, textStyleDialog, fontFamilies } from './styles';
import { tableDialog, tableStyleDialog } from './table';
import { fieldDialog } from './field';
import { dimTxt, fieldCmd, updateFields } from '../core/table';
import { HOST, fldOf } from '../core/field';
import { tolDialog } from './tol';
import { filterDialog } from './qselect';
import { RefIO, RefReport, STATE, findImages, loadRefs, readRef, refName, refsOf, unitScale } from '../core/xref';
import { recoverDxf } from '../core/recover';
import { PackList, gather as gatherPack, packDoc, packNote, repath } from '../core/transmit';
import { transmitDialog } from './transmit';
import { Source, publishDialog } from './publish';
import { scanCad } from './ctb';
import { cSheets } from '../core/multiplot';
import { ImgKind, imageDialog, setImageWindow } from './imgout';
import { dxfNote, imgWidth, placeImage, placeRef, tellAudit } from '../core/commands10';
import { ImgDef, imgKey } from '../core/image';
import { forget, measure as sizeUp, onPicture } from './images';
import { baseOf, dirOf, isAbs, isDxf, relPath, stem } from '../core/refs';
import { attachDialog, refManager } from './xref';
import { countDxf, decodeDxf, isBinary, readDxf, writeDxf } from '../core/dxf';
import { DESK, SHEET, View, canvasTheme, camOf } from './view';
import { type Seam, Tile, WHOLE, aimed, moveSeam, seamTo, seams } from '../core/tiles';
import { tileDoc } from '../core/vports';
import { layoutBar, pageSetup } from './layout';
import { viewsDialog } from './views';
import { vportsDialog } from './vports';
import { enterVp, isVp } from '../core/commands7';
import { sheetOf, toModel, toPaper, vpBox, vpSees } from '../core/vport';
import { inBox } from '../core/geom';
import { propRows, propsBar as ribbonProps } from './propsbar';
import { buildRibbon } from './ribbon';
import { UserCmds } from './usercmd';
import { Chat } from './chat';
import { runCode } from './sandbox';
import { Script } from '../core/script';
import { Args, UserCmd, gather } from '../core/usercmd';
import { DataFile, dataDialog } from './dataex';
import { libraryPane } from './library';
import { partDialog } from './parts';
import { Scr, decodeScr } from '../core/scr';
import { MINE } from '../core/usercmd';
import { changeParts, partCmd, partOf, partSize } from '../core/parts';
import { type Clash, type LibItem, bringBlock, clashes, libScale } from '../core/library';
import { collect, extractTab, extracts, tabulate, toRefresh } from '../core/dataex';
import { applyPrefs, paneOn, prefs, setPane, setSide, sideOn, splitter } from './prefs';
import { Vals, dynApply, dynFields } from '../core/dyn';
import { cfg, clean, okNum, saveCfg, VARS } from './config';
import { drawCursor, drawUcs, lookOf } from './cursor';
import { isWorld, toUcs, toWorld, ucsName } from '../core/ucs';
import { norm } from '../core/geom';
import { Draft, optionsDialog } from './options';
import { Picked, Target, autosave, clipIn, clipOut, hasDesktop, isDwg, readPath, refFind, refOpen, refPick, refRead, onSaveAll, pickFiles, argFiles, onArgFiles, defaultApps, saveFile } from './files';
import { $, ask, el } from './dom';
import { icon } from './icons';
import { cssColor } from '../core/color';
import { startMcp } from './mcp';
import { plotDialog, setPlotWindow } from './plot';
import { renderBlocks, renderInspector, renderLayers } from './panels';

Object.assign(NEW, { dimH: cfg.dimH, dimDec: cfg.dimDec, dimCen: cfg.dimCen });
const h = new Runner(new Doc()), view = new View();
let chat: Chat | undefined;
const stage = $('stage'), base = $<HTMLCanvasElement>('base'), mark = $<HTMLCanvasElement>('mark'), over = $<HTMLCanvasElement>('over'), input = $<HTMLInputElement>('input');
/** Ô đang làm việc: chứa mọi lớp vẽ, tọa độ chuột tính theo góc của nó. Tab Model chưa chia ô thì nó phủ cả vùng vẽ. */
const pane = el('div', { id: 'pane' }, base, mark, over, $('dyn')); stage.prepend(pane);
const bc = base.getContext('2d', { alpha: false })!, mc = mark.getContext('2d')!, oc = over.getContext('2d')!;
h.mem.textH = cfg.textH;
const set = { grid: cfg.grid, gsnap: cfg.gsnap, ortho: cfg.ortho, polar: cfg.polarOn, otrack: cfg.otrack, osnap: osnap.on, dyn: cfg.dyn, lw: cfg.lw, cycle: cfg.selCycle > 0 };
const tracker = new Tracker();
let rest = 0; // hẹn giờ ghi nhận đối tượng khi con trỏ dừng
let mouse = pt(-100, -100), inside = false, shift = false, snap: Snap | null = null, polarHit: number | null = null, onGrid: Pt | null = null;
/** Đang đổi giữa các đối tượng chồng nhau (Shift+dấu cách): còn hiệu lực khi con trỏ chưa rời chỗ. peek: dòng đang trỏ tới trong danh sách. */
let cyc: { at: Pt; ids: number[]; i: number; doc: Doc; v: number } | null = null, peek: number | null = null, stackAt = 0;
/** Khung quét: góc đầu theo tọa độ bản vẽ, để thu phóng hay dời hình giữa chừng không làm nó nhảy. downAt: chỗ đang nhấn chuột, theo màn hình. press: việc làm khi nhả chuột tại chỗ. */
let boxFrom: Pt | null = null, downAt: Pt | null = null, press: (() => void) | null = null, pan: Pt | null = null;
/** suggest: tên gợi ý khi lưu nếu khác tên đang hiện; src: đường dẫn file đã mở. */
interface FileRef { name: string; target?: Target; suggest?: string; src?: string; /** File gốc mở ra không giữ được trọn: lưu đè lên nó phải hỏi. */ orig?: { path: string; lost: string } }
let serial = 0;
const blankName = () => tr`Bản vẽ ${++serial}.${hasDesktop ? cfg.saveAs : 'dxf'}`;
let file: FileRef = { name: blankName() };
let clip: { key: string; clip: Clip } | null = null;
/** Bản vẽ chính trong lúc đang sửa một khối; h.doc khi đó là hình của khối. */
interface Host { doc: Doc; name: string; view: ReturnType<View['save']>; /** Đang sửa ngay tại chỗ chèn (REFEDIT), không phải trong khung riêng. */ ref?: RefEdit; /** Lần chèn đã mở khung sửa riêng, còn sửa tại chỗ được. */ from?: number; /** Các khối ngoài đã đi qua để tới khối này, ngoài trước trong sau; đóng khối này thì về khối cuối. */ up?: { name: string; view: ReturnType<View['save']>; from?: number }[] }
let host: Host | null = null;
const setHost = (x: Host | null) => { host = x; h.ref = x?.ref ?? null; h.far = new Set(); };
/** Bản vẽ chính hiện mờ phía dưới khối đang sửa tại chỗ. */
const behind = () => host?.ref?.back;

// ---------- Vẽ lại ----------
let baseDirty = true, queued = false;
/** Bản vẽ nặng: khi kéo hoặc cuộn thì dời ảnh của lần vẽ trước cho mượt, dừng tay mới vẽ lại nét. */
const still = document.createElement('canvas'), sc = still.getContext('2d', { alpha: false })!;
let shot: ({ doc: Doc; version: number } & View['spot']) | null = null, moving = false, settle = 0;
function slide() { moving = true; redo(); }
/** Chỉ vẽ lại ô đang làm việc: bản vẽ không đổi, chỉ đổi chỗ nhìn. */
function redo() { baseDirty = true; draw(); }
/** Vẽ cả bản vẽ như v nhìn thấy; trả về số đối tượng đã vẽ. */
function scene(c: CanvasRenderingContext2D, v: View, r: number): number {
  c.setTransform(r, 0, 0, r, 0, 0); const under = behind(); let n = 0;
  if (under) { n = v.render(c, under, set); c.setTransform(r, 0, 0, r, 0, 0); c.setLineDash([]); c.globalAlpha = 0.62; c.fillStyle = v.theme.bg; c.fillRect(0, 0, v.w, v.h); c.globalAlpha = 1; }
  return n + v.render(c, h.doc, under ? { ...set, bare: true } : set);
}
function paintBase(r: number) {
  view.axes = h.ucs; for (const g of ghosts) g.v.axes = view.axes;
  baseDirty = false; clearTimeout(settle);
  if (moving && shot && shot.sheet.tw === view.spot.sheet.tw && shot.map.tw === view.spot.map.tw && shot.doc === h.doc && shot.version === h.doc.version && still.width === base.width && still.height === base.height) {
    const now = view.spot, put = (a: View['spot']['map'], b: View['spot']['map']) => { const k = b.scale / a.scale; const d = turned(pt(b.ox - a.ox * k, b.oy - a.oy * k), -(b.tw ?? 0)); bc.drawImage(still, d.x * r, d.y * r, still.width * k, still.height * k); };
    bc.setTransform(1, 0, 0, 1, 0, 0); bc.globalAlpha = 1; bc.setLineDash([]); bc.fillStyle = h.doc.tab ? DESK : view.theme.bg; bc.fillRect(0, 0, base.width, base.height);
    put(shot.sheet, now.sheet);
    if (now.port && !now.port.lock && now.port.id === shot.port?.id) { // chỉ hình trong khung nhìn di chuyển, tờ giấy đứng yên
      const rect = (m: View['spot']['map']) => { const b = vpBox(now.port!), k = m.scale * r; bc.beginPath(); bc.rect(m.ox * r + b.x0 * k, m.oy * r - b.y1 * k, (b.x1 - b.x0) * k, (b.y1 - b.y0) * k); };
      bc.save(); rect(now.sheet); bc.clip(); bc.fillStyle = '#fff'; bc.fill(); const m = now.map, a = shot.map, k = m.scale / a.scale; rect({ scale: shot.sheet.scale * k, ox: m.ox - a.ox * k + shot.sheet.ox * k, oy: m.oy - a.oy * k + shot.sheet.oy * k }); bc.clip(); put(a, m); bc.restore();
    }
    settle = window.setTimeout(() => { moving = false; redo(); }, 120);
    return;
  }
  moving = false;
  const t = performance.now(), n = scene(bc, view, r);
  if (n < 8000 && performance.now() - t < 16) { shot = null; return; }
  if (still.width !== base.width || still.height !== base.height) { still.width = base.width; still.height = base.height; }
  sc.drawImage(base, 0, 0); shot = { doc: h.doc, version: h.doc.version, ...view.spot };
}
function draw(all = false) { if (all) { baseDirty = true; staleGhosts(); } if (!queued) { queued = true; requestAnimationFrame(paint); } }
/** Phần đang chọn có lớp riêng: rê chuột không phải vẽ lại. */
// ---------- Các ô của tab Model (VPORTS) ----------
/** Ô không làm việc: chỉ hiện hình và phần đang chọn. Bấm vào thì nó thành ô làm việc. */
interface Ghost { i: number; box: HTMLElement; bc: CanvasRenderingContext2D; mc: CanvasRenderingContext2D; v: View; base: boolean; mark: boolean }
let ghosts: Ghost[] = [], ghostLater = 0;
const staleGhosts = () => { for (const g of ghosts) g.base = g.mark = true; };
/** Cách xếp đang hiện. aim: chỗ nhìn của ô làm việc phải lấy lại từ bản vẽ. */
let laid: { doc: Doc | null; ts?: Tile[]; i: number; w: number; h: number } = { doc: null, i: 0, w: 0, h: 0 }, aim = false;
const tilesNow = () => { const d = tileDoc(h); return !h.doc.tab && !d.tab && d.tiles ? d.tiles : undefined; };
/** Xếp ô theo bản vẽ đang mở. Gọi trước khi khung vẽ đổi tab hay thu phóng, để nó biết đúng cỡ của mình. */
function arrange() {
  const W = stage.clientWidth, H = stage.clientHeight, d = tileDoc(h), ts = tilesNow(), i = ts ? d.tile : 0; if (!W || !H) return;
  if (laid.ts === ts && laid.i === i && laid.w === W && laid.h === H) { laid.doc = d; return; }
  const r = devicePixelRatio || 1, at = stage.getBoundingClientRect(), px = (b: Box) => { const x = Math.round(b.x0 * W), y = Math.round((1 - b.y1) * H); return { x, y, w: Math.max(1, Math.round(b.x1 * W) - x), h: Math.max(1, Math.round((1 - b.y0) * H) - y) }; };
  const size = (e: HTMLElement, q: { x: number; y: number; w: number; h: number }, cs: HTMLCanvasElement[]) => { Object.assign(e.style, { left: `${q.x}px`, top: `${q.y}px`, width: `${q.w}px`, height: `${q.h}px` }); for (const c of cs) { const w = Math.round(q.w * r), k = Math.round(q.h * r); if (c.width !== w) c.width = w; if (c.height !== k) c.height = k; } };
  const q = px(ts ? ts[i].r : WHOLE); view.resize(q.w, q.h, !!laid.doc, at.x + q.x, at.y + q.y); size(pane, q, [base, mark, over]); pane.classList.toggle('tiled', !!ts);
  if (ts || (laid.ts && laid.doc === d && !h.doc.tab)) aim = true;
  const others = ts ? ts.map((_, j) => j).filter(j => j !== i) : []; while (ghosts.length > others.length) ghosts.pop()!.box.remove(); while (ghosts.length < others.length) ghosts.push(newGhost());
  others.forEach((j, n) => { const g = ghosts[n], b = px(ts![j].r); g.i = j; g.v.resize(b.w, b.h, false); size(g.box, b, [g.bc.canvas, g.mc.canvas]); });
  placeSeams(ts ?? []); laid = { doc: d, ts, i, w: W, h: H }; shot = null; moving = false; baseDirty = true; staleGhosts();
}
/** Đưa khung vẽ tới chỗ nhìn mà bản vẽ ghi cho ô đang làm việc. */
function aimView() {
  if (!aim) return; aim = false; const d = tileDoc(h), ts = tilesNow(), c = ts?.[d.tile] ?? d.eye; if (!c || !(c.h > 0)) { extents(); return; }
  view.look(c); view.trail = ts ? [...(ts[d.tile].past ?? [])] : []; baseDirty = true;
}
/** Ghi chỗ đang nhìn vào bản vẽ. */
function keepCam() { const d = tileDoc(h), ts = tilesNow(); if (aim || h.doc.tab || d.tab) return; if (ts) ts[d.tile] = { r: ts[d.tile].r, ...view.cam, past: view.trail }; else if (view.w > 1) d.eye = view.cam; }
function newGhost(): Ghost {
  const b = el('canvas', {}), m = el('canvas', {}), box = el('div', { className: 'tile' }, b, m), g: Ghost = { i: 0, box, bc: b.getContext('2d', { alpha: false })!, mc: m.getContext('2d')!, v: new View(), base: true, mark: true };
  box.addEventListener('pointerdown', e => { e.preventDefault(); toTile(g.i); mouse = local(e); inside = true; if (e.button === 1) { over.setPointerCapture(e.pointerId); view.remember(); pan = mouse; } track(); draw(); });
  box.addEventListener('mousedown', e => { e.preventDefault(); input.focus(); });
  box.addEventListener('contextmenu', e => e.preventDefault());
  box.addEventListener('dragover', () => { if (library.dragging()) toTile(g.i); });
  // Cuộn chuột thu phóng ngay ô dưới con trỏ, không cần chuyển sang nó
  box.addEventListener('wheel', e => { e.preventDefault(); const ts = tilesNow(); if (!ts) return; const a = box.getBoundingClientRect(); aimGhost(g, ts); g.v.zoom(pt(e.clientX - a.left, e.clientY - a.top), wheelBy(e)); ts[g.i] = { ...ts[g.i], ...g.v.cam }; g.base = g.mark = true; draw(); }, { passive: false });
  stage.insertBefore(box, pane); return g;
}
// ---------- Đường ranh giữa các ô ----------
/** Các thanh kéo nằm trên đường ranh; chỗ hai đường gặp nhau kéo được cả hai. */
let bars: HTMLElement[] = [], seamDrag: (() => void) | null = null;
function placeSeams(ts: Tile[]) {
  seamDrag?.(); for (const b of bars) b.remove(); bars = [];
  const all = seams(ts), v = all.filter(m => m.up), w = all.filter(m => !m.up), e = 1e-4;
  const add = (cls: string, x: number, y: number, dx: number, dy: number, ms: Seam[]) => { const b = el('div', { className: `seam ${cls}`, title: tr('Kéo để đổi cỡ ô'), style: `left:${x * 100}%;bottom:${y * 100}%;${dx ? `width:${dx * 100}%;` : ''}${dy ? `height:${dy * 100}%;` : ''}` }); b.addEventListener('pointerdown', p => dragSeam(p, ms)); b.addEventListener('mousedown', p => { p.preventDefault(); input.focus(); }); b.addEventListener('contextmenu', p => p.preventDefault()); bars.push(b); };
  for (const m of v) add('up', m.at, m.from, 0, m.to - m.from, [m]);
  for (const m of w) add('flat', m.from, m.at, m.to - m.from, 0, [m]);
  for (const a of v) for (const b of w) if (a.at > b.from - e && a.at < b.to + e && b.at > a.from - e && b.at < a.to + e) add('both', a.at, b.at, 0, 0, [a, b]);
  pane.after(...bars);
}
/** Trong lúc kéo chỉ có vạch chạy theo chuột, thả ra mới đổi cỡ ô: bản vẽ nặng không phải vẽ lại từng bước. Esc để bỏ. */
function dragSeam(e: PointerEvent, ms: Seam[]) {
  e.preventDefault(); if (e.button !== 0 || seamDrag) return;
  const bar = e.currentTarget as HTMLElement, ts = tilesNow(), p0 = pt(e.clientX, e.clientY); if (!ts) return;
  const lines = ms.map(m => el('div', { className: `seam-line ${m.up ? 'up' : 'flat'}`, style: m.up ? `left:${m.at * 100}%;bottom:${m.from * 100}%;height:${(m.to - m.from) * 100}%` : `bottom:${m.at * 100}%;left:${m.from * 100}%;width:${(m.to - m.from) * 100}%` }));
  const want = (q: PointerEvent) => ms.map(m => seamTo(ts, m, m.at + (m.up ? (q.clientX - p0.x) / stage.clientWidth : (p0.y - q.clientY) / stage.clientHeight)));
  const esc = (k: KeyboardEvent) => { if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); stop(); } };
  const stop = () => { seamDrag = null; bar.onpointermove = bar.onpointerup = bar.onpointercancel = null; window.removeEventListener('keydown', esc, true); for (const l of lines) l.remove(); };
  seamDrag = stop; closeMenus(); bar.setPointerCapture(e.pointerId); window.addEventListener('keydown', esc, true); stage.append(...lines);
  bar.onpointermove = q => want(q).forEach((v, n) => { lines[n].style[ms[n].up ? 'left' : 'bottom'] = `${v * 100}%`; });
  bar.onpointercancel = stop;
  bar.onpointerup = q => {
    const to = want(q); stop(); if (tilesNow() !== ts || to.every((v, n) => Math.abs(v - ms[n].at) < 1e-6)) return;
    keepCam(); tileDoc(h).tiles = ms.reduce((l, m, n) => moveSeam(l, m, to[n]), ts); retile();
  };
}
/** Hiện cách chia vừa đổi. */
function retile() { arrange(); aimView(); track(); draw(true); drawAgain(); }
/** Có lúc trình duyệt bỏ sót các lớp vừa đổi cỡ, vẽ lại một lượt là hiện. */
let resized = 0; const drawAgain = () => { clearTimeout(resized); if (ghosts.length) resized = window.setTimeout(() => draw(true), 250); };
const wheelBy = (e: WheelEvent) => Math.exp((cfg.wheelFlip ? 1 : -1) * e.deltaY * (e.deltaMode ? 0.05 : 0.0016) * (cfg.wheel / 60));
function aimGhost(g: Ghost, ts: Tile[]) { g.v.theme = view.theme; g.v.shade = view.shade; if (ts[g.i].h > 0) g.v.look(ts[g.i]); }
/** Làm việc ở ô khác. Lệnh đang chạy vẫn tiếp tục, điểm đã chỉ vẫn còn. */
function toTile(i: number) {
  const d = tileDoc(h), ts = tilesNow(); if (!ts || i === d.tile || !ts[i]) return;
  keepCam(); d.tile = i; downAt = press = pan = null; snap = null; closeMenus(); arrange(); aimView(); draw(true);
}
/** Vẽ các ô còn lại sau ô đang làm việc. Bản vẽ nặng thì mỗi lượt một ô, để thao tác không phải chờ. */
function paintGhosts() {
  clearTimeout(ghostLater); const ts = tilesNow(), r = devicePixelRatio || 1, t = performance.now(); if (!ts) return;
  for (const g of ghosts) {
    if (!g.base && !g.mark) continue;
    if (performance.now() - t > 12) { ghostLater = window.setTimeout(paintGhosts, 0); return; }
    aimGhost(g, ts); if (g.base) { g.base = false; scene(g.bc, g.v, r); } if (g.mark) { g.mark = false; paintMarks(g.mc, g.v, r); }
  }
}

let farAt = h.far, chosen: Entity[] = [], chosenOf = { sel: h.sel, n: -1, doc: h.doc, v: -1 }, markKey = '';
function paintMark(r: number, all: boolean) {
  let fresh = false; const from = h.pool; if (chosenOf.sel !== h.sel || chosenOf.n !== h.sel.size || chosenOf.doc !== from || chosenOf.v !== from.version) { chosen = [...h.sel].map(i => from.get(i)!).filter(Boolean); chosenOf = { sel: h.sel, n: h.sel.size, doc: from, v: from.version }; fresh = true; }
  if (farAt !== h.far) { farAt = h.far; fresh = true; }
  const key = `${!h.active}${View.editing}`; if (key !== markKey) fresh = true; if (fresh) for (const g of ghosts) g.mark = true; if (!all && !fresh) return;
  markKey = key; paintMarks(mc, view, r);
}
/** Tô phần đang chọn và điểm nắm như v nhìn thấy. */
function paintMarks(mc: CanvasRenderingContext2D, view: View, r: number) {
  mc.setTransform(r, 0, 0, r, 0, 0); mc.clearRect(0, 0, view.w, view.h);
  if (chosen.length) view.highlight(mc, View.editing === undefined ? chosen : chosen.filter(e => e.id !== View.editing), view.theme.sel, 2, [], h.doc);
  const back = behind(); if (back && h.far.size) view.highlight(mc, [...h.far].map(i => back.get(i)!).filter(Boolean), view.theme.acc, 2, [], back);
  if (!h.active && chosen.length && cfg.grips && chosen.length <= cfg.gripMax) {
    const k = cfg.grip, bar = 1.6 * k; mc.fillStyle = '#2f7fd6'; mc.strokeStyle = '#dcecff'; mc.lineWidth = 1;
    for (const e of chosen) for (const [g] of knobs(e, view)) { const s = view.toS(g);
      if (g.dyn) { dynKnob(mc, view, g.dyn, s, k); continue; }
      if (g.hub) { mc.beginPath(); mc.arc(s.x, s.y, k + 1, 0, 7); mc.fill(); mc.stroke(); continue; }
      if (g.edge) { const u = sub(view.toS(add(g, g.edge)), s); mc.save(); mc.translate(s.x, s.y); mc.rotate(Math.atan2(u.y, u.x)); mc.fillRect(-bar, -k / 2, 2 * bar, k); mc.strokeRect(-bar, -k / 2, 2 * bar, k); mc.restore(); continue; }
      mc.fillRect(s.x - k, s.y - k, 2 * k, 2 * k); mc.strokeRect(s.x - k + 0.5, s.y - k + 0.5, 2 * k - 1, 2 * k - 1); }
  }
}
/** Điểm nắm nhìn thấy được, kèm số thứ tự; cạnh quá ngắn trên màn hình thì bỏ điểm giữa. */
/** Điểm nắm của khối động, hình như AutoCAD: mũi tên kéo, tròn xoay, hai mũi tên lật, tam giác mở danh sách. */
function dynKnob(mc: CanvasRenderingContext2D, view: View, g: DynGrip, s: Pt, k: number) {
  const t = view.toS(add(g.p, g.dir ?? pt(1, 0))), a = Math.atan2(t.y - s.y, t.x - s.x), l = k + 2, path = (...ps: number[]) => { mc.beginPath(); for (let i = 0; i < ps.length; i += 2) if (i) mc.lineTo(ps[i] * l, ps[i + 1] * l); else mc.moveTo(ps[i] * l, ps[i + 1] * l); mc.closePath(); mc.fill(); mc.stroke(); };
  mc.save(); mc.fillStyle = '#35c4ea'; mc.translate(s.x, s.y);
  if (g.kind === 'turn') { mc.beginPath(); mc.arc(0, 0, l, 0, 7); mc.fill(); mc.stroke(); } else if (g.kind === 'list') path(-1.1, -0.7, 1.1, -0.7, 0, 0.9);
  else { if (g.dir) mc.rotate(a); if (g.kind === 'flip') { mc.rotate(Math.PI / 2); path(0.2, -1, 1.4, 0, 0.2, 1); path(-0.2, -1, -1.4, 0, -0.2, 1); } else if (g.dir) path(-0.6, -1.1, 1.3, 0, -0.6, 1.1); else path(-0.9, -0.9, 0.9, -0.9, 0.9, 0.9, -0.9, 0.9); }
  mc.restore();
}
/** Danh sách giá trị mở từ điểm nắm của khối động. */
function dynMenu(x: Entity, g: DynGrip, p: Pt) {
  if (x.type !== 'insert' || !g.prop?.opts) return; const doc = h.doc, o = g.prop;
  onceBox.replaceChildren(el('div', { className: 'once-head' }, o.label), ...o.opts!.map(v => el('button', { type: 'button', onclick: () => { closeMenus(); input.focus(); const now = h.doc === doc && doc.get(x.id); if (now !== x) return; const n = setDyn(x, o.id, o.key, v); if (n) place(doc, x.id, n); refresh(); draw(true); } }, v, el('kbd', {}, v === String(o.v) ? '✓' : ''))));
  placeMenu(p);
}
const knobs = (e: Entity, v = view) => gripsOf(e).map((g, i): [Grip & { dyn?: DynGrip }, number] => [g, i]).filter(([g]) => !g.edge || Math.hypot(g.edge.x, g.edge.y) * v.scale > 8 * cfg.grip);
function paint() {
  queued = false; writer?.place();
  const r = devicePixelRatio || 1, all = baseDirty;
  if (baseDirty) paintBase(r);
  paintMark(r, all); if (ghosts.length) paintGhosts();
  oc.setTransform(r, 0, 0, r, 0, 0); oc.clearRect(0, 0, view.w, view.h);
  const req = h.req, m = mouse, cur = view.toS(h.cursor);
  if (h.doc.port) { const b = vpBox(h.doc.port), s = view.sheet, a = s.toS(pt(b.x0, b.y1)), z = s.toS(pt(b.x1, b.y0)); oc.strokeStyle = view.theme.ink; oc.lineWidth = 3; oc.setLineDash([]); oc.strokeRect(a.x, a.y, z.x - a.x, z.y - a.y); }
  if (h.show) view.highlight(oc, h.show(1 / view.scale), view.theme.acc, 1.5);
  if (req?.kind === 'text' && req.ghost) view.highlight(oc, req.ghost.map(s => h.doc.lens(s)), view.theme.acc, 1, [], h.doc);
  const U = h.ucs; if (!isWorld(U)) drawUcs(oc, view.toS(U.o), U.a + (h.doc.tab && !h.doc.port ? 0 : view.tw), view, view.theme, ucsName(tileDoc(h)));
  if (!inside) { $('dyn').hidden = true; return; }
  if (req?.kind === 'point') {
    if (req.base) {
      const b = view.toS(req.base);
      if (polarHit !== null) { const f = view.toS(polar(req.base, 9999 / view.scale, polarHit)); oc.strokeStyle = view.theme.guide; oc.setLineDash([2, 5]); oc.lineWidth = 1; oc.beginPath(); oc.moveTo(b.x, b.y); oc.lineTo(f.x, f.y); oc.stroke(); oc.setLineDash([]); }
    }
    const raw = req.preview?.(h.cursor) ?? [], tie = rubber(req, raw);
    if (tie) { const b = view.toS(tie); oc.strokeStyle = view.theme.acc; oc.lineWidth = 1; oc.setLineDash([6, 4]); oc.beginPath(); oc.moveTo(b.x, b.y); oc.lineTo(cur.x, cur.y); oc.stroke(); oc.setLineDash([]); }
    if (req.preview) { const ps = raw.map(s => (s.type === 'ghost' ? s : h.doc.lens(s))); view.highlight(oc, ps, view.theme.acc, 1, [], h.doc); if (ps.length === 1 && ps[0].type === 'hatch') { const e = ps[0]; view.tilt(oc, () => view.hatch(oc, e)); } }
    if (req.box) selBox(view.toS(req.box), cur, false);
  } else if (req?.kind === 'pick') {
    const e = under();
    if (e) { if (req.preview) view.highlight(oc, req.preview(e.id, view.toW(m), shift), view.theme.cut, 3); else view.highlight(oc, [req.deep ? nested(h, e, view.toW(m)) : e], view.theme.sel, 2); }
  } else if (!boxFrom && !pan && cfg.hover && (!req || req.kind === 'select')) { const e = under(), o = e ? null : beyond(view.toW(m)); if (o && !h.far.has(o.id)) view.highlight(oc, h.kin(o.id, behind()).slice(0, 2000).map(i => behind()!.get(i)!), view.theme.hover, 2, [], behind()); if (e && (!h.sel.has(e.id) || cycled())) view.highlight(oc, h.kin(e.id).slice(0, 2000).map(i => h.pool.get(i)!), view.theme.hover, 2, [], h.pool); }
  if (peek !== null) { const e = h.pool.get(peek); if (e) view.highlight(oc, h.kin(peek).slice(0, 2000).map(i => h.pool.get(i)!), view.theme.acc, 3, [], h.pool); }
  if (boxFrom) { const a = view.toS(boxFrom); selBox(a, m, m.x < a.x); }
  if (h.frame?.pts.length) { // khung, đa giác hoặc hàng rào gõ ở dòng lệnh
    const { how, pts } = h.frame, ps = [...pts.map(p => view.toS(p)), m], cut = how === 'C' || how === 'CP';
    if (how === 'W' || how === 'C') selBox(ps[0], m, cut); else { oc.beginPath(); ps.forEach((p, i) => (i ? oc.lineTo(p.x, p.y) : oc.moveTo(p.x, p.y))); if (how !== 'F') { oc.closePath(); oc.fillStyle = cut ? '#4fae6b2e' : '#4b8fe02e'; oc.fill(); } oc.strokeStyle = cut ? '#6fd08c' : '#7fb4f5'; oc.lineWidth = 1; oc.setLineDash(how === 'WP' ? [] : [5, 4]); oc.stroke(); oc.setLineDash([]); }
  }
  if (req?.kind === 'point' && (tracker.ends.length || tracker.points.length)) { oc.strokeStyle = view.theme.acc; oc.lineWidth = 1; oc.beginPath(); for (const { p } of [...tracker.ends, ...tracker.points.map(p => ({ p }))]) { const s = view.toS(p); oc.moveTo(s.x - 4, s.y); oc.lineTo(s.x + 4, s.y); oc.moveTo(s.x, s.y - 4); oc.lineTo(s.x, s.y + 4); } oc.stroke(); }
  if (snap?.guides) { oc.strokeStyle = view.theme.guide; oc.lineWidth = 1; oc.setLineDash([2, 5]); const gs = snap.guides; view.tilt(oc, () => { oc.beginPath(); for (const g of gs) view.trace(oc, g); oc.stroke(); }); oc.setLineDash([]); }
  if (snap) marker(snap);
  if (req?.kind === 'point' && req.tag) { const t = req.tag(h.cursor); if (t) { const w = measure(t); label(t, Math.min(m.x + 16, view.w - w - 14), Math.max(20, m.y - 12)); } }
  // Dấu thập luôn theo chuột; điểm sẽ lấy chỉ thể hiện bằng ký hiệu bắt và hình xem trước. Riêng bắt lưới thì nhảy theo mắt lưới như AutoCAD.
  const at = onGrid ? view.toS(onGrid) : m, look = lookOf(h), tol = cfg.pickbox / view.scale;
  if (pan) look.badge = 'hand';
  else if (!cfg.badge) { if (look.badge !== 'hand') look.badge = undefined; }
  else if (look.box && !boxFrom && !h.hit(view.toW(m), tol) && h.hit(view.toW(m), tol, false)) look.badge = 'lock';
  else if (look.box && !look.badge && !boxFrom && cfg.selCycle > 0 && h.hits(view.toW(m), tol).length > 1) look.badge = 'stack';
  drawCursor(oc, { ...look, x: at.x, y: at.y, arm: (cfg.cursor / 100) * Math.max(view.w, view.h), half: cfg.pickbox, ink: cfg.cross || view.theme.ink, bg: view.theme.bg, a: view.tw + h.ucs.a });
  hud(at);
}
/** Đối tượng đang được chọn bằng Shift+dấu cách tại con trỏ. */
function cycled(p = mouse): Entity | undefined { return cyc && cyc.doc === h.pool && cyc.v === h.pool.version && dist(p, cyc.at) <= 3 ? h.pool.get(cyc.ids[cyc.i]) : undefined; }
/** Đang sửa khối tại chỗ và không có lệnh: đối tượng bên ngoài khối nằm tại p. */
const beyond = (p: Pt): Entity | null => { const b = h.active ? undefined : behind(), e = b && h.hit(p, cfg.pickbox / view.scale, true, b); return e && !isVp(e) ? e : null; };
const under = () => cycled() ?? h.hit(view.toW(mouse), cfg.pickbox / view.scale);
/** Chuyển sang đối tượng kế tiếp nằm dưới con trỏ. */
function cycle(): boolean {
  if (cycled()) cyc!.i = (cyc!.i + 1) % cyc!.ids.length;
  else { const es = h.hits(view.toW(mouse), cfg.pickbox / view.scale); if (!es.length) return false; cyc = { at: mouse, ids: es.map(e => e.id), i: es.length > 1 ? 1 : 0, doc: h.pool, v: h.pool.version }; }
  draw(); return true;
}
function selBox(a: Pt, b: Pt, crossing: boolean) {
  oc.fillStyle = crossing ? '#4fae6b2e' : '#4b8fe02e'; oc.strokeStyle = crossing ? '#6fd08c' : '#7fb4f5'; oc.lineWidth = 1; oc.setLineDash(crossing ? [5, 4] : []);
  oc.fillRect(a.x, a.y, b.x - a.x, b.y - a.y); oc.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y); oc.setLineDash([]);
}
function marker({ p, mode, from }: Snap) {
  const s = view.toS(p);
  if (from) { // dò từ điểm: dấu x nhỏ kèm khoảng cách và góc như AutoCAD
    oc.strokeStyle = view.theme.acc; oc.lineWidth = 1.5; oc.beginPath(); oc.moveTo(s.x - 4, s.y - 4); oc.lineTo(s.x + 4, s.y + 4); oc.moveTo(s.x - 4, s.y + 4); oc.lineTo(s.x + 4, s.y - 4); oc.stroke();
    if (osnap.tip) { const t = from.map(f => `${f.d.toFixed(2)} < ${Number(((norm(f.a - h.ucs.a) * 180) / Math.PI).toFixed(2)) % 360}°`).join(', '), w = measure(t); label(t, Math.min(s.x + 12, view.w - w - 14), Math.max(20, s.y - 12)); }
    return;
  }
  oc.strokeStyle = view.theme.acc; oc.lineWidth = 2; glyph(oc, mode, s.x, s.y, osnap.mark);
  if (!osnap.tip) return;
  const w = measure(SNAP_NAMES[mode]);
  label(SNAP_NAMES[mode], Math.min(s.x + osnap.mark + 6, view.w - w - 14), Math.max(20, s.y - osnap.mark - 6));
}
const measure = (t: string) => { oc.font = '12px "Segoe UI", sans-serif'; return oc.measureText(t).width; };
function label(t: string, x: number, y: number) { const w = measure(t); oc.fillStyle = view.theme.tip; oc.fillRect(x - 5, y - 13, w + 10, 18); oc.fillStyle = view.theme.ink; oc.fillText(t, x, y); }

// ---------- Nhập số cạnh con trỏ ----------
let locks: Vals = [undefined, undefined], field = 0, dynReq: unknown = null;
const dynPoint = () => { const r = h.req; return set.dyn && !h.nested && r?.kind === 'point' && !r.noSnap && !r.box && !(r.num && !r.base) ? r : null; };
/** Giá trị đã khóa cộng với số đang gõ ở ô hiện tại. */
function dynVals(): Vals { const v: Vals = [...locks], n = parseNum(input.value); if (n !== null) v[field] = n; return v; }
function hud(c: Pt) {
  const box = $('dyn'), r = h.req, pr = dynPoint();
  box.hidden = !set.dyn || !r || !!writer || r.kind === 'select' || r.kind === 'pick' || (r.kind === 'point' && !pr && !(r.num && !r.noSnap && !r.box));
  if (box.hidden || !r) return;
  const typed = input.value, cells = pr
    ? dynFields(pr, h.cursor, h.ucs).map((f, i) => { const own = i === field && parseNum(typed) !== null, lock = locks[i] !== undefined; return el('span', { className: `cell${i === field ? ' on' : ''}${own || lock ? ' set' : ''}` }, el('i', {}, f.label), el('b', {}, own ? typed : lock ? String(locks[i]) : f.value.toFixed(f.label.includes('°') ? 1 : 2))); })
    : [el('span', { className: 'cell on set' }, el('b', {}, typed || ('def' in r && r.def) || '…'))];
  box.replaceChildren(el('div', { className: 'ask' }, r.msg), el('div', { className: 'cells' }, ...cells));
  const w = box.offsetWidth, H = box.offsetHeight, W = stage.clientWidth - pane.offsetLeft, B = stage.clientHeight - pane.offsetTop;
  box.style.left = (c.x + 20 + w > W ? Math.max(4, c.x - w - 20) : c.x + 20) + 'px'; box.style.top = (c.y + 20 + H > B ? Math.max(4, c.y - H - 20) : c.y + 20) + 'px';
}

// ---------- Con trỏ và bắt điểm ----------
/** Các kiểu đang có hiệu lực cho điểm được hỏi, null nếu không bắt điểm. */
function snapModes() {
  const r = h.req;
  if (r?.kind !== 'point' || r.noSnap || h.snapOnce === 'none') return null;
  return h.snapOnce ? new Set([h.snapOnce]) : set.osnap ? modes : null;
}
/** Đối tượng quanh b để bắt điểm, kể cả phần nền mờ lúc sửa khối tại chỗ. */
function around(b: Box, tol: number): Entity[] { const o = behind(), es = h.doc.near(b, tol).filter(e => h.doc.framed(e)).map(h.doc.face); return o ? [...es, ...o.near(b, tol).filter(e => o.framed(e)).map(o.face)] : es; }
/** Gõ các kiểu này thì điểm phải nằm trên hình: đường dò không thay được, trượt thì báo. */
const ONLY: ReadonlySet<string> = new Set(['end', 'mid', 'cen', 'gce', 'node', 'quad', 'ins', 'per', 'tan', 'near']);
function track() {
  const q = view.toW(mouse), r = h.req, U = h.ucs;
  snap = null; polarHit = null; onGrid = null;
  let p = q;
  if (r !== dynReq) tracker.clear();
  const ms = snapModes();
  if (ms && r?.kind === 'point') { const tol = osnap.aper / view.scale, es = ms.has('app') ? [...h.doc.visible().map(h.doc.face), ...(behind()?.visible() ?? [])] : around({ x0: q.x, y0: q.y, x1: q.x, y1: q.y }, tol); snap = findSnap(es, q, tol, ms, r.base) ?? through(q, ms, r.base); const one = h.snapOnce === 'none' ? null : h.snapOnce; if (!snap && one) { const g = h.snapTyped(q, one, r.base, tol); if (g) snap = { p: g, mode: one }; } tracker.leave(snap && snap.p); if (!snap && !(one && ONLY.has(one))) snap = aligned(q, tol, ms, r.base, true) ?? tracker.snap(es, q, tol, ms, r.base) ?? (r.base && set.ortho !== shift ? null : aligned(q, tol, ms, r.base, false)); }
  if (snap) p = snap.p;
  else if (r?.kind === 'point') {
    const b = r.base, g = cfg.snapStep || view.grid;
    if (set.gsnap && !r.noSnap) { const l = toUcs(U, q); p = onGrid = toWorld(U, pt(Math.round(l.x / g) * g, Math.round(l.y / g) * g)); }
    if (b && set.ortho !== shift) { const l = toUcs(U, p), k = toUcs(U, b); p = toWorld(U, Math.abs(l.x - k.x) >= Math.abs(l.y - k.y) ? pt(l.x, k.y) : pt(k.x, l.y)); }
    else if (b && set.polar && !set.gsnap) {
      const d = sub(q, b), a = ang(d), st = (cfg.polar * Math.PI) / 180, k = Math.round((a - U.a) / st) * st + U.a, u = polar(pt(0, 0), 1, k);
      if (dist(d, pt(0, 0)) * view.scale > 8 && Math.abs(d.x * u.y - d.y * u.x) * view.scale < 5) { p = add(b, mul(u, dot(d, u))); polarHit = k; }
    }
  }
  if (r !== dynReq && !h.nested) { dynReq = r; locks = [undefined, undefined]; field = 0; }
  const dr = dynPoint();
  if (dr && !(snap?.along && field === 0 && !locks.some(x => x !== undefined))) { const c = dynApply(dr, p, dynVals(), U); if (dist(c, p) > 1e-9) { snap = null; polarHit = null; p = c; } }
  h.cursor = p;
  const f = (v: number) => v.toFixed(h.doc.digits('LUPREC') ?? 3).padStart(11);
  const l = toUcs(U, p); $('coords').textContent = `X${f(l.x)}  Y${f(l.y)}`;
}
/** Dò từ các điểm đã ghi nhận: ngang và đứng, hoặc theo bước góc khi đang bật dò góc. cross: chỉ lấy chỗ hai đường dò gặp nhau. */
function aligned(q: Pt, tol: number, ms: ReadonlySet<SnapMode>, base: Pt | undefined, cross: boolean): Snap | null {
  if (!set.otrack || !tracker.points.length) return null;
  const right = [0, Math.PI / 2], n = Math.round(180 / cfg.polar), steps = set.polar && n > 0 ? [...new Set([...Array.from({ length: n }, (_, i) => (i * cfg.polar * Math.PI) / 180), Math.PI / 2])] : right;
  const u = h.ucs.a, by = (as: number[]) => (u ? as.map(a => a + u) : as); return tracker.align(q, tol, by(steps), base && (set.ortho !== shift ? { p: base, angles: by(right) } : set.polar ? { p: base, angles: by(steps) } : undefined), ms.has('ext'), cross);
}
/** Đang ở trên giấy: bắt vào hình của mô hình nhìn thấy qua khung nhìn. */
function through(q: Pt, ms: ReadonlySet<Parameters<typeof glyph>[1]>, base?: Pt): Snap | null {
  const e = h.doc.space ? h.doc.portAt(q) : undefined;
  if (!e) return null;
  const m = toModel(e, q), tol = osnap.aper / view.scale / e.k, on = h.doc.vis(e.frz), s = findSnap(h.doc.near({ x0: m.x, y0: m.y, x1: m.x, y1: m.y }, tol, 0, on).map(e => faceIn(e, on)), m, tol, ms, base && toModel(e, base));
  return s && { p: toPaper(e, s.p), mode: s.mode };
}
/** Kéo, cuộn, thu phóng: trong khung nhìn thì đổi khung nhìn. */
function nav(f: Parameters<View['nav']>[1]) { const v = h.doc.version; view.nav(h.doc, f); if (shot && shot.version === v) shot.version = h.doc.version; if (h.doc.version !== v) { if (seen.v === v) seen.v = h.doc.version; lay.update(); docTabs(); } if (tilesNow()) keepCam(); }
const local = (e: MouseEvent) => { const b = over.getBoundingClientRect(); return pt(e.clientX - b.left, e.clientY - b.top); };

// Giữ tiêu điểm ở ô lệnh để gõ lệnh được ngay sau khi bấm chuột
over.addEventListener('mousedown', e => { e.preventDefault(); input.focus(); });
$('cmd').addEventListener('click', e => { if (e.target !== input && !getSelection()?.toString()) input.focus(); });
over.addEventListener('pointermove', e => {
  const n = local(e); shift = e.shiftKey; inside = true;
  if (pan) { const d = sub(n, pan); nav(() => view.shift(d)); pan = n; moving = baseDirty = true; }
  mouse = n;
  // Nhấn hoặc nhả nút thứ hai khi nút kia còn giữ: trình duyệt báo bằng pointermove
  if (e.button === 1) { if (e.buttons & 4) { view.remember(); pan = n; } else pan = null; } else if (e.button === 0 && !(e.buttons & 1)) release(e.shiftKey);
  if (press && downAt && !pan && dist(downAt, n) > 5) { press = null; boxFrom = view.toW(downAt); }
  track(); draw();
  clearTimeout(rest);
  if (snapModes()) rest = window.setTimeout(() => {
    const ms = snapModes();
    const seenPt = !!(inside && ms && set.otrack && snap && !snap.guides && !['near', 'per', 'tan', 'par'].includes(snap.mode) && tracker.mark(snap.p));
    if (seenPt) draw();
    if (inside && ms && (ms.has('ext') || ms.has('par')) && tracker.acquire(around(boxOf([view.toW(mouse)]), osnap.aper / view.scale), view.toW(mouse), osnap.aper / view.scale, ms)) { track(); draw(); }
  }, 200);
});
over.addEventListener('pointerleave', () => { if (!downAt && !pan) { inside = false; draw(); } });
over.addEventListener('pointerdown', e => {
  over.setPointerCapture(e.pointerId); mouse = local(e); inside = true; shift = e.shiftKey; track();
  if (e.button === 1) { e.preventDefault(); view.remember(); pan = mouse; return; }
  if (e.button !== 0) return;
  // Trong layout: bấm sang khung nhìn khác thì chuyển sang khung đó
  if (h.doc.port) { const s = view.sheet.toW(mouse); if (!inBox(vpBox(h.doc.port), s)) { const o = h.doc.portAt(s); if (o) { h.go(h.doc.tab, o.id); refresh(); draw(true); return; } } }
  const r = h.req, w = view.toW(mouse), tol = cfg.pickbox / view.scale;
  if (r?.kind === 'point') { if (h.snapOnce && h.snapOnce !== 'none' && !snap) { h.missed(); return; } h.point(h.cursor); return; }
  const own = cycled(), stack = !own && cfg.selCycle === 2 && (!r || r.kind === 'pick' || r.kind === 'select') && !boxFrom ? h.hits(w, tol) : []; cyc = null;
  if (r?.kind === 'pick') { const x = own ?? h.hit(w, tol); if (stack.length > 1) stackMenu(stack, w, e.shiftKey); else if (x) h.pick(x.id, w, e.shiftKey); else if (h.hit(w, tol, false)) h.log(tr('Đối tượng nằm trên layer đang khóa.'), true); else h.log(tr('Không có đối tượng nào tại đây.'), true); return; }
  if (r && r.kind !== 'select') return;
  if (r && h.frame) { h.corner(w); return; }
  if (boxFrom) { endBox(e.shiftKey); return; }
  if (!r && cfg.grips) for (const id of h.sel) {
    const x = h.doc.get(id)!, near = h.sel.size <= cfg.gripMax ? knobs(x).filter(([g]) => dist(view.toS(g), mouse) < cfg.grip + 3) : [], on = near.find(([g]) => g.dyn) ?? near[0], i = on?.[1] ?? -1;
    if (on?.[0].dyn?.kind === 'list') { const g = on[0].dyn, at = mouse; downAt = mouse; press = () => dynMenu(x, g, at); return; }
    if (i >= 0) { h.exec(GRIP, gripCmd(h, x, i)); return; }
  }
  // Nhả tại chỗ là chọn đối tượng dưới con trỏ; kéo đi thì thành khung quét, dù bắt đầu ngay trên đối tượng
  const x = own ?? h.hit(w, tol), withShift = e.shiftKey; downAt = mouse;
  if (stack.length > 1) press = () => stackMenu(stack, w, withShift); else if (x) press = () => { if (h.pool.get(x.id)) choose(x, withShift); }; else { const o = beyond(w); if (o) press = () => { if (behind()?.get(o.id)) chooseFar(o, withShift); }; else boxFrom = w; }
  draw();
});
function chooseFar(x: Entity, withShift: boolean) {
  const drop = withShift && (cfg.pickAdd || h.far.has(x.id));
  if (!drop && !cfg.pickAdd && !withShift) h.cancel(); h.takeFar(h.kin(x.id, behind()), drop); refresh();
}
function choose(x: Entity, withShift: boolean) {
  const drop = h.dropping || (withShift && (cfg.pickAdd || h.sel.has(x.id)));
  if (!drop && !cfg.pickAdd && !withShift) { h.sel.clear(); h.far = new Set(); } h.take(h.kin(x.id), undefined, drop);
  h.selected();
}
/** Danh sách các đối tượng chồng nhau tại chỗ vừa bấm. */
function stackMenu(es: Entity[], w: Pt, withShift: boolean) {
  const at = mouse, req = h.req, doc = h.pool, lay = new Map(doc.layers.map(l => [l.name, l.color]));
  onceBox.replaceChildren(el('div', { className: 'once-head' }, tr`Chọn 1 trong ${es.length} đối tượng`), ...es.slice(0, 20).map(e => {
    const b = el('button', { type: 'button', onclick: () => { closeMenus(); input.focus(); if (h.pool !== doc || h.req !== req || !doc.get(e.id)) return; if (req?.kind === 'pick') h.pick(e.id, w, withShift); else choose(e, withShift); } },
      el('span', { className: 'it' }, el('span', { className: 'sw', style: `background:${cssColor(e.color === 0 ? 7 : e.color ?? lay.get(e.layer) ?? 7)}` }), e.type === 'insert' ? `${TYPE_NAMES.insert} ${nameOf(e.def)}` : TYPE_NAMES[e.type]), el('kbd', {}, e.layer));
    b.onpointerenter = b.onfocus = () => { peek = e.id; draw(); }; b.onpointerleave = b.onblur = () => { if (peek === e.id) { peek = null; draw(); } };
    return b;
  }));
  stackAt = window.setTimeout(() => placeMenu(at)); // sau khi việc bấm chuột đã đóng các menu cũ
}
over.addEventListener('pointerup', e => {
  mouse = local(e);
  if (e.button === 1) { pan = null; return; }
  release(e.shiftKey);
});
over.addEventListener('pointercancel', () => { boxFrom = downAt = press = pan = null; draw(); });
function release(withShift: boolean) {
  const at = downAt, go = press; downAt = press = null;
  if (go) { if (!pan) go(); } else if (at && boxFrom && dist(at, mouse) > 5) endBox(withShift);
}
function endBox(withShift: boolean) {
  if (!boxFrom) return;
  const remove = h.dropping || (withShift && cfg.pickAdd);
  if (!cfg.pickAdd && !withShift && !remove) { h.sel.clear(); h.far = new Set(); }
  const crossing = mouse.x < view.toS(boxFrom).x, b = h.zone(boxFrom, view.toW(mouse)), all = frameBox(b);
  boxFrom = downAt = press = null;
  if (b.x1 - b.x0 > 0 && b.y1 - b.y0 > 0) h.take(h.pool.near(all).filter(e => h.pool.isEditable(e) && inFrame(h.pool.face(e), b, crossing)).flatMap(e => h.kin(e.id)), crossing ? b : undefined, remove);
  const o = h.active ? undefined : behind(); if (o && b.x1 > b.x0 && b.y1 > b.y0) h.takeFar(o.near(all).filter(e => o.isEditable(e) && inFrame(o.face(e), b, crossing)).flatMap(e => h.kin(e.id, o)), remove);
  h.selected();
}
over.addEventListener('contextmenu', e => {
  e.preventDefault();
  if (!e.shiftKey && !e.ctrlKey) { if (h.active || (cfg.rclick === 'enter' && !h.sel.size && !h.far.size)) submit(''); else quickMenu(local(e)); return; }
  // Shift + chuột phải: chọn kiểu bắt cho riêng điểm kế tiếp
  if (h.req?.kind !== 'point') { h.log(tr('Kiểu bắt một lần chỉ dùng khi lệnh đang hỏi điểm.'), true); return; }
  osnapMenu(onceBox, { once: m => { h.snapOnce = m; input.focus(); track(); draw(); }, changed: () => {}, open: openOsnap, close: closeMenus });
  placeMenu(local(e));
});
function placeMenu(p: Pt) { onceBox.hidden = false; onceBox.style.left = Math.max(4, Math.min(p.x + pane.offsetLeft, stage.clientWidth - onceBox.offsetWidth - 4)) + 'px'; onceBox.style.top = Math.max(4, Math.min(p.y + pane.offsetTop, stage.clientHeight - onceBox.offsetHeight - 4)) + 'px'; }
const isBlock = (e?: Entity) => e?.type === 'insert' && !whyNot(e.def);
/** Menu chuột phải khi không có lệnh. */
function quickMenu(p: Pt) {
  const last = h.lastCmd && h.find(h.lastCmd), item = (n: string, l?: string) => { const c = h.find(n)!; return el('button', { type: 'button', onclick: () => go(c) }, l ?? c.label, el('kbd', {}, c.key || c.aliases[0] || '')); };
  onceBox.replaceChildren(...(h.far.size ? [el('button', { type: 'button', onclick: () => { closeMenus(); addFar(); } }, tr`Thêm ${h.far.size} đối tượng vào khối`), el('hr')] : []), ...(last ? [item(last.name, tr`Lặp lại: ${last.label.replace('...', '')}`), el('hr')] : []), ...(h.sel.size ? [propRows(h, () => { closeMenus(); refresh(); input.focus(); }), el('hr'), ...['ERASE', 'MOVE', 'COPY', 'ROTATE', 'SCALE', 'MATCHPROP', 'PROPERTIES'].map(n => item(n)), el('hr'), item('GROUP'), ...(!host && h.sel.size === 1 && isBlock(h.doc.get([...h.sel][0])) ? [item('REFEDIT'), item('BEDIT')] : host && !host.ref && h.sel.size === 1 && isBlock(h.doc.get([...h.sel][0])) ? [item('BEDIT')] : []), ...([...h.sel].some(i => h.doc.groupsOf(i).length) ? [item('UNGROUP')] : []), ...['ISOLATEOBJECTS', 'HIDEOBJECTS'].map(n => item(n)), el('hr')] : []), ...(h.doc.hidden.size ? [item('UNISOLATEOBJECTS'), el('hr')] : []),
    ...['CUTCLIP', 'COPYCLIP', 'COPYBASE', 'PASTECLIP'].map(n => item(n)), el('hr'), ...['ZOOMEXTENTS', 'ZOOM', 'PAN', 'QSELECT'].map(n => item(n)), el('hr'), item('OPTIONS'));
  placeMenu(p);
}
/** Ô vừa nháy đúp, để hộp thoại bảng mở đúng chỗ. */
let tabSpot: [number, number] | undefined;
over.addEventListener('dblclick', e => {
  clearTimeout(stackAt); closeMenus();
  if (h.active) return;
  const at = local(e), x = h.hit(view.toW(at), cfg.pickbox / view.scale), port = h.doc.port, on = h.doc.tab ? h.doc.portAt(view.sheet.toW(at)) : undefined;
  if (port ? !on : on && (!x || isVp(x))) { boxFrom = downAt = press = null; if (port) h.go(h.doc.tab); else enterVp(h, on!); refresh(); draw(true); return; }
  if (!cfg.dblEdit) return;
  // Bấm vào chỗ trống trong ô bảng cũng mở bảng, và mở ngay ô đó
  const c = !x || isTab(x as Shape) ? cellUnder(h, view.toW(at)) : null, cell = c && (x ? c.e.id === x.id : h.doc.isEditable(c.e)) ? c : null;
  if (cell) { boxFrom = downAt = press = null; h.sel = new Set([cell.e.id]); tabSpot = cell.at; h.start('TABLE'); tabSpot = undefined; refresh(); draw(true); return; }
  if (!x) return;
  const go = (n: string) => { h.sel = new Set([x.id]); h.start(n); };
  if (frameOf(x as Shape)) go('KHUNGTEN');
  else if (tableOf(x as Shape)) go('TABLE');
  else if (x.type === 'insert' && x.def.tol) go('TOLERANCE');
  else if (partOf(x as Shape)) go('PARTS');
  else if (x.type === 'hatch') go('HATCHEDIT');
  else if (x.type === 'insert' && x.def.xref) go('XREF');
  else if (x.type === 'insert' && !x.att?.length) go('BEDIT');
  else if (x.type === 'text' || x.type === 'dim' || x.type === 'insert' || x.type === 'leader') go('DDEDIT');
});
over.addEventListener('auxclick', e => { if (e.button === 1 && e.detail === 2) extents(); });
over.addEventListener('wheel', e => { e.preventDefault(); mouse = local(e); nav(() => view.zoom(mouse, wheelBy(e))); track(); slide(); }, { passive: false });

function extents() {
  arrange(); aim = false;
  const l = h.doc.space ? h.doc.layout : undefined, b = boundsOf([...h.doc.visible(), ...(behind()?.visible() ?? [])]), s = l && sheetOf(l);
  nav(r => view.fit(s ? boxOf([pt(s.x0, s.y0), pt(s.x1, s.y1), ...(b ? [pt(b.x0, b.y0), pt(b.x1, b.y1)] : [])]) : b ?? { x0: 0, y0: 0, x1: 210, y1: 148 }, s ? 0.94 : 0.9, r)); track(); draw(true);
}
h.ortho = () => set.ortho;
h.view = { extents, keep: keepCam, box: () => (h.doc.port && !h.doc.port.lock ? vpSees(h.doc.port) : view.box), window: (a, b) => { nav(r => view.frame(a, b, r)); draw(true); }, cam: () => { const e = h.doc.port; return e ? { c: e.vc, h: e.h / e.k, k: e.w / e.h, ...(e.tw && { tw: e.tw }) } : h.doc.tab ? undefined : view.cam; }, look: c => { nav(r => { view.remember(); view.look(c, r); }); track(); draw(true); }, previous: () => { nav(() => view.previous()); draw(true); }, pan: d => { nav(() => { view.remember(); view.ox += d.x * view.scale; view.oy -= d.y * view.scale; }); draw(true); } };

// ---------- Dòng lệnh ----------
const log = (s: string, err = false, cls = err ? 'err' : '') => { const l = $('log'); l.append(el('div', { className: cls }, s)); while (l.childElementCount > 300) l.firstElementChild!.remove(); l.scrollTop = l.scrollHeight; };
h.log = log; h.feed = s => { track(); submit(s); }; /* hướng con trỏ phải tính lại theo lệnh đang chờ */ h.onError = e => caught('command', e); h.onRun = ran; watchErrors();
const past: string[] = []; let pastAt = 0, pick = 0;
function matches(): Command[] {
  const w = input.value.trim().toUpperCase();
  if (h.active || !w || /[\d,@<]/.test(w)) return [];
  const all = [...h.commands.values()], exact = h.find(w);
  return [...new Set([...(exact ? [exact] : []), ...all.filter(c => c.aliases.some(a => a.startsWith(w)) || c.name.startsWith(w))])].slice(0, 8);
}
/** Dòng lệnh đang ẩn vẫn hiện ra khi có lệnh chạy hoặc đang gõ. */
const cmdBusy = () => document.body.classList.toggle('cmd-busy', !!h.active || input.value !== '');
function suggest() {
  cmdBusy();
  const ms = matches(), box = $('suggest'); pick = Math.min(pick, Math.max(0, ms.length - 1));
  box.className = 'pop'; box.hidden = !ms.length;
  box.replaceChildren(...ms.map((c, i) => el('button', { className: i === pick ? 'pick' : '', tabIndex: -1, onpointerdown: e => { e.preventDefault(); submit(c.name); } }, c.label, el('kbd', {}, `${c.name}${c.aliases[0] ? ` (${c.aliases[0]})` : ''}`))));
}
function submit(s: string) {
  if (h.req?.kind === 'select' && /^'?(FI|FILTER|QSELECT)$/i.test(s.trim())) { input.value = ''; suggest(); filterDialog(h, f => { h.sel = f; h.selected(); }); return; }
  if (h.req && h.req.kind !== 'text' && /^'?(OS|OSNAP|DS|DSETTINGS)$/i.test(s.trim()) && !('opts' in h.req && h.req.opts && s.trim().toUpperCase() in h.req.opts)) { input.value = ''; openOsnap(); return; } // dùng được giữa lệnh
  if (h.req) log(`${h.req.msg}: ${s}`, false, 'echo'); else if (s) log(tr`Lệnh: ${s}`, false, 'echo');
  if (s && s !== past.at(-1)) past.push(s);
  const dr = dynPoint(), n = parseNum(s);
  let at: Pt | null = null;
  if (dr && snap?.along && n !== null && n > 0 && !locks.some(x => x !== undefined) && field === 0) at = snap.along(n);
  else if (dr && !dr.num && (n !== null || s === '')) {
    const v: Vals = [...locks]; if (n !== null) v[field] = n;
    // Một số đơn lẻ vẫn theo cách cũ của dòng lệnh; hai ô hoặc hình chữ nhật thì lấy điểm đang xem trước
    if (v.some(x => x !== undefined) && (locks.some(x => x !== undefined) || field > 0 || dr.rect)) { input.value = s; track(); at = h.cursor; }
  }
  pastAt = past.length; input.value = ''; pick = 0; boxFrom = press = null;
  if (at) h.point(at); else h.submit(s);
  suggest();
}
input.addEventListener('input', () => {
  // Bộ gõ có thể chèn thẳng dấu cách mà không phát sự kiện phím
  if (h.req?.kind !== 'text' && /\S\s$/.test(input.value)) { submit(input.value.trim()); return; }
  pick = 0; suggest(); track(); draw();
});
let lastReq: unknown, writer: TextEditor | null = null;
/** Mở hoặc đóng ô gõ chữ trên bản vẽ theo yêu cầu của lệnh đang chạy. */
function writing() {
  const r = h.req, t = r?.kind === 'text' ? r.at : undefined;
  if (r === lastReq && (writer || !t)) return; writer?.close(); writer = null; View.editing = undefined;
  if (!t || r?.kind !== 'text') return;
  writer = editText(pane, view, t, !!r.once, s => { writer = null; View.editing = undefined; if (h.req === r) { s ||= r.fld?.empty ?? ''; if (s || r.def === '') h.submit(s); else h.cancel(); } input.focus(); draw(true); }, () => { writer = null; View.editing = undefined; if (h.req === r) h.cancel(); input.focus(); draw(true); }, r.fld && { ...r.fld, dim: r.fld.empty === '<>', open: insField });
  View.editing = t.id; draw(true);
}
/** Mở hộp thoại trường cho ô gõ chữ: chèn vào chỗ con trỏ, hoặc sửa trường mà con trỏ đang đứng trong đó. */
function insField(s: string, a: number, b: number) {
  const r = h.req, cmd = h.active?.cmd, f = r?.kind === 'text' ? r.fld : undefined; if (!f || !cmd) return;
  const spot = f.z.spot(s, a, b);
  // Bấm chọn trên bản vẽ thay lệnh đang chạy, nên mở lại ô gõ với chữ đang dở
  const back = (d: { s: string; a: number; b: number }) => { if (h.req === r && writer) { writer.set(d.s, d.a, d.b); return; } h.exec(cmd, f.redo({ ...d, was: f.was, z: f.z })); refresh(); };
  fieldDialog(h, { ins: true, ...(spot.t && { t: spot.t }), quit: () => back({ s, a, b }) }, t => { const n = spot.put(t); back({ s: n.s, a: n.at, b: n.at }); });
}
// Bấm ra ngoài ô gõ chữ là xong; cú bấm đó trên bản vẽ không làm gì thêm
window.addEventListener('pointerdown', e => { if (!writer || writer.owns(e.target) || document.querySelector('dialog[open]')) return; writer.commit(); if (e.target === over || ghosts.some(g => g.box.contains(e.target as Node))) { e.preventDefault(); e.stopPropagation(); } }, true);
function prompt() {
  const r = h.req, p = $('prompt'); cmdBusy();
  writing(); if (!r) { p.replaceChildren(tr('Lệnh:')); lastReq = null; return; }
  const def = 'def' in r && r.def !== undefined && r.kind !== 'text' ? ` <${('opts' in r && r.opts?.[r.def]) || r.def}>` : '';
  p.replaceChildren(r.msg, ...('opts' in r && r.opts ? Object.entries(r.opts).map(([k, l]) => el('button', { onclick: () => submit(k) }, `${l} (${k})`)) : []), def + ':');
  if (r !== lastReq) { lastReq = r; if (r.kind === 'text' && r.def !== undefined && !writer) { input.value = r.def; input.select(); } }
  if ((r.kind === 'text' && !writer) || r.kind === 'value') input.focus();
}

window.addEventListener('keydown', e => {
  shift = e.shiftKey;
  if (document.querySelector('dialog[open]')) return;
  if (e.key === 'Shift') { track(); draw(); return; }
  const t = e.target as HTMLElement, foreign = t !== input && t.matches('input, select, textarea');
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  const toggle = ({ F3: 'osnap', F7: 'grid', F8: 'ortho', F9: 'gsnap', F10: 'polar', F11: 'otrack', F12: 'dyn' } as Record<string, keyof typeof set>)[e.key];
  if (toggle) { e.preventDefault(); flip(toggle); return; }
  if (e.key === 'F2' && !foreign) { e.preventDefault(); history(!prefs.hist); return; } // không qua h.start để dùng được giữa lệnh
  if (e.ctrlKey && !e.shiftKey && !e.altKey && k === '9') { e.preventDefault(); cmdLine(!prefs.cmd); return; }
  if (e.ctrlKey && !e.shiftKey && !e.altKey && k === 'w') { e.preventDefault(); flip('cycle'); return; }
  if (e.key === 'Escape' && !foreign && !onceBox.hidden) { e.preventDefault(); closeMenus(); input.focus(); return; }
  if (e.key === 'Escape') { closeMenus(); if (foreign) t.blur(); input.value = ''; locks = [undefined, undefined]; field = 0; suggest(); if (boxFrom || press) boxFrom = downAt = press = null; else h.esc(); draw(); return; }
  if (e.ctrlKey && !e.shiftKey && !e.altKey && k === 'r') { const ts = tilesNow(); e.preventDefault(); if (ts) toTile((tileDoc(h).tile + 1) % ts.length); track(); draw(); return; } // ô kế tiếp, như AutoCAD
  if (e.ctrlKey && e.key === 'Tab') { e.preventDefault(); stepTab(e.shiftKey ? -1 : 1); return; }
  if (mod && !e.altKey) {
    const key = `Ctrl+${e.shiftKey ? 'Shift+' : ''}${k.toUpperCase()}`, c = [...h.commands.values()].find(c => c.key === key);
    const typing = foreign || (t === input && input.value !== '');
    if (c && !(typing && 'zyacvx'.includes(k))) { e.preventDefault(); h.start(c.name === 'PROPERTIES' && paneOn('inspector') ? 'PROPERTIESCLOSE' : c.name); } // Ctrl+1 bật tắt như AutoCAD
    return;
  }
  if (foreign || e.altKey) return;
  if (t.tagName === 'BUTTON' && (e.key === 'Enter' || e.key === ' ' || e.key === 'Tab')) return;
  if (e.key === 'Delete' && !input.value && !h.active) { e.preventDefault(); if (h.sel.size) h.start('ERASE'); return; }
  const text = h.req?.kind === 'text', ms = matches();
  if (e.key === ' ' && e.shiftKey && !input.value && inside && !boxFrom && (!h.req || h.req.kind === 'select' || h.req.kind === 'pick') && cycle()) { e.preventDefault(); return; }
  if (e.key === 'Enter' || (e.key === ' ' && !text)) {
    e.preventDefault();
    const v = input.value, best = !h.active && v.trim() && !h.find(v) ? ms[pick] : pick > 0 ? ms[pick] : undefined;
    submit(best ? best.name : v); return;
  }
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault(); const d = e.key === 'ArrowUp' ? -1 : 1;
    if (ms.length > 1) pick = (pick + d + ms.length) % ms.length;
    else { pastAt = Math.max(0, Math.min(past.length, pastAt + d)); input.value = past[pastAt] ?? ''; }
    suggest(); return;
  }
  const dr = dynPoint();
  if (e.key === 'Tab' && dr) {
    e.preventDefault(); const k = dynFields(dr, h.cursor).length, n = parseNum(input.value);
    if (k > 1 && (n !== null || !input.value)) { if (n !== null) locks[field] = n; field = (field + 1) % k; input.value = ''; track(); draw(); }
    return;
  }
  if (e.key === 'Tab' && ms.length) { e.preventDefault(); input.value = ms[pick].name; suggest(); return; }
  if (e.key.length === 1 || e.key === 'Backspace') input.focus();
});
// Đóng hộp thoại thì gõ lệnh tiếp được ngay. Chromium trả tiêu điểm về dòng lệnh nhưng con trỏ có khi kẹt ở ô nhập vừa bị gỡ: phím tới nơi mà chữ không vào, phải bỏ tiêu điểm rồi đặt lại.
document.addEventListener('close', () => { if (writer || document.querySelector('dialog[open]') || document.activeElement?.closest('#chat')) return; input.blur(); input.focus(); }, true);
window.addEventListener('keyup', e => { if (e.key === 'Shift') { shift = false; track(); draw(); } });

// ---------- File ----------
const busy = () => { if (host) h.log(host.ref ? tr`Đang sửa khối "${host.name}" tại chỗ. Gõ REFCLOSE để lưu hoặc bỏ trước.` : tr`Đang sửa khối "${host.name}". Gõ BC để đóng phần sửa khối trước.`, true); return !!host; };
const errText = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[\w-]+': (Error: )?/, '');
/** Hỏi lưu bản vẽ đang hiện nếu có thay đổi; false là người dùng muốn dừng. */
async function discard(): Promise<boolean> {
  if (!h.doc.dirty) return true;
  const a = await ask(tr('Lưu thay đổi?'), tr`"${file.name}" có thay đổi chưa lưu.`, [['cancel', tr('Hủy')], ['no', tr('Không lưu')], ['yes', tr('Lưu')]]);
  return a === 'no' || (a === 'yes' && (await save()));
}

// ---------- Nhiều bản vẽ ----------
/** Một bản vẽ đang mở. Bản đang hiện nằm trong h, view, file, host; stash() chép về đây khi rời đi. */
interface Tab { id: number; doc: Doc; file: FileRef; host: Host | null; sel: Set<number>; active: Runner['active']; show: Runner['show']; last: Pt; snapOnce: Runner['snapOnce']; view: ReturnType<View['save']>; auto: { at: number; has: boolean; ver: number } }
let tabId = 0;
const fresh = (doc: Doc, f: FileRef): Tab => ({ id: ++tabId, doc, file: f, host: null, sel: new Set(), active: null, show: null, last: pt(0, 0), snapOnce: null, view: { ...view.save(), tw: 0, past: [], tab: 0, port: undefined, paper: null, tabs: new Map() }, auto: { at: Date.now(), has: false, ver: -1 } });
let cur = fresh(h.doc, file);
const tabs = [cur], docBar = el('div', { id: 'docs', role: 'tablist', ariaLabel: tr('Các bản vẽ đang mở') });
const stash = () => { Object.assign(cur, { doc: h.doc, file, host, sel: h.sel, active: h.active, show: h.show, last: h.last, snapOnce: h.snapOnce, view: view.save() }); };
const tabDirty = (t: Tab) => t.doc.dirty || !!t.host?.doc.dirty;
/** Sang bản vẽ khác. Lệnh đang dở được giữ và tiếp tục khi quay lại. */
function showTab(t: Tab) {
  if (t === cur) return;
  stash(); cur = t;
  h.doc = t.doc; h.sel = t.sel; h.active = t.active; h.show = t.show; h.last = t.last; h.snapOnce = t.snapOnce; file = t.file; setHost(t.host); view.restore(t.view);
  boxFrom = downAt = press = pan = null; locks = [undefined, undefined]; field = 0; input.value = ''; suggest(); closeMenus(); blockBar(); refresh(); draw(true); input.focus();
}
const stepTab = (d: number) => showTab(tabs[(tabs.indexOf(cur) + d + tabs.length) % tabs.length]);
/** Bản vẽ trống chưa đụng tới: mở file sẽ thay luôn nó, như AutoCAD. */
const untouched = () => !file.src && !file.target && !host && !h.active && !h.doc.dirty && !h.doc.canUndo && !h.doc.list().length;
function load(doc: Doc, f: FileRef, reuse = true) {
  doc.path = f.target?.path ?? f.src ?? f.name; const clean = !doc.dirty; if (updateFields(doc, true).changed && clean) doc.settle();
  const at = doc.tab; doc.go(0); // file lưu khi đang mở layout: vẫn cần sẵn khung nhìn của tab Model
  if (reuse && untouched()) { h.doc = doc; view.blank(); h.sel.clear(); file = f; autoClean(cur); }
  else { const t = fresh(doc, f); tabs.splice(tabs.indexOf(cur) + 1, 0, t); showTab(t); }
  if (doc.tiles) { doc.tiles = aimed(doc.tiles, boundsOf(doc.visible()), true); doc.go(at); refresh(); draw(true); return; }
  extents(); // rồi về chỗ đang xem lúc lưu, nếu ở đó có hình
  const e = doc.eye, W = e ? (e.h * view.w) / view.h / 2 : 0, a = e && { x0: e.c.x - W, x1: e.c.x + W, y0: e.c.y - e.h / 2, y1: e.c.y + e.h / 2 }, b = a && boundsOf(doc.visible());
  if (a && b && a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0) nav(r => { if (e?.tw) view.look(e); else view.fit(a, 1, r); });
  doc.go(at); refresh(); draw(true);
}
async function closeTab(t: Tab): Promise<boolean> {
  showTab(t); h.cancel(true);
  if (host && !h.doc.dirty && !host.doc.dirty && (await ask(tr('Đang sửa khối'), tr`Đang sửa khối "${host.name}". Vẫn đóng bản vẽ?`, [['', tr('Quay lại')], ['yes', tr('Đóng')]])) !== 'yes') return false;
  if (host) { await closeBlock(); if (host) return false; }
  if (!(await discard())) return false;
  if (cur !== t) return false;
  if (tabs.length === 1) { const n = fresh(new Doc(), { name: blankName() }); tabs.push(n); }
  const i = tabs.indexOf(t); showTab(tabs[i + 1] ?? tabs[i - 1]); tabs.splice(tabs.indexOf(t), 1); autoClean(t);
  if (tabs.length === 1 && untouched()) extents();
  refresh();
  return true;
}
async function closeAll() { for (const t of [...tabs]) if (!(await closeTab(t))) return; }
let docKey = '';
function docTabs() {
  stash();
  const key = tabs.map(t => `${t.id}|${t.file.name}|${tabDirty(t)}|${t === cur}`).join('\n');
  if (key === docKey) return;
  docKey = key;
  docBar.replaceChildren(...tabs.map(t => {
    const b = el('button', { role: 'tab', ariaSelected: String(t === cur), tabIndex: -1, title: t.file.target?.path ?? t.file.src ?? t.file.name, onclick: () => showTab(t) }, `${t.file.name}${tabDirty(t) ? ' *' : ''}`);
    return el('div', { className: `doc${t === cur ? ' on' : ''}`, onauxclick: e => { if (e.button === 1) { e.preventDefault(); closeTab(t); } } }, b, el('button', { className: 'x', tabIndex: -1, title: tr('Đóng bản vẽ (Ctrl+F4)'), ariaLabel: tr`Đóng ${t.file.name}`, onclick: () => closeTab(t) }, '×'));
  }), el('button', { className: 'add', tabIndex: -1, title: tr('Bản vẽ mới (Ctrl+N)'), ariaLabel: tr('Bản vẽ mới'), onclick: () => newDoc() }, '+'));
  docBar.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
const newDoc = () => load(new Doc(), { name: blankName() }, false);
const count = (m: Record<string, number>) => Object.entries(m).map(([k, n]) => `${k}: ${n}`).join('\n');
/** Che cửa sổ trong lúc đọc file lớn; trả về sau khi thông báo đã kịp hiện. */
const waiting = el('dialog', { id: 'waiting', oncancel: e => e.preventDefault() }, el('div', { className: 'bar' }), el('p', { role: 'status' }));
async function wait(msg: string | null) {
  if (msg === null) { waiting.close(); return; }
  waiting.lastElementChild!.textContent = msg;
  if (!waiting.isConnected) document.body.append(waiting);
  if (!waiting.open) waiting.showModal();
  await new Promise(r => setTimeout(r, 60));
}
// ---------- Bản vẽ tham chiếu ----------
const hostOf = (d: Doc) => (isAbs(d.path) ? d.path : '');
const refIO = (again = false): RefIO => ({ find: (host, ps, kind) => refFind(host, ps, kind ?? 'dwg', again), dxf: async f => { await wait(tr`Đang đọc ${baseOf(f)}...`); try { const t = decodeDxf(await refRead(f)); await fontsFor(t, f); return t; } catch (e) { throw new Error(errText(e)); } } });
const failed = (r: RefReport) => r.fails.map(f => `${f.name}: ${f.path} (${f.why ?? STATE[f.state]})`);
const tellRefs = (r: RefReport) => failed(r).forEach(s => log(tr`Không nạp được bản vẽ tham chiếu ${s}`, true));
/** Nạp lại xref của bản vẽ đang mở; người dùng tự gọi nên hỏi lại cả thư mục từng bị từ chối. */
async function reloadRefs(names: string[]) {
  const doc = h.doc; h.cancel(true);
  try { const r = await loadRefs(doc, hostOf(doc), refIO(true), names); tellRefs(r); const n = names.length - r.fails.filter(f => names.includes(f.name)).length; if (n) log(tr`Đã nạp lại ${n} bản vẽ tham chiếu.`); }
  catch (e) { log(errText(e), true); } finally { wait(null); }
  h.prune(); refresh(); draw(true);
}
async function relinkRef(name: string, path: string, home?: string) {
  h.doc.editRef(name, d => { const { file: _, home: _h, rel: _r, ...x } = d.xref!; return { ...d, xref: { ...x, path, ...(home && { home }), ...(isAbs(path) && !home && { rel: true }) } }; }); await reloadRefs([name]); if (isDxf(path)) log(dxfNote(), true);
}
async function attachRef(o: { overlay?: boolean; path?: string } = {}) {
  if (busy()) return;
  if (!hasDesktop) { log(tr('Chỉ bản cài trên máy mới đọc được file tham chiếu.'), true); return; }
  const doc = h.doc, host = hostOf(doc), file = o.path ? (await refFind(host, [o.path], 'dwg', true))[0] : await refPick('dwg').catch(e => { log(errText(e), true); return null; });
  if (!file) { if (o.path) log(tr`Không tìm thấy hoặc không được đọc ${o.path}.`, true); return; }
  if (host && file.toLowerCase() === host.toLowerCase()) { log(tr('Bản vẽ không thể tham chiếu chính nó.'), true); return; }
  const name = refName(doc, file); let res;
  try { res = await readRef(name, { path: file }, host || file.replace(/[^\\/]*$/, '_'), refIO()); } catch (e) { log(errText(e), true); return; } finally { wait(null); }
  const { part, report } = res; tellRefs(report); if (part.def.xref!.state !== 'ok') return;
  const a = o.path ? { overlay: !!o.overlay, path: 'rel' as const, k: unitScale(part.units, doc.units) } : await attachDialog(file, unitScale(part.units, doc.units));
  if (!a || h.doc !== doc) { input.focus(); return; }
  const { home: _, rel: _r, ...x } = part.def.xref!, dir = dirOf(host);
  part.def.xref = { ...x, file, ...(o.overlay || a.overlay ? { overlay: true } : {}), ...(a.path === 'none' ? { path: baseOf(file), ...(dir && { home: dir }) } : a.path === 'rel' ? { path: (dir && relPath(dir, file)) || file, ...(dir ? { home: dir } : { rel: true }) } : { path: file }) };
  h.sel.clear(); h.exec({ name: 'XATTACH', aliases: [], label: tr('Gắn bản vẽ tham chiếu'), group: '' }, placeRef(h, part, a)); refresh(); draw(true); input.focus();
}
const lostImages = (l: ImgDef[]) => l.map(d => `${d.name}: ${d.path}`);
const tellImages = (l: ImgDef[]) => lostImages(l).forEach(s => log(tr`Không tìm thấy ảnh ${s}`, true));
async function reloadImages(defs: ImgDef[]) {
  if (!defs.length) return; const doc = h.doc, ks = new Set(defs.map(imgKey)); h.cancel(true); forget(defs.map(d => d.file)); doc.begin();
  try { const lost = await findImages(doc, hostOf(doc), refIO(true), d => ks.has(imgKey(d))); tellImages(lost); if (defs.length > lost.length) log(tr`Đã nạp lại ${defs.length - lost.length} ảnh.`); } catch (e) { log(errText(e), true); } finally { doc.commit(); }
  h.prune(); refresh(); draw(true);
}
async function attachImage(path?: string) {
  if (busy()) return;
  if (!hasDesktop) { log(tr('Chỉ bản cài trên máy mới đọc được file tham chiếu.'), true); return; }
  const doc = h.doc, host = hostOf(doc), dir = dirOf(host), file = path ? (await refFind(host, [path], 'img', true))[0] : await refPick('img').catch(e => { log(errText(e), true); return null; });
  if (!file) { if (path) log(tr`Không tìm thấy hoặc không được đọc ${path}.`, true); return; }
  const s = await sizeUp(file).catch(() => null); if (!s) { log(tr`Không đọc được ảnh ${baseOf(file)}.`, true); return; }
  const w = imgWidth(h, s.w, s.dpi), a = path ? { overlay: false, path: 'rel' as const, k: w } : await attachDialog(file, w, true); if (!a || h.doc !== doc) { input.focus(); return; }
  const old = doc.images().find(d => d.file?.toLowerCase() === file.toLowerCase()), name = ((b, l) => { let n = b; for (let i = 1; l.some(d => d.name.toLowerCase() === n.toLowerCase()); i++) n = `${b}_${i}`; return n; })(stem(file), doc.images());
  const def: ImgDef = old ?? { name, w: s.w, h: s.h, file, state: 'ok', ...(a.path === 'none' ? { path: baseOf(file), ...(dir && { home: dir }) } : a.path === 'rel' ? { path: (dir && relPath(dir, file)) || file, ...(dir ? { home: dir } : { rel: true }) } : { path: file }) };
  h.sel.clear(); h.exec({ name: 'IMAGEATTACH', aliases: [], label: tr('Gắn ảnh'), group: '' }, placeImage(h, def, a.k ?? w, a)); refresh(); draw(true); input.focus();
}
onPicture(() => draw(true));
const openRefs = () => refManager(h, {
  attach: img => void (img ? attachImage() : attachRef()), reload: async (ns, ims) => { if (ns.length) await reloadRefs(ns); await reloadImages(ims); },
  relink: async it => {
    if (it.img) { const f = await refPick('img'), s = f && (await sizeUp(f).catch(() => null)); if (!f) return; if (!s) { log(tr`Không đọc được ảnh ${baseOf(f)}.`, true); return; } const dir = dirOf(hostOf(h.doc)), k = imgKey(it.img); h.cancel(true); h.doc.editImages(d => (imgKey(d) === k ? { name: d.name, w: s.w, h: s.h, file: f, state: 'ok', path: (dir && relPath(dir, f)) || f, ...(dir ? { home: dir } : { rel: true }) } : d)); refresh(); draw(true); return; }
    const n = it.block!.name; const f = await refPick('dwg'); if (!f) return; const dir = dirOf(hostOf(h.doc)); await relinkRef(n, (dir && relPath(dir, f)) || f, dir || undefined); },
  open: async f => { await refOpen(f); stash(); const same = tabs.find(t => [t.file.src, t.file.target?.path].some(p => p?.toLowerCase() === f.toLowerCase())); if (same) showTab(same); else try { await openFile({ name: baseOf(f), path: f, dwg: isDwg(f), read: () => readPath(f) }); } catch (e) { log(errText(e), true); } },
}, () => { h.prune(); refresh(); draw(true); }, () => input.focus());
h.refs = { attachImage: p => setTimeout(() => attachImage(p)), reloadImages: l => setTimeout(() => reloadImages(l)), attach: o => setTimeout(() => attachRef(o)), reload: n => setTimeout(() => reloadRefs(n)), relink: (n, p) => setTimeout(() => relinkRef(n, p, dirOf(hostOf(h.doc)) || undefined)) };
h.io = {
  other: f => setTimeout(async () => { if (busy()) return; const doc = h.doc; try { const p = (await pickFiles())[0]; if (!p) return; const r = await readFile(p); wait(null); if (h.doc === doc) { f(r.doc, p.name); refresh(); draw(true); } } catch (e) { log(errText(e), true); } finally { wait(null); input.focus(); } }),
  show: (d, name) => { load(d, { name: `${name}.dxf` }, false); d.markUnsaved(); docTabs(); },
};
/** Gom bản vẽ và mọi file nó cần vào một gói ZIP. */
async function transmit() {
  if (busy()) return; if (!hasDesktop || !autosave) { log(tr('Chỉ bản cài trên máy mới đọc được file tham chiếu.'), true); return; }
  const doc = h.doc, host = hostOf(doc), src = file.target?.path ?? file.src ?? file.name; h.cancel(true); let l: PackList, has: boolean[];
  const raw = new Map<string, ArrayBuffer>(), io = refIO(true), base = stem(baseOf(src)).replace(/[<>:"/\\|?*]/g, '_') || 'Drawing';
  // Tên bản vẽ chính trong gói phải biết trước vì có thể có file tham chiếu trùng tên
  try { l = await gatherPack(doc, host, `${base}.dwg`, { ...io, dxf: async f => { if (isDwg(f)) return io.dxf(f); await wait(tr`Đang đọc ${baseOf(f)}...`); const b = await refRead(f); raw.set(f, b); return decodeDxf(b); } }); has = await autosave.fontsFind({ host, names: l.fonts }); }
  catch (e) { log(errText(e), true); return; } finally { wait(null); }
  const c = await transmitDialog(base, l, has, isDwg(src)); if (!c || h.doc !== doc) { input.focus(); return; }
  try {
    const to = await autosave.savePath(`${base}.zip`); if (!to) return; const name = `${base}.${c.dwg ? 'dwg' : 'dxf'}`; await wait(tr`Đang ghi ${to.name}...`);
    if (l.items.some(i => i.name.toLowerCase() === name.toLowerCase())) throw new Error(tr`Có file tham chiếu trùng tên với bản vẽ chính (${name}). Hãy đổi tên một trong hai.`);
    const own = (s: string) => (s === `${base}.dwg` ? name : s), files = l.items.map(i => {
      const b = raw.get(i.from); if (!b || !i.inner.size) return { name: i.name, from: i.from }; const u = new Uint8Array(b); let s = ''; for (let k = 0; k < u.length; k += 32768) s += String.fromCharCode(...u.subarray(k, k + 32768));
      const t = isBinary(b) ? null : repath(decodeDxf(b), s, new Map([...i.inner].map(([k, v]) => [k, own(v)]))); if (t === null) { l.warn.push(tr`${i.name}: không sửa được đường dẫn bên trong.`); return { name: i.name, from: i.from }; }
      const data = new Uint8Array(t.length); for (let k = 0; k < t.length; k++) data[k] = t.charCodeAt(k); return { name: i.name, from: i.from, data };
    }), got = c.fonts ? l.fonts.filter((_, i) => has[i]) : [], lost = l.fonts.filter((_, i) => !has[i]); for (const m of l.missing) m.by = own(m.by);
    const r = await autosave.transmit({ to: to.path, main: { name, text: packDoc(doc, l), ver: cfg.dwgVer, count: countDxf(doc) }, files, fonts: got, host, note: packNote(name, l, { got, lost }) });
    log(tr`Đã tạo ${r.name}: ${r.files} file, ${(r.size / 1e6).toFixed(1)} MB.`); if (l.missing.length + lost.length) log(tr`Thiếu ${[...l.missing.map(m => baseOf(m.path)), ...lost].join(', ')}.`, true);
  } catch (e) { log(tr`Không tạo được gói: ${errText(e)}`, true); } finally { wait(null); input.focus(); }
}
/** Cứu file hỏng thành một bản vẽ mới chưa lưu; file gốc không bao giờ là nơi lưu mặc định. */
async function recover(f?: Picked) {
  if (!f) { try { f = (await pickFiles())[0]; } catch (e) { log(errText(e), true); return; } if (!f) return; }
  try {
    await wait(tr`Đang cứu ${f.name}...`); const { data, by } = await f.read(true), r = recoverDxf(decodeDxf(data, true)); let refs: RefReport | null = null, lost: ImgDef[] = [];
    r.doc.loading = true; try { refs = await loadRefs(r.doc, f.path ?? '', refIO()); lost = await findImages(r.doc, f.path ?? '', refIO()); } finally { r.doc.settle(); }
    stash(); load(r.doc, { name: f.name, src: f.path, suggest: f.name.replace(/(\.\w+)?$/, tr(' - cứu được') + '.dxf') }); r.doc.markUnsaved();
    log(tr`Đã cứu ${f.name}: ${r.doc.every().length} đối tượng.`); if (by) log(tr`Đọc DWG nhờ ${by}. Lần lưu đầu, HeronCAD sẽ hỏi nơi lưu để giữ nguyên file gốc.`); tellRefs(refs); tellImages(lost);
    const n = tellAudit(h, true), list = (t: string, m: Record<string, number>) => (Object.keys(m).length ? [`${t}\n${count(m)}`] : []); r.doc.markUnsaved(); refresh(); draw(true); await wait(null);
    await ask(tr`Kết quả cứu ${f.name}`, [r.clean && !n && !by ? tr('File không có lỗi nào.') : tr`Giữ được ${r.doc.every().length} đối tượng.`, ...list(tr('Phần hỏng đã bỏ hoặc dựng lại:'), r.lost), ...list(tr('Bỏ qua:'), r.skipped), ...list(tr('Chuyển đổi:'), r.converted), ...(by ? [tr`DWG được đọc nhờ ${by}; chỗ nào nó tự vá thì nó không báo lại, hãy so với bản cũ nếu có.`] : []), ...(n ? [tr`AUDIT đã sửa ${n} lỗi, xem chi tiết ở dòng lệnh.`] : []), tr('File gốc không bị thay đổi. Hãy lưu bản này thành file mới.')].join('\n\n'), [['ok', tr('Đã hiểu')]]);
  } catch (e) { caught('recover', e); log(tr`Không cứu được ${f.name}: ${errText(e)}`, true); if (f.dwg) log(tr('DWG hỏng nặng thì ODA File Converter không đọc được. Hãy thử bản .bak cạnh file, hoặc bản DXF nếu có.')); } finally { wait(null); }
  input.focus();
}
const openFonts = () => { h.cancel(true); void fontManager(h.doc, hostOf(h.doc), fontFamilies, () => input.focus(), log); };
onFonts(() => { for (const d of new Set([h.doc, ...tabs.map(t => t.doc)])) d.refit(); draw(true); });
/** Ghi phông thiếu vào lịch sử lệnh; trả về phần cần báo ngay: phông thiếu chưa có phông thay do người dùng chọn. */
/** Lần mở vừa rồi có thiếu phông; có phải chỉ thiếu phông thôi không. */
let fontGap = false, onlyFonts = true, propGap = false;
/** Trường trỏ tới thuộc tính bản vẽ không tồn tại. */
function missingProps(doc: Doc): string { const l = lackProps(doc); if (l.length) { propGap = true; log(tr`Trường dùng thuộc tính chưa có: ${l.map(u => `${u.name} (${u.n})`).join(', ')}. Gõ DWGPROPS để thêm.`, true); } return l.slice(0, 12).map(u => tr`${u.name} (${u.n} trường)`).join('\n'); }
const openProps = () => { h.cancel(true); propsDialog(h, () => { refresh(); draw(true); input.focus(); }); };
function missingFonts(doc: Doc): string { const l = lostFonts(doc); if (l.length) log(tr`Thiếu phông: ${l.map(u => u.name).join(', ')}. Gõ FONTS để thêm hoặc thay phông.`, true); return l.filter(u => !swapped(u)).slice(0, 12).map(fontLine).join('\n'); }
async function open() {
  let list;
  try { list = await pickFiles(); } catch (e) { log(tr`Không mở được file: ${errText(e)}`, true); return; }
  await openList(list);
}
async function openList(list: Picked[]) {
  const notes: string[] = []; fontGap = propGap = false; onlyFonts = true;
  for (const f of list) {
    stash();
    const same = f.path && tabs.find(t => [t.file.src, t.file.target?.path].some(p => p?.toLowerCase() === f.path!.toLowerCase()));
    if (same) { showTab(same); log(tr`${f.name} đang mở sẵn.`); continue; }
    try { const n = await openFile(f); if (n) notes.push(list.length > 1 ? `${f.name}\n${n}` : n); }
    catch (e) { caught('open', e); log(tr`Không mở được ${f.name}: ${errText(e)}`, true); wait(null); if (!f.dwg && (await ask(tr`Không mở được ${f.name}`, tr`${errText(e)}\n\nThử cứu phần còn đọc được? File gốc không bị thay đổi.`, [['', tr('Để sau')], ['yes', tr('Cứu file')]])) === 'yes') await recover(f); }
  }
  if (notes.length) {
    const title = onlyFonts ? (fontGap && propGap ? tr('Thiếu phông chữ và thuộc tính') : propGap ? tr('Thiếu thuộc tính bản vẽ') : tr('Thiếu phông chữ')) : tr('Một số nội dung không giữ nguyên'), body = [...notes, ...(file.target || onlyFonts ? [] : [tr('Khi lưu, bạn sẽ được hỏi nơi lưu mới để bản gốc không bị ghi đè.')])].join('\n\n');
    const go = await ask(title, body, [...(fontGap ? [['fonts', tr('Quản lý phông...')] as [string, string]] : []), ...(propGap ? [['props', tr('Thuộc tính bản vẽ...')] as [string, string]] : []), ['ok', tr('Đã hiểu')]]);
    if (go === 'fonts') { openFonts(); return; } if (go === 'props') { openProps(); return; }
  }
  input.focus();
}
/** Đọc một file cùng bản vẽ tham chiếu và ảnh của nó, chưa đưa vào thẻ nào. */
async function readFile(f: Picked) {
  const { data, by } = await f.read(); await wait(tr`Đang dựng bản vẽ ${f.name}...`);
  const text = decodeDxf(data); await fontsFor(text, f.path ?? ''); const r = readDxf(text); let refs: RefReport | null = null, lost: ImgDef[] = [];
  if (refsOf(r.doc).length || r.doc.images().length) { r.doc.loading = true; try { refs = await loadRefs(r.doc, f.path ?? '', refIO()); lost = await findImages(r.doc, f.path ?? '', refIO()); } finally { r.doc.settle(); } }
  return { ...r, data, by, refs, lost };
}
/** Đọc file vào một thẻ; trả về phần nội dung không giữ nguyên được. */
async function openFile(f: Picked): Promise<string> {
    try {
      await wait(f.dwg ? tr`Đang đọc ${f.name}. Bản vẽ lớn có thể mất hơn 10 giây...` : tr`Đang mở ${f.name}...`);
      const r = await readFile(f), { data, by, refs, lost } = r;
      const bin = isBinary(data), lossy = Object.keys(r.skipped).length > 0 || Object.keys(r.converted).length > 0;
      // DWG, hoặc file có phần không giữ được: lần lưu đầu phải chọn nơi lưu để không ghi đè bản gốc
      const lostNow = [...Object.entries(r.skipped).map(([k, n]) => `${k}: ${n}`), ...Object.entries(r.converted).map(([k, n]) => `${k}: ${n}`)];
      load(r.doc, { name: f.name, src: f.path, ...(lossy && f.path && { orig: { path: f.path, lost: [...lostNow.slice(0, 15), ...(lostNow.length > 15 ? ['...'] : [])].join('\n') } }), ...(lossy || bin || by ? { suggest: f.name.replace(/(\.\w+)$/, ' - HeronCAD$1') } : { target: { path: f.path, handle: f.handle } }) });
      log(tr`Đã mở ${f.name}: ${r.doc.every().length} đối tượng.${bin ? tr(' Đây là DXF nhị phân; khi lưu, HeronCAD sẽ hỏi nơi lưu mới để giữ nguyên bản gốc.') : ''}`);
      for (const b of r.doc.blocks) { const why = b.dyn && !b.of && whyDyn(b); if (why) log(why); }
      if (refs) tellRefs(refs); tellImages(lost); const fonts = missingFonts(r.doc), gaps = missingProps(r.doc); if (fonts) fontGap = true; if (lossy || refs?.fails.length || lost.length) onlyFonts = false;
      if (by) log(tr`Đọc DWG nhờ ${by}. Lần lưu đầu, HeronCAD sẽ hỏi nơi lưu để giữ nguyên file gốc.`);
      return [Object.keys(r.skipped).length ? tr`Bỏ qua:\n${count(r.skipped)}` : '', Object.keys(r.converted).length ? tr`Chuyển đổi:\n${count(r.converted)}` : '', refs?.fails.length ? tr`Không nạp được bản vẽ tham chiếu:\n${failed(refs).join('\n')}` : '', lost.length ? tr`Không tìm thấy ảnh:\n${lostImages(lost).join('\n')}` : '', fonts && tr`Thiếu phông chữ:\n${fonts}`, gaps && tr`Trường dùng thuộc tính bản vẽ chưa có:\n${gaps}`].filter(Boolean).join('\n');
    } finally { wait(null); }
}
/** Mở các file nhấp đúp ngoài Windows, lần lượt; đang có hộp thoại thì chờ đóng. */
let taking = false, moreArgs = false;
async function takeArgs() {
  moreArgs = true; if (taking) return; taking = true;
  try {
    while (moreArgs) {
      moreArgs = false; const l = await argFiles(); if (!l.length) continue;
      const shut = () => !document.querySelector('dialog[open]'); if (!shut()) { log(tr`Đóng hộp thoại đang mở để HeronCAD mở ${l.map(f => f.name).join(', ')}.`, true); while (!shut()) await new Promise(r => setTimeout(r, 250)); }
      await openList(l);
    }
  } catch (e) { caught('open', e); log(tr`Không mở được file: ${errText(e)}`, true); } finally { taking = false; }
}
const REOPEN = 'vicad.reopen';
/** Nạp lại cửa sổ để đổi ngôn ngữ rồi mở lại các file. Còn bản vẽ chưa lưu thì để tới lần mở HeronCAD sau. */
async function relaunch() {
  stash();
  const files = tabs.map(t => t.file.src ?? t.file.target?.path), blank = (t: Tab, i: number) => !files[i] && !t.doc.list().length;
  if (tabs.some((t, i) => tabDirty(t) || t.active || t.host || (!files[i] && !blank(t, i)))) { await ask('Language / Ngôn ngữ', tr('Còn bản vẽ chưa lưu hoặc lệnh đang dở. Ngôn ngữ mới sẽ dùng từ lần mở HeronCAD sau.'), [['ok', tr('Đã hiểu')]]); return; }
  if ((await ask('Language / Ngôn ngữ', tr('Nạp lại cửa sổ để đổi ngôn ngữ? Các bản vẽ đang mở sẽ được mở lại.'), [['', tr('Để sau')], ['yes', tr('Nạp lại')]])) !== 'yes') return;
  sessionStorage.setItem(REOPEN, JSON.stringify(files.filter(Boolean)));
  if (autosave) autosave.reload(); else location.reload();
}
async function reopen() {
  let l: string[] = [];
  try { l = JSON.parse(sessionStorage.getItem(REOPEN) ?? '[]'); sessionStorage.removeItem(REOPEN); } catch { /* không có gì để mở lại */ }
  if (hasDesktop) for (const p of l) { const name = p.split(/[\\/]/).at(-1)!; try { await openFile({ name, path: p, dwg: isDwg(name), read: () => readPath(p) }); } catch (e) { caught('open', e); log(tr`Không mở được ${name}: ${errText(e)}`, true); } }
}
const samePath = (a: string, b: string) => { const k = (s: string) => s.replace(/\//g, '\\').toLowerCase(); return k(a) === k(b); };
/** Ghi một bản vẽ ra DXF hoặc DWG, hiện thông báo chờ khi phải đổi định dạng. */
async function write(doc: Doc, name: string, target?: Target, keep = cfg.backup, sure?: (path: string) => Promise<boolean>) {
  stash(); const t = tabs.find(t => t.doc === doc && !t.host), m = t && (t.view.tab ? t.view.tabs.get(0) : t.view);
  const W = stage.clientWidth, H = stage.clientHeight; if (m && !doc.tiles && W > 1 && H > 1) doc.eye = camOf(m, W, H);
  try { return await saveFile(p => { doc.path = p; updateFields(doc, true); return writeDxf(doc); }, name, { target, backup: keep, ver: cfg.dwgVer, count: countDxf(doc), converting: n => wait(tr`Đang ghi ${n}...`), sure }); }
  finally { wait(null); }
}
async function save(as = false): Promise<boolean> {
  if (host?.ref) { // file chỉ được ghi khi khối đã lưu hoặc bỏ xong, không bao giờ ghi bản nửa chừng
    if (h.doc.dirty) { const a = await ask(tr('Đang sửa khối tại chỗ'), tr`Khối "${host.name}" đã sửa nhưng chưa lưu lại. Lưu file thì làm gì với phần đang sửa?`, [['cancel', tr('Quay lại')], ['no', tr('Bỏ thay đổi')], ['yes', tr('Lưu khối')]]); if (a !== 'no' && !(a === 'yes' && storeBlock())) return false; }
    if (host) leaveBlock();
  }
  if (host) { if (as) { busy(); return false; } return storeBlock(); }
  try {
    const doc = h.doc, tab = cur, orig = file.orig, sure = async (p: string) => !orig || !samePath(p, orig.path) || (await ask(tr('Ghi đè bản gốc?'), tr`${baseOf(p)} có phần HeronCAD không giữ được. Ghi đè sẽ mất hẳn:\n${orig.lost}`, [['over', tr('Vẫn ghi đè')], ['', tr('Chọn tên khác')]])) === 'over';
    const r = await write(doc, file.suggest ?? file.name, as ? undefined : file.target, undefined, sure);
    if (!r) return false;
    doc.markSaved(); autoClean(tab); tab.file = { name: r.name, target: r, ...(orig && !samePath(r.path ?? '', orig.path) && { orig }) }; if (tab === cur) file = tab.file;
    log(tr`Đã lưu ${r.name}${r.by ? tr` (DWG ${cfg.dwgVer}, nhờ ${r.by})` : ''}.`); refresh();
    return true;
  } catch (e) { caught('save', e); log(tr`Không lưu được file: ${errText(e)}`, true); return false; }
}
// ---------- Tự lưu ----------
function autoClean({ id, auto }: Tab) { auto.at = Date.now(); auto.ver = -1; if (auto.has) { auto.has = false; autosave?.autoClear(id).catch(() => {}); } }
async function autoStep(t: Tab, force = false) {
  const main = t.host?.doc ?? t.doc, v = main.version + t.doc.version * 1e6, a = t.auto;
  if (!tabDirty(t)) { autoClean(t); return; }
  if (!autosave || !cfg.saveMin || v === a.ver || (!force && Date.now() - a.at < cfg.saveMin * 60000)) return;
  a.at = Date.now(); a.ver = v;
  try {
    let d = main;
    if (t.host?.ref) { d = main.fork(); t.host.ref.save(d, true); }
    else if (t.host) { d = main.fork(); saveBlock(d, t.doc, t.host.name, true); } // kèm phần khối đang sửa dở
    const text = writeDxf(d); a.has = true; await autosave.autoWrite({ tab: t.id, name: t.file.name, text, path: hostOf(main) || undefined });
  } catch (e) { caught('autosave', e); h.log(tr`Không tự lưu được ${t.file.name}: ${errText(e)}`, true); }
}
setInterval(async () => { stash(); for (const t of [...tabs]) await autoStep(t); }, 10000);
async function rescue() {
  const seen: string[] = [];
  for (;;) {
    const r = await autosave?.autoFind(seen).catch(() => null);
    if (!r) return;
    seen.push(r.id);
    const a = await ask(tr('Khôi phục bản vẽ?'), tr`Lần trước HeronCAD bị tắt khi "${r.name}" chưa được lưu.\nBản tự lưu lúc ${new Date(r.time).toLocaleString(locale)}.`, [['drop', tr('Xóa bản này')], ['later', tr('Để sau')], ['yes', tr('Khôi phục')]]);
    if (a === 'drop') await autosave!.autoDrop(r.id);
    if (a !== 'yes') continue;
    try {
      const d = readDxf(r.text).doc; if (r.path && (refsOf(d).length || d.images().length)) { d.loading = true; try { tellRefs(await loadRefs(d, r.path, refIO())); tellImages(await findImages(d, r.path, refIO())); } finally { wait(null); d.settle(); } } d.markUnsaved();
      load(d, { name: r.name.replace(/( \((?:khôi phục|recovered)\))?(\.\w+)$/i, tr(' (khôi phục)$2')) });
      stash(); const t = cur; await autoStep(t, true); if (t.auto.has) await autosave!.autoDrop(r.id);
      log(tr`Đã khôi phục ${r.name}. Hãy lưu lại.`); refresh();
    } catch (e) { caught('recover', e); log(tr`Không đọc được bản tự lưu: ${errText(e)}`, true); }
  }
}
async function wblock() {
  const es = [...h.sel].map(i => h.doc.get(i)!).filter(Boolean);
  if (!es.length) { log(tr('Hãy chọn đối tượng trước rồi gõ W.'), true); return; }
  const d = extract(h.doc, es);
  try { const r = await write(d, tr`Chi tiết.${hasDesktop ? cfg.saveAs : 'dxf'}`); if (r) log(tr`Đã ghi ${es.length} đối tượng ra ${r.name}.`); } catch (e) { log(tr`Không ghi được file: ${errText(e)}`, true); }
}
/** Lưu mọi bản vẽ có thay đổi rồi đóng cửa sổ; dừng lại nếu có bản không lưu được hoặc người dùng hủy. */
let closing = false;
onSaveAll(async () => {
  if (closing) return;
  closing = true;
  try {
    stash();
    for (const t of tabs.filter(tabDirty)) {
      showTab(t); h.cancel(true);
      if (host) { if (h.doc.dirty && !storeBlock()) return; leaveBlock(); }
      if (h.doc.dirty && !(await save())) return;
    }
    for (const t of tabs.filter(t => t.host)) { showTab(t); if (host) leaveBlock(); } // khối đang mở mà chưa sửa gì: đã hỏi rồi, không hỏi lần nữa
    window.close();
  } finally { closing = false; }
});
/** Chặn đóng khi còn thay đổi hoặc đang sửa khối ở bất kỳ thẻ nào. Tiến trình chính nhận trạng thái trước rồi mới hỏi. */
window.addEventListener('beforeunload', e => { stash(); const dirty = tabs.some(tabDirty), blocks = [...new Set(tabs.flatMap(t => (t.host ? [t.host.name] : [])))]; if (!dirty && !blocks.length) return; autosave?.closeState({ dirty, blocks }); e.preventDefault(); });

/** Đưa đối tượng vào bộ nhớ tạm của cửa sổ này và của Windows. */
function toClip(es: Entity[], base: Pt) {
  const doc = h.doc, key = crypto.randomUUID();
  clip = { key, clip: makeClip(doc, es, base) };
  clipOut(() => pack(doc, es, base, key)).catch(e => h.log(tr`Không chép được sang cửa sổ khác: ${(e as Error).message}`, true));
  h.log(tr`Đã sao chép ${es.length} đối tượng.`);
}
function copy() {
  const es = [...h.sel].sort((a, b) => a - b).map(i => h.doc.get(i)!), b = boundsOf(es as Shape[]);
  if (!b) { h.log(tr('Chưa chọn đối tượng nào.'), true); return; }
  toClip(es, pt(b.x0, b.y0));
}
async function paste(mode: PasteMode, name: string) {
  const raw = await clipIn().catch(() => null);
  if (raw && !(clip && raw.startsWith(`{"key":"${clip.key}"`))) { // cửa sổ khác vừa sao chép
    const got = unpack(raw), d = got?.clip.from; if (got && d && (refsOf(d).length || d.images().length)) { try { await loadRefs(d, '', refIO()); await findImages(d, '', refIO()); got.clip.es = d.list(); } catch (e) { log(errText(e), true); } finally { wait(null); } }
    clip = got ?? clip;
  }
  if (!clip) { h.log(tr('Bộ nhớ tạm trống.'), true); return; }
  h.cancel(true); h.exec(h.find(name)!, pasteCmd(h, clip.clip, mode));
}

// ---------- Sửa khối tại chỗ ----------
const bar = el('div', { id: 'block-bar', hidden: true });
stage.append(bar);
/** from: lần chèn vừa được chọn để sửa; không có khi mở theo tên. */
function editBlock(def: BlockDef, from?: number) {
  setHost({ doc: h.doc, name: def.name, view: view.save(), ...(from !== undefined && inPlace(h.doc, h.doc.get(from)) && { from }) }); view.blank();
  h.doc = openBlock(h.doc, def); h.sel.clear();
  blockBar(); extents(); refresh();
}
/** Đang sửa trong khung riêng: mở tiếp một khối khác, thường là khối con. Khối đang sửa được lưu hoặc bỏ trước. */
async function editInner(name: string) {
  if (!host || host.ref) return;
  if (!(await settleBlock()) || !host) return;
  const o: Host = host, d = o.doc.block(name); if (!d) { h.log(tr`Không có khối "${name}".`, true); return; }
  const way = [...(o.up ?? []), { name: o.name, view: view.save(), from: o.from }];
  h.cancel(true); setHost({ doc: o.doc, name: d.name, view: o.view, up: way }); view.blank(); h.doc = openBlock(o.doc, d); h.sel.clear(); blockBar(); extents(); refresh(); input.focus();
}
/** Đóng khối đang sửa: về khối ngoài đã đi qua, không có thì về bản vẽ. */
function stepOut() {
  const o = host!, up = o.up?.at(-1), d = up && o.doc.block(up.name); if (!up || !d) { leaveBlock(); return; }
  h.cancel(true); setHost({ doc: o.doc, name: d.name, view: o.view, up: o.up!.slice(0, -1), ...(up.from !== undefined && { from: up.from }) }); view.blank(); h.doc = openBlock(o.doc, d); h.sel.clear(); view.restore(up.view);
  blockBar(); refresh(); draw(true); input.focus(); log(tr`Trở lại khối "${d.name}".`);
}
/** Sửa ngay tại chỗ: khung nhìn đứng yên, bản vẽ chính mờ đi bên dưới. */
function editInPlace(ref: RefEdit) {
  h.cancel(true); setHost({ doc: h.doc, name: ref.def.name, view: view.save(), ref }); view.blank(); h.doc = ref.doc; h.sel.clear();
  blockBar(); refresh(); draw(true); input.focus(); log(tr`Đang sửa khối "${ref.def.name}" tại chỗ. Muốn đưa đối tượng bên ngoài vào khối: bấm chọn nó rồi bấm Thêm vào khối (REFSET). REFCLOSE để lưu hoặc bỏ.`);
}
/** Đang sửa trong khung riêng: chuyển sang sửa tại đúng lần chèn đã mở nó. */
async function toPlace() {
  const id = host?.from; if (id === undefined || !(await closeBlock())) return;
  const e = h.doc.get(id); if (!inPlace(h.doc, e)) return;
  try { editInPlace(new RefEdit(h.doc, [e])); } catch (x) { h.log(errText(x), true); }
}
/** Đưa đối tượng bên ngoài vào khối: phần đã chọn sẵn, chưa chọn thì hỏi. */
function addFar() { h.cancel(true); h.exec(h.find('REFSET')!, refsetCmd(h, 'A')); refresh(); input.focus(); }
/** Xong phần sửa tại chỗ. */
async function closeRef(save: boolean) {
  if (!host?.ref) return;
  if (save) { if (storeBlock()) leaveBlock(); return; }
  if (h.doc.dirty && (await ask(tr('Bỏ thay đổi của khối?'), tr`Mọi thay đổi vừa làm trong khối "${host.name}" sẽ mất.`, [['', tr('Quay lại')], ['yes', tr('Bỏ thay đổi')]])) !== 'yes') return;
  if (host) leaveBlock();
}
function blockBar() {
  bar.hidden = !host;
  if (!host) return;
  const n = host.doc.blockCount(host.name);
  if (host.ref) { bar.replaceChildren(el('span', {}, tr('Sửa tại chỗ khối '), el('b', {}, host.name), n > 1 ? tr` (${n} chỗ đã chèn cùng đổi)` : ''), el('button', { id: 'far-add', title: tr('Đưa đối tượng bên ngoài vào khối (REFSET)'), onclick: addFar }, tr('Thêm vào khối')), el('button', { title: tr('Trả đối tượng của khối ra bản vẽ (REFSET)'), onclick: () => { h.cancel(true); h.exec(h.find('REFSET')!, refsetCmd(h, 'R')); refresh(); input.focus(); } }, tr('Bớt ra')), el('button', { onclick: () => void closeRef(false) }, tr('Bỏ thay đổi')), el('button', { className: 'main', onclick: () => void closeRef(true) }, tr('Lưu khối'))); return; }
  bar.replaceChildren(el('span', {}, tr('Đang sửa khối '), ...(host.up ?? []).map(u => `${u.name} › `), el('b', {}, host.name), n ? tr` (${n} chỗ đã chèn)` : ''), ...(host.from !== undefined ? [el('button', { title: tr('Sửa ngay trên bản vẽ, thấy và thêm được đối tượng bên ngoài khối (REFEDIT)'), onclick: () => void toPlace() }, tr('Sửa tại chỗ'))] : []), el('button', { onclick: () => h.start('BCLOSE') }, tr('Đóng')), el('button', { className: 'main', onclick: () => { h.cancel(true); if (storeBlock()) stepOut(); } }, tr('Lưu và đóng')));
}
function storeBlock(): boolean {
  h.cancel(true);
  host!.doc.behind = 0; let why: string | null; try { why = host!.ref ? host!.ref.save() : saveBlock(host!.doc, h.doc, host!.name); } catch (e) { why = errText(e); console.error(e); caught('block', e); }
  if (why) { h.log(why, true); return false; }
  h.doc.markSaved(); h.log(tr`Đã cập nhật khối "${host!.name}".`); if (host!.doc.behind) h.log(tr`${host!.doc.behind} chỗ đã chèn chưa theo hết phần vừa sửa: khối có tham số HeronCAD chưa tính lại được, nên hình ở đó giữ như cũ.`, true); if (h.doc.groups.length) h.log(tr`${h.doc.groups.length} nhóm (GROUP) tạo trong lúc sửa không giữ được trong khối; các đối tượng vẫn còn.`); refresh();
  return true;
}
function leaveBlock() {
  const now = host!.ref && !host!.doc.vp ? { ...host!.view, ...view.spot.map, x: view.save().x, y: view.save().y, past: view.save().past } : host!.view; // sửa tại chỗ thì giữ chỗ đang xem
  h.cancel(true); h.doc = host!.doc; h.sel.clear(); view.restore(now); setHost(null); bar.hidden = true; refresh(); draw(true); input.focus();
}
/** Khối đang sửa còn thay đổi thì hỏi lưu hay bỏ; false là ở lại. */
async function settleBlock(): Promise<boolean> {
  if (host && h.doc.dirty) {
    const a = await ask(tr('Lưu thay đổi của khối?'), tr`Khối "${host.name}" đã được sửa.`, [['cancel', tr('Quay lại')], ['no', tr('Bỏ thay đổi')], ['yes', tr('Lưu')]]);
    if (a !== 'no' && !(a === 'yes' && storeBlock())) return false;
  }
  return true;
}
/** out: về thẳng bản vẽ, không dừng ở khối ngoài. */
async function closeBlock(out = true): Promise<boolean> {
  if (!host) { h.log(tr('Không có khối nào đang sửa.'), true); return false; }
  if (!(await settleBlock())) return false;
  if (host) { if (out) leaveBlock(); else stepOut(); } return true;
}
/** Chọn khung chữ nhật trên bản vẽ cho một lệnh rồi mở lại hộp thoại của nó. */
function pickArea(cmd: string, set: (b: Box) => void, again: () => void) {
  h.cancel(true);
  h.exec(h.find(cmd)!, (function* () {
    try {
      const a = yield { kind: 'point' as const, msg: tr('Góc thứ nhất của vùng in') }; if (!a || !('pt' in a)) return;
      const b = yield { kind: 'point' as const, msg: tr('Góc đối diện'), box: a.pt }; if (b && 'pt' in b && a.pt.x !== b.pt.x && a.pt.y !== b.pt.y) set(boxOf([a.pt, b.pt]));
    } finally { setTimeout(again); }
  })());
}
function imageCmd(kind: ImgKind) { updateFields(h.doc, true); imageDialog(h.doc, kind, view.box, view.theme.bg, file.name, () => pickArea(kind === 'png' ? 'PNGOUT' : 'JPGOUT', setImageWindow, () => imageCmd(kind)), h.log); }
/** Bản vẽ đang mở và file thêm vào đều in từ bản chụp riêng, không đổi gì trong cửa sổ đang vẽ. */
function publishCmd(multi = false) {
  if (busy()) return; if (!hasDesktop) { log(tr('In hàng loạt chỉ có ở bản cài trên máy.'), true); return; } const keep = multi && !h.active ? [...h.sel] : []; h.cancel(true); for (const i of keep) h.sel.add(i); stash();
  const lackOf = (d: Doc) => [...refsOf(d).filter(b => b.xref!.state === 'missing' || b.xref!.state === 'bad').map(b => b.xref!.path), ...d.images(true).filter(i => i.state === 'missing' || i.state === 'bad').map(i => i.path)];
  const snap = (doc: Doc, name: string, path?: string): Source => { const d = doc.fork(); updateFields(d, true); return { name, doc: d, path, lack: lackOf(d) }; };
  if (multi) {
    h.exec(h.find('MULTIPLOT')!, cSheets(h, f => { const s = snap(h.doc, file.name, file.target?.path ?? file.src); s.sheets = f.sheets; setTimeout(() => publishDialog([s], null, log, () => input.focus())); })); return;
  }
  publishDialog([cur, ...tabs.filter(t => t !== cur)].filter(t => t.doc.every().length).map(t => snap(t.doc, t.file.name, t.file.target?.path ?? t.file.src)), async have => {
    let l: Picked[] = []; try { l = await pickFiles(); } catch (e) { log(errText(e), true); } const out: Source[] = [], bad: string[] = [];
    for (const f of l) {
      if (f.path && have.includes(f.path.toLowerCase())) continue;
      try { await wait(tr`Đang đọc ${f.name}...`); const r = await readFile(f); r.doc.path = f.path ?? f.name; const s = snap(r.doc, f.name, f.path); s.lack.push(...Object.keys(r.skipped).map(k => tr`bỏ qua ${k}`)); out.push(s); } catch (e) { bad.push(`${f.name}: ${errText(e)}`); }
    }
    wait(null); if (bad.length) await ask(tr('Có file không đọc được'), bad.join('\n'), [['ok', tr('Đã hiểu')]]); return out;
  }, log, () => input.focus());
}
// ---------- File lệnh SCRIPT ----------
let scr: Scr | null = null, scrText: { name: string; text: string } | null = null, running = false, halt = false;
const scrStop = el('button', { type: 'button', onclick: () => { halt = true; } }, tr('Dừng (Esc)')), scrMsg = el('span', { role: 'status' }), scrBar = el('div', { id: 'scr', hidden: true }, scrMsg, scrStop); $('stage').append(scrBar);
// Trong lúc file lệnh chạy, chuột và phím không được chen vào; Esc để dừng. Hộp thoại do lệnh mở ra thì vẫn dùng bình thường
for (const t of ['keydown', 'keypress', 'beforeinput', 'pointerdown', 'mousedown', 'click', 'dblclick', 'contextmenu', 'drop'] as const) window.addEventListener(t, e => { if (!running || document.querySelector('dialog[open]')) return; if (t === 'keydown' && (e as KeyboardEvent).key === 'Escape') halt = true; if (scrBar.contains(e.target as Node)) return; e.preventDefault(); e.stopImmediatePropagation(); }, true);
const nap = (ms: number) => new Promise(r => setTimeout(r, ms));
function scriptCmd() {
  if (running) return; const i = el('input', { type: 'file', accept: '.scr' });
  i.onchange = async () => { const f = i.files?.[0]; if (!f) return; try { scrText = { name: f.name, text: decodeScr(await f.arrayBuffer(), nextLang() === 'vi' ? 'windows-1258' : 'windows-1252') }; await runScr(new Scr(h, scrText.text, f.name, MINE)); } catch (e) { h.log(tr`Không đọc được ${f.name}: ${errText(e)}`, true); } }; i.click();
}
async function runScr(s: Scr) {
  if (running) return; h.cancel(true); running = true; halt = false; scr = s; h.onChange = () => {}; s.begin(); const t0 = performance.now(); let why: string | null = null, last = performance.now(), n = 0;
  const show = () => { scrMsg.textContent = tr`${s.name}: dòng ${s.line}/${s.total} ${h.active?.cmd.name ?? s.word}`; scrBar.hidden = false; draw(true); };
  try {
    show();
    for (;;) {
      if (halt) { why = tr('đã dừng theo yêu cầu'); break; }
      const r = s.step(); n++; if (r.at === 'end') break; if (r.at === 'stop') { why = r.why; break; }
      if (r.at === 'delay') { show(); for (const end = performance.now() + r.ms; !halt && performance.now() < end; ) await nap(Math.min(50, end - performance.now())); last = performance.now(); }
      else if (r.at === 'act') {
        show(); if (r.ask && (await ask(tr('File lệnh muốn dùng file'), tr`Dòng ${s.line} của ${s.name} chạy lệnh ${r.cmd.name} (${r.cmd.label}), lệnh này đọc hoặc ghi file. Chỉ đồng ý nếu bạn biết file lệnh này làm gì.`, [['', tr('Dừng file lệnh')], ['yes', tr('Cho chạy lệnh này')]])) !== 'yes') { why = tr`không được phép chạy ${r.cmd.name}`; break; }
        await r.go(); do await nap(20); while (document.querySelector('dialog[open]')); last = performance.now();
      } else if (r.at === 'again' || performance.now() - last > 60) { show(); await nap(0); last = performance.now(); }
    }
  } catch (e) { why = errText(e); console.error(e); caught('block', e); }
  finally {
    if (!why && h.active) h.log(tr`Hết file lệnh khi lệnh ${h.active.cmd.name} còn đang hỏi, nên lệnh được kết thúc.`);
    s.finish(); running = false; scrBar.hidden = true; h.onChange = refresh; h.lastCmd = 'SCRIPT';
  }
  if (why) h.log(tr`${s.name} dừng ở dòng ${s.line} ("${s.word}"): ${why}.${s.left ? tr(' RESUME để chạy tiếp từ sau chỗ này.') : ''}`.replace(/\.\./g, '.'), true);
  else { h.log(tr`Đã chạy xong ${s.name}: ${s.total} dòng, ${((performance.now() - t0) / 1000).toFixed(1)} giây. Ctrl+Z hoàn tác cả lượt.`); scr = null; }
  refresh(); draw(true); input.focus();
}
function resumeCmd() { if (!scr?.left) h.log(tr('Không có file lệnh nào đang dừng.'), true); else if (!scr.here) h.log(tr('Hãy mở lại bản vẽ mà file lệnh đang chạy dở.'), true); else void runScr(scr); }
function rscriptCmd() { if (!scrText) h.log(tr('Chưa chạy file lệnh nào.'), true); else void runScr(new Scr(h, scrText.text, scrText.name, MINE)); }
// ---------- Chi tiết theo tham số ----------
/** Đang chọn chi tiết đã đặt thì sửa chúng, không thì đặt chi tiết mới. */
function partsCmd() {
  if (busy()) return; const doc = h.doc, es = [...h.sel].flatMap(i => { const e = doc.get(i); return partOf(e) ? [e!] : []; }), ids = es.map(e => e.id); h.cancel(true);
  partDialog(es.length ? partOf(es[0]) : null, es.length, p => { if (h.doc !== doc) return; if (ids.length) { const n = changeParts(doc, ids, p); h.log(tr`Đã đổi ${n} chi tiết thành ${partSize(p)}.`); } else { h.sel.clear(); h.exec(h.find('INSERT')!, partCmd(h, p)); } h.prune(); refresh(); draw(true); }, () => input.focus());
}
// ---------- Trích số liệu ----------
const dataDoc = (d: Doc) => { updateFields(d, true); return d; };
async function dataFiles(l: Picked[], bad: string[]): Promise<DataFile[]> {
  const out: DataFile[] = [];
  for (const f of l) try { await wait(tr`Đang đọc ${f.name}...`); const r = await readFile(f); r.doc.path = f.path ?? f.name; out.push({ name: f.name, path: f.path, doc: dataDoc(r.doc) }); for (const x of r.refs?.fails ?? []) bad.push(`${f.name}: ${x.name} (${x.why ?? STATE[x.state]})`); } catch (e) { bad.push(`${f.name}: ${errText(e)}`); }
  wait(null); return out;
}
/** Đọc lại các file ghi trong bảng; hỏi người dùng trước khi vào thư mục lạ. */
async function dataLoad(paths: string[], bad: string[]) {
  if (!hasDesktop) { bad.push(tr('Chỉ bản cài trên máy mới đọc được file tham chiếu.')); return []; }
  const at = await refFind(hostOf(h.doc), paths, 'dwg', true); paths.forEach((p, i) => { if (!at[i]) bad.push(`${p}: ${STATE.missing}`); });
  return dataFiles(at.flatMap(p => (p ? [{ name: baseOf(p), path: p, dwg: !isDxf(p), read: async () => ({ data: await refRead(p) }) }] : [])), bad);
}
const tellBad = async (bad: string[]) => { if (bad.length) await ask(tr('Có file không đọc được'), bad.join('\n'), [['ok', tr('Đã hiểu')]]); };
async function dataCmd() {
  if (busy()) return; const doc = h.doc, es = [...h.sel].flatMap(i => doc.get(i) ?? []), tabsIn = extracts(es), had = tabsIn.length === 1 ? tabsIn[0] : undefined; h.cancel(true); updateFields(doc, true);
  await dataDialog(doc, file.name, had ? es.filter(e => e.id !== had.e.id) : es, {
    pick: async have => { let l: Picked[] = []; const bad: string[] = []; try { l = await pickFiles(); } catch (e) { bad.push(errText(e)); } const out = await dataFiles(l.filter(f => !f.path || !have.includes(f.path.toLowerCase())), bad); await tellBad(bad); return out; },
    load: async p => { const bad: string[] = [], out = await dataLoad(p, bad); await tellBad(bad); return out; },
    place: (g, s) => {
      if (h.doc !== doc) return; const t = extractTab(g, s, h.mem.textH, doc.textStyle, had?.e.def.tab); h.sel.clear();
      if (had && doc.get(had.e.id)) { doc.run(() => doc.replace(had.e.id, withTab(had.e, t))); log(tr`Đã cập nhật bảng ${g.rows.length} hàng, ${g.cols.length} cột.`); h.prune(); refresh(); draw(true); return; }
      h.exec(h.find('TABLE')!, tableCmd(h, t)); refresh();
    }, log, done: () => input.focus(),
  }, had?.s);
}
/** Tính lại mọi bảng trích số liệu, hoặc chỉ những bảng đang chọn. */
async function dataUpdate() {
  if (busy()) return; const doc = h.doc, l = toRefresh(doc.every(), h.sel).filter(x => doc.isEditable(x.e)); h.cancel(true);
  if (!l.length) { log(tr('Không có bảng trích số liệu nào để cập nhật.'), true); return; } updateFields(doc, true);
  const bad: string[] = [], out: [number, TableTab][] = []; let sel = 0;
  for (const { e, s } of l) {
    if (s.src === 'sel') { sel++; continue; } let objs;
    try {
      if (s.src === 'files') { const lost: string[] = [], f = await dataLoad(s.files!, lost); if (lost.length) { bad.push(...lost); continue; } objs = f.flatMap(f => collect(f.doc, s, f.name, undefined, doc.units)); } else objs = collect(doc, s, file.name, s.space === 'here' ? doc.list(e.sp ?? 0) : undefined); // trang đang mở: trang có bảng
      out.push([e.id, extractTab(tabulate(objs, s), s, 0, undefined, e.def.tab)]);
    } catch (x) { bad.push(errText(x)); }
  }
  if (h.doc !== doc) return; let n = 0; doc.run(() => { for (const [id, t] of out) { const e = doc.get(id); if (isTab(e)) { doc.replace(id, withTab(e, t)); n++; } } });
  h.prune(); refresh(); draw(true); if (n) log(tr`Đã cập nhật ${n} bảng trích số liệu.`); if (sel) log(tr`${sel} bảng lấy từ phần chọn: hãy chọn lại các đối tượng cùng với bảng rồi gõ DATAEXTRACTION.`, true);
  if (bad.length) { bad.forEach(b => log(b, true)); await ask(tr('Bảng chưa được cập nhật'), bad.join('\n'), [['ok', tr('Đã hiểu')]]); }
}
function plotCmd() { if (host?.ref && busy()) return; updateFields(h.doc, true); plotDialog(h.doc, view.box, file.name, pickPlotWindow, h.log); }
function pickPlotWindow() { pickArea('PLOT', setPlotWindow, plotCmd); }
const act = (name: string, label: string, key: string, fn: () => void, aliases: string[] = [], group = tr('Tệp')): Command => ({ name, label, key, aliases, group, act: fn });
h.register(COMMANDS);
HOST.user = (window as { desktop?: { user?: string } }).desktop?.user ?? '';
h.register([
  act('NEW', tr('Bản vẽ mới'), 'Ctrl+N', newDoc, ['QNEW']),
  act('CLOSE', tr('Đóng bản vẽ'), 'Ctrl+F4', () => { closeTab(cur); }), act('CLOSEALL', tr('Đóng mọi bản vẽ'), '', () => { closeAll(); }),
  act('OPEN', tr('Mở DWG, DXF...'), 'Ctrl+O', open), act('SAVE', tr('Lưu'), 'Ctrl+S', () => save(), ['QSAVE']), act('SAVEAS', tr('Lưu thành...'), 'Ctrl+Shift+S', () => save(true)),
  act('PLOT', tr('In / xuất PDF...'), 'Ctrl+P', plotCmd, ['PRINT', 'PDF', 'EXPORTPDF']),
  act('PUBLISH', tr('In hàng loạt...'), '', () => publishCmd()), act('MULTIPLOT', tr('In nhiều khung...'), '', () => publishCmd(true), ['MPLOT']), act('PNGOUT', tr('Xuất PNG...'), '', () => imageCmd('png')), act('JPGOUT', tr('Xuất JPG...'), '', () => imageCmd('jpg')),
  act('PAGESETUP', tr('Thiết lập trang...'), '', () => { const l = h.doc.layout; if (l) pageSetup(h, l, () => { refresh(); extents(); }); else h.log(tr('Lệnh này dùng trong layout. Hãy bấm tab Layout1 ở dưới màn hình trước.'), true); }, ['PSETUP']),
  act('KHUNGTEN', tr('Khung tên...'), '', () => frameDialog(h, o => { h.sel.clear(); h.exec(h.find('KHUNGTEN')!, frameCmd(h, o)); refresh(); }), ['KT', 'TITLEBLOCK'], tr('Vẽ')),
  act('UNDO', tr('Hoàn tác'), 'Ctrl+Z', () => h.undo(), ['U'], tr('Sửa')), act('REDO', tr('Làm lại'), 'Ctrl+Y', () => h.redo(), [], tr('Sửa')),
  act('COPYCLIP', tr('Sao chép vào bộ nhớ tạm'), 'Ctrl+C', copy, [], tr('Sửa')),
  act('CUTCLIP', tr('Cắt vào bộ nhớ tạm'), 'Ctrl+X', () => { if (h.sel.size) { copy(); h.doc.remove(h.sel); h.prune(); } }, [], tr('Sửa')),
  act('PASTECLIP', tr('Dán'), 'Ctrl+V', () => paste('at', 'PASTECLIP'), [], tr('Sửa')),
  act('PASTEBLOCK', tr('Dán thành khối'), 'Ctrl+Shift+V', () => paste('block', 'PASTEBLOCK'), [], tr('Sửa')),
  act('PASTEORIG', tr('Dán đúng tọa độ cũ'), '', () => paste('orig', 'PASTEORIG'), [], tr('Sửa')),
  { name: 'COPYBASE', label: tr('Sao chép có điểm gốc'), key: 'Ctrl+Shift+C', aliases: [], group: tr('Sửa'), run: function* (r) {
    const p = yield* askPt(tr('Điểm gốc'));
    if (!isPt(p)) return;
    const es = yield* select(r);
    if (es.length) toClip(es, p);
  } },
  act('TABLE', tr('Bảng...'), '', () => tableDialog(h, (t, id, ops) => { h.sel.clear(); h.exec(h.find('TABLE')!, tableCmd(h, t, id, ops)); refresh(); }, tabSpot), ['TB', 'TABLEDIT'], tr('Vẽ')),
  act('DWGPROPS', tr('Thuộc tính bản vẽ...'), '', () => { if (!busy()) openProps(); }, [], tr('Tệp')),
  act('FONTS', tr('Quản lý phông chữ...'), '', () => { if (!busy()) openFonts(); }, ['FONTMAP', 'FONTALT'], tr('Vẽ')),
  act('STYLE', tr('Kiểu chữ...'), '', () => { if (!busy()) textStyleDialog(h, () => { refresh(); draw(true); }); }, ['ST', 'DDSTYLE'], tr('Vẽ')),
  act('DIMSTYLE', tr('Kiểu kích thước...'), '', () => { if (!busy()) dimStyleDialog(h, () => { refresh(); draw(true); }); }, ['D', 'DST', 'DDIM', 'DIMSTY'], tr('Kích thước')),
  act('TABLESTYLE', tr('Kiểu bảng...'), '', () => tableStyleDialog(h), ['TS'], tr('Vẽ')),
  act('FIELD', tr('Trường...'), '', () => { const e = h.sel.size === 1 ? h.doc.get([...h.sel][0]) : undefined, f = e?.type === 'text' ? fldOf(e) : e?.type === 'dim' ? fldOf(dimTxt(e)) : undefined, id = f && e!.id; fieldDialog(h, f ? { t: f.t } : {}, (t, v) => { h.sel.clear(); h.exec(h.find('FIELD')!, fieldCmd(h, t, v, id)); refresh(); }); }, [], tr('Vẽ')),
  act('TOLERANCE', tr('Dung sai hình học...'), '', () => tolDialog(h, (t, id) => { h.sel.clear(); h.exec(h.find('TOLERANCE')!, tolCmd(h, t, id)); refresh(); }), ['TOL'], tr('Kích thước')),
  act('QSELECT', tr('Lọc chọn...'), '', () => filterDialog(h, f => { h.sel = f; h.log(tr`Đang chọn ${f.size} đối tượng.`); refresh(); }), ['FI', 'FILTER'], tr('Công cụ')),
  { name: 'BEDIT', label: tr('Sửa khối'), aliases: ['BE'], group: tr('Vẽ'), run: function* (r) {
    if (host?.ref && busy()) return;
    const one = r.sel.size === 1 ? r.doc.get([...r.sel][0]) : undefined;
    let from = one?.type === 'insert' ? one.id : undefined, def = one?.type === 'insert' ? one.def : undefined;
    if (!def) {
      const a = yield { kind: 'pick', msg: tr('Chọn khối cần sửa'), opts: { N: tr('Gõ tên') } };
      if (!a) return;
      if ('id' in a) { const e = r.doc.get(a.id)!; if (e.type !== 'insert') { r.log(tr('Đối tượng không phải khối.'), true); return; } def = e.def; from = e.id; }
      else {
        const names = r.doc.blocks.filter(b => !generated(b) && !/^\*/.test(b.name)).map(b => b.name), t = yield { kind: 'text', msg: tr`Tên khối (${names.slice(0, 8).join(', ')}${names.length > 8 ? '...' : ''})` };
        if (!t || !('text' in t) || !t.text.trim()) return;
        def = r.doc.block(t.text.trim());
        const open = !def && host ? host.doc.block(t.text.trim()) : undefined; // khối đang sửa và các khối chứa nó không có trong bản vẽ tạm
        if (open) { r.log(open.name === host!.name ? tr`Khối "${open.name}" đang được sửa rồi.` : tr`Khối "${open.name}" chứa khối đang sửa. Đóng khối đang sửa (BC) rồi mới mở được.`, true); return; }
        if (!def) { r.log(tr`Không có khối "${t.text.trim()}".`, true); return; }
      }
    }
    if (def.xref) { r.log(tr('Đây là bản vẽ tham chiếu: mở file gốc để sửa rồi nạp lại (lệnh XREF).'), true); return; }
    if (def.tol) { r.log(tr('Khung dung sai được sửa bằng lệnh TOL: bấm đúp vào khung.'), true); return; }
    const d = def.of ?? def; setTimeout(() => (host ? void editInner(d.name) : editBlock(d, from)));
  } },
  { name: 'REFEDIT', label: tr('Sửa khối tại chỗ'), aliases: [], group: tr('Vẽ'), run: function* (r) { if (!busy()) yield* refeditCmd(r, s => setTimeout(() => editInPlace(s)), d => setTimeout(() => editBlock(d))); } },
  { name: 'REFSET', label: tr('Thêm, bớt đối tượng của khối đang sửa'), aliases: [], group: tr('Vẽ'), run: r => refsetCmd(r) },
  { name: 'REFCLOSE', label: tr('Lưu hoặc bỏ phần sửa tại chỗ'), aliases: [], group: tr('Vẽ'), run: r => refcloseCmd(r, save => setTimeout(() => void closeRef(save))) },
  act('ETRANSMIT', tr('Đóng gói bản vẽ...'), '', () => void transmit(), [], tr('Tệp')),
  act('RECOVER', tr('Cứu file hỏng...'), '', () => { if (!busy()) void recover(); }, [], tr('Tệp')),
  act('XREF', tr('Bản vẽ tham chiếu...'), '', () => { if (!busy()) openRefs(); }, ['XR', 'EXTERNALREFERENCES', 'ER', 'IMAGE', 'IM'], tr('Chèn')),
  act('IMAGEATTACH', tr('Gắn ảnh...'), '', () => void attachImage(), ['IAT'], tr('Chèn')),
  act('XATTACH', tr('Gắn bản vẽ tham chiếu...'), '', () => void attachRef(), ['XA'], tr('Chèn')),
  act('BCLOSE', tr('Đóng phần sửa khối'), '', () => void closeBlock(false), ['BC'], tr('Vẽ')),
  act('BSAVE', tr('Lưu khối đang sửa'), '', () => { if (host?.ref) void closeRef(true); else if (host) storeBlock(); else h.log(tr('Không có khối nào đang sửa.'), true); }, ['BS'], tr('Vẽ')),
  act('SELECTALL', tr('Chọn tất cả'), 'Ctrl+A', () => { h.doc.list().forEach(e => { if (h.doc.isEditable(e)) h.sel.add(e.id); }); }, [], tr('Sửa')),
  act('ZOOMEXTENTS', tr('Xem toàn bộ'), '', extents, ['ZE'], tr('Xem')),
  act('LANGUAGE', tr('Ngôn ngữ...'), '', () => openOptions(0), ['LANG'], tr('Xem')),
  act('THEME', tr('Sáng / tối'), '', () => { prefs.theme = prefs.theme === 'dark' ? 'light' : 'dark'; ui(); }, [], tr('Xem')),
  act('PANELS', tr('Bảng bên phải'), '', () => { setSide(!sideOn()); ui(); }, [], tr('Xem')),
  act('LAYER', tr('Quản lý layer'), '', () => layers.show(), ['LA', 'DDLMODES', 'LAYERPROPERTIES'], 'Layer'),
  act('LAYERSTATE', tr('Bộ thiết lập layer...'), '', () => openStates(), ['LAS', 'LMAN'], 'Layer'),
  act('PROPERTIES', tr('Bảng thuộc tính'), 'Ctrl+1', () => { setPane('inspector', true); ui(); }, ['PR', 'CH', 'MO', 'PROPS'], tr('Xem')),
  act('PROPERTIESCLOSE', tr('Đóng bảng thuộc tính'), '', () => { setPane('inspector', false); ui(); }, ['PRCLOSE'], tr('Xem')),
  act('DATAEXTRACTION', tr('Trích số liệu...'), '', () => void dataCmd(), ['DX', 'EATTEXT', 'TRICHSOLIEU'], tr('Công cụ')), act('DATALINKUPDATE', tr('Cập nhật bảng trích số liệu'), '', () => void dataUpdate(), ['DLU'], tr('Công cụ')),
  act('BLOCKSPALETTE', tr('Thư viện khối...'), '', () => showLib(true), ['ADCENTER', 'ADC', 'DC', 'THUVIEN'], tr('Chèn')), act('BLOCKSPALETTECLOSE', tr('Đóng thư viện khối'), '', () => showLib(false), ['ADCCLOSE'], tr('Chèn')),
  act('PARTS', tr('Chi tiết tiêu chuẩn...'), '', partsCmd, ['PART', 'BULONG', 'THEPHINH'], tr('Chèn')),
  act('SCRIPT', tr('Chạy file lệnh...'), '', scriptCmd, ['SCR'], tr('Công cụ')), act('RESUME', tr('Chạy tiếp file lệnh'), '', resumeCmd, [], tr('Công cụ')), act('RSCRIPT', tr('Chạy lại file lệnh'), '', rscriptCmd, [], tr('Công cụ')),
  act('REGEN', tr('Vẽ lại màn hình'), '', () => { updateFields(h.doc, true); draw(true); }, ['RE', 'R', 'REA', 'REDRAW'], tr('Xem')),
  act('WBLOCK', tr('Ghi phần chọn ra file'), '', wblock, ['W'], tr('Tệp')),
  act('ORTHO', tr('Bật/tắt vuông góc'), 'F8', () => flip('ortho'), [], tr('Xem')), act('GRID', tr('Bật/tắt lưới'), 'F7', () => flip('grid'), [], tr('Xem')), act('SNAP', tr('Bật/tắt bắt lưới'), 'F9', () => flip('gsnap'), ['SN'], tr('Xem')),
  act('OSNAP', tr('Bắt điểm...'), '', () => openOsnap(), ['OS', 'DS', 'SE', 'DSETTINGS'], tr('Xem')),
  { name: 'OSMODE', label: tr('Mã kiểu bắt điểm'), aliases: [], group: tr('Biến'), run: function* (r) {
    const a = yield { kind: 'value', msg: tr('OSMODE (tổng mã các kiểu bắt)'), num: true, def: String(toOsmode(modes, set.osnap)) };
    if (!a || !('num' in a)) return;
    if (!Number.isInteger(a.num) || a.num < 0 || a.num > 32767) { r.log(tr('OSMODE là số nguyên từ 0 đến 32767.'), true); return; }
    set.osnap = !(a.num & 16384); saveOsnap({ on: set.osnap, modes: fromOsmode(a.num) }); status();
  } },
  act('VIEW', tr('Khung nhìn có tên...'), '', () => viewsDialog(h, () => { refresh(); draw(true); }, () => input.focus()), ['V'], tr('Xem')),
  act('VPORTS', tr('Chia ô màn hình...'), '', () => { if (h.doc.layout) h.start('MVIEW'); else vportsDialog(h, stage.clientWidth / Math.max(1, stage.clientHeight), () => { refresh(); draw(true); drawAgain(); }, () => input.focus()); }, ['VIEWPORTS'], tr('Xem')),
  act('REPORTBUG', tr('Báo lỗi...'), '', () => { void reportDialog(() => input.focus()); }, ['BUGREPORT'], tr('Xem')),
  act('OPTIONS', tr('Cấu hình...'), '', () => openOptions(), ['OP', 'PREFERENCES', 'CONFIG'], tr('Xem')),
  ...VARS.map(([name, k, label]): Command => ({ name, label, aliases: [], group: tr('Biến'), run: function* (r) {
    const a = yield { kind: 'value', msg: `${label} (${name})`, num: true, def: String(Number(cfg[k])) };
    if (!a || !('num' in a)) return;
    const flag = typeof cfg[k] === 'boolean';
    if (flag ? a.num !== 0 && a.num !== 1 : !okNum(k as 'cursor', a.num)) { r.log(tr`Giá trị ${a.num} không hợp lệ cho ${name}.`, true); return; }
    saveCfg({ [k]: flag ? a.num === 1 : a.num }); r.log(`${name} = ${a.num}`); set.cycle = cfg.selCycle > 0; View.fade = cfg.lockFade; view.shade = cfg.fieldBack; status(); draw(true);
  } })),
  act('QUIT', tr('Thoát'), '', () => window.close(), ['EXIT'], tr('Tệp')),
  act('MYCOMMANDS', tr('Lệnh của tôi...'), '', () => user.manage(n => h.start(n)), ['MYCMD'], tr('Công cụ')),
  act('AICHAT', tr('Trợ lý AI'), 'Ctrl+Shift+A', () => { prefs.chat = !prefs.chat; ui(); if (prefs.chat) void chat?.open(); else input.focus(); }, ['AI', 'CHAT'], tr('Xem')),
  act('COMMANDLINE', tr('Dòng lệnh'), 'Ctrl+9', () => cmdLine(!prefs.cmd), [], tr('Xem')),
  act('COMMANDLINEHIDE', tr('Ẩn dòng lệnh'), '', () => cmdLine(false), [], tr('Xem')),
  act('TEXTSCR', tr('Lịch sử lệnh'), 'F2', () => history(!prefs.hist), ['GRAPHSCR'], tr('Xem')),
  act('RIBBONMIN', tr('Thu gọn Ribbon'), 'Ctrl+F1', () => ribbonMode(), [], tr('Xem')),
  act('RIBBON', tr('Mở đầy đủ Ribbon'), '', () => ribbonMode('full'), [], tr('Xem')),
  act('RIBBONCLOSE', tr('Thu gọn Ribbon, chỉ còn tên tab'), '', () => ribbonMode('tabs'), [], tr('Xem')),
  act('TOOLBAR', tr('Thanh công cụ trái'), '', () => { prefs.tools = !prefs.tools; ui(); }, [], tr('Xem')),
]);

// ---------- Menu, công cụ, trạng thái ----------
function history(on: boolean) { if (!on) for (const d of $('log').children) d.classList.add('old'); prefs.hist = on; applyPrefs(); }
let toldCmd = false;
/** Ẩn dòng lệnh thì đóng luôn lịch sử: nút tắt của nó nằm trên dòng lệnh. */
function cmdLine(on: boolean) { if (!on && prefs.hist) history(false); prefs.cmd = on; ui(); input.focus(); if (!on && !toldCmd) { toldCmd = true; log(tr('Dòng lệnh chỉ hiện khi đang gõ hoặc đang chạy lệnh. Ctrl+9 để hiện lại luôn.')); } }
stage.append(el('div', { id: 'log-bar' }, el('div', { id: 'split-l', className: 'split', role: 'separator', tabIndex: 0, ariaOrientation: 'horizontal', ariaLabel: tr('Đổi chiều cao lịch sử lệnh') }), el('button', { type: 'button', className: 'cmd-btn', title: `${tr('Đóng lịch sử lệnh')} (F2)`, ariaLabel: tr('Đóng lịch sử lệnh'), onclick: () => { history(false); input.focus(); } }, '×')));
$('line').append(...([['TEXTSCR', 'up', tr('Lịch sử lệnh'), 'F2'], ['COMMANDLINE', 'chevron', tr('Ẩn dòng lệnh'), 'Ctrl+9']] as const).map(([n, i, l, k]) => { const b = el('button', { type: 'button', className: 'cmd-btn', title: `${l} (${k})`, ariaLabel: l, html: icon(i), onclick: () => { if (n === 'TEXTSCR') history(!prefs.hist); else cmdLine(!prefs.cmd); input.focus(); } }); b.dataset.cmd = n; return b; }));
const closeMenus = () => { modeBox.hidden = onceBox.hidden = true; if (peek !== null) { peek = null; draw(); } };
const openOsnap = () => osnapDialog(() => { set.osnap = osnap.on; status(); track(); draw(); input.focus(); });
const openStates = () => layerStates(h, () => { refresh(); draw(true); }, () => input.focus());
const openOptions = (tab?: number) => optionsDialog({
  tab, desktop: hasDesktop, snapModes: osnapDialogThen, defaultApps,
  get: (): Draft => ({ ...cfg, selCycle: Math.max(0, cfg.selCycle), lang: nextLang(), grid: set.grid, gsnap: set.gsnap, ortho: set.ortho, polarOn: set.polar, otrack: set.otrack, dyn: set.dyn, lw: set.lw, osnap: set.osnap, tip: osnap.tip, aper: osnap.aper, mark: osnap.mark, theme: prefs.theme, side: prefs.side, tools: prefs.tools, ribbon: prefs.ribbon, textH: h.mem.textH, ltscale: h.doc.ltscale }),
  put: d => {
    saveCfg(clean({ ...d, selCycle: d.selCycle || -Math.abs(cfg.selCycle) })); saveOsnap({ on: d.osnap, tip: d.tip, aper: d.aper, mark: d.mark }); if (prefs.chat) chat?.sync();
    Object.assign(set, { grid: cfg.grid, gsnap: cfg.gsnap, ortho: cfg.ortho, polar: cfg.polarOn, otrack: cfg.otrack, dyn: cfg.dyn, lw: cfg.lw, osnap: osnap.on, cycle: cfg.selCycle > 0 });
    Object.assign(prefs, { theme: d.theme, side: d.side, tools: d.tools, ribbon: d.ribbon });
    h.mem.textH = cfg.textH;
    // Kiểu của bản vẽ mới; bản đang mở chỉ nhận phần vừa đổi, như khi gõ biến
    h.setDim({ ...(cfg.dimH !== NEW.dimH && { txt: cfg.dimH / (h.dim.scale || 1) }), ...(cfg.dimDec !== NEW.dimDec && { dec: cfg.dimDec }), ...(cfg.dimCen !== NEW.dimCen && { cen: cfg.dimCen }) }); Object.assign(NEW, { dimH: cfg.dimH, dimDec: cfg.dimDec, dimCen: cfg.dimCen });
    if (d.ltscale !== h.doc.ltscale) h.doc.setLtscale(d.ltscale);
    ui(); status(); refresh(); draw(true); input.focus();
    if (d.lang !== nextLang()) { saveLang(d.lang); if (d.lang !== lang) void relaunch(); }
  },
});
function osnapDialogThen(done: () => void) { osnapDialog(() => { set.osnap = osnap.on; status(); done(); }); }
const by = (g: string) => [...h.commands.values()].filter(c => c.group === g);
const go = (c: Command, arg?: string) => { closeMenus(); input.value = ''; h.start(c.name); if (arg && h.req) h.submit(arg); };
const paintTheme = () => { view.theme = h.doc.tab || behind()?.tab ? SHEET : canvasTheme(prefs.theme, cfg.bg); };
function ui() {
  View.gpu = cfg.gpu; View.fade = cfg.lockFade; view.shade = cfg.fieldBack; applyPrefs(); paintTheme(); renderBlocks(h, insertBlock, refresh);
  rb.min.title = rb.min.ariaLabel = `${prefs.ribbon ? tr('Thu gọn Ribbon, chỉ còn nút nhóm') : prefs.ribMin === 'buttons' ? tr('Thu gọn Ribbon, chỉ còn tên tab') : tr('Mở đầy đủ Ribbon')} (Ctrl+F1)`; rb.min.className = prefs.ribbon ? 'up' : prefs.ribMin; rb.fit();
  for (const [n, on] of [['TOOLBAR', prefs.tools], ['AICHAT', prefs.chat]] as const) document.querySelectorAll<HTMLElement>(`#ribbon [data-cmd=${n}]`).forEach(b => { b.ariaPressed = String(on); });
  draw(true);
}
/** Như nút của AutoCAD: đầy đủ, chỉ còn nút nhóm, chỉ còn tên tab, rồi quay lại. */
function ribbonMode(m?: 'full' | 'tabs') {
  const next = m ?? (prefs.ribbon ? 'buttons' : prefs.ribMin === 'buttons' ? 'tabs' : 'full');
  prefs.ribbon = next === 'full'; if (next !== 'full') prefs.ribMin = next; ui();
}
const rb = buildRibbon(n => h.find(n)!, go, () => { prefs.ribbon = !prefs.ribbon; ui(); }, () => ribbonMode());
/** Chạy mã của một lệnh đã cài. Cửa sổ được che trong lúc chạy để bản vẽ không bị đổi giữa chừng. */
async function launch(c: UserCmd, a: Args) {
  const doc = h.doc, s = new Script(doc, h.mem);
  waiting.classList.add('soft');
  try {
    await wait(tr`Đang chạy ${c.label}...`);
    const r = await runCode(c.code, s, 30, a); s.finish();
    r.logs.forEach(l => log(l)); if (r.result !== null && r.result !== undefined) log(typeof r.result === 'string' ? r.result : JSON.stringify(r.result));
  } catch (e) { log(`${c.name}: ${errText(e)}`, true); }
  finally { wait(null); waiting.classList.remove('soft'); h.prune(); refresh(); draw(true); input.focus(); }
}
setBuiltin(h.commands.keys()); const user = new UserCmds(h, launch, l => rb.user(l.map(c => c.name)));
chat = new Chat($('chat'), () => ({ drawing: file.name, selected: host ? [] : [...h.sel] }), () => input.focus(), () => { prefs.chat = false; ui(); input.focus(); });
$('top').append(el('div', { id: 'bar' }, rb.quick, rb.list, rb.min, el('span', { id: 'filename' }), el('button', { id: 'ai-btn', type: 'button', title: `${tr('Trợ lý AI')} (Ctrl+Shift+A)`, onclick: () => go(h.find('AICHAT')!) }, 'AI')), rb.body, docBar);
$('rail').append(...([['layers', tr('Layer', 'tab')], ['inspector', tr('Thuộc tính')], ['blocks', tr('Khối', 'tab')], ['library', tr('Thư viện')], ['chat', tr('Trợ lý AI')]] as const).map(([p, l]) => {
  const b = el('button', { type: 'button', title: tr`Hiện hoặc ẩn: ${l}`, onclick: () => { b.blur(); if (p === 'chat') go(h.find('AICHAT')!); else if (p === 'library') showLib(!paneOn(p)); else { setPane(p, !paneOn(p)); ui(); } } }, l); b.dataset.pane = p; return b;
}));
splitter('split-c', 'chatW', 260, () => Math.min(640, innerWidth * 0.5)); splitter('split-v', 'sideW', 200, () => Math.min(560, innerWidth * 0.5)); splitter('split-h', 'layerH', 150, () => $('side').clientHeight - 90); splitter('split-l', 'histH', 60, () => stage.clientHeight * 0.8);
document.addEventListener('pointerdown', e => { if (!(e.target as HTMLElement).closest('#modes, #once, #mode-btn')) closeMenus(); });
for (const g of [tr('Vẽ'), tr('Hiệu chỉnh'), tr('Kích thước'), tr('Công cụ')]) $('tools').append(el('div', {}, el('h2', {}, g),
  ...by(g).map(c => { const b = el('button', { html: icon(c.name), title: `${c.label} (${c.aliases[0]})`, ariaLabel: c.label, onclick: () => { b.blur(); go(c); } }); b.dataset.cmd = c.name; return b; })));

const TOG: [keyof typeof set, string, string][] = [['grid', tr('Lưới'), 'F7'], ['gsnap', tr('Bắt lưới'), 'F9'], ['ortho', tr('Vuông góc', 'ortho'), 'F8'], ['polar', tr('Dò góc'), 'F10'], ['osnap', tr('Bắt điểm'), 'F3'], ['otrack', tr('Dò điểm bắt'), 'F11'], ['dyn', tr('Nhập cạnh con trỏ'), 'F12'], ['lw', tr('Bề dày nét'), ''], ['cycle', tr('Chọn chồng nhau'), 'Ctrl+W']];
const flip = (k: keyof typeof set) => { set[k] = !set[k]; if (k === 'ortho' && set.ortho) set.polar = false; if (k === 'polar' && set.polar) set.ortho = false; if (k === 'osnap') saveOsnap({ on: set.osnap }); if (k === 'cycle') { const v = Math.abs(cfg.selCycle) || 2; saveCfg({ selCycle: set.cycle ? v : -v }); } saveCfg({ grid: set.grid, gsnap: set.gsnap, ortho: set.ortho, polarOn: set.polar, otrack: set.otrack, dyn: set.dyn, lw: set.lw }); status(); track(); draw(true); };
const modeBox = el('div', { id: 'modes', className: 'pop', hidden: true }), onceBox = el('div', { id: 'once', className: 'pop', hidden: true });
stage.append(onceBox);
function showModes() {
  osnapMenu(modeBox, { changed: () => { track(); draw(); }, open: openOsnap, close: closeMenus });
  modeBox.hidden = false; modeBox.style.left = Math.max(4, Math.min($('mode-btn').offsetLeft, $('status').clientWidth - modeBox.offsetWidth - 4)) + 'px';
}
$('status').append(el('span', { id: 'coords' }), ...TOG.map(([k, l, key]) => { const b = el('button', { title: key ? `${l} (${key})` : l, onclick: () => { b.blur(); flip(k); } }, l); b.dataset.k = k; if (k === 'osnap') { b.title += tr(', chuột phải để chọn kiểu'); b.oncontextmenu = e => { e.preventDefault(); showModes(); }; } return b; }),
  el('button', { id: 'mode-btn', title: tr('Chọn kiểu bắt điểm'), onclick: () => { if (modeBox.hidden) showModes(); else closeMenus(); } }, tr('Kiểu bắt ▴')), modeBox, el('span', { className: 'info', id: 'info' }));
function status() { document.querySelectorAll<HTMLElement>('#status [data-k]').forEach(b => { const on = set[b.dataset.k as keyof typeof set]; b.classList.toggle('on', on); b.ariaPressed = String(on); }); }

// ---------- Đồng bộ giao diện ----------
const insertBlock = (name: string) => { h.cancel(true); const c = h.find('INSERT')!; h.lastCmd = 'INSERT'; h.exec(c, insertCmd(h, name)); };
// ---------- Thư viện khối ----------
/** Chèn khối từ thư viện; trùng tên mà khác hình thì hỏi, không tự thay khối đang có. */
async function insertLib(it: LibItem, o: { k: number; rot: number; at?: Pt }) {
  if (host && it.def.name.toLowerCase() === host.name.toLowerCase()) { log(tr('Khối không thể chứa chính nó.'), true); return; }
  h.cancel(true); const doc = h.doc, bad = clashes(doc, it), l = bad.slice(0, 8).join(', ') + (bad.length > 8 ? '...' : ''); let how: Clash = 'use';
  if (bad.length) { const a = await ask(tr('Trùng tên khối'), tr`Bản vẽ đã có khối ${l} với hình khác. Khối trong thư viện sẽ:`, [['', tr('Hủy')], ['redefine', tr('Thay khối đang có')], ['use', tr('Dùng khối đang có')], ['rename', tr('Thêm với tên khác')]]); if (!a || h.doc !== doc) return; how = a as Clash; }
  if (it.lost) log(tr`Bỏ lại ${it.lost} ảnh hoặc bản vẽ tham chiếu nằm trong khối.`, true);
  const k = libScale(doc, it); if (k !== 1) log(tr`Đơn vị khác nhau, khối được nhân ${Number(k.toPrecision(6))}.`); h.lastCmd = 'INSERT';
  h.exec(h.find('INSERT')!, insertCmd(h, undefined, { def: it.def, use: () => bringBlock(doc, it, how), k: o.k * k, rot: o.rot, at: o.at })); refresh(); draw(true); input.focus();
}
const library = libraryPane({ insert: (it, o) => void insertLib(it, o), wait, log, close: () => showLib(false), idle: () => !h.active && !document.querySelector('dialog[open]'), focus: () => input.focus() });
function showLib(on: boolean) { setPane('library', on); ui(); if (on) void library.show(); }
over.addEventListener('dragover', e => { if (library.dragging()) { e.preventDefault(); e.dataTransfer!.dropEffect = 'copy'; } });
over.addEventListener('drop', e => { if (!library.dragging()) return; e.preventDefault(); library.drop(view.toW(local(e))); });
let seen = { v: -1, doc: null as Doc | null, sel: [] as number[], spot: '', now: '' };
function refresh() {
  chosenOf.v = -1; // phần chọn có thể đổi mà số lượng vẫn thế
  arrange(); const newTab = view.sync(h.doc); if (aim) aimView(); else if (newTab && !h.doc.tab) extents();
  if (!!h.doc.tab !== (view.theme === SHEET)) { paintTheme(); draw(true); }
  const spot = `${h.doc.tab}|${h.doc.vp}`; if (spot !== seen.spot) draw(true);
  const v = h.doc.version, sel = [...h.sel], sameSel = sel.length === seen.sel.length && sel.every((x, i) => x === seen.sel[i]);
  if (v !== seen.v || h.doc !== seen.doc) {
    renderLayers(h, refresh); renderBlocks(h, insertBlock, refresh); layers.update(); draw(true);
  }
  if (v !== seen.v || h.doc !== seen.doc || !sameSel) renderInspector(h, refresh);
  // Ô màu, nét hiện hành không tính vào số phiên bản của bản vẽ nên phải so riêng
  const now = `${!!h.active}|${h.doc.color}|${h.doc.lw}|${h.doc.ltype}|${h.doc.textStyle.name}|${h.doc.dimStyle}`; if (v !== seen.v || h.doc !== seen.doc || !sameSel || now !== seen.now) propsBar();
  seen = { now, v, doc: h.doc, sel, spot };
  document.querySelectorAll<HTMLElement>('[data-cmd]').forEach(b => b.classList.toggle('on', b.dataset.cmd === h.active?.cmd.name));
  document.querySelectorAll<HTMLButtonElement>('[data-cmd=UNDO]').forEach(b => { b.disabled = !h.doc.canUndo; }); document.querySelectorAll<HTMLButtonElement>('[data-cmd=REDO]').forEach(b => { b.disabled = !h.doc.canRedo; });
  const dirty = h.doc.dirty || !!host?.doc.dirty;
  $('filename').textContent = `${file.name}${host ? tr`, khối ${host.name}` : ''}${dirty ? tr(' (chưa lưu)') : ''}`; document.title = `${dirty ? '• ' : ''}${file.name} - HeronCAD`;
  $('info').textContent = tr`${h.sel.size ? tr`Đang chọn ${h.sel.size} / ` : ''}${h.doc.list().length} đối tượng`;
  const add = document.getElementById('far-add'); if (add) { add.textContent = h.far.size ? tr`Thêm ${h.far.size} đối tượng vào khối` : tr('Thêm vào khối'); add.classList.toggle('main', h.far.size > 0); }
  docTabs(); lay.update(); prompt(); track(); draw(); if (prefs.chat) chat?.look();
}
h.onChange = refresh;
const layers = layerManager(h, () => { refresh(); draw(true); }, () => input.focus(), openStates);
const lay = layoutBar(h, {
  refresh: () => { refresh(); draw(true); }, plot: () => plotCmd(), focus: () => input.focus(), busy: () => !!host,
  menu: (items, x) => { onceBox.replaceChildren(...items.map(i => (i ? el('button', { type: 'button', onclick: () => { closeMenus(); i[1](); } }, i[0]) : el('hr')))); placeMenu(pt(x - over.getBoundingClientRect().left, 1e6)); },
});
$('stage').after(lay.bar); $('coords').after(lay.box);
let fitted = false;
function propsBar() { ribbonProps(h, refresh); styleBar(h, $('style-bar'), refresh); if (!fitted) { fitted = true; rb.fit(); } }
if (prefs.chat) void chat.open().then(() => input.focus());
startMcp({
  user,
  mem: () => h.mem, log: (s, cls) => log(s, false, cls),
  tabs: () => { stash(); const open = document.querySelector('dialog[open]'); return tabs.map(t => ({ id: t.id, doc: t.host?.doc ?? t.doc, name: t.file.name, path: t.file.target?.path ?? t.file.src, dirty: tabDirty(t), current: t === cur, busy: t.host ? tr`đang sửa khối ${t.host.name}` : t.active ? tr`lệnh ${t.active.cmd.name}` : t === cur && open ? tr('đang mở một hộp thoại') : null, sel: t.host ? [] : [...t.sel], view: t === cur && !t.host ? h.view.box() : null, prompt: t.active?.req.msg })); },
  ask: (message, params) => new Promise(res => {
    if (input.value.trim()) throw new Error(tr('Người dùng đang gõ dở ở dòng lệnh. Hãy thử lại sau.'));
    let got: Args | null = null, mine: Runner['active'] = null;
    // Lệnh có thể đang nằm chờ ở thẻ khác khi hết giờ
    const late = setTimeout(() => { if (h.active === mine) return h.cancel(true); const t = tabs.find(t => t.active === mine); if (t) { t.active!.gen.return(); t.active = null; t.doc.commit(); } res(null); }, 240000);
    log(tr`AI hỏi: ${message} (Esc để bỏ qua)`, false, 'ai');
    if (params.some(p => p.type === 'select')) { h.prevSel = new Set(h.sel); h.sel.clear(); }
    h.exec({ name: 'AI', aliases: [], label: tr('Trợ lý AI hỏi'), group: '' }, (function* () { try { got = yield* gather(h, { params }, {}); } finally { clearTimeout(late); res(got); } })());
    mine = h.active; refresh(); draw(true); input.focus();
  }),
  show: (id, ids, b, select) => {
    showTab(tabs.find(t => t.id === id)!);
    const sp = ids.length ? h.doc.get(ids[0])!.sp ?? 0 : h.doc.space;
    if (sp !== h.doc.space) h.go(sp);
    if (select && ids.length) { h.prevSel = new Set(h.sel); h.sel = new Set(ids); h.prune(); }
    const g = Math.max(b.x1 - b.x0, b.y1 - b.y0, 1) * 0.25; h.view.window(pt(b.x0 - g, b.y0 - g), pt(b.x1 + g, b.y1 + g));
    refresh(); draw(true);
  },
  changed: t => { if (t.doc === h.doc) { h.prune(); refresh(); draw(true); } else docTabs(); },
  create: () => { newDoc(); return cur.id; },
  open: async p => {
    stash();
    const same = tabs.find(t => [t.file.src, t.file.target?.path].some(x => x?.toLowerCase() === p.toLowerCase())), name = p.split(/[\\/]/).at(-1)!;
    if (same) { showTab(same); return { id: same.id, notes: tr('File này đang mở sẵn.') }; }
    const notes = await openFile({ name, path: p, dwg: isDwg(name), read: () => readPath(p) });
    return { id: cur.id, notes };
  },
  save: async (id, p) => {
    stash();
    const t = tabs.find(x => x.id === id)!, to = p ?? t.file.target?.path;
    if (!to) throw new Error(tr('Bản vẽ chưa có file để ghi, hoặc file gốc cần được giữ nguyên. Hãy truyền "path" là một file mới.'));
    const doc = t.doc; updateFields(doc, true); const v = doc.version, r = await write(doc, to.split(/[\\/]/).at(-1)!, { path: to }, true);
    if (!r) throw new Error(tr('Chưa lưu được.'));
    if (doc.version === v) { doc.markSaved(); autoClean(t); }
    t.file = { name: r.name, target: r }; if (t === cur) file = t.file;
    refresh(); return to;
  },
});
let first = true;
new ResizeObserver(() => {
  if (!stage.clientWidth || !stage.clientHeight) return;
  laid.w = 0; arrange(); if (first) { first = false; extents(); } else aimView();
  paint(); drawAgain();
}).observe(stage);

document.documentElement.lang = lang; autosave?.setLang(lang);
for (const [id, l] of [['tools', tr('Công cụ vẽ')], ['split-v', tr('Đổi bề rộng bảng')], ['split-h', tr('Đổi chiều cao bảng layer')]]) $(id).ariaLabel = l;
ui(); status(); refresh(); input.focus(); if (paneOn('library')) void library.show(); void scanCad(); reopen().then(rescue).then(() => { onArgFiles(() => void takeArgs()); void afterCrash(); return takeArgs(); });
log(tr('Gõ lệnh như trong AutoCAD (L, C, REC, TR, O...). Enter hoặc chuột phải để kết thúc, Esc để hủy.'));
if (import.meta.env.DEV) Object.assign(window, { heroncad: { h, view, load, readDxf, writeDxf, bbox, unit } });
