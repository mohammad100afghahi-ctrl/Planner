/* ---------- هوشاور › گزارش شبانه ----------
   Every night a small trace of the day, so days don't fade out unnoticed —
   without the record turning into a list of failures (counsellor, 2026-12-07).

   All on the card, one under the other: «حالت امروز از ۰ تا ۱۰ چند بود؟»
   (0–10 in steps of 0.5, required) with «فقط عدد کافیه، ثبت کن» under it →
   «یه کاری که امروز کردم:» (free length, no line breaks; the box grows with the
   text — the user found 120 letters too tight, 2026-12-07 — or «امروز روز صفر بود», which shows a
   fixed sentence instead and records zero_day) → «فردا:» «یه قدم کوچیک» (then
   «چی؟») / «فردا استراحت» → «ثبت» → «ثبت شد. همین کافیه.». Steps 2 and 3 may
   be left empty; they show once the number is picked.

   One report a day (07:00 → 07:00, so 02:00 belongs to the day before); a
   second one is the same row, edited. It is saved from the moment the number
   is picked and on every change after, so leaving half-way keeps what was
   entered as «فقط عدد» (complete = false); no number = nothing saved. Today's
   and yesterday's rows in the 7-day list open the report again (edit). Last
   night's «یه قدم کوچیک» shows on top: «قدم امروز (از دیشب): …», no tick.
   Nothing marks a missing day but a grey «—»: no red, no ✕, no streak.

   send-push (hooshavar-night.ts, on the every-minute task-reminders cron)
   rings once a night at the time set on the card (default 04:00) unless the
   report is in. Tables: hooshavar_night, hooshavar_night_prefs
   (hooshavar_night.sql). Locked (صندوق رمزدار, vault.js): mood, did and step go to
   the server sealed; a device that can't open them shows the lock card (locked()),
   and no AI sees the reports.
   Remove: see hooshavar.js and the top of hooshavar_night.sql. */
const HV_NIGHT_START = '2026-12-07'; // weeks before this get no summary lines
const HV_NIGHT_DAY_START_H = 7;
const HV_NIGHT_NOTIFY_DEFAULT = '04:00';
const HV_NIGHT_TITLE = 'گزارش شبانه';
const HV_NIGHT_ZERO = 'سرزنش رو کنار بذار، فکر کن الان چی کار می‌تونی بکنی.';
const HV_NIGHT_MAX = 120; // «چی؟» of «یه قدم کوچیک»: one short line
const HV_NIGHT_DID_MAX = 1000; // «یه کاری که امروز کردم»: as long as it takes (sql check: 1000)
const hvNight = {
  reports:{},   // day → { day, savedAt, mood, did, zero, tomorrow, step, complete }
  notifyAt:HV_NIGHT_NOTIFY_DEFAULT,
  flow:null,    // the report open on the card: { day, mood, did, zero, tomorrow, step, complete, edit }
  saved:null,   // the day whose «ثبت شد. همین کافیه.» is due on the card
  timer:null,   // the pending save while typing
  queue:Promise.resolve(),
};
const hvNightFromRow = r => ({ day:r.day, savedAt:r.saved_at, mood:Number(r.mood), did:r.did || '', zero:!!r.zero_day,
  tomorrow:r.tomorrow, step:r.step || '', complete:!!r.complete });
const hvNightDay = () => dateKey(new Date(Date.now() - HV_NIGHT_DAY_START_H * 3600_000));
const hvNightShift = (day, n) => { const d = new Date(day + 'T12:00:00'); d.setDate(d.getDate() + n); return dateKey(d); };
const hvNightLabel = day => `${WEEKDAYS_FA[new Date(day + 'T12:00:00').getDay()]} ${jDate(day)}`;
const hvNightClean = s => (s || '').replace(/\s+/g, ' ').trim();
// a report's «یه کاری که امروز کردم», as it is saved: nothing on a «روز صفر»
const hvNightDid = r => r.zero ? '' : hvNightClean(r.did);

