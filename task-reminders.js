/* Task-owned reminders. Instants are stored in UTC; inputs use the device's timezone. */
function taskReminderFromRow(row){
  return { reminderAt:row.reminder_at || null, reminderKind:row.reminder_kind || 'once',
    reminderLeadDays:row.reminder_lead_days || 0, legacyReminderId:row.legacy_reminder_id || null };
}
function newTaskReminderDraft(){
  return { reminderEnabled:false, reminderDate:'', reminderTime:'09:00', reminderKind:'once', reminderLeadDays:0, reminderDaysBefore:0 };
}
function taskReminderDraft(t){
  const at = t.reminderAt ? new Date(t.reminderAt) : null;
  return { ...newTaskReminderDraft(), reminderEnabled:!!at || t.reminderKind === 'always',
    reminderDate:at ? dateKey(at) : '', reminderTime:at ? String(at.getHours()).padStart(2,'0')+':'+String(at.getMinutes()).padStart(2,'0') : '09:00',
    reminderKind:t.reminderKind || 'once', reminderLeadDays:t.reminderLeadDays || 0 };
}
/* «زنگ» in the task editor. The day is kept as a date; «N روز قبل» is read back from the task's own day. */
const BELL_BEFORE = [0, 1, 3, 7];
function editorBellBefore(d){
  return d.date && d.reminderDate ? Math.round((Date.parse(d.date) - Date.parse(d.reminderDate)) / 86400000) : null;
}
function editorBellOn(kind){
  const d = state.taskEditor.draft, today = dateKey(new Date());
  const timed = d.reminderEnabled && d.reminderKind !== 'always' && d.reminderDate;
  d.reminderKind = kind;
  d.reminderEnabled = true;
  if(kind === 'always' || timed) return;
  d.reminderDate = d.date > today ? d.date : today;
  if(!d.recurring.enabled && d.reminderDate === today){
    const h = new Date().getHours() + 1;
    d.reminderTime = h < 24 ? String(h).padStart(2, '0') + ':00' : '23:55';
  } else d.reminderTime = '09:00';
  if(!d.date) d.date = d.reminderDate;
}
function editorSetBell(kind){
  const ed = state.taskEditor, d = ed.draft;
  ed.reminderCalendarOpen = false;
  if(kind === 'off'){ d.reminderEnabled = false; d.reminderKind = 'once'; }
  else editorBellOn(kind === 'once' && d.reminderKind === 'yearly' ? 'yearly' : kind);
  render();
}
function editorSetBellTime(v){ state.taskEditor.draft.reminderTime = v; render(); }
function editorSetBellBefore(n){
  const ed = state.taskEditor, d = ed.draft;
  n = Math.min(30, Math.max(0, parseInt(toEnDigits(String(n)), 10) || 0));
  if(d.recurring.enabled) d.reminderDaysBefore = n;
  else d.reminderDate = addDaysKey(d.date || d.reminderDate, -n);
  ed.reminderCalendarOpen = false;
  render();
}
function taskReminderCalendarToggle(){
  const ed=state.taskEditor;
  ed.reminderCalendarOpen = !ed.reminderCalendarOpen;
  const j=window.jalaali.toJalaali(new Date((ed.draft.reminderDate || dateKey(new Date()))+'T12:00:00'));
  ed.reminderJY=j.jy; ed.reminderJM=j.jm;
  render();
}
function taskReminderCalendarPrev(){ const e=state.taskEditor; if(--e.reminderJM<1){e.reminderJM=12;e.reminderJY--;} render(); }
function taskReminderCalendarNext(){ const e=state.taskEditor; if(++e.reminderJM>12){e.reminderJM=1;e.reminderJY++;} render(); }
function taskReminderCalendarPick(y,m,d){
  const g=window.jalaali.toGregorian(y,m,d), e=state.taskEditor;
  e.draft.reminderDate=dateKey(new Date(g.gy,g.gm-1,g.gd)); e.reminderCalendarOpen=false; render();
}
function taskReminderRow(d){
  if(!d.reminderEnabled) return { reminder_at:null, reminder_kind:'once', reminder_lead_days:0 };
  const weekly=d.recurring.enabled;
  if(!weekly && d.reminderKind === 'always') return {reminder_at:null, reminder_kind:'always', reminder_lead_days:0};
  if(!/^\d{2}:\d{2}$/.test(d.reminderTime || '') || (!weekly && !d.reminderDate)){
    showInfoToast('تاریخ و ساعت یادآوری را انتخاب کن.'); return null;
  }
  const at=weekly ? null : new Date(d.reminderDate+'T'+d.reminderTime+':00');
  if(at && !Number.isFinite(at.getTime())){ showInfoToast('زمان یادآوری معتبر نیست.'); return null; }
  // An existing expired reminder can be edited without forcing the user to reschedule it.
  const original=state.taskEditor.mode==='edit' && state.tasks.find(t=>t.id===state.taskEditor.taskId);
  if(at && at.getTime()<=Date.now() && (!original || original.reminderAt!==at.toISOString())){
    showInfoToast('برای هشدار جدید، زمانی در آینده انتخاب کن.'); return null;
  }
  if(!weekly && d.reminderKind==='yearly' && !d.date){ showInfoToast('برای تکرار سالانه، تاریخ انجام کار را هم انتخاب کن.'); return null; }
  return {reminder_at:at ? at.toISOString() : null, reminder_kind:weekly ? 'once' : d.reminderKind, reminder_lead_days:d.reminderLeadDays || 0};
}
function recurringTaskReminderAt(tpl, day){
  if(!tpl.reminderTime) return null;
  const base=new Date(day+'T12:00:00Z');
  base.setUTCDate(base.getUTCDate()-(tpl.reminderDaysBefore || 0));
  return new Date(base.toISOString().slice(0,10)+'T'+tpl.reminderTime.slice(0,5)+':00+03:00').toISOString();
}
function renderRecurringReminderFields(ed){
  const box='w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-sm font-black text-white focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500/50 focus:outline-none transition-all';
  return `
    ${toggleRow(fa('bell','text-indigo-400 ml-1')+' یادآوری','این کار یادآوری داشته باشد', ed.reminderEnabled, `recurringEditorCapture();state.recurringEditor.reminderEnabled=${!ed.reminderEnabled};render()`)}
    ${ed.reminderEnabled ? `<div class="space-y-4 bg-indigo-600/5 border border-indigo-500/20 p-4 rounded-2xl">
      <div class="grid grid-cols-2 gap-4">
        ${field('ساعت هشدار', `<input type="time" aria-label="ساعت هشدار تکرارشونده" value="${escapeHtml(ed.reminderTime.slice(0,5))}" onchange="state.recurringEditor.reminderTime=this.value" class="${box}">`)}
        ${field('چند روز قبل', `<input type="number" min="0" max="30" aria-label="روزهای قبل از تسک" value="${ed.reminderDaysBefore}" onchange="state.recurringEditor.reminderDaysBefore=Math.min(30,Math.max(0,Number(this.value)||0))" class="${box}">`)}
      </div>
      <p class="text-[10px] text-slate-400 leading-relaxed">در هر نوبت تکرار، به وقت بغداد هشدار داده می‌شود.</p>
    </div>` : ''}`;
}
function taskReminderLabel(t){
  if(t.reminderKind==='always') return 'یادآوری تا انجام کار';
  if(!t.reminderAt) return '';
  const dt=new Date(t.reminderAt);
  return 'یادآوری '+formatDateShort(dateKey(dt))+'، '+toFaDigits(String(dt.getHours()).padStart(2,'0')+':'+String(dt.getMinutes()).padStart(2,'0'))+(t.reminderKind==='yearly'?' · سالانه':'');
}
/* ---------- where a reminder shows ----------
   A reminder is kept in one of two places: on a task (tasks.reminder_at), or on a weekly
   task's template (recurring_templates.reminder_time) — and that one has no task row until
   its own day. تسک‌ها، تقویم and «اعلان و زنگ» all read it through here, so it can't be on one page
   and missing from another. The morning notification has the same rule in
   send-push/reminders-today.ts. Checked by tests/reminders/check.mjs. */
