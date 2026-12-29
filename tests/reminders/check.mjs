/* Every path a task reminder takes, checked on the real code without a browser or a
   database:  node tests/reminders/check.mjs        (Node 24)
   - the app: what تسک‌ها and «اعلان و زنگ» show for a weekly task with a reminder
   - the morning notification: the same alarms as the app, day by day
   - MCP: with «کارها» closed to AI (the default) an AI reaches no task section, tool or history of them; read-only lets it
     read but not write; opened for writing, what its create / update / get_today really do
   The database trigger has its own check: tests/reminders/trigger.sql */
import fs from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import { ringingToday } from '../../supabase/functions/send-push/reminders-today.ts';
import { ticksLeft, ticksWait, toolRings, toolWaits } from '../../supabase/functions/send-push/tools-today.ts';
import { morningDue, notifyAllowed, notifyAt, notifySilent } from '../../supabase/functions/send-push/notify-prefs.ts';
import * as mcpReminders from '../../supabase/functions/madar-mcp/reminders.ts';

process.env.TZ = 'Asia/Baghdad';
const root = new URL('../../', import.meta.url);
const read = p => fs.readFileSync(new URL(p, root), 'utf8');

let failed = 0, passed = 0;
function check(name, got, want){
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if(g === w){ passed++; return; }
  failed++; console.log(`✗ ${name}\n    got  ${g}\n    want ${w}`);
}

/* ---------- the app ---------- */
const html = read('index.html');
function fnFrom(src, name){
  const start = src.indexOf(`function ${name}(`);
  if(start < 0) throw new Error(`function ${name} is gone`);
  let i = src.indexOf('{', start), depth = 0;
  for(; i < src.length; i++){ if(src[i] === '{') depth++; else if(src[i] === '}' && --depth === 0) break; }
  return src.slice(start, i + 1);
}
function app(nowIso, tasks, templates, extra = {}){
  const now = Date.parse(nowIso);
  class At extends Date {
    constructor(...a){ if(a.length) super(...a); else super(now); }
    static now(){ return now; }
  }
  const ctx = vm.createContext({
    Date:At, setInterval(){}, window:{},
    state:{ tasks, recurringTemplates:templates, tasksTab:'all', tasksSearch:'', tasksFilters:{ tagIds:[], priorities:[], date:'', sortBy:'default' }, ...extra },
    applyFiltersAndSort:list => list, isArchived:() => false,
  });
  vm.runInContext(['toFaDigits', 'dateKey', 'getRecurringPreviewsForDate'].map(n => fnFrom(html, n)).join('\n'), ctx);
  vm.runInContext(read('task-reminders.js'), ctx);
  vm.runInContext(read('ui-tasks.js'), ctx);
  return js => vm.runInContext(js, ctx);
}
const tpl = (o = {}) => ({ id:'w', title:'weekly', notes:'', priority:null, durationMin:null, weekdays:[6], active:true, reminderTime:'19:30:00', reminderDaysBefore:0, tagIds:[], ...o });
const task = (o = {}) => ({ id:'t', title:'one', notes:'', date:'2026-12-19', done:false, reminderAt:null, reminderKind:'once', recurringTemplateId:null, tagIds:[], priority:null, ...o });

const THU = '2026-12-17T10:00:00+03:00', SAT = '2026-12-19T08:00:00+03:00';
const turns = run => run('upcomingTurns().map(x => x.tpl.id + "@" + x.date)');
const rings = run => run('remindersToday().map(x => x.title + "@" + new Date(x.at).toISOString())');
const turnOf = (o = {}) => task({ title:'weekly', recurringTemplateId:'w', reminderAt:'2026-12-19T16:30:00.000Z', ...o });

