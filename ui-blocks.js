/* ---------- مدار UI: زمان‌بندی بلوکی (docs/site.md) ----------
   A second way to look at «امروز» (a button beside its title; the device remembers it): the day as a planner's page —
   hours down the margin, a box drawn for each piece of the day. A block holds tasks, or just a name (استراحت).
     draw    tap an empty hour, or hold and drag (a mouse just drags); a waiting task's «+» finds its own place
     move    hold a block and drag it; the grip under it changes its length. What it runs into slides later (tbSettle)
     replan  a block whose time passed with a task still open: «از الان بچین» puts it in the free room ahead and leaves
             its first place on the page, crossed out (`carried`), the way a paper planner is redrawn
   Rows: time_blocks (sql/time_blocks.sql). Minutes from midnight; only the name is text, and it is sealed (vault.js).
   Whether something is done is the task's own tick, never the block's. */
const TB_ON_KEY = 'medar-today-blocks';
const TB_SNAP = 15, TB_DAY = 1440, TB_LEN = 60, TB_GAP = 15;
const TB_HOLD = 350, TB_SLOP = 8;
const tbHour = () => isDesk() ? 88 : 96; // px an hour: two tasks fit in half of one
let timeBlocksReady = false;

/* ---------- rows ---------- */
const tbFromRow = r => ({ id:r.id, day:r.day, start:r.start_min, end:r.end_min, title:r.title || '', taskIds:r.task_ids || [], carried:!!r.carried });
const tbToRow = b => ({ id:b.id, day:b.day, start_min:b.start, end_min:b.end, title:b.title, task_ids:b.taskIds, carried:b.carried });
const loadTimeBlockRows = () => Promise.resolve(selectAllRows(() => sb.from('time_blocks').select('*').order('day', { ascending:false }).order('id'))).catch(error => ({ data:null, error }));
function applyTimeBlockRows({ data, error }){
  if(error){ console.error('load time_blocks failed', error); if(!state.timeBlocks) state.timeBlocks = []; return; }
  state.timeBlocks = data.map(tbFromRow);
  timeBlocksReady = true;
}
const tbSending = new Map(); // id -> writes on their way: an echo of an older one mustn't undo a newer
function registerTimeBlocksSync(channel){
  const put = row => {
    if(tbSending.get(row.id)) return;
    state.timeBlocks = state.timeBlocks.filter(b => b.id !== row.id).concat(tbFromRow(row));
    render();
  };
  registerRealtimeSync(channel, 'time_blocks', {
    onInsert: put, onUpdate: put,
    onDelete(old){ if(tbSending.get(old.id)) return; state.timeBlocks = state.timeBlocks.filter(b => b.id !== old.id); render(); },
  });
}
/* every change goes through here: `next` = blocks to add or replace, `gone` = ids to take away.
   With a message it can be taken back; `undoMore` undoes what went along with it (a task's date) */
let tbQueue = Promise.resolve();
function tbSave(next, gone = [], message, undoMore){
  const ids = new Set([...next.map(b => b.id), ...gone]);
  const before = state.timeBlocks.filter(b => ids.has(b.id));
  state.timeBlocks = state.timeBlocks.filter(b => !ids.has(b.id)).concat(next);
  const send = async (id, run) => {
    tbSending.set(id, (tbSending.get(id) || 0) + 1);
    tbQueue = tbQueue.then(async () => {
      try{ const { error } = await run(); if(error) writeFailed('time_blocks', error); }
      catch(e){ writeFailed('time_blocks', e); }
      finally{ tbSending.set(id, tbSending.get(id) - 1); }
    });
  };
  next.forEach(b => {
    const old = before.find(x => x.id === b.id), row = tbToRow(b);
    if(!old) return send(b.id, () => sb.from('time_blocks').insert(row));
    const was = tbToRow(old), diff = {};
    Object.keys(row).forEach(k => { if(JSON.stringify(row[k]) !== JSON.stringify(was[k])) diff[k] = row[k]; });
    if(Object.keys(diff).length) send(b.id, () => sb.from('time_blocks').update(diff).eq('id', b.id));
  });
  before.filter(b => gone.includes(b.id)).forEach(b => send(b.id, () => sb.from('time_blocks').delete().eq('id', b.id)));
  if(!message) return render();
  showUndoToast(message, () => {
    if(undoMore) undoMore();
    tbSave(before, [...ids].filter(id => !before.some(b => b.id === id)));
  });
}

/* ---------- the day ---------- */
const tbOn = () => { if(state.tbOn === undefined){ try{ state.tbOn = localStorage.getItem(TB_ON_KEY) === '1'; }catch(_e){ state.tbOn = false; } } return state.tbOn; };
function tbToggle(){
  state.tbOn = !tbOn();
  state.tbDay = ''; state.tbFrom = null;
  try{ localStorage.setItem(TB_ON_KEY, state.tbOn ? '1' : ''); }catch(_e){}
  resetScrollOnRender = true;
  render();
}
const tbToday = () => dateKey(state.today);
const tbTomorrow = () => { const d = new Date(state.today); d.setDate(d.getDate() + 1); return dateKey(d); };
const tbDay = () => state.tbDay === tbTomorrow() ? state.tbDay : tbToday(); // a «فردا» left open past midnight is today
const tbNow = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const tbUp = m => Math.ceil(m / TB_SNAP) * TB_SNAP;
const tbFloorH = m => Math.floor(m / 60) * 60;
const tbClock = m => fd(`${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, '0')}`);
const tbLenText = m => m > 60 && m % 60 ? `${fd(Math.floor(m / 60))} ساعت و ${fd(m % 60)}` : formatDuration(m);
const tbSpan = (a, b) => `${tbClock(a)} تا ${tbClock(b)}`;
const tbSpanHtml = (a, b) => `<b>${tbClock(a)}</b> تا <b>${tbClock(b)}</b>`;
const tbLenOf = t => Math.min(240, Math.max(TB_SNAP, tbUp(t.durationMin || TB_LEN)));
function tbSetDay(day){ state.tbDay = day === 'tomorrow' ? tbTomorrow() : ''; state.tbFrom = null; render(); }