function templateReminderLabel(tpl){
  if(!tpl.reminderTime) return '';
  const time=toFaDigits(tpl.reminderTime.slice(0,5)), before=tpl.reminderDaysBefore || 0;
  return before ? 'یادآوری '+toFaDigits(before)+' روز قبل، '+time : 'یادآوری '+time;
}
// the next turn of each running weekly task that isn't a task yet, soonest first: [{ tpl, date }]
function upcomingTurns(){
  const now=new Date(), today=dateKey(now), out=[], seen=new Set();
  // one that already has an open task is in the list as that task
  state.tasks.forEach(t => { if(t.recurringTemplateId && !t.done && t.date>=today) seen.add(t.recurringTemplateId); });
  for(let i=0; i<8; i++){
    const day=dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate()+i));
    getRecurringPreviewsForDate(day).forEach(tpl => {
      if(seen.has(tpl.id)) return;
      seen.add(tpl.id); out.push({ tpl, date:day });
    });
  }
  return out;
}
// the alarms that ring today, soonest first: [{ at, title }]
function remindersToday(){
  const now=new Date(), today=dateKey(now), out=[];
  state.tasks.forEach(t => {
    if(t.done || !t.reminderAt || t.reminderKind==='always') return;
    if(dateKey(new Date(t.reminderAt))===today) out.push({ at:Date.parse(t.reminderAt), title:t.title });
  });
  (state.recurringTemplates || []).forEach(tpl => {
    if(!tpl.reminderTime) return;
    const day=dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate()+(tpl.reminderDaysBefore || 0)));
    if(getRecurringPreviewsForDate(day).includes(tpl)) out.push({ at:Date.parse(recurringTaskReminderAt(tpl, day)), title:tpl.title });
  });
  return out.sort((a,b) => a.at-b.at);
}
/* What the phone rings for (the Android app's alarm clock, android/…/alarm): every open reminder
   from a few hours back to a week ahead, weekly turns that aren't tasks yet included: [{ title, at }] */
