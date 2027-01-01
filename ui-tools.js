/* ---------- مدار UI: ابزارها ----------
   The user's own small sections, put together from ready pieces instead of being built one by one.
   It starts from one of five kinds (TL_KINDS: a daily tick, a counter, a list, things that come round, a daily
   log); a kind is only a starting config, worked out again from the config itself (tlKind), never stored.
   A tool answers three questions, and its config (`cfg`) holds the answers:
     1. what do I write down?   cfg.fields  (text, number, choice, …) and cfg.mode:
                                'list' = things in a list, 'log' = something that belongs to a day
     2. how do I see it?        cfg.views   (list, board, month, chart)
     3. what does it do itself? cfg.<block> (done, cycle, task, reset, once, quick, goal, stats, brief, remind, ring, span);
                                with a few ticks a day each tick has its own hour (field.remind) instead of cfg.remind
   No formulas and no «if this then that» on purpose: a job that needs those gets a section of its own.
   Two tables (sql/tools.sql): tools (name, config) and tool_entries (data) — both sealed (vault.js); a
   piece the user takes away is only hidden (`off`), so what was written with it is still there. */
const TL_COLORS = ['#e24e50', '#ffb700', '#d9783a', '#7fbf6a', '#22c7dd', '#8b8cf0', '#e06bb0', '#c9c9d1'];
const TL_ICONS = ['shapes', 'book', 'film', 'music', 'gamepad', 'seedling', 'droplet', 'mug-hot', 'utensils', 'moon', 'sun', 'person-running',
  'dumbbell', 'bicycle', 'car', 'plane', 'suitcase', 'cart-shopping', 'wallet', 'coins', 'handshake', 'gift', 'users', 'paw',
  'house', 'plug', 'shirt', 'camera', 'palette', 'graduation-cap', 'pen-nib', 'laptop', 'star', 'heart', 'bolt', 'flag',
  'tooth', 'pills', 'bed', 'broom', 'brain', 'hands-praying', 'apple-whole', 'fire', 'phone', 'stopwatch', 'list-check', 'square-check'];
const TL_TYPES = {
  text:['متن', 'font', 'اسم، نویسنده'], number:['عدد', 'hashtag', 'مبلغ، وزن'], choice:['انتخاب', 'list-ul', 'یکی از گزینه‌های خودت'],
  check:['تیک', 'square-check', 'شد یا نشد'], rate:['امتیاز', 'star', 'یک تا پنج ستاره'], date:['تاریخ', 'calendar', 'سررسید، خرید'],
  time:['ساعت', 'clock', 'چه ساعتی'], long:['یادداشت', 'align-right', 'متن بلند'],
};
const TL_VIEWS = { list:['فهرست', 'list'], board:['ستونی', 'table-columns'], month:['ماه', 'calendar-days'], chart:['نمودار', 'chart-simple'] };
const TL_AGG = { sum:'جمع', avg:'میانگین', max:'بیشترین', count:'تعداد', streak:'روز پشت سر هم' };
const TL_PERIOD = { day:'روز', week:'هفته', month:'ماه' };
const TL_SCOPE = { list:{ open:'بازها', month:'این ماه', all:'همه' }, log:{ week:'این هفته', month:'این ماه', all:'همه' } };