/* a task belongs to a block only while it belongs to that day: moved to Friday, it leaves today's page by itself */
const tbTasksOf = b => b.taskIds.map(id => state.tasks.find(t => t.id === id)).filter(t => t && (t.date === b.day || (t.done && t.completedAt && dateKey(new Date(t.completedAt)) === b.day)));
/* what is on the page, in order: a block whose tasks all left and that has no name isn't */
function tbBlocks(day){
  return state.timeBlocks.filter(b => b.day === day).map(b => {
    const tasks = tbTasksOf(b);
    return { ...b, tasks, open:tasks.some(t => !t.done), done:tasks.length > 0 && tasks.every(t => t.done) };
  }).filter(b => b.title || b.tasks.length).sort((a, b) => a.start - b.start || a.end - b.end);
}
const tbName = b => b.title || (b.tasks.length === 1 ? b.tasks[0].title : `${fd(b.tasks.length)} کار`);
const tbRank = (a, b) => (a.priority ? PRIORITY_RANK[a.priority] : 3) - (b.priority ? PRIORITY_RANK[b.priority] : 3);
/* the day's open tasks with no block yet, then (today) the older ones still open; a weekly task's old turn rolls on by itself */
function tbWaiting(day, blocks = tbBlocks(day)){
  const placed = new Set(blocks.filter(b => !b.carried).flatMap(b => b.taskIds));
  const free = state.tasks.filter(t => !t.done && !placed.has(t.id));
  return {
    own: free.filter(t => t.date === day).sort(tbRank),
    old: day === tbToday() ? overduePool().filter(t => !placed.has(t.id)).sort((a, b) => b.date.localeCompare(a.date)) : [],
  };
}
/* today's blocks that ended with a task still open; ones already planned again (`carried`) are settled */
const tbSlipped = blocks => blocks.filter(b => b.open && !b.carried && b.day === tbToday() && b.end <= tbNow());

/* where everything lands when `m` takes its place: a block it runs into slides later, and so does the next one,
   only as far as needed. Dropped on the lower half of a block, it goes after that one; moved (`was` = its old place) onto
   the very next one, the two trade places. null = the day has no room */
function tbSettle(blocks, m){
  const others = blocks.filter(b => b.id !== m.id && !b.carried).sort((a, b) => a.start - b.start);
  const len = m.end - m.start, over = m.fixed ? null : others.find(b => b.start <= m.start && b.end > m.start);
  let start = m.start, swap = null;
  const was = m.was, room = over && was ? was[0] + over.end - over.start : 0;
  if(over && was && over.start >= was[1] && over.start - was[1] <= 30 && !others.some(b => b !== over && b.start < room && b.end > was[0])){
    swap = over; // dropped on the very next one: they trade places
    start = Math.max(start, room);
  } else if(over && m.start >= (over.start + over.end) / 2) start = over.end;
  const out = new Map([[m.id, [start, start + len]]]);
  if(swap) out.set(swap.id, [was[0], room]);
  let edge = start + len;
  if(edge > TB_DAY) return null;
  for(const b of others){
    if(b === swap || b.end <= start || (b !== over && b.start < start) || (b === over && start >= over.end)) continue;
    if(b.start >= edge) break;
    out.set(b.id, [edge, edge + b.end - b.start]);
    edge += b.end - b.start;
    if(edge > TB_DAY) return null;
  }
  return out;
}
/* the first free room of `len` minutes from `from` on: with a breath on both sides if the day has one, else without */
function tbRoom(blocks, len, from){
  const busy = blocks.filter(b => !b.carried).sort((a, b) => a.start - b.start);
  for(const gap of [TB_GAP, 0]){
    let at = from;
    for(const b of busy){
      if(b.end + gap <= at) continue;
      if(at + len + gap <= b.start) break;
      at = Math.max(at, tbUp(b.end + gap));
    }
    if(at + len <= TB_DAY) return at;
  }
  return null;
}
const tbStartFrom = day => day === tbToday() ? tbUp(tbNow()) : 9 * 60;