check('a weekly reminder made on Thursday is coming on Saturday', turns(app(THU, [], [tpl()])), ['w@2026-12-19']);
check('it does not ring on Thursday', rings(app(THU, [], [tpl()])), []);
check('it rings on Saturday before anything has made its task', rings(app(SAT, [], [tpl()])), ['weekly@2026-12-19T16:30:00.000Z']);
check('once its task exists it rings once, not twice', rings(app(SAT, [turnOf()], [tpl()])), ['weekly@2026-12-19T16:30:00.000Z']);
check('once its task exists the list shows the task, not a second row', turns(app(SAT, [turnOf()], [tpl()])), []);
check('done today: silent', rings(app(SAT, [turnOf({ done:true })], [tpl()])), []);
check('done today: the list moves on to next week', turns(app(SAT, [turnOf({ done:true })], [tpl()])), ['w@2026-12-26']);
check('paused: no row', turns(app(THU, [], [tpl({ active:false })])), []);
check('paused: no alarm', rings(app(SAT, [], [tpl({ active:false })])), []);
check('two days before: rings on Thursday', rings(app(THU, [], [tpl({ reminderDaysBefore:2 })])), ['weekly@2026-12-17T16:30:00.000Z']);
check('a task reminder today', rings(app(THU, [task({ reminderAt:'2026-12-17T20:30:00.000Z' })], [])), ['one@2026-12-17T20:30:00.000Z']);
check('00:30 tonight belongs to tomorrow', rings(app(THU, [task({ reminderAt:'2026-12-17T21:30:00.000Z' })], [])), []);
check('«همیشه» has no alarm', rings(app(THU, [task({ reminderKind:'always', reminderAt:'2026-12-17T15:00:00.000Z' })], [])), []);
check('the label', app(THU, [], [])('templateReminderLabel({ reminderTime:"19:30:00" })'), 'یادآوری ۱۹:۳۰');
check('the label, days before', app(THU, [], [])('templateReminderLabel({ reminderTime:"08:05", reminderDaysBefore:2 })'), 'یادآوری ۲ روز قبل، ۰۸:۰۵');

// what the phone's alarm clock is given
const alarms = run => run('reminderAlarms().map(x => x.title + "@" + new Date(x.at).toISOString())');
check('phone: a weekly reminder rings on Saturday before its task exists', alarms(app(THU, [], [tpl()])), ['weekly@2026-12-19T16:30:00.000Z']);
check('phone: a turn that is a task is given once', alarms(app(SAT, [turnOf()], [tpl()])), ['weekly@2026-12-19T16:30:00.000Z', 'weekly@2026-12-26T16:30:00.000Z']);
check('phone: a done turn is silent', alarms(app(SAT, [turnOf({ done:true })], [tpl()])), ['weekly@2026-12-26T16:30:00.000Z']);
check('phone: paused is silent', alarms(app(THU, [], [tpl({ active:false })])), []);
check('phone: two days before', alarms(app(THU, [], [tpl({ reminderDaysBefore:2 })])), ['weekly@2026-12-17T16:30:00.000Z', 'weekly@2026-12-24T16:30:00.000Z']);
check('phone: tomorrow’s task reminder is given today', alarms(app(THU, [task({ reminderAt:'2026-12-18T06:00:00.000Z' })], [])), ['one@2026-12-18T06:00:00.000Z']);
check('phone: one that passed an hour ago can still ring (the phone was off)', alarms(app(THU, [task({ reminderAt:'2026-12-17T06:00:00.000Z' })], [])), ['one@2026-12-17T06:00:00.000Z']);
check('phone: yesterday’s does not', alarms(app(THU, [task({ reminderAt:'2026-12-16T06:00:00.000Z' })], [])), []);
check('phone: «همیشه» does not ring', alarms(app(THU, [task({ reminderKind:'always', reminderAt:'2026-12-18T06:00:00.000Z' })], [])), []);
check('phone: a month away waits', alarms(app(THU, [task({ reminderAt:'2027-01-20T06:00:00.000Z' })], [])), []);