function reminderAlarms(){
  const now=new Date(), from=now.getTime()-6*3600000, until=now.getTime()+8*86400000, out=[];
  const add=(at, title) => { if(at>from && at<=until) out.push({ at, title }); };
  state.tasks.forEach(t => {
    if(t.done || !t.reminderAt || t.reminderKind==='always') return;
    add(Date.parse(t.reminderAt), t.title);
  });
  (state.recurringTemplates || []).forEach(tpl => {
    if(!tpl.reminderTime) return;
    for(let i=0, last=8+(tpl.reminderDaysBefore || 0); i<=last; i++){
      const day=dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate()+i));
      if(getRecurringPreviewsForDate(day).includes(tpl)) add(Date.parse(recurringTaskReminderAt(tpl, day)), tpl.title);
    }
  });
  return out.sort((a,b) => a.at-b.at).slice(0, 200);
}
/* ---------- «هشدار زنجیره» (streak_settings) ----------
   On a day nothing is done yet while the chain is at stake: a notification at warnTime (send-push streakFor,
   every device), the phone's alarm at ringTime and, if the user wants it, a second one at ring2Time. The
   alarms go to the Android app with the others (widget snapshot `alarms`): done something, and the next
   snapshot takes them away — the app looks at the site 10 minutes before an alarm, so one done on another
   device stays quiet too. */
const STREAK_SETTINGS_DEFAULT = { warnTime:'21:00', ringTime:'22:30', ring2:false, ring2Time:'23:30' };
const streakSettings = () => state.streakSettings || STREAK_SETTINGS_DEFAULT;
const streakSettingsFromRow = r => ({ warnTime:r.warn_time, ringTime:r.ring_time, ring2:!!r.ring2, ring2Time:r.ring2_time });
let streakSettingsQueue = Promise.resolve(), streakSettingsPending = 0;
async function saveStreakSettings(patch){
  const before = state.streakSettings;
  const next = { ...streakSettings(), ...patch };
  state.streakSettings = next;
  render();
  const row = { warn_time:next.warnTime, ring_time:next.ringTime, ring2:next.ring2, ring2_time:next.ring2Time, updated_at:new Date().toISOString() };
  streakSettingsPending++;
  const run = streakSettingsQueue.then(() => persist(sb.from('streak_settings').upsert(row, { onConflict:'user_id' }), {
    message:'تنظیمات زنجیره ذخیره نشد — اینترنتت رو چک کن و دوباره امتحان کن.',
    rollback:() => { state.streakSettings = before; },
  }));
  streakSettingsQueue = run.catch(() => {});
  try{ await run; } finally { streakSettingsPending--; }
}
function setStreakTime(key, value){
  if(!/^\d{2}:\d{2}$/.test(value)) return render();
  saveStreakSettings({ [key]:value });
}
// today's chain alarms, while nothing is done yet and there is a chain to lose: [{ at, title }]
function streakAlarms(){
  if(!state.tasks) return [];
  const sk = computeStreak();
  if(!sk.streak || !sk.atRisk) return [];
  const s = streakSettings(), now = new Date();
  const at = hm => { const [h, m] = hm.split(':').map(Number); return new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m).getTime(); };
  const title = `زنجیرهٔ ${fd(sk.streak)} روزه‌ت در خطره — امروز هنوز کاری تموم نکردی`;
  const today = dateKey(now); // «اعلان و زنگ» (notify.js): the switch, the days, «امروز ساکت»
  return [['ring', s.ringTime], ['ring2', s.ring2Time]].filter(([k]) => notifyAllowed(k, today)).map(([, t]) => ({ at:at(t), title }));
}
// Keep an already-open Today page current when an alarm time passes.
let taskReminderVisibleSignature='';
setInterval(()=>{
  if(!appStarted || !state.tasks || state.view!=='today' || document.hidden || document.querySelector('.modal-overlay')) return;
  const signature=state.tasks.filter(t=>!t.done && (t.reminderKind==='always' || (t.reminderAt && Date.parse(t.reminderAt)<=Date.now()))).map(t=>t.id).sort().join(',');
  if(signature!==taskReminderVisibleSignature){taskReminderVisibleSignature=signature;render();}
},30000);