/* tasks from older days come to the day they were given a place in; returns what takes that back */
function tbBringTasks(ids, day){
  const moved = state.tasks.filter(t => ids.includes(t.id) && !t.done && t.date !== day).map(t => ({ t, from:t.date }));
  moved.forEach(({ t, from }) => { t.date = day; saveTaskDate(t.id, from, day); });
  return () => moved.forEach(({ t, from }) => { t.date = from; saveTaskDate(t.id, day, from); });
}
function tbPlace(taskId, at){
  const day = tbDay(), blocks = tbBlocks(day), t = state.tasks.find(x => x.id === taskId);
  if(!t) return;
  const len = tbLenOf(t), start = at != null ? at : tbRoom(blocks, len, tbStartFrom(day));
  const b = { id:uid(), day, start, end:start + len, title:'', taskIds:[t.id], carried:false };
  const pos = start == null ? null : tbSettle(blocks, b);
  if(!pos) return tbNoRoom();
  const back = tbBringTasks([t.id], day);
  tbSave(tbMoved(blocks, pos, b), [], `«${t.title}» رفت برای ${tbClock(pos.get(b.id)[0])}`, back);
}
const tbNoRoom = () => showInfoToast('تا آخر شب جا نمی‌شه — یه بلوک رو کوتاه یا پاک کن.', { icon:'circle-exclamation', tone:'warn' });
// settled places → the rows that change (`extra`: a block that isn't on the page yet)
function tbMoved(blocks, pos, extra){
  return [...pos].map(([id, [start, end]]) => {
    const b = extra && extra.id === id ? extra : state.timeBlocks.find(x => x.id === id);
    return { ...b, start, end };
  });
}
function tbReplan(){
  const day = tbToday();
  let blocks = tbBlocks(day), left = 0, put = 0;
  const next = [], slipped = tbSlipped(blocks);
  slipped.forEach(b => {
    next.push({ ...state.timeBlocks.find(x => x.id === b.id), carried:true });
    const again = blocks.filter(x => !x.carried && x.start >= tbNow()).flatMap(x => x.taskIds);
    const taskIds = b.tasks.filter(t => !t.done && !again.includes(t.id)).map(t => t.id);
    if(!taskIds.length) return;
    const len = b.end - b.start, start = tbRoom(blocks, len, tbUp(tbNow()));
    if(start == null){ left++; return; }
    const nb = { id:uid(), day, start, end:start + len, title:b.title, taskIds, carried:false };
    next.push(nb); blocks = blocks.concat({ ...nb, tasks:[] }); put++;
  });
  tbSave(next, [], left ? `${put ? `${fd(put)} بلوک از نو چیده شد؛ ` : ''}${fd(left)} تا جا نشد و برگشت بالا` : 'بقیهٔ روز از نو چیده شد');
}
/* an empty day can start from the last planned day's named blocks (ناهار، ورزش…); its tasks stay where they are */
function tbHabits(day){
  const last = state.timeBlocks.filter(b => b.day < day && b.title && !b.taskIds.length && !b.carried).reduce((d, b) => b.day > d ? b.day : d, '');
  return last ? state.timeBlocks.filter(b => b.day === last && b.title && !b.taskIds.length && !b.carried && (day !== tbToday() || b.start >= tbNow())) : [];
}
function tbCopyHabits(){
  const day = tbDay();
  tbSave(tbHabits(day).map(b => ({ ...b, id:uid(), day })), [], 'بلوک‌های ثابت چیده شدن');
}
// how long its blocks were: «چقدر طول کشید؟» starts from it (index.html askTaskMinutes)
const tbMinutesOf = t => !tbOn() ? null : (state.timeBlocks || []).filter(b => b.day === tbToday() && b.taskIds.length === 1 && b.taskIds[0] === t.id && !b.carried).reduce((n, b) => n + b.end - b.start, 0) || null;

/* ---------- the window: a new block, or one that was tapped ---------- */
// the offer of the change before it would lie over the window
const tbNoToast = () => { state.undoToast = null; state.infoToast = null; };
function tbOpen(id){
  const b = tbBlocks(tbDay()).find(x => x.id === id);
  if(!b) return;
  state.tbEdit = { id, day:b.day, start:b.start, len:b.end - b.start, title:b.title, taskIds:b.tasks.map(t => t.id), sized:true, asTask:false };
  tbNoToast(); render();
}
function tbNew(start, end){
  state.tbEdit = { id:null, day:tbDay(), start, len:(end || start + TB_LEN) - start, title:'', taskIds:[], sized:!!end, asTask:false };
  tbNoToast(); render();
  if(isDesk()){ const el = document.getElementById('tb-title'); if(el) el.focus(); } // a phone's keyboard would cover the tasks
}
function tbClose(){ state.tbEdit = null; state.timeDlg = null; render(); }
function tbStep(d){
  const e = state.tbEdit;
  e.len = Math.max(TB_SNAP, Math.min(TB_DAY - e.start, e.len + d * TB_SNAP)); e.sized = true;
  render();
}
function tbPickTask(id){
  const e = state.tbEdit, has = e.taskIds.includes(id), t = state.tasks.find(x => x.id === id);
  e.taskIds = has ? e.taskIds.filter(x => x !== id) : [...e.taskIds, id];
  if(!e.sized) e.len = Math.min(TB_DAY - e.start, e.taskIds.reduce((n, x) => n + tbLenOf(state.tasks.find(y => y.id === x) || t), 0) || TB_LEN);
  render();
}
function tbPickName(name){ const e = state.tbEdit; e.title = e.title === name ? '' : name; render(); }
TIME_FIELDS.tbStart = ['شروع بلوک', () => { const e = state.tbEdit; return e ? `${String(Math.floor(e.start / 60)).padStart(2, '0')}:${String(e.start % 60).padStart(2, '0')}` : ''; },
  v => { const e = state.tbEdit; if(!e) return; const [h, m] = v.split(':').map(Number); e.start = Math.min(h * 60 + m, TB_DAY - TB_SNAP); e.len = Math.min(e.len, TB_DAY - e.start); }];
function tbDone(){
  const e = state.tbEdit, title = (e.title || '').trim();
  if(!title && !e.taskIds.length) return;
  const blocks = tbBlocks(e.day), old = state.timeBlocks.find(b => b.id === e.id);
  const b = { id:e.id || uid(), day:e.day, start:e.start, end:e.start + e.len, title, taskIds:e.taskIds, carried:old ? old.carried : false };
  const pos = b.carried ? new Map([[b.id, [b.start, b.end]]]) : tbSettle(blocks, b);
  if(!pos) return tbNoRoom();
  if(e.asTask && !e.taskIds.length){
    const t = { id:uid(), title, notes:'', done:false, completedAt:null, tagIds:[], priority:null, subtasks:[], date:e.day, durationMin:e.len, actualMin:null, recurringTemplateId:null, ...taskReminderFromRow({}) };
    state.tasks.unshift(taggerTag(t));
    persist(sb.from('tasks').insert({ id:t.id, title, date:t.date, duration_min:t.durationMin, done:false, tags_auto:true })).then(ok => ok && taggerStore(t));
    b.title = ''; b.taskIds = [t.id];
  }
  tbBringTasks(b.taskIds, e.day);
  state.tbEdit = null;
  tbSave(tbMoved(blocks, pos, b));
}
function tbDelete(){
  const e = state.tbEdit;
  state.tbEdit = null;
  tbSave([], [e.id], 'بلوک پاک شد');
}
function tbTaskEditor(){ const id = state.tbEdit.taskIds[0]; state.tbEdit = null; openTaskEditorEdit(id); }