/* ---------- small helpers ---------- */
const tlUid = () => 'f' + Math.random().toString(36).slice(2, 9);
const tlTool = id => (state.tools || []).find(t => t.id === id);
const tlEntry = id => (state.toolEntries || []).find(e => e.id === id);
const tlEntriesOf = id => (state.toolEntries || []).filter(e => e.toolId === id);
const tlFields = cfg => cfg.fields.filter(f => !f.off);
const tlField = (cfg, id) => cfg.fields.find(f => f.id === id && !f.off);
const tlOfType = (cfg, ...types) => tlFields(cfg).filter(f => types.includes(f.type));
// a log of nothing but ticks: no form at all, a tap on the square (or on a day) is the whole job
const tlTickOnly = cfg => cfg.mode === 'log' && tlFields(cfg).length > 0 && tlFields(cfg).every(f => f.type === 'check');
// the ticks that sit open on the tool's page for today
const tlTicks = cfg => cfg.mode === 'log' && cfg.once ? tlOfType(cfg, 'check') : [];
const tlKind = cfg => cfg.mode === 'list' ? (cfg.cycle ? 'cycle' : 'list') : tlTickOnly(cfg) ? 'tick' : cfg.quick && tlFields(cfg).length === 1 ? 'count' : 'log';
// a few ticks a day: each one is reminded of on its own
const tlEach = cfg => { const t = tlTicks(cfg); return t.length > 1 ? t : []; };
const tlRingTicks = cfg => tlEach(cfg).filter(f => f.remind);
const tlRings = cfg => JSON.stringify([cfg.remind, tlRingTicks(cfg).map(f => [f.id, f.remind])]);
// is there anything to write that the page itself doesn't take?
const tlNeedsForm = cfg => !['tick', 'count'].includes(tlKind(cfg)) || (tlKind(cfg) === 'count' && !cfg.once);
// an un-ticked day keeps its empty row; it is not something to show or count
const tlShown = tool => { const all = tlEntriesOf(tool.id); return tlTickOnly(tool.cfg) ? all.filter(e => tlFields(tool.cfg).some(f => e.v[f.id])) : all; };
const tlOpts = f => (f.options || []).filter(o => !o.off);
const tlHas = v => v !== undefined && v !== null && v !== '' && v !== false;
const tlColor = c => /^#[0-9a-f]{6}$/i.test(c || '') ? c : TL_COLORS[0];
const tlIcon = i => TL_ICONS.includes(i) ? i : 'shapes';
function tlParse(v){
  const s = toEnDigits(String(v == null ? '' : v)).replace(/[٬,\s]/g, '').replace(/[٫/]/g, '.');
  if(!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}
function tlNum(n){
  if(n == null || !Number.isFinite(n)) return '—';
  const [a, b] = String(Math.round(Math.abs(n) * 10) / 10).split('.');
  return (n < 0 ? '−' : '') + fd(a.replace(/\B(?=(\d{3})+(?!\d))/g, '٬') + (b ? '٫' + b : ''));
}
// a calendar day is about 36px wide: big sums are cut to thousands (ه) and millions (م); the day's own list has the full number
const tlShort = n => n >= 999500 ? `${tlNum(Math.round(n / 1e5) / 10)}\u202fم` : n >= 10000 ? `${fd(Math.round(n / 1000))}\u202fه` : tlNum(n >= 100 ? Math.round(n) : Math.round(n * 10) / 10);
const tlUnit = (n, f) => `${tlNum(n)}${f && f.unit ? ' ' + esc(f.unit) : ''}`;
function tlDayName(key){
  const n = daysUntil(key);
  return n === 0 ? 'امروز' : n === -1 ? 'دیروز' : n === 1 ? 'فردا' : jDate(key, window.jalaali.toJalaali(new Date(key + 'T00:00:00')).jy !== window.jalaali.toJalaali(new Date()).jy);
}
// what a card is called: its first written text, else its first value in words
function tlTitle(tool, e){
  const f = tlOfType(tool.cfg, 'text').find(x => tlHas(e.v[x.id]));
  if(f) return e.v[f.id];
  const g = tlFields(tool.cfg).find(x => tlHas(e.v[x.id]));
  return g ? tlWords(g, e.v[g.id]) : 'بی‌اسم';
}
const tlTitleField = (cfg, e) => tlOfType(cfg, 'text').find(x => tlHas(e.v[x.id]));
function tlWords(f, v){
  if(f.type === 'number') return `${tlNum(v)}${f.unit ? ' ' + f.unit : ''}`;
  if(f.type === 'choice') return ((f.options || []).find(o => o.id === v) || {}).label || '';
  if(f.type === 'rate') return `${fd(v)} از ۵`;
  if(f.type === 'date') return tlDayName(v);
  if(f.type === 'time') return fd(v);
  if(f.type === 'check') return f.label;
  return String(v);
}

/* ---------- days, periods, dues ---------- */
function tlPeriodStart(period, day = dateKey(new Date())){
  if(period === 'day') return day;
  const d = new Date(day + 'T00:00:00');
  if(period === 'week') return addDaysKey(day, -((d.getDay() + 1) % 7)); // the week starts on Saturday
  const j = window.jalaali.toJalaali(d), g = window.jalaali.toGregorian(j.jy, j.jm, 1);
  return dateKey(new Date(g.gy, g.gm - 1, g.gd));
}
// the day an entry counts for: its own day in a log, the day it was finished in a list
const tlCountDay = (tool, e) => tool.cfg.mode === 'log' ? e.day : e.doneDay;
// where an entry sits on the month page: its day, or the first date written on it
function tlPlaceDay(tool, e){
  if(tool.cfg.mode === 'log') return e.day;
  const f = tlOfType(tool.cfg, 'date')[0];
  return f ? e.v[f.id] : null;
}
// «تا چند هفته»: { last: its last day, day: which day of it today is, total, left, over }, or null
function tlSpan(cfg){
  if(!cfg.span) return null;
  const total = cfg.span.weeks * 7, last = addDaysKey(cfg.span.from, total - 1), left = daysUntil(last);
  return { last, total, left, day:Math.min(total, Math.max(1, total - left)), over:left < 0 };
}
const tlOver = cfg => !!(tlSpan(cfg) || {}).over;
function tlNextDue(e){ return e.last ? addDaysKey(e.last, e.every) : dateKey(new Date(e.createdAt)); }
// the nearest thing an open entry waits for: { n: days left, day }, or null
function tlDue(tool, e){
  if(tool.cfg.mode !== 'list' || e.done) return null;
  const out = [], span = tlSpan(tool.cfg);
  if(span && span.over) return null;
  if(tool.cfg.cycle && e.every && !(span && tlNextDue(e) > span.last)) out.push({ day:tlNextDue(e), lead:0, cycle:true });
  tlOfType(tool.cfg, 'date').forEach(f => { if(f.lead != null && e.v[f.id]) out.push({ day:e.v[f.id], lead:f.lead, field:f.id }); });
  if(!out.length) return null;
  return out.map(d => ({ ...d, n:daysUntil(d.day) })).sort((a, b) => (a.n - a.lead) - (b.n - b.lead))[0];
}
const tlIsDue = d => !!d && d.n <= d.lead;
const tlDueText = d => d.n < 0 ? `${fd(-d.n)} روز گذشته` : d.n === 0 ? 'امروز' : d.n === 1 ? 'فردا' : `${fd(d.n)} روز دیگه`;
// a day of a log counts as kept when something is written on it — with a تیک in the tool, when it's ticked
function tlDayKept(tool, entries, day){
  const mine = entries.filter(e => e.day === day), ticks = tlOfType(tool.cfg, 'check');
  return mine.some(e => !ticks.length || ticks.some(f => e.v[f.id]));
}
function tlStreak(tool, entries){
  let day = dateKey(new Date()), n = 0;
  if(!tlDayKept(tool, entries, day)) day = addDaysKey(day, -1); // today isn't over yet
  while(tlDayKept(tool, entries, day)){ n++; day = addDaysKey(day, -1); }
  return n;
}
function tlAgg(agg, field, entries){
  if(agg === 'count') return entries.length;
  const nums = entries.map(e => e.v[field]).filter(v => typeof v === 'number');
  if(!nums.length) return agg === 'sum' ? 0 : null;
  if(agg === 'max') return Math.max(...nums);
  const sum = nums.reduce((a, b) => a + b, 0);
  return agg === 'avg' ? sum / nums.length : sum;
}
function tlGoal(tool, entries){
  const g = tool.cfg.goal;
  if(!g || !(g.target > 0)) return null;
  const from = tlPeriodStart(g.period), to = dateKey(new Date());
  const ticks = tool.cfg.mode === 'log' && !g.field ? tlOfType(tool.cfg, 'check') : [];
  const inside = entries.filter(e => { const d = tlCountDay(tool, e); return d && d >= from && d <= to && (!ticks.length || ticks.some(f => e.v[f.id])); });
  const value = ticks.length ? new Set(inside.map(e => e.day)).size : tlAgg(g.field ? 'sum' : 'count', g.field, inside);
  return { value, target:g.target, period:g.period, max:g.dir === 'max', field:g.field ? tlField(tool.cfg, g.field) : ticks.length && g.period !== 'day' ? { unit:'بار' } : null,
    ok: g.dir === 'max' ? value <= g.target : value >= g.target, part: Math.min(1, value / g.target) };
}
function tlStat(tool, entries, s){
  if(s.agg === 'streak') return { text:fd(tlStreak(tool, entries)), label:TL_AGG.streak };
  const f = s.field ? tlField(tool.cfg, s.field) : null;
  const from = ['week', 'month'].includes(s.scope) ? tlPeriodStart(s.scope) : null;
  const rows = entries.filter(e => s.scope === 'open' ? !e.done : !from || (tlCountDay(tool, e) || '') >= from);
  if(s.agg === 'count' && tlTickOnly(tool.cfg)) return { text:fd(new Set(rows.map(e => e.day)).size), label:{ week:'روز توی این هفته', month:'روز توی این ماه' }[s.scope] || 'روز تا حالا' };
  const n = tlAgg(s.agg, s.field, rows);
  return { text: n == null ? '—' : f ? tlUnit(n, f) : tlNum(n), label:`${s.agg === 'count' ? 'تعداد' : `${TL_AGG[s.agg]} ${esc(f ? f.label : '')}`} · ${(TL_SCOPE[tool.cfg.mode] || {})[s.scope] || ''}` };
}

/* ---------- a config made safe: nothing points at a piece that isn't there ---------- */
function tlPossible(cfg){
  return { list:true, board:tlOfType(cfg, 'choice').length > 0, month:cfg.mode === 'log' || tlOfType(cfg, 'date').length > 0,
    chart:cfg.mode === 'log' && tlOfType(cfg, 'number', 'rate').length > 0 };
}
/* What comes back from the server or a restored backup is data, not trusted markup: ids go into onclick="…",
   so only plain ids, days, times and numbers get past here and toolEntryFromRow. */
const tlSafeId = id => typeof id === 'string' && /^[a-z0-9]{1,24}$/i.test(id);
const tlSafeDay = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
const tlSafeNum = (n, or = null) => typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : or;
const tlSafeTime = t => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? t : null;
function tlFix(raw){
  const cfg = { icon:'shapes', color:TL_COLORS[0], mode:'list', ...(raw || {}) };
  cfg.mode = cfg.mode === 'log' ? 'log' : 'list';
  cfg.color = tlColor(cfg.color); cfg.icon = tlIcon(cfg.icon);
  cfg.fields = (Array.isArray(cfg.fields) ? cfg.fields : []).filter(f => f && tlSafeId(f.id) && Object.hasOwn(TL_TYPES, f.type));
  cfg.fields.forEach(f => {
    f.label = String(f.label == null ? '' : f.label);
    if(f.type === 'choice') f.options = (Array.isArray(f.options) ? f.options : []).filter(o => o && tlSafeId(o.id)).map(o => ({ ...o, label:String(o.label == null ? '' : o.label), color:tlColor(o.color) }));
    if(f.type === 'date') f.lead = tlSafeNum(f.lead);
    if('remind' in f && !(f.type === 'check' && tlSafeTime(f.remind))) delete f.remind;
  });
  cfg.remind = tlSafeTime(cfg.remind); cfg.ring = cfg.ring === true;
  cfg.span = cfg.span && tlSafeDay(cfg.span.from) ? { from:cfg.span.from, weeks:Math.min(104, Math.max(1, Math.round(tlSafeNum(cfg.span.weeks, 4)))) } : null;
  if(cfg.cycle) cfg.cycle = { days:Math.max(1, Math.round(tlSafeNum(cfg.cycle.days, 7))) };
  if(cfg.quick) cfg.quick = { field:cfg.quick.field, step:tlSafeNum(cfg.quick.step, 1) || 1 };
  if(cfg.goal) cfg.goal = { field:cfg.goal.field || null, target:tlSafeNum(cfg.goal.target, 1), period:Object.hasOwn(TL_PERIOD, cfg.goal.period) ? cfg.goal.period : 'day', dir:cfg.goal.dir === 'max' ? 'max' : 'min' };
  if(cfg.mode === 'log' && (tlTickOnly(cfg) || (cfg.quick && (tlField(cfg, cfg.quick.field) || {}).type === 'check'))) cfg.once = true;
  const can = tlPossible(cfg), list = cfg.mode === 'list';
  cfg.views = [...new Set(cfg.views || [])].filter(v => Object.hasOwn(TL_VIEWS, v) && can[v]); // the first one is what the page opens on
  if(!cfg.views.length) cfg.views = ['list'];
  if(list){ cfg.once = false; cfg.quick = null; if(cfg.cycle) cfg.done = false; else cfg.span = null; if(!cfg.done) cfg.reset = false; }
  else { cfg.done = cfg.reset = cfg.task = false; cfg.cycle = null; }
  if(cfg.quick && !(tlField(cfg, cfg.quick.field) && tlField(cfg, cfg.quick.field).type === 'number')) cfg.quick = null; // a tick needs no button of its own
  if(cfg.goal && cfg.goal.field && !tlField(cfg, cfg.goal.field)) cfg.goal = { ...cfg.goal, field:null };
  if(cfg.goal && list && !cfg.done) cfg.goal = null; // a list counts what was finished
  cfg.stats = (Array.isArray(cfg.stats) ? cfg.stats : []).filter(s => s && Object.hasOwn(TL_AGG, s.agg) && (['count', 'streak'].includes(s.agg) || tlField(cfg, s.field)) && (s.agg !== 'streak' || !list));
  return cfg;
}

/* ---------- rows ---------- */
let toolsTableReady = false;
function tlJson(s){ try{ return typeof s === 'string' ? JSON.parse(s) : s; }catch(_e){ return null; } }
const toolFromRow = r => ({ id:r.id, name:r.name || '', cfg:tlFix(tlJson(r.config)), position:r.position || 0, createdAt:r.created_at });
function toolEntryFromRow(r){
  const d = tlJson(r.data) || {}, v = {};
  // a value is a line of text, a number or a tick; nothing else is ever drawn
  Object.entries(d.v || {}).forEach(([k, x]) => { if(tlSafeId(k) && ['string', 'number', 'boolean'].includes(typeof x)) v[k] = x; });
  return { id:r.id, toolId:r.tool_id, createdAt:r.created_at, v, day:tlSafeDay(d.day), done:!!d.done, doneDay:tlSafeDay(d.doneDay),
    every:Math.round(tlSafeNum(d.every, 0)) || null, last:tlSafeDay(d.last), past:(Array.isArray(d.past) ? d.past : []).filter(tlSafeDay), taskId:d.taskId || null, onDay:tlSafeDay(r.on_day), ticked:Array.isArray(r.ticked) ? r.ticked : null };
}
/* all the server may know (send-push/tools-today.ts) — when, never what: kind, brief, remind_at, until (the last day of
   «تا چند هفته»), ring (a notification or the phone's alarm), remind_ticks (a tick's hour by its random id, no name) and an entry's on_day and ticked (those ids) */
const toolRow = t => ({ name:t.name, config:JSON.stringify(t.cfg), position:t.position, remind_at:t.cfg.remind || null, kind:t.cfg.mode, brief:!!t.cfg.brief, ring:t.cfg.ring,
  until:(tlSpan(t.cfg) || {}).last || null, remind_ticks:tlRingTicks(t.cfg).length ? tlRingTicks(t.cfg).map(f => ({ id:f.id, at:f.remind })) : null });
const tlTickedIds = (tool, e) => tool && tlRingTicks(tool.cfg).length ? tlEach(tool.cfg).filter(f => e.v[f.id]).map(f => f.id) : null;
// a list: the day the entry's turn starts; a log: its day, once it counts as kept
function tlOnDay(tool, e){
  if(!tool) return null;
  if(tool.cfg.mode === 'log') return e.day && tlDayKept(tool, [e], e.day) ? e.day : null;
  const due = tlDue(tool, e);
  return due ? addDaysKey(due.day, -due.lead) : null;
}
function toolEntryRow(e){
  const { v, day, done, doneDay, every, last, past, taskId } = e;
  e.onDay = tlOnDay(tlTool(e.toolId), e); e.ticked = tlTickedIds(tlTool(e.toolId), e);
  return { data:JSON.stringify({ v, day, done, doneDay, every, last, past, taskId }), on_day:e.onDay, ticked:e.ticked };
}
// a tool's new shape can move the day its old entries wait for
function tlOnDaySync(tool){
  tlEntriesOf(tool.id).forEach(e => {
    const on_day = tlOnDay(tool, e), was = e.onDay || null, had = e.ticked || null;
    const ticked = e.day === dateKey(new Date()) ? tlTickedIds(tool, e) : had; // only today's ticks are ever asked for
    if(on_day === was && JSON.stringify(ticked) === JSON.stringify(had)) return;
    e.onDay = on_day; e.ticked = ticked;
    tlSend(() => sb.from('tool_entries').update({ on_day, ticked }).eq('id', e.id), () => { const x = tlEntry(e.id); if(x) Object.assign(x, { onDay:was, ticked:had }); });
  });
}
function loadToolRows(){
  const ask = q => Promise.resolve(q).catch(error => ({ data:null, error }));
  return Promise.all([
    ask(sb.from('tools').select('*').order('position').order('created_at')),
    ask(selectAllRows(() => sb.from('tool_entries').select('*').order('created_at', { ascending:true }).order('id', { ascending:true }))),
  ]);
}
function applyToolRows([tools, entries]){
  try{
    if(tools.error) throw tools.error;
    if(entries.error) throw entries.error;
    state.tools = tools.data.map(toolFromRow);
    tlSort();
    state.toolEntries = entries.data.map(toolEntryFromRow);
    toolsTableReady = true;
  } catch(e){
    console.error('load tools failed', e);
    if(!state.tools) state.tools = [];
    if(!state.toolEntries) state.toolEntries = [];
  }
}
const tlSort = () => state.tools.sort((a, b) => a.position - b.position || String(a.createdAt).localeCompare(String(b.createdAt)));
function registerToolsSync(channel){
  const wire = (table, key, from) => registerRealtimeSync(channel, table, {
    onInsert(row){ if(state[key].some(x => x.id === row.id)) return; state[key].push(from(row)); if(key === 'tools') tlSort(); render(); },
    onUpdate(row){ const x = state[key].find(y => y.id === row.id); if(!x) return; Object.assign(x, from(row)); if(key === 'tools') tlSort(); render(); },
    onDelete(old){ state[key] = state[key].filter(x => x.id !== old.id); render(); },
  });
  wire('tools', 'tools', toolFromRow);
  wire('tool_entries', 'toolEntries', toolEntryFromRow);
}
/* Writes go out one after another: «+» tapped three times is an insert and two updates of the same row,
   and an update that overtakes its insert would land on nothing. */
let tlLine = Promise.resolve();
function tlSend(make, rollback){
  tlLine = tlLine.then(() => persist(make(), { rollback })).catch(e => console.error('tools write', e));
  return tlLine;
}
const tlCopy = e => JSON.parse(JSON.stringify(e));
function tlAddEntry(toolId, patch){
  const e = { id:uid(), toolId, createdAt:new Date().toISOString(), v:{}, day:null, done:false, doneDay:null, every:null, last:null, past:[], taskId:null, ...patch };
  state.toolEntries.push(e);
  const row = { id:e.id, tool_id:toolId, created_at:e.createdAt, ...toolEntryRow(e) };
  tlSend(() => sb.from('tool_entries').insert(row), () => { state.toolEntries = state.toolEntries.filter(x => x.id !== e.id); });
  return e;
}
function tlSaveEntry(e, before){
  const row = toolEntryRow(e);
  tlSend(() => sb.from('tool_entries').update(row).eq('id', e.id), () => { const x = tlEntry(e.id); if(x) Object.assign(x, before); });
}
function tlChange(e, patch){
  const before = tlCopy(e);
  Object.assign(e, patch);
  tlSaveEntry(e, before);
  return before;
}

/* ---------- actions on entries ---------- */
function tlBack(e, before, linked){
  return () => { const x = tlEntry(e.id); if(x) tlChange(x, before); if(linked) completeLinkedTask(linked, false); };
}
function tlToggleDone(id){
  const e = tlEntry(id), tool = e && tlTool(e.toolId);
  if(!tool) return;
  const done = !e.done, linked = done && linkedOpenTask(e.taskId);
  const before = tlChange(e, { done, doneDay: done ? dateKey(new Date()) : null });
  if(linked) completeLinkedTask(linked.id, true);
  if(done) showUndoToast(`«${tlTitle(tool, e)}» انجام شد`, tlBack(e, before, linked && linked.id)); else render();
}
function tlCycleDone(id){
  const e = tlEntry(id), tool = e && tlTool(e.toolId);
  if(!tool || !e.every) return;
  const today = dateKey(new Date()), linked = linkedOpenTask(e.taskId);
  if(e.last === today){ // ticked by mistake: back to the turn before
    const past = e.past.filter(d => d !== today);
    tlChange(e, { last:past[past.length - 1] || null, past });
    return render();
  }
  const before = tlChange(e, { last:today, past:[...e.past, ...(e.last && !e.past.includes(e.last) ? [e.last] : []), today].slice(-60) });
  if(linked) completeLinkedTask(linked.id, true);
  showUndoToast(`ثبت شد — دفعهٔ بعد ${tlDayName(tlNextDue(e))}`, tlBack(e, before, linked && linked.id));
}
function tlReset(toolId){
  const done = tlEntriesOf(toolId).filter(e => e.done);
  if(!done.length) return;
  const back = done.map(e => [e, tlChange(e, { done:false, doneDay:null })]);
  showUndoToast(`${fd(done.length)} مورد از نو باز شد`, () => back.forEach(([e, before]) => tlBack(e, before)()));
}
async function tlToToday(id){
  const e = tlEntry(id), tool = e && tlTool(e.toolId);
  if(!tool) return;
  if(linkedOpenTask(e.taskId)) return navigateTo('today');
  const task = { id:uid(), title:tlTitle(tool, e), notes:'', done:false, completedAt:null, tagIds:[], priority:'medium', subtasks:[],
    date:dateKey(new Date()), durationMin:null, actualMin:null, recurringTemplateId:null };
  state.tasks.unshift(taggerTag(task));
  tlChange(e, { taskId:task.id });
  showInfoToast('به کارهای امروز اضافه شد');
  render();
  const { error } = await sb.from('tasks').insert({ id:task.id, title:task.title, notes:null, priority:'medium', date:task.date, done:false, tags_auto:true });
  if(error) return writeFailed('send tool entry to today', error);
  await taggerStore(task);
}
// its امروز task was ticked (or un-ticked): the entry follows (index.html, syncHomeJobsFromTask)
const tlBeforeTask = {};
function tlTaskSync(t){
  const e = (state.toolEntries || []).find(x => x.taskId === t.id), tool = e && tlTool(e.toolId);
  if(!tool || vaultHides('tool_entries')) return;
  const today = dateKey(new Date());
  if(t.done){
    if(tool.cfg.cycle && e.every) tlBeforeTask[t.id] = tlChange(e, { last:today, past:[...e.past, today].slice(-60) });
    else if(tool.cfg.done && !e.done) tlBeforeTask[t.id] = tlChange(e, { done:true, doneDay:today });
  } else if(tlBeforeTask[t.id]){ tlChange(e, tlBeforeTask[t.id]); delete tlBeforeTask[t.id]; }
}
const pendingToolEntryTimers = {}, pendingToolTimers = {};
function tlDeleteEntry(id){
  const i = state.toolEntries.findIndex(e => e.id === id);
  if(i === -1) return;
  const [gone] = state.toolEntries.splice(i, 1), tool = tlTool(gone.toolId);
  state.tlEd = null;
  const back = () => { if(!tlEntry(id)) state.toolEntries.splice(Math.min(i, state.toolEntries.length), 0, gone); };
  showUndoToast(`«${tool ? tlTitle(tool, gone) : ''}» حذف شد`, () => { clearTimeout(pendingToolEntryTimers[id]); delete pendingToolEntryTimers[id]; back(); render(); });
  deferDelete(pendingToolEntryTimers, id, async () => {
    delete pendingToolEntryTimers[id];
    tlSend(() => sb.from('tool_entries').delete().eq('id', id), back);
  });
}
function tlDeleteTool(id){
  const i = state.tools.findIndex(t => t.id === id);
  if(i === -1) return;
  const [gone] = state.tools.splice(i, 1), entries = tlEntriesOf(id), wasOpen = state.tlOpen;
  state.toolEntries = state.toolEntries.filter(e => e.toolId !== id);
  state.tlOpen = null; state.tlBuild = null;
  if(viewHistory[viewHistory.length - 1] === 'tools') viewHistory.pop();
  const back = () => { if(tlTool(id)) return; state.tools.splice(Math.min(i, state.tools.length), 0, gone); state.toolEntries.push(...entries); };
  showUndoToast(`«${gone.name}» با ${fd(entries.length)} ثبتش حذف شد`, () => { clearTimeout(pendingToolTimers[id]); delete pendingToolTimers[id]; back(); state.tlOpen = wasOpen; render(); });
  deferDelete(pendingToolTimers, id, async () => {
    delete pendingToolTimers[id];
    tlSend(() => sb.from('tools').delete().eq('id', id), back); // its entries go with it (on delete cascade)
  });
}
/* the quick button: +1 on today's number — one row a day, however many taps */
function tlQuick(toolId, dir = 1){
  const tool = tlTool(toolId), q = tool && tool.cfg.quick, f = q && tlField(tool.cfg, q.field);
  if(!f) return;
  const today = dateKey(new Date()), e = tlEntriesOf(toolId).filter(x => x.day === today).pop();
  const step = (q.step > 0 ? q.step : 1) * dir, now = e && typeof e.v[f.id] === 'number' ? e.v[f.id] : 0;
  const next = Math.max(0, Math.round((now + step) * 100) / 100);
  if(e) tlChange(e, { v:{ ...e.v, [f.id]:next } }); else if(next > 0) tlAddEntry(toolId, { day:today, v:{ [f.id]:next } });
  render();
}
const tlQuickNow = (tool, entries) => { const q = tool.cfg.quick, today = dateKey(new Date()); return entries.filter(e => e.day === today).reduce((a, e) => { const v = e.v[q.field]; return typeof v === 'number' ? a + v : a; }, 0); };
/* a tick of a day, on or off with one tap: today's from the page, any past day's from the month */
const tlTicked = (toolId, fid, day) => tlEntriesOf(toolId).some(e => e.day === day && e.v[fid]);
function tlTick(toolId, fid, day = dateKey(new Date())){
  if(day > dateKey(new Date())) return showInfoToast('این روز هنوز نیومده', { icon:'circle-info', tone:'info' });
  const rows = tlEntriesOf(toolId).filter(e => e.day === day), on = rows.filter(e => e.v[fid]), last = rows[rows.length - 1];
  if(on.length) on.forEach(e => tlChange(e, { v:{ ...e.v, [fid]:false } }));
  else if(last) tlChange(last, { v:{ ...last.v, [fid]:true } });
  else tlAddEntry(toolId, { day, v:{ [fid]:true } });
  render();
}
function tlFlip(id, fid){ const e = tlEntry(id); if(!e) return; tlChange(e, { v:{ ...e.v, [fid]:!e.v[fid] } }); render(); }
// every tick in «ابزارها» is this square
const tlBox = (on, c = '#7fbf6a', big = false) => `<span class="${big ? 'w-10 h-10 rounded-xl text-lg' : 'w-6 h-6 rounded-lg text-[10px]'} border-2 flex items-center justify-center shrink-0 ${on ? '' : 'border-slate-600'}" ${on ? `style="background-color:${c};border-color:${c};color:#0a0a0a"` : ''}>${on ? fa('check') : ''}</span>`;

/* ---------- the entry form ---------- */
function openToolEntry(toolId, id, preset = {}){
  const tool = tlTool(toolId), e = id && tlEntry(id);
  if(!tool) return;
  const day = tool.cfg.mode === 'log' ? (e ? e.day : preset.day || dateKey(new Date())) : null;
  // one a day: a day that already has its entry opens that one
  if(!e && tool.cfg.once){ const same = tlEntriesOf(toolId).find(x => x.day === day); if(same) return openToolEntry(toolId, same.id); }
  state.tlDayList = null;
  state.tlEd = { toolId, id: e ? e.id : null, v: e ? tlCopy(e.v) : { ...(preset.v || {}) }, day, every: e ? e.every : tool.cfg.cycle ? tool.cfg.cycle.days : null, last: e ? e.last : null, cal:null, keep:preset.v || {}, added:preset.added };
  state.infoToast = null; // it would lie over the form's buttons
  tlFields(tool.cfg).forEach(f => { if(f.type === 'number' && typeof state.tlEd.v[f.id] === 'number') state.tlEd.v[f.id] = String(state.tlEd.v[f.id]); });
  render();
  if(!e && !preset.quiet) tlEdFocus(tool);
}
// a new one starts with its name being typed
function tlEdFocus(tool){ const f = tlFields(tool.cfg)[0]; if(f && ['text', 'number'].includes(f.type)) focusEl(`tl-in-${f.id}`); }
function closeToolEntry(){ state.tlEd = null; render(); }
function tlEdSet(fid, v, draw){ if(!state.tlEd) return; state.tlEd.v[fid] = v; if(draw) render(); }
const tlEdPick = (fid, v) => tlEdSet(fid, state.tlEd.v[fid] === v ? null : v, true);
function tlEdDay(day){
  const ed = state.tlEd, tool = tlTool(ed.toolId);
  if(!ed.id && tool.cfg.once){ const same = tlEntriesOf(ed.toolId).find(x => x.day === day); if(same) return openToolEntry(ed.toolId, same.id); }
  ed.day = day; ed.cal = null; render();
}
/* one calendar for every date on the page: ed.cal says whose it is ('day', 'last' or a field) */
function tlCalToggle(which){
  const ed = state.tlEd;
  if(ed.cal && ed.cal.which === which) ed.cal = null;
  else {
    const key = which === 'day' ? ed.day : which === 'last' ? ed.last : ed.v[which];
    const j = window.jalaali.toJalaali(new Date((key || dateKey(new Date())) + 'T12:00:00'));
    ed.cal = { which, jy:j.jy, jm:j.jm };
  }
  render();
}
function tlCalMove(n){ const c = state.tlEd.cal; c.jm += n; if(c.jm < 1){ c.jm = 12; c.jy--; } if(c.jm > 12){ c.jm = 1; c.jy++; } render(); }
const tlCalPrev = () => tlCalMove(-1), tlCalNext = () => tlCalMove(1);
function tlCalPick(y, m, d){
  const ed = state.tlEd, g = window.jalaali.toGregorian(y, m, d), key = dateKey(new Date(g.gy, g.gm - 1, g.gd)), which = ed.cal.which;
  if((which === 'day' || which === 'last') && key > dateKey(new Date())) return showInfoToast('این روز هنوز نیومده', { icon:'circle-info', tone:'info' });
  if(which === 'day') return tlEdDay(key);
  if(which === 'last') ed.last = key; else ed.v[which] = key;
  ed.cal = null; render();
}
function saveToolEntry(more){
  const ed = state.tlEd, tool = ed && tlTool(ed.toolId);
  if(!tool) return;
  const old = ed.id && tlEntry(ed.id), v = old ? { ...old.v } : {};
  for(const f of tlFields(tool.cfg)){
    let x = ed.v[f.id];
    if(typeof x === 'string') x = x.trim();
    if(f.type === 'number'){ x = tlParse(x); if(Number.isNaN(x)) return showInfoToast(`«${f.label}» باید عدد باشه`, { icon:'triangle-exclamation', tone:'warn' }); }
    if(tlHas(x)) v[f.id] = x; else delete v[f.id];
  }
  const first = tlOfType(tool.cfg, 'text')[0];
  if(tool.cfg.mode === 'list' && first && !tlHas(v[first.id])) { showInfoToast(`«${first.label}» رو بنویس`, { icon:'pen', tone:'info' }); return focusEl(`tl-in-${first.id}`); }
  if(!tlFields(tool.cfg).some(f => tlHas(v[f.id]))) return showInfoToast('هنوز چیزی ننوشتی', { icon:'pen', tone:'info' });
  const keep = ed.keep;
  state.tlEd = null;
  if(old) tlChange(old, { v, day:ed.day, every:ed.every, last:ed.last });
  else tlAddEntry(tool.id, { v, day:ed.day, every:ed.every, last:ed.last });
  if(!more) return render();
  // the next one of the same column or choice, straight away
  tlOfType(tool.cfg, 'choice').forEach(f => { if(v[f.id]) keep[f.id] = v[f.id]; });
  openToolEntry(tool.id, null, { v:keep, added:tlTitle(tool, { v }) });
}
const tlPickBtn = (text, set, open, onclick, ic = 'calendar') => `<button type="button" onclick="${onclick}" aria-expanded="${!!open}" class="w-full flex items-center justify-between gap-2 bg-slate-900 border ${open ? 'border-indigo-500/50' : 'border-slate-800'} rounded-2xl p-4 text-right"><span class="text-xs font-black ${set ? 'text-white' : 'text-slate-500'}">${text}</span>${fa(ic, 'text-xs text-slate-500')}</button>`;
const tlClearBtn = onclick => `<button type="button" onclick="${onclick}" aria-label="پاک کردن" class="w-12 shrink-0 self-stretch flex items-center justify-center bg-slate-900 text-slate-500 rounded-2xl border border-slate-800">${fa('xmark', 'text-xs')}</button>`;
function tlCalBox(which){
  const ed = state.tlEd, c = ed && ed.cal;
  if(!c || c.which !== which) return '';
  return renderPickCalendar({ jy:c.jy, jm:c.jm, date: which === 'day' ? ed.day : which === 'last' ? ed.last : ed.v[which], prev:'tlCalPrev', next:'tlCalNext', pick:'tlCalPick' });
}
function tlStars(n, onclickFor, size = 'text-xl'){
  return `<div class="flex items-center gap-1 ${onclickFor ? '-mr-2' : ''}">${[1, 2, 3, 4, 5].map(i => onclickFor
    ? `<button type="button" onclick="${onclickFor(i)}" aria-label="${fd(i)} از ۵" class="w-10 h-10 flex items-center justify-center ${i <= n ? 'text-amber-500' : 'text-slate-700'}">${fa('star', size)}</button>`
    : fa('star', `${size} ${i <= n ? 'text-amber-500' : 'text-slate-700'}`)).join('')}</div>`;
}
// a choice's own colour: the option keeps it for good, wherever it is in the row
const tlOptChip = (o, on, onclick) => `<button type="button" onclick="${onclick}" aria-pressed="${on}" class="px-3 py-2 rounded-xl text-[11px] font-black border transition-colors ${on ? '' : 'bg-slate-800 text-slate-400 border-slate-700'}" ${on ? `style="${tagTint(o.color, '33', '66')}"` : ''}>${esc(o.label)}</button>`;
function tlInput(f, v){
  const id = `tl-in-${f.id}`;
  if(f.type === 'text') return `<input id="${id}" type="text" autocomplete="off" dir="auto" value="${ea(v)}" oninput="tlEdSet('${f.id}', this.value)" onkeydown="if(event.key==='Enter') saveToolEntry()" class="${inputCls}">`;
  if(f.type === 'long') return `<textarea id="${id}" dir="auto" oninput="tlEdSet('${f.id}', this.value)" class="${textareaCls()}">${esc(v)}</textarea>`;
  if(f.type === 'number') return `<div class="flex items-center gap-3"><input id="${id}" type="text" autocomplete="off" inputmode="decimal" value="${ea(v == null ? '' : fd(v))}" oninput="tlEdSet('${f.id}', this.value)" onkeydown="if(event.key==='Enter') saveToolEntry()" class="${inputCls}">${f.unit ? `<span class="text-xs font-bold text-slate-500 shrink-0">${esc(f.unit)}</span>` : ''}</div>`;
  if(f.type === 'choice') return `<div class="flex flex-wrap gap-2">${tlOpts(f).map(o => tlOptChip(o, v === o.id, `tlEdPick('${f.id}', '${o.id}')`)).join('')}</div>`;
  if(f.type === 'rate') return tlStars(v || 0, i => `tlEdPick('${f.id}', ${i})`);
  if(f.type === 'time') return `<div class="flex gap-2">${tlPickBtn(v ? esc(fd(v)) : 'انتخاب ساعت', v, false, `tlTime('entry', '${f.id}')`, 'clock')}${v ? tlClearBtn(`tlEdSet('${f.id}', null, true)`) : ''}</div>`;
  if(f.type === 'date') return `<div class="flex gap-2">${tlPickBtn(v ? jDate(v, true) : 'انتخاب تاریخ', v, state.tlEd && state.tlEd.cal && state.tlEd.cal.which === f.id, `tlCalToggle('${f.id}')`)}${v ? tlClearBtn(`tlEdSet('${f.id}', null, true)`) : ''}</div>${tlCalBox(f.id)}`;
  return '';
}
// what «+» asks for; the builder's preview draws it too
const tlInputs = (tool, v) => tlFields(tool.cfg).map(f => f.type === 'check'
  ? `<button type="button" role="checkbox" aria-checked="${!!v[f.id]}" onclick="tlEdSet('${f.id}', ${!v[f.id]}, true)" class="w-full ${TL_CARD} p-4 flex items-center gap-3 text-right">${tlBox(!!v[f.id], tlColor(tool.cfg.color))}<span class="text-sm font-black text-slate-200 min-w-0 break-words">${esc(f.label)}</span></button>`
  : field(esc(f.label), tlInput(f, v[f.id]))).join('');
function renderToolEntryDialog(){
  const ed = state.tlEd, tool = tlTool(ed.toolId);
  if(!tool) return '';
  const today = dateKey(new Date()), yest = addDaysKey(today, -1), cal = ed.cal && ed.cal.which === 'day';
  const body = `
    ${ed.added ? `<p role="status" class="text-[11px] font-black text-emerald-400">${fa('check', 'ml-1.5')}«${esc(ed.added)}» اضافه شد</p>` : ''}
    ${tool.cfg.mode === 'log' ? `<div class="space-y-3">${segmented([['t', 'امروز'], ['y', 'دیروز'], ['o', ed.day !== today && ed.day !== yest ? jDate(ed.day) : 'روز دیگه']],
      cal ? 'o' : ed.day === today ? 't' : ed.day === yest ? 'y' : 'o', k => k === 'o' ? "tlCalToggle('day')" : `tlEdDay('${k === 't' ? today : yest}')`)}${tlCalBox('day')}</div>` : ''}
    ${tlInputs(tool, ed.v)}
    ${tool.cfg.cycle ? field('هر چند روز یه بار', tlStepper(ed.every || 7, 1, 730, 'tlEdEvery', 'روز')) + field('آخرین بار', `<div class="flex gap-2">${tlPickBtn(ed.last ? tlDayName(ed.last) : 'هنوز نه', ed.last, ed.cal && ed.cal.which === 'last', "tlCalToggle('last')")}</div>${tlCalBox('last')}`) : ''}`;
  return renderDialog({ title: esc(tool.name), wide:true, line:true, onClose:'closeToolEntry()', body,
    footer: `${dlgPrimary('ذخیره', 'saveToolEntry()')}${!ed.id && tool.cfg.mode === 'list' ? dlgSecondary('ذخیره و بعدی', 'saveToolEntry(true)') : ''}${ed.id ? `<button type="button" onclick="tlDeleteEntry('${ed.id}')" aria-label="حذف" class="w-12 shrink-0 self-stretch flex items-center justify-center text-rose-500 bg-rose-500/10 rounded-xl border border-rose-500/20">${fa('trash-can', 'text-xs')}</button>` : ''}` });
}
function tlEdEvery(n){ state.tlEd.every = n; render(); }
function tlStepper(n, min, max, fn, unit, chips = [7, 14, 30, 90]){
  const b = (ic, to, label) => `<button type="button" onclick="${fn}(${Math.min(max, Math.max(min, to))})" aria-label="${label}" class="w-11 h-11 flex items-center justify-center bg-slate-800 text-slate-300 rounded-xl border border-slate-700">${fa(ic, 'text-xs')}</button>`;
  return `<div class="space-y-3"><div class="flex items-center gap-3">${b('minus', n - 1, 'کمتر')}<span class="min-w-[70px] text-center text-sm font-black text-white">${fd(n)} ${unit}</span>${b('plus', n + 1, 'بیشتر')}</div>
    <div class="flex gap-1.5 flex-wrap">${chips.filter(x => x <= max).map(x => choiceChip(fd(x), x === n, `${fn}(${x})`)).join('')}</div></div>`;
}
/* a time goes through the settings' own 24-hour dialog (ui-system.js, TIME_FIELDS) */
function tlTime(kind, fid){
  TIME_FIELDS.tool = kind === 'entry'
    ? ['ساعت', () => (state.tlEd && state.tlEd.v[fid]) || '', v => { if(state.tlEd) state.tlEd.v[fid] = v; }]
    : fid ? [`یادآوری ${esc(tlLabel(tlBF(fid)))}`, () => (state.tlBuild && tlBF(fid).remind) || '', v => { if(state.tlBuild) tlBF(fid).remind = v; }]
    : ['ساعت یادآوری', () => (state.tlBuild && state.tlBuild.cfg.remind) || '', v => { if(state.tlBuild) state.tlBuild.cfg.remind = v; }];
  openTimeDlg('tool');
}

/* ---------- a tool's page: goal, numbers, quick button, then its views ----------
   tlBody draws the same thing for the real page and for the builder's preview (pv). */
const TL_CARD = 'bg-slate-900 border border-slate-800 rounded-2xl';
function tlGoalBar(tool, entries){
  const g = tlGoal(tool, entries);
  if(!g || tlGoalInQuick(tool)) return '';
  const c = tlColor(tool.cfg.color), over = g.max && !g.ok;
  const note = g.max ? (over ? `${tlUnit(g.value - g.target, g.field)} بیشتر از سقف` : `${tlUnit(g.target - g.value, g.field)} تا سقف`) : g.ok ? 'رسیدی' : `${tlUnit(g.target - g.value, g.field)} مونده`;
  return `
    <div class="${TL_CARD} p-4">
      <div class="flex items-center justify-between mb-3"><span class="text-[11px] font-black text-slate-400">هدف ${g.period === 'day' ? 'امروز' : 'این ' + TL_PERIOD[g.period]}</span>
        <span class="text-[11px] font-black ${over ? 'text-rose-400' : g.ok && !g.max ? 'text-emerald-400' : 'text-slate-400'}">${g.ok && !g.max ? fa('check', 'ml-1') : over ? fa('triangle-exclamation', 'ml-1') : ''}${note}</span></div>
      <div class="flex items-center gap-3"><div class="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden"><div class="h-full rounded-full ${over ? 'bg-rose-500' : ''}" style="width:${Math.round(g.part * 100)}%;${over ? '' : `background-color:${c}`}"></div></div>
        <span class="text-xs font-black text-white shrink-0">${tlNum(g.value)} از ${tlUnit(g.target, g.field)}</span></div>
    </div>`;
}
const tlLeft = s => s.over ? 'تموم شد' : s.left === 0 ? 'روز آخر' : `${fd(s.left)} روز مونده`;
function tlSpanBar(tool){
  const s = tlSpan(tool.cfg);
  if(!s) return '';
  return `
    <div class="${TL_CARD} p-4">
      <div class="flex items-center justify-between mb-3"><span class="text-[11px] font-black text-slate-400">تا ${jDate(s.last)}</span>
        <span class="text-[11px] font-black ${s.over ? 'text-emerald-400' : 'text-slate-400'}">${s.over ? fa('check', 'ml-1') : ''}${tlLeft(s)}</span></div>
      <div class="flex items-center gap-3"><div class="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden"><div class="h-full rounded-full" style="width:${Math.round((s.over ? 1 : s.day / s.total) * 100)}%;background-color:${tlColor(tool.cfg.color)}"></div></div>
        <span class="text-xs font-black text-white shrink-0">روز ${fd(s.day)} از ${fd(s.total)}</span></div>
    </div>`;
}
function tlStatTiles(tool, entries){
  const list = tool.cfg.stats;
  if(!list.length) return '';
  return `<div class="grid ${list.length > 1 ? 'grid-cols-2' : 'grid-cols-1'} gap-3">${list.map((s, i) => { const x = tlStat(tool, entries, s);
    return `<div class="${TL_CARD} p-4 min-w-0 ${list.length > 1 && list.length % 2 && i === list.length - 1 ? 'col-span-2' : ''}"><p class="text-lg font-black text-white truncate">${x.text}</p><p class="text-[10px] font-bold text-slate-500 mt-1 leading-relaxed">${x.label}</p></div>`; }).join('')}</div>`;
}
// a day's goal of the counted number is part of the counter itself
const tlGoalInQuick = tool => { const { goal:g, quick:q } = tool.cfg; return !!(g && q && g.period === 'day' && g.field === q.field && g.dir === 'min'); };
function tlQuickCard(tool, entries){
  const q = tool.cfg.quick, f = q && tlField(tool.cfg, q.field);
  if(!f) return '';
  const now = tlQuickNow(tool, entries), c = tlColor(tool.cfg.color), g = tlGoalInQuick(tool) ? tlGoal(tool, entries) : null, tap = tool.cfg.once;
  return `
    <div class="${TL_CARD} p-4">
      <div class="flex items-center justify-between gap-3">
        <button type="button" onclick="tlQuick('${tool.id}', -1)" ${now ? '' : 'disabled'} aria-label="کم کردن" class="w-14 h-14 shrink-0 rounded-2xl bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center disabled:opacity-40">${fa('minus')}</button>
        <${tap ? `button type="button" onclick="openToolEntry('${tool.id}', null, { quiet:true })" aria-label="نوشتن عدد امروز"` : 'div'} class="text-center min-w-0 flex-1"><span class="block text-2xl font-black text-white">${tlUnit(now, f)}</span><span class="block text-[10px] font-bold mt-1 ${g && g.ok ? 'text-emerald-400' : 'text-slate-500'}">${g ? (g.ok ? `${fa('check', 'ml-1')}به هدف امروز رسیدی` : `امروز، از ${tlUnit(g.target, f)}`) : 'امروز'}</span></${tap ? 'button' : 'div'}>
        <button type="button" onclick="tlQuick('${tool.id}')" aria-label="اضافه کردن" class="w-14 h-14 shrink-0 rounded-2xl bg-indigo-600 text-white font-black flex items-center justify-center">${q.step === 1 ? fa('plus') : `<span class="text-sm" dir="ltr">+${tlNum(q.step)}</span>`}</button>
      </div>
      ${g ? `<div class="h-2 mt-4 rounded-full bg-slate-800 overflow-hidden"><div class="h-full rounded-full" style="width:${Math.round(g.part * 100)}%;background-color:${c}"></div></div>` : ''}
    </div>`;
}
/* the ticks of one day, open on the page: the square is the button */
function tlTickCard(tool, day = dateKey(new Date()), plain = false){
  const ticks = tlTicks(tool.cfg), c = tlColor(tool.cfg.color), only = ticks.length === 1 && tlTickOnly(tool.cfg);
  if(!ticks.length) return '';
  return `<div class="${TL_CARD} ${only ? '' : 'py-1.5'}">${only || plain ? '' : '<p class="px-4 pt-2.5 pb-1 text-[11px] font-black text-slate-500">امروز</p>'}${ticks.map(f => { const on = tool.id === 'pv' || tlTicked(tool.id, f.id, day);
    return `<button type="button" role="checkbox" aria-checked="${on}" aria-label="${ea(only ? tool.name : f.label)}، ${tlDayName(day)}" onclick="tlTick('${tool.id}', '${f.id}', '${day}')" class="w-full px-4 ${only ? 'py-4' : 'py-2.5'} flex items-center gap-4 text-right">${tlBox(on, c, true)}<span class="flex-1 min-w-0 text-sm font-black break-words ${on ? 'text-white' : 'text-slate-300'}">${only ? 'امروز' : esc(f.label)}</span>${only && on ? '<span class="text-[11px] font-bold text-slate-500">انجام شد</span>' : ''}</button>`; }).join('')}</div>`;
}
function tlMeta(tool, e, skip = []){
  return tlFields(tool.cfg).filter(f => !skip.includes(f.id) && f.type !== 'long' && (f.type === 'check' || tlHas(e.v[f.id]))).map(f => {
    const v = e.v[f.id];
    if(f.type === 'choice'){ const o = (f.options || []).find(x => x.id === v); return o ? `<span class="h-6 inline-flex items-center px-2 rounded-lg text-[10px] font-black border" style="${tagTint(o.color)}">${esc(o.label)}</span>` : ''; }
    if(f.type === 'rate') return `<span class="h-6 inline-flex items-center gap-1 text-[11px] font-black text-slate-300" title="${ea(f.label)}">${fa('star', 'text-[9px] text-amber-500')}${esc(fd(v))}</span>`;
    if(f.type === 'check') return `<button type="button" role="checkbox" aria-checked="${!!v}" onclick="event.stopPropagation(); tlFlip('${e.id}', '${f.id}')" class="h-6 inline-flex items-center gap-2 text-[11px] font-bold ${v ? 'text-slate-200' : 'text-slate-500'}">${tlBox(!!v, tlColor(tool.cfg.color))}${esc(f.label)}</button>`;
    if(f.type === 'number') return `<span class="h-6 inline-flex items-center text-[11px] font-black text-slate-300" title="${ea(f.label)}">${f.unit ? '' : esc(f.label) + ' '}${tlUnit(v, f)}</span>`;
    if(f.type === 'text') return `<span class="min-w-0 text-[11px] leading-6 font-bold text-slate-400 break-words" dir="auto">${esc(v)}</span>`;
    return `<span class="${f.type === 'time' ? 'min-w-0 leading-6 break-words' : 'h-6 inline-flex items-center gap-1'} text-[11px] font-bold text-slate-500">${fa(TL_TYPES[f.type][1], `text-[9px]${f.type === 'time' ? ' ml-1' : ''}`)}${f.type === 'time' ? esc(f.label) + ' ' : ''}${esc(tlWords(f, v))}</span>`;
  }).join('');
}
const tlNote = (tool, e) => tlOfType(tool.cfg, 'long').filter(f => tlHas(e.v[f.id])).map(f => `<p class="text-right text-[11px] text-slate-500 leading-relaxed line-clamp-2 mt-1.5" dir="auto">${esc(e.v[f.id])}</p>`).join('');
const tlOpen = (tool, e) => `role="button" tabindex="0" onclick="openToolEntry('${tool.id}', '${e.id}')" onkeydown="if(event.target===this && event.key==='Enter') openToolEntry('${tool.id}', '${e.id}')"`;
const tlMini = (ic, label, onclick, cls = 'bg-slate-800 text-slate-400 border-slate-700') => `<button type="button" onclick="event.stopPropagation(); ${onclick}" aria-label="${label}" title="${label}" class="w-10 h-10 flex items-center justify-center rounded-xl border shrink-0 ${cls}">${fa(ic, 'text-xs')}</button>`;
// the tick and the title share the card's first line (24px each), so they stay level however long the card grows
function tlItemCard(tool, e, { board, foot = '' } = {}){
  const cfg = tool.cfg, tf = tlTitleField(cfg, e), due = tlDue(tool, e), hot = tlIsDue(due), task = linkedOpenTask(e.taskId);
  const skip = [tf && tf.id, board, due && due.field].filter(Boolean); // the due label already says that date
  const acts = `${cfg.task && !e.done ? tlMini(task ? 'calendar-check' : 'calendar-plus', task ? 'توی امروزه' : 'بفرست به امروز', `tlToToday('${e.id}')`, task ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : undefined) : ''}`;
  // a thing that comes round is ticked like the rest; the tick stays for the day, then its next turn begins
  const tick = cfg.cycle ? [e.last === dateKey(new Date()), 'tlCycleDone'] : cfg.done ? [e.done, 'tlToggleDone'] : null;
  return `
    <div ${tlOpen(tool, e)} class="tool-item ${TL_CARD} p-4 cursor-pointer ${e.done ? 'opacity-60' : ''}">
      <div class="flex items-start gap-3">
        ${tick ? `<button type="button" role="checkbox" onclick="event.stopPropagation(); ${tick[1]}('${e.id}')" aria-checked="${tick[0]}" aria-label="انجام شد" class="w-10 h-10 -m-2 flex items-center justify-center shrink-0">${tlBox(tick[0])}</button>` : ''}
        <div class="flex-1 min-w-0 ${tick ? 'mr-1' : ''}">
          <p class="text-right text-sm leading-6 font-black ${e.done ? 'text-slate-500 line-through' : 'text-slate-200'} break-words" dir="auto">${esc(tlTitle(tool, e))}</p>
          <div class="flex items-start gap-x-3 gap-y-1 flex-wrap mt-1 empty:hidden">${due ? `<span class="h-6 inline-flex items-center gap-1 text-[11px] font-black ${hot ? 'text-rose-400' : 'text-slate-400'}">${fa(due.cycle ? 'arrows-rotate' : 'bell', 'text-[9px]')}${tlDueText(due)}</span>` : ''}${tf ? tlMeta(tool, e, skip) : ''}</div>
          ${tlNote(tool, e)}
        </div>
        ${acts && !board ? `<div class="flex gap-2 self-center shrink-0">${acts}</div>` : ''}
      </div>
      ${board && (acts || foot) ? `<div class="flex items-center gap-2 mt-3">${acts}${foot}</div>` : ''}
    </div>`;
}
function tlLogRow(tool, e, foot = ''){
  const tf = tlTitleField(tool.cfg, e);
  return `
    <div ${tlOpen(tool, e)} class="tool-item ${TL_CARD} px-4 py-3 cursor-pointer">
      ${tf ? `<p class="text-right text-xs leading-6 font-black text-slate-200 break-words" dir="auto">${esc(e.v[tf.id])}</p>` : ''}
      <div class="flex items-start gap-x-3 gap-y-1 flex-wrap ${tf ? 'mt-1' : ''} empty:hidden">${tlMeta(tool, e, tf ? [tf.id] : []) || (tf ? '' : '<span class="h-6 inline-flex items-center text-[11px] text-slate-600">خالی</span>')}</div>${tlNote(tool, e)}
      ${foot ? `<div class="flex items-center mt-3">${foot}</div>` : ''}
    </div>`;
}
/* filters and order: kept per tool while the page is open */
const tlUi = id => (state.tlUi = state.tlUi || {})[id] || (state.tlUi[id] = { q:'', opt:null, sort:0, doneOpen:false, more:1 });
function tlSetUi(id, patch){ Object.assign(tlUi(id), patch); render(); }
function tlSorts(tool){
  const out = [['تازه‌ترین', (a, b) => String(b.createdAt).localeCompare(String(a.createdAt))]];
  if(tool.cfg.cycle || tlOfType(tool.cfg, 'date').some(f => f.lead != null)) out.unshift(['نزدیک‌ترین', (a, b) => { const x = tlDue(tool, a), y = tlDue(tool, b); return (x ? x.n : 1e6) - (y ? y.n : 1e6); }]);
  tlOfType(tool.cfg, 'number', 'rate').forEach(f => out.push([f.label, (a, b) => (b.v[f.id] ?? -1e12) - (a.v[f.id] ?? -1e12)]));
  out.push(['الفبا', (a, b) => tlTitle(tool, a).localeCompare(tlTitle(tool, b), 'fa')]);
  return out;
}
// an empty page starts from itself, not from the corner button
const tlFirst = (tool, pv) => pv ? '' : tlPlus(tool.cfg.mode === 'list' ? 'اولی رو اضافه کن' : 'اولین ثبت', `openToolEntry('${tool.id}')`);
function tlListView(tool, entries, pv){
  const ui = pv ? { q:'', opt:null, sort:0, more:1 } : tlUi(tool.id), id = tool.id;
  const choices = tlOfType(tool.cfg, 'choice'), used = choices.flatMap(f => tlOpts(f).filter(o => entries.some(e => e.v[f.id] === o.id)).map(o => ({ ...o, f:f.id })));
  const q = ui.q.trim().toLowerCase(), on = used.find(o => o.id === ui.opt);
  const hit = e => (!on || e.v[on.f] === on.id) && (!q || tlFields(tool.cfg).some(f => tlHas(e.v[f.id]) && tlWords(f, e.v[f.id]).toLowerCase().includes(q)));
  const shown = entries.filter(hit), sorts = tlSorts(tool), sort = sorts[ui.sort % sorts.length];
  const chips = used.length > 1 ? used.map(o => `<button type="button" onclick="tlSetUi('${id}', { opt:${ui.opt === o.id ? 'null' : `'${o.id}'`} })" aria-pressed="${ui.opt === o.id}" class="h-8 px-3 shrink-0 rounded-lg text-[10px] font-black border ${ui.opt === o.id ? '' : 'bg-slate-800 text-slate-500 border-slate-700'}" ${ui.opt === o.id ? `style="${tagTint(o.color, '33', '66')}"` : ''}>${esc(o.label)}</button>`).join('') : '';
  const order = tool.cfg.mode === 'list' ? `<button type="button" onclick="tlSetUi('${id}', { sort:${(ui.sort + 1) % sorts.length} })" class="mr-auto h-8 shrink-0 flex items-center gap-1.5 text-[10px] font-black text-slate-400">${fa('arrow-down-wide-short', 'text-[10px]')}${esc(sort[0])}</button>` : '';
  const tools = pv || entries.length < 4 ? '' : `
    ${entries.length > 8 ? `<input id="tl-search" type="search" dir="auto" placeholder="جست‌وجو" value="${ea(ui.q)}" oninput="tlSetUi('${id}', { q:this.value })" class="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-3 text-xs text-slate-200 focus:outline-none">` : ''}
    ${chips || order ? `<div class="flex items-center gap-3">${chips ? `<div class="flex-1 min-w-0 flex gap-2 overflow-x-auto no-scrollbar pb-0.5" data-scroll="tl-chips">${chips}</div>` : ''}${order}</div>` : ''}`;
  if(tool.cfg.mode === 'log'){
    const days = [...new Set(shown.map(e => e.day))].sort().reverse(), cut = days.slice(0, pv ? 4 : ui.more * 30);
    return `<div class="space-y-4">${tools}${!cut.length ? !entries.length && tlNeedsForm(tool.cfg) ? tlFirst(tool, pv) : emptyNote(entries.length ? 'با این فیلتر چیزی نیست' : 'هنوز چیزی ثبت نشده', tlIcon(tool.cfg.icon)) : cut.map(d => `
      <div class="flex items-start gap-3"><p class="w-16 shrink-0 text-[11px] leading-6 font-black text-slate-500 pt-[13px]">${tlDayName(d)}</p><div class="flex-1 min-w-0 space-y-2">${shown.filter(e => e.day === d).map(e => tlLogRow(tool, e)).join('')}</div></div>`).join('')}
      ${days.length > cut.length && !pv ? `<button type="button" onclick="tlSetUi('${id}', { more:${ui.more + 1} })" class="w-full py-3 text-[11px] font-black text-slate-500">روزهای قبل‌تر</button>` : ''}</div>`;
  }
  const open = shown.filter(e => !e.done).sort(sort[1]), done = shown.filter(e => e.done).sort((a, b) => String(b.doneDay).localeCompare(String(a.doneDay)));
  const showDone = ui.doneOpen || (tool.cfg.reset && !pv);
  return `<div class="space-y-3">${tools}
    ${open.length ? open.map(e => tlItemCard(tool, e)).join('') : !entries.length ? tlFirst(tool, pv) : emptyNote(done.length && !q && !on ? 'همه انجام شدن' : 'با این فیلتر چیزی نیست', tlIcon(tool.cfg.icon))}
    ${done.length ? `<div class="flex items-center justify-between pt-3">
        <button type="button" onclick="tlSetUi('${id}', { doneOpen:${!ui.doneOpen} })" class="py-2 text-[11px] font-black text-slate-500">${tool.cfg.reset ? '' : fa(ui.doneOpen ? 'chevron-up' : 'chevron-down', 'ml-1.5 text-[9px]')}انجام‌شده · ${fd(done.length)}</button>
        ${tool.cfg.reset ? `<button type="button" onclick="tlReset('${id}')" class="px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-[11px] font-black text-slate-300">${fa('rotate-left', 'ml-1.5 text-[10px]')}از نو</button>` : ''}</div>
      ${showDone ? done.map(e => tlItemCard(tool, e)).join('') : ''}` : ''}</div>`;
}
function tlBoardView(tool, entries, pv){
  const f = tlOfType(tool.cfg, 'choice')[0];
  const cols = [...tlOpts(f), ...(entries.some(e => !tlOpts(f).some(o => o.id === e.v[f.id])) ? [{ id:'', label:'بدون انتخاب', color:'#c9c9d1' }] : [])];
  return `<div class="flex items-start gap-3 overflow-x-auto custom-scrollbar pb-4 snap-x" data-scroll="tl-board">${cols.map(o => {
    const rows = entries.filter(e => o.id ? e.v[f.id] === o.id : !tlOpts(f).some(x => x.id === e.v[f.id])).sort((a, b) => a.done - b.done);
    return `<section class="flex-1 min-w-[240px] snap-start space-y-3">
      <div class="h-10 flex items-center gap-2 px-1"><span class="w-2 h-2 rounded-full shrink-0" style="background-color:${tlColor(o.color)}"></span><h3 class="text-xs font-black text-white truncate">${esc(o.label)}</h3><span class="text-[11px] font-bold text-slate-500">${fd(rows.length)}</span>
        ${o.id && !pv ? `<button type="button" onclick="openToolEntry('${tool.id}', null, { v:{ '${f.id}':'${o.id}' } })" aria-label="اضافه به ${ea(o.label)}" class="mr-auto -ml-1 w-10 h-10 shrink-0 flex items-center justify-center text-slate-500">${fa('plus', 'text-xs')}</button>` : ''}</div>
      ${rows.map(e => tlItemOrRow(tool, e, f.id)).join('') || `<div class="border border-dashed border-slate-800 rounded-2xl py-6 text-center text-[10px] font-bold text-slate-600">خالی</div>`}
    </section>`; }).join('')}</div>`;
}
// on the board a card also carries «next column», so it can be moved without a drag
function tlItemOrRow(tool, e, fid){
  const opts = tlOpts(tlField(tool.cfg, fid)), next = opts[opts.findIndex(o => o.id === e.v[fid]) + 1];
  const foot = next ? `<button type="button" onclick="event.stopPropagation(); tlMoveTo('${e.id}', '${fid}', '${next.id}')" aria-label="ببر به ${ea(next.label)}" class="mr-auto h-10 -my-2 min-w-0 flex items-center gap-1.5 text-[11px] font-black text-slate-400"><span class="truncate">${esc(next.label)}</span>${fa('arrow-left', 'text-[9px]')}</button>` : '';
  return tool.cfg.mode === 'log' ? tlLogRow(tool, e, foot) : tlItemCard(tool, e, { board:fid, foot });
}
function tlMoveTo(id, fid, opt){
  const e = tlEntry(id);
  if(!e) return;
  const before = tlChange(e, { v:{ ...e.v, [fid]:opt } });
  showUndoToast(`رفت به «${tlOpts(tlField(tlTool(e.toolId).cfg, fid)).find(o => o.id === opt).label}»`, tlBack(e, before));
}
/* the measure a day is drawn with: the quick button's number, the goal's, or the first number / rate */
function tlMeasure(tool, pick){
  const c = tool.cfg, ids = [pick, c.quick && c.quick.field, c.goal && c.goal.field], nums = tlOfType(c, 'number', 'rate');
  return ids.map(id => nums.find(f => f.id === id)).find(Boolean) || nums[0] || null;
}
const tlMeasureAgg = f => f.type === 'rate' || f.avg ? 'avg' : 'sum';
function tlMonthMove(id, n, jy, jm){
  jm += n; if(jm < 1){ jm = 12; jy--; } if(jm > 12){ jm = 1; jy++; }
  tlSetUi(id, { month:[jy, jm] });
}
function tlDayTap(toolId, day){
  const tool = tlTool(toolId), rows = tlEntriesOf(toolId).filter(e => tlPlaceDay(tool, e) === day);
  if(tlTickOnly(tool.cfg)){
    const ticks = tlTicks(tool.cfg);
    if(ticks.length === 1 || day > dateKey(new Date())) return tlTick(toolId, ticks[0].id, day);
    state.tlDayList = { toolId, day }; return render();
  }
  if(rows.length === 1 && tool.cfg.once) return openToolEntry(toolId, rows[0].id);
  if(rows.length){ state.tlDayList = { toolId, day }; return render(); }
  if(tool.cfg.mode === 'log'){
    if(day > dateKey(new Date())) return showInfoToast('این روز هنوز نیومده', { icon:'circle-info', tone:'info' });
    return openToolEntry(toolId, null, { day });
  }
  openToolEntry(toolId, null, { v:{ [tlOfType(tool.cfg, 'date')[0].id]:day } });
}
function tlMonthView(tool, entries, pv){
  const ui = pv ? {} : tlUi(tool.id), now = window.jalaali.toJalaali(new Date()), [jy, jm] = ui.month || [now.jy, now.jm];
  const len = window.jalaali.jalaaliMonthLength(jy, jm), g1 = window.jalaali.toGregorian(jy, jm, 1), first = new Date(g1.gy, g1.gm - 1, g1.gd);
  const f = tool.cfg.mode === 'log' ? tlMeasure(tool) : null, ticks = tlOfType(tool.cfg, 'check'), c = tlColor(tool.cfg.color), today = dateKey(new Date());
  const days = Array.from({ length:len }, (_, i) => {
    const key = dateKey(new Date(first.getFullYear(), first.getMonth(), first.getDate() + i)), rows = entries.filter(e => tlPlaceDay(tool, e) === key);
    const kept = rows.length && tool.cfg.mode === 'log' && !f && ticks.length ? tlDayKept(tool, entries, key) : rows.length > 0;
    return { key, d:i + 1, rows, kept, n: f && rows.length ? tlAgg(tlMeasureAgg(f), f.id, rows) : null };
  });
  const top = Math.max(1, ...days.map(x => x.n || 0)), many = x => x.n == null && x.rows.length > 1 && !ticks.length;
  const two = days.some(x => x.n != null || many(x)); // one day with a number under it: every day keeps that second line, so the dates stay level
  const nav = (ic, n, label) => pv ? '<span class="w-10"></span>' : `<button type="button" onclick="tlMonthMove('${tool.id}', ${n}, ${jy}, ${jm})" aria-label="${label}" class="w-10 h-10 flex items-center justify-center text-slate-400 bg-slate-800 rounded-xl border border-slate-700">${fa(ic, 'text-xs')}</button>`;
  const cell = x => {
    const part = ticks.length > 1 && x.kept && !f ? ticks.filter(t => x.rows.some(e => e.v[t.id])).length / ticks.length : 1;
    const alpha = !x.kept ? 0 : x.n != null ? 0.18 + 0.62 * (x.n / top) : 0.7 * part; // one hue, stronger = more
    const hex = Math.round(alpha * 255).toString(16).padStart(2, '0');
    return `<button type="button" onclick="tlDayTap('${tool.id}', '${x.key}')" aria-label="${jDate(x.key)}${x.n != null ? `: ${tlNum(x.n)}` : ''}" class="aspect-square rounded-xl flex flex-col items-center justify-center gap-0.5 min-w-0 overflow-hidden ${x.key === today ? 'ring-1 ring-slate-500' : ''} ${x.kept ? '' : 'bg-slate-800/40'}" ${x.kept ? `style="background-color:${c}${hex}"` : ''}>
      <span class="${two ? 'text-[10px] opacity-75' : 'text-xs'} leading-none font-bold ${x.kept ? 'text-white' : x.key > today ? 'text-slate-600' : 'text-slate-400'}">${fd(x.d)}</span>
      ${two ? `<span class="h-4 ${isDesk() ? 'text-sm' : 'text-[11px]'} leading-4 font-black text-white whitespace-nowrap">${x.n != null ? tlShort(x.n) : many(x) ? fd(x.rows.length) : ''}</span>` : ''}</button>`; };
  return `<div class="${TL_CARD} p-4">
    <div class="flex items-center justify-between mb-4">${nav('chevron-right', -1, 'ماه قبل')}<span class="text-sm font-black text-white">${MONTHS_JALALI[jm - 1]} ${fd(jy)}</span>${nav('chevron-left', 1, 'ماه بعد')}</div>
    <div class="grid grid-cols-7 gap-1 text-center mb-2">${['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'].map(w => `<span class="text-[10px] font-black text-slate-600">${w}</span>`).join('')}</div>
    <div class="grid grid-cols-7 gap-1">${'<span></span>'.repeat((first.getDay() + 1) % 7)}${days.map(cell).join('')}</div></div>`;
}
/* one measure, one hue, bars from zero; a tap on a bar reads it out above */
function tlBuckets(range){
  const today = dateKey(new Date()), out = [];
  if(range === 'd') for(let i = 13; i >= 0; i--){ const k = addDaysKey(today, -i); out.push({ from:k, to:k, label:tlDayName(k), tick:fd(window.jalaali.toJalaali(new Date(k + 'T00:00:00')).jd) }); }
  if(range === 'w'){ let s = tlPeriodStart('week'); for(let i = 0; i < 12; i++){ out.unshift({ from:s, to:addDaysKey(s, 6), label:i ? `هفتهٔ ${jDate(s)}` : 'این هفته', tick:fd(window.jalaali.toJalaali(new Date(s + 'T00:00:00')).jd) }); s = addDaysKey(s, -7); } }
  if(range === 'm'){ let s = tlPeriodStart('month'), end = '9999'; for(let i = 0; i < 12; i++){ const j = window.jalaali.toJalaali(new Date(s + 'T00:00:00')); out.unshift({ from:s, to:end, label:`${MONTHS_JALALI[j.jm - 1]} ${fd(j.jy)}`, tick:MONTHS_JALALI[j.jm - 1].slice(0, 3) }); end = addDaysKey(s, -1); s = tlPeriodStart('month', end); } }
  return out;
}
function tlChartView(tool, entries, pv){
  const ui = pv ? {} : tlUi(tool.id), range = ui.range || 'd', nums = tlOfType(tool.cfg, 'number', 'rate'), f = tlMeasure(tool, ui.measure), c = tlColor(tool.cfg.color);
  const bars = tlBuckets(range).map(b => { const rows = entries.filter(e => e.day >= b.from && e.day <= b.to && typeof e.v[f.id] === 'number'); return { ...b, n: rows.length ? tlAgg(tlMeasureAgg(f), f.id, rows) : null }; });
  const g = tool.cfg.goal, goal = g && g.field === f.id && tlMeasureAgg(f) === 'sum' && ((range === 'd' && g.period === 'day') || (range === 'w' && g.period === 'week') || (range === 'm' && g.period === 'month')) ? g.target : null;
  const top = Math.max(goal || 0, ...bars.map(b => b.n || 0)) * 1.08 || 1;
  let at = ui.bar; if(at == null || !bars[at]) at = bars.reduce((last, b, i) => b.n != null ? i : last, bars.length - 1);
  return `<div class="${TL_CARD} p-4 space-y-4">
    ${pv ? '' : segmented([['d', 'روزها'], ['w', 'هفته‌ها'], ['m', 'ماه‌ها']], range, k => `tlSetUi('${tool.id}', { range:'${k}', bar:null })`)}
    ${nums.length > 1 && !pv ? `<div class="flex gap-1.5 flex-wrap">${nums.map(x => choiceChip(esc(x.label), x.id === f.id, `tlSetUi('${tool.id}', { measure:'${x.id}' })`)).join('')}</div>` : ''}
    <div class="flex items-end justify-between gap-3"><div class="min-w-0"><p class="text-xl font-black text-white">${bars[at].n == null ? '—' : f.type === 'rate' ? `${tlNum(bars[at].n)} از ۵` : tlUnit(bars[at].n, f)}</p><p class="text-[10px] font-bold text-slate-500 mt-1">${bars[at].label} · ${range !== 'd' && tlMeasureAgg(f) === 'avg' ? 'میانگین ' : ''}${esc(f.label)}</p></div>${goal ? `<span class="shrink-0 flex items-center gap-1.5 text-[10px] font-bold text-slate-400"><span class="w-4 border-t border-dashed border-slate-500"></span>هدف ${tlNum(goal)}</span>` : ''}</div>
    <div class="relative h-36 border-b border-slate-700 flex items-stretch gap-0.5">
      ${goal ? `<div class="absolute inset-x-0 border-t border-dashed border-slate-500 pointer-events-none z-10" style="bottom:${goal / top * 100}%"></div>` : ''}
      ${bars.map((b, i) => `<button type="button" onclick="tlSetUi('${tool.id}', { bar:${i} })" title="${ea(b.label)}: ${b.n == null ? '—' : tlNum(b.n)}" aria-label="${ea(b.label)}: ${b.n == null ? 'بدون ثبت' : tlNum(b.n)}" class="flex-1 min-w-0 flex items-end justify-center">${b.n != null ? `<span class="w-full max-w-[24px]" style="height:${Math.max(1.5, b.n / top * 100)}%;background-color:${c};opacity:${i === at ? 1 : .55};border-radius:4px 4px 0 0"></span>` : ''}</button>`).join('')}
    </div>
    <div class="flex gap-0.5 !mt-2">${bars.map((b, i) => `<span class="flex-1 min-w-0 text-center text-[9px] font-bold ${i === at ? 'text-white' : 'text-slate-600'}">${b.tick}</span>`).join('')}</div>
  </div>`;
}
function tlBody(tool, entries, pv){
  const views = tool.cfg.views, ui = pv ? { view:state.tlBuild && state.tlBuild.pvView } : tlUi(tool.id), view = views.includes(ui.view) ? ui.view : views[0];
  const draw = { list:tlListView, board:tlBoardView, month:tlMonthView, chart:tlChartView }[view];
  const top = [tlTickCard(tool), tlQuickCard(tool, entries), tlGoalBar(tool, entries), tlSpanBar(tool), tlStatTiles(tool, entries)].filter(Boolean).join('');
  const tabs = views.length > 1 ? segmented(views.map(v => [v, `${fa(TL_VIEWS[v][1], 'ml-1.5')}${TL_VIEWS[v][0]}`]), view, v => pv ? `tlPv('${v}')` : `tlSetUi('${tool.id}', { view:'${v}' })`) : '';
  const wide = !pv && isDesk() && top;
  const main = `<div class="space-y-4 min-w-0 ${wide ? 'flex-1' : ''}">${tabs}${pv ? `<div inert>${draw(tool, entries, true)}</div>` : draw(tool, entries)}</div>`;
  if(wide) return `<div class="flex items-start gap-6"><div class="w-80 shrink-0 space-y-4">${top}</div>${main}</div>`;
  return `<div class="space-y-4">${top ? `<div class="space-y-3" ${pv ? 'inert' : ''}>${top}</div>` : ''}${main}</div>`;
}
function renderToolDayList(){
  const { toolId, day } = state.tlDayList, tool = tlTool(toolId);
  if(!tool) return '';
  if(tlTickOnly(tool.cfg)) return renderDialog({ title:tlDayName(day), onClose:'state.tlDayList=null; render()', body:tlTickCard(tool, day, true) });
  const rows = tlEntriesOf(toolId).filter(e => tlPlaceDay(tool, e) === day), log = tool.cfg.mode === 'log';
  return renderDialog({ title:tlDayName(day), onClose:'state.tlDayList=null; render()', body:`<div class="space-y-3">${rows.map(e => log ? tlLogRow(tool, e) : tlItemCard(tool, e)).join('')}</div>`,
    footer: tool.cfg.once ? '' : dlgPrimary('یکی دیگه', `openToolEntry('${toolId}', null, ${log ? `{ day:'${day}' }` : `{ v:{ '${tlOfType(tool.cfg, 'date')[0].id}':'${day}' } }`})`) });
}

/* ---------- the pages ---------- */
/* every tool is a tab of its own, «tool:<id>» (setView in index.html), on the phone's «بخش‌ها» too */
function openTool(id){ state.tlArrange = false; navigateTo('tool:' + id); }
const tlFromHome = () => viewHistory[viewHistory.length - 1] === 'tools';
function closeTool(){ if(tlFromHome()) viewHistory.pop(); viewGoingBack = true; try{ navigateTo('tools'); }finally{ viewGoingBack = false; } }
const toolTabs = () => vaultHides('tools') ? [] : (state.tools || []).map(t => ['tool:' + t.id, esc(t.name), tlIcon(t.cfg.icon), tlColor(t.cfg.color)]);
// one line that says how the tool stands, for its tile
function tlLine1(tool, entries){
  const g = tlGoal(tool, entries), due = entries.filter(e => tlIsDue(tlDue(tool, e))).length;
  if(due) return [`${fd(due)} مورد نوبتشه`, 'text-rose-400'];
  if(g) return [`${tlNum(g.value)} از ${tlUnit(g.target, g.field)} · ${g.period === 'day' ? 'امروز' : 'این ' + TL_PERIOD[g.period]}`, g.max && !g.ok ? 'text-rose-400' : g.ok && !g.max ? 'text-emerald-400' : 'text-slate-500'];
  if(tool.cfg.stats.length){ const s = tlStat(tool, entries, tool.cfg.stats[0]); return [`${s.text} · ${s.label}`, 'text-slate-500']; }
  if(tool.cfg.mode === 'log'){ const last = entries.map(e => e.day).sort().pop(); return [last ? `آخرین ثبت: ${tlDayName(last)}` : 'هنوز خالیه', 'text-slate-500']; }
  const open = entries.filter(e => !e.done).length;
  return [entries.length ? `${fd(open)} مورد${tool.cfg.done ? ' باز' : ''}` : 'هنوز خالیه', 'text-slate-500'];
}
function tlTile(tool){
  const entries = tlShown(tool), [line0, cls] = tlLine1(tool, entries), span = tlSpan(tool.cfg), line = span ? `${line0} · ${tlLeft(span)}` : line0, q = tool.cfg.quick, f = q && tlField(tool.cfg, q.field), c = tlColor(tool.cfg.color);
  const icon = `<span class="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border" style="${tagTint(c, '1f', '26')}">${fa(tlIcon(tool.cfg.icon), 'text-lg')}</span>`;
  const ticks = tlTicks(tool.cfg), today = dateKey(new Date());
  const side = state.tlArrange
    ? `${tlMini('arrow-up', 'جلوتر', `tlMove('${tool.id}', -1)`)}${tlMini('arrow-down', 'عقب‌تر', `tlMove('${tool.id}', 1)`)}`
    : ticks.length === 1 ? `<button type="button" role="checkbox" aria-checked="${tlTicked(tool.id, ticks[0].id, today)}" onclick="event.stopPropagation(); tlTick('${tool.id}', '${ticks[0].id}')" aria-label="${ea(ticks[0].label)}، امروز" class="shrink-0">${tlBox(tlTicked(tool.id, ticks[0].id, today), c, true)}</button>`
    : f ? tlMini('plus', 'اضافه کردن', `tlQuick('${tool.id}')`, 'bg-indigo-600 text-white border-indigo-500/20') : '';
  return `<div role="button" tabindex="0" onclick="openTool('${tool.id}')" onkeydown="if(event.target===this && event.key==='Enter') openTool('${tool.id}')" class="${TL_CARD} p-4 flex items-center gap-4 cursor-pointer min-w-0">
    ${icon}<div class="flex-1 min-w-0"><h3 class="text-right text-sm font-black text-white truncate" dir="auto">${esc(tool.name)}</h3><p class="text-[11px] font-bold ${cls} mt-1 truncate">${line}</p></div>${side}</div>`;
}
function tlMove(id, dir){
  const i = state.tools.findIndex(t => t.id === id), j = i + dir;
  if(j < 0 || j >= state.tools.length) return;
  const [t] = state.tools.splice(i, 1);
  state.tools.splice(j, 0, t);
  state.tools.forEach((x, n) => { if(x.position !== n){ x.position = n; tlSend(() => sb.from('tools').update({ position:n }).eq('id', x.id)); } });
  render();
}
const tlHome = () => {
  if(!state.tools.length) return `<div class="max-w-xl mx-auto space-y-6"><h2 class="text-base font-black text-white">چی می‌خوای بسازی؟</h2>${tlKindList()}</div>`;
  return `<div class="grid grid-cols-1 ${isDesk() ? 'md:grid-cols-2 xl:grid-cols-3 max-w-6xl mx-auto' : ''} gap-3">${state.tools.map(tlTile).join('')}</div>
    ${state.tools.length > 1 ? `<div class="text-center mt-6"><button type="button" onclick="state.tlArrange=!state.tlArrange; render()" class="px-4 py-2 text-[11px] font-black text-slate-500">${state.tlArrange ? 'تموم' : 'چیدمان'}</button></div>` : ''}`;
};
function renderToolsDesktop(){
  if(vaultHides('tools')) return deskMain({ header:deskHeader({ icon:'shapes', title:'ابزارها' }), body:`<div class="pt-8">${vaultLockCard('ابزارها')}</div>` });
  const tool = tlTool(state.tlOpen);
  if(!tool) return deskMain({ header:deskHeader({ icon:'shapes', title:'ابزارها' }), body:tlHome(), fab: state.tools.length ? deskFab('openToolGallery()', 'indigo', 'ابزار تازه') : '' });
  const back = `<button type="button" onclick="closeTool()" aria-label="همهٔ ابزارها" class="w-10 h-10 flex items-center justify-center text-slate-400 bg-slate-900 rounded-xl border border-slate-800">${fa('arrow-right', 'text-xs')}</button>`;
  return deskMain({ header:deskHeader({ icon:tlIcon(tool.cfg.icon), title:esc(tool.name),
    right:`<button type="button" onclick="editTool('${tool.id}')" class="h-10 flex items-center gap-2 px-4 rounded-xl bg-slate-900 border border-slate-800 text-xs font-black text-slate-300">${fa('sliders', 'text-xs')}تغییر ابزار</button>${back}` }),
    body:`<div class="max-w-6xl mx-auto">${tlBody(tool, tlShown(tool))}</div>`, fab: tlNeedsForm(tool.cfg) ? deskFab(`openToolEntry('${tool.id}')`, 'indigo', 'ثبت تازه') : '' });
}
function renderToolsMobile(){
  if(vaultHides('tools')) return `${mobHeader(mobTitle('ابزارها'))}<div class="p-4">${vaultLockCard('ابزارها')}</div>`;
  const tool = tlTool(state.tlOpen);
  if(!tool) return `${mobHeader(mobTitle('ابزارها'), state.tools.length ? mobIconBtn('plus', 'openToolGallery()', 'ابزار تازه', 'primary') : '')}<main class="safe-area-bottom p-4">${renderStatusBars()}${tlHome()}</main>`;
  return `${mobHeader(`<div class="flex items-center gap-3 min-w-0">${tlFromHome() ? mobIconBtn('arrow-right', 'closeTool()', 'همهٔ ابزارها') : `<span class="shrink-0" style="color:${tlColor(tool.cfg.color)}">${fa(tlIcon(tool.cfg.icon), 'text-lg')}</span>`}<h1 class="text-lg font-black text-white truncate" dir="auto">${esc(tool.name)}</h1></div>`, mobIconBtn('sliders', `editTool('${tool.id}')`, 'تغییر ابزار'), 'px-4 py-4 flex items-center justify-between gap-3')}
    <main class="safe-area-bottom p-4">${renderStatusBars()}${tlBody(tool, tlShown(tool))}</main>
    ${tlNeedsForm(tool.cfg) ? mobFab(`openToolEntry('${tool.id}')`, 'ثبت تازه') : ''}`;
}
// the desktop menu lists the tools themselves, like any other section
function toolsNavItems(){
  if(vaultHides('tools')) return '';
  return (state.tools || []).map(t => {
    const on = state.view === 'tools' && state.tlOpen === t.id;
    return `<button type="button" onclick="openTool('${t.id}')" ${on ? 'aria-current="page"' : ''} class="w-full flex items-center gap-3 px-4 py-2 rounded-xl transition-all ${on ? 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 font-bold' : 'text-slate-400 hover:bg-slate-900 hover:text-white'}">
      <span class="flex" style="color:${tlColor(t.cfg.color)}">${fa(tlIcon(t.cfg.icon), 'w-5 text-center')}</span><span class="text-sm truncate">${esc(t.name)}</span></button>`;
  }).join('');
}

/* ---------- starts: five kinds, and ready examples of them ---------- */
const TL_KINDS = {
  tick: ['تیک روزانه', 'square-check', 3, 'مسواک، ورزش، ویتامین', 'مثلاً مسواک',
    { mode:'log', once:true, brief:true, fields:[['check', '']], views:['month'], stats:[['streak'], ['count', null, 'month']] }],
  count: ['شمارنده', 'plus', 4, 'لیوان آب، فنجون قهوه، صفحهٔ کتاب', 'مثلاً لیوان آب',
    { mode:'log', once:true, fields:[['number', '']], views:['chart', 'month'], quick:0 }],
  list: ['فهرست', 'list-check', 0, 'کتاب، فیلم، وسیلهٔ سفر', 'مثلاً کتاب‌ها',
    { mode:'list', done:true, fields:[['text', 'اسم']], views:['list'] }],
  cycle: ['هر چند روز یه بار', 'arrows-rotate', 1, 'آب گل‌ها، ملافه، فیلتر آب', 'مثلاً گل‌ها',
    { mode:'list', cycle:7, brief:true, fields:[['text', 'اسم']], views:['list'] }],
  log: ['ثبت روزانه', 'calendar-day', 5, 'خواب، خرج، حال اون روز', 'مثلاً خواب',
    { mode:'log', once:true, fields:[], views:['list', 'month'] }],
};
const TL_STARTS = [
  ['کتاب‌ها', 'book', 4, { mode:'list', fields:[['text', 'اسم کتاب'], ['text', 'نویسنده'], ['choice', 'وضعیت', ['می‌خوام بخونم', 'دارم می‌خونم', 'خوندم']], ['rate', 'امتیاز']], views:['list', 'board'] }],
  ['فیلم و سریال', 'film', 5, { mode:'list', done:true, fields:[['text', 'اسم'], ['choice', 'نوع', ['فیلم', 'سریال', 'مستند']], ['rate', 'امتیاز']], views:['list'] }],
  ['لیوان آب', 'droplet', 4, { mode:'log', once:true, fields:[['number', 'آب', 'لیوان']], views:['chart', 'month'], quick:0, goal:['day', 0, 8, 'min'] }],
  ['خواب', 'moon', 5, { mode:'log', once:true, fields:[['number', 'خواب', 'ساعت', true], ['rate', 'کیفیت'], ['long', 'یادداشت']], views:['chart', 'month', 'list'], stats:[['avg', 0, 'week'], ['avg', 0, 'month']] }],
  ['خرج‌ها', 'wallet', 2, { mode:'log', fields:[['number', 'مبلغ', 'دینار'], ['choice', 'بابت', ['خوراک', 'رفت‌وآمد', 'خونه', 'تفریح']], ['text', 'توضیح']], views:['list', 'chart'], stats:[['sum', 0, 'week'], ['sum', 0, 'month']] }],
  ['گل‌ها', 'seedling', 3, { mode:'list', cycle:7, brief:true, fields:[['text', 'اسم گل'], ['choice', 'جاش', ['پذیرایی', 'اتاق', 'بالکن']]], views:['list'] }],
  ['چمدون سفر', 'suitcase', 6, { mode:'list', done:true, reset:true, fields:[['text', 'وسیله'], ['choice', 'دسته', ['لباس', 'مدارک', 'برقی', 'بهداشتی']]], views:['list', 'board'] }],
  ['قرض و طلب', 'handshake', 7, { mode:'list', done:true, brief:true, fields:[['text', 'کی'], ['number', 'مبلغ', 'دینار'], ['choice', 'نوع', ['بدهکارم', 'طلبکارم']], ['date', 'تا کی', 3]], views:['list'], stats:[['sum', 1, 'open']] }],
];
function tlStartCfg(icon, color, s){
  // a field with no name of its own is called what the tool is called (`auto`)
  const fields = s.fields.map(([type, label, x, y]) => ({ id:tlUid(), type, label, ...(label ? {} : { auto:true }),
    ...(type === 'number' ? { unit:x || '', avg:!!y } : {}), ...(type === 'date' ? { lead:x ?? null } : {}),
    ...(type === 'choice' ? { options:x.map((l, i) => ({ id:tlUid(), label:l, color:TL_COLORS[(i + 3) % TL_COLORS.length] })) } : {}) }));
  const at = i => i == null ? null : fields[i].id;
  return tlFix({ icon, color:TL_COLORS[color], mode:s.mode, fields, views:s.views, done:!!s.done, reset:!!s.reset, once:!!s.once, brief:!!s.brief, task:false,
    cycle: s.cycle ? { days:s.cycle } : null, quick: s.quick != null ? { field:at(s.quick), step:1 } : null, remind:null,
    goal: s.goal ? { period:s.goal[0], field:at(s.goal[1]), target:s.goal[2], dir:s.goal[3] } : null, stats:(s.stats || []).map(([agg, i, scope]) => ({ agg, field:at(i), scope })) });
}
function openToolGallery(){ state.tlGallery = true; render(); }
function closeToolGallery(){ state.tlGallery = false; render(); }
// one line of a sheet to pick from: what it is, and what for
const tlPickRow = (icon, title, sub, onclick, color) => `<button type="button" onclick="${onclick}" class="w-full ${TL_CARD} p-3 flex items-center gap-4 text-right"><span class="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border ${color ? '' : 'bg-slate-800 border-slate-700 text-slate-300'}" ${color ? `style="${tagTint(color, '1f', '26')}"` : ''}>${fa(icon)}</span><span class="flex-1 min-w-0"><span class="block text-sm font-black text-slate-200">${title}</span><span class="block text-[11px] font-bold text-slate-500 mt-0.5">${sub}</span></span></button>`;
const tlKindList = () => `
  <div class="space-y-2.5">${Object.entries(TL_KINDS).map(([k, [name, icon, color, eg]]) => tlPickRow(icon, name, eg, `startTool('${k}')`, TL_COLORS[color])).join('')}</div>
  <div class="space-y-3"><p class="text-[11px] font-black text-slate-500">آماده</p><div class="flex flex-wrap gap-2">${TL_STARTS.map(([name, icon, color], i) => `<button type="button" onclick="startTool(${i})" class="h-10 px-3 rounded-xl border bg-slate-900 border-slate-800 flex items-center gap-2 text-[11px] font-black text-slate-300"><span class="flex" style="color:${TL_COLORS[color]}">${fa(icon, 'text-xs')}</span>${name}</button>`).join('')}</div></div>`;
const renderToolGallery = () => renderDialog({ title:'چی می‌خوای بسازی؟', wide:true, onClose:'closeToolGallery()', body:tlKindList() });

/* ---------- the builder ----------
   A short page: the name, what is written down, what the tool does. Only what the tool has is on it; the rest waits
   behind «+» with a word on what each piece is for. */
const TL_GUESS = [[/مسواک|دندون|نخ دندان/, 'tooth'], [/قرص|دارو|ویتامین|مکمل|کرم|پماد|شامپو/, 'pills'], [/آب\b|آب$|لیوان/, 'droplet'], [/قهوه|چای|چایی/, 'mug-hot'], [/کتاب|مطالعه|صفحه/, 'book'],
  [/ورزش|باشگاه|تمرین/, 'dumbbell'], [/پیاده|دویدن|قدم/, 'person-running'], [/دوچرخه/, 'bicycle'], [/خواب|بیدار/, 'moon'], [/ملافه|تخت/, 'bed'], [/گل|گیاه|گلدون/, 'seedling'], [/فیلم|سریال/, 'film'],
  [/آهنگ|موسیقی|ساز/, 'music'], [/بازی/, 'gamepad'], [/خرج|پول|پس‌انداز|پس انداز/, 'wallet'], [/خرید/, 'cart-shopping'], [/قرض|طلب|بدهی/, 'handshake'], [/سفر|چمدون/, 'suitcase'], [/نماز|دعا|قرآن/, 'hands-praying'],
  [/مدیتیشن|تمرکز/, 'brain'], [/میوه|رژیم/, 'apple-whole'], [/غذا|ناهار|شام|صبحانه/, 'utensils'], [/ماشین|روغن/, 'car'], [/نظافت|جارو|تمیز/, 'broom'], [/تماس|تلفن|زنگ/, 'phone'], [/کادو|هدیه|تولد/, 'gift'], [/درس|زبان|کلاس/, 'graduation-cap'],
  [/لباس/, 'shirt'], [/عکس/, 'camera'], [/نوشتن/, 'pen-nib'], [/گربه|سگ|حیوان/, 'paw']];
function startTool(which){
  const k = TL_KINDS[which], s = TL_STARTS[which];
  state.tlGallery = false;
  state.tlBuild = { id:null, name: s ? s[0] : '', eg: k ? k[4] : 'اسم', title: k ? k[0] : 'ابزار تازه', open:null, see:false, pvView:null, look:false, add:null, iconSet:!!s, from:null,
    cfg: s ? tlStartCfg(s[1], s[2], s[3]) : tlStartCfg(k[1] === 'plus' ? 'bolt' : k[1] === 'calendar-day' ? 'pen-nib' : k[1] === 'arrows-rotate' ? 'house' : k[1], k[2], k[5]) };
  state.tlBuild.from = k ? which : tlKind(state.tlBuild.cfg);
  render();
  if(k) focusEl('tl-name');
}
function editTool(id){
  const t = tlTool(id);
  if(!t) return;
  state.tlBuild = { id, name:t.name, eg:'اسم', title:'تغییر ابزار', cfg:tlRemindFit(tlCopy(t.cfg)), open:null, see:false, pvView:null, look:false, add:null, iconSet:true, from:tlKind(t.cfg) };
  render();
}
// a new one goes back to the choice it came from
function closeToolBuild(){ const b = state.tlBuild; state.tlBuild = null; if(b && !b.id && state.tools.length) state.tlGallery = true; render(); }
function tlB(patch){ Object.assign(state.tlBuild, patch); render(); }
// an hour set for the tool and hours set for its ticks: only one of the two, whichever the tool's shape asks for
const tlTickHour = f => /صبح/.test(f.label) ? '08:00' : /ظهر/.test(f.label) ? '13:00' : /عصر/.test(f.label) ? '17:00' : '21:00';
function tlRemindFit(c){
  const each = tlEach(c), one = tlFields(c).find(f => f.remind);
  if(each.length && c.remind){
    const keeps = each[c.remind >= '15:00' ? each.length - 1 : 0];
    each.forEach(f => { f.remind = f === keeps ? c.remind : f.remind || tlTickHour(f); });
    c.remind = null;
  } else if(!each.length && one){ c.remind = c.remind || one.remind; tlFields(c).forEach(f => delete f.remind); }
  return c;
}
function tlCfg(patch){ state.tlBuild.cfg = tlRemindFit(tlFix({ ...state.tlBuild.cfg, ...patch })); tlListToo(); render(); }
// the month can't show what is written beside a daily tick: the list comes on with it, and goes if it does
function tlListToo(){
  const b = state.tlBuild, c = b.cfg, more = !tlTickOnly(c) && tlFields(c).length > 1;
  if(b.from !== 'tick' || more === !!b.beside) return;
  b.beside = more;
  if(more && !c.views.includes('list')){ c.views = ['list', ...c.views]; b.listToo = true; b.pvView = 'list'; }
  else if(!more && b.listToo){ c.views = c.views.filter(v => v !== 'list'); if(!c.views.length) c.views = ['month']; b.listToo = false; b.pvView = null; }
}
// typing changes the preview only: the field being typed in stays as it is (Persian keyboards compose)
function tlPvSoon(){ const box = document.getElementById('tl-preview'); if(box) box.innerHTML = vaultScreen(tlPreview()); }
function tlPv(view){ state.tlBuild.pvView = view; tlPvSoon(); }
function tlNameIn(v){
  const b = state.tlBuild, hit = !b.iconSet && TL_GUESS.find(([re]) => re.test(v)), i = document.querySelector('#tl-look i');
  b.name = v;
  if(hit && i){ b.cfg.icon = hit[1]; i.className = `fa-solid fa-${hit[1]} text-xl`; }
  tlPvSoon();
}
const tlLabel = f => f.label.trim() || (f.auto && state.tlBuild.name.trim()) || TL_TYPES[f.type][0];
/* the config as it is kept: a name for everything left blank, and no blank options */
function tlDress(cfg){
  const c = tlCopy(cfg);
  c.fields.forEach(f => {
    f.label = tlLabel(f);
    if(!f.options) return;
    const some = f.options.some(o => !o.off && o.label.trim());
    f.options = f.options.filter(o => !some || !o.fresh || o.off || o.label.trim()).map(({ fresh, ...o }, i) => ({ ...o, label:o.label.trim() || `گزینهٔ ${fd(i + 1)}` }));
  });
  return tlFix(c);
}
const tlNewOpt = n => ({ id:tlUid(), label:'', color:TL_COLORS[(n + 3) % TL_COLORS.length], fresh:true });
function tlAddField(type){
  const b = state.tlBuild, f = { id:tlUid(), type, label:'', ...(b.cfg.mode === 'log' && !tlFields(b.cfg).length && ['number', 'check'].includes(type) ? { auto:true } : {}) }, chart = tlPossible(b.cfg).chart;
  if(type === 'choice') f.options = [tlNewOpt(0), tlNewOpt(1)];
  if(type === 'number') f.unit = '';
  if(type === 'date') f.lead = null;
  b.open = f.id; b.add = null;
  const cfg = tlFix({ ...b.cfg, fields:[...b.cfg.fields, f] });
  tlCfg(!chart && tlPossible(cfg).chart ? { fields:cfg.fields, views:[...cfg.views, 'chart'] } : { fields:cfg.fields });
  focusEl(`tl-l-${f.id}`);
}
// one tick a day, or a few with names
function tlTickMany(many){
  const c = state.tlBuild.cfg, ticks = tlFields(c);
  if(many === ticks.length > 1) return;
  if(many) return tlAddTick();
  const b = state.tlBuild, saved = b.id ? tlTool(b.id).cfg.fields.map(f => f.id) : [], extra = ticks.slice(1).map(f => f.id);
  tlBF(ticks[0].id).label = ''; tlBF(ticks[0].id).auto = true;
  c.fields.forEach(f => { if(extra.includes(f.id) && saved.includes(f.id)) f.off = true; });
  tlCfg({ fields:c.fields.filter(f => !extra.includes(f.id) || saved.includes(f.id)) });
}
// a second tick for the same day: صبح and شب, until they are called something else
function tlAddTick(){
  const c = state.tlBuild.cfg, ticks = tlFields(c), f = { id:tlUid(), type:'check', label: ticks.length === 1 ? 'شب' : '' };
  if(ticks.length === 1){ const one = tlBF(ticks[0].id); one.label = 'صبح'; delete one.auto; }
  tlCfg({ fields:[...c.fields, f] });
  if(ticks.length > 1) focusEl(`tl-l-${f.id}`);
}
const tlBF = id => state.tlBuild.cfg.fields.find(f => f.id === id);
function tlFSet(id, key, v, draw){ const f = tlBF(id); f[key] = v; if(key === 'label'){ if(v.trim()) delete f.auto; const head = document.getElementById(`tl-h-${id}`); if(head) head.textContent = tlLabel(f); } if(draw) tlCfg({}); else tlPvSoon(); }
// a day that is told about needs somewhere to be told: the morning brief, unless a reminder is set
function tlLead(id, v){ const c = state.tlBuild.cfg, first = v != null && !c.brief && !c.remind; tlBF(id).lead = v; tlCfg(first ? { brief:true } : {}); }
function tlFMove(id, dir){
  const list = [...state.tlBuild.cfg.fields], i = list.findIndex(f => f.id === id);
  let j = i + dir; while(list[j] && list[j].off) j += dir;
  if(!list[j]) return;
  [list[i], list[j]] = [list[j], list[i]];
  tlCfg({ fields:list });
}
// a piece that may hold something is put aside, not lost; one added a minute ago just goes
function tlFOff(id){
  const b = state.tlBuild, saved = b.id && tlTool(b.id).cfg.fields.some(f => f.id === id);
  b.open = null;
  if(saved){ tlBF(id).off = true; tlCfg({}); } else tlCfg({ fields:b.cfg.fields.filter(f => f.id !== id) });
}
function tlOAdd(fid){ const f = tlBF(fid), o = tlNewOpt(f.options.length); f.options.push(o); tlCfg({}); focusEl(`tl-o-${o.id}`); }
function tlOOff(fid, oid){
  const f = tlBF(fid), o = f.options.find(x => x.id === oid);
  if(tlOpts(f).length < 2) return;
  if(o.fresh) f.options = f.options.filter(x => x !== o); else o.off = true;
  tlCfg({});
}
function tlOColor(fid, oid){ const o = tlBF(fid).options.find(x => x.id === oid); o.color = TL_COLORS[(TL_COLORS.indexOf(o.color) + 1) % TL_COLORS.length]; tlCfg({}); }
function tlOSet(fid, oid, v){ tlBF(fid).options.find(o => o.id === oid).label = v; tlPvSoon(); }
function tlVToggle(v){
  const c = state.tlBuild.cfg, on = c.views.includes(v);
  if(!tlPossible(c)[v] || (on && c.views.length === 1)) return;
  if(!on) state.tlBuild.pvView = v;
  tlCfg({ views: on ? c.views.filter(x => x !== v) : [...c.views, v] });
}
function tlGoalSet(patch){ tlCfg({ goal:{ ...state.tlBuild.cfg.goal, ...patch } }); }
// a tick's goal in plain words: every day, or so many days of the week
function tlTimes(n){
  const month = { agg:'count', field:null, scope:'month' };
  tlCfg({ goal: n ? { period:'week', field:null, target:n, dir:'min' } : null, stats: n ? [month] : [{ agg:'streak', field:null, scope:null }, month] });
}
// hours set just now: the ones already gone today start tomorrow (the server goes on from this day and minute)
function tlFromNow(cfg){
  const n = new Date(), on = cfg.remind || tlRingTicks(cfg).length;
  return { reminded_on: on ? dateKey(n) : null, reminded_hm: on ? `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}` : null };
}
// a change to a tool that isn't made in its form («اعلان و زنگ», notify.js)
function tlSaveCfg(id, cfg){
  const t = tlTool(id), before = t.cfg;
  t.cfg = cfg;
  const row = { ...toolRow(t), ...(tlRings(cfg) !== tlRings(before) ? tlFromNow(cfg) : {}) };
  tlSend(() => sb.from('tools').update(row).eq('id', id), () => { t.cfg = before; });
  render();
}
function saveToolBuild(){
  const b = state.tlBuild, name = b.name.trim();
  if(!name){ b.see = false; render(); focusEl('tl-name'); return showInfoToast('یه اسم براش بذار', { icon:'pen', tone:'info' }); }
  if(!tlFields(b.cfg).length){ b.see = false; return showInfoToast('بگو چی می‌خوای بنویسی', { icon:'circle-info', tone:'info' }); }
  const cfg = tlDress(b.cfg);
  state.tlBuild = null;
  if(b.id){
    const t = tlTool(b.id), before = { name:t.name, cfg:t.cfg };
    Object.assign(t, { name, cfg });
    const row = { ...toolRow(t), ...(tlRings(cfg) !== tlRings(before.cfg) ? tlFromNow(cfg) : {}) };
    tlSend(() => sb.from('tools').update(row).eq('id', t.id), () => Object.assign(t, before));
    tlOnDaySync(t);
    return render();
  }
  const t = { id:uid(), name, cfg, position:state.tools.reduce((m, x) => Math.max(m, x.position + 1), 0), createdAt:new Date().toISOString() };
  state.tools.push(t);
  const row = { id:t.id, created_at:t.createdAt, ...toolRow(t), ...tlFromNow(cfg) };
  tlSend(() => sb.from('tools').insert(row), () => { state.tools = state.tools.filter(x => x.id !== t.id); });
  openTool(t.id);
  showInfoToast(`«${name}» به ${isDesk() ? 'منو' : 'بخش‌ها'} اضافه شد`);
}
/* the preview: the tool's own page with its own entries, or with made-up ones while it has none */
function tlSample(tool){
  const c = tool.cfg, today = dateKey(new Date()), log = c.mode === 'log', goal = c.goal && c.goal.target;
  const val = (f, i) => {
    if(f.type === 'number'){ const base = goal && c.goal.field === f.id && c.goal.period === 'day' ? goal : 8; return Math.max(1, Math.round(base * (0.6 + ((i * 7) % 5) / 10))); }
    if(f.type === 'choice'){ const o = tlOpts(f); return o.length ? o[i % o.length].id : null; }
    return { text:`${f.label} ${fd(i + 1)}`, rate:5 - (i % 3), check:i % 4 !== 3, date:addDaysKey(today, i * 3 + 1), time:`${String(8 + i % 12).padStart(2, '0')}:30`, long:i ? '' : 'یه یادداشت کوتاه' }[f.type];
  };
  return Array.from({ length: log ? 12 : 3 }, (_, i) => ({ id:'pv' + i, toolId:tool.id, createdAt:new Date(Date.now() - i * 86400000).toISOString(), v:Object.fromEntries(tlFields(c).map(f => [f.id, val(f, i)])),
    day: log ? addDaysKey(today, -i) : null, done: !!c.done && i === 2, doneDay: c.done && i === 2 ? today : null, every: c.cycle ? c.cycle.days : null, last: c.cycle && i ? addDaysKey(today, i - c.cycle.days) : null, past:[], taskId:null }));
}
function tlPreview(){
  const b = state.tlBuild, tool = { id: b.id || 'pv', name:b.name, cfg:tlDress(b.cfg) }, mine = b.id ? tlEntriesOf(b.id) : [];
  return `<div class="flex items-center gap-3 mb-4"><span class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border" style="${tagTint(tool.cfg.color, '1f', '26')}">${fa(tlIcon(tool.cfg.icon), 'text-sm')}</span><p class="text-sm font-black text-white truncate" dir="auto">${esc(tool.name) || 'بی‌اسم'}</p>${mine.length ? '' : '<span class="mr-auto text-[10px] font-bold text-slate-600 shrink-0">نمونه</span>'}</div>
    ${tlFields(tool.cfg).length ? `${tlNeedsForm(tool.cfg) ? `<div class="mb-6"><p class="text-[11px] font-black text-slate-500 mb-3">با زدن «+»</p><div inert class="${TL_CARD} p-4 space-y-4">${tlInputs(tool, {})}</div></div><p class="text-[11px] font-black text-slate-500 mb-3">صفحه‌ش</p>` : ''}${tlBody(tool, mine.length ? mine : tlSample(tool), true)}` : ''}`;
}
const tlSmall = 'w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs font-bold text-white focus:outline-none';
const tlPlus = (label, onclick) => `<button type="button" onclick="${onclick}" class="w-full py-3.5 border-2 border-dashed border-slate-700 rounded-2xl text-xs font-black text-slate-400">${fa('plus', 'ml-2 text-[10px]')}${label}</button>`;
function tlFieldRow(f, i, n){
  const open = state.tlBuild.open === f.id, name = tlLabel(f), type = TL_TYPES[f.type];
  let more = '';
  if(f.type === 'number') more = `<input id="tl-u-${f.id}" type="text" autocomplete="off" dir="auto" placeholder="واحد (ساعت، کیلو، دینار)" value="${ea(f.unit)}" oninput="tlFSet('${f.id}', 'unit', this.value)" class="${tlSmall}">
    ${state.tlBuild.cfg.mode === 'log' ? segmented([['sum', 'روی هم جمع بشه'], ['avg', 'میانگین گرفته بشه']], f.avg ? 'avg' : 'sum', k => `tlFSet('${f.id}', 'avg', ${k === 'avg'}, true)`) : ''}`;
  if(f.type === 'choice') more = `<div class="space-y-2">${tlOpts(f).map((o, x) => `<div class="flex items-center gap-2"><button type="button" onclick="tlOColor('${f.id}', '${o.id}')" aria-label="عوض کردن رنگ ${ea(o.label)}" class="w-10 h-10 shrink-0 flex items-center justify-center"><span class="w-5 h-5 rounded-full" style="background-color:${tlColor(o.color)}"></span></button><input id="tl-o-${o.id}" type="text" autocomplete="off" dir="auto" placeholder="گزینهٔ ${fd(x + 1)}" value="${ea(o.label)}" oninput="tlOSet('${f.id}', '${o.id}', this.value)" onkeydown="if(event.key==='Enter') tlOAdd('${f.id}')" class="${tlSmall}"><button type="button" onclick="tlOOff('${f.id}', '${o.id}')" aria-label="حذف گزینه" class="w-10 h-10 shrink-0 text-slate-500">${fa('xmark', 'text-xs')}</button></div>`).join('')}
    <button type="button" onclick="tlOAdd('${f.id}')" class="py-2 text-[11px] font-black text-indigo-400">+ گزینه</button></div>`;
  if(f.type === 'date' && state.tlBuild.cfg.mode === 'list') more = `<div class="space-y-2"><p class="text-[11px] font-black text-slate-500">خبر بده</p><div class="flex flex-wrap gap-1.5">${[[null, 'نه'], [0, 'همون روز'], [1, '۱ روز قبل'], [3, '۳ روز قبل'], [7, 'یه هفته قبل']].map(([v, l]) => choiceChip(l, (f.lead ?? null) === v, `tlLead('${f.id}', ${v})`)).join('')}</div></div>`;
  const act = (ic, label, onclick, off, cls = 'text-slate-400') => `<button type="button" onclick="${onclick}" ${off ? 'disabled' : ''} aria-label="${label} ${ea(name)}" class="h-10 px-3 flex items-center gap-2 text-[11px] font-black ${cls} disabled:opacity-30">${fa(ic, 'text-[10px]')}${label}</button>`;
  return `<div class="${TL_CARD}">
    <button type="button" onclick="tlB({ open:${open ? 'null' : `'${f.id}'`} })" aria-expanded="${open}" class="w-full min-w-0 flex items-center gap-3 p-4 text-right"><span class="text-slate-400 w-5 text-center shrink-0">${fa(type[1], 'text-xs')}</span><span id="tl-h-${f.id}" class="text-sm font-black text-slate-200 truncate">${esc(name)}</span><span class="text-[11px] font-bold text-slate-500 shrink-0">${name === type[0] ? '' : type[0]}</span>${fa(open ? 'chevron-up' : 'chevron-down', 'mr-auto text-[10px] text-slate-500')}</button>
    ${open ? `<div class="px-4 pb-2 space-y-3"><input id="tl-l-${f.id}" type="text" autocomplete="off" dir="auto" placeholder="اسمش" value="${ea(f.label)}" oninput="tlFSet('${f.id}', 'label', this.value)" class="${tlSmall}">${more}
      <div class="flex items-center justify-between -mx-3">${act('trash-can', f.type && state.tlBuild.id ? 'بردار' : 'حذف', `tlFOff('${f.id}')`, false, 'text-rose-400')}${n > 1 ? `<div class="flex">${act('arrow-up', 'بالاتر', `tlFMove('${f.id}', -1)`, !i)}${act('arrow-down', 'پایین‌تر', `tlFMove('${f.id}', 1)`, i === n - 1)}</div>` : ''}</div></div>` : ''}</div>`;
}

/* ---------- what a tool can do ----------
   (stats: a daily tick has its own two, ready, so it isn't asked)
   key: [icon, name, what it is for, can(cfg), on(cfg), patch to switch it on, patch to switch it off] */
// the page keeps the shape it was opened with: a tick added to a daily log doesn't turn it into another page
const tlFormKind = c => { const k = tlKind(c); return c.mode === 'list' || k === state.tlBuild.from ? k : 'log'; };
const tlTimed = c => c.mode === 'log' || !!c.cycle || tlOfType(c, 'date').some(f => f.lead != null);
const TL_DOES = {
  done:['square-check', 'تیک انجام‌شد', 'هر مورد یه مربع تیک داره', c => c.mode === 'list' && !c.cycle, c => c.done, () => ({ done:true }), () => ({ done:false })],
  reset:['rotate-left', 'شروع دوباره', 'یه دکمه همهٔ تیک‌ها رو برمی‌داره', c => c.done, c => c.reset, () => ({ reset:true }), () => ({ reset:false })],
  cycle:['arrows-rotate', 'هر چند روز یه بار', 'هر مورد خودش دوباره نوبتش می‌شه', c => c.mode === 'list', c => !!c.cycle, () => ({ cycle:{ days:7 }, done:false }), () => ({ cycle:null, done:true })],
  goal:['bullseye', 'هدف', c => c.mode === 'log' ? 'مثلاً روزی ۸ لیوان' : 'مثلاً ماهی ۲ کتاب', c => c.mode === 'log' ? tlFormKind(c) !== 'tick' : c.done, c => !!c.goal,
    c => { const f = c.mode === 'log' && (tlField(c, (c.quick || {}).field) || tlOfType(c, 'number')[0]); return { goal:{ period: c.mode === 'log' ? 'day' : 'month', field: f ? f.id : null, target: f ? 8 : c.mode === 'log' ? 1 : 2, dir:'min' } }; }, () => ({ goal:null })],
  remind:['bell', 'یادم بنداز', 'اعلان، سر ساعتی که می‌گی', tlTimed, c => !!c.remind || tlRingTicks(c).length > 0,
    c => tlEach(c).length ? { fields:c.fields.map(f => tlEach(c).includes(f) ? { ...f, remind:tlTickHour(f) } : f) } : { remind:'21:00' }, c => ({ remind:null, fields:c.fields.map(({ remind, ...f }) => f) })],
  span:['hourglass-half', 'تا چند هفته', 'بعدش دیگه خبر نمی‌ده و توی سررسیدها نمیاد', c => c.mode === 'log' || !!c.cycle, c => !!c.span, () => ({ span:{ from:dateKey(new Date()), weeks:4 } }), () => ({ span:null })],
  brief:['sun', 'توی سررسیدها', 'پایین کارهای امروز، و توی خلاصهٔ صبح', tlTimed, c => c.brief, () => ({ brief:true }), () => ({ brief:false })],
  task:['calendar-plus', 'فرستادن به امروز', 'با یه دکمه می‌ره توی کارهای امروز', c => c.mode === 'list', c => c.task, () => ({ task:true }), () => ({ task:false })],
  quick:['plus', 'دکمهٔ + سریع', 'با یه ضربه زیاد می‌شه، بدون فرم', c => c.mode === 'log' && tlOfType(c, 'number').length > 0, c => !!c.quick, c => ({ quick:{ field:tlOfType(c, 'number')[0].id, step:1 }, once:true }), () => ({ quick:null })],
  stats:['chart-simple', 'عددهای بالای صفحه', c => c.mode === 'log' ? 'جمع، میانگین، روز پشت سر هم' : 'جمع و تعداد', c => !tlTickOnly(c), c => c.stats.length > 0, c => ({ stats:tlStatChoices(c).slice(0, 1) }), () => ({ stats:[] })],
};
// always on the page for that kind, on or off; anything else shows up once it is on
const TL_MAIN = { tick:['remind', 'span', 'brief'], count:['goal', 'remind', 'brief'], list:['done'], cycle:['cycle', 'remind', 'span', 'brief'], log:['remind', 'brief'] };
function tlDo(key){
  const b = state.tlBuild, d = TL_DOES[key], on = d[4](b.cfg);
  b.open = on || !tlDoDetail(key, tlFix({ ...b.cfg, ...d[5](b.cfg) })) ? null : key; b.add = null;
  tlCfg((on ? d[6] : d[5])(b.cfg));
}
const tlSame = (a, b) => a.agg === b.agg && (a.field || null) === (b.field || null) && (a.scope || null) === (b.scope || null);
// the numbers worth having on top, ready to tap
function tlStatChoices(c){
  const log = c.mode === 'log', nums = tlOfType(c, 'number', 'rate');
  return [...(log ? [{ agg:'streak', field:null, scope:null }, { agg:'count', field:null, scope:'month' }] : [{ agg:'count', field:null, scope: c.done ? 'open' : 'all' }]),
    ...nums.flatMap(f => log ? (tlMeasureAgg(f) === 'avg' ? [['avg', 'week'], ['avg', 'month'], ['max', 'all']] : [['sum', 'week'], ['sum', 'month'], ['max', 'all']]) .map(([agg, scope]) => ({ agg, field:f.id, scope }))
      : [{ agg: f.type === 'rate' ? 'avg' : 'sum', field:f.id, scope: c.done ? 'open' : 'all' }])];
}
function tlStatName(c, s){
  if(s.agg === 'streak') return TL_AGG.streak;
  const f = s.field && tlField(c, s.field), scope = (TL_SCOPE[c.mode] || {})[s.scope] || '';
  return `${s.agg === 'count' ? (tlTickOnly(c) ? 'روزها' : 'تعداد') : `${TL_AGG[s.agg]} ${f ? tlLabel(f) : ''}`} · ${scope}`;
}
function tlStatFlip(i){
  const c = state.tlBuild.cfg, s = tlStatAll(c)[i];
  tlCfg({ stats: c.stats.some(x => tlSame(x, s)) ? c.stats.filter(x => !tlSame(x, s)) : [...c.stats, s] });
}
const tlStatAll = c => { const ready = tlStatChoices(c); return [...ready, ...c.stats.filter(s => !ready.some(x => tlSame(x, s)))]; };
// how a piece is set, in a few words
function tlDoSum(key, c){
  if(key === 'cycle') return `هر ${fd(c.cycle.days)} روز`;
  if(key === 'span'){ const s = tlSpan(c); return `${fd(c.span.weeks)} هفته، تا ${jDate(s.last)}${s.over ? '، تموم شده' : ''}`; }
  if(key === 'remind' && c.ring) return 'زنگ، ' + tlDoSum(key, { ...c, ring:false });
  if(key === 'remind' && !c.remind) return tlRingTicks(c).map(f => `${tlLabel(f)} ${fd(f.remind)}`).join('، ') + '، اگه تیک نزده باشم';
  if(key === 'remind') return `${fd(c.remind)}${c.mode === 'log' ? '، اگه ثبت نکرده باشم' : '، روزی که نوبتشه'}`;
  if(key === 'goal'){ const g = c.goal, f = g.field && tlField(c, g.field); return `${{ day:'هر روز', week:'هر هفته', month:'هر ماه' }[g.period]} ${g.dir === 'max' ? 'حداکثر' : 'حداقل'} ${fd(g.target)}${f ? (f.unit ? ' ' + f.unit : '') : ' بار'}`; }
  if(key === 'quick') return `هر ضربه ${fd(c.quick.step)}`;
  if(key === 'stats') return c.stats.map(s => tlStatName(c, s)).join('، ');
  return '';
}
const tlNumIn = (id, label, value, set) => `<input id="${id}" type="text" autocomplete="off" inputmode="decimal" aria-label="${label}" value="${ea(fd(value))}" oninput="const n=tlParse(this.value); if(n>0){ ${set}; tlPvSoon(); }" class="${tlSmall}">`;
function tlDoDetail(key, c){
  if(key === 'cycle') return c.cycle ? tlStepper(c.cycle.days, 1, 730, 'tlCycleDays', 'روز') : '';
  if(key === 'span') return c.span ? tlStepper(c.span.weeks, 1, 104, 'tlSpanWeeks', 'هفته', [1, 2, 4, 8, 12]) : '';
  const loud = key === 'remind' ? segmented([['n', 'اعلان'], ['r', 'زنگ']], c.ring ? 'r' : 'n', k => `tlCfg({ ring:${k === 'r'} })`) : '';
  if(key === 'remind' && tlRingTicks(c).length) return loud + tlEach(c).map(f => `<div class="space-y-2"><p class="text-[11px] font-black text-slate-400" dir="auto">${esc(tlLabel(f))}</p><div class="flex gap-2">${tlPickBtn(f.remind ? fd(f.remind) : 'بی‌یادآوری', f.remind, false, `tlTime('build', '${f.id}')`, 'clock')}${f.remind ? tlClearBtn(`tlTickQuiet('${f.id}')`) : ''}</div></div>`).join('');
  if(key === 'remind') return c.remind ? loud + tlPickBtn(fd(c.remind), true, false, "tlTime('build')", 'clock') : '';
  if(key === 'quick' && c.quick){
    const nums = tlOfType(c, 'number');
    return `${nums.length > 1 ? `<div class="flex flex-wrap gap-1.5">${nums.map(f => choiceChip(esc(tlLabel(f)), c.quick.field === f.id, `tlCfg({ quick:{ field:'${f.id}', step:1 } })`)).join('')}</div>` : ''}
      <div class="flex items-center gap-3"><span class="text-[11px] font-bold text-slate-500 shrink-0">هر ضربه</span>${tlNumIn('tl-step', 'هر ضربه چقدر', c.quick.step, 'state.tlBuild.cfg.quick.step=n')}</div>`;
  }
  if(key === 'goal' && c.goal){
    const g = c.goal, nums = tlOfType(c, 'number'), f = g.field && tlField(c, g.field);
    return `${nums.length && tlFormKind(c) !== 'count' ? `<div class="flex flex-wrap gap-1.5">${nums.map(x => choiceChip(esc(tlLabel(x)), g.field === x.id, `tlGoalSet({ field:'${x.id}' })`)).join('')}${choiceChip(c.mode === 'list' ? 'تعداد انجام‌شده' : 'تعداد ثبت', !g.field, 'tlGoalSet({ field:null })')}</div>` : ''}
      ${segmented([['day', 'هر روز'], ['week', 'هر هفته'], ['month', 'هر ماه']], g.period, k => `tlGoalSet({ period:'${k}' })`)}
      <div class="flex items-center gap-3"><div class="w-40 shrink-0">${segmented([['min', 'حداقل'], ['max', 'حداکثر']], g.dir, k => `tlGoalSet({ dir:'${k}' })`)}</div>${tlNumIn('tl-goal', 'عدد هدف', g.target, 'state.tlBuild.cfg.goal.target=n')}${f && !f.unit ? '' : `<span class="text-[11px] font-bold text-slate-500 shrink-0">${f ? esc(f.unit) : 'بار'}</span>`}</div>`;
  }
  if(key === 'stats' && c.stats.length) return `<div class="flex flex-wrap gap-2">${tlStatAll(c).map((s, i) => choiceChip(esc(tlStatName(c, s)), c.stats.some(x => tlSame(x, s)), `tlStatFlip(${i})`)).join('')}</div>`;
  return '';
}
function tlDoRow(key){
  const c = state.tlBuild.cfg, [icon, name, , , isOn] = TL_DOES[key], on = isOn(c), sum = on ? tlDoSum(key, c) : '', open = on && state.tlBuild.open === key;
  const text = `<span class="text-slate-400 w-5 text-center shrink-0">${fa(icon, 'text-xs')}</span><span class="flex-1 min-w-0"><span class="block text-sm font-black text-slate-200">${name}</span>${sum ? `<span class="block text-[11px] font-bold text-indigo-400 mt-0.5">${esc(sum)}${fa(open ? 'chevron-up' : 'chevron-down', 'mr-1.5 text-[8px]')}</span>` : ''}</span>`;
  return `<div class="${TL_CARD}"><div class="flex items-center gap-3 pl-4">
      <button type="button" onclick="${sum ? `tlB({ open:${open ? 'null' : `'${key}'`} })` : `tlDo('${key}')`}" ${sum ? `aria-expanded="${open}"` : ''} class="flex-1 min-w-0 flex items-center gap-3 p-4 pl-0 text-right">${text}</button>${switchBtn(on, `tlDo('${key}')`, name)}</div>
    ${open ? `<div class="px-4 pb-4 space-y-3">${tlDoDetail(key, c)}</div>` : ''}</div>`;
}
function tlTickQuiet(fid){ delete tlBF(fid).remind; tlCfg({}); }
function tlSpanWeeks(n){ tlCfg({ span:{ ...state.tlBuild.cfg.span, weeks:n } }); }
function tlCycleDays(n){ tlCfg({ cycle:{ days:n } }); }
const tlDoShown = c => { const main = TL_MAIN[tlFormKind(c)]; return Object.keys(TL_DOES).filter(k => TL_DOES[k][3](c) && !(k === 'quick' && tlFormKind(c) === 'count') && (main.includes(k) || TL_DOES[k][4](c))); };
const tlDoRest = c => { const shown = tlDoShown(c); return Object.keys(TL_DOES).filter(k => TL_DOES[k][3](c) && !(k === 'quick' && tlFormKind(c) === 'count') && !shown.includes(k)); };
const tlTypeRows = () => `<div class="grid grid-cols-2 gap-2.5">${Object.entries(TL_TYPES).map(([k, [l, ic, eg]]) => `<button type="button" onclick="tlAddField('${k}')" class="${TL_CARD} p-3.5 text-right min-w-0"><span class="flex items-center gap-2.5 text-sm font-black text-slate-200"><span class="w-5 text-center text-slate-400">${fa(ic, 'text-xs')}</span>${l}</span><span class="block text-[11px] font-bold text-slate-500 mt-1">${eg}</span></button>`).join('')}</div>`;
// «+»: what could be added, each with a word on what it's for
function renderToolAdd(){
  const c = state.tlBuild.cfg, field = state.tlBuild.add === 'field', simple = ['tick', 'count'].includes(tlFormKind(c));
  const rows = field ? tlTypeRows() : tlDoRest(c).map(k => tlPickRow(TL_DOES[k][0], TL_DOES[k][1], typeof TL_DOES[k][2] === 'function' ? TL_DOES[k][2](c) : TL_DOES[k][2], `tlDo('${k}')`)).join('');
  return renderDialog({ title: field ? 'چی می‌خوای بنویسی؟' : 'چی اضافه بشه؟', onClose:'tlB({ add:null })',
    body:`<div class="space-y-2.5">${rows}${!field && simple ? tlPickRow('pen', 'نوشتن چیز دیگه', 'یادداشت، عدد، امتیاز و…', "tlB({ add:'field' })") : ''}</div>` });
}
function tlWhat(){
  const b = state.tlBuild, c = b.cfg, kind = tlFormKind(c), on = tlFields(c), off = c.fields.filter(f => f.off), head = t => `<h3 class="text-sm font-black text-white">${t}</h3>`;
  const g = c.goal, weekly = !!g && g.period === 'week' && g.dir === 'min';
  const back = off.length ? `<div class="flex items-center gap-2 flex-wrap"><span class="text-[11px] font-bold text-slate-500">برداشته:</span>${off.map(f => `<button type="button" onclick="tlFSet('${f.id}', 'off', false, true)" class="h-9 px-3 rounded-lg text-[11px] font-bold border bg-slate-800 text-slate-400 border-slate-700">${fa('rotate-left', 'ml-1.5 text-[9px]')}${esc(tlLabel(f))}</button>`).join('')}</div>` : '';
  if(kind === 'tick') return `
    <section class="space-y-3">${head('چند وقت یه بار؟')}
      ${segmented([['d', 'هر روز'], ['w', 'چند روز در هفته']], g ? 'w' : 'd', k => `tlTimes(${k === 'w' ? 3 : 0})`)}
      ${weekly ? `<div class="grid grid-cols-6 gap-2">${[1, 2, 3, 4, 5, 6].map(n => `<button type="button" onclick="tlTimes(${n})" aria-pressed="${g.target === n}" aria-label="${fd(n)} روز در هفته" class="h-11 rounded-xl border text-sm font-black ${g.target === n ? 'bg-indigo-600 text-white border-indigo-500/20' : 'bg-slate-900 text-slate-400 border-slate-800'}">${fd(n)}</button>`).join('')}</div>` : ''}
    </section>
    <section class="space-y-3">${head('روزی چند تا تیک؟')}
      ${segmented([['1', 'یکی'], ['n', 'چند تا']], on.length > 1 ? 'n' : '1', k => `tlTickMany(${k === 'n'})`)}
      ${on.length > 1 ? on.map(f => `<div class="flex items-center gap-2">${tlBox(false)}<input id="tl-l-${f.id}" type="text" autocomplete="off" dir="auto" placeholder="اسم تیک" value="${ea(f.label)}" oninput="tlFSet('${f.id}', 'label', this.value)" class="${tlSmall}"><button type="button" onclick="tlFOff('${f.id}')" aria-label="حذف ${ea(tlLabel(f))}" class="w-10 h-10 shrink-0 text-slate-500">${fa('xmark', 'text-xs')}</button></div>`).join('') : ''}
      ${on.length > 1 ? tlPlus('یه تیک دیگه', 'tlAddTick()') : ''}${back}
    </section>`;
  if(kind === 'count'){ const f = on[0]; return `
    <section class="space-y-3"><div class="grid grid-cols-2 gap-3">
      <div class="space-y-2">${head('چی بشمرم؟')}<input id="tl-u-${f.id}" type="text" autocomplete="off" dir="auto" placeholder="لیوان، صفحه، قدم" value="${ea(f.unit)}" oninput="tlFSet('${f.id}', 'unit', this.value)" class="${tlSmall}"></div>
      <div class="space-y-2">${head('هر ضربه چند تا؟')}${tlNumIn('tl-step', 'هر ضربه چند تا', c.quick.step, 'state.tlBuild.cfg.quick.step=n')}</div></div>${back}</section>`; }
  return `
    <section class="space-y-3">${head(c.mode === 'list' ? 'هر مورد چی داشته باشه؟' : 'هر بار چی بنویسم؟')}
      ${on.map((f, i) => tlFieldRow(f, i, on.length)).join('')}
      ${on.length ? tlPlus('یه چیز دیگه', "tlB({ add:'field' })") : tlTypeRows()}${back}
    </section>
    ${c.mode === 'log' && on.length && !c.quick && !tlTicks(c).length ? `<section class="space-y-3">${head('روزی چند بار؟')}${segmented([['1', 'یه بار'], ['n', 'چند بار']], c.once ? '1' : 'n', k => `tlCfg({ once:${k === '1'} })`)}</section>` : ''}`;
}
function tlBuildForm(){
  const b = state.tlBuild, c = b.cfg, can = tlPossible(c), kind = tlFormKind(c), views = Object.keys(TL_VIEWS).filter(k => can[k]), head = t => `<h3 class="text-sm font-black text-white">${t}</h3>`;
  return `
    <section class="space-y-3">
      <div class="flex items-center gap-3"><button type="button" id="tl-look" onclick="tlB({ look:${!b.look} })" aria-expanded="${b.look}" aria-label="آیکون و رنگ" class="relative w-14 h-14 shrink-0 rounded-2xl border flex items-center justify-center" style="${tagTint(c.color, '1f', '66')}">${fa(tlIcon(c.icon), 'text-xl')}</button>
        <input id="tl-name" type="text" autocomplete="off" dir="auto" aria-label="اسم" placeholder="${b.eg}" value="${ea(b.name)}" oninput="tlNameIn(this.value)" enterkeyhint="done" onkeydown="if(event.key==='Enter') this.blur()" class="${titleInputCls()}"></div>
      ${b.look ? `<div class="${TL_CARD} p-4 space-y-4"><div class="flex flex-wrap justify-between gap-2">${TL_COLORS.map(x => `<button type="button" onclick="tlCfg({ color:'${x}' })" aria-label="رنگ" aria-pressed="${c.color === x}" class="w-8 h-8 rounded-full ${c.color === x ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-900' : ''}" style="background-color:${x}"></button>`).join('')}</div>
        <div class="grid grid-cols-6 gap-2">${TL_ICONS.map(x => `<button type="button" onclick="state.tlBuild.iconSet=true; tlCfg({ icon:'${x}' })" aria-label="${x}" aria-pressed="${c.icon === x}" class="h-10 rounded-xl flex items-center justify-center ${c.icon === x ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400'}">${fa(x, 'text-sm')}</button>`).join('')}</div></div>` : ''}
    </section>
    ${tlWhat()}
    ${tlFields(c).length ? `<section class="space-y-3">${head('چی کار کنه؟')}${tlDoShown(c).map(tlDoRow).join('')}${tlDoRest(c).length ? tlPlus('قابلیت دیگه', "tlB({ add:'do' })") : tlPlus('کنارش چیزی هم بنویسم', "tlB({ add:'field' })")}</section>` : ''}
    ${tlFields(c).length && views.length > 1 && kind !== 'tick' ? `<section class="space-y-3">${head('چه شکلی ببینمش؟')}
      <div class="grid ${GRID_COLS[views.length]} gap-2">${views.map(k => { const y = c.views.includes(k), [l, ic] = TL_VIEWS[k]; return `<button type="button" onclick="tlVToggle('${k}')" aria-pressed="${y}" class="py-3 rounded-xl border flex flex-col items-center gap-1.5 ${y ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40' : 'bg-slate-900 text-slate-500 border-slate-800'}">${fa(ic, 'text-sm')}<span class="text-[11px] font-black">${l}</span></button>`; }).join('')}</div>
    </section>` : ''}`;
}
function renderToolBuilder(){
  const b = state.tlBuild, desk = isDesk();
  const del = b.id ? `<button type="button" onclick="tlDeleteTool('${b.id}')" aria-label="حذف ابزار" class="w-10 h-10 flex items-center justify-center text-rose-500 bg-rose-500/10 rounded-xl border border-rose-500/20">${fa('trash-can', 'text-xs')}</button>` : '';
  const save = cls => `<button type="button" onclick="saveToolBuild()" class="${cls} bg-indigo-600 text-white font-black">${b.id ? 'ذخیره' : 'بساز'}</button>`;
  const header = `<header class="shrink-0 bg-slate-950 border-b border-slate-800 px-4 ${desk ? 'h-20 px-8' : 'py-3'} flex items-center gap-3 z-10">
      <button type="button" onclick="closeToolBuild()" aria-label="بازگشت" class="w-10 h-10 flex items-center justify-center text-slate-400 bg-slate-900 rounded-xl border border-slate-800">${fa('arrow-right', 'text-xs')}</button>
      <h1 class="text-base font-black text-white flex-1">${b.title}</h1>${del}${desk ? save('px-5 h-10 rounded-xl text-xs') : ''}</header>`;
  const preview = `<div id="tl-preview" class="max-w-md mx-auto">${desk || b.see ? tlPreview() : ''}</div>`;
  if(desk) return `<div class="modal-overlay absolute inset-0 z-[60] bg-slate-950 flex flex-col" role="dialog" aria-label="${b.title}">${header}
    <div class="flex-1 min-h-0 flex"><div class="flex-1 overflow-y-auto custom-scrollbar p-8" data-scroll="tl-form"><div class="max-w-xl mx-auto space-y-8">${tlBuildForm()}</div></div>
      <div class="flex-1 overflow-y-auto custom-scrollbar p-8 border-r border-slate-800 bg-slate-900/30" data-scroll="tl-pv">${preview}</div></div></div>`;
  return `<div class="modal-overlay fixed inset-0 z-[60] bg-slate-950 flex flex-col" role="dialog" aria-label="${b.title}">${header}
    <div class="flex-1 overflow-y-auto no-scrollbar p-4 pb-8" data-scroll="tl-${b.see ? 'see' : 'make'}">${b.see ? preview : `<div class="space-y-8">${tlBuildForm()}</div>`}</div>
    <div class="shrink-0 flex items-stretch gap-3 px-4 pt-3 pb-11 border-t border-slate-800 bg-slate-950">${save('flex-1 h-12 rounded-2xl text-sm')}<button type="button" onclick="tlB({ see:${!b.see} })" class="h-12 px-5 rounded-2xl bg-slate-900 border border-slate-800 text-xs font-black text-slate-300">${fa(b.see ? 'pen' : 'eye', 'ml-2')}${b.see ? 'برگرد' : 'ببینمش'}</button></div></div>`;
}
function toolOverlays(){
  if(state.view !== 'tools' || vaultHides('tools')) return '';
  // .tl-fit (ui.css): on the phone they end above the keyboard, buttons and all
  const up = html => html && `<div class="tl-fit">${html}</div>`;
  return [state.tlGallery ? renderToolGallery() : '', up(state.tlBuild ? renderToolBuilder() : ''), state.tlBuild && state.tlBuild.add ? renderToolAdd() : '', state.tlDayList ? renderToolDayList() : '', up(state.tlEd ? renderToolEntryDialog() : ''),
    state.timeDlg && state.timeDlg.key === 'tool' ? timeDialog() : ''].join('');
}

/* ---------- «زنگ»: what the phone rings for (widgetSnapshot, ui-widget.js) ----------
   The same rule as the server's (toolRemindRun), a week ahead: [{ title, at }]. The title is the tool's name alone,
   as in the server's push: the app knows by title and time that the two are one ring. An hour already gone is left
   out — a tool made at noon must not ring for this morning. */
function toolAlarms(){
  if(vaultHides('tools')) return [];
  const now = new Date(), today = dateKey(now), out = [];
  (state.tools || []).filter(t => t.cfg.ring).forEach(t => {
    const ticks = tlRingTicks(t.cfg), span = tlSpan(t.cfg), entries = tlEntriesOf(t.id);
    if(!t.cfg.remind && !ticks.length) return;
    const waits = t.cfg.mode === 'list' ? entries.map(e => tlOnDay(t, e)).filter(Boolean).sort()[0] : today; // the first day something waits
    for(let i = 0; waits && i < 8; i++){
      const day = addDaysKey(today, i);
      if(day < waits || (span && day > span.last) || !notifyAllowed('tool:' + t.id, day)) continue;
      const hours = t.cfg.remind ? (t.cfg.mode === 'log' && tlDayKept(t, entries, day) ? [] : [t.cfg.remind]) : ticks.filter(f => !tlTicked(t.id, f.id, day)).map(f => f.remind);
      new Set(hours).forEach(hm => { const at = new Date(`${day}T${hm}:00`).getTime(); if(at > now.getTime()) out.push({ title:t.name, at }); });
    }
  });
  return out;
}

/* ---------- outside its own page: «سررسیدها» (its reminders are send-push's, toolRemindRun) ---------- */
// { today: logs with nothing for today yet, dated: what's due } (ui-today.js, dueCard)
function toolBriefRows(){
  const out = { today:[], dated:[] };
  if(vaultHides('tools')) return out;
  const today = dateKey(new Date());
  (state.tools || []).filter(t => t.cfg.brief && !tlOver(t.cfg)).forEach(t => {
    const entries = tlShown(t), icon = tlIcon(t.cfg.icon), go = `openTool('${t.id}')`;
    if(t.cfg.mode === 'log'){
      const g = tlGoal(t, entries);
      if(g && g.period === 'day' && !g.max){ if(!g.ok) out.today.push({ icon, tone:'text-indigo-400', text:esc(t.name), sub:`${tlNum(g.value)} از ${tlUnit(g.target, g.field)}`, go }); }
      else if(!tlDayKept(t, entries, today)) out.today.push({ icon, tone:'text-indigo-400', text:esc(t.name), sub:'امروز هنوز ثبت نشده', go });
    } else entries.forEach(e => { const d = tlDue(t, e); if(tlIsDue(d)) out.dated.push({ n:d.n, icon, text:esc(tlTitle(t, e)), sub:`${esc(t.name)} · ${tlDueText(d)}`, go }); });
  });
  return out;
}
