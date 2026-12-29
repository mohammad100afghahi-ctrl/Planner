/* ---------- مدار UI: shell ----------
   The interface follows the approved UX Pilot screens (Tailwind + Font Awesome,
   classes copied from the exported HTML). Desktop (≥1200px — the design is drawn at 1440 and gets cramped below) and phone are two
   separate layouts, each built from its own reference, so every view renders
   the markup of the layout that is on screen; crossing the breakpoint repaints.
   The data and every write stay in index.html — these files only draw. */
const UI_DESKTOP_MQ = window.matchMedia('(min-width: 1200px)');
const isDesk = () => UI_DESKTOP_MQ.matches;
UI_DESKTOP_MQ.addEventListener('change', () => { if(appStarted) render(); });

const fa = (name, cls = '') => `<i class="fa-solid fa-${name} ${cls}"></i>`;
const fd = s => toFaDigits(s);
const esc = s => escapeHtml(s == null ? '' : String(s));
const ea = s => escapeAttr(s == null ? '' : String(s));
/* What the user types is Persian with English words in it («Claude Agent SDK رو ببین»).
   dir="auto" goes by the first letter, so a text that starts with an English word
   turned left-to-right as a whole and came out jumbled (2026-12-17). Every dir="auto"
   is settled here instead: right to left when the line has any Persian letter, left to
   right only when it is all Latin; a text of several lines line by line, and a field
   again on every keystroke (data-bidi). Templates keep writing dir="auto". */
const BIDI_RTL = /[֐-ࣿיִ-﷿ﹰ-ﻼ]/;
const BIDI_LTR = /[A-Za-zÀ-ɏͰ-ϿЀ-ӿ]/;
const textDir = s => (BIDI_LTR.test(s || '') && !BIDI_RTL.test(s || '')) ? 'ltr' : 'rtl';
function settleTextDir(){
  document.querySelectorAll('[dir="auto"]').forEach(el => {
    el.setAttribute('data-bidi', '');
    if(el.tagName === 'INPUT' || el.tagName === 'TEXTAREA'){ el.dir = textDir(el.value); return; }
    const text = el.textContent;
    el.dir = textDir(text);
    // only text that keeps its line breaks on screen (whitespace-pre-line), not a template's own newlines
    if(el.children.length || !text.trim().includes('\n') || !/^pre|break/.test(getComputedStyle(el).whiteSpace)) return;
    el.replaceChildren(...text.split('\n').map(line => {
      const row = document.createElement('span');
      row.style.display = 'block';
      row.dir = textDir(line);
      if(line.trim()) row.textContent = line; else row.appendChild(document.createElement('br'));
      return row;
    }));
  });
}
new MutationObserver(settleTextDir).observe(document.documentElement, { childList:true, subtree:true });
document.addEventListener('input', e => {
  const el = e.target;
  if(el && el.hasAttribute && el.hasAttribute('data-bidi')) el.dir = textDir(el.value);
}, true);
/* Tag colours are the user's own hex values, so tag chips take them inline at
   the same strengths the reference uses for its palette chips (text / 10–20% fill). */
function tagTint(color, fill = '1a', line = '1a'){
  const c = /^#[0-9a-f]{6}$/i.test(color || '') ? color : '#e24e50';
  return `color:${c};background-color:${c}${fill};border-color:${c}${line}`;
}
const tagById = id => state.tags.find(t => t.id === id);
// صندوق رمزدار: «کارها» (tasks, weekly templates, tags…) can't be read on this device yet — its pages show the lock card
const tasksLocked = () => vaultHides('tasks');
const PRIORITY_TEXT = { high:'text-rose-500', medium:'text-amber-500', low:'text-slate-500' };
function jDate(key, withYear){
  if(!key) return '';
  const d = new Date(String(key).length <= 10 ? key + 'T00:00:00' : key);
  const j = window.jalaali.toJalaali(d);
  return `${fd(j.jd)} ${MONTHS_JALALI[j.jm - 1]}${withYear ? ' ' + fd(j.jy) : ''}`;
}
function gDate(key, withYear = true){
  if(!key) return '';
  const d = new Date(String(key).length <= 10 ? key + 'T00:00:00' : key);
  return `${fd(d.getDate())} ${MONTHS_GREG_FA[d.getMonth()]}${withYear ? ' ' + fd(d.getFullYear()) : ''}`;
}
const fmtMin = m => `${fd(m || 0)} دقیقه`;

/* ---------- navigation ---------- */
/* Inside the Android app (the site in Chrome, full-screen): «قفل» is a section only there (ui-lock.js). */
const IN_ANDROID_APP = /android/i.test(navigator.userAgent) && (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true);
const NAV_GROUPS = [
  { label:'برنامه‌ریزی', items:[['today','امروز','calendar-day'], ['tasks','تسک‌ها','list-check'], ['calendar','تقویم جلالی','calendar-days'], ['english','انگلیسی','language']] },
  { label:'محتوا', items:[['ideas','دفتر','book-open'], ['projects','پروژه‌ها','folder-open'], ['prompts','پرامپت‌ها','terminal']] },
  { label:'ابزارهای من', items:[['tools','ابزارها','shapes']], more:() => toolsNavItems() },
  { label:'مالی', items:[['purchases','خریدها','cart-shopping'], ['subscriptions','اشتراک‌ها','credit-card']] },
  { label:'شخصی', items:[['wins','تونستم','trophy'], ['mother','مادر','heart'], ['repairs','تعمیرات','hammer'], ...(IN_ANDROID_APP ? [['lock','قفل','lock']] : [])] },
  { label:'سیستم', items:[['settings','تنظیمات','gear'], ['archive','آرشیو','box-archive']] },
];
// the active item's colours and icon tint, exactly as each reference page draws its own entry
const NAV_ACTIVE = {
  english:['bg-amber-500/10 text-amber-400 border-amber-500/20', ''],
  mother:['bg-rose-500/10 text-rose-400 border-rose-500/20', 'text-rose-500'],
};
const NAV_ICON_TINT = new Set(['tasks','calendar','ideas','projects','prompts','subscriptions','wins','archive']);
let resetScrollOnRender = false;
function navigateTo(view){
  if(state.view === 'lock' && view !== 'lock') lockLeave();
  if(view === 'lock' && state.view !== 'lock') lockEnter();
  if(view !== 'projects') clearProjectMarks();
  const moved = tabNow() !== view;
  if(moved) resetScrollOnRender = true;
  state.moreMenuOpen = false;
  state.tabEdit = false;
  if(!isDesk() && moved) window.scrollTo(0, 0);
  setView(view);
}
function navBadge(id){
  if(id === 'settings' && backupOverdue()) return `<span class="mr-auto w-2 h-2 bg-rose-500 rounded-full" title="مدتیه پشتیبان دانلود نکردی"></span>`;
  return '';
}
function renderSidebar(){
  return `
    <aside id="sidebar" class="w-64 bg-slate-950 border-l border-slate-800 flex flex-col h-full z-20 shrink-0">
      <div class="p-6 overflow-y-auto custom-scrollbar flex-1" data-scroll="sidebar" data-scroll-keep>
        <div class="flex items-center gap-3 mb-8 px-2">
          ${madarLogo()}
          <span class="text-2xl font-black text-white tracking-tight">مَدار</span>
        </div>
        <nav class="space-y-6">
          ${NAV_GROUPS.map(g => `
            <div>
              <p class="text-[10px] font-black text-slate-600 mb-3 px-4 uppercase tracking-widest">${g.label}</p>
              <div class="space-y-1">
                ${g.items.map(([id, label, ic]) => {
                  const on = tabNow() === id;
                  const [act, tint] = NAV_ACTIVE[id] || ['bg-indigo-500/10 text-indigo-400 border-indigo-500/20', NAV_ICON_TINT.has(id) ? 'text-indigo-500' : ''];
                  return `<button type="button" onclick="navigateTo('${id}')" ${on ? 'aria-current="page"' : ''}
                    class="w-full flex items-center gap-3 px-4 py-2 ${on ? `${act} rounded-xl font-bold transition-all border` : 'text-slate-400 hover:bg-slate-900 hover:text-white rounded-xl transition-all'}">
                    ${fa(ic, `w-5 text-center ${on ? tint : ''}`)}
                    <span class="text-sm">${label}</span>${navBadge(id)}
                  </button>`;
                }).join('')}${g.more ? g.more() : ''}
              </div>
            </div>`).join('')}
        </nav>
      </div>
      ${state.view === 'calendar' ? renderCalendarSidebarFooter() : ''}
    </aside>`;
}
/* ---------- phone tab bar ----------
   Four tabs plus «بخش‌ها» in the middle, which opens a sheet with every other
   section (no groups — the user asked for a flat list). The order is the
   user's: one list of every view, the first four sit on the bar and the rest
   fill the sheet; holding a tile and dragging it rearranges them (tabPress, below).
   It is a per-phone layout preference, so it lives in localStorage like the today folds.
   The user's own tools (ui-tools.js, toolTabs) are tabs like the rest: a new one comes right after
   «ابزارها», never pushing a tab off the bar. */