/* ---------- saving ---------- */
// the open report as a row; every save writes all of it, so the last one wins
function hvNightRow(f){
  return {
    day:f.day, saved_at:new Date().toISOString(), mood:f.mood,
    did:f.zero ? null : hvNightClean(f.did).slice(0, HV_NIGHT_DID_MAX) || null,
    zero_day:!!f.zero, tomorrow:f.tomorrow || null,
    step:f.tomorrow === 'step' ? hvNightClean(f.step).slice(0, HV_NIGHT_MAX) || null : null,
    complete:!!f.complete,
  };
}
function hvNightSave(){
  clearTimeout(hvNight.timer); hvNight.timer = null;
  const f = hvNight.flow;
  if(!f || f.mood == null) return;
  const row = hvNightRow(f);
  hvNight.reports[f.day] = hvNightFromRow(row);
  hvNight.queue = hvNight.queue.then(async () => {
    const { error } = await sb.from('hooshavar_night').upsert(row, { onConflict:'user_id,day' });
    if(error) writeFailed('hooshavar night', error);
  });
}
// typing: saved a moment after the last key (and at once if the app goes to the back)
function hvNightLater(){
  clearTimeout(hvNight.timer);
  hvNight.timer = setTimeout(hvNightSave, 800);
}
document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'hidden' && hvNight.timer) hvNightSave(); });
window.addEventListener('pagehide', () => { if(hvNight.timer) hvNightSave(); });

/* ---------- the steps ---------- */
// a number button: keeps the «٫۵» that was on (10 has none)
function hvNightPick(n){
  let f = hvNight.flow;
  if(!f) f = hvNight.flow = { day:hvNightDay(), mood:null, did:'', zero:false, tomorrow:null, step:'', complete:false, edit:false };
  const half = f.mood != null && f.mood % 1 !== 0;
  f.mood = n + (half && n < 10 ? 0.5 : 0);
  hvNight.saved = null;
  hvNightSave();
  render();
}
function hvNightHalf(){
  const f = hvNight.flow;
  if(!f || f.mood == null) return;
  if(f.mood % 1) f.mood -= 0.5;
  else if(f.mood < 10) f.mood += 0.5;
  else return;
  hvNightSave();
  render();
}
function hvNightInput(key, value){
  if(!hvNight.flow) return;
  hvNight.flow[key] = value.replace(/\s*\n\s*/g, ' ');
  hvNightLater();
}
// no line breaks: Enter (the keyboard's «done») just closes the keyboard
// the «کاری که کردم» box grows with the text: CSS field-sizing does it in Chrome; elsewhere, while typing
function hvNightFit(el){
  if(!CSS.supports('field-sizing', 'content')) autoGrowTextarea(el);
}
function hvNightKey(e){
  if(e.key !== 'Enter') return;
  e.preventDefault();
  e.target.blur();
}
function hvNightZero(){
  const f = hvNight.flow;
  if(!f) return;
  f.zero = !f.zero; // what was typed stays in memory: tapping again brings it back
  hvNightSave();
  render();
}
function hvNightTomorrow(v){
  const f = hvNight.flow;
  if(!f) return;
  f.tomorrow = f.tomorrow === v ? null : v;
  hvNightSave();
  render();
}
// «ثبت» (complete) or «فقط عدد کافیه، ثبت کن»: whatever is on the card is the report
function hvNightFinish(complete){
  const f = hvNight.flow;
  if(!f || f.mood == null) return;
  f.complete = complete;
  hvNightSave();
  hvNight.saved = f.day;
  hvNight.flow = null;
  render();
}
// today's or yesterday's row: open it again; the same row closes it (everything is already saved)
function hvNightEdit(day){
  const open = hvNight.flow;
  if(open){ if(hvNight.timer) hvNightSave(); hvNight.flow = null; }
  const r = hvNight.reports[day];
  if(r && !(open && open.day === day)) hvNight.flow = { ...r, edit:true };
  hvNight.saved = null;
  render();
}
async function hvNightSetNotify(v){
  const t = toEnDigits(v || '').trim();
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(t) || t === hvNight.notifyAt) return;
  hvNight.notifyAt = t;
  render();
  const { error } = await sb.from('hooshavar_night_prefs').upsert({ notify_at:t }, { onConflict:'user_id' });
  if(error) writeFailed('hooshavar night notify time', error);
}