function tbWindow(){
  const e = state.tbEdit;
  if(!e || tasksLocked()) return '';
  const w = tbWaiting(e.day), chosen = e.taskIds.map(id => state.tasks.find(t => t.id === id)).filter(Boolean);
  const all = [...chosen, ...[...w.own, ...w.old].filter(t => !e.taskIds.includes(t.id))];
  const shown = e.all ? all : all.slice(0, Math.max(6, chosen.length));
  // on offer: only names the user wrote themself, the latest first
  const names = [...new Set(state.timeBlocks.filter(b => b.title && !b.taskIds.length).sort((a, b) => b.day.localeCompare(a.day)).slice(0, 40).map(b => b.title))].slice(0, 6);
  const ok = (e.title || '').trim() || e.taskIds.length;
  const step = (d, icon, label) => `<button type="button" onclick="tbStep(${d})" aria-label="${label}" class="tb-step">${fa(icon, 'text-xs')}</button>`;
  return `<div class="tl-fit tb-win">${renderDialog({ title: e.id ? 'بلوک' : 'بلوک تازه', onClose:'tbClose()', body:`
    <div class="tb-when">
      <button type="button" onclick="openTimeDlg('tbStart')" aria-label="شروع بلوک" class="tb-at"><span class="tb-time">${tbSpanHtml(e.start, e.start + e.len)}</span></button>
      <div class="tb-len">${step(-1, 'minus', 'کوتاه‌تر')}<b>${tbLenText(e.len)}</b>${step(1, 'plus', 'بلندتر')}</div>
    </div>
    ${all.length ? `<div class="te-row">
      ${shown.map(t => `<button type="button" onclick="tbPickTask('${t.id}')" aria-pressed="${e.taskIds.includes(t.id)}" class="te-chip tb-chip ${e.taskIds.includes(t.id) ? 'is-on' : ''}">${e.taskIds.includes(t.id) ? fa('check') : t.date < e.day && !t.done ? fa('clock', 'tb-old') : ''}<span dir="auto">${esc(t.title)}</span></button>`).join('')}
      ${all.length > shown.length ? `<button type="button" onclick="state.tbEdit.all = true; render()" class="te-chip tb-more">${fd(all.length - shown.length)} کار دیگه</button>` : ''}
    </div>` : ''}
    <div class="space-y-3">
      <input type="text" id="tb-title" data-preserve dir="auto" value="${ea(e.title)}" placeholder="${e.taskIds.length ? 'اسم بلوک (اختیاری)' : all.length ? 'یا خودت بنویس…' : 'چی کار می‌کنی؟'}" aria-label="اسم بلوک" class="te-in"
        oninput="const was = !!state.tbEdit.title.trim(); state.tbEdit.title = this.value; if(was !== !!this.value.trim()) render()" onkeydown="if(event.key === 'Enter' && !event.isComposing){ event.preventDefault(); tbDone(); }">
      ${!e.taskIds.length ? (e.title.trim() && (e.id || !names.includes(e.title.trim()))
        ? `<button type="button" role="checkbox" aria-checked="${e.asTask}" onclick="state.tbEdit.asTask = !state.tbEdit.asTask; render()" class="tb-astask"><i class="tb-box ${e.asTask ? 'is-on' : ''}">${e.asTask ? fa('check') : ''}</i>یه کار تیک‌دار باشه</button>`
        : !names.length ? '' : `<div class="te-row">${names.map(n => `<button type="button" onclick="tbPickName('${ea(n.replace(/\\/g, '\\\\').replace(/'/g, "\\'"))}')" class="te-chip ${e.title.trim() === n ? 'is-on' : ''}" dir="auto">${esc(n)}</button>`).join('')}</div>`) : ''}
    </div>`,
    footer: dlgPrimary('ثبت', 'tbDone()', ok ? '' : 'disabled')
      + (e.id && e.taskIds.length === 1 ? dlgSecondary('ویرایش کار', 'tbTaskEditor()') : '')
      + (e.id ? `<button type="button" onclick="tbDelete()" aria-label="پاک کردن بلوک" class="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl text-slate-500 hover:text-rose-400">${fa('trash', 'text-sm')}</button>` : ''),
  })}</div>`;
}
const tbOverlays = () => state.tbEdit ? tbWindow() + (state.timeDlg && state.timeDlg.key === 'tbStart' ? timeDialog() : '') : '';

/* ---------- the page ---------- */
/* the page starts a little before now, so the day ahead is what's on screen; «قبل‌تر» unrolls the rest */
function tbRange(day, blocks){
  const today = day === tbToday(), now = tbNow();
  let from = today ? tbFloorH(Math.max(0, now - TB_SNAP)) : 7 * 60;
  if(state.tbFrom != null) from = Math.min(from, state.tbFrom);
  for(let again = true; again;){ // a block is never cut by the top edge
    again = false;
    blocks.forEach(b => { if(b.start < from && (b.end > from || !today)){ from = tbFloorH(b.start); again = true; } });
  }
  return from;
}
function tbEarlier(){
  const day = tbDay(), blocks = tbBlocks(day), from = tbRange(day, blocks);
  const hidden = blocks.filter(b => b.end <= from);
  state.tbFrom = hidden.length ? tbFloorH(hidden[0].start) : Math.max(0, from - 180);
  render();
}
const tbTint = b => { const tag = b.tasks.flatMap(t => t.tagIds).map(tagById).find(Boolean); return tag && /^#[0-9a-f]{6}$/i.test(tag.color) ? tag.color : ''; };
function tbTick(t){
  return `<button type="button" onclick="toggleTaskDone('${t.id}', event)" aria-label="${t.done ? 'برگرداندن' : 'انجام شد'}: ${ea(t.title)}" class="tb-tick ${t.done ? 'is-on' : ''}"><i>${t.done ? fa('check') : ''}</i></button>`;
}
/* What a block shows: its own name if it has one, then every task in it. The words are as large as the height allows (three sizes);
   too many for one column, they go side by side, and only past that is the rest a number. On a phone the hours take their own
   line under the names when there is room, so a name gets the full width. */
const TB_ROW = [17, 20, 27], TB_TIME_ROW = 20;
function tbFit(b, tall, low){
  const all = b.title ? [b, ...b.tasks] : b.tasks, n = all.length, desk = isDesk();
  const room = tall - (low ? 7 : 16), below = !desk && room >= n * TB_ROW[0] + TB_TIME_ROW, h = below ? room - TB_TIME_ROW : room;
  const tier = TB_ROW.findLastIndex(r => n * r <= h);
  if(tier >= 0) return { rows:all, more:0, cols:1, tier:tier + 1, below, two:tier === 2 && h / n >= 46 };
  const lines = Math.max(1, Math.floor(h / TB_ROW[0])), cols = Math.min(desk ? 3 : 2, Math.ceil(n / lines)), fits = n <= lines * cols;
  const rows = fits ? all : all.slice(0, Math.max(1, lines * cols - 1));
  return { rows, more:n - rows.length, cols, tier:1, below, two:false };
}
function tbBlockHtml(b, i, blocks, from, now){
  const h = tbHour() / 60, len = b.end - b.start, tall = len * h;
  const live = now != null && !b.carried && b.start <= now && b.end > now, past = now != null && b.end <= now;
  const lane = !b.carried && blocks.slice(0, i).some(x => !x.carried && x.end > b.start); // two devices at once: side by side, never hidden
  const low = tall < 70, { rows, more, cols, tier, below, two } = tbFit(b, tall, low);
  const left = live && (below || (isDesk() && !low)) ? `<em class="tb-left">${formatDuration(b.end - now)} مونده</em>` : '';
  const tint = tbTint(b);
  return `
    <div data-tb="${b.id}" role="button" tabindex="0" aria-label="${ea(b.title || b.tasks.map(t => t.title).join('، '))}، ${tbSpan(b.start, b.end)}" onkeydown="if(event.target === this && event.key === 'Enter') tbOpen('${b.id}')"
      class="tb-block tb-r${tier} ${low ? 'tb-low' : ''} ${tall < 34 ? 'tb-s' : ''} ${below ? 'tb-below' : ''} ${two ? 'tb-two' : ''} ${b.tasks.length ? '' : 'tb-free'} ${live ? 'tb-live' : ''} ${b.done ? 'tb-done' : ''} ${b.carried ? 'tb-carried' : ''} ${past && !b.open && !b.carried ? 'tb-past' : ''} ${lane ? 'tb-lane' : ''}"
      style="top:${(b.start - from) * h}px;height:${tall}px;${tint ? `--tb:${tint};` : ''}${live ? `--gone:${((now - b.start) / len * 100).toFixed(1)}%` : ''}">
      <div class="tb-in">
        <div class="tb-items" style="--cols:${cols}">${rows.map(t => t === b ? `<div class="tb-it"><span class="tb-name" dir="auto">${esc(tbName(b))}</span></div>`
          : `<div class="tb-it ${t.done ? 'tb-off' : ''}">${b.carried ? '' : tbTick(t)}<span class="tb-name" dir="auto">${esc(t.title)}</span></div>`).join('')}${more ? `<em class="tb-more-n">و ${fd(more)} کار دیگه</em>` : ''}</div>
        <div class="tb-side-t"><span class="tb-time">${tbSpanHtml(b.start, b.end)}</span>${left}</div>
      </div>
      ${b.carried ? '' : '<span class="tb-grip" data-grip></span>'}
    </div>`;
}
// the page's title says which day is on screen
const tbTitle = () => tbOn() && !tasksLocked() && tbDay() !== tbToday() ? { word:'فردا', date:new Date(tbDay() + 'T00:00:00') } : { word:'امروز', date:state.today };
const tbPlanned = () => tbBlocks(tbDay()).reduce((n, b) => n + (b.carried ? 0 : b.end - b.start), 0);
// the page's + button: a task for the day on screen
const tbNewTask = () => openTaskEditorNewForDate(tbOn() ? tbDay() : dateKey(new Date()));
function tbPage(mob){
  const day = tbDay(), today = day === tbToday(), blocks = tbBlocks(day), from = tbRange(day, blocks), h = tbHour() / 60;
  const now = today ? tbNow() : null, slipped = tbSlipped(blocks), hidden = blocks.filter(b => b.end <= from).length;
  const hours = []; for(let m = from; m <= TB_DAY; m += 60) hours.push(m);
  const habits = blocks.length ? [] : tbHabits(day);
  const seg = (on, key, label) => `<button type="button" onclick="tbSetDay('${key}')" aria-pressed="${on}" class="${on ? 'is-on' : ''}">${label}</button>`;
  return `
    <section id="today-tasks">
      <div class="flex items-center justify-between ${mob ? 'mb-3' : 'mb-4'}">
        <div class="tb-seg">${seg(today, 'today', 'امروز')}${seg(!today, 'tomorrow', 'فردا')}</div>
        ${tbToggleBtn(mob)}
      </div>
      ${mob ? tbWaitingRow(day, blocks) : ''}
      ${slipped.length ? tbSlippedCard(slipped) : ''}
      <div class="tb-page bg-slate-900 border border-slate-800 rounded-2xl">
        ${from > 0 ? `<button type="button" onclick="tbEarlier()" class="tb-earlier">${fa('chevron-up')} ${hidden ? `${fd(hidden)} بلوک قبل‌تر` : 'قبل‌تر'}</button>` : ''}
        <div class="tb-grid" data-from="${from}" style="height:${(TB_DAY - from) * h}px;--tb-h:${tbHour()}px" onclick="tbClick(event)" onpointerdown="tbDown(event)"
          ontouchmove="tbTouchMove(event)" ontouchend="tbTouchEnd(event)" ontouchcancel="tbTouchEnd(event)" oncontextmenu="if(event.pointerType === 'touch' || tbDrag) event.preventDefault()">
          ${hours.map(m => `<span class="tb-hour" style="top:${(m - from) * h}px">${m < TB_DAY && !(now != null && Math.abs(m - now) < 14) ? `<b>${fd(m / 60)}</b>` : ''}</span>`).join('')}
          ${blocks.map((b, i) => b.end > from ? tbBlockHtml(b, i, blocks, from, now) : '').join('')}
          ${now != null ? `<div class="tb-now" style="top:${(now - from) * h}px"><b>${tbClock(now)}</b></div>` : ''}
          ${blocks.length ? '' : `<div class="tb-empty" style="top:${(tbUp(Math.max(from, now || 0) + 30) - from) * h + 12}px"><p>${mob ? 'روی هر ساعت بزن تا بلوک بسازی' : 'روی ساعت‌ها بکش تا بلوک بسازی'}</p>${habits.length ? `<button type="button" onclick="tbCopyHabits()" class="te-chip">${fa('rotate')}${habits.slice(0, 3).map(b => esc(b.title)).join('، ')}${habits.length > 3 ? ' و…' : ''}</button>` : ''}</div>`}
        </div>
      </div>
    </section>`;
}
const tbToggleBtn = mob => `<button type="button" onclick="tbToggle()" aria-pressed="${tbOn()}" title="زمان‌بندی بلوکی" aria-label="زمان‌بندی بلوکی" class="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[10px] font-black transition-colors ${tbOn() ? 'bg-indigo-500/10 border-indigo-500/20 text-indigo-400' : 'bg-slate-900 border-slate-800 text-slate-500 hover:text-white'}">${fa('table-cells-large', mob ? 'text-[10px]' : 'text-xs')}<span>بلوکی</span></button>`;
function tbSlippedCard(list){
  const tasks = [...new Map(list.flatMap(b => b.tasks.filter(t => !t.done)).map(t => [t.id, t])).values()];
  return `
    <div class="tb-slip bg-slate-900 border border-slate-800 rounded-2xl">
      ${tasks.slice(0, 3).map(t => `<div class="tb-slip-row">${tbTick(t)}<span dir="auto">${esc(t.title)}</span></div>`).join('')}
      <div class="tb-slip-end"><span>${tasks.length > 3 ? `و ${fd(tasks.length - 3)} کار دیگه، ` : ''}وقتش گذشت و هنوز بازه</span><button type="button" onclick="tbReplan()" class="te-chip">${fa('rotate')}از الان بچین</button></div>
    </div>`;
}
const tbLate = t => t.date < tbToday();
const tbChip = t => `<button type="button" onclick="tbPlace('${t.id}')" aria-label="جا دادن: ${ea(t.title)}" class="tb-wait ${tbLate(t) ? 'is-old' : ''}">${fa('plus')}<span dir="auto">${esc(t.title)}</span><em>${fd(tbLenOf(t))}′</em></button>`;
// phone: the tasks still without a place, one row that slides; a tap puts one in the first free room
function tbWaitingRow(day, blocks){
  const { own, old } = tbWaiting(day, blocks);
  if(!own.length && !old.length) return '';
  return `<div class="tb-row" data-scroll="tb-wait">${own.map(tbChip).join('')}${old.length ? (state.todayOverdueOpen ? old.map(tbChip).join('') : '') + `<button type="button" onclick="state.todayOverdueOpen = !state.todayOverdueOpen; render()" aria-expanded="${!!state.todayOverdueOpen}" class="tb-wait is-old">${state.todayOverdueOpen ? 'بستن' : `عقب‌افتاده ${fd(old.length)}`}</button>` : ''}</div>`;
}
// desktop: the same tasks beside the page; a click finds the room, a drag chooses it
function tbWaitingCard(){
  const day = tbDay(), { own, old } = tbWaiting(day);
  const row = t => `<div class="tb-side ${tbLate(t) ? 'is-old' : ''}" onpointerdown="tbDown(event, '${t.id}')" onclick="if(!tbSkipClick()) tbPlace('${t.id}')" role="button" tabindex="0" onkeydown="if(event.key === 'Enter') tbPlace('${t.id}')" aria-label="جا دادن: ${ea(t.title)}">${fa('grip-vertical')}<span dir="auto">${esc(t.title)}</span><em>${formatDuration(tbLenOf(t))}</em></div>`;
  return `
    <div class="bg-slate-950 border border-slate-800 rounded-3xl p-6">
      <h4 class="text-xs font-black text-white mb-4">کارهای بی‌بلوک</h4>
      ${own.length ? `<div class="space-y-2">${own.map(row).join('')}</div>` : `<p class="text-xs font-bold text-slate-500">${state.tasks.some(t => t.date === day) ? 'همه جا گرفتن' : 'کاری نیست'}</p>`}
      ${old.length ? `<button type="button" onclick="state.todayOverdueOpen = !state.todayOverdueOpen; render()" aria-expanded="${!!state.todayOverdueOpen}" class="w-full flex items-center gap-2 mt-4 text-xs font-black text-rose-400">عقب‌افتاده <span class="text-[10px] text-slate-500">${fd(old.length)}</span>${fa(state.todayOverdueOpen ? 'chevron-down' : 'chevron-left', 'text-[10px] mr-auto')}</button>
        ${state.todayOverdueOpen ? `<div class="space-y-2 mt-3">${old.map(row).join('')}</div>` : ''}` : ''}
    </div>`;
}

/* ---------- drawing, moving, stretching ----------
   One gesture at a time: `new` (an empty hour), `move`, `size` (the grip), `place` (a waiting task from the side).
   A mouse starts after a few pixels; a finger has to hold first, or it is scrolling the page (the grip needs no hold).
   Nothing repaints meanwhile (render() waits, ui-shell.js): only the boxes' own places change. */
let tbDrag = null, tbSkipUntil = 0;
const tbDragging = () => !!(tbDrag && tbDrag.up);
const tbSkipClick = () => performance.now() < tbSkipUntil;
function tbClick(e){
  if(tbSkipClick() || e.target.closest('button')) return;
  const el = e.target.closest('[data-tb]');
  if(el) return tbOpen(el.dataset.tb);
  const at = Math.floor(tbAt(e.clientY) / 30) * 30, next = tbBlocks(tbDay()).find(b => !b.carried && b.end > at);
  if(next && next.start <= at) return tbNew(next.end); // the bit of a half hour left under a block
  tbNew(Math.max(0, at), next && next.start < at + TB_LEN ? next.start : 0);
}
const tbGrid = () => document.querySelector('.tb-grid');
// the minute under a height on the screen; measured from the grid's own box, so any zoom is already in it
function tbAt(y){
  const g = tbGrid(), r = g.getBoundingClientRect(), from = +g.dataset.from;
  return from + (y - r.top) / r.height * (TB_DAY - from);
}
function tbDown(e, taskId){
  if(tbDrag || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
  if(e.target.closest('button')) return;
  const touch = e.pointerType === 'touch', el = e.target.closest('[data-tb]');
  if(taskId && touch) return; // a finger scrolls the list; a tap places
  const b = el && tbBlocks(tbDay()).find(x => x.id === el.dataset.tb);
  if(b && b.carried) return;
  const grip = !!e.target.closest('[data-grip]');
  tbDrag = { kind: taskId ? 'place' : b ? (grip ? 'size' : 'move') : 'new', b, taskId, touch, pid:e.pointerId, x0:e.clientX, y0:e.clientY, x:e.clientX, y:e.clientY, up:false,
    off: b ? tbAt(e.clientY) - b.start : 0, timer:0, raf:0 };
  if(touch && !grip) tbDrag.timer = setTimeout(tbLift, TB_HOLD);
  else if(touch) tbLift();
  if(!touch){
    document.addEventListener('pointermove', tbMouseMove);
    document.addEventListener('pointerup', tbMouseUp);
    document.addEventListener('pointercancel', tbMouseUp);
  }
  document.addEventListener('keydown', tbKey, true);
}
function tbMouseMove(e){ if(tbDrag && e.pointerId === tbDrag.pid) tbFollow(e.clientX, e.clientY); }
function tbMouseUp(e){ if(tbDrag && e.pointerId === tbDrag.pid) tbDrop(e.type === 'pointercancel'); }
function tbTouchMove(e){
  if(!tbDrag || !tbDrag.touch) return;
  if(e.touches.length > 1) return tbDrop(true);
  if(tbDrag.up && e.cancelable) e.preventDefault();
  tbFollow(e.touches[0].clientX, e.touches[0].clientY);
}
function tbTouchEnd(e){
  if(!tbDrag || !tbDrag.touch) return;
  if(tbDrag.up && e.cancelable) e.preventDefault();
  tbDrop(e.type === 'touchcancel');
}
// Escape closes the window, the time dialog over it first
document.addEventListener('keydown', e => { if(e.key === 'Escape' && state.tbEdit && !tbDragging() && !e.defaultPrevented) closeTopLayer(); });
function tbKey(e){ if(e.key === 'Escape' && tbDragging()){ e.preventDefault(); e.stopPropagation(); tbDrop(true); } }
function tbFollow(x, y){
  const d = tbDrag;
  d.x = x; d.y = y;
  if(!d.up){
    if(Math.hypot(x - d.x0, y - d.y0) <= (d.touch ? TB_SLOP : 4)) return;
    if(d.touch) return tbStop(); // it was a scroll
    tbLift();
    if(!tbDrag) return;
  }
  tbDraw();
}
function tbLift(){
  const d = tbDrag, g = tbGrid();
  if(!d || !g) return tbStop();
  d.up = true;
  d.blocks = tbBlocks(tbDay());
  if(d.touch){ try{ if(navigator.vibrate) navigator.vibrate(12); }catch(_e){} }
  if(d.b) d.el = g.querySelector(`[data-tb="${d.b.id}"]`);
  else {
    d.t = d.taskId && state.tasks.find(t => t.id === d.taskId);
    d.id = uid();
    d.el = document.createElement('div');
    d.el.className = 'tb-block tb-r3 tb-ghost';
    d.el.innerHTML = `<div class="tb-in"><div class="tb-items"><div class="tb-it"><span class="tb-name" dir="auto">${d.t ? esc(d.t.title) : ''}</span></div></div><div class="tb-side-t"><span class="tb-time"></span></div></div>`;
    g.appendChild(d.el);
    if(d.kind === 'new') d.at = Math.floor(tbAt(d.y0) / TB_SNAP) * TB_SNAP;
  }
  d.el.classList.add('tb-up');
  document.documentElement.classList.add('tb-moving');
  tbDraw();
  d.raf = requestAnimationFrame(tbRoll);
}
// the box as it would be if let go now
function tbTarget(){
  const d = tbDrag, snap = m => Math.round(m / TB_SNAP) * TB_SNAP, at = tbAt(d.y);
  if(d.kind === 'size') return { ...d.b, end:Math.min(TB_DAY, Math.max(d.b.start + TB_SNAP, snap(at))), fixed:true };
  if(d.kind === 'new'){
    const other = Math.max(0, Math.min(TB_DAY, snap(at)));
    return { id:d.id, start:Math.min(d.at, other), end:Math.max(d.at + TB_SNAP, other) };
  }
  const len = d.b ? d.b.end - d.b.start : tbLenOf(d.t);
  if(d.kind === 'place'){
    const r = tbGrid().getBoundingClientRect();
    if(d.x < r.left || d.x > r.right || d.y < r.top || d.y > r.bottom) return null;
  }
  const start = Math.max(0, Math.min(TB_DAY - len, snap(at - (d.b ? d.off : len / 2))));
  return { ...(d.b || { id:d.id }), start, end:start + len, was: d.b && [d.b.start, d.b.end] };
}
function tbDraw(){
  const d = tbDrag, g = tbGrid();
  if(!d || !d.up || !g) return;
  const from = +g.dataset.from, h = tbHour() / 60, m = tbTarget();
  d.el.hidden = !m;
  d.pos = m && tbSettle(d.blocks, m);
  d.el.classList.toggle('tb-bad', !!m && !d.pos);
  const put = (el, a, b) => { el.style.top = (a - from) * h + 'px'; el.style.height = (b - a) * h + 'px'; };
  d.blocks.forEach(b => {
    if(b.id === (m && m.id) || (d.b && b.id === d.b.id)) return;
    const el = g.querySelector(`[data-tb="${b.id}"]`), p = d.pos && d.pos.get(b.id);
    if(el) put(el, ...(p || [b.start, b.end]));
  });
  if(!m) return;
  const [a, b] = (d.pos && d.pos.get(m.id)) || [m.start, m.end];
  put(d.el, a, b);
  const time = d.el.querySelector('.tb-time');
  if(time) time.innerHTML = tbSpanHtml(a, b);
}
// held near the top or bottom edge, the page rolls under it
function tbRoll(){
  const d = tbDrag;
  if(!d || !d.up) return;
  const pane = document.querySelector('[data-scroll="main"]'), box = pane && isDesk() ? pane.getBoundingClientRect() : { top:64, bottom:innerHeight - 84 };
  const v = d.y < box.top + 48 ? d.y - box.top - 48 : d.y > box.bottom - 48 ? d.y - box.bottom + 48 : 0;
  if(v && (d.kind !== 'place' || !d.el.hidden)){ (pane && isDesk() ? pane : window).scrollBy(0, Math.max(-14, Math.min(14, v / 4))); tbDraw(); }
  d.raf = requestAnimationFrame(tbRoll);
}
function tbStop(){
  const d = tbDrag;
  if(!d) return;
  clearTimeout(d.timer);
  cancelAnimationFrame(d.raf);
  document.removeEventListener('pointermove', tbMouseMove);
  document.removeEventListener('pointerup', tbMouseUp);
  document.removeEventListener('pointercancel', tbMouseUp);
  document.removeEventListener('keydown', tbKey, true);
  document.documentElement.classList.remove('tb-moving');
  tbDrag = null;
}
function tbDrop(cancelled){
  const d = tbDrag, m = d.up && !cancelled ? tbTarget() : null, pos = d.pos;
  tbStop();
  if(!d.up) return; // a tap: its click opens or draws
  tbSkipUntil = performance.now() + 400;
  if(!m) return render();
  if(d.kind === 'new'){ d.el.remove(); return tbNew(m.start, m.end); }
  if(!pos){ render(); return tbNoRoom(); }
  if(d.kind === 'place') return tbPlace(d.taskId, m.start);
  const next = tbMoved(d.blocks, pos).filter(b => { const old = d.blocks.find(x => x.id === b.id); return old.start !== b.start || old.end !== b.end; });
  if(!next.length) return render();
  const pushed = next.filter(b => b.id !== d.b.id).length;
  tbSave(next, [], pushed ? `${fd(pushed)} بلوک هم جابه‌جا شد` : '');
}

/* the line of «الان» and what follows from it (a block that ended) move on by themselves */
let tbMinute = -1;
setInterval(() => {
  if(!appStarted || !state.tasks || state.view !== 'today' || !tbOn() || document.hidden || tbDrag || document.querySelector('#app .modal-overlay')) return;
  if(tbNow() !== tbMinute){ tbMinute = tbNow(); render(); }
}, 5000);

/* print: the page as it is */
function tbPrintSheet(){
  const day = tbDay(), blocks = tbBlocks(day).filter(b => !b.carried), { own } = tbWaiting(day, blocks), { wd, jalali } = fmtHeaderDate(new Date(day + 'T00:00:00'));
  const box = t => `<span class="print-checkbox ${t.done ? 'checked' : ''}"></span>`;
  return `
    <div class="print-sheet">
      <h1>زمان‌بندی روز</h1>
      <div class="print-date">${wd} — ${jalali}</div>
      ${blocks.map(b => `
        <div class="print-task"><div class="tb-print-at">${tbSpan(b.start, b.end)}</div><div>
          <div class="print-task-title">${b.tasks.length === 1 && !b.title ? box(b.tasks[0]) + ' ' : ''}${esc(tbName(b))}</div>
          ${b.tasks.length > 1 || (b.title && b.tasks.length) ? `<div class="print-subtasks">${b.tasks.map(t => `<div class="print-subtask">${box(t)} ${esc(t.title)}</div>`).join('')}</div>` : ''}
        </div></div>`).join('')}
      ${own.length ? `<div class="print-date" style="margin-top:20px">بی‌بلوک</div>${own.map(t => `<div class="print-task">${box(t)}<div class="print-task-title">${esc(t.title)}</div></div>`).join('')}` : ''}
    </div>`;
}