// تسک‌ها, as drawn
const rows = (tasks, extra) => app(THU, tasks, [tpl()], extra)('tasksListRows().map(r => r.t ? r.t.id : "turn:" + r.turn.date)');
const list = [task({ id:'fri', date:'2026-12-18' }), task({ id:'mon', date:'2026-12-21' }), task({ id:'undated', date:'' }), task({ id:'old', done:true, date:'2026-12-16' })];
const filters = o => ({ tasksFilters:{ tagIds:[], priorities:[], date:'', sortBy:'default', ...o } });
check('تسک‌ها: the coming turn sits in its place by date', rows(list), ['fri', 'turn:2026-12-19', 'mon', 'undated', 'old']);
check('تسک‌ها: with another sort it comes after the open tasks', rows(list, filters({ sortBy:'priority' })), ['fri', 'mon', 'undated', 'turn:2026-12-19', 'old']);
check('تسک‌ها: «مهم» leaves out a plain weekly task', rows([], { tasksTab:'important' }), []);
check('تسک‌ها: «بدون تاریخ» leaves it out', rows([], { tasksTab:'undated' }), []);
check('تسک‌ها: «تکرار شونده» lists templates separately', rows([], { tasksTab:'recurring' }), []);
check('تسک‌ها: search finds it', rows([], { tasksSearch:'week' }), ['turn:2026-12-19']);
check('تسک‌ها: search for something else', rows([], { tasksSearch:'zzz' }), []);
check('تسک‌ها: filtered to its day', rows([], filters({ date:'2026-12-19' })), ['turn:2026-12-19']);
check('تسک‌ها: filtered to another day', rows([], filters({ date:'2026-12-18' })), []);
check('تسک‌ها: filtered to a tag it lacks', rows([], filters({ tagIds:['x'] })), []);

/* ---------- the morning notification says what the app says ---------- */
{
  const templates = [
    tpl({ id:'a', title:'a', weekdays:[6], reminderTime:'19:30:00' }),
    tpl({ id:'b', title:'b', weekdays:[1, 4], reminderTime:'08:15:00', reminderDaysBefore:1 }),
    tpl({ id:'c', title:'c', weekdays:[0, 1, 2, 3, 4, 5, 6], reminderTime:'23:50:00' }),
    tpl({ id:'d', title:'d', weekdays:[2], reminderTime:null }),
    tpl({ id:'e', title:'e', weekdays:[5], reminderTime:'00:10:00', reminderDaysBefore:3 }),
  ];
  const tasks = [
    task({ id:'t1', title:'t1', reminderAt:'2026-12-20T05:00:00.000Z' }),
    task({ id:'t2', title:'t2', reminderAt:'2026-12-22T21:10:00.000Z' }),
    task({ id:'t3', title:'t3', reminderAt:'2026-12-24T12:00:00.000Z', reminderKind:'yearly' }),
  ];
  const row = t => ({ id:t.id, title:t.title, weekdays:t.weekdays, reminder_time:t.reminderTime, reminder_days_before:t.reminderDaysBefore });
  for(let i = 0; i < 14; i++){
    const day = new Date(Date.parse('2026-12-17T12:00:00Z') + i * 86400_000).toISOString().slice(0, 10);
    const inApp = app(day + 'T08:00:00+03:00', tasks, templates)('remindersToday().map(x => x.title + " " + new Date(x.at).toTimeString().slice(0,5))');
    const inPush = ringingToday(tasks.map(t => ({ title:t.title, reminder_at:t.reminderAt, reminder_kind:t.reminderKind })), templates.map(row), [], day).map(x => x.title + ' ' + x.time);
    check(`morning notification = the app on ${day}`, inPush.sort(), inApp.sort());
  }
  check('a turn that is already a task is not announced twice',
    ringingToday([], [row(templates[0])], [{ recurring_template_id:'a', date:'2026-12-19' }], '2026-12-19'), []);
}

