/* the layout of «ابزارها» at the current window size: every ready tool with awkward data, in every view, the builder and the form.
     await import('/tests/ui-harness/tools-layout.js').then(m => m.run())      → [] when nothing sticks out, overlaps or sits crooked
   Open the harness without keep=1. */
const g = s => (0, eval)(s), wait = ms => new Promise(r => setTimeout(r, ms));
const name = el => `${el.tagName.toLowerCase()}«${(el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28)}»`;
function audit(where, out){
  const say = (what, el) => out.add(`${where} · ${what} · ${name(el)}`), app = document.querySelector('#app');
  const dlg = [...app.querySelectorAll('.modal-overlay')].pop(), root = dlg || app;
  if(document.documentElement.scrollWidth > innerWidth) say('page wider than the screen', root);
  const box = el => el.getBoundingClientRect(), seen = el => { const r = box(el); return r.width > 0 && r.height > 0; };
  const slides = el => { for(let p = el.parentElement; p && p !== app; p = p.parentElement) if(/auto|scroll|hidden/.test(getComputedStyle(p).overflowX)) return true; return false; };
  audit.seen = (audit.seen || 0) + root.querySelectorAll('.tool-item, [id^="tl-"]').length;
  root.querySelectorAll('*').forEach(el => {
    if(!seen(el) || el.closest('svg') || el.closest('#sidebar, nav')) return;
    const r = box(el), cs = getComputedStyle(el);
    if((r.left < -1 || r.right > innerWidth + 1) && !slides(el) && cs.position !== 'fixed') say('off the screen', el);
    if(el.scrollWidth > el.clientWidth + 1 && cs.overflowX === 'visible' && cs.display !== 'inline' && el.clientWidth && !el.matches('.-m-2, [class*="-ml-"], [class*="-mr-"]') && !el.querySelector('.-m-2, [class*="-ml-"], [class*="-mr-"]')) say(`content ${el.scrollWidth - el.clientWidth}px too wide`, el);
    if(el.matches('button') && cs.overflow === 'hidden') [...el.children].forEach(k => { const b = box(k); if(b.top < r.top - .5 || b.bottom > r.bottom + .5 || b.left < r.left - .5 || b.right > r.right + .5) say('cut off', el); });
    const kids = [...el.children].filter(k => seen(k) && !/absolute|fixed/.test(getComputedStyle(k).position));
    if(cs.display === 'flex' && cs.flexDirection === 'row' && kids.length > 1){
      const one = kids.every(k => Math.abs((box(k).top + box(k).bottom) / 2 - (box(kids[0]).top + box(kids[0]).bottom) / 2) < box(kids[0]).height);
      if(one && cs.alignItems === 'center') kids.forEach(k => { const d = Math.abs((box(k).top + box(k).bottom) / 2 - (box(kids[0]).top + box(kids[0]).bottom) / 2); if(d > 1.2) say(`crooked by ${d.toFixed(1)}px`, k); });
      kids.forEach((k, i) => kids.slice(i + 1).forEach(n => { const a = box(k), b = box(n); const x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); if(x > 1.5 && y > 1.5 && !/-m/.test(k.className + n.className)) say(`overlaps ${name(n)}`, k); }));
    }
    if(cs.display === 'grid') { const rows = {}; kids.forEach(k => (rows[Math.round(box(k).top)] = rows[Math.round(box(k).top)] || []).push(k));
      const tops = Object.keys(rows).map(Number).sort((a, b) => a - b); tops.forEach((t, i) => { if(i && t - tops[i - 1] < 6) say('grid row out of line', rows[t][0]); }); }
  });
  // cards of one column start and end together
  const cards = [...root.querySelectorAll('.tool-item')].filter(seen), by = {};
  cards.forEach(c => (by[Math.round(box(c).right / 40)] = by[Math.round(box(c).right / 40)] || []).push(c));
  Object.values(by).forEach(l => { if(new Set(l.map(c => Math.round(box(c).right))).size > 1) say('cards not in one line', l[0]); });
  const heads = [...root.querySelectorAll('[data-scroll="tl-board"] > section')].map(s => s.children[1]).filter(Boolean);
  if(new Set(heads.map(h => Math.round(box(h).top))).size > 1) say('columns start at different heights', heads[0]);
}
const LONG = 'یه اسم خیلی خیلی بلند که باید بره خط بعد و کارت رو بلند کنه ولی چیزی رو جابه‌جا نکنه', WORD = 'Pneumonoultramicroscopicsilicovolcanoconiosis';
export async function run(){
  const out = new Set(), state = g('state'), today = g('dateKey(new Date())');
  // the English question opens by itself over every page: shut, or it alone would be looked at
  window.enMaybeAskMisses = () => {}; state.enMissAsk = null; g('render()');
  if(document.querySelector('#app .modal-overlay')) return ['something else is open over the page: nothing was checked'];
  audit.seen = 0;
  const fill = tool => { const list = tool.cfg.mode === 'list'; for(let i = 0; i < 14; i++){ const v = {}; tool.cfg.fields.forEach((f, n) => { if(i % 5 === 4 && n) return; v[f.id] = { text:[f.label, LONG, WORD, 'کوتاه'][(i + n) % 4], number:[3, 1250000, 7.5, 98765][i % 4], check:i % 3 !== 0, rate:1 + i % 5, date:g('addDaysKey')(today, i - 4), time:'08:30', long:i % 2 ? LONG + ' ' + LONG : '', choice:f.options && f.options.length ? (i % 6 === 5 ? null : f.options[i % f.options.length].id) : null }[f.type]; });
      state.toolEntries.push({ id:`lay-${tool.id}-${i}`, toolId:tool.id, createdAt:new Date(Date.now() - i * 6e7).toISOString(), v, day:list ? null : g('addDaysKey')(today, -Math.floor(i / 2)), done:!!tool.cfg.done && i % 4 === 3, doneDay:tool.cfg.done && i % 4 === 3 ? today : null, every:tool.cfg.cycle ? 7 : null, last:tool.cfg.cycle ? g('addDaysKey')(today, i - 9) : null, past:[], taskId:null }); } };
  for(const i of [...Object.keys(g('TL_KINDS')).map(k => `'${k}'`), ...g('TL_STARTS').keys()]){
    g(`startTool(${i})`); const label = state.tlBuild.name || state.tlBuild.title;
    for(const full of [false, true]){
      g(`startTool(${i})`); const mode = full ? 'پر' : 'ساده';
      if(!full && !state.tlBuild.cfg.fields.length){ audit(`${label} سازندهٔ خالی`, out); g(`tlAddField('long')`); }
      if(!full && g('tlKind(state.tlBuild.cfg)') === 'tick'){ g('tlTimes(3); tlTickMany(true)'); audit(`${label} چند تیک`, out); }
      if(full) g(`['choice','number','rate','date','time','check','long'].forEach(t => { if(!tlOfType(state.tlBuild.cfg, t).length) tlAddField(t); })`);
      g(`state.tlBuild.name = state.tlBuild.name || 'آزمایش'; Object.keys(TL_VIEWS).forEach(v => { if(tlPossible(state.tlBuild.cfg)[v] && !state.tlBuild.cfg.views.includes(v)) tlVToggle(v); })`);
      for(const f of [...state.tlBuild.cfg.fields]){ g(`tlB({ open:'${f.id}' })`); audit(`${label}/${mode} سازنده`, out); }
      g(`tlB({ look:true })`); audit(`${label}/${mode} سازنده، آیکون`, out); g(`tlB({ look:false })`);
      if(full) for(const k of Object.keys(g('TL_DOES'))) if(k !== 'cycle' && g(`TL_DOES['${k}'][3](state.tlBuild.cfg) && !TL_DOES['${k}'][4](state.tlBuild.cfg)`)){ g(`tlDo('${k}')`); audit(`${label}/${mode} قابلیت ${k}`, out); }
      for(const a of ['field', 'do']){ g(`tlB({ open:null, add:'${a}' })`); audit(`${label}/${mode} برگهٔ ${a}`, out); }
      g(`tlB({ add:null })`);
      if(!g('isDesk()')){ g(`tlB({ see:true })`); audit(`${label}/${mode} پیش‌نمایش`, out); }
      g(`saveToolBuild(); state.infoToast = null`);
      const tool = g('tlTool')(state.tlOpen);
      audit(`${label}/${mode} خالی`, out); fill(tool);
      for(const v of tool.cfg.views){ g(`tlSetUi('${tool.id}', { view:'${v}', doneOpen:true })`); await wait(0); audit(`${label}/${mode}/${v}`, out); }
      g(`openToolEntry('${tool.id}', 'lay-${tool.id}-1')`); audit(`${label}/${mode} فرم`, out); g('closeToolEntry()');
      state.toolEntries = state.toolEntries.filter(e => e.toolId !== tool.id); state.tools = state.tools.filter(t => t.id !== tool.id); state.tlOpen = null;
    }
  }
  g('closeTool()'); audit('ابزارها', out); g('state.tlArrange = true; render()'); audit('چیدمان', out); g('state.tlArrange = false; openToolGallery()'); audit('گالری', out); g('closeToolGallery()');
  if(!g('isDesk()')) for(const n of ['toggleMoreMenu()', 'toggleTabEdit()']){ g(n); audit('بخش‌ها', out); } g('state.moreMenuOpen = state.tabEdit = false; window.__kept = state.tools; state.tools = []; render()'); audit('هنوز هیچ ابزاری', out); g('state.tools = window.__kept; render()');
  return audit.seen > 500 ? [...out] : [`only ${audit.seen} pieces of the tools were looked at`, ...out];
}