const ALL_TABS = NAV_GROUPS.flatMap(g => g.items);
const TAB_SHORT = { calendar:'تقویم' }; // the bar is narrower than the sidebar
const tabLabel = (id, label) => TAB_SHORT[id] || label;
const BAR_SIZE = 4;
const DEFAULT_BAR = ['today','tasks','calendar','english'];
const DEFAULT_TAB_ORDER = [...DEFAULT_BAR, ...ALL_TABS.map(t => t[0]).filter(id => !DEFAULT_BAR.includes(id))];
const TAB_ORDER_KEY = 'medar-tab-order-v1';
function tabOrder(){
  let saved = [];
  try{ saved = JSON.parse(localStorage.getItem(TAB_ORDER_KEY) || '[]') || []; }catch(_e){}
  const own = toolTabs().map(t => t[0]), known = new Set([...ALL_TABS.map(t => t[0]), ...own]);
  const order = saved.filter((id, i) => known.has(id) && saved.indexOf(id) === i);
  // views added after the order was saved go at the end of the sheet
  DEFAULT_TAB_ORDER.forEach(id => { if(!order.includes(id)) order.push(id); });
  const at = Math.max(BAR_SIZE, order.indexOf('tools') + 1);
  order.splice(at, 0, ...own.filter(id => !order.includes(id)));
  return order;
}
// while the vault is shut (or the tools aren't here yet) their places are kept, not forgotten
function saveTabOrder(order){
  let saved = [];
  try{ saved = JSON.parse(localStorage.getItem(TAB_ORDER_KEY) || '[]') || []; }catch(_e){}
  const out = [...order];
  if(vaultHides('tools') || !toolsTableReady) saved.forEach((id, i) => { if(String(id).startsWith('tool:') && !out.includes(id)) out.splice(i, 0, id); });
  try{ localStorage.setItem(TAB_ORDER_KEY, JSON.stringify(out)); }catch(_e){}
}
const tabById = id => ALL_TABS.find(t => t[0] === id) || toolTabs().find(t => t[0] === id);
function renderMobileNav(){
  const order = tabOrder();
  const bar = order.slice(0, BAR_SIZE).map(tabById);
  const open = state.moreMenuOpen;
  const now = tabNow(), inBar = bar.some(([id]) => id === now);
  const hiddenBadge = order.slice(BAR_SIZE).some(id => navBadge(id));
  const tab = ([id, label, ic]) => {
    const on = now === id && !open;
    return `
    <button type="button" onclick="navigateTo('${id}')" class="flex-1 min-w-0 flex flex-col items-center gap-1 ${on ? 'active-tab' : 'text-slate-500'}" ${on ? 'aria-current="page"' : ''}>
      ${fa(ic, 'text-lg')}
      <span class="max-w-full truncate px-1 text-[9px] ${on ? 'font-black' : 'font-bold'}">${tabLabel(id, label)}</span>
    </button>`;
  };
  const hub = `
    <button type="button" onclick="toggleMoreMenu()" aria-expanded="${open}" aria-label="بخش‌ها" class="flex-1 flex flex-col items-center gap-1 ${open || !inBar ? 'active-tab' : 'text-slate-500'}">
      <span class="relative w-10 h-10 rounded-xl flex items-center justify-center border transition-all ${open ? 'bg-slate-900 text-indigo-300 border-indigo-500/40' : 'bg-indigo-600 text-white border-indigo-400/30 shadow-lg shadow-indigo-950/80'}">
        ${fa(open ? 'xmark' : 'grip', 'text-base')}
        ${hiddenBadge && !open ? '<span class="absolute -top-1 -left-1 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-slate-950"></span>' : ''}
      </span>
      <span class="text-[9px] ${open || !inBar ? 'font-black' : 'font-bold'}">بخش‌ها</span>
    </button>`;
  return `
    <nav class="fixed bottom-0 left-0 right-0 bg-slate-950/90 backdrop-blur-xl border-t border-slate-800/50 pb-safe z-50">
      <div class="flex items-center justify-around h-20 px-2">
        ${tab(bar[0])}${tab(bar[1])}${hub}${tab(bar[2])}${tab(bar[3])}
      </div>
    </nav>`;
}
function toggleMoreMenu(){
  state.moreMenuOpen = !state.moreMenuOpen;
  tabSheetEnter = state.moreMenuOpen;
  state.tabEdit = false;
  render();
}
// the slide-in plays when the sheet opens, not on every repaint while editing
let tabSheetEnter = false;
function toggleTabEdit(){ state.tabEdit = !state.tabEdit; render(); }
function resetTabOrder(){
  try{ localStorage.removeItem(TAB_ORDER_KEY); }catch(_e){}
  render();
}
/* ---------- rearranging: hold a tile, then drag it (like a phone's home screen) ----------
   A hold of TAB_HOLD_MS lifts the tile — the sheet switches to its edit layout first if
   it wasn't there, since that one has the bar row to drop into; a finger that moves
   before then is scrolling the list instead. The lifted tile is a floating copy (the
   ghost) under the finger; its own place stays as an empty slot, and the tiles it
   passes slide aside (tabFlip): it goes between them, not in place of one. Bar and
   sheet are one list, so dragging into the bar row pushes the bar's last tab down to
   the start of the sheet. Let go outside the sheet and it goes back where it was.
   Nothing repaints while a tile is up (render() waits for tabDrop), so the tiles we
   measure stay the ones on screen.
   Touch is followed with the tile's own touch events: they keep coming after the
   repaint into the edit layout takes the tile out of the page, and cancelling them
   is what keeps the list from scrolling under the drag. A mouse uses pointer events. */