/* ---------- «اعلان و زنگ»: the server and the app say the same ---------- */
{
  const ctx = vm.createContext({ state:{}, TIME_FIELDS:{}, streakSettings:() => ({ ring2:true }), motherSettings:() => ({ push:true }) });
  vm.runInContext(read('notify.js'), ctx);
  const SAT_DAY = '2026-12-19', cases = [
    ['nothing saved: on', null, 'en_practice', true],
    ['switched off', { items:{ en_practice:{ off:true } } }, 'en_practice', false],
    ['not one of its days', { items:{ en_practice:{ days:[0, 1] } } }, 'en_practice', false],
    ['one of its days', { items:{ en_practice:{ days:[6] } } }, 'en_practice', true],
    ['«امروز ساکت» holds a tool', { quiet_on:SAT_DAY }, 'tool:x', false],
    ['… not a task', { quiet_on:SAT_DAY }, 'task', true],
    ['… nor a task that is off', { quiet_on:SAT_DAY, items:{ task:{ off:true } } }, 'task', false],
    ['yesterday\'s «امروز ساکت» is over', { quiet_on:'2026-12-18' }, 'tool:x', true],
  ];
  for(const [name, row, kind, want] of cases){
    check(`server: ${name}`, notifyAllowed(row, kind, SAT_DAY), want);
    ctx.row = row;
    check(`app: ${name}`, vm.runInContext(`state.notifyPrefs = row && notifyPrefsFromRow(row); notifyAllowed('${kind}', '${SAT_DAY}')`, ctx), want);
  }
  check('silent', [notifySilent({ items:{ morning:{ silent:true } } }, 'morning'), notifySilent(null, 'morning')], [true, false]);
  check('an hour of its own, else the default', [notifyAt({ items:{ en_eve:{ at:'20:00' } } }, 'en_eve', '21:00'), notifyAt({ items:{ en_eve:{ at:'x' } } }, 'en_eve', '21:00')], ['20:00', '21:00']);
  check('morning: before, at, late, too late, done', ['07:59', '08:00', '09:59', '10:00'].map(hm => morningDue(null, SAT_DAY, hm)).concat(morningDue({ morning_day:SAT_DAY }, SAT_DAY, '08:00'), morningDue({ morning_at:'06:30', morning_day:'2026-12-18' }, SAT_DAY, '06:30')), [false, true, true, false, false, true]);
}


