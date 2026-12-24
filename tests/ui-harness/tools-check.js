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
  // a repeating thing, done here and undone
  const p = g(`tlEntry('te-p0')`), last = p.last;
  g(`tlCycleDone('te-p0')`); ok('cycle: done moves the turn', p.last === today && g(`tlDue(tlTool('tl-plants'), tlEntry('te-p0')).n`) === p.every);
  g('triggerUndo()'); ok('cycle: undo', p.last === last);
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
  for(let i = -1; i < g('TL_STARTS.length'); i++){
    g(`startTool(${i}); state.tlBuild.name = 'آزمایش'; Object.keys(TL_VIEWS).forEach(v => { if(tlPossible(state.tlBuild.cfg)[v]) tlPv(v); }); saveToolBuild()`);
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
  g(`startTool(7); state.tlBuild.name = 'سرور'; tlCfg({ brief:true, remind:'00:00' }); saveToolBuild()`);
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
