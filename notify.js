/* ---------- «اعلان و زنگ» (تنظیمات) ----------
   Everything that rings, on one page: what comes today, what came, and for each its hour, days, sound and switch.
   notify_prefs (sql/notify.sql) keeps only the switches, days and sounds, the morning's hour and «امروز ساکت»; the
   other hours stay with their owners (streakSettings, englishSettings, a tool's cfg), so a section's own page and this
   one can't disagree. The server asks the same rule before it sends: send-push/notify-prefs.ts — keep the two in step.
   Kinds: morning, sub, task, streak_warn, en_practice, en_after, en_eve, en_timer, tool:<id>, and the phone's own
   alarms ring / ring2 (ring2's switch is streakSettings.ring2). «مادر» is a line of the morning (motherSettings.push). */
const NOTIFY_DEFAULT = { morningAt:'08:00', items:{}, quietOn:null };
const notifyPrefs = () => state.notifyPrefs || NOTIFY_DEFAULT;
const notifyPrefsFromRow = r => ({ morningAt:r.morning_at || '08:00', items:r.items || {}, quietOn:r.quiet_on || null });
const notifyItem = kind => notifyPrefs().items[kind] || {};
const notifyOn = kind => kind === 'ring2' ? !!streakSettings().ring2 : kind === 'mother' ? !!motherSettings().push : !notifyItem(kind).off;
// may it ring on that day (YYYY-MM-DD)?
function notifyAllowed(kind, day){
  const it = notifyItem(kind);
  if(!notifyOn(kind)) return false;
  if(notifyPrefs().quietOn === day && kind !== 'task' && kind !== 'en_timer') return false;
  return !Array.isArray(it.days) || it.days.includes(new Date(day + 'T00:00:00').getDay());
}
let notifyQueue = Promise.resolve(), notifyPending = 0;
async function saveNotifyPrefs(patch){
  const before = state.notifyPrefs, next = { ...notifyPrefs(), ...patch };
  state.notifyPrefs = next;
  render();
  const row = { morning_at:next.morningAt, items:next.items, quiet_on:next.quietOn, updated_at:new Date().toISOString() };
  notifyPending++;
  const run = notifyQueue.then(() => persist(sb.from('notify_prefs').upsert(row, { onConflict:'user_id' }), {
    message:'تنظیم اعلان ذخیره نشد — اینترنتت رو چک کن و دوباره امتحان کن.',
    rollback:() => { state.notifyPrefs = before; },
  }));
  notifyQueue = run.catch(() => {});
  try{ await run; } finally { notifyPending--; }
}
// only what differs from «on, every day, with a sound» is kept
function notifySet(kind, patch){
  const it = { ...notifyItem(kind), ...patch }, items = { ...notifyPrefs().items };
  Object.keys(it).forEach(k => { if(!it[k] || (k === 'days' && it[k].length === 7)) delete it[k]; });
  if(Object.keys(it).length) items[kind] = it; else delete items[kind];
  return saveNotifyPrefs({ items });
}
function notifyToggle(kind){
  if(kind === 'mother') return setMotherFlag('push', !motherSettings().push);
  if(kind === 'ring2') return saveStreakSettings({ ring2:!streakSettings().ring2 });
  return notifySet(kind, { off:notifyOn(kind) });
}
function notifyDay(kind, d){
  const days = notifyItem(kind).days || WEEKDAY_DISPLAY_ORDER, next = days.includes(d) ? days.filter(x => x !== d) : [...days, d].sort();
  if(!next.length) return showInfoToast('حداقل یه روز بمونه؛ برای هیچ روزی، خاموشش کن', { icon:'circle-info', tone:'info' });
  return notifySet(kind, { days:next });
}
function notifySound(kind, v){
  const t = kind.startsWith('tool:') && tlTool(kind.slice(5));
  if(t && !!t.cfg.ring !== (v === 'ring')) tlSaveCfg(t.id, { ...t.cfg, ring:v === 'ring' });
  if(!!notifyItem(kind).silent !== (v === 'off')) notifySet(kind, { silent:v === 'off' }); else render();
}
const notifyQuiet = () => notifyPrefs().quietOn === dateKey(new Date());
const toggleNotifyQuiet = () => saveNotifyPrefs({ quietOn: notifyQuiet() ? null : dateKey(new Date()) });