/* ---------- MCP: the real index.ts, on a database made of arrays ---------- */
const db = {};
let nextId = 1;
const comparable = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) ? Date.parse(v) : v;
function from(table){
  const all = db[table] ||= [];
  let op = 'select', payload = null, one = false;
  const where = [];
  const add = f => { where.push(f); return q; };
  const q = {
    select:() => q, order:() => q, limit:() => q, range:() => q, not:() => q, or:() => q,
    single:() => { one = true; return q; }, maybeSingle:() => { one = true; return q; },
    insert:v => { op = 'insert'; payload = v; return q; }, upsert:v => { op = 'insert'; payload = v; return q; },
    update:v => { op = 'update'; payload = v; return q; }, delete:() => { op = 'delete'; return q; },
    eq:(c, v) => add(r => (r[c] ?? null) === v), is:(c, v) => add(r => (r[c] ?? null) === v),
    in:(c, v) => add(r => v.includes(r[c])),
    neq:(c, v) => add(r => (r[c] ?? null) !== v),
    gte:(c, v) => add(r => r[c] != null && comparable(r[c]) >= comparable(v)),
    gt:(c, v) => add(r => r[c] != null && comparable(r[c]) > comparable(v)),
    lte:(c, v) => add(r => r[c] != null && comparable(r[c]) <= comparable(v)),
    lt:(c, v) => add(r => r[c] != null && comparable(r[c]) < comparable(v)),
    then(ok, no){
      let out;
      if(op === 'insert'){
        out = [].concat(payload).map(v => ({ id:'row' + nextId++, ...v }));
        all.push(...out);
      }else{
        out = all.filter(r => where.every(f => f(r)));
        if(op === 'update') out.forEach(r => Object.assign(r, payload));
        if(op === 'delete') out.forEach(r => all.splice(all.indexOf(r), 1));
      }
      out = out.map(r => ({ ...r }));
      return Promise.resolve({ data:one ? out[0] ?? null : out, error:null, count:out.length }).then(ok, no);
    },
  };
  return q;
}
let handler;
{
  const src = read('supabase/functions/madar-mcp/index.ts').replace(/^import .*$/gm, '');
  const ctx = vm.createContext({
    ...mcpReminders, Request, Response, URL, atob, console,
    Deno:{ env:{ get:() => 'https://test.invalid' }, serve:f => { handler = f; } },
    createClient:() => ({ from, rpc:async () => ({ data:'gate', error:null }), auth:{ getUser:async () => ({ data:{ user:{ id:'u' } }, error:null }) } }),
  });
  vm.runInContext(stripTypeScriptTypes(src, { mode:'transform' }), ctx);
}
// an AI's token carries client_id; what it may reach is ai_access (the user's own token reaches everything)
const aiToken = 'x.' + Buffer.from(JSON.stringify({ client_id:'ai' })).toString('base64') + '.y';
async function ai(name, args){
  const res = await handler(new Request('https://test.invalid/madar-mcp', {
    method:'POST', headers:{ authorization:'Bearer ' + aiToken, 'content-type':'application/json' },
    body:JSON.stringify({ jsonrpc:'2.0', id:1, method:'tools/call', params:{ name, arguments:args } }),
  }));
  const { result } = await res.json();
  return result.isError ? { error:result.content[0].text } : result.structuredContent;
}
const create = (section, ...records) => ai('create', { section, records });

db.ai_access = [];
let r = await create('tasks', { title:'x', reminder_at:'2099-12-19T19:30:00' });
check('MCP: «کارها» closed — tasks can\'t be named', /not open to AI/.test(r.error || ''), true);
check('MCP: nothing was written', (db.tasks || []).length, 0);
for(const section of ['subtasks', 'tags', 'tag_goals', 'recurring_templates', 'reminders', 'tv_settings', 'ai_reports']){
  r = await ai('query', { section });
  check(`MCP: ${section} is closed too`, /not open to AI/.test(r.error || ''), true);
}
r = await ai('get_today', {});
check('MCP: get_today says what day it is and that «کارها» is closed', [typeof r.today_local, 'tasks' in r, r.closed_to_ai?.includes('کارها')], ['string', false, true]);
r = await ai('plan_tasks', { plan:[{ id:'a', date:'2099-12-19' }] });
check('MCP: no task tools', /not open to AI/.test(r.error || ''), true);
r = await create('streak_settings', { warn_time:'21:30' });
check('MCP: the streak hours are always there', r.created?.[0]?.warn_time, '21:30');
db.mcp_history = [{ id:'h1', section:'tasks', label:'خرید نون', action:'create', created_at:'2026-12-01T00:00:00Z' }];
r = await ai('list_changes', {});
check('MCP: an old change to a task is not shown to an AI', r.changes?.some(c => c.change_id === 'h1'), false);
r = await ai('undo_changes', { change_ids:['h1'] });
check('MCP: nor undone by one', /nothing to undo/.test(r.error || ''), true);

db.ai_access = [{ user_id:'u', area:'tasks', level:'read' }];
r = await create('tasks', { title:'x' });
check('MCP: «کارها» read-only — writing refused', /reading only/.test(r.error || ''), true);
r = await ai('query', { section:'tasks' });
check('MCP: … but reading works, and is logged', [r.returned, db.ai_reads?.at(-1)?.tool, db.ai_reads?.at(-1)?.areas], [0, 'query', ['tasks']]);
check('MCP: an AI sees changes in an open area', (await ai('list_changes', {})).changes?.some(c => c.change_id === 'h1'), true);

