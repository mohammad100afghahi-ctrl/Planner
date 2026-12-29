/* «ابزارها» (ui-tools.js) on the sample data. In the harness page's console:
     await import('/tests/ui-harness/tools-check.js').then(m => m.run())
   Open it without keep=1: it writes and deletes. */
export async function run(){
  const g = s => (0, eval)(s), out = [], wait = ms => new Promise(r => setTimeout(r, ms));
  const ok = (name, yes) => out.push(`${yes ? 'ok  ' : 'FAIL'} ${name}`);
  const today = g('dateKey(new Date())'), state = g('state');
  g(`openTool('tl-water')`);
  const n0 = g(`tlQuickNow(tlTool('tl-water'), tlEntriesOf('tl-water'))`);
  g(`tlQuick('tl-water'); tlQuick('tl-water'); tlQuick('tl-water', -1)`);
  ok('quick button: one row a day', g(`tlQuickNow(tlTool('tl-water'), tlEntriesOf('tl-water'))`) === n0 + 1 && g(`tlEntriesOf('tl-water').filter(e => e.day === dateKey(new Date())).length`) === 1);
  g(`openToolEntry('tl-water')`);
  ok('one a day: opens today’s own entry', !!state.tlEd.id); g('closeToolEntry()');
  // a daily tick: one tap, no form — on a tool from before that too, and a past day from the month
  const ticked = d => g(`tlTicked('tl-brush', 'c', ${d})`), now = 'dateKey(new Date())', two = 'addDaysKey(dateKey(new Date()), -3)';
  g(`openTool('tl-brush')`);
  ok('tick: no «+» and no form', !document.querySelector('[aria-label="ثبت تازه"]') && !!document.querySelector('#app main [role=checkbox]'));
  document.querySelector('#app main [role=checkbox]').click(); ok('tick: one tap', ticked(now));
  ok('tick: counts for the week', g(`tlGoal(tlTool('tl-brush'), tlShown(tlTool('tl-brush'))).value`) >= 1);
  document.querySelector('#app main [role=checkbox]').click(); ok('tick: tapped again', !ticked(now) && g(`tlShown(tlTool('tl-brush')).length`) === 3);
  g(`tlDayTap('tl-brush', ${two})`); ok('tick: a past day from the month', ticked(two) && !state.tlEd); g(`tlDayTap('tl-brush', ${two})`);
  g(`tlDayTap('tl-brush', addDaysKey(${now}, 1))`); ok('tick: not a day to come', !g(`tlTicked('tl-brush', 'c', addDaysKey(${now}, 1))`));
  g(`startTool('tick'); tlNameIn('مسواک'); tlTimes(3); tlTickMany(true); saveToolBuild()`);
  const two2 = state.tlOpen, tc = g(`tlTool('${two2}').cfg`);
  ok('tick: named after the tool’s words', tc.fields.map(f => f.label).join() === 'صبح,شب' && tc.icon === 'tooth' && tc.goal.target === 3);
  g(`tlDayTap('${two2}', ${now})`); ok('two ticks: a day opens both', document.querySelectorAll('#app .modal-overlay [role=checkbox]').length === 2); g('state.tlDayList = null; render()');
  g(`tlTick('${two2}', '${tc.fields[1].id}'); editTool('${two2}'); tlTickMany(false); saveToolBuild()`);
  ok('back to one tick: the other is put aside', g(`tlFields(tlTool('${two2}').cfg).length`) === 1 && g(`tlTool('${two2}').cfg.fields.length`) === 2 && g(`tlTool('${two2}').cfg.fields[0].label`) === 'مسواک');
  // something written beside the tick: the preview shows its name and place, and the list comes on
  g(`startTool('tick'); tlNameIn('مسواک'); tlAddField('time')`);
  const bt = state.tlBuild.cfg.fields[1].id, seen = () => g('tlPreview()');
  g(`tlFSet('${bt}', 'label', 'کی زدم')`); const pv1 = seen();
  ok('beside a tick: list on, name in form and list', state.tlBuild.cfg.views.join() === 'list,month' && pv1.split('کی زدم').length > 3);
  g(`tlFMove('${bt}', -1)`); ok('beside a tick: order shows', seen() !== pv1);
  g(`tlFOff('${bt}')`); ok('beside a tick: gone, list too', state.tlBuild.cfg.views.join() === 'month' && !seen().includes('با زدن'));
  g(`Object.keys(TL_TYPES).forEach(t => tlAddField(t))`); ok('preview: draws every kind of field', seen().includes('انتخاب تاریخ')); g('state.tlBuild = null; render()');
  // a tool is a tab of its own
  g(`navigateTo('today'); navigateTo('tool:tl-books')`); ok('tab: opens its own page', state.view === 'tools' && state.tlOpen === 'tl-books');
  history.back(); await wait(300); ok('tab: back goes where it came from', state.view === 'today');
  localStorage.removeItem('medar-tab-order-v1');
  ok('tab: after «ابزارها», bar untouched', g(`tabOrder().slice(0, 4).join()`) === 'today,tasks,calendar,english' && g(`tabOrder()[tabOrder().indexOf('tools') + 1]`) === 'tool:tl-water');
  g(`saveTabOrder(['tool:tl-books', ...tabOrder().filter(x => x !== 'tool:tl-books')])`); ok('tab: can sit on the bar', g('tabOrder()[0]') === 'tool:tl-books');
  g(`{ const t = state.tools; state.tools = []; toolsTableReady = false; saveTabOrder(tabOrder()); state.tools = t; toolsTableReady = true; }`); ok('tab: its place outlives a shut vault', g('tabOrder()[0]') === 'tool:tl-books');
  localStorage.removeItem('medar-tab-order-v1');
  g(`tlDeleteTool('${two2}')`); ok('tab: goes with the tool', !g(`tabOrder().includes('tool:${two2}')`));
  // a repeating thing, done here and undone
  const p = g(`tlEntry('te-p0')`), last = p.last;
  g(`tlCycleDone('te-p0')`); ok('cycle: done moves the turn', p.last === today && g(`tlDue(tlTool('tl-plants'), tlEntry('te-p0')).n`) === p.every);
  g('triggerUndo()'); ok('cycle: undo', p.last === last);
  g(`tlCycleDone('te-p0'); tlCycleDone('te-p0')`); ok('cycle: tapped again the same day', p.last === last);
  // through امروز
  await g(`tlToToday('te-p0')`);
  const t = state.tasks.find(x => x.id === p.taskId);
  ok('sent to today', !!t && t.date === today);
  g(`markDone(tlTestTask = state.tasks.find(x => x.id === '${p.taskId}'), true); syncHomeJobsFromTask(tlTestTask)`);
  ok('its task done: the entry follows', p.last === today);
  g(`markDone(tlTestTask, false); syncHomeJobsFromTask(tlTestTask)`); ok('its task un-ticked: back', p.last === last);
  // بریف
  ok('brief: what is due', g(`briefSections().some(s => s.rows.some(r => r.text === 'پتوس'))`));
  // a piece taken away is only hidden
  g(`editTool('tl-books'); tlFOff('r'); saveToolBuild()`);
  ok('hidden piece: off the card, still in the entry', !g(`tlFields(tlTool('tl-books').cfg).some(f => f.id === 'r')`) && g(`tlEntry('te-b0').v.r`) === 5);
  g(`openToolEntry('tl-books', 'te-b0'); tlEdSet('t', 'نام تازه'); saveToolEntry()`);
  ok('editing keeps the hidden value', g(`tlEntry('te-b0').v.r`) === 5 && g(`tlEntry('te-b0').v.t`) === 'نام تازه');
  g(`editTool('tl-books'); tlFSet('r', 'off', false, true); saveToolBuild()`); ok('piece brought back', g(`tlFields(tlTool('tl-books').cfg).length`) === 4);
  // the board needs its choice: without it the view goes, the list stays
  g(`editTool('tl-books'); tlFOff('s'); saveToolBuild()`); ok('no choice, no board', g(`tlTool('tl-books').cfg.views.join()`) === 'list');
  // numbers
  ok('Persian numbers', g(`tlParse('۱۲٬۵۰۰')`) === 12500 && g(`tlParse('۷٫۵')`) === 7.5 && g(`tlParse('۷/۵')`) === 7.5 && Number.isNaN(g(`tlParse('هفت')`)));
  // every ready start builds, draws all its views, saves, and is deleted with undo
  for(const i of [...Object.keys(g('TL_KINDS')).map(k => `'${k}'`), ...g('TL_STARTS').keys()]){
    g(`startTool(${i}); if(!tlFields(state.tlBuild.cfg).length) tlAddField('long'); state.tlBuild.name = 'آزمایش'; Object.keys(TL_VIEWS).forEach(v => { if(tlPossible(state.tlBuild.cfg)[v]) tlPv(v); }); saveToolBuild()`);
    const id = state.tlOpen;
    g(`tlTool('${id}').cfg.views.forEach(v => tlSetUi('${id}', { view:v })); openToolEntry('${id}')`);
    if(!document.querySelector('#app [role=dialog]')) ok('start ' + i, false);
    g(`closeToolEntry(); tlDeleteTool('${id}'); triggerUndo()`);
    if(!g(`!!tlTool('${id}')`)) ok('undo delete ' + i, false);
    g(`tlDeleteTool('${id}')`);
  }
  ok('every start builds, draws, comes back and goes', !state.tools.some(x => x.name === 'آزمایش'));
  await wait(5600);
  ok('deletes reach the server', window.__writes.some(w => w.table === 'tools' && w.op === 'delete'));
  // unsafe text stays text
  g(`openToolEntry('tl-sleep'); closeToolEntry(); tlAddEntry('tl-books', { v:{ t:'<img src=x onerror=window.__xss=1>' } }); openTool('tl-books')`);
  await wait(200); ok('text is never markup', !window.__xss && !document.querySelector('#app img[src=x]'));
  // what the server is told (send-push/tools-today.ts): when, never what
  const sent = (table, id) => window.__writes.filter(w => w.table === table && w.op !== 'delete' && (id ? JSON.stringify(w).includes(id) : true)).pop().payload;
  g(`startTool('cycle'); state.tlBuild.name = 'سرور'; tlCfg({ brief:true, remind:'00:00' }); saveToolBuild()`);
  const sid = state.tlOpen; await wait(100);
  let row = sent('tools', sid); row = Array.isArray(row) ? row[0] : row;
  ok('tool row: kind, brief and hour for the server', row.kind === 'list' && row.brief === true && row.remind_at === '00:00');
  ok('an hour already gone starts tomorrow', row.reminded_on === today);
  const se = g(`tlAddEntry('${sid}', { v:{}, every:7, last:addDaysKey(dateKey(new Date()), -3) })`);
  ok('list entry: the day of its turn', se.onDay === g('addDaysKey')(today, 4));
  g(`editTool('${sid}'); tlCfg({ cycle:null, done:true }); saveToolBuild()`);
  ok('no turn any more: the server forgets the day', se.onDay === null);
  const wl = g(`tlEntriesOf('tl-water').find(e => e.day === dateKey(new Date()))`);
  ok('log entry: its own day', g(`tlOnDay(tlTool('tl-water'), tlEntry('${wl.id}'))`) === today);
  // a few ticks a day, each with its hour, for four weeks
  g(`startTool('tick'); tlNameIn('آزمون'); tlDo('remind'); tlTickMany(true); tlDo('span'); saveToolBuild()`);
  const eid = state.tlOpen, ec = g(`tlTool('${eid}').cfg`), [am, pm] = ec.fields; await wait(100);
  row = sent('tools', eid); row = Array.isArray(row) ? row[0] : row;
  ok('ticks: each has its hour, the tool none', am.remind === '08:00' && pm.remind === '21:00' && row.remind_at === null && JSON.stringify(row.remind_ticks) === JSON.stringify([{ id:am.id, at:'08:00' }, { id:pm.id, at:'21:00' }]));
  ok('span: four weeks end on day 28', row.until === g('addDaysKey')(today, 27) && document.querySelector('#app main').innerText.includes('روز ۱ از ۲۸'));
  g(`tlTick('${eid}', '${am.id}')`); await wait(100);
  row = sent('tool_entries', eid); row = Array.isArray(row) ? row[0] : row;
  ok('ticks: the server learns which, by id only', JSON.stringify(row.ticked) === JSON.stringify([am.id]) && row.on_day === today);
  // «زنگ»: the phone's alarms, in the widgets' snapshot
  const al = () => g('widgetSnapshot().alarms').filter(a => a.title === 'آزمون'), hour = a => `${g('dateKey')(new Date(a.at))} ${new Date(a.at).toTimeString().slice(0, 5)}`;
  ok('ring: a plain reminder is no alarm', al().length === 0);
  g(`editTool('${eid}'); tlCfg({ ring:true }); saveToolBuild()`); await wait(100);
  row = sent('tools', eid); row = Array.isArray(row) ? row[0] : row;
  const day1 = g('addDaysKey')(today, 1), a1 = al().map(hour);
  ok('ring: the server knows, both ticks ring tomorrow, none in the past', row.ring === true && a1.includes(day1 + ' 08:00') && a1.includes(day1 + ' 21:00') && al().every(a => a.at > Date.now()));
  ok('ring: ticked this morning, no morning ring today', !a1.includes(today + ' 08:00'));
  g(`tlTick('${eid}', '${pm.id}')`); ok('ring: ticked tonight, quiet tonight', !al().map(hour).some(x => x.startsWith(today))); g(`tlTick('${eid}', '${pm.id}')`);
  g(`tlTool('${eid}').cfg.span.from = addDaysKey(dateKey(new Date()), -26)`); ok('ring: ends with the last day', al().map(hour).every(x => x <= day1 + ' 21:00') && al().length >= 2); g(`tlTool('${eid}').cfg.span.from = dateKey(new Date())`);
  g(`startTool('cycle'); tlNameIn('آزمون'); tlCfg({ remind:'23:59', ring:true }); saveToolBuild(); tlAddEntry(state.tlOpen, { v:{}, every:7, last:addDaysKey(dateKey(new Date()), -4) })`);
  const cid = state.tlOpen; ok('ring: a list rings from the day of its turn', al().map(hour).filter(x => x.endsWith('23:59')).sort()[0] === g('addDaysKey')(today, 3) + ' 23:59'); g(`tlDeleteTool('${cid}')`);
  g(`editTool('${eid}'); tlTickQuiet('${am.id}'); saveToolBuild()`); ok('ticks: one can be quiet', g(`toolRow(tlTool('${eid}')).remind_ticks.length`) === 1);
  g(`editTool('${eid}'); tlTickMany(false); saveToolBuild()`); ok('ticks: back to one, back to one hour', !!g(`toolRow(tlTool('${eid}'))`).remind_at === !!g(`tlTool('${eid}').cfg.remind`) && g(`toolRow(tlTool('${eid}')).remind_ticks`) === null);
  g(`tlTick('${eid}', '${am.id}'); tlTool('${eid}').cfg.span.from = addDaysKey(dateKey(new Date()), -27); render()`);
  ok('span: the last day still counts', g(`toolBriefRows().today.some(r => r.text === 'آزمون')`));
  g(`tlTool('${eid}').cfg.span.from = addDaysKey(dateKey(new Date()), -28); render()`);
  ok('span: over — out of the brief, what is written stays', !g(`toolBriefRows().today.some(r => r.text === 'آزمون')`) && document.querySelector('#app main').innerText.includes('تموم شد'));
  g(`tlDeleteTool('${eid}')`);
  // a row someone tampered with: bad ids, days and numbers never reach the page
  const bad = `x');window.__xss=1;('`, tag = '<img src=y onerror=window.__xss=1>';
  state.tools.push(g('toolFromRow')({ id:'tl-bad', name:tag, config:JSON.stringify({ mode:tag, color:tag, icon:tag, remind:tag, cycle:{ days:tag }, views:['list', 'board', 'constructor'],
    fields:[{ id:bad, type:'text', label:'a' }, { id:'r', type:'rate', label:tag }, { id:'h', type:'time', label:tag }, { id:'c', type:'choice', label:'c', options:[{ id:bad, label:'o' }, { id:'k', label:tag, color:tag }] }] }) }));
  state.toolEntries.push(g('toolEntryFromRow')({ id:'te-bad', tool_id:'tl-bad', created_at:new Date().toISOString(), data:JSON.stringify({ v:{ r:tag, h:tag, c:'k', [bad]:1 }, day:tag, every:tag, last:tag, past:[tag] }) }));
  g(`openTool('tl-bad'); tlSetUi('tl-bad', { view:'board' }); openToolEntry('tl-bad', 'te-bad')`);
  await wait(200); const form = document.querySelector('#app').innerHTML; g(`closeToolEntry(); editTool('tl-bad')`);
  await wait(200); const both = form + document.querySelector('#app').innerHTML;
  ok('a tampered row runs nothing', !window.__xss && !both.includes('__xss=1;(') && !document.querySelector('#app img[src=y]'));
  return out;
}