/* ---------- the rows ----------
   hours: [[HH:MM, TIME_FIELDS key or a tool's onclick]]; fixed: its hour and days are set elsewhere, only the switch is here */
function notifyKinds(){
  const s = streakSettings(), en = englishSettings(), out = [];
  const add = (group, kind, name, icon, o = {}) => out.push({ group, kind, name, icon, sub:'', hours:[], ...o });
  add('صبح', 'morning', 'خلاصهٔ صبح', 'sun', { hours:[[notifyPrefs().morningAt, 'morningAt']] });
  if((state.motherItems || []).length && !vaultHides('mother_care_items')) add('صبح', 'mother', 'مادر', 'heart', { sub:'یه خط توی خلاصهٔ صبح', fixed:true });
  if(!vaultHides('tools')) (state.tools || []).filter(t => !tlOver(t.cfg)).forEach(t => {
    const ticks = tlRingTicks(t.cfg);
    if(!t.cfg.remind && !ticks.length) return;
    add('ابزارها', 'tool:' + t.id, esc(t.name), tlIcon(t.cfg.icon), { tool:t, ring:!!t.cfg.ring,
      sub: t.cfg.mode === 'list' ? 'روزی که نوبتشه' : ticks.length ? 'اگه تیک نزده باشی' : 'اگه ثبت نکرده باشی',
      hours: t.cfg.remind ? [[t.cfg.remind, '']] : ticks.map(f => [f.remind, f.id]).sort((a, b) => a[0].localeCompare(b[0])) });
  });
  if(state.englishSettings){
    add('انگلیسی', 'en_practice', 'وقت تمرین', 'language', { sub:`اگه تمرین نکرده باشی، جز ${WEEKDAYS_FA[en.restDay]}`, hours:[[en.practiceTime, 'practiceTime']] });
    if(en.classDays.length){
      add('انگلیسی', 'en_after', 'تکلیف بعد از کلاس', 'language', { sub:'اگه هنوز ثبتش نکرده باشی', fixed:true });
      add('انگلیسی', 'en_eve', 'شب قبل از کلاس', 'language', { sub:'اگه ریز کار مونده باشه', hours:[[notifyItem('en_eve').at || '21:00', 'eveTime']], noDays:true });
    }
    add('انگلیسی', 'en_timer', 'پایان جلسه', 'language', { sub:'وقتی تایمر تموم شد', fixed:true });
  }
  add('زنجیره', 'streak_warn', 'هشدار زنجیره', 'fire', { sub:'اگه کاری تموم نکرده باشی', hours:[[s.warnTime, 'warnTime']] });
  add('زنجیره', 'ring', 'زنگ زنجیره', 'bell', { sub:'روی اپ گوشی، مثل ساعت زنگ‌دار', hours:[[s.ringTime, 'ringTime']], ring:true, alarm:true });
  add('زنجیره', 'ring2', 'زنگ دوم', 'bell', { hours:[[s.ring2Time, 'ring2Time']], ring:true, alarm:true });
  add('سر وقت خودشون', 'task', 'یادآوری کارها', 'list-check', { sub:'ساعتش توی خود هر کار', fixed:true });
  if((state.subscriptions || []).some(x => x.active)) add('سر وقت خودشون', 'sub', 'تمدید اشتراک', 'credit-card', { sub:'روزش توی خود هر اشتراک', fixed:true });
  return out;
}
/* what is still to come today, soonest first: [{ at:'HH:MM', kind, name, icon, sub, ring, quiet }]. Only what would
   really go out as things are now: a ticked tool, a practised English or a kept chain has nothing left to say. */
