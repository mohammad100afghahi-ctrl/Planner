/* ---------- مدار UI: ابزارها ----------
   The user's own small sections, put together from ready pieces instead of being built one by one.
   A tool answers three questions, and its config (`cfg`) holds the answers:
     1. what do I write down?   cfg.fields  (text, number, choice, …) and cfg.mode:
                                'list' = things in a list, 'log' = something that belongs to a day
     2. how do I see it?        cfg.views   (list, board, month, chart)
     3. what does it do itself? cfg.<block> (done, cycle, task, reset, once, quick, goal, stats, brief, remind)
   No formulas and no «if this then that» on purpose: a job that needs those gets a section of its own.
   Two tables (sql/tools.sql): tools (name, config) and tool_entries (data) — both sealed (vault.js); a
   piece the user takes away is only hidden (`off`), so what was written with it is still there. */
const TL_COLORS = ['#e24e50', '#ffb700', '#d9783a', '#7fbf6a', '#22c7dd', '#8b8cf0', '#e06bb0', '#c9c9d1'];
const TL_ICONS = ['shapes', 'book', 'film', 'music', 'gamepad', 'seedling', 'droplet', 'mug-hot', 'utensils', 'moon', 'sun', 'person-running',
  'dumbbell', 'bicycle', 'car', 'plane', 'suitcase', 'cart-shopping', 'wallet', 'coins', 'handshake', 'gift', 'users', 'paw',
  'house', 'plug', 'shirt', 'camera', 'palette', 'graduation-cap', 'pen-nib', 'laptop', 'star', 'heart', 'bolt', 'flag'];