/* ---------- drawing ---------- */
const HV_NIGHT_ON = 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20';
const HV_NIGHT_OFF = 'bg-slate-900 text-slate-300 border-slate-800 hover:border-indigo-500/50';
function hvNightScale(f, mob){
  const mood = f ? f.mood : null;
  const half = mood != null && mood % 1 !== 0;
  const cell = 'aspect-square rounded-xl text-sm font-black border transition-all active:scale-95';
  const nums = Array.from({ length:11 }, (_, n) => {
    const on = mood != null && Math.floor(mood) === n;
    return `<button type="button" onclick="hvNightPick(${n})" aria-pressed="${on}" class="${cell} ${on ? HV_NIGHT_ON : HV_NIGHT_OFF}">${on ? hvNum(mood, 1) : fd(n)}</button>`;
  }).join('');
  const halfOff = mood == null || (mood === 10 && !half);
  return `<div class="grid ${mob ? 'grid-cols-6' : 'grid-cols-12'} gap-2">${nums}
    <button type="button" onclick="hvNightHalf()" aria-pressed="${half}" aria-label="نیم" ${halfOff ? 'disabled' : ''} class="${cell} disabled:opacity-30 ${half ? HV_NIGHT_ON : HV_NIGHT_OFF}">+${hvNum(0.5, 1)}</button>
  </div>`;
}
function hvNightForm(f, mob){
  const today = hvNightDay();
  const q = t => `<p class="text-sm font-black text-white">${t}</p>`;
  const choice = (v, label) => `<button type="button" onclick="hvNightTomorrow('${v}')" aria-pressed="${f && f.tomorrow === v}" class="flex-1 py-3 rounded-2xl text-xs font-black border transition-all active:scale-[0.98] ${f && f.tomorrow === v ? HV_NIGHT_ON : HV_NIGHT_OFF}">${label}</button>`;
  const rest = f && f.mood != null ? `
    <div class="space-y-3">
      ${q('یه کاری که امروز کردم:')}
      ${f.zero
        ? `<p class="p-4 bg-slate-900 border border-slate-800 rounded-2xl text-sm font-bold text-slate-200 leading-relaxed">${HV_NIGHT_ZERO}</p>`
        : `<textarea id="hvNightDid" rows="2" dir="rtl" maxlength="${HV_NIGHT_DID_MAX}" enterkeyhint="done" onkeydown="hvNightKey(event)" oninput="hvNightInput('did', this.value); hvNightFit(this)" placeholder="هر چیزی حسابه: غذا خوردم، با مامان حرف زدم، فیلم دیدم، اومدم جلسه…" style="field-sizing:content; min-height:calc(2lh + 2rem + 2px)" class="${inputCls} resize-none leading-relaxed">${esc(f.did)}</textarea>`}
      <button type="button" onclick="hvNightZero()" aria-pressed="${f.zero}" class="px-3 py-2 rounded-xl text-[11px] font-black border transition-all ${f.zero ? 'bg-slate-800 text-slate-200 border-slate-700' : 'bg-slate-900 text-slate-400 border-slate-800 hover:border-slate-700'}">امروز روز صفر بود</button>
    </div>
    <div class="space-y-3">
      ${q('فردا:')}
      <div class="flex gap-2">${choice('step', 'یه قدم کوچیک')}${choice('rest', 'فردا استراحت')}</div>
      ${f.tomorrow === 'step' ? `<input id="hvNightStep" type="text" dir="rtl" maxlength="${HV_NIGHT_MAX}" enterkeyhint="done" onkeydown="hvNightKey(event)" value="${ea(f.step)}" oninput="hvNightInput('step', this.value)" placeholder="چی؟ (هر چی کوچیک‌تر بهتر)" class="${inputCls}">` : ''}
    </div>
    <button type="button" onclick="hvNightFinish(true)" class="w-full py-4 bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-900/40 rounded-2xl text-sm font-black transition-all">ثبت</button>` : '';
  return `
    ${f && f.day !== today ? `<p class="text-[11px] font-black text-slate-500">${fa('pen', 'ml-1')}گزارش ${hvNightLabel(f.day)}</p>` : ''}
    <div class="space-y-3">
      ${q('حالت امروز از ۰ تا ۱۰ چند بود؟')}
      ${hvNightScale(f, mob)}
      <button type="button" onclick="hvNightFinish(false)" ${f && f.mood != null ? '' : 'disabled'} class="w-full py-3 bg-slate-900 border border-slate-800 hover:border-slate-700 text-slate-300 rounded-2xl text-xs font-black transition-all disabled:opacity-40">فقط عدد کافیه، ثبت کن</button>
    </div>
    ${rest}`;
}
function hvNightHistory(){
  const today = hvNightDay();
  const yesterday = hvNightShift(today, -1);
  const open = hvNight.flow && hvNight.flow.day;
  return `<div class="divide-y divide-slate-800/60 border-t border-slate-800/60">${Array.from({ length:7 }, (_, i) => hvNightShift(today, -i)).map(d => {
    const r = hvNight.reports[d];
    const date = `<span class="w-14 shrink-0 leading-snug"><span class="block text-[11px] font-black ${r ? 'text-slate-300' : 'text-slate-600'}">${WEEKDAYS_FA[new Date(d + 'T12:00:00').getDay()]}</span><span class="block text-[10px] font-bold text-slate-600">${jDate(d)}</span></span>`;
    if(!r) return `<div class="flex items-center gap-2 py-2.5">${date}<span class="w-8 shrink-0 text-center text-xs font-black text-slate-600">—</span></div>`;
    const did = hvNightDid(r);
    const inner = `${date}
      <span class="w-8 shrink-0 text-center text-sm font-black text-white">${hvNum(r.mood, 1)}</span>
      <span class="flex-1 min-w-0 text-xs font-bold leading-relaxed break-words ${did ? 'text-slate-300' : 'text-slate-600'}">${did ? esc(did) : r.zero ? 'روز صفر' : ''}</span>`;
    if(d !== today && d !== yesterday) return `<div class="flex items-center gap-2 py-2.5">${inner}</div>`;
    return `<button type="button" onclick="hvNightEdit('${d}')" aria-label="ویرایش گزارش ${hvNightLabel(d)}" class="w-full flex items-center gap-2 py-2.5 text-right">${inner}
      <span class="shrink-0 w-5 text-center ${open === d ? 'text-indigo-400' : 'text-slate-600'}">${fa(open === d ? 'chevron-up' : 'pen', 'text-[10px]')}</span></button>`;
  }).join('')}</div>`;
}