function notifyToday(){
  const now = new Date(), today = dateKey(now), hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const quiet = notifyQuiet(), kinds = new Map(notifyKinds().map(k => [k.kind, k])), out = [];
  const put = (kind, at, o = {}) => {
    const k = kinds.get(kind);
    if(!k || !notifyOn(kind) || !timeHM(at) || at <= hm) return;
    const days = notifyItem(kind).days;
    if(Array.isArray(days) && !days.includes(now.getDay())) return;
    out.push({ at, kind, name:k.name, icon:k.icon, sub:k.fixed ? '' : k.sub, ring:!!k.ring, quiet:quiet && !notifyAllowed(kind, today), ...o });
  };
  put('morning', notifyPrefs().morningAt);
  (state.subscriptions || []).filter(x => x.active && x.nextRenewal && !subIsLifetime(x) && daysUntil(x.nextRenewal) === (x.notifyDaysBefore || 0))
    .forEach(x => put('sub', notifyPrefs().morningAt, { sub: vaultHides('subscriptions') ? '' : esc(x.name) }));
  kinds.forEach(k => {
    if(!k.tool) return;
    const t = k.tool, entries = tlEntriesOf(t.id);
    k.hours.forEach(([at, fid]) => {
      const waits = fid ? !tlTicked(t.id, fid, today) : t.cfg.mode === 'log' ? !tlDayKept(t, entries, today) : entries.some(e => { const d = tlOnDay(t, e); return d && d <= today; });
      if(waits) put(k.kind, at);
    });
  });
  if(state.englishSettings){
    const en = englishSettings(), open = (state.englishChunks || []).some(c => !c.done && !enShelvedIds().has(c.homeworkId));
    if(!['done', 'min', 'rest'].includes(enDayStatus(enAppDay(), enHabitNow().goal))) put('en_practice', en.practiceTime);
    if(enIsClassDay(today)){
      const end = Math.min(enMinutesOf(enClassTime(enWeekday(today))) + en.classMinutes, 23 * 60 + 50);
      put('en_after', `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`);
    }
    if(open && enIsClassDay(enAddDays(today, 1))) put('en_eve', notifyItem('en_eve').at || '21:00');
  }
  const sk = computeStreak();
  if(sk.streak && sk.atRisk){ const s = streakSettings(); put('streak_warn', s.warnTime); put('ring', s.ringTime); put('ring2', s.ring2Time); }
  // a task's reminder rings in the Android app
  remindersToday().forEach(r => put('task', hhmmEn(new Date(r.at)), { name: tasksLocked() ? 'یه یادآوری' : esc(r.title) }));
  return out.sort((a, b) => a.at.localeCompare(b.at));
}
const hhmmEn = d => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/* ---------- «چی اومد»: read when it's opened, never kept on the device ---------- */
async function loadNotifyLog(){
  const { data, error } = await sb.from('notify_log').select('kind, at').order('at', { ascending:false }).limit(60);
  if(error) console.error('notify log', error);
  state.notifyLog = error ? 'error' : data || [];
  render();
}
function notifyList(v){
  state.notifyList = v;
  if(v === 'past') loadNotifyLog();
  render();
}
function notifyJump(kind){
  const k = notifyKinds().find(x => x.kind === kind);
  if(!k) return;
  state.settingsOpen = k.fixed ? null : 'nt:' + kind;
  render();
  const el = document.getElementById('nt-' + kind);
  if(el) el.scrollIntoView({ block:'center' });
}