const TL_TYPES = {
  text:['متن', 'font'], number:['عدد', 'hashtag'], choice:['انتخاب', 'list-ul'], check:['تیک', 'square-check'],
  rate:['امتیاز', 'star'], date:['تاریخ', 'calendar'], time:['ساعت', 'clock'], long:['یادداشت', 'align-right'],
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
function tlNextDue(e){ return e.last ? addDaysKey(e.last, e.every) : dateKey(new Date(e.createdAt)); }
// the nearest thing an open entry waits for: { n: days left, day }, or null
function tlDue(tool, e){
  if(tool.cfg.mode !== 'list' || e.done) return null;
  const out = [];
  if(tool.cfg.cycle && e.every) out.push({ day:tlNextDue(e), lead:0, cycle:true });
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
  const value = tlAgg(g.field ? 'sum' : 'count', g.field, inside);
  return { value, target:g.target, period:g.period, max:g.dir === 'max', field:g.field ? tlField(tool.cfg, g.field) : null,
    ok: g.dir === 'max' ? value <= g.target : value >= g.target, part: Math.min(1, value / g.target) };
}
function tlStat(tool, entries, s){
  if(s.agg === 'streak') return { text:fd(tlStreak(tool, entries)), label:TL_AGG.streak };
  const f = s.field ? tlField(tool.cfg, s.field) : null;
  const from = ['week', 'month'].includes(s.scope) ? tlPeriodStart(s.scope) : null;
  const rows = entries.filter(e => s.scope === 'open' ? !e.done : !from || (tlCountDay(tool, e) || '') >= from);
  const n = tlAgg(s.agg, s.field, rows);
  return { text: n == null ? '—' : f ? tlUnit(n, f) : tlNum(n), label:`${s.agg === 'count' ? 'تعداد' : `${TL_AGG[s.agg]} ${esc(f ? f.label : '')}`} · ${(TL_SCOPE[tool.cfg.mode] || {})[s.scope] || ''}` };
}

/* ---------- a config made safe: nothing points at a piece that isn't there ---------- */
function tlPossible(cfg){
  return { list:true, board:tlOfType(cfg, 'choice').length > 0, month:cfg.mode === 'log' || tlOfType(cfg, 'date').length > 0,
    chart:cfg.mode === 'log' && tlOfType(cfg, 'number', 'rate').length > 0 };
}
const TL_VIEW_NEEDS = { board:'اول یه «انتخاب» اضافه کن', month:'اول یه «تاریخ» اضافه کن', chart:'نمودار برای ثبت روزانه‌ایه که «عدد» یا «امتیاز» داره' };
/* What comes back from the server or a restored backup is data, not trusted markup: ids go into onclick="…",
   so only plain ids, days, times and numbers get past here and toolEntryFromRow. */
const tlSafeId = id => typeof id === 'string' && /^[a-z0-9]{1,24}$/i.test(id);
const tlSafeDay = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
const tlSafeNum = (n, or = null) => typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : or;
function tlFix(raw){
  const cfg = { icon:'shapes', color:TL_COLORS[0], mode:'list', ...(raw || {}) };
  cfg.mode = cfg.mode === 'log' ? 'log' : 'list';
  cfg.color = tlColor(cfg.color); cfg.icon = tlIcon(cfg.icon);
  cfg.fields = (Array.isArray(cfg.fields) ? cfg.fields : []).filter(f => f && tlSafeId(f.id) && Object.hasOwn(TL_TYPES, f.type));
  cfg.fields.forEach(f => {
    f.label = String(f.label == null ? '' : f.label);
    if(f.type === 'choice') f.options = (Array.isArray(f.options) ? f.options : []).filter(o => o && tlSafeId(o.id)).map(o => ({ ...o, label:String(o.label == null ? '' : o.label), color:tlColor(o.color) }));
    if(f.type === 'date') f.lead = tlSafeNum(f.lead);
  });
  cfg.remind = /^([01]\d|2[0-3]):[0-5]\d$/.test(cfg.remind || '') ? cfg.remind : null;
  if(cfg.cycle) cfg.cycle = { days:Math.max(1, Math.round(tlSafeNum(cfg.cycle.days, 7))) };
  if(cfg.quick) cfg.quick = { field:cfg.quick.field, step:tlSafeNum(cfg.quick.step, 1) || 1 };
  if(cfg.goal) cfg.goal = { field:cfg.goal.field || null, target:tlSafeNum(cfg.goal.target, 1), period:Object.hasOwn(TL_PERIOD, cfg.goal.period) ? cfg.goal.period : 'day', dir:cfg.goal.dir === 'max' ? 'max' : 'min' };
  const can = tlPossible(cfg), list = cfg.mode === 'list';
  cfg.views = [...new Set(cfg.views || [])].filter(v => Object.hasOwn(TL_VIEWS, v) && can[v]); // the first one is what the page opens on
  if(!cfg.views.length) cfg.views = ['list'];
  if(list){ cfg.once = false; cfg.quick = null; if(cfg.cycle) cfg.done = false; if(!cfg.done) cfg.reset = false; }
  else { cfg.done = cfg.reset = cfg.task = false; cfg.cycle = null; }
  if(cfg.quick && !(tlField(cfg, cfg.quick.field) && ['number', 'check'].includes(tlField(cfg, cfg.quick.field).type))) cfg.quick = null;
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
    every:Math.round(tlSafeNum(d.every, 0)) || null, last:tlSafeDay(d.last), past:(Array.isArray(d.past) ? d.past : []).filter(tlSafeDay), taskId:d.taskId || null, onDay:tlSafeDay(r.on_day) };
}
// kind, brief, remind_at and an entry's on_day are all the server may know (send-push/tools-today.ts): when, never what
const toolRow = t => ({ name:t.name, config:JSON.stringify(t.cfg), position:t.position, remind_at:t.cfg.remind || null, kind:t.cfg.mode, brief:!!t.cfg.brief });
// a list: the day the entry's turn starts; a log: its day, once it counts as kept
function tlOnDay(tool, e){
  if(!tool) return null;
  if(tool.cfg.mode === 'log') return e.day && tlDayKept(tool, [e], e.day) ? e.day : null;
  const due = tlDue(tool, e);
  return due ? addDaysKey(due.day, -due.lead) : null;
}
function toolEntryRow(e){
  const { v, day, done, doneDay, every, last, past, taskId } = e;
  e.onDay = tlOnDay(tlTool(e.toolId), e);
  return { data:JSON.stringify({ v, day, done, doneDay, every, last, past, taskId }), on_day:e.onDay };
}
// a tool's new shape can move the day its old entries wait for
function tlOnDaySync(tool){
  tlEntriesOf(tool.id).forEach(e => {
    const on_day = tlOnDay(tool, e), was = e.onDay || null;
    if(on_day === was) return;
    e.onDay = on_day;
    tlSend(() => sb.from('tool_entries').update({ on_day }).eq('id', e.id), () => { const x = tlEntry(e.id); if(x) x.onDay = was; });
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
  const before = tlChange(e, { last:today, past:[...e.past, today].slice(-60) });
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
  state.tasks.unshift(task);
  tlChange(e, { taskId:task.id });
  showInfoToast('به کارهای امروز اضافه شد');
  render();
  const { error } = await sb.from('tasks').insert({ id:task.id, title:task.title, notes:null, priority:'medium', date:task.date, done:false });
  if(error) writeFailed('send tool entry to today', error);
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
  const back = () => { if(tlTool(id)) return; state.tools.splice(Math.min(i, state.tools.length), 0, gone); state.toolEntries.push(...entries); };
  showUndoToast(`«${gone.name}» با ${fd(entries.length)} ثبتش حذف شد`, () => { clearTimeout(pendingToolTimers[id]); delete pendingToolTimers[id]; back(); state.tlOpen = wasOpen; render(); });
  deferDelete(pendingToolTimers, id, async () => {
    delete pendingToolTimers[id];
    tlSend(() => sb.from('tools').delete().eq('id', id), back); // its entries go with it (on delete cascade)
  });
}
/* the quick button: +1 on today's number, or today's tick — one row a day, however many taps */
function tlQuick(toolId, dir = 1){
  const tool = tlTool(toolId), q = tool && tool.cfg.quick, f = q && tlField(tool.cfg, q.field);
  if(!f) return;
  const today = dateKey(new Date());
  const e = tlEntriesOf(toolId).filter(x => x.day === today).pop();
  if(f.type === 'check'){
    if(e) tlChange(e, { v:{ ...e.v, [f.id]:!e.v[f.id] } }); else tlAddEntry(toolId, { day:today, v:{ [f.id]:true } });
  } else {
    const step = (q.step > 0 ? q.step : 1) * dir, now = e && typeof e.v[f.id] === 'number' ? e.v[f.id] : 0;
    const next = Math.max(0, Math.round((now + step) * 100) / 100);
    if(e) tlChange(e, { v:{ ...e.v, [f.id]:next } }); else if(next > 0) tlAddEntry(toolId, { day:today, v:{ [f.id]:next } });
  }
  render();
}
const tlQuickNow = (tool, entries) => { const q = tool.cfg.quick, today = dateKey(new Date()); return entries.filter(e => e.day === today).reduce((a, e) => { const v = e.v[q.field]; return typeof v === 'number' ? a + v : v ? 1 : a; }, 0); };

/* ---------- the entry form ---------- */
function openToolEntry(toolId, id, preset = {}){
  const tool = tlTool(toolId), e = id && tlEntry(id);
  if(!tool) return;
  const day = tool.cfg.mode === 'log' ? (e ? e.day : preset.day || dateKey(new Date())) : null;
  // one a day: a day that already has its entry opens that one
  if(!e && tool.cfg.once){ const same = tlEntriesOf(toolId).find(x => x.day === day); if(same) return openToolEntry(toolId, same.id); }
  state.tlDayList = null;
  state.tlEd = { toolId, id: e ? e.id : null, v: e ? tlCopy(e.v) : { ...(preset.v || {}) }, day, every: e ? e.every : tool.cfg.cycle ? tool.cfg.cycle.days : null, last: e ? e.last : null, cal:null };
  tlFields(tool.cfg).forEach(f => { if(f.type === 'number' && typeof state.tlEd.v[f.id] === 'number') state.tlEd.v[f.id] = String(state.tlEd.v[f.id]); });
  render();
}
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
function saveToolEntry(){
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
  if(tool.cfg.mode === 'list' && first && !tlHas(v[first.id])) return showInfoToast(`«${first.label}» رو بنویس`, { icon:'pen', tone:'info' });
  if(!tlFields(tool.cfg).some(f => tlHas(v[f.id]))) return showInfoToast('هنوز چیزی ننوشتی', { icon:'pen', tone:'info' });
  state.tlEd = null;
  if(old) tlChange(old, { v, day:ed.day, every:ed.every, last:ed.last });
  else tlAddEntry(tool.id, { v, day:ed.day, every:ed.every, last:ed.last });
  render();
}
const tlPickBtn = (text, set, open, onclick, ic = 'calendar') => `<button type="button" onclick="${onclick}" aria-expanded="${!!open}" class="w-full flex items-center justify-between gap-2 bg-slate-900 border ${open ? 'border-indigo-500/50' : 'border-slate-800'} rounded-2xl p-4 text-right"><span class="text-xs font-black ${set ? 'text-white' : 'text-slate-500'}">${text}</span>${fa(ic, 'text-xs text-slate-500')}</button>`;
const tlClearBtn = onclick => `<button type="button" onclick="${onclick}" aria-label="پاک کردن" class="w-12 shrink-0 self-stretch flex items-center justify-center bg-slate-900 text-slate-500 rounded-2xl border border-slate-800">${fa('xmark', 'text-xs')}</button>`;
function tlCalBox(which){
  const ed = state.tlEd, c = ed.cal;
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
  if(f.type === 'text') return `<input id="${id}" type="text" dir="auto" value="${ea(v)}" oninput="tlEdSet('${f.id}', this.value)" onkeydown="if(event.key==='Enter') saveToolEntry()" class="${inputCls}">`;
  if(f.type === 'long') return `<textarea id="${id}" dir="auto" oninput="tlEdSet('${f.id}', this.value)" class="${textareaCls()}">${esc(v)}</textarea>`;
  if(f.type === 'number') return `<div class="flex items-center gap-3"><input id="${id}" type="text" inputmode="decimal" value="${ea(v == null ? '' : fd(v))}" oninput="tlEdSet('${f.id}', this.value)" onkeydown="if(event.key==='Enter') saveToolEntry()" class="${inputCls}">${f.unit ? `<span class="text-xs font-bold text-slate-500 shrink-0">${esc(f.unit)}</span>` : ''}</div>`;
  if(f.type === 'choice') return `<div class="flex flex-wrap gap-2">${tlOpts(f).map(o => tlOptChip(o, v === o.id, `tlEdPick('${f.id}', '${o.id}')`)).join('')}</div>`;
  if(f.type === 'rate') return tlStars(v || 0, i => `tlEdPick('${f.id}', ${i})`);
  if(f.type === 'time') return `<div class="flex gap-2">${tlPickBtn(v ? esc(fd(v)) : 'انتخاب ساعت', v, false, `tlTime('entry', '${f.id}')`, 'clock')}${v ? tlClearBtn(`tlEdSet('${f.id}', null, true)`) : ''}</div>`;
  if(f.type === 'date') return `<div class="flex gap-2">${tlPickBtn(v ? jDate(v, true) : 'انتخاب تاریخ', v, state.tlEd.cal && state.tlEd.cal.which === f.id, `tlCalToggle('${f.id}')`)}${v ? tlClearBtn(`tlEdSet('${f.id}', null, true)`) : ''}</div>${tlCalBox(f.id)}`;
  return '';
}
function renderToolEntryDialog(){
  const ed = state.tlEd, tool = tlTool(ed.toolId);
  if(!tool) return '';
  const today = dateKey(new Date()), yest = addDaysKey(today, -1), cal = ed.cal && ed.cal.which === 'day';
  const body = `
    ${tool.cfg.mode === 'log' ? `<div class="space-y-3">${segmented([['t', 'امروز'], ['y', 'دیروز'], ['o', ed.day !== today && ed.day !== yest ? jDate(ed.day) : 'روز دیگه']],
      cal ? 'o' : ed.day === today ? 't' : ed.day === yest ? 'y' : 'o', k => k === 'o' ? "tlCalToggle('day')" : `tlEdDay('${k === 't' ? today : yest}')`)}${tlCalBox('day')}</div>` : ''}
    ${tlFields(tool.cfg).map(f => f.type === 'check'
      ? toggleRow(esc(f.label), '', !!ed.v[f.id], `tlEdSet('${f.id}', ${!ed.v[f.id]}, true)`)
      : field(esc(f.label), tlInput(f, ed.v[f.id]))).join('')}
    ${tool.cfg.cycle ? field('هر چند روز یه بار', tlStepper(ed.every || 7, 1, 730, 'tlEdEvery', 'روز')) + field('آخرین بار', `<div class="flex gap-2">${tlPickBtn(ed.last ? tlDayName(ed.last) : 'هنوز نه', ed.last, ed.cal && ed.cal.which === 'last', "tlCalToggle('last')")}</div>${tlCalBox('last')}`) : ''}`;
  return renderDialog({ title: ed.id ? 'ویرایش' : `${esc(tool.name)}: ثبت تازه`, wide:true, line:true, onClose:'closeToolEntry()', body,
    footer: `${dlgPrimary('ذخیره', 'saveToolEntry()')}${ed.id ? `<button type="button" onclick="tlDeleteEntry('${ed.id}')" aria-label="حذف" class="w-12 shrink-0 self-stretch flex items-center justify-center text-rose-500 bg-rose-500/10 rounded-xl border border-rose-500/20">${fa('trash-can', 'text-xs')}</button>` : ''}` });
}
function tlEdEvery(n){ state.tlEd.every = n; render(); }
function tlStepper(n, min, max, fn, unit){
  const b = (ic, to, label) => `<button type="button" onclick="${fn}(${Math.min(max, Math.max(min, to))})" aria-label="${label}" class="w-11 h-11 flex items-center justify-center bg-slate-800 text-slate-300 rounded-xl border border-slate-700">${fa(ic, 'text-xs')}</button>`;
  return `<div class="space-y-3"><div class="flex items-center gap-3">${b('minus', n - 1, 'کمتر')}<span class="min-w-[70px] text-center text-sm font-black text-white">${fd(n)} ${unit}</span>${b('plus', n + 1, 'بیشتر')}</div>
    <div class="flex gap-1.5 flex-wrap">${[7, 14, 30, 90].filter(x => x <= max).map(x => choiceChip(fd(x), x === n, `${fn}(${x})`)).join('')}</div></div>`;
}
/* a time goes through the settings' own 24-hour dialog (ui-system.js, TIME_FIELDS) */
function tlTime(kind, fid){
  TIME_FIELDS.tool = kind === 'entry'
    ? ['ساعت', () => (state.tlEd && state.tlEd.v[fid]) || '', v => { if(state.tlEd) state.tlEd.v[fid] = v; }]
    : ['ساعت یادآوری', () => (state.tlBuild && state.tlBuild.cfg.remind) || '', v => { if(state.tlBuild) state.tlBuild.cfg.remind = v; }];
  openTimeDlg('tool');
}

/* ---------- a tool's page: goal, numbers, quick button, then its views ----------
   tlBody draws the same thing for the real page and for the builder's preview (pv). */
const TL_CARD = 'bg-slate-900 border border-slate-800 rounded-2xl';
function tlGoalBar(tool, entries){
  const g = tlGoal(tool, entries);
  if(!g) return '';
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
function tlStatTiles(tool, entries){
  const list = tool.cfg.stats;
  if(!list.length) return '';
  return `<div class="grid ${list.length > 1 ? 'grid-cols-2' : 'grid-cols-1'} gap-3">${list.map((s, i) => { const x = tlStat(tool, entries, s);
    return `<div class="${TL_CARD} p-4 min-w-0 ${list.length > 1 && list.length % 2 && i === list.length - 1 ? 'col-span-2' : ''}"><p class="text-lg font-black text-white truncate">${x.text}</p><p class="text-[10px] font-bold text-slate-500 mt-1 leading-relaxed">${x.label}</p></div>`; }).join('')}</div>`;
}
function tlQuickCard(tool, entries){
  const q = tool.cfg.quick, f = q && tlField(tool.cfg, q.field);
  if(!f) return '';
  const now = tlQuickNow(tool, entries), c = tlColor(tool.cfg.color);
  if(f.type === 'check') return `
    <button type="button" onclick="tlQuick('${tool.id}')" aria-pressed="${!!now}" class="w-full ${TL_CARD} p-4 flex items-center gap-4 text-right">
      <span class="w-12 h-12 rounded-full border-2 flex items-center justify-center shrink-0" style="border-color:${c};${now ? `background-color:${c};color:#0a0a0a` : `color:${c}`}">${fa('check', now ? 'text-lg' : 'text-lg opacity-30')}</span>
      <span class="text-sm font-black ${now ? 'text-white' : 'text-slate-300'}">${esc(f.label)}</span><span class="mr-auto text-[11px] font-bold text-slate-500">امروز</span></button>`;
  return `
    <div class="${TL_CARD} p-4 flex items-center justify-between gap-3">
      <button type="button" onclick="tlQuick('${tool.id}', -1)" ${now ? '' : 'disabled'} aria-label="کم کردن" class="w-12 h-12 rounded-2xl bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center disabled:opacity-40">${fa('minus')}</button>
      <div class="text-center min-w-0"><p class="text-2xl font-black text-white">${tlUnit(now, f)}</p><p class="text-[10px] font-bold text-slate-500 mt-1">امروز</p></div>
      <button type="button" onclick="tlQuick('${tool.id}')" aria-label="اضافه کردن" class="h-12 px-4 rounded-2xl bg-indigo-600 text-white font-black text-sm flex items-center justify-center gap-2">${fa('plus', 'text-xs')}${tlNum(q.step > 0 ? q.step : 1)}</button>
    </div>`;
}
function tlMeta(tool, e, skip = []){
  return tlFields(tool.cfg).filter(f => !skip.includes(f.id) && f.type !== 'long' && tlHas(e.v[f.id])).map(f => {
    const v = e.v[f.id];
    if(f.type === 'choice'){ const o = (f.options || []).find(x => x.id === v); return o ? `<span class="h-6 inline-flex items-center px-2 rounded-lg text-[10px] font-black border" style="${tagTint(o.color)}">${esc(o.label)}</span>` : ''; }
    if(f.type === 'rate') return `<span class="h-6 inline-flex items-center gap-1 text-[11px] font-black text-slate-300" title="${ea(f.label)}">${fa('star', 'text-[9px] text-amber-500')}${esc(fd(v))}</span>`;
    if(f.type === 'check') return `<span class="h-6 inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400">${fa('check', 'text-[9px]')}${esc(f.label)}</span>`;
    if(f.type === 'number') return `<span class="h-6 inline-flex items-center text-[11px] font-black text-slate-300" title="${ea(f.label)}">${f.unit ? '' : esc(f.label) + ' '}${tlUnit(v, f)}</span>`;
    if(f.type === 'text') return `<span class="min-w-0 text-[11px] leading-6 font-bold text-slate-400 break-words" dir="auto">${esc(v)}</span>`;
    return `<span class="h-6 inline-flex items-center gap-1 text-[11px] font-bold text-slate-500">${fa(TL_TYPES[f.type][1], 'text-[9px]')}${esc(tlWords(f, v))}</span>`;
  }).join('');
}
const tlNote = (tool, e) => tlOfType(tool.cfg, 'long').filter(f => tlHas(e.v[f.id])).map(f => `<p class="text-right text-[11px] text-slate-500 leading-relaxed line-clamp-2 mt-1.5" dir="auto">${esc(e.v[f.id])}</p>`).join('');
const tlOpen = (tool, e) => `role="button" tabindex="0" onclick="openToolEntry('${tool.id}', '${e.id}')" onkeydown="if(event.target===this && event.key==='Enter') openToolEntry('${tool.id}', '${e.id}')"`;
const tlMini = (ic, label, onclick, cls = 'bg-slate-800 text-slate-400 border-slate-700') => `<button type="button" onclick="event.stopPropagation(); ${onclick}" aria-label="${label}" title="${label}" class="w-10 h-10 flex items-center justify-center rounded-xl border shrink-0 ${cls}">${fa(ic, 'text-xs')}</button>`;
// the tick and the title share the card's first line (24px each), so they stay level however long the card grows
function tlItemCard(tool, e, { board, foot = '' } = {}){
  const cfg = tool.cfg, tf = tlTitleField(cfg, e), due = tlDue(tool, e), hot = tlIsDue(due), task = linkedOpenTask(e.taskId);
  const skip = [tf && tf.id, board, due && due.field].filter(Boolean); // the due label already says that date
  const acts = `${cfg.task && !e.done ? tlMini(task ? 'calendar-check' : 'calendar-plus', task ? 'توی امروزه' : 'بفرست به امروز', `tlToToday('${e.id}')`, task ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : undefined) : ''}${cfg.cycle ? tlMini('check', 'انجام شد', `tlCycleDone('${e.id}')`, hot ? 'bg-indigo-600 text-white border-indigo-500/20' : undefined) : ''}`;
  return `
    <div ${tlOpen(tool, e)} class="tool-item ${TL_CARD} p-4 cursor-pointer ${e.done ? 'opacity-60' : ''}">
      <div class="flex items-start gap-3">
        ${cfg.done ? `<button type="button" onclick="event.stopPropagation(); tlToggleDone('${e.id}')" aria-pressed="${e.done}" aria-label="${e.done ? 'باز کردن دوباره' : 'انجام شد'}" class="w-10 h-10 -m-2 flex items-center justify-center shrink-0"><span class="w-6 h-6 rounded-full border-2 flex items-center justify-center ${e.done ? 'bg-emerald-500 border-emerald-500 text-slate-950' : 'border-slate-600'}">${e.done ? fa('check', 'text-[10px]') : ''}</span></button>` : ''}
        <div class="flex-1 min-w-0 ${cfg.done ? 'mr-1' : ''}">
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
    return `<div class="space-y-4">${tools}${!cut.length ? emptyNote(entries.length ? 'با این فیلتر چیزی نیست' : 'هنوز چیزی ثبت نشده', tlIcon(tool.cfg.icon)) : cut.map(d => `
      <div class="flex items-start gap-3"><p class="w-16 shrink-0 text-[11px] leading-6 font-black text-slate-500 pt-[13px]">${tlDayName(d)}</p><div class="flex-1 min-w-0 space-y-2">${shown.filter(e => e.day === d).map(e => tlLogRow(tool, e)).join('')}</div></div>`).join('')}
      ${days.length > cut.length && !pv ? `<button type="button" onclick="tlSetUi('${id}', { more:${ui.more + 1} })" class="w-full py-3 text-[11px] font-black text-slate-500">روزهای قبل‌تر</button>` : ''}</div>`;
  }
  const open = shown.filter(e => !e.done).sort(sort[1]), done = shown.filter(e => e.done).sort((a, b) => String(b.doneDay).localeCompare(String(a.doneDay)));
  const showDone = ui.doneOpen || (tool.cfg.reset && !pv);
  return `<div class="space-y-3">${tools}
    ${open.length ? open.map(e => tlItemCard(tool, e)).join('') : emptyNote(!entries.length ? 'هنوز چیزی اینجا نیست' : done.length && !q && !on ? 'همه انجام شدن' : 'با این فیلتر چیزی نیست', tlIcon(tool.cfg.icon))}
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
    const alpha = !x.kept ? 0 : x.n != null ? 0.18 + 0.62 * (x.n / top) : 0.6; // one hue, stronger = more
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
  const top = [tlQuickCard(tool, entries), tlGoalBar(tool, entries), tlStatTiles(tool, entries)].filter(Boolean).join('');
  const tabs = views.length > 1 ? segmented(views.map(v => [v, `${fa(TL_VIEWS[v][1], 'ml-1.5')}${TL_VIEWS[v][0]}`]), view, v => pv ? `tlPv('${v}')` : `tlSetUi('${tool.id}', { view:'${v}' })`) : '';
  const wide = !pv && isDesk() && top;
  const main = `<div class="space-y-4 min-w-0 ${wide ? 'flex-1' : ''}">${tabs}${pv ? `<div inert>${draw(tool, entries, true)}</div>` : draw(tool, entries)}</div>`;
  if(wide) return `<div class="flex items-start gap-6"><div class="w-80 shrink-0 space-y-4">${top}</div>${main}</div>`;
  return `<div class="space-y-4">${top ? `<div class="space-y-3" ${pv ? 'inert' : ''}>${top}</div>` : ''}${main}</div>`;
}
function renderToolDayList(){
  const { toolId, day } = state.tlDayList, tool = tlTool(toolId);
  if(!tool) return '';
  const rows = tlEntriesOf(toolId).filter(e => tlPlaceDay(tool, e) === day), log = tool.cfg.mode === 'log';
  return renderDialog({ title:tlDayName(day), onClose:'state.tlDayList=null; render()', body:`<div class="space-y-3">${rows.map(e => log ? tlLogRow(tool, e) : tlItemCard(tool, e)).join('')}</div>`,
    footer: tool.cfg.once ? '' : dlgPrimary('یکی دیگه', `openToolEntry('${toolId}', null, ${log ? `{ day:'${day}' }` : `{ v:{ '${tlOfType(tool.cfg, 'date')[0].id}':'${day}' } }`})`) });
}

/* ---------- the pages ---------- */
function openTool(id){ state.tlOpen = id; state.tlArrange = false; resetScrollOnRender = true; if(state.view !== 'tools') navigateTo('tools'); else { if(!isDesk()) window.scrollTo(0, 0); render(); } }
function closeTool(){ state.tlOpen = null; resetScrollOnRender = true; render(); }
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
  const entries = tlEntriesOf(tool.id), [line, cls] = tlLine1(tool, entries), q = tool.cfg.quick, f = q && tlField(tool.cfg, q.field), c = tlColor(tool.cfg.color);
  const icon = `<span class="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border" style="${tagTint(c, '1f', '26')}">${fa(tlIcon(tool.cfg.icon), 'text-lg')}</span>`;
  const now = f && tlQuickNow(tool, entries);
  const side = state.tlArrange
    ? `${tlMini('arrow-up', 'جلوتر', `tlMove('${tool.id}', -1)`)}${tlMini('arrow-down', 'عقب‌تر', `tlMove('${tool.id}', 1)`)}`
    : f ? (f.type === 'check' ? `<button type="button" onclick="event.stopPropagation(); tlQuick('${tool.id}')" aria-pressed="${!!now}" aria-label="${ea(f.label)}، امروز" class="w-10 h-10 rounded-full border-2 flex items-center justify-center shrink-0" style="border-color:${c};${now ? `background-color:${c};color:#0a0a0a` : `color:${c}`}">${fa('check', now ? '' : 'opacity-30')}</button>`
      : tlMini('plus', 'اضافه کردن', `tlQuick('${tool.id}')`, 'bg-indigo-600 text-white border-indigo-500/20'))
    : '';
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
  if(!state.tools.length) return `<div class="py-14 flex flex-col items-center text-center gap-5">${fa('shapes', 'text-5xl text-slate-700')}<p class="text-sm font-black text-slate-300">اولین ابزارت رو بساز</p><button type="button" onclick="openToolGallery()" class="px-6 py-3 bg-indigo-600 text-white rounded-2xl text-xs font-black">ابزار تازه</button></div>`;
  return `<div class="grid grid-cols-1 ${isDesk() ? 'md:grid-cols-2 xl:grid-cols-3 max-w-6xl mx-auto' : ''} gap-3">${state.tools.map(tlTile).join('')}</div>
    ${state.tools.length > 1 ? `<div class="text-center mt-6"><button type="button" onclick="state.tlArrange=!state.tlArrange; render()" class="px-4 py-2 text-[11px] font-black text-slate-500">${state.tlArrange ? 'تموم' : 'چیدمان'}</button></div>` : ''}`;
};
function renderToolsDesktop(){
  if(vaultHides('tools')) return deskMain({ header:deskHeader({ icon:'shapes', title:'ابزارها' }), body:`<div class="pt-8">${vaultLockCard('ابزارها')}</div>` });
  const tool = tlTool(state.tlOpen);
  if(!tool) return deskMain({ header:deskHeader({ icon:'shapes', title:'ابزارها' }), body:tlHome(), fab:deskFab('openToolGallery()', 'indigo', 'ابزار تازه') });
  const back = `<button type="button" onclick="closeTool()" aria-label="همهٔ ابزارها" class="w-10 h-10 flex items-center justify-center text-slate-400 bg-slate-900 rounded-xl border border-slate-800">${fa('arrow-right', 'text-xs')}</button>`;
  return deskMain({ header:deskHeader({ icon:tlIcon(tool.cfg.icon), title:esc(tool.name),
    right:`<button type="button" onclick="editTool('${tool.id}')" class="h-10 flex items-center gap-2 px-4 rounded-xl bg-slate-900 border border-slate-800 text-xs font-black text-slate-300">${fa('sliders', 'text-xs')}تغییر ابزار</button>${back}` }),
    body:`<div class="max-w-6xl mx-auto">${tlBody(tool, tlEntriesOf(tool.id))}</div>`, fab:deskFab(`openToolEntry('${tool.id}')`, 'indigo', 'ثبت تازه') });
}
function renderToolsMobile(){
  if(vaultHides('tools')) return `${mobHeader(mobTitle('ابزارها'))}<div class="p-4">${vaultLockCard('ابزارها')}</div>`;
  const tool = tlTool(state.tlOpen);
  if(!tool) return `${mobHeader(mobTitle('ابزارها'), mobIconBtn('plus', 'openToolGallery()', 'ابزار تازه', 'primary'))}<main class="safe-area-bottom p-4">${renderStatusBars()}${tlHome()}</main>`;
  return `${mobHeader(`<div class="flex items-center gap-3 min-w-0">${mobIconBtn('arrow-right', 'closeTool()', 'همهٔ ابزارها')}<h1 class="text-base font-black text-white truncate" dir="auto">${esc(tool.name)}</h1></div>`, mobIconBtn('sliders', `editTool('${tool.id}')`, 'تغییر ابزار'))}
    <main class="safe-area-bottom p-4">${renderStatusBars()}${tlBody(tool, tlEntriesOf(tool.id))}</main>
    ${mobFab(`openToolEntry('${tool.id}')`, 'ثبت تازه')}`;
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

/* ---------- ready starts ---------- */
const TL_STARTS = [
  ['فهرست', 'list-check', 0, { mode:'list', done:true, fields:[['text', 'اسم'], ['long', 'یادداشت']], views:['list'] }],
  ['کتاب‌ها', 'book', 4, { mode:'list', fields:[['text', 'اسم کتاب'], ['text', 'نویسنده'], ['choice', 'وضعیت', ['می‌خوام بخونم', 'دارم می‌خونم', 'خوندم']], ['rate', 'امتیاز']], views:['list', 'board'] }],
  ['فیلم و سریال', 'film', 5, { mode:'list', done:true, fields:[['text', 'اسم'], ['choice', 'نوع', ['فیلم', 'سریال', 'مستند']], ['rate', 'امتیاز']], views:['list'] }],
  ['عادت روزانه', 'bolt', 1, { mode:'log', once:true, brief:true, fields:[['check', 'انجام دادم']], views:['month'], quick:0, stats:[['streak'], ['count', null, 'month']] }],
  ['لیوان آب', 'droplet', 4, { mode:'log', once:true, fields:[['number', 'آب', 'لیوان']], views:['chart', 'month'], quick:0, goal:['day', 0, 8, 'min'] }],
  ['خواب', 'moon', 5, { mode:'log', once:true, fields:[['number', 'خواب', 'ساعت', true], ['rate', 'کیفیت'], ['long', 'یادداشت']], views:['chart', 'month', 'list'], stats:[['avg', 0, 'week'], ['avg', 0, 'month']] }],
  ['خرج‌ها', 'wallet', 2, { mode:'log', fields:[['number', 'مبلغ', 'دینار'], ['choice', 'بابت', ['خوراک', 'رفت‌وآمد', 'خونه', 'تفریح']], ['text', 'توضیح']], views:['list', 'chart'], stats:[['sum', 0, 'week'], ['sum', 0, 'month']] }],
  ['گل‌ها', 'seedling', 3, { mode:'list', cycle:7, brief:true, fields:[['text', 'اسم گل'], ['choice', 'جاش', ['پذیرایی', 'اتاق', 'بالکن']]], views:['list'] }],
  ['چمدون سفر', 'suitcase', 6, { mode:'list', done:true, reset:true, fields:[['text', 'وسیله'], ['choice', 'دسته', ['لباس', 'مدارک', 'برقی', 'بهداشتی']]], views:['list', 'board'] }],
  ['قرض و طلب', 'handshake', 7, { mode:'list', done:true, brief:true, fields:[['text', 'کی'], ['number', 'مبلغ', 'دینار'], ['choice', 'نوع', ['بدهکارم', 'طلبکارم']], ['date', 'تا کی', 3]], views:['list'], stats:[['sum', 1, 'open']] }],
];
function tlStartCfg([, icon, color, s]){
  const fields = s.fields.map(([type, label, x, y]) => ({ id:tlUid(), type, label,
    ...(type === 'number' ? { unit:x || '', avg:!!y } : {}), ...(type === 'date' ? { lead:x ?? null } : {}),
    ...(type === 'choice' ? { options:x.map((l, i) => ({ id:tlUid(), label:l, color:TL_COLORS[(i + 3) % TL_COLORS.length] })) } : {}) }));
  const at = i => i == null ? null : fields[i].id;
  return tlFix({ icon: TL_ICONS.includes(icon) ? icon : 'flag', color:TL_COLORS[color], mode:s.mode, fields, views:s.views, done:!!s.done, reset:!!s.reset, once:!!s.once, brief:!!s.brief, task:false,
    cycle: s.cycle ? { days:s.cycle } : null, quick: s.quick != null ? { field:at(s.quick), step:1 } : null, remind:null,
    goal: s.goal ? { period:s.goal[0], field:at(s.goal[1]), target:s.goal[2], dir:s.goal[3] } : null, stats:(s.stats || []).map(([agg, i, scope]) => ({ agg, field:at(i), scope })) });
}
function openToolGallery(){ state.tlGallery = true; render(); }
function closeToolGallery(){ state.tlGallery = false; render(); }
function renderToolGallery(){
  const tile = (name, icon, color, onclick) => `<button type="button" onclick="${onclick}" class="${TL_CARD} p-3 flex items-center gap-3 text-right min-w-0"><span class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border" style="${tagTint(color, '1f', '26')}">${fa(icon, 'text-sm')}</span><span class="text-xs font-black text-slate-200 leading-relaxed">${name}</span></button>`;
  return renderDialog({ title:'از چی شروع کنیم؟', wide:true, onClose:'closeToolGallery()', body:`<div class="grid grid-cols-2 gap-3">${TL_STARTS.map((s, i) => tile(s[0], s[1], TL_COLORS[s[2]], `startTool(${i})`)).join('')}</div>
    <button type="button" onclick="startTool(-1)" class="w-full py-4 border-2 border-dashed border-slate-700 rounded-2xl text-xs font-black text-slate-400">${fa('plus', 'ml-2')}از صفر</button>` });
}

/* ---------- the builder: three questions, and the tool as it will look ---------- */
function startTool(i){
  const s = TL_STARTS[i];
  state.tlGallery = false;
  state.tlBuild = { id:null, name: s ? s[0] : '', open:null, tab:'make', pvView:null, look:false, stat:null, locked:false,
    cfg: s ? tlStartCfg(s) : tlFix({ color:TL_COLORS[(state.tools || []).length % TL_COLORS.length], done:true, fields:[{ id:tlUid(), type:'text', label:'اسم' }], views:['list'] }) };
  render();
}
function editTool(id){
  const t = tlTool(id);
  if(!t) return;
  state.tlBuild = { id, name:t.name, cfg:tlCopy(t.cfg), open:null, tab:'make', pvView:null, look:false, stat:null, locked:tlEntriesOf(id).length > 0 };
  render();
}
function closeToolBuild(){ state.tlBuild = null; render(); }
function tlB(patch){ Object.assign(state.tlBuild, patch); render(); }
function tlCfg(patch){ state.tlBuild.cfg = tlFix({ ...state.tlBuild.cfg, ...patch }); render(); }
// typing changes the preview only: the field being typed in stays as it is (Persian keyboards compose)
function tlPvSoon(){ const box = document.getElementById('tl-preview'); if(box) box.innerHTML = vaultScreen(tlPreview()); }
function tlPv(view){ state.tlBuild.pvView = view; tlPvSoon(); }
function tlMode(mode){
  const b = state.tlBuild;
  if(b.locked || b.cfg.mode === mode) return;
  tlCfg({ mode, done:mode === 'list', once:false, brief:false, remind:null, views: mode === 'log' ? ['list', 'month', 'chart'] : ['list'], stats:[], goal:null });
}
function tlAddField(type){
  const b = state.tlBuild, same = tlFields(b.cfg).filter(f => f.type === type).length;
  const f = { id:tlUid(), type, label:TL_TYPES[type][0] + (same ? ' ' + fd(same + 1) : '') };
  if(type === 'choice') f.options = ['گزینهٔ ۱', 'گزینهٔ ۲'].map((label, i) => ({ id:tlUid(), label, color:TL_COLORS[(i + 3) % TL_COLORS.length] }));
  if(type === 'number') f.unit = '';
  if(type === 'date') f.lead = null;
  b.open = f.id;
  tlCfg({ fields:[...b.cfg.fields, f] });
}
const tlBF = id => state.tlBuild.cfg.fields.find(f => f.id === id);
function tlFSet(id, key, v, draw){ tlBF(id)[key] = v; if(draw) tlCfg({}); else tlPvSoon(); }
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
function tlOAdd(fid){ const f = tlBF(fid); f.options.push({ id:tlUid(), label:`گزینهٔ ${fd(tlOpts(f).length + 1)}`, color:TL_COLORS[(f.options.length + 3) % TL_COLORS.length] }); tlCfg({}); }
function tlOOff(fid, oid){ const f = tlBF(fid); if(tlOpts(f).length < 2) return; f.options.find(o => o.id === oid).off = true; tlCfg({}); }
function tlOColor(fid, oid){ const o = tlBF(fid).options.find(x => x.id === oid); o.color = TL_COLORS[(TL_COLORS.indexOf(o.color) + 1) % TL_COLORS.length]; tlCfg({}); }
function tlOSet(fid, oid, v){ tlBF(fid).options.find(o => o.id === oid).label = v; tlPvSoon(); }
function tlVToggle(v){
  const c = state.tlBuild.cfg;
  if(!tlPossible(c)[v]) return showInfoToast(TL_VIEW_NEEDS[v], { icon:'circle-info', tone:'info' });
  const on = c.views.includes(v);
  if(on && c.views.length === 1) return;
  if(!on) state.tlBuild.pvView = v;
  tlCfg({ views: on ? c.views.filter(x => x !== v) : [...c.views, v] });
}
function tlGoalSet(patch){ tlCfg({ goal:{ ...state.tlBuild.cfg.goal, ...patch } }); }
function tlStatAdd(){
  const b = state.tlBuild, s = tlStatDraft();
  b.stat = null;
  tlCfg({ stats:[...b.cfg.stats, s] });
}
function tlStatDraft(){
  const c = state.tlBuild.cfg, nums = tlOfType(c, 'number', 'rate'), d = state.tlBuild.stat || {};
  const agg = d.agg && (nums.length || ['count', 'streak'].includes(d.agg)) ? d.agg : nums.length ? 'sum' : 'count';
  const scopes = Object.keys(TL_SCOPE[c.mode]);
  return { agg, field: ['count', 'streak'].includes(agg) ? null : (nums.find(f => f.id === d.field) || nums[0]).id, scope: scopes.includes(d.scope) ? d.scope : c.mode === 'log' ? 'month' : 'all' };
}
function tlStatSet(patch){ state.tlBuild.stat = { ...tlStatDraft(), ...patch }; render(); }
// a reminder set for an hour that is already gone starts tomorrow
const tlPassed = hm => { const n = new Date(); return hm && hm <= `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}` ? dateKey(n) : null; };
function saveToolBuild(){
  const b = state.tlBuild, name = b.name.trim();
  if(!name){ b.tab = 'make'; render(); focusEl('tl-name'); return showInfoToast('یه اسم براش بذار', { icon:'pen', tone:'info' }); }
  if(!tlFields(b.cfg).length) return showInfoToast('حداقل یه چیز برای ثبت لازمه', { icon:'circle-info', tone:'info' });
  b.cfg.fields.forEach(f => { f.label = f.label.trim() || TL_TYPES[f.type][0]; if(f.options) f.options.forEach((o, i) => { o.label = o.label.trim() || `گزینهٔ ${fd(i + 1)}`; }); });
  const cfg = tlFix(b.cfg);
  state.tlBuild = null;
  if(b.id){
    const t = tlTool(b.id), before = { name:t.name, cfg:t.cfg };
    Object.assign(t, { name, cfg });
    const row = { ...toolRow(t), ...(cfg.remind !== before.cfg.remind ? { reminded_on:tlPassed(cfg.remind) } : {}) };
    tlSend(() => sb.from('tools').update(row).eq('id', t.id), () => Object.assign(t, before));
    tlOnDaySync(t);
    return render();
  }
  const t = { id:uid(), name, cfg, position:state.tools.reduce((m, x) => Math.max(m, x.position + 1), 0), createdAt:new Date().toISOString() };
  state.tools.push(t);
  const row = { id:t.id, created_at:t.createdAt, ...toolRow(t), reminded_on:tlPassed(cfg.remind) };
  tlSend(() => sb.from('tools').insert(row), () => { state.tools = state.tools.filter(x => x.id !== t.id); });
  openTool(t.id);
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
  const b = state.tlBuild, tool = { id: b.id || 'pv', name:b.name, cfg:tlFix(b.cfg) }, mine = b.id ? tlEntriesOf(b.id) : [];
  return `<div class="flex items-center gap-3 mb-4"><span class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border" style="${tagTint(tool.cfg.color, '1f', '26')}">${fa(tlIcon(tool.cfg.icon), 'text-sm')}</span><p class="text-sm font-black text-white truncate" dir="auto">${esc(tool.name) || 'بی‌اسم'}</p>${mine.length ? '' : '<span class="mr-auto text-[10px] font-bold text-slate-600 shrink-0">نمونه</span>'}</div>
    ${tlBody(tool, mine.length ? mine : tlSample(tool), true)}`;
}
const tlSmall = 'w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs font-bold text-white focus:outline-none';
function tlFieldRow(f, i, n){
  const open = state.tlBuild.open === f.id, saved = state.tlBuild.locked;
  let more = '';
  if(f.type === 'number') more = `<input id="tl-u-${f.id}" type="text" dir="auto" placeholder="واحد (لیوان، ساعت، دینار…)" value="${ea(f.unit)}" oninput="tlFSet('${f.id}', 'unit', this.value)" class="${tlSmall}">
    ${state.tlBuild.cfg.mode === 'log' ? segmented([['sum', 'روی هم جمع بشه'], ['avg', 'میانگین گرفته بشه']], f.avg ? 'avg' : 'sum', k => `tlFSet('${f.id}', 'avg', ${k === 'avg'}, true)`) : ''}`;
  if(f.type === 'choice') more = `<div class="space-y-2">${tlOpts(f).map(o => `<div class="flex items-center gap-2"><button type="button" onclick="tlOColor('${f.id}', '${o.id}')" aria-label="رنگ ${ea(o.label)}" class="w-10 h-10 shrink-0 flex items-center justify-center"><span class="w-5 h-5 rounded-full" style="background-color:${tlColor(o.color)}"></span></button><input id="tl-o-${o.id}" type="text" dir="auto" aria-label="گزینه" value="${ea(o.label)}" oninput="tlOSet('${f.id}', '${o.id}', this.value)" class="${tlSmall}"><button type="button" onclick="tlOOff('${f.id}', '${o.id}')" aria-label="حذف گزینه" class="w-10 h-10 -ml-2 shrink-0 text-slate-500">${fa('xmark', 'text-xs')}</button></div>`).join('')}
    <button type="button" onclick="tlOAdd('${f.id}')" class="py-2 text-[11px] font-black text-indigo-400">+ گزینه</button></div>`;
  if(f.type === 'date' && state.tlBuild.cfg.mode === 'list') more = field('خبر بده', `<div class="flex flex-wrap gap-1.5">${[[null, 'نه'], [0, 'همون روز'], [1, '۱ روز قبل'], [3, '۳ روز قبل'], [7, 'یه هفته قبل']].map(([v, l]) => choiceChip(l, (f.lead ?? null) === v, `tlFSet('${f.id}', 'lead', ${v}, true)`)).join('')}</div>`);
  return `<div class="${TL_CARD} p-1.5">
    <div class="flex items-center gap-1">
      <button type="button" onclick="tlB({ open:${open ? 'null' : `'${f.id}'`} })" aria-expanded="${open}" class="flex-1 min-w-0 flex items-center gap-3 px-2 py-2.5 text-right"><span class="text-indigo-400 w-4 text-center">${fa(TL_TYPES[f.type][1], 'text-xs')}</span><span class="text-xs font-black text-slate-200 truncate">${esc(f.label)}</span><span class="text-[10px] font-bold text-slate-600 shrink-0">${f.label === TL_TYPES[f.type][0] ? '' : TL_TYPES[f.type][0]}</span></button>
      ${n > 1 ? `<button type="button" onclick="tlFMove('${f.id}', -1)" ${i ? '' : 'disabled'} aria-label="بالاتر" class="w-9 h-10 shrink-0 text-slate-500 disabled:opacity-20">${fa('arrow-up', 'text-[10px]')}</button><button type="button" onclick="tlFMove('${f.id}', 1)" ${i < n - 1 ? '' : 'disabled'} aria-label="پایین‌تر" class="w-9 h-10 shrink-0 text-slate-500 disabled:opacity-20">${fa('arrow-down', 'text-[10px]')}</button>` : ''}
      <button type="button" onclick="tlFOff('${f.id}')" aria-label="${saved ? 'کنار گذاشتن' : 'حذف'} ${ea(f.label)}" class="w-9 h-10 shrink-0 text-slate-500">${fa('xmark', 'text-xs')}</button>
    </div>
    ${open ? `<div class="p-1.5 pt-2 space-y-3"><input id="tl-l-${f.id}" type="text" dir="auto" aria-label="اسم" value="${ea(f.label)}" oninput="tlFSet('${f.id}', 'label', this.value)" class="${tlSmall}">${more}</div>` : ''}</div>`;
}
function tlBlock(title, on, onclick, inner = ''){
  return `<div class="${TL_CARD} p-4 space-y-4"><div class="flex items-center justify-between gap-4"><p class="text-xs font-black text-slate-200">${title}</p>${switchBtn(on, onclick, title)}</div>${on ? inner : ''}</div>`;
}
function tlBlocks(){
  const c = state.tlBuild.cfg, list = c.mode === 'list', nums = tlOfType(c, 'number'), quick = tlOfType(c, 'number', 'check'), out = [];
  if(list){
    out.push(tlBlock('تیک انجام‌شد بخوره', c.done, `tlCfg({ done:${!c.done}, cycle:null })`));
    if(c.done) out.push(tlBlock('بشه همه رو از نو شروع کرد', c.reset, `tlCfg({ reset:${!c.reset} })`));
    out.push(tlBlock('هر چند وقت یه بار تکرار بشه', !!c.cycle, `tlCfg({ cycle:${c.cycle ? 'null' : '{ days:7 }'}, done:${!!c.cycle} })`, tlStepper(c.cycle ? c.cycle.days : 7, 1, 730, 'tlCycleDays', 'روز')));
    out.push(tlBlock('بره توی کارهای امروز', c.task, `tlCfg({ task:${!c.task} })`));
  } else {
    out.push(tlBlock('روزی فقط یه ثبت', c.once, `tlCfg({ once:${!c.once} })`));
    if(quick.length) out.push(tlBlock('دکمهٔ سریع', !!c.quick, `tlCfg({ quick:${c.quick ? 'null' : `{ field:'${quick[0].id}', step:1 }`} })`, c.quick ? `
      ${quick.length > 1 ? `<div class="flex flex-wrap gap-1.5">${quick.map(f => choiceChip(esc(f.label), c.quick.field === f.id, `tlCfg({ quick:{ field:'${f.id}', step:1 } })`)).join('')}</div>` : ''}
      ${(tlField(c, c.quick.field) || {}).type === 'number' ? `<div class="flex items-center gap-3"><span class="text-[11px] font-bold text-slate-500 shrink-0">هر بار</span><input id="tl-step" type="text" inputmode="decimal" aria-label="هر بار چقدر" value="${ea(fd(c.quick.step))}" oninput="const n=tlParse(this.value); if(n>0){ state.tlBuild.cfg.quick.step=n; tlPvSoon(); }" class="${tlSmall}"></div>` : ''}` : ''));
  }
  if(!list || c.done){
    const g = c.goal, on = !!g;
    out.push(tlBlock('هدف داشته باشه', on, `tlCfg({ goal:${on ? 'null' : `{ period:'${list ? 'month' : 'day'}', field:${!list && nums.length ? `'${nums[0].id}'` : 'null'}, target:${list ? 2 : nums.length ? 8 : 1}, dir:'min' }`} })`, on ? `
      ${segmented([['day', 'هر روز'], ['week', 'هر هفته'], ['month', 'هر ماه']], g.period, k => `tlGoalSet({ period:'${k}' })`)}
      ${nums.length ? `<div class="flex flex-wrap gap-1.5">${choiceChip(list ? 'تعداد انجام‌شده' : 'تعداد ثبت', !g.field, 'tlGoalSet({ field:null })')}${nums.map(f => choiceChip(esc(f.label), g.field === f.id, `tlGoalSet({ field:'${f.id}' })`)).join('')}</div>` : ''}
      <div class="flex items-stretch gap-3"><div class="w-40 shrink-0">${segmented([['min', 'حداقل'], ['max', 'حداکثر']], g.dir, k => `tlGoalSet({ dir:'${k}' })`)}</div><input id="tl-goal" type="text" inputmode="decimal" aria-label="عدد هدف" value="${ea(fd(g.target))}" oninput="const n=tlParse(this.value); if(n>0){ state.tlBuild.cfg.goal.target=n; tlPvSoon(); }" class="${tlSmall}"></div>` : ''));
  }
  const s = tlStatDraft(), all = tlOfType(c, 'number', 'rate'), aggs = [...(all.length ? ['sum', 'avg', 'max'] : []), 'count', ...(list ? [] : ['streak'])], add = state.tlBuild.stat;
  out.push(`<div class="${TL_CARD} p-4 space-y-3"><div class="flex items-center justify-between"><p class="text-xs font-black text-slate-200">عددهای بالای صفحه</p>${add ? '' : `<button type="button" onclick="tlStatSet({})" class="py-1 pr-2 text-[11px] font-black text-indigo-400">+ عدد</button>`}</div>
    ${c.stats.map((x, i) => { const f = tlField(c, x.field); return `<div class="flex items-center justify-between"><span class="text-[11px] font-bold text-slate-400">${TL_AGG[x.agg]}${f ? ' ' + esc(f.label) : ''}${x.agg === 'streak' ? '' : ' · ' + (TL_SCOPE[c.mode][x.scope] || '')}</span><button type="button" onclick="tlCfg({ stats:state.tlBuild.cfg.stats.filter((_, n) => n !== ${i}) })" aria-label="حذف" class="w-10 h-9 -ml-3 flex items-center justify-center text-slate-500">${fa('xmark', 'text-xs')}</button></div>`; }).join('')}
    ${add ? `<div class="space-y-3 pt-1"><div class="flex flex-wrap gap-1.5">${aggs.map(a => choiceChip(TL_AGG[a], s.agg === a, `tlStatSet({ agg:'${a}' })`)).join('')}</div>
      ${s.field && all.length > 1 ? `<div class="flex flex-wrap gap-1.5">${all.map(f => choiceChip(esc(f.label), s.field === f.id, `tlStatSet({ field:'${f.id}' })`)).join('')}</div>` : ''}
      ${s.agg === 'streak' ? '' : `<div class="flex flex-wrap gap-1.5">${Object.entries(TL_SCOPE[c.mode]).map(([k, l]) => choiceChip(l, s.scope === k, `tlStatSet({ scope:'${k}' })`)).join('')}</div>`}
      <button type="button" onclick="tlStatAdd()" class="w-full py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-[11px] font-black text-slate-200">اضافه کن</button></div>` : ''}</div>`);
  const timed = !list || c.cycle || tlOfType(c, 'date').some(f => f.lead != null);
  if(timed){
    out.push(tlBlock('توی بریف صبح بیاد', c.brief, `tlCfg({ brief:${!c.brief} })`));
    out.push(tlBlock(list ? 'روز نوبتش یادم بنداز' : 'اگه ثبت نکردم یادم بنداز', !!c.remind, `tlCfg({ remind:${c.remind ? 'null' : "'21:00'"} })`, c.remind ? tlPickBtn(fd(c.remind), true, false, "tlTime('build')", 'clock') : ''));
  }
  return out.join('');
}
function tlCycleDays(n){ tlCfg({ cycle:{ days:n } }); }
function tlBuildForm(){
  const b = state.tlBuild, c = b.cfg, on = tlFields(c), off = c.fields.filter(f => f.off), can = tlPossible(c);
  const head = t => `<h3 class="text-sm font-black text-white">${t}</h3>`;
  return `
    <section class="space-y-3">
      <div class="flex items-center gap-3"><button type="button" onclick="tlB({ look:${!b.look} })" aria-expanded="${b.look}" aria-label="آیکون و رنگ" class="w-14 h-14 shrink-0 rounded-2xl border flex items-center justify-center" style="${tagTint(c.color, '1f', '66')}">${fa(tlIcon(c.icon), 'text-xl')}</button>
        <input id="tl-name" type="text" dir="auto" placeholder="اسم ابزار" value="${ea(b.name)}" oninput="state.tlBuild.name=this.value; tlPvSoon()" class="${titleInputCls()}"></div>
      ${b.look ? `<div class="${TL_CARD} p-4 space-y-4"><div class="flex flex-wrap gap-2">${TL_COLORS.map(x => `<button type="button" onclick="tlCfg({ color:'${x}' })" aria-label="رنگ" aria-pressed="${c.color === x}" class="w-9 h-9 rounded-full ${c.color === x ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-900' : ''}" style="background-color:${x}"></button>`).join('')}</div>
        <div class="grid grid-cols-6 gap-2">${TL_ICONS.map(x => `<button type="button" onclick="tlCfg({ icon:'${x}' })" aria-label="${x}" aria-pressed="${c.icon === x}" class="h-10 rounded-xl flex items-center justify-center ${c.icon === x ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400'}">${fa(x, 'text-sm')}</button>`).join('')}</div></div>` : ''}
    </section>
    <section class="space-y-3">${head('چی ثبت کنم؟')}
      ${b.locked ? '' : segmented([['list', 'موردهای یه فهرست'], ['log', 'ثبت روزها']], c.mode, k => `tlMode('${k}')`)}
      ${on.map((f, i) => tlFieldRow(f, i, on.length)).join('')}
      <div class="grid grid-cols-4 gap-2">${Object.entries(TL_TYPES).map(([k, [l, ic]]) => `<button type="button" onclick="tlAddField('${k}')" aria-label="اضافه کردن ${l}" class="py-3 rounded-xl border border-dashed border-slate-700 text-slate-400 flex flex-col items-center gap-1.5">${fa(ic, 'text-xs')}<span class="text-[10px] font-black">${l}</span></button>`).join('')}</div>
      ${off.length ? `<div class="flex items-center gap-2 flex-wrap"><span class="text-[10px] font-bold text-slate-600">کنار گذاشته:</span>${off.map(f => `<button type="button" onclick="tlFSet('${f.id}', 'off', false, true)" class="px-2 py-1.5 rounded-lg text-[10px] font-bold border bg-slate-800 text-slate-400 border-slate-700">${fa('rotate-left', 'ml-1 text-[8px]')}${esc(f.label)}</button>`).join('')}</div>` : ''}
    </section>
    <section class="space-y-3">${head('چطوری ببینمش؟')}
      <div class="grid grid-cols-4 gap-2">${Object.entries(TL_VIEWS).map(([k, [l, ic]]) => { const y = c.views.includes(k); return `<button type="button" onclick="tlVToggle('${k}')" aria-pressed="${y}" class="py-3 rounded-xl border flex flex-col items-center gap-1.5 ${y ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40' : 'bg-slate-900 text-slate-500 border-slate-800'} ${can[k] ? '' : 'opacity-40'}">${fa(ic, 'text-sm')}<span class="text-[10px] font-black">${l}</span></button>`; }).join('')}</div>
    </section>
    <section class="space-y-3">${head('خودش چی کار کنه؟')}${tlBlocks()}</section>`;
}
function renderToolBuilder(){
  const b = state.tlBuild, desk = isDesk(), title = b.id ? 'تغییر ابزار' : 'ابزار تازه';
  const del = b.id ? `<button type="button" onclick="tlDeleteTool('${b.id}')" aria-label="حذف ابزار" class="w-10 h-10 flex items-center justify-center text-rose-500 bg-rose-500/10 rounded-xl border border-rose-500/20">${fa('trash-can', 'text-xs')}</button>` : '';
  const save = `<button type="button" onclick="saveToolBuild()" class="px-5 h-10 bg-indigo-600 text-white rounded-xl text-xs font-black">${b.id ? 'ذخیره' : 'بساز'}</button>`;
  const header = `<header class="shrink-0 bg-slate-950 border-b border-slate-800 px-4 ${desk ? 'h-20 px-8' : 'py-3'} flex items-center gap-3 z-10">
      <button type="button" onclick="closeToolBuild()" aria-label="بازگشت" class="w-10 h-10 flex items-center justify-center text-slate-400 bg-slate-900 rounded-xl border border-slate-800">${fa('arrow-right', 'text-xs')}</button>
      <h1 class="text-base font-black text-white flex-1">${title}</h1>${del}${save}</header>`;
  const preview = `<div id="tl-preview" class="max-w-md mx-auto">${tlPreview()}</div>`;
  if(desk) return `<div class="modal-overlay absolute inset-0 z-[60] bg-slate-950 flex flex-col" role="dialog" aria-label="${title}">${header}
    <div class="flex-1 min-h-0 flex"><div class="flex-1 overflow-y-auto custom-scrollbar p-8" data-scroll="tl-form"><div class="max-w-xl mx-auto space-y-10">${tlBuildForm()}</div></div>
      <div class="flex-1 overflow-y-auto custom-scrollbar p-8 border-r border-slate-800 bg-slate-900/30" data-scroll="tl-pv">${preview}</div></div></div>`;
  return `<div class="modal-overlay fixed inset-0 z-[60] bg-slate-950 flex flex-col" role="dialog" aria-label="${title}">${header}
    <div class="px-4 pt-3 shrink-0">${segmented([['make', 'ساختن'], ['see', 'این شکلی می‌شه']], b.tab, k => `tlB({ tab:'${k}' })`)}</div>
    <div class="flex-1 overflow-y-auto no-scrollbar p-4 pb-24" data-scroll="tl-${b.tab}">${b.tab === 'see' ? preview : `<div class="space-y-10">${tlBuildForm()}</div>`}</div></div>`;
}
function toolOverlays(){
  if(state.view !== 'tools' || vaultHides('tools')) return '';
  return [state.tlGallery ? renderToolGallery() : '', state.tlBuild ? renderToolBuilder() : '', state.tlDayList ? renderToolDayList() : '', state.tlEd ? renderToolEntryDialog() : '',
    state.timeDlg && state.timeDlg.key === 'tool' ? timeDialog() : ''].join('');
}

/* ---------- outside its own page: بریف (its reminders are send-push's, toolRemindRun) ---------- */
// { today: rows for «امروز», dated: rows for «سررسیدها» } (ui-today.js, briefSections)
function toolBriefRows(){
  const out = { today:[], dated:[] };
  if(vaultHides('tools')) return out;
  const today = dateKey(new Date());
  (state.tools || []).filter(t => t.cfg.brief).forEach(t => {
    const entries = tlEntriesOf(t.id), icon = tlIcon(t.cfg.icon), go = `openTool('${t.id}')`;
    if(t.cfg.mode === 'log'){
      const g = tlGoal(t, entries);
      if(g && g.period === 'day' && !g.max){ if(!g.ok) out.today.push({ icon, tone:'text-indigo-400', text:esc(t.name), sub:`${tlNum(g.value)} از ${tlUnit(g.target, g.field)}`, go }); }
      else if(!tlDayKept(t, entries, today)) out.today.push({ icon, tone:'text-indigo-400', text:esc(t.name), sub:'امروز هنوز ثبت نشده', go });
    } else entries.forEach(e => { const d = tlDue(t, e); if(tlIsDue(d)) out.dated.push({ n:d.n, icon, text:esc(tlTitle(t, e)), sub:`${esc(t.name)} · ${tlDueText(d)}`, go }); });
  });
  return out;
}