const TAB_TILE = 'tab-tile relative flex flex-col items-center justify-center gap-1.5 rounded-2xl border';
const TAB_HOLD_MS = 400, TAB_SLOP = 8, TAB_GAP = 8, TAB_EDGE = 36;
let tabDrag = null;
const tabDragging = () => !!(tabDrag && tabDrag.up);
function tabPress(e, id){
  if(tabDrag || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
  const r = e.currentTarget.getBoundingClientRect();
  tabDrag = { id, touch: e.pointerType === 'touch', pid: e.pointerId, tid: null,
    x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY,
    fx: (e.clientX - r.left) / r.width, fy: (e.clientY - r.top) / r.height,
    up: false, done: false, timer: setTimeout(tabLift, TAB_HOLD_MS), raf: 0, speed: 0 };
  if(!tabDrag.touch){
    document.addEventListener('pointermove', tabPointerMove);
    document.addEventListener('pointerup', tabPointerEnd);
    document.addEventListener('pointercancel', tabPointerEnd);
  }
}
function tabPointerMove(e){ if(tabDrag && e.pointerId === tabDrag.pid) tabFollow(e.clientX, e.clientY); }
function tabPointerEnd(e){ if(tabDrag && e.pointerId === tabDrag.pid) tabDrop(e.type === 'pointercancel'); }
const tabTouchOf = list => [...list].find(t => tabDrag.tid == null || t.identifier === tabDrag.tid);
function tabTouchStart(e){
  if(tabDrag && tabDrag.touch && tabDrag.tid == null) tabDrag.tid = e.changedTouches[0].identifier;
}
function tabTouchMove(e){
  if(!tabDrag || !tabDrag.touch) return;
  const t = tabTouchOf(e.touches);
  if(!t) return;
  if(tabDrag.up && e.cancelable) e.preventDefault();
  tabFollow(t.clientX, t.clientY);
}
function tabTouchEnd(e){
  if(tabDrag && tabDrag.touch && tabTouchOf(e.changedTouches)) tabDrop(e.type === 'touchcancel');
}
function tabDragStop(){
  if(!tabDrag) return;
  clearTimeout(tabDrag.timer);
  cancelAnimationFrame(tabDrag.raf);
  document.removeEventListener('pointermove', tabPointerMove);
  document.removeEventListener('pointerup', tabPointerEnd);
  document.removeEventListener('pointercancel', tabPointerEnd);
  tabDrag = null;
}
const tabTiles = () => [...document.querySelectorAll('.tab-sheet [data-tab]')];
const tabGrid = name => document.querySelector(`.tab-sheet [data-grid="${name}"]`);
function tabLift(){
  const d = tabDrag;
  if(!d) return;
  if(!state.tabEdit){
    state.tabEdit = true;
    renderThroughPress = true; // the finger is still down: this repaint is the hold's own
    try{ render(); }finally{ renderThroughPress = false; }
  }
  const el = document.querySelector(`.tab-sheet [data-tab="${d.id}"]`);
  if(!el || !tabGrid('bar')) return tabDragStop();
  try{ if(navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(12); }catch(_e){}
  const r = el.getBoundingClientRect();
  const ghost = document.createElement('div');
  ghost.className = `${TAB_TILE} tab-ghost bg-slate-900 text-indigo-300 border-indigo-400 shadow-2xl shadow-black/60`;
  ghost.setAttribute('aria-hidden', 'true');
  el.childNodes.forEach(n => ghost.appendChild(n.cloneNode(true)));
  ghost.style.width = r.width + 'px';
  ghost.style.height = r.height + 'px';
  document.getElementById('app').appendChild(ghost);
  el.classList.remove('bg-slate-900', 'border-slate-700');
  el.classList.add('tab-slot', 'bg-indigo-500/10', 'border-indigo-500/40');
  d.order = tabOrder();
  d.origin = d.order.slice();
  d.els = new Map(tabTiles().map(t => [t.dataset.tab, t]));
  Object.assign(d, { up: true, ghost, w: r.width, h: r.height });
  tabGhostMove();
  requestAnimationFrame(() => ghost.classList.add('tab-ghost--up'));
}
function tabGhostMove(){
  const d = tabDrag;
  d.ghost.style.translate = `${d.x - d.fx * d.w}px ${d.y - d.fy * d.h}px`;
}
function tabFollow(x, y){
  const d = tabDrag;
  if(d.done) return;
  d.x = x; d.y = y;
  if(!d.up){
    if(Math.hypot(x - d.x0, y - d.y0) > TAB_SLOP) tabDragStop(); // a scroll or a swipe, not a hold
    return;
  }
  tabGhostMove();
  tabRetarget();
  tabAutoScroll();
}
// the place in the whole order (bar first) under the finger: worked out from the grid's
// own box, not from the tiles, which are mid-slide; null = not over a grid (keep the place)
function tabSlotAt(x, y){
  const d = tabDrag;
  const sheet = document.querySelector('.tab-sheet').getBoundingClientRect();
  if(x < sheet.left || x > sheet.right || y < sheet.top || y > sheet.bottom) return d.origin.indexOf(d.id);
  const pick = (grid, box, cols, base, count) => {
    const v = box.getBoundingClientRect();
    if(y < v.top || y > v.bottom) return null;
    const g = grid.getBoundingClientRect();
    const cw = (g.width - TAB_GAP * (cols - 1)) / cols;
    const rh = grid.firstElementChild.offsetHeight;
    const across = getComputedStyle(grid).direction === 'rtl' ? g.right - x : x - g.left;
    const col = Math.max(0, Math.min(cols - 1, Math.floor((across + TAB_GAP / 2) / (cw + TAB_GAP))));
    const row = Math.max(0, Math.floor((y - g.top + TAB_GAP / 2) / (rh + TAB_GAP)));
    return Math.min(base + row * cols + col, base + count - 1);
  };
  const bar = tabGrid('bar'), rest = tabGrid('rest');
  const inBar = pick(bar, bar, BAR_SIZE, 0, BAR_SIZE);
  return inBar != null ? inBar : pick(rest, rest.parentElement, 3, BAR_SIZE, d.order.length - BAR_SIZE);
}
function tabRetarget(){
  const d = tabDrag;
  const to = tabSlotAt(d.x, d.y), from = d.order.indexOf(d.id);
  if(to == null || to === from) return;
  d.order.splice(from, 1);
  d.order.splice(to, 0, d.id);
  tabFlip(() => {
    const bar = tabGrid('bar'), rest = tabGrid('rest');
    d.order.forEach((id, i) => (i < BAR_SIZE ? bar : rest).appendChild(d.els.get(id)));
  });
}
// the tiles slide from where they were drawn to their new place (first, last, invert, play)
function tabFlip(move){
  const els = [...tabDrag.els.values()];
  const before = els.map(el => el.getBoundingClientRect());
  move();
  els.forEach(el => { el.style.transition = 'none'; el.style.transform = ''; });
  const after = els.map(el => el.getBoundingClientRect());
  const moved = els.filter((el, i) => {
    const a = before[i], b = after[i];
    if(Math.abs(a.left - b.left) < 1 && Math.abs(a.top - b.top) < 1 && Math.abs(a.width - b.width) < 1) return false;
    el.style.transformOrigin = '0 0';
    el.style.transform = `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${a.height / b.height})`;
    return true;
  });
  void document.body.offsetWidth; // the inverted place is drawn before the slide starts
  moved.forEach(el => { el.style.transition = 'transform .2s ease'; el.style.transform = ''; });
}
// a held tile near the top or bottom edge of the sheet's list scrolls it
function tabAutoScroll(){
  const d = tabDrag;
  const list = tabGrid('rest').parentElement;
  const r = list.getBoundingClientRect();
  d.speed = 0;
  if(list.scrollHeight > list.clientHeight && d.x >= r.left && d.x <= r.right){
    if(d.y >= r.top && d.y < r.top + TAB_EDGE) d.speed = -Math.max(2, (r.top + TAB_EDGE - d.y) / TAB_EDGE * 9);
    else if(d.y > r.bottom - TAB_EDGE && d.y < r.bottom + TAB_EDGE) d.speed = Math.max(2, Math.min(9, (d.y - r.bottom + TAB_EDGE) / TAB_EDGE * 9));
  }
  if(d.speed && !d.raf) d.raf = requestAnimationFrame(tabScrollStep);
}
function tabScrollStep(){
  const d = tabDrag;
  if(!d) return;
  d.raf = 0;
  if(!d.up || d.done || !d.speed) return;
  const list = tabGrid('rest').parentElement;
  const was = list.scrollTop;
  list.scrollTop += d.speed;
  if(list.scrollTop !== was) tabRetarget();
  d.raf = requestAnimationFrame(tabScrollStep);
}
function tabDrop(cancelled){
  const d = tabDrag;
  if(!d || d.done) return;
  if(!d.up) return tabDragStop(); // let go before the hold: an ordinary tap
  d.done = true;
  cancelAnimationFrame(d.raf);
  const order = cancelled ? d.origin : d.order;
  if(order.join() !== d.origin.join()) saveTabOrder(order);
  // the click that may follow the release must not open a tab or press a button under it
  const swallow = ev => { ev.stopPropagation(); ev.preventDefault(); };
  window.addEventListener('click', swallow, true);
  setTimeout(() => window.removeEventListener('click', swallow, true), 400);
  // the ghost settles into its slot, then the sheet is drawn again from the saved order
  const slot = d.els.get(d.id).getBoundingClientRect();
  const g = d.ghost;
  g.style.transition = 'translate .16s ease, scale .16s ease, width .16s ease, height .16s ease';
  g.classList.remove('tab-ghost--up');
  if(!cancelled){
    g.style.translate = `${slot.left}px ${slot.top}px`;
    g.style.width = slot.width + 'px';
    g.style.height = slot.height + 'px';
  }
  setTimeout(() => { g.remove(); tabDragStop(); render(); }, cancelled ? 0 : 170);
}
// the little «more below» arrow goes once the list is scrolled to its end
function tabSheetScrolled(el){
  const hint = document.getElementById('tabSheetHint');
  if(hint) hint.style.opacity = el.scrollTop + el.clientHeight >= el.scrollHeight - 4 ? '0' : '1';
}
function renderMoreMenu(){
  const order = tabOrder();
  const edit = state.tabEdit;
  const enter = tabSheetEnter;
  tabSheetEnter = false;
  // every tile can be held and dragged (tabPress); a tap opens it, except while rearranging
  const tile = id => {
    const [, label, ic, color] = tabById(id);
    const cur = tabNow() === id;
    const tone = edit ? 'bg-slate-900 text-slate-300 border-dashed border-slate-700'
      : cur ? 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20'
      : 'bg-slate-900 text-slate-400 border-slate-800';
    const dot = !edit && navBadge(id) ? `<span class="absolute top-2 left-2 w-2 h-2 rounded-full ${id === 'settings' ? 'bg-rose-500' : 'bg-indigo-500'}"></span>` : '';
    return `
      <button type="button" data-tab="${id}" ${edit ? '' : `onclick="navigateTo('${id}')"`} draggable="false"
        onpointerdown="tabPress(event,'${id}')" ontouchstart="tabTouchStart(event)" ontouchmove="tabTouchMove(event)"
        ontouchend="tabTouchEnd(event)" ontouchcancel="tabTouchEnd(event)" oncontextmenu="event.preventDefault()"
        class="${TAB_TILE} transition-all active:scale-95 ${tone}">
        ${color ? `<span class="flex" style="color:${color}">${fa(ic, 'text-base')}</span>` : fa(ic, 'text-base')}<span class="max-w-full truncate text-[10px] font-black leading-tight text-center px-1">${tabLabel(id, label)}</span>${dot}
      </button>`;
  };
  const rest = order.slice(BAR_SIZE);
  const body = edit ? `
      <p class="text-[10px] font-bold text-slate-500 leading-relaxed mb-3">هر تب رو نگه دار و بکش، هر جا خواستی ولش کن.</p>
      <p class="text-[10px] font-black text-slate-600 mb-2 px-1">نوار پایین</p>
      <div data-grid="bar" class="grid grid-cols-4 gap-2 mb-4">${order.slice(0, BAR_SIZE).map(tile).join('')}</div>
      <p class="text-[10px] font-black text-slate-600 mb-2 px-1">داخل بخش‌ها</p>
      <div class="tab-sheet-list tab-sheet-list--edit overflow-y-auto no-scrollbar"><div data-grid="rest" class="grid grid-cols-3 gap-2">${rest.map(tile).join('')}</div></div>
      <div class="flex gap-2 mt-4">
        <button type="button" onclick="resetTabOrder()" class="flex-1 py-3 bg-slate-900 border border-slate-800 rounded-2xl text-xs font-black text-slate-400">${fa('rotate-left', 'ml-1')} چیدمان پیش‌فرض</button>
        <button type="button" onclick="toggleTabEdit()" class="flex-1 py-3 bg-indigo-600 rounded-2xl text-xs font-black text-white shadow-lg shadow-indigo-950/60">تمام</button>
      </div>` : `
      <div class="relative">
        <div class="tab-sheet-list overflow-y-auto no-scrollbar" onscroll="tabSheetScrolled(this)"><div data-grid="rest" class="grid grid-cols-3 gap-2">${rest.map(tile).join('')}</div></div>
        ${rest.length > 6 ? `<div id="tabSheetHint" class="pointer-events-none absolute -bottom-3 inset-x-0 flex justify-center text-slate-600 transition-opacity">${fa('chevron-down', 'text-[10px]')}</div>` : ''}
      </div>`;
  return `
    <div class="modal-overlay fixed inset-0 z-40 bg-slate-950/70 backdrop-blur-sm" onclick="if(event.target===this) toggleMoreMenu()">
      <div role="dialog" aria-label="بخش‌ها" class="tab-sheet ${enter ? 'tab-sheet-enter' : ''} absolute inset-x-3 bg-slate-950 border border-slate-800 rounded-3xl p-4 shadow-2xl shadow-black/60">
        <div class="flex items-center justify-between mb-3 px-1">
          <h2 class="text-sm font-black text-white">${edit ? 'چیدمان تب‌ها' : 'بخش‌ها'}</h2>
          ${edit ? '' : `<button type="button" onclick="toggleTabEdit()" class="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-[10px] font-black text-slate-400 active:scale-95">${fa('pen', 'text-[9px]')} ویرایش</button>`}
        </div>
        ${body}
      </div>
    </div>`;
}

/* ---------- page frames ---------- */
function initialOf(email){ return esc(((email || '?').trim()[0] || '?').toUpperCase()); }
// the signed-in address isn't in the header any more (2026-12-07): it lives at the top of تنظیمات
function deskHeader({ icon, iconBox, title, sub, right = '' }){
  return `
    <header id="header" class="h-20 bg-slate-950/80 backdrop-blur-md border-b border-slate-800 px-8 flex items-center justify-between sticky top-0 z-10 shrink-0">
      <div class="flex items-center gap-4">
        ${icon ? `<div class="w-12 h-12 ${iconBox || 'bg-indigo-600/10 text-indigo-400'} rounded-2xl flex items-center justify-center">${fa(icon, 'text-xl')}</div>` : ''}
        <div>
          <h1 class="text-xl font-black text-white tracking-tight">${title}</h1>
          ${sub ? `<p class="text-xs text-slate-500 font-medium">${sub}</p>` : ''}
        </div>
      </div>
      <div class="flex items-center gap-6">${right}</div>
    </header>`;
}
function deskMain({ header, body, fab = '' }){
  return `
    <main class="flex-1 flex flex-col h-full overflow-hidden bg-slate-900/30">
      ${header}
      <div class="flex-1 overflow-y-auto p-8 custom-scrollbar" data-scroll="main">
        ${renderStatusBars()}
        ${body}
      </div>
      ${fab}
    </main>`;
}
const FAB_TONES = {
  indigo:'bg-indigo-600 hover:bg-indigo-500 text-white shadow-indigo-950/60',
  amber:'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-amber-950/60',
  rose:'bg-rose-600 hover:bg-rose-500 text-white shadow-rose-950/60',
};
function deskFab(onclick, tone = 'indigo', label = 'افزودن'){
  return `<button type="button" onclick="${onclick}" aria-label="${label}" class="fixed bottom-10 left-10 w-14 h-14 ${FAB_TONES[tone]} rounded-2xl shadow-2xl flex items-center justify-center transition-all transform hover:-translate-y-1 active:scale-95 group z-50">${fa('plus', 'text-xl transition-transform group-hover:rotate-90')}</button>`;
}
function mobFab(onclick, label = 'افزودن'){
  if(state.moreMenuOpen) return ''; // it would float over the «بخش‌ها» sheet
  return `<button type="button" onclick="${onclick}" aria-label="${label}" class="fixed bottom-24 left-6 w-14 h-14 bg-indigo-600 text-white rounded-2xl shadow-2xl shadow-indigo-950/80 flex items-center justify-center z-50 active:scale-90 transition-transform">${fa('plus', 'text-xl')}</button>`;
}
function mobHeader(left, right = '', cls = 'px-4 py-4 flex items-center justify-between'){
  return `<header id="header" class="sticky top-0 z-40 bg-slate-950/80 backdrop-blur-xl border-b border-slate-800/50 ${cls}">${left}${right}</header>`;
}
const mobTitle = (title, pill = '') => `<div class="flex items-center gap-3"><h1 class="text-lg font-black text-white">${title}</h1>${pill}</div>`;
const mobIconBtn = (ic, onclick, label, tone = 'plain') => tone === 'primary'
  ? `<button type="button" onclick="${onclick}" aria-label="${label}" class="w-9 h-9 flex items-center justify-center text-white bg-indigo-600 rounded-lg shadow-lg shadow-indigo-900/20">${fa(ic, 'text-xs')}</button>`
  : `<button type="button" onclick="${onclick}" aria-label="${label}" class="w-9 h-9 flex items-center justify-center text-slate-400 bg-slate-900 rounded-lg border border-slate-800">${fa(ic, 'text-xs')}</button>`;

/* offline, load failure and هوشواره outage: shown on every page, above its content */
function renderStatusBars(){
  let out = '';
  const pending = outbox.length, offline = isOfflineNow();
  if(offline || pending || usingLocalCopy){
    const count = pending ? ` · ${fd(pending)} تغییر در صف` : '';
    const text = offline ? `آفلاینی — تغییراتت روی گوشی نگه داشته می‌شن و با وصل شدن اینترنت ذخیره می‌شن${count}`
      : pending ? `در حال همگام‌سازی${count}…` : 'داری نسخه‌ی ذخیره‌شده روی دستگاه رو می‌بینی — در حال گرفتن تازه‌ترین داده‌ها…';
    out += `<div class="mb-6 bg-amber-500/10 border border-amber-500/20 rounded-2xl px-4 py-3 flex items-center gap-3 text-[11px] font-bold text-amber-400" role="status"><span class="w-2 h-2 bg-amber-500 rounded-full ${offline ? '' : 'animate-pulse'} shrink-0"></span><span>${text}</span></div>`;
  }
  if(loadError) out += `<div class="mb-6 bg-rose-500/10 border border-rose-500/20 rounded-2xl px-4 py-3 text-[11px] font-bold text-rose-400" role="alert">اتصال به دیتابیس برقرار نشد — اینترنتت رو چک کن و صفحه رو رفرش کن.</div>`;
  return out;
}
/* ---------- forms: shared atoms from the task editor reference ---------- */
const fieldLabel = text => `<label class="text-[10px] font-black text-slate-600 uppercase tracking-widest px-1">${text}</label>`;
const inputCls = 'w-full bg-slate-900 border border-slate-800 rounded-2xl p-4 text-sm text-slate-200 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500/50 focus:outline-none transition-all placeholder:text-slate-600';
const titleInputCls = () => isDesk()
  ? 'w-full bg-slate-900 border border-slate-800 rounded-2xl p-4 text-lg font-black text-white focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500/50 focus:outline-none transition-all'
  : 'w-full bg-slate-900 border border-slate-800 rounded-2xl p-4 text-sm font-black text-white focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500/50 focus:outline-none transition-all';
const textareaCls = () => `w-full bg-slate-900 border border-slate-800 rounded-2xl p-4 ${isDesk() ? 'text-xs' : 'text-[11px]'} text-slate-300 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500/50 transition-all min-h-[100px] resize-none leading-relaxed`;
const PRIORITY_SEG_ON = {
  desk:{ high:'bg-rose-500/20 text-rose-500 border border-rose-500/20', medium:'bg-amber-500/20 text-amber-500 border border-amber-500/20', low:'bg-slate-700/40 text-slate-300 border border-slate-600/40' },
  mob:{ high:'bg-rose-500 text-white shadow-lg shadow-rose-900/20', medium:'bg-amber-500 text-slate-950 shadow-lg shadow-amber-900/20', low:'bg-slate-700 text-white' },
};
const GRID_COLS = { 2:'grid-cols-2', 3:'grid-cols-3', 4:'grid-cols-4' };
/* three-way priority picker; `fn` is the handler name, called with the level */
function prioritySeg(current, fn, levels = ['high','medium','low'], labels = PRIORITY_LABEL){
  const d = isDesk();
  return `
    <div class="grid ${GRID_COLS[levels.length]} gap-1 p-1 bg-slate-900 border border-slate-800 ${d ? 'rounded-2xl' : 'rounded-xl'}">
      ${levels.map((lv, i) => `<button type="button" onclick="${fn}('${lv}')" class="py-2 ${d ? 'text-[10px] rounded-xl' : 'text-[9px] rounded-lg'} font-black ${current === lv ? PRIORITY_SEG_ON[d ? 'desk' : 'mob'][['high','medium','low'][i] || 'medium'] : 'text-slate-500 hover:bg-slate-800 transition-colors'}">${labels[lv]}</button>`).join('')}
    </div>`;
}
// one choice among several (cycle, kind, room…): the tag-chip look from the editor
function choiceChip(label, on, onclick, extra = ''){
  return `<button type="button" onclick="${onclick}" ${extra} class="px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors ${on ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/10' : 'bg-slate-800 text-slate-500 border-slate-700 hover:text-white'}">${label}</button>`;
}
const chipBox = inner => `<div class="flex flex-wrap gap-1.5 p-3 bg-slate-900 border border-slate-800 rounded-2xl min-h-[50px]">${inner}</div>`;
function switchBtn(on, onclick, label, tone = 'indigo'){
  const onCls = tone === 'rose' ? 'switch-on-rose' : 'switch-on';
  return `<button type="button" role="switch" aria-checked="${!!on}" aria-label="${label}" onclick="${onclick}" class="w-10 h-5 ${on ? onCls : 'switch-off'} rounded-full relative transition-colors shrink-0"><span class="absolute ${on ? 'left-1 bg-white' : 'right-1 bg-slate-400'} top-1 w-3 h-3 rounded-full"></span></button>`;
}
// a labelled on/off row, the way the settings reference lays out each notification switch
function toggleRow(title, sub, on, onclick, tone){
  return `
    <div class="flex items-center justify-between gap-4">
      <div><p class="text-sm font-black text-slate-200">${title}</p>${sub ? `<p class="text-[10px] text-slate-600">${sub}</p>` : ''}</div>
      ${switchBtn(on, onclick, sub || '', tone)}
    </div>`;
}
// one of a few options, drawn like the editor's priority picker in the neutral accent; cols: a grid of its own (2×2 on a phone)
function segmented(options, current, onclickFor, cols){
  const d = isDesk();
  return `
    <div class="grid ${cols || GRID_COLS[options.length] || 'grid-cols-4'} gap-1 p-1 bg-slate-900 border border-slate-800 ${d ? 'rounded-2xl' : 'rounded-xl'}">
      ${options.map(([v, l]) => `<button type="button" onclick="${onclickFor(v)}" class="py-2 ${d ? 'text-[10px] rounded-xl' : 'text-[9px] rounded-lg'} font-black ${current === v ? (d ? 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/20' : 'bg-indigo-600 text-white shadow-lg shadow-indigo-900/20') : 'text-slate-500 hover:bg-slate-800 transition-colors'}">${l}</button>`).join('')}
    </div>`;
}
/* one choice from a longer list, in place of the browser's own <select> menu. options: [value, label];
   onpick reads the value as this.dataset.v; prefix is shown on the closed box only */
function pickBox(id, options, current, onpick, label, prefix = ''){
  const open = state.pickOpen === id, cur = options.find(([v]) => v === current);
  return `
    <div class="pick" data-pick="${id}" onkeydown="pickKey(event)">
      <button type="button" class="pick-btn" aria-haspopup="listbox" aria-expanded="${open}" aria-label="${ea(label)}: ${ea(cur ? cur[1] : '')}" onclick="pickToggle('${id}')"><span dir="auto">${prefix}${esc(cur ? cur[1] : '')}</span>${fa('chevron-down')}</button>
      ${open ? `<div class="pick-menu custom-scrollbar" role="listbox" aria-label="${ea(label)}">${options.map(([v, l]) => `
        <button type="button" role="option" aria-selected="${v === current}" data-v="${ea(v)}" onclick="${onpick}; pickToggle('${id}')"><span dir="auto">${esc(l)}</span>${v === current ? fa('check') : ''}</button>`).join('')}</div>` : ''}
    </div>`;
}
function pickToggle(id){
  state.pickOpen = state.pickOpen === id ? null : id;
  render();
  const box = document.querySelector(`[data-pick="${id}"]`);
  const el = box && (state.pickOpen ? box.querySelector('[aria-selected="true"]') || box.querySelector('[role=option]') : box.querySelector('.pick-btn'));
  if(el) el.focus({ preventScroll:!state.pickOpen });
}
function pickClose(){ // no repaint: the tap that closes it may be on its way to another field
  state.pickOpen = null;
  document.querySelectorAll('.pick-menu').forEach(m => { m.previousElementSibling.setAttribute('aria-expanded', 'false'); m.remove(); });
}
function pickKey(e){
  const id = e.currentTarget.dataset.pick;
  if(state.pickOpen !== id){ if(e.key === 'ArrowDown'){ e.preventDefault(); pickToggle(id); } return; }
  if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); return pickToggle(id); }
  if(e.key === 'Tab') return void setTimeout(pickClose);
  if(e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  const all = [...e.currentTarget.querySelectorAll('[role=option]')], i = all.indexOf(document.activeElement);
  all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus();
}
document.addEventListener('click', e => { if(state.pickOpen && !e.target.closest('.pick')) pickClose(); });
function weekdayBtns(selected, onclickFor, tone = 'indigo', size = 'w-8 h-8'){
  const on = { indigo:'bg-indigo-600 text-white', amber:'bg-amber-500 text-slate-950', rose:'bg-rose-500 text-white' }[tone];
  return WEEKDAY_DISPLAY_ORDER.map(d => `<button type="button" onclick="${onclickFor(d)}" title="${WEEKDAYS_FA[d]}" aria-pressed="${selected.includes(d)}"
    class="${size} flex items-center justify-center rounded-lg text-[10px] font-black transition-all ${selected.includes(d) ? on : 'bg-slate-900 text-slate-500 hover:bg-slate-800'}">${WEEKDAYS_FA[d][0]}</button>`).join('');
}

/* Jalali month grid for picking one day, styled after the phone calendar
   reference. prev/next/pick name global handlers; dots marks days with tasks. */
function renderPickCalendar({ jy, jm, date, prev, next, pick, dots }){
  const monthLen = window.jalaali.jalaaliMonthLength(jy, jm);
  const firstG = window.jalaali.toGregorian(jy, jm, 1);
  const startOffset = (new Date(firstG.gy, firstG.gm - 1, firstG.gd).getDay() + 1) % 7;
  const todayJ = window.jalaali.toJalaali(new Date());
  const selJ = date ? window.jalaali.toJalaali(new Date(date + 'T00:00:00')) : null;
  const cells = [];
  for(let i = 0; i < startOffset; i++) cells.push('<span class="aspect-square"></span>');
  for(let d = 1; d <= monthLen; d++){
    const isToday = jy === todayJ.jy && jm === todayJ.jm && d === todayJ.jd;
    const isSel = selJ && jy === selJ.jy && jm === selJ.jm && d === selJ.jd;
    const friday = (startOffset + d - 1) % 7 === 6;
    const g = window.jalaali.toGregorian(jy, jm, d);
    const key = dateKey(new Date(g.gy, g.gm - 1, g.gd));
    const dot = dots && dots(key);
    cells.push(`<button type="button" onclick="${pick}(${jy},${jm},${d})" class="aspect-square flex items-center justify-center rounded-xl text-xs relative ${isSel ? 'font-black bg-indigo-600 text-white shadow-lg shadow-indigo-900/40' : `font-bold ${isToday ? 'bg-slate-800/50 border border-slate-700' : 'hover:bg-slate-800'} ${friday ? 'text-rose-500' : 'text-slate-200'}`}">${fd(d)}${dot ? `<span class="absolute bottom-1.5 w-1 h-1 ${isSel ? 'bg-white' : 'bg-indigo-400'} rounded-full"></span>` : ''}</button>`);
  }
  return `
    <div class="bg-slate-900/50 border border-slate-800 rounded-3xl p-4">
      <div class="flex items-center justify-between mb-4">
        <button type="button" onclick="${prev}()" aria-label="ماه قبل" class="w-9 h-9 flex items-center justify-center text-slate-400 bg-slate-900 rounded-lg border border-slate-800">${fa('chevron-right', 'text-xs')}</button>
        <span class="text-sm font-black text-white">${MONTHS_JALALI[jm - 1]} ${fd(jy)}</span>
        <button type="button" onclick="${next}()" aria-label="ماه بعد" class="w-9 h-9 flex items-center justify-center text-slate-400 bg-slate-900 rounded-lg border border-slate-800">${fa('chevron-left', 'text-xs')}</button>
      </div>
      <div class="grid grid-cols-7 gap-1 mb-4 text-center">
        ${['ش','ی','د','س','چ','پ','ج'].map((w, i) => `<span class="text-[9px] font-black ${i === 6 ? 'text-rose-400' : 'text-slate-600'} uppercase tracking-widest">${w}</span>`).join('')}
      </div>
      <div class="grid grid-cols-7 gap-1 text-center">${cells.join('')}</div>
    </div>`;
}

/* Gregorian month grid (week starts Saturday, like the Jalali one). y/m are the
   JS year and 0-based month; pick receives (y, m, d). Each day also shows its
   Jalali date in small type so both calendars stay readable. */
function renderGregPickCalendar({ y, m, date, prev, next, pick }){
  const monthLen = new Date(y, m + 1, 0).getDate();
  const startOffset = (new Date(y, m, 1).getDay() + 1) % 7;
  const today = dateKey(new Date());
  const cells = [];
  for(let i = 0; i < startOffset; i++) cells.push('<span class="aspect-square"></span>');
  for(let d = 1; d <= monthLen; d++){
    const key = dateKey(new Date(y, m, d));
    const isSel = key === date, isToday = key === today;
    const friday = (startOffset + d - 1) % 7 === 6;
    cells.push(`<button type="button" onclick="${pick}(${y},${m},${d})" class="aspect-square flex items-center justify-center rounded-xl text-xs ${isSel ? 'font-black bg-indigo-600 text-white shadow-lg shadow-indigo-900/40' : `font-bold ${isToday ? 'bg-slate-800/50 border border-slate-700' : 'hover:bg-slate-800'} ${friday ? 'text-rose-500' : 'text-slate-200'}`}" dir="ltr">${d}</button>`);
  }
  const j1 = window.jalaali.toJalaali(y, m + 1, 1), j2 = window.jalaali.toJalaali(y, m + 1, monthLen);
  const jLabel = j1.jm === j2.jm ? MONTHS_JALALI[j1.jm - 1] : `${MONTHS_JALALI[j1.jm - 1]}–${MONTHS_JALALI[j2.jm - 1]}`;
  return `
    <div class="bg-slate-900/50 border border-slate-800 rounded-3xl p-4">
      <div class="flex items-center justify-between mb-4">
        <button type="button" onclick="${prev}()" aria-label="ماه قبل" class="w-9 h-9 flex items-center justify-center text-slate-400 bg-slate-900 rounded-lg border border-slate-800">${fa('chevron-right', 'text-xs')}</button>
        <div class="text-center"><p class="text-sm font-black text-white">${MONTHS_GREG_FA[m]} ${fd(y)}</p><p class="text-[10px] text-slate-500 font-bold" dir="ltr">${new Date(y, m, 1).toLocaleString('en', { month:'long' })} · ${jLabel}</p></div>
        <button type="button" onclick="${next}()" aria-label="ماه بعد" class="w-9 h-9 flex items-center justify-center text-slate-400 bg-slate-900 rounded-lg border border-slate-800">${fa('chevron-left', 'text-xs')}</button>
      </div>
      <div class="grid grid-cols-7 gap-1 mb-4 text-center">
        ${['ش','ی','د','س','چ','پ','ج'].map((w, i) => `<span class="text-[9px] font-black ${i === 6 ? 'text-rose-400' : 'text-slate-600'} uppercase tracking-widest">${w}</span>`).join('')}
      </div>
      <div class="grid grid-cols-7 gap-1 text-center">${cells.join('')}</div>
    </div>`;
}

/* ---------- editors: drawer on desktop, full page on the phone ----------
   Every open editor carries .modal-overlay: the service worker's update reload
   and the reminder refresh both wait while one is on screen.
   The task editor reference is the only form in the set, so every editor uses
   its frame: header with title (and delete), labelled fields, save/cancel. */
function renderEditorFrame({ title, body, onClose, onSave, saveLabel = 'ذخیره', onDelete, extraHead = '', inline }){
  if(isDesk()){
    const aside = `
      <aside class="${inline ? 'modal-overlay w-[520px] shrink-0 h-full relative z-30' : 'absolute inset-y-0 left-0 w-[520px] max-w-full'} bg-slate-950 border-r border-slate-800 flex flex-col overflow-hidden shadow-2xl" role="dialog" aria-label="${ea(title)}">
        <header class="h-20 border-b border-slate-800 px-8 flex items-center justify-between shrink-0 bg-slate-950">
          <h2 class="text-base font-black text-white">${title}</h2>
          <div class="flex items-center gap-2">
            ${extraHead}
            ${onDelete ? `<button type="button" onclick="${onDelete}" aria-label="حذف" class="w-9 h-9 rounded-xl border border-slate-800 text-slate-500 hover:text-rose-500 hover:border-rose-500/50 transition-all flex items-center justify-center">${fa('trash-can', 'text-sm')}</button>` : ''}
            <button type="button" onclick="${onClose}" aria-label="بستن" class="text-slate-600 hover:text-white transition-colors">${fa('xmark', 'text-xl')}</button>
          </div>
        </header>
        <div class="flex-1 overflow-y-auto p-8 custom-scrollbar space-y-8" data-scroll="editor">${body}</div>
        <div class="p-8 border-t border-slate-800 bg-slate-950 flex items-center gap-4 shrink-0">
          <button type="button" onclick="${onSave}" class="flex-1 py-4 bg-indigo-600 hover:bg-indigo-500 text-white rounded-2xl font-black shadow-lg shadow-indigo-900/40 transition-all">${saveLabel}</button>
          <button type="button" onclick="${onClose}" class="px-6 py-4 bg-slate-900 hover:bg-slate-800 text-slate-400 rounded-2xl font-black transition-all">انصراف</button>
        </div>
      </aside>`;
    return inline ? aside : `<div class="modal-overlay fixed inset-0 z-[60] bg-slate-950/60 backdrop-blur-sm" onclick="if(event.target===this) ${onClose}">${aside}</div>`;
  }
  return `
    <div class="modal-overlay fixed inset-0 z-[60] bg-slate-950 overflow-y-auto" role="dialog" aria-label="${ea(title)}">
      <header class="sticky top-0 z-40 bg-slate-950/80 backdrop-blur-xl border-b border-slate-800/50 px-4 py-4 flex items-center justify-between">
        <div class="flex items-center gap-3">
          <button type="button" onclick="${onClose}" aria-label="بازگشت" class="w-9 h-9 flex items-center justify-center text-slate-400 bg-slate-900 rounded-lg border border-slate-800">${fa('arrow-right', 'text-xs')}</button>
          <h1 class="text-base font-black text-white">${title}</h1>
        </div>
        <div class="flex items-center gap-2">
          ${extraHead}
          ${onDelete ? `<button type="button" onclick="${onDelete}" aria-label="حذف" class="w-9 h-9 flex items-center justify-center text-rose-500 bg-rose-500/10 rounded-lg border border-rose-500/20">${fa('trash-can', 'text-xs')}</button>` : ''}
        </div>
      </header>
      <main class="safe-area-bottom-sm p-4">
        <div class="space-y-6">${body}</div>
        <div class="mt-10 pb-10">
          <button type="button" onclick="${onSave}" class="w-full py-4 bg-indigo-600 text-white rounded-2xl font-black shadow-2xl shadow-indigo-900/40 active:scale-[0.98] transition-all">${saveLabel}</button>
          <button type="button" onclick="${onClose}" class="w-full py-4 mt-3 bg-slate-900 text-slate-500 rounded-2xl font-black border border-slate-800">انصراف</button>
        </div>
      </main>
    </div>`;
}
const field = (label, inner, cls = 'space-y-2') => `<div class="${cls}">${label ? fieldLabel(label) : ''}${inner}</div>`;

/* small question cards (time spent, cost, picker…): centred on desktop, a sheet on the phone */
function renderDialog({ title, body, footer = '', onClose, wide, line }){
  const d = isDesk();
  return `
    <div class="modal-overlay fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-sm ${d ? 'flex items-center justify-center p-8' : ''}" onclick="if(event.target===this) ${onClose}">
      <div role="dialog" aria-label="${ea(title)}" class="${d ? `w-full ${wide ? 'max-w-2xl' : 'max-w-md'} rounded-3xl max-h-[85vh]` : 'absolute inset-x-0 bottom-0 rounded-t-3xl max-h-[88vh] pb-[max(20px,env(safe-area-inset-bottom))]'} bg-slate-950 border border-slate-800 shadow-2xl flex flex-col overflow-hidden">
        <header class="px-6 py-5 border-b border-slate-800 flex items-center justify-between shrink-0">
          <h3 class="text-sm font-black text-white">${title}</h3>
          <button type="button" onclick="${onClose}" aria-label="بستن" class="text-slate-600 hover:text-white transition-colors">${fa('xmark', 'text-lg')}</button>
        </header>
        <div class="p-6 overflow-y-auto custom-scrollbar space-y-6">${body}</div>
        ${footer ? `<div class="px-6 pb-6 ${line ? 'pt-4 border-t border-slate-800' : ''} flex items-center gap-3 shrink-0">${footer}</div>` : ''}
      </div>
    </div>`;
}
const dlgPrimary = (label, onclick, attrs = '') => `<button type="button" onclick="${onclick}" ${attrs} class="flex-1 py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-black transition-all disabled:opacity-50">${label}</button>`;
const dlgSecondary = (label, onclick, attrs = '') => `<button type="button" onclick="${onclick}" ${attrs} class="px-6 py-3 bg-slate-900 hover:bg-slate-800 text-slate-400 rounded-xl text-xs font-black transition-all">${label}</button>`;

/* copy a text for pasting elsewhere (ایده، پرامپت، خلاصهٔ هفته); older Android WebViews
   copy through a selected textarea. true on success; a failure shows its own error toast */
async function copyText(text, toast){
  try{
    await navigator.clipboard.writeText(text);
  }catch(_e){
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false;
    try{ ok = document.execCommand('copy'); }catch(_e2){}
    ta.remove();
    if(!ok){ showSaveError('کپی نشد — متن رو دستی انتخاب و کپی کن.'); return false; }
  }
  if(toast) showInfoToast(toast);
  return true;
}

/* ---------- toasts ---------- */
function toastFrame(inner, tone = ''){
  return `<div class="fixed z-[80] ${isDesk() ? 'bottom-10 left-1/2 -translate-x-1/2' : 'bottom-24 inset-x-4'} ${tone === 'error' ? 'bg-rose-950/90 border-rose-500/30 text-rose-200' : 'bg-slate-900/95 border-slate-700 text-slate-200'} border backdrop-blur-xl rounded-2xl px-4 py-3 shadow-2xl flex items-center gap-3 text-xs font-bold" role="status">${inner}</div>`;
}
function renderUndoToast(){
  return toastFrame(`<span class="flex-1">${esc(state.undoToast.message)}</span>
    <button type="button" onclick="triggerUndo()" class="bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-1.5 rounded-lg text-[10px] font-black">واگرد</button>
    <button type="button" onclick="dismissUndoToast()" aria-label="بستن" class="text-slate-500 hover:text-white">${fa('xmark')}</button>`);
}
function renderSaveErrorToast(){
  return toastFrame(`${fa('triangle-exclamation', 'text-rose-400')}<span class="flex-1">${esc(state.saveError.message)}</span>
    <button type="button" onclick="dismissSaveError()" aria-label="بستن" class="text-rose-300 hover:text-white">${fa('xmark')}</button>`, 'error');
}
// a toast's tone (showInfoToast's opts.tone): the colour of its icon here, and of the TV's notice (tvNotice)
const TOAST_TONE_TEXT = { ok:'text-emerald-400', info:'text-indigo-400', warn:'text-amber-400', error:'text-rose-400', muted:'text-slate-400' };
function renderInfoToast(){
  const t = state.infoToast;
  return toastFrame(`${fa(t.icon || 'circle-check', TOAST_TONE_TEXT[t.tone] || TOAST_TONE_TEXT.ok)}<span class="flex-1">${esc(t.message)}</span>
    <button type="button" onclick="dismissInfoToast()" aria-label="بستن" class="text-slate-500 hover:text-white">${fa('xmark')}</button>`);
}

/* ---------- render ---------- */
const DESKTOP_VIEWS = {
  today:() => renderTodayDesktop(), tasks:() => renderTasksDesktop(), calendar:() => renderCalendarDesktop(),
  english:() => renderEnglishDesktop(), ideas:() => renderDaftarDesktop(), projects:() => renderProjectsDesktop(), prompts:() => renderPromptsDesktop(),
  purchases:() => renderPurchasesDesktop(), subscriptions:() => renderSubscriptionsDesktop(), wins:() => renderWinsDesktop(),
  mother:() => renderMotherDesktop(), repairs:() => renderRepairsDesktop(), settings:() => renderSettingsDesktop(),
  archive:() => renderArchiveDesktop(),
  lock:() => renderLockDesktop(), tools:() => renderToolsDesktop(),
};
const MOBILE_VIEWS = {
  today:() => renderTodayMobile(), tasks:() => renderTasksMobile(), calendar:() => renderCalendarMobile(),
  english:() => renderEnglishMobile(), ideas:() => renderDaftarMobile(), projects:() => renderProjectsMobile(), prompts:() => renderPromptsMobile(),
  purchases:() => renderPurchasesMobile(), subscriptions:() => renderSubscriptionsMobile(), wins:() => renderWinsMobile(),
  mother:() => renderMotherMobile(), repairs:() => renderRepairsMobile(), settings:() => renderSettingsMobile(),
  archive:() => renderArchiveMobile(),
  lock:() => renderLockMobile(), tools:() => renderToolsMobile(),
};
function renderOverlays(){
  const desk = isDesk();
  return [
    nbOverlays(), // «دفتر»: under the rest, a task made from a line opens over it
    // on the tasks page the desktop editor is part of the page, not a drawer
    state.taskEditor && (!desk || state.view !== 'tasks') && !tasksLocked() ? renderTaskEditor() : '',
    state.recurringEditor && !tasksLocked() ? renderRecurringEditorModal() : '',
    state.subscriptionEditor && !vaultHides('subscriptions') ? renderSubscriptionEditorModal() : '',
    state.purchaseEditor && !vaultHides('purchases') ? renderPurchaseEditorModal() : '',
    state.newPurchaseOpen ? renderNewPurchaseModal() : '',
    projectOverlays(),
    state.promptEditor && !vaultHides('prompts') ? renderPromptEditorModal() : '',
    state.winEditor && !vaultHides('wins') ? renderWinEditorModal() : '',
    state.motherEditor ? renderMotherEditorModal() : '',
    state.repairEditor && !vaultHides('home_repairs') ? renderRepairEditorModal() : '',
    state.newRepairOpen && !vaultHides('home_repairs') ? renderNewRepairModal() : '',
    state.maintEditor && !vaultHides('home_maintenance') ? renderMaintEditorModal() : '',
    state.enHwEditor && !vaultHides('english_homework') ? renderEnglishHwEditorModal() : '',
    state.enSplitAsk && !vaultHides('english_homework') ? renderEnglishSplitAsk() : '',
    state.enMissAsk && !vaultHides('english_misses') ? renderEnMissAsk() : '',
    state.repairDoneModal && !vaultHides('home_repairs') ? renderRepairDoneModal() : '',
    state.moveTaskPicker && !tasksLocked() ? renderMoveTaskPicker() : '',
    state.restorePreview ? renderRestoreModal() : '',
    state.reportOpen ? renderReportModal() : '',
    state.taskCompletionModal && (state.taskCompletionModal.chunkId ? !vaultHides('english_chunks') : !tasksLocked()) ? renderTaskCompletionModal() : '',
    state.tvApprove ? renderTvApprove() : '',
    state.vaultGive ? renderVaultGive() : '',
    state.streakPanel ? renderStreakPanel() : '',
    state.winSos && !vaultHides('wins') ? renderWinSos() : '',
    toolOverlays(),
    lockOverlays(),
    !desk && state.moreMenuOpen ? renderMoreMenu() : '',
    state.undoToast ? renderUndoToast() : '',
    state.saveError ? renderSaveErrorToast() : '',
    state.infoToast && !state.saveError && !state.undoToast ? renderInfoToast() : '',
  ].join('');
}
/* A repaint replaces every element, so anything that was scrolled — desktop
   panes, the phone's full-screen editors and sheets (they scroll inside their
   own overlay), horizontal chip rows, the page itself — would jump back to the
   top on each tap (picking a day in the editor's calendar, ticking a task…).
   Every scrolled element is remembered by its data-scroll name, or else by its
   class list and position among elements with the same classes, and put back
   after the repaint; a page change (resetScrollOnRender) starts at the top. */
function scrollKeys(){
  const seen = {};
  return [...document.querySelectorAll('#app *')].map(el => {
    if(el.dataset.scroll) return ['d:' + el.dataset.scroll, el];
    const cls = 'c:' + el.className;
    seen[cls] = (seen[cls] || 0) + 1;
    return [cls + '#' + seen[cls], el];
  });
}
function saveScrolls(){
  const out = { els:{}, win: window.scrollY };
  scrollKeys().forEach(([key, el]) => { if(el.scrollTop || el.scrollLeft) out.els[key] = [el.scrollTop, el.scrollLeft]; });
  return out;
}
function restoreScrolls(saved){
  // a page change starts at the top, except what stays the same from page to page (data-scroll-keep: the
  // desktop side menu, which on a short window scrolls and jumped back up on every item picked in it)
  const pageChange = resetScrollOnRender;
  resetScrollOnRender = false;
  const keys = Object.keys(saved.els);
  if(keys.length) scrollKeys().forEach(([key, el]) => {
    const pos = saved.els[key];
    if(pos && (!pageChange || 'scrollKeep' in el.dataset)){ el.scrollTop = pos[0]; el.scrollLeft = pos[1]; }
  });
  if(pageChange) return;
  if(window.scrollY !== saved.win) window.scrollTo(0, saved.win);
}
function render(){
  if(mfaWaiting) return; // the code screen (ui-security.js) stays until the code is right
  if(tabDragging()) return; // a «بخش‌ها» tile is being dragged: tabDrop draws everything once it lands
  if(realtimeHandling) return renderSoon(); // a burst of realtime changes is drawn once
  const ev = window.event;
  const byUser = !!(ev && USER_EVENT_TYPES.has(ev.type));
  // a finger is down: the tap must land on what it touched (index.html, pressing)
  if(!byUser && !renderThroughPress && pressing()){ renderAfterPress = true; return; }
  renderAfterPress = false;
  if(preservedFieldFocused() && !byUser){ renderDeferred = true; return; }
  renderDeferred = false;
  scheduleSnapshot();
  if(IN_WIDGET_APP) return widgetRender(); // the phone's hidden page for its widgets (ui-widget.js): nothing to draw
  widgetSchedule();
  const app = document.getElementById('app');
  // boot renders (push status, backups) can arrive before the first data load
  if(!state.tasks){ app.innerHTML = `<div class="min-h-screen flex items-center justify-center text-xs font-bold text-slate-500">در حال بارگذاری…</div>`; return; }
  // the Google TV app is one dashboard (ui-tv.js); the remote's place in its list survives the repaint
  if(IN_TV_APP){
    // the highlight stays at its place (tvFocusSave): a ticked task moves down to «done», the next one takes its spot
    const focus = tvFocusSave();
    const tvScrolls = saveScrolls();
    document.body.className = 'text-slate-100 bg-slate-950 overflow-hidden';
    app.innerHTML = vaultScreen(renderTv() + tvNotice());
    tvAfterRender(); // the due list's last page needs its room before its scroll comes back
    restoreScrolls(tvScrolls);
    tvFocusRestore(focus);
    tvAfterRender();
    tvSyncNative();
    return;
  }
  const scrolls = saveScrolls();
  const desk = isDesk();
  document.body.className = desk ? 'text-slate-100 overflow-hidden' : 'text-slate-100 bg-slate-950 selection:bg-indigo-500/30';
  const view = (desk ? DESKTOP_VIEWS : MOBILE_VIEWS)[state.view] || (desk ? DESKTOP_VIEWS : MOBILE_VIEWS).today;
  // a repaint rebuilds every field; the one being typed in gets its focus and caret back
  const ae = document.activeElement;
  const focusId = ae && ae.id && /^(INPUT|TEXTAREA)$/.test(ae.tagName) ? ae.id : null;
  let caret = null;
  try{ if(focusId) caret = [ae.selectionStart, ae.selectionEnd]; }catch(_e){}
  const note = nbBeforeRender(); // «دفتر» (ui-notes.js): its editor outlives the repaint
  // vaultScreen: the last check that no sealed value (صندوق رمزدار) is ever drawn
  app.innerHTML = vaultScreen(desk
    ? `<div class="flex h-screen">${renderSidebar()}${view()}</div>${renderOverlays()}${state.view === 'today' ? renderTodayPrintSheet() : ''}`
    : `${view()}${state.taskEditor && !tasksLocked() ? '' : renderMobileNav()}${renderOverlays()}${state.view === 'today' ? renderTodayPrintSheet() : ''}`);
  restoreScrolls(scrolls);
  nbAfterRender(note);
  syncBackGuard();
  if(focusId){
    const el = document.getElementById(focusId);
    if(el && el !== document.activeElement){
      el.focus({ preventScroll:true });
      try{ if(caret && caret[0] != null) el.setSelectionRange(caret[0], caret[1]); }catch(_e){}
    }
  }
}

/* ---------- sign-in (no screen in the reference: built from its form parts) ---------- */
function toggleLoginPassword(btn){
  const input = document.getElementById('loginPassword');
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  btn.innerHTML = fa(show ? 'eye-slash' : 'eye', 'text-xs');
  btn.setAttribute('aria-label', show ? 'پنهان کردن رمز' : 'نمایش رمز');
}
function renderLogin(){
  if(IN_TV_APP) return renderTvLogin(); // no keyboard to speak of: a QR code the phone approves
  if(IN_WIDGET_APP) return widgetSignIn(); // the widgets' hidden page: the session the app was handed
  loginShown = true;
  appStarted = false; // an early-painted local copy must not render over the form
  appBooted = false;
  document.body.className = 'text-slate-100 bg-slate-950';
  document.getElementById('app').innerHTML = `
    <div class="min-h-screen flex items-center justify-center p-4">
      <form class="w-full max-w-sm bg-slate-950 border border-slate-800 rounded-3xl p-8 space-y-6 shadow-2xl" onsubmit="submitLogin(event)">
        <div class="flex items-center gap-3">
          ${madarLogo()}
          <div>
            <span class="text-2xl font-black text-white tracking-tight">مَدار</span>
            <p class="text-[10px] text-slate-500 font-medium">برای دیدن برنامه‌هات وارد شو</p>
          </div>
        </div>
        <div class="space-y-1.5">${fieldLabel('ایمیل')}<input id="loginEmail" type="email" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required dir="ltr" class="${inputCls}"></div>
        <div class="space-y-1.5">${fieldLabel('رمز عبور')}<div class="relative"><input id="loginPassword" type="password" autocomplete="current-password" required dir="ltr" class="${inputCls} pr-12"><button type="button" onclick="toggleLoginPassword(this)" aria-label="نمایش رمز" class="absolute right-3 top-1/2 -translate-y-1/2 p-2 text-slate-600 hover:text-white transition-all">${fa('eye', 'text-xs')}</button></div></div>
        <button type="submit" id="loginSubmit" class="w-full py-4 bg-indigo-600 hover:bg-indigo-500 text-white rounded-2xl font-black shadow-lg shadow-indigo-900/40 transition-all disabled:opacity-50">ورود</button>
        <div class="text-[11px] font-bold text-rose-400 min-h-[1em]" id="loginError" role="alert"></div>
      </form>
    </div>`;
}