/* ---------- drawing ---------- */
Object.assign(TIME_FIELDS, {
  morningAt:['خلاصهٔ صبح', () => notifyPrefs().morningAt, v => saveNotifyPrefs({ morningAt:v })],
  practiceTime:['وقت تمرین', () => englishSettings().practiceTime, v => saveEnglishSettings({ practiceTime:v })],
  eveTime:['شب قبل از کلاس', () => notifyItem('en_eve').at || '21:00', v => notifySet('en_eve', { at:v })],
});
// a tool's hour: fid is the tick it is for, '' for the whole tool
function notifyToolTime(id, fid){
  const now = () => { const c = (tlTool(id) || {}).cfg; return !c ? '' : fid ? (c.fields.find(f => f.id === fid) || {}).remind || '' : c.remind || ''; };
  TIME_FIELDS.notifyTool = ['ساعت یادآوری', now, v => {
    const t = tlTool(id);
    if(t) tlSaveCfg(id, fid ? { ...t.cfg, fields:t.cfg.fields.map(f => f.id === fid ? { ...f, remind:v } : f) } : { ...t.cfg, remind:v });
  }];
  openTimeDlg('notifyTool');
}
function notifyDaysText(kind){
  const days = notifyItem(kind).days;
  if(!Array.isArray(days)) return '';
  const off = WEEKDAY_DISPLAY_ORDER.filter(d => !days.includes(d));
  return off.length === 1 ? `نه ${WEEKDAYS_FA[off[0]]}` : WEEKDAY_DISPLAY_ORDER.filter(d => days.includes(d)).map(d => WEEKDAYS_FA[d]).join('، ');
}
function notifyRow(k){
  const key = 'nt:' + k.kind, open = !k.fixed && setOpen(key), on = notifyOn(k.kind), sound = k.ring ? 'ring' : notifyItem(k.kind).silent ? 'off' : 'on';
  const sub = [k.sub, notifyDaysText(k.kind), k.fixed || k.alarm ? '' : { off:'بی‌صدا', ring:'زنگ' }[sound]].filter(Boolean).join(' · ');
  const inner = `<span class="set-name" dir="auto">${k.name}${sub ? `<span class="set-sub">${sub}</span>` : ''}</span>
    <span class="set-value">${k.hours.map(h => timeFa(h[0])).join('، ')}${k.fixed ? '' : fa(open ? 'chevron-up' : 'chevron-down', 'set-chev')}</span>`;
  const body = !open ? '' : `<div class="set-body space-y-4">
      <div class="flex items-center justify-between gap-3"><span class="nt-lab">ساعت</span><span class="flex gap-2 flex-wrap">${k.hours.map(([at, f]) => k.tool
        ? `<button type="button" onclick="notifyToolTime('${k.tool.id}', '${f}')" class="set-pill">${timeFa(at)}</button>` : timeBtn(f)).join('')}</span></div>
      ${k.noDays ? '' : `<div class="nt-days">${WEEKDAY_DISPLAY_ORDER.map(d => { const yes = (notifyItem(k.kind).days || WEEKDAY_DISPLAY_ORDER).includes(d);
        return `<button type="button" onclick="notifyDay('${k.kind}', ${d})" aria-label="${WEEKDAYS_FA[d]}" aria-pressed="${yes}" class="set-cell ${yes ? 'is-on' : ''}">${WEEKDAYS_FA[d][0]}</button>`; }).join('')}</div>`}
      ${k.alarm ? '' : segmented([['on', 'باصدا'], ['off', 'بی‌صدا'], ...(k.tool ? [['ring', 'زنگ']] : [])], sound, v => `notifySound('${k.kind}', '${v}')`)}
    </div>`;
  return `<div class="set-item" id="nt-${k.kind}">
    <div class="nt-row ${on ? '' : 'is-off'}">${k.fixed ? `<div class="set-row">${inner}</div>` : `<button type="button" onclick="toggleSetRow('${key}')" aria-expanded="${open}" class="set-row">${inner}</button>`}${switchBtn(on, `notifyToggle('${k.kind}')`, k.tool ? ea(k.tool.name) : k.name)}</div>
    ${body}</div>`;
}
const notifyLine = (kind, at, icon, name, sub, end = '', cls = '') => `
  <button type="button" onclick="notifyJump('${kind}')" class="nt-line ${cls}"><span class="nt-at">${toFaDigits(at)}</span>${fa(icon, 'text-xs text-indigo-400 w-4 text-center shrink-0')}
    <span class="flex-1 min-w-0"><span class="set-name block truncate" dir="auto">${name}</span>${sub ? `<span class="set-sub">${sub}</span>` : ''}</span>${end ? `<span class="set-sub shrink-0">${end}</span>` : ''}</button>`;