db.ai_access = [{ user_id:'u', area:'tasks', level:'write' }];
r = await create('tasks', { title:'no zone', reminder_at:'2099-12-19T19:30:00' });
check('MCP: a time without a zone is the user\'s time', db.tasks[0]?.reminder_at, '2099-12-19T16:30:00.000Z');
check('MCP: a reminder with no date is that day\'s task', db.tasks[0]?.date, '2099-12-19');
check('MCP: the answer says when it rings, in the user\'s time', r.created?.[0]?.reminder_local, '2099-12-19 19:30');
r = await create('tasks', { title:'utc', date:'2099-12-25', reminder_at:'2099-12-19T16:30:00Z' });
check('MCP: a date that was given is kept', r.created?.[0]?.date, '2099-12-25');
check('MCP: Z stays Z', r.created?.[0]?.reminder_at, '2099-12-19T16:30:00.000Z');
let n = db.tasks.length;
r = await create('tasks', { title:'no hour', reminder_at:'2099-12-19' });
check('MCP: a day without an hour is refused', /needs a day and an hour/.test(r.error || ''), true);
r = await create('tasks', { title:'fine', reminder_at:'2099-12-19T10:00' }, { title:'not a day', reminder_at:'2099-02-31T10:00' });
check('MCP: an impossible day is refused', /not a real day/.test(r.error || ''), true);
r = await create('tasks', { title:'late', reminder_at:'2001-01-01T10:00' });
check('MCP: a moment that has passed is refused', /already passed/.test(r.error || ''), true);
r = await create('tasks', { title:'kind', reminder_kind:'sometimes' });
check('MCP: an unknown kind is refused', /reminder_kind must be/.test(r.error || ''), true);
check('MCP: nothing of a refused call was written', db.tasks.length, n);
r = await create('tasks', { title:'no reminder' });
check('MCP: a plain task is left alone', [r.created?.[0]?.date ?? null, r.created?.[0]?.reminder_at ?? null], [null, null]);

db.tasks.push({ id:'later', title:'backlog', date:null, done:false, reminder_at:null });
r = await ai('update', { section:'tasks', ids:['later'], changes:{ reminder_at:'2099-12-20T00:30:00+03:00' } });
check('MCP: an undated task that gets a reminder gets its day', [r.updated?.[0]?.date, r.updated?.[0]?.reminder_at], ['2099-12-20', '2099-12-19T21:30:00.000Z']);
db.tasks.push({ id:'rang', title:'rang', date:'2001-01-01', done:false, reminder_at:'2001-01-01T07:00:00+00:00' });
r = await ai('update', { section:'tasks', ids:['rang'], changes:{ title:'renamed', reminder_at:'2001-01-01T07:00:00Z' } });
check('MCP: a reminder that already rang can stay as it is', r.updated?.[0]?.title, 'renamed');

const sat = new Date('2099-12-19T00:00:00Z').getUTCDay();
r = await create('recurring_templates', { title:'every week', active:true, weekdays:[sat], reminder_time:'7:05' });
check('MCP: reminder_time is stored as HH:MM', r.created?.[0]?.reminder_time, '07:05');
r = await create('recurring_templates', { title:'bad hour', weekdays:[sat], reminder_time:'25:00' });
check('MCP: an impossible hour is refused', /reminder_time must be HH:MM/.test(r.error || ''), true);
r = await create('recurring_templates', { title:'no days', weekdays:[] });
check('MCP: a weekly task with no weekday is refused', /weekdays must be/.test(r.error || ''), true);

db.tasks.push({ id:'shelved', title:'parked', date:'2099-12-18', done:false, shelved_at:'2099-12-10T00:00:00Z', reminder_at:'2099-12-18T09:00:00Z' });
r = await ai('get_today', { date:'2099-12-17' });
check('MCP: get_today lists the coming turn of a weekly task', r.weekly_next_7_days?.map(x => `${x.title} ${x.date} ${x.reminder_local}`), ['every week 2099-12-19 2099-12-19 07:05']);
check('MCP: get_today gives reminders in the user\'s time', r.reminders_next_7_days?.find(x => x.title === 'no zone')?.reminder_local, '2099-12-19 19:30');
check('MCP: get_today leaves out a shelved task\'s reminder', r.reminders_next_7_days?.some(x => x.title === 'parked'), false);