hooshavarRegister({
  id:'night',
  order:1,
  locked:() => vaultHides('hooshavar_night'),
  async load(){
    const [reports, prefs] = await Promise.all([
      // every row (one a day): a whole read is what lets the lock card go once the key is here
      sb.from('hooshavar_night').select('*').order('day', { ascending:false }),
      sb.from('hooshavar_night_prefs').select('notify_at').maybeSingle(),
    ]);
    if(reports.error) throw reports.error;
    hvNight.reports = Object.fromEntries(reports.data.map(r => [r.day, hvNightFromRow(r)]));
    vaultFreshTable('hooshavar_night');
    // the app was away: a report left open since another day is put away (it is saved already)
    const today = hvNightDay();
    if(hvNight.saved !== today) hvNight.saved = null;
    let f = hvNight.flow;
    if(f && ((f.day !== today && !f.edit) || f.day < hvNightShift(today, -1))){ if(hvNight.timer) hvNightSave(); f = hvNight.flow = null; }
    // the report open on the card is newer than anything the server has yet
    if(f && f.mood != null) hvNight.reports[f.day] = hvNightFromRow(hvNightRow(f));
    if(!prefs.error && prefs.data) hvNight.notifyAt = prefs.data.notify_at;
  },
  card(mob){
    const today = hvNightDay();
    const last = hvNight.reports[hvNightShift(today, -1)];
    const f = hvNight.flow;
    const done = !f && (hvNight.reports[today] || hvNight.saved);
    return `
      <div class="bg-slate-950 border border-slate-800 rounded-3xl ${mob ? 'p-5' : 'p-6'} space-y-5">
        <h4 class="text-xs font-black text-white uppercase tracking-widest flex items-center gap-2">${fa('moon', 'text-indigo-500')} ${HV_NIGHT_TITLE}</h4>
        ${last && last.tomorrow === 'step' ? `<p class="p-3 bg-slate-900 border border-slate-800 rounded-2xl text-xs font-bold text-slate-300 leading-relaxed"><span class="font-black text-white">قدم امروز (از دیشب):</span> ${esc(hvNightClean(last.step) || 'یه قدم کوچیک')}</p>` : ''}
        ${done ? `<p class="text-sm font-black text-white">${fa('check', 'text-emerald-400 ml-1')}ثبت شد. همین کافیه.</p>` : ''}
        ${!done || (hvNight.saved && hvNight.saved !== today && !hvNight.reports[today]) ? hvNightForm(f, mob) : ''}
        ${hvNightHistory()}
        <label class="flex items-center justify-between gap-3">
          <span class="text-[11px] font-bold text-slate-500">${fa('bell', 'ml-1')}اعلان روزانه</span>
          <input type="time" dir="ltr" value="${ea(hvNight.notifyAt)}" onchange="hvNightSetNotify(this.value)" class="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs font-black text-slate-200 focus:outline-none focus:border-indigo-500/50">
        </label>
      </div>`;
  },
  summary(days){
    const reps = days.map(d => hvNight.reports[d]).filter(Boolean);
    if(!reps.length && !days.some(d => d >= HV_NIGHT_START)) return [];
    const did = reps.filter(r => hvNightDid(r));
    return [
      `${HV_NIGHT_TITLE}: ${fd(reps.length)} روز از ۷`,
      `میانگین خلق: ${reps.length ? hvNum(reps.reduce((a, r) => a + r.mood, 0) / reps.length, 1) : '—'}`,
      `کارهایی که این هفته کردم:${did.length ? '' : ' —'}`,
      ...did.map(r => `• ${hvNightLabel(r.day)}: ${hvNightDid(r)}`),
    ];
  },
});