function notifyTodayBody(){
  const list = notifyToday(), live = list.filter(x => !x.quiet), rings = live.filter(x => x.ring).length;
  const count = [live.length - rings ? `${fd(live.length - rings)} اعلان` : '', rings ? `${fd(rings)} زنگ` : ''].filter(Boolean).join(' و ');
  return `<p class="nt-sum">${count ? `تا آخر امروز حداکثر ${count}` : 'امروز دیگه چیزی نمیاد'}</p>`
    + list.map(x => notifyLine(x.kind, x.at, x.ring ? 'bell' : x.icon, x.name, x.sub, x.quiet ? 'ساکت' : x.ring ? 'زنگ' : '', x.quiet ? 'is-off' : '')).join('');
}
function notifyPastBody(){
  const log = state.notifyLog;
  if(!Array.isArray(log)) return `<p class="nt-sum">${log === 'error' ? 'الان نشد بیارمش — اینترنتت رو چک کن.' : '…'}</p>`;
  if(!log.length) return '<p class="nt-sum">هنوز چیزی ثبت نشده</p>';
  const kinds = new Map(notifyKinds().map(k => [k.kind, k])), today = dateKey(new Date());
  let day = '';
  return log.map(x => {
    const d = new Date(x.at), key = dateKey(d), k = kinds.get(x.kind) || { name: x.kind.startsWith('tool:') ? 'یه ابزار' : 'اعلان', icon:'bell' };
    const head = key === day ? '' : `<p class="nt-sum">${key === today ? 'امروز' : WEEKDAYS_FA[d.getDay()]}</p>`;
    day = key;
    return head + notifyLine(x.kind, hhmmEn(d), k.icon, k.name, '', kinds.has(x.kind) && !notifyOn(x.kind) ? 'الان خاموشه' : '');
  }).join('');
}
function notifySection(mob){
  const p = pushInfo(), kinds = notifyKinds(), list = state.notifyList || 'today';
  // why it can't be turned on here, only when it can't
  const why = state.pushStatus === 'denied' ? 'از تنظیمات مرورگر اجازه بده و صفحه رو دوباره باز کن.'
    : state.pushStatus === 'ios-install' || state.pushStatus === 'unsupported' ? p.text : '';
  const control = p.canToggle ? `${p.on ? `<button type="button" ${state.pushStatus === 'busy' ? 'disabled' : ''} onclick="sendTestPush()" class="set-link">آزمایش</button>` : ''}${switchBtn(p.on, p.on ? 'disablePush()' : 'enablePush()', 'اعلان روی این دستگاه')}` : `<span class="${p.tone}">${p.status}</span>`;
  return setCard(
      setRow({ name:'اعلان روی این دستگاه', sub:why, control })
      + setRow({ name:'امروز ساکت', sub:'تا فردا فقط یادآوری کارها میاد', control:switchBtn(notifyQuiet(), 'toggleNotifyQuiet()', 'امروز ساکت') }), mob)
    + `<section class="space-y-3">${segmented([['today', 'امروز چی میاد'], ['past', 'چی اومد']], list, v => `notifyList('${v}')`)}
      ${setCard(list === 'past' ? notifyPastBody() : notifyTodayBody(), mob)}</section>`
    + [...new Set(kinds.map(k => k.group))].map(g => setCard(kinds.filter(k => k.group === g).map(notifyRow).join(''), mob, g)).join('');
}