/* ---------- «ابزارها»: when a tool's reminder goes out, and what it says ---------- */
const tl = (p = {}) => ({ id:'t', name:'x', kind:'log', remind_at:'21:00', reminded_on:null, ...p });
check('tool: rings on its minute', toolRings(tl(), '2099-12-17', '21:00').length > 0, true);
check('tool: not before', toolRings(tl(), '2099-12-17', '20:59').length > 0, false);
check('tool: a missed minute is made up', toolRings(tl(), '2099-12-17', '21:07').length > 0, true);
check('tool: hours late is dropped', toolRings(tl(), '2099-12-17', '23:00').length > 0, false);
check('tool: once a day', toolRings(tl({ reminded_on:'2099-12-17' }), '2099-12-17', '21:01').length > 0, false);
check('tool: again the next day', toolRings(tl({ reminded_on:'2099-12-16' }), '2099-12-17', '21:00').length > 0, true);
check('tool: no time, no reminder', toolRings(tl({ remind_at:null }), '2099-12-17', '21:00').length > 0, false);
check('tool: a day marked with no minute is done', toolRings(tl({ reminded_on:'2099-12-17', reminded_hm:null }), '2099-12-17', '21:00').length, 0);
check('tool: an hour later than the mark still rings', toolRings(tl({ reminded_on:'2099-12-17', reminded_hm:'20:00' }), '2099-12-17', '21:00').length, 1);
check('tool: «تا چند هفته» — the last day rings, the next is quiet', ['2099-12-17', '2099-12-16'].map(until => toolRings(tl({ until }), '2099-12-17', '21:00').length), [1, 0]);
const two = (p = {}) => tl({ remind_at:null, remind_ticks:[{ id:'a', at:'08:00' }, { id:'b', at:'21:00' }], ...p });
check('ticks: each at its own hour', ['08:00', '21:00', '12:00'].map(hm => toolRings(two(), '2099-12-17', hm).map(r => r.id).join()), ['a', 'b', '']);
check('ticks: the morning one does not use up the day', toolRings(two({ reminded_on:'2099-12-17', reminded_hm:'08:00' }), '2099-12-17', '21:00').map(r => r.id), ['b']);
check('ticks: … and is not sent twice', toolRings(two({ reminded_on:'2099-12-17', reminded_hm:'08:00' }), '2099-12-17', '08:01').length, 0);
check('ticks: the morning ticked, the night still says so', ticksWait(ticksLeft([{ id:'b', at:'21:00' }], ['a'])), 'نوبت ساعت ۲۱:۰۰ هنوز تیک نخورده');
check('ticks: a row of the wrong shape rings nothing and breaks nothing', [[{ id:'a', at:['21:00'] }], [null, 5], { at:'21:00' }, [{ id:{}, at:'21:00' }]].map(remind_ticks => toolRings(two({ remind_ticks }), '2099-12-17', '21:00').length), [0, 0, 0, 0]);
check('ticks: ticked already, nothing', ticksWait(ticksLeft([{ id:'b', at:'21:00' }], ['a', 'b'])), '');
check('tool: a log says so only while the day is empty', [toolWaits('log', 0), toolWaits('log', 1)], ['امروز هنوز ثبت نشده', '']);
check('tool: a list counts whose turn it is', [toolWaits('list', 0), toolWaits('list', 12)], ['', '۱۲ مورد نوبتشه']);

console.log(failed ? `\n${failed} failed, ${passed} passed` : `reminders ok — ${passed} checks`);
process.exit(failed ? 1 : 0);
