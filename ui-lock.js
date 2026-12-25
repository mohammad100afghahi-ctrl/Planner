/* ---------- «قفل» ----------
   A view of the site, listed only inside the Android app (IN_ANDROID_APP). Everything it
   shows and changes lives on the phone (android/…/lock): after every page load the app
   hands this page a message channel (lock/LockBridge.kt) and the page asks over it —
   {id, op, args} → {id, ok, data | error}. Loosening is decided on the phone, never here:
   when it needs the password the reply says so, the page opens madar://lock/password (the
   phone's own sheet, so Chrome never sees the password) and the change comes back as a
   pushed state. Nothing of the lock is stored, synced or backed up by the site.
   The page is not trusted with anything that loosens the lock: each loosening waits on the phone
   for the password (typed on the phone's sheet, which says what it lets through), labels come from
   the phone, and the lost-password week starts only from the phone's own sheet (lockOpen('reset')). */

const lockLink = { port:null, seq:0, waits:new Map(), state:null, at:0, apps:null, after:null, gaveUp:false, timer:null, code:0 };
const LOCK_APP_KEY = 'medar-lock-app';
const LOCK_APK = 'https://github.com/mohammad100afghahi-ctrl/Planner/releases/latest/download/madar.apk';

// Chrome hands the page its end of the channel in an empty message; everything after that (first a
// hello) comes over the port. The message's origin is Chrome's, which no web page can send, built
// from the origin the app asked for (this site, which Digital Asset Links tie to app.madar alone):
// Chrome 133 android-app://<this host>/app.madar, Chrome 158 android-app://<this host>; and
// android-app://app.madar, in case
const LOCK_ORIGIN = new RegExp('^android-app://(app\\.madar|' + location.host.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(/app\\.madar)?)/?$', 'i');
window.addEventListener('message', e => {
  const port = e.ports && e.ports[0];
  if(!port || !IN_ANDROID_APP) return;
  if(!LOCK_ORIGIN.test(e.origin) && e.origin !== location.origin) return;
  lockLink.port = port;
  port.onmessage = ev => lockOnMessage(ev.data);
  lockLink.gaveUp = false;
  if(state.view === 'lock') lockRefresh();
});
// a long message (the app list with its icons) comes in pieces: one Android message carries about 1 MB
const lockParts = new Map();
function lockOnMessage(data){
  let m = null;
  try{ m = JSON.parse(data); }catch(_e){ return; }
  if(m.type === 'part'){
    const p = lockParts.get(m.part) || { got:0, data:[] };
    if(p.data[m.i] === undefined){ p.data[m.i] = m.data; p.got++; }
    if(p.got < m.n){ lockParts.set(m.part, p); return; }
    lockParts.delete(m.part);
    return lockOnMessage(p.data.join(''));
  }
  // remembered on this device: an app that has connected before is new enough (see lockConnectCard)
  if(m.type === 'hello'){
    try{ localStorage.setItem(LOCK_APP_KEY, String(m.version || 1)); }catch(_e){}
    lockLink.code = m.version || 0;
    // shown at the bottom of settings; an app before 1.18 only says its code (versionName is always 1.<code − 2>)
    madarVersion.app = m.name || (m.version > 2 ? `1.${m.version - 2}` : '');
    if(state.view === 'settings') render();
    widgetPortUp();
    lockEnglishHello();
    return;
  }
  // madar://lock while the page is up (the icon's shortcut, the warning notification)
  // a widget opens Madar at its own view (android …/widget/WidgetOpenActivity)
  // the block screen's «شروع انگلیسی» opens the English page (android …/lock/BlockScreen)
  if(m.type === 'open'){
    if(m.view === 'voice-task'){ if(state.view !== 'today') navigateTo('today'); voiceTaskByVoice(); }
    else if(['lock', 'today', 'brief', 'english'].includes(m.view)) navigateTo(m.view);
    return;
  }
  if(m.type === 'state'){
    lockSetState(m.data);
    const after = lockLink.after;
    lockLink.after = null;
    if(after && m.done === after.op) after.fn();
    if(state.view === 'lock') render();
    return;
  }
  const w = lockLink.waits.get(m.id);
  if(!w) return;
  lockLink.waits.delete(m.id);
  if(m.ok) w.resolve(m.data); else w.reject(new Error(m.error || 'نشد'));
}
function lockAsk(op, args = {}){
  if(!lockLink.port) return Promise.reject(new Error('به گوشی وصل نیست'));
  return new Promise((resolve, reject) => {
    const id = ++lockLink.seq;
    // a port whose app side is gone (the app was updated or killed under the page) never answers
    const timer = setTimeout(() => { if(lockLink.waits.has(id)) lockLost(); }, op === 'apps' ? 30000 : 8000);
    lockLink.waits.set(id, { resolve:v => { clearTimeout(timer); resolve(v); }, reject:e => { clearTimeout(timer); reject(e); } });
    lockLink.port.postMessage(JSON.stringify({ id, op, args }));
  });
}
// the channel went dead: forget it and offer to reconnect (lockConnectCard)
function lockLost(){
  const waits = [...lockLink.waits.values()];
  Object.assign(lockLink, { port:null, state:null, after:null, gaveUp:true });
  lockLink.waits.clear();
  waits.forEach(w => w.reject(new Error('گوشی جواب نداد')));
  state.lockDlg = null;
  if(state.view === 'lock') render();
}
function lockSetState(s){ lockLink.state = s; lockLink.at = Date.now(); }
async function lockRefresh(){
  try{ lockSetState(await lockAsk('state')); }catch(_e){ return; }
  if(state.view === 'lock') render();
}
const lockIntent = path => 'intent://lock' + (path ? '/' + path : '') + '#Intent;scheme=madar;package=app.madar;S.browser_fallback_url=' + encodeURIComponent(LOCK_APK) + ';end';
// the harness stands in for the phone here (tests/ui-harness/mock.js)
const lockOpen = path => window.__lockOpen ? window.__lockOpen(path) : (location.href = lockIntent(path));

/* A change: 'done', 'password' (the phone's sheet took over; `after` runs once it's through) or 'error'. */
async function lockDo(op, args = {}, after){
  let d;
  try{ d = await lockAsk(op, args); }catch(e){ showSaveError(e.message); return 'error'; }
  if(d && d.needPassword){
    if(d.waitMs > 0){ showSaveError(`چند بار اشتباه زدی؛ ${lockSpan(d.waitMs)} دیگه دوباره امتحان کن`); return 'error'; }
    lockLink.after = after ? { op, fn:after } : null;
    lockOpen('password');
    return 'password';
  }
  lockSetState(d);
  if(after) after();
  render();
  return 'done';
}

// the view came up / went away (navigateTo)
function lockEnter(){
  lockLink.gaveUp = false;
  if(lockLink.port) lockRefresh();
}
function lockLeave(){
  state.lockDlg = null;
  lockLink.after = null;
  if(lockLink.port) lockAsk('leave').catch(() => {});
}
document.addEventListener('visibilitychange', () => {
  if(document.visibilityState === 'visible' && state.view === 'lock') lockRefresh();
});
// «تا ساعت …» and today's minutes move on while the page is open
setInterval(() => { if(state.view === 'lock' && document.visibilityState === 'visible' && !state.lockDlg) lockRefresh(); }, 30000);
// no channel a few seconds after the view opened: say so and offer to reconnect
function lockWatchConnect(){
  if(lockLink.port || lockLink.gaveUp || lockLink.timer) return;
  lockLink.timer = setTimeout(() => {
    lockLink.timer = null;
    if(lockLink.port) return;
    lockLink.gaveUp = true;
    if(state.view === 'lock') render();
  }, 5000);
}

/* ---------- times: the phone's clock (network time) shown on this one ---------- */
const lockNow = () => lockLink.state.now + (Date.now() - lockLink.at);
function lockTime(at){
  const d = new Date(Date.now() + (at - lockNow()));
  return fd(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
}
const lockClock = m => fd(`${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
function lockSpan(ms){
  const m = Math.ceil(ms / 60000);
  if(m < 60) return `${fd(m)} دقیقه`;
  if(m < 1440) return `${fd(Math.ceil(m / 60))} ساعت`;
  return `${fd(Math.ceil(m / 1440))} روز`;
}
const LOCK_MODES = [['ALWAYS', 'همیشه بسته'], ['LIMIT', 'سقف روزانه'], ['HOURS', 'ساعت باز']];
// an app store can also stay open for everything but getting a new app (the app sends which: 1.16+)
const lockModesFor = r => r.kind === 'APP' && (lockLink.state.stores || []).includes(r.target)
  ? [LOCK_MODES[0], ['NO_INSTALL', 'بدون نصب تازه'], ...LOCK_MODES.slice(1)] : LOCK_MODES;
// a rule keeps when it is closed; the page always says when it is open
const lockOpenHours = r => `باز ${lockClock(r.to)} تا ${lockClock(r.from)}`;
function lockDescribe(r){
  if(r.mode === 'NO_INSTALL') return 'بدون نصب تازه';
  if(r.mode === 'LIMIT') return `${fd(r.usedMin)} از ${fd(r.minutes)} دقیقه`;
  if(r.mode === 'HOURS') return r.from === r.to ? 'همیشه' : lockOpenHours(r);
  return 'همیشه';
}

/* ---------- actions ---------- */
function lockOpenDlg(dlg){ state.lockDlg = dlg; render(); }
function lockCloseDlg(){ state.lockDlg = null; render(); }
// several always-open apps at once, for one password: an app from 1.26 on (versionCode 28) takes a list
const lockManyAlways = () => lockLink.code >= 28;
// the closed hours more than half of the list shares («ساعت همه»), or null
function lockSharedHours(){
  const rules = lockLink.state.rules.filter(r => r.mode !== 'NO_INSTALL');
  return rules.find(r => r.mode === 'HOURS' && r.from !== r.to
    && rules.filter(o => o.mode === 'HOURS' && o.from === r.from && o.to === r.to).length * 2 > rules.length) || null;
}
// a new app or site starts with those hours, else always closed; the dialog shows it and it can be changed there
function lockNewRule(){
  const h = lockSharedHours();
  return { mode: h ? 'HOURS' : 'ALWAYS', minutes:20, from: h ? h.from : 22 * 60, to: h ? h.to : 7 * 60 };
}
function lockAddApp(purpose){
  lockOpenDlg({ kind:'apps', purpose, q:'', picked:[] });
  if(!lockLink.apps) lockAsk('apps').then(d => { lockLink.apps = d.apps; render(); }, e => showSaveError(e.message));
}
function lockPickApp(pkg){
  const app = (lockLink.apps || []).find(a => a.pkg === pkg);
  if(!app) return;
  if(state.lockDlg.purpose === 'always'){
    if(lockManyAlways()){
      const picked = state.lockDlg.picked;
      const i = picked.indexOf(pkg);
      if(i >= 0) picked.splice(i, 1); else picked.push(pkg);
      render();
      return;
    }
    state.lockDlg = null;
    lockDo('always.add', { pkg });
    return;
  }
  if(lockLink.state.rules.some(r => r.key === 'APP:' + pkg)){ showSaveError('این اپ توی فهرست هست'); return; }
  lockOpenDlg({ kind:'rule', isNew:true, rule:{ kind:'APP', target:pkg, label:app.label, icon:app.icon, ...lockNewRule() } });
}
async function lockAddAlways(){
  const pkgs = state.lockDlg.picked.slice();
  if(!pkgs.length) return;
  if(await lockDo('always.add', { pkgs }) !== 'error') lockCloseDlg();
}
async function lockSiteNext(){
  const dlg = state.lockDlg;
  try{
    const { host } = await lockAsk('site', { text:dlg.text });
    lockOpenDlg({ kind:'rule', isNew:true, rule:{ kind:'SITE', target:host, label:host, ...lockNewRule() } });
  }catch(e){ dlg.error = e.message; render(); }
}
function lockEditRule(i){
  const r = lockLink.state.rules[i];
  if(!r) return;
  lockOpenDlg({ kind:'rule', isNew:false, rule:{ ...r, minutes:r.minutes || 20, from:r.mode === 'HOURS' ? r.from : 22 * 60, to:r.mode === 'HOURS' ? r.to : 7 * 60 } });
}
function lockRuleSet(key, value){
  const r = state.lockDlg.rule || state.lockDlg; // the «hours» dialog keeps its two times itself
  if(key === 'minutes') r.minutes = parseInt(toEnDigits(value), 10) || 0;
  else if(key === 'from' || key === 'to'){ const [h, m] = String(value).split(':').map(Number); if(!isNaN(h)) r[key] = h * 60 + (m || 0); }
  else { r[key] = value; render(); }
}
async function lockSaveRule(){
  const { rule, isNew } = state.lockDlg;
  if(rule.mode === 'LIMIT' && !(rule.minutes >= 1 && rule.minutes <= 1440)){ showSaveError('سقف روزانه بین ۱ تا ۱۴۴۰ دقیقه'); return; }
  if(rule.mode === 'HOURS' && rule.from === rule.to){ showSaveError('شروع و پایان یکیه'); return; }
  const res = await lockDo('rule.put', { isNew, rule:{ kind:rule.kind, target:rule.target, label:rule.label, mode:rule.mode, minutes:rule.minutes, from:rule.from, to:rule.to } });
  if(res !== 'error') lockCloseDlg();
}
/* the same open hours for many closed apps and sites at once, for one password: an app from 1.36 on (versionCode 38).
   The user picks when they are OPEN; a rule keeps when it is closed, so the two ends swap. */
const lockManyRules = () => lockLink.code >= 38;
// i: only the rules sharing the hours of rule i are ticked
function lockAllHours(i){
  const rules = lockLink.state.rules;
  const group = rules[i];
  const had = group || lockSharedHours() || rules.find(r => r.mode === 'HOURS' && r.from !== r.to);
  // «بدون نصب تازه» is open already and would lose its guard: only when ticked by hand
  lockOpenDlg({ kind:'hours', from: had ? had.to : 9 * 60, to: had ? had.from : 15 * 60, picked:rules.filter(r => group ? r.mode === 'HOURS' && r.from === group.from && r.to === group.to : r.mode !== 'NO_INSTALL').map(r => r.key) });
}
function lockHoursPick(key){
  const picked = state.lockDlg.picked, i = picked.indexOf(key);
  if(i >= 0) picked.splice(i, 1); else picked.push(key);
  render();
}
async function lockSaveHours(){
  const { from, to, picked } = state.lockDlg;
  if(from === to){ showSaveError('شروع و پایان یکیه'); return; }
  const old = lockLink.state.rules.filter(r => picked.includes(r.key));
  if(!old.length) return;
  const undo = () => showUndoToast(`ساعت ${fd(old.length)} مورد عوض شد`, () => lockDo('rules.put', { rules:old.map(({ key, mode, minutes, from, to }) => ({ key, mode, minutes, from, to })) }));
  if(await lockDo('rules.put', { rules:old.map(r => ({ key:r.key, mode:'HOURS', from:to, to:from })) }, undo) !== 'error') lockCloseDlg();
}
async function lockRemoveRule(){
  const old = state.lockDlg.rule;
  const undo = () => showUndoToast(`${old.label} از فهرست برداشته شد`, () => lockDo('rule.put', { isNew:true, rule:{ kind:old.kind, target:old.target, label:old.label, mode:old.mode, minutes:old.minutes, from:old.from, to:old.to } }));
  const res = await lockDo('rule.remove', { key:old.key }, undo);
  if(res !== 'error') lockCloseDlg();
}
function lockRemoveAlways(pkg){
  const app = lockLink.state.alwaysOpen.find(a => a.pkg === pkg);
  lockDo('always.remove', { pkg }, () => showUndoToast(`${app ? app.label : pkg} از بازها برداشته شد`, () => lockDo('always.add', { pkg })));
}
async function lockPhoneNow(){
  const n = parseInt(toEnDigits(String(state.lockDlg.minutes)), 10);
  if(!(n >= 1 && n <= 1440)){ showSaveError('بین ۱ تا ۱۴۴۰ دقیقه'); return; }
  if(await lockDo('phone.lock', { minutes:n }) !== 'error') lockCloseDlg();
}
async function lockOpenFor(minutes){
  state.lockDlg = null;
  await lockDo('open.for', { minutes });
}

/* ---------- «اول انگلیسی» ----------
   Until today's English is done the phone stays as in «قفل کل گوشی». The phone counts the minutes
   itself (android …/lock/English.kt): this page only tells it when the English page's timer starts and
   stops on this phone, and today's goal and rest day; a lower goal or a new rest day can't free today. */
const lockEnglishArgs = () => ({ goal:Math.min(180, Math.max(1, enHabitNow().goal)), rest:englishSettings().restDay });
const lockEnglish = () => (lockLink.state && lockLink.state.english) || null;
function lockEnglishSet(d){ lockSetState(d); if(state.view === 'lock') render(); }
// the page came up in the app: whatever changed in the English page meanwhile reaches the phone
function lockEnglishHello(){ lockAsk('state').then(d => { lockSetState(d); lockEnglishSync(); }, () => {}); }
function lockEnglishSync(){
  const en = lockEnglish();
  if(!lockLink.port || !en || !en.on || !englishTableReady) return;
  const a = lockEnglishArgs();
  if(a.goal <= en.goal && a.rest === (en.restNext != null ? en.restNext : en.rest)) return;
  lockAsk('english.sync', a).then(lockEnglishSet, () => {});
}
// the English page's timer, on this phone (enStartSession / enFinishSession)
function lockEnglishRun(op, minutes){
  if(!lockLink.port || !englishTableReady) return;
  lockAsk(op === 'start' ? 'english.start' : 'english.stop', op === 'start' ? { ...lockEnglishArgs(), minutes } : {}).then(lockEnglishSet, () => {});
}
// what the phone still waits for today, in minutes (the timer asks for at least that much)
function lockEnglishLeft(){
  const en = lockEnglish();
  return en && en.on && en.closed && !en.running ? Math.max(0, en.goal - en.doneMin) : 0;
}
async function lockEnglishOn(){
  if(!englishTableReady){ showSaveError('صفحهٔ انگلیسی هنوز بار نشده؛ چند ثانیه دیگه دوباره بزن'); return; }
  await lockDo('english.on', { ...lockEnglishArgs(), top:!!state.lockEnTop, count:lockEnCount(lockEnglish()) });
}
/* what it closes: the whole phone, or only the N apps used most lately (android …/lock/Usage.kt; N one of
   en.counts, from app 1.27 — 1.26 has ten and no choice); chosen before turning it on, changed after with
   english.scope (everything → the most used, or fewer of them, asks for the password) */
const lockEnCount = en => state.lockEnCount || (en && en.count) || 10;
function lockEnglishScope(top, count){
  const en = lockEnglish();
  if(count === undefined) count = en && en.on ? (en.count || 10) : lockEnCount(en);
  if(!en || !en.on){ state.lockEnTop = top; state.lockEnCount = count; render(); return; }
  if(!!en.top !== top || (top && en.count !== undefined && en.count !== count)) lockDo('english.scope', { top, count });
}

/* ---------- pieces ---------- */
function lockAppIcon(src, size = 'w-9 h-9'){
  return src ? `<img src="${ea(src)}" alt="" class="${size} rounded-xl shrink-0">`
    : `<div class="${size} rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center text-slate-500 shrink-0">${fa('mobile-screen', 'text-xs')}</div>`;
}
const lockSiteIcon = (size = 'w-9 h-9') => `<div class="${size} rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 shrink-0">${fa('globe', 'text-xs')}</div>`;
const lockBtn = (label, onclick, primary) => primary
  ? `<button type="button" onclick="${onclick}" class="w-full py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-[10px] font-black shadow-lg shadow-indigo-900/20 transition-all">${label}</button>`
  : `<button type="button" onclick="${onclick}" class="w-full py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-[10px] font-black border border-slate-700 transition-all">${label}</button>`;
function lockCard(title, icon, inner, mob, tone = ''){
  return `
    <div class="${mob ? 'bg-slate-900 rounded-3xl p-5' : 'bg-slate-950 rounded-3xl p-6'} border ${tone || 'border-slate-800'}">
      <h3 class="text-xs font-black text-white uppercase tracking-widest flex items-center gap-2 mb-4">${fa(icon, 'text-indigo-500')} ${title}</h3>
      ${inner}
    </div>`;
}

// No channel. An app from before the channel (≤ 1.4, its own page instead of this view) never says hello,
// so on a device where none ever came the app is most likely too old: offer the newest one first.
function lockConnectCard(mob){
  let known = '';
  try{ known = localStorage.getItem(LOCK_APP_KEY) || ''; }catch(_e){}
  // 'reconnect': the app (1.9+) starts the page from scratch even when it thinks the line is up
  const inner = !lockLink.gaveUp
    ? `<p class="text-[11px] font-bold text-slate-500 flex items-center gap-2">${fa('circle-notch', 'fa-spin')} در حال وصل شدن به گوشی…</p>`
    : (known
      ? `<p class="text-[11px] text-slate-400 leading-relaxed mb-4">اگه مدار تازه آپدیت شده یا مدتی بسته بوده، یه بار دوباره وصلش کن.</p>${lockBtn('دوباره وصل شو', "lockOpen('reconnect')", true)}`
      : `<p class="text-[11px] text-slate-400 leading-relaxed mb-4">اپ مدار روی گوشیت قدیمیه. نسخهٔ تازه رو نصب کن، بعد «دوباره وصل شو» رو بزن.</p>
        <div class="space-y-3">${lockBtn('نصب نسخهٔ تازه', "location.href=LOCK_APK", true)}${lockBtn('دوباره وصل شو', "lockOpen('reconnect')")}</div>`);
  return lockCard(lockLink.gaveUp ? 'به گوشی وصل نشد' : 'قفل', lockLink.gaveUp ? 'plug-circle-xmark' : 'lock', inner, mob);
}
// only the steps still to do; gone once all three are on
function lockSetupCard(st, mob){
  const steps = [['اجازهٔ دیدن پنجره‌ها', st.service, 'a11y'], ['جلوگیری از حذف', st.admin, 'admin'], ['رمز، دست یه نفر دیگه', st.password, 'new-password']].filter(([, done]) => !done);
  if(!steps.length) return '';
  return lockCard(st.service ? 'مونده تا قفل کامل بشه' : 'قفل هنوز روشن نیست', 'power-off', `
    <div class="-my-2">${steps.map(([title, , path]) => `
      <div class="flex items-center gap-3 py-2">
        <p class="flex-1 text-xs font-bold text-slate-300">${title}</p>
        <button type="button" onclick="lockOpen('${path}')" class="px-4 py-2 bg-indigo-600 text-white rounded-xl text-[10px] font-black shadow-lg shadow-indigo-900/20 shrink-0">روشن کن</button>
      </div>`).join('')}</div>
    ${st.service ? '' : `
      <p class="text-[10px] text-slate-500 leading-relaxed mt-4">اگه اندروید نوشت <bdi dir="ltr">App was denied access</bdi>: «اطلاعات اپ» رو بزن، از ⋮ بالای صفحه <bdi dir="ltr">Allow restricted settings</bdi> رو بزن، برگرد و دوباره «روشن کن». فقط یه باره.</p>
      <div class="mt-3">${lockBtn('اطلاعات اپ', "lockOpen('appinfo')")}</div>`}`, mob, 'border-indigo-500/30');
}
/* ---------- what is closed now ---------- */
const lockMinute = () => { const d = new Date(lockNow()); return d.getHours() * 60 + d.getMinutes(); };
// as the phone decides it (Rules.kt, Rule.closed)
function lockClosedNow(r, m = lockMinute()){
  if(lockNow() < lockLink.state.openUntil || r.mode === 'NO_INSTALL') return false;
  if(r.mode === 'LIMIT') return r.usedMin >= r.minutes;
  if(r.mode === 'HOURS' && r.from !== r.to) return r.from < r.to ? m >= r.from && m < r.to : m >= r.from || m < r.to;
  return true;
}
// the next time the hours close or open something: «ساعت ۱۵:۰۰، ۶ مورد بسته می‌شه»
function lockNextChange(rules){
  const m = lockMinute(), at = new Map();
  rules.filter(r => r.mode === 'HOURS' && r.from !== r.to).forEach(r => {
    const closed = lockClosedNow(r, m), t = closed ? r.to : r.from, wait = (t - m + 1440) % 1440 || 1440;
    const k = wait * 2 + (closed ? 1 : 0);
    at.set(k, { t, closed, n:(at.get(k) ? at.get(k).n : 0) + 1 });
  });
  if(!at.size) return '';
  const { t, closed, n } = at.get(Math.min(...at.keys()));
  return `ساعت ${lockClock(t)}، ${fd(n)} مورد ${closed ? 'باز' : 'بسته'} می‌شه`;
}
/* The top of the page: what the phone is doing right now, and the two things done from here. What wins is the
   phone's own order (LockService.hit): opened for a while, the whole phone, «اول انگلیسی», then the list. */
function lockNowCard(st, mob){
  if(!st.service) return '';
  const now = lockNow(), en = st.english, rules = st.rules.filter(r => r.mode !== 'NO_INSTALL');
  const n = rules.filter(r => lockClosedNow(r)).length;
  const phoneBtn = lockBtn(`${fa('lock', 'ml-1')} قفل کل گوشی`, "lockOpenDlg({ kind:'phone', minutes:30 })", true);
  const openBtn = st.password ? lockBtn(`${fa('lock-open', 'ml-1')} باز کردن موقت`, "lockOpenDlg({ kind:'openFor' })") : '';
  let icon = n ? 'lock' : 'lock-open', tone = n ? 'text-indigo-400 bg-indigo-500/10 border-indigo-500/20' : 'text-emerald-400 bg-emerald-500/10 border-emerald-500/10';
  let title = !rules.length ? 'هنوز چیزی نبستی' : !n ? 'الان همه‌چیز بازه' : n === rules.length ? `هر ${fd(n)} مورد بسته‌ست` : `${fd(n)} از ${fd(rules.length)} مورد بسته‌ست`;
  let sub = lockNextChange(rules), extra = '', btns = [phoneBtn, openBtn];
  if(now < st.openUntil){
    icon = 'lock-open'; tone = 'text-amber-400 bg-amber-500/10 border-amber-500/20';
    title = `همه‌چیز تا ${lockTime(st.openUntil)} بازه`; sub = 'بعدش خودش دوباره بسته می‌شه';
    btns = [lockBtn('همین الان ببند', "lockDo('open.close')", true)];
  } else if(now < st.lockUntil){
    icon = 'mobile-screen-button'; tone = 'text-indigo-400 bg-indigo-500/10 border-indigo-500/20';
    title = `کل گوشی تا ${lockTime(st.lockUntil)} قفله`; sub = '';
    btns = [lockBtn('باز کردن گوشی', "lockDo('phone.unlock')")];
  } else if(en && en.on && en.closed && !en.restToday){
    icon = 'language'; tone = 'text-amber-400 bg-amber-500/10 border-amber-500/20';
    title = en.running ? 'تایمر انگلیسی روشنه' : en.top && en.apps ? 'اپ‌های پرکار بسته‌ان' : 'گوشی بسته‌ست';
    sub = `انگلیسی امروز: ${fd(en.doneMin)} از ${fd(en.goal)} دقیقه`;
    extra = `<div class="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden mt-4"><div class="bg-amber-500 h-full rounded-full" style="width:${Math.max(3, Math.min(100, Math.round(en.doneMin / en.goal * 100)))}%"></div></div>`;
    extra += `<div class="mt-4">${lockBtn(en.running ? 'برگرد به تایمر' : 'شروع انگلیسی', "navigateTo('english')", true)}</div>`;
    // with only the most used apps closed, locking the rest is still a step further
    btns = [en.top && en.apps ? lockBtn(`${fa('lock', 'ml-1')} قفل کل گوشی`, "lockOpenDlg({ kind:'phone', minutes:30 })") : '', openBtn];
  }
  btns = btns.filter(Boolean);
  const stops = lockStops(st);
  return `
    <section class="${mob ? 'bg-slate-900 p-5' : 'bg-slate-950 p-6'} rounded-3xl border border-slate-800">
      <div class="flex items-center gap-4">
        <span class="w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${tone}">${fa(icon, 'text-lg')}</span>
        <div class="flex-1 min-w-0">
          <p class="text-lg font-black text-white leading-relaxed">${title}</p>
          ${sub ? `<p class="text-xs font-bold text-slate-400 mt-0.5">${sub}</p>` : ''}
        </div>
      </div>
      ${extra}
      ${btns.length ? `<div class="grid ${btns.length > 1 ? 'grid-cols-2' : 'grid-cols-1'} gap-3 mt-6">${btns.join('')}</div>` : ''}
      ${stops ? `<p class="text-[10px] font-bold text-slate-500 text-center mt-4">${stops}</p>` : ''}
    </section>`;
}

/* ---------- the list, grouped by when things are open ---------- */
// the day from right (00) to left (24): the open part lit, a line where it is now
function lockDay(r){
  const at = m => (m / 14.4).toFixed(2), open = r.to < r.from ? [[r.to, r.from]] : [[r.to, 1440], [0, r.from]];
  const label = m => `<span style="right:${Math.min(94, Math.max(6, m / 14.4))}%">${lockClock(m)}</span>`;
  return `
    <div class="lk-day" aria-hidden="true">
      <div class="lk-day-bar">${open.filter(([a, b]) => b > a).map(([a, b]) => `<i style="right:${at(a)}%;width:${at(b - a)}%"></i>`).join('')}</div>
      <b style="right:${at(lockMinute())}%"></b>
      <div class="lk-day-at">${label(r.to)}${label(r.from)}</div>
    </div>`;
}
function lockGroups(rules){
  const groups = new Map();
  rules.forEach((r, i) => {
    const mode = r.mode === 'HOURS' && r.from === r.to ? 'ALWAYS' : r.mode;
    const key = mode === 'HOURS' ? `HOURS${r.from}-${r.to}` : mode;
    if(!groups.has(key)) groups.set(key, { key, mode, rows:[] });
    groups.get(key).rows.push([r, i]);
  });
  const order = ['HOURS', 'LIMIT', 'ALWAYS', 'NO_INSTALL'];
  groups.forEach(g => g.rows.sort(([a], [b]) => (a.kind === 'SITE') - (b.kind === 'SITE')));
  return [...groups.values()].sort((a, b) => order.indexOf(a.mode) - order.indexOf(b.mode) || b.rows.length - a.rows.length);
}
function lockGroupCard(g, mob){
  const [first, firstAt] = g.rows[0];
  const title = { HOURS:lockOpenHours(first), LIMIT:'سقف روزانه', ALWAYS:'همیشه بسته', NO_INSTALL:'بدون نصب تازه' }[g.mode];
  const closed = lockClosedNow(first);
  const chip = g.mode !== 'HOURS' ? '' : `<span class="text-[9px] font-black ${closed ? 'text-indigo-400 bg-indigo-500/10 border-indigo-500/20' : 'text-emerald-400 bg-emerald-500/10 border-emerald-500/10'} px-2 py-0.5 rounded-full border shrink-0">${closed ? 'الان بسته' : 'الان باز'}</span>`;
  const edit = g.mode === 'HOURS' && lockManyRules()
    ? `<button type="button" onclick="lockAllHours(${firstAt})" aria-label="عوض کردن این ساعت" class="w-8 h-8 flex items-center justify-center text-slate-400 bg-slate-800 rounded-lg border border-slate-700 shrink-0">${fa('pen', 'text-[10px]')}</button>` : '';
  const name = r => `<span class="block text-[11px] font-black text-slate-200 truncate text-right" dir="auto">${esc(r.label)}</span>`;
  const mark = r => r.kind === 'APP' ? lockAppIcon(r.icon, 'w-7 h-7') : lockSiteIcon('w-7 h-7');
  const tile = 'flex items-center gap-2 p-2 min-w-0 text-right rounded-xl border border-slate-800 hover:border-indigo-500/40 transition-all ' + (mob ? 'bg-slate-950' : 'bg-slate-900');
  const body = g.mode === 'LIMIT'
    ? `<div class="space-y-2">${g.rows.map(([r, i]) => { const full = r.usedMin >= r.minutes; return `
        <button type="button" onclick="lockEditRule(${i})" class="w-full ${tile}">${mark(r)}
          <span class="flex-1 min-w-0">
            <span class="flex items-center justify-between gap-2"><span class="min-w-0">${name(r)}</span><span class="text-[10px] font-bold ${full ? 'text-rose-400' : 'text-slate-400'} shrink-0">${lockDescribe(r)}</span></span>
            <span class="block w-full bg-slate-800 h-1.5 rounded-full overflow-hidden mt-1.5"><span class="block h-full rounded-full ${full ? 'bg-rose-500' : 'bg-emerald-500'}" style="width:${Math.max(2, Math.min(100, r.usedMin / r.minutes * 100))}%"></span></span>
          </span>
        </button>`; }).join('')}</div>`
    : `<div class="grid ${mob ? 'grid-cols-2' : 'grid-cols-3'} gap-2">${g.rows.map(([r, i]) => `<button type="button" onclick="lockEditRule(${i})" class="${tile}">${mark(r)}<span class="flex-1 min-w-0">${name(r)}</span></button>`).join('')}</div>`;
  return `
    <section class="${mob ? 'bg-slate-900 p-4' : 'bg-slate-950 p-5'} rounded-3xl border border-slate-800">
      <div class="flex items-center gap-2 mb-3">
        <h3 class="text-sm font-black text-white">${title}</h3>
        ${chip}
        <span class="flex-1 text-left text-[10px] font-bold text-slate-500">${fd(g.rows.length)} مورد</span>
        ${edit}
      </div>
      ${g.mode === 'HOURS' ? lockDay(first) : ''}
      ${body}
    </section>`;
}
function lockListSection(st, mob){
  const add = (icon, label, onclick) => `<button type="button" onclick="${onclick}" class="py-3 flex items-center justify-center gap-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-[10px] font-black border border-slate-700 transition-all">${fa(icon, 'text-indigo-400')} ${label}</button>`;
  const tools = [add('plus', 'اپ', "lockAddApp('rule')"), add('plus', 'سایت', "lockOpenDlg({ kind:'site', text:'' })"),
    ...(lockManyRules() && st.rules.length > 1 ? [add('clock', 'ساعت همه', 'lockAllHours()')] : [])];
  return `
    <div class="space-y-3">
      <h2 class="text-sm font-black text-white px-1">اپ‌ها و سایت‌ها</h2>
      <div class="grid ${tools.length > 2 ? 'grid-cols-3' : 'grid-cols-2'} gap-2">${tools.join('')}</div>
      ${st.rules.length ? lockGroups(st.rules).map(g => lockGroupCard(g, mob)).join('')
        : `<p class="py-8 text-[11px] font-bold text-slate-500 text-center border border-dashed border-slate-800 rounded-3xl">اپ یا سایتی رو که می‌خوای بسته بشه اضافه کن</p>`}
    </div>`;
}
// open through «قفل کل گوشی» and «اول انگلیسی»
function lockAlwaysCard(st, mob){
  return lockCard('همیشه باز', 'door-open', `
    <p class="text-[11px] text-slate-500 leading-relaxed">موقع «قفل کل گوشی» و «اول انگلیسی» هم باز می‌مونن.</p>
    <div class="flex flex-wrap gap-2 mt-4">${st.alwaysOpen.map(a => `
      <span class="flex items-center gap-2 p-1.5 max-w-full bg-slate-800 border border-slate-700 rounded-xl">${lockAppIcon(a.icon, 'w-6 h-6')}<span class="text-[10px] font-black text-slate-200 truncate" dir="auto">${esc(a.label)}</span><button type="button" onclick="lockRemoveAlways(this.dataset.pkg)" data-pkg="${ea(a.pkg)}" aria-label="برداشتن" class="w-7 h-7 flex items-center justify-center text-slate-500 hover:text-rose-400 shrink-0">${fa('xmark', 'text-[10px]')}</button></span>`).join('')}
      <button type="button" onclick="lockAddApp('always')" class="px-4 py-2.5 text-[10px] font-black text-indigo-400 border border-dashed border-slate-700 rounded-xl">${fa('plus', 'ml-1')} افزودن</button>
    </div>`, mob);
}
function lockEnglishCard(st, mob){
  const en = st.english;
  if(!en) return ''; // an app from before it (1.20 and older)
  // which apps: an app before 1.26 has no choice (no `top`) and closes the whole phone; 1.26 closes ten, 1.27 on lets you pick how many (`counts`)
  const top = en.on ? !!en.top : !!state.lockEnTop;
  const n = en.on ? (en.count || 10) : lockEnCount(en);
  const scope = en.top === undefined ? '' : `<div class="mt-4">${segmented([['all', 'کل گوشی'], ['top', en.counts ? 'اپ‌های پرکار' : `${fd(10)} اپ پرکار`]], top ? 'top' : 'all', v => `lockEnglishScope(${v === 'top'})`)}</div>
    ${top && en.counts ? `<div class="mt-2">${segmented(en.counts.map(c => [String(c), `${fd(c)} تا`]), String(n), v => `lockEnglishScope(true, ${Number(v)})`)}</div>` : ''}`;
  if(!en.on) return lockCard('اول انگلیسی', 'language', `
    <p class="text-[11px] text-slate-500 leading-relaxed">${top && en.top !== undefined ? `تا انگلیسی امروز تموم نشده، ${fd(n)} اپی که بیشترین وقتت رو می‌گیرن بسته می‌مونن. فهرست با استفاده‌ت عوض می‌شه و فقط وقتی گوشی بازه شمرده می‌شه.` : 'تا انگلیسی امروز تموم نشده، گوشی مثل «قفل کل گوشی» بسته می‌مونه.'} فقط تایمر جلسه‌ای که روی همین گوشی بزنی حساب می‌شه.</p>
    ${scope}
    <div class="mt-4">${lockBtn('روشن کن', 'lockEnglishOn()', true)}</div>`, mob);
  // while the phone waits for it, the top card has the progress and the way to start
  const [line, cls] = en.restToday ? ['امروز روز استراحته', 'text-slate-400']
    : !en.closed ? ['امروز انجام شد', 'text-emerald-400'] : [`روشنه، روزی ${fd(en.goal)} دقیقه`, 'text-slate-400'];
  return lockCard('اول انگلیسی', 'language', `
    <p class="text-[11px] font-black ${cls} leading-relaxed mb-2">${line}</p>
    ${en.restNext != null ? `<p class="text-[10px] text-slate-500 mt-3">روز استراحت از شنبهٔ بعد می‌شه ${WEEKDAYS_FA[en.restNext]}</p>` : ''}
    ${scope}
    ${en.top ? lockTopApps(en) : ''}
    <div class="mt-4">${lockBtn('خاموش کردن', "lockDo('english.off')")}</div>`, mob);
}
// the apps «اپ‌های پرکار» closes right now, or while there's under a day of use to go by, that everything is
function lockTopApps(en){
  if(en.learning || !en.apps) return `<p class="text-[10px] text-slate-500 leading-relaxed mt-3">مدار تا فردا یاد می‌گیره کدوم اپ‌ها بیشترین وقتت رو می‌گیرن؛ تا اون موقع کل گوشی بسته می‌شه.</p>`;
  if(!en.apps.length) return '';
  return `<div class="grid grid-cols-5 gap-x-2 gap-y-3 mt-4">${en.apps.map(a => `
    <div class="flex flex-col items-center gap-1 min-w-0">${lockAppIcon(a.icon, 'w-8 h-8')}<span class="w-full text-[9px] font-bold text-slate-500 text-center truncate" dir="auto">${esc(a.label)}</span></div>`).join('')}</div>`;
}
function lockPasswordCard(st, mob){
  if(!st.password) return '';
  const resetting = st.resetAt > 0;
  const row = (icon, title, onclick) => `<button type="button" onclick="${onclick}" class="w-full flex items-center gap-3 py-3 border-b border-slate-800/50 last:border-0 text-right">${fa(icon, 'w-4 text-center text-xs text-slate-500')}<span class="flex-1 text-xs font-bold text-slate-300">${title}</span>${fa('chevron-left', 'text-[10px] text-slate-600')}</button>`;
  return lockCard('رمز', 'key', `
    <div class="-my-2">
      ${resetting ? `<p class="text-[11px] font-black text-rose-400 py-3">رمز ${lockSpan(st.resetAt - lockNow())} دیگه برداشته می‌شه</p>${row('rotate-left', 'پشیمون شدم، رمز بمونه', "lockDo('reset.cancel')")}`
        : row('circle-question', 'رمز گم شده', "lockOpen('reset')")}
      ${row('power-off', 'خاموش کردن قفل', "lockDo('off')")}
    </div>`, mob);
}

/* ---------- pages ---------- */
function lockStatusPill(st){
  if(!st) return '';
  const on = st.service;
  return `<span class="text-[9px] font-black ${on ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/10' : 'text-slate-400 bg-slate-800 border-slate-700'} px-2 py-0.5 rounded-full border">${on ? 'روشن' : 'خاموش'}</span>`;
}
const lockStops = st => st && st.stops > 0 ? `امروز ${fd(st.stops)} بار جلوت رو گرفت` : '';
function renderLockMobile(){
  const st = lockLink.state;
  if(!st) lockWatchConnect();
  return `
    ${mobHeader(`<div class="flex items-center gap-3"><div class="w-9 h-9 bg-indigo-500/10 rounded-xl flex items-center justify-center text-indigo-400 border border-indigo-500/20">${fa('lock', 'text-sm')}</div><h1 class="text-lg font-black text-white">قفل</h1>${lockStatusPill(st)}</div>`)}
    <main class="safe-area-bottom px-4 pt-4 space-y-6">
      ${renderStatusBars()}
      ${!st ? lockConnectCard(true) : `
        ${lockSetupCard(st, true)}
        ${lockNowCard(st, true)}
        ${lockListSection(st, true)}
        ${lockEnglishCard(st, true)}
        ${lockAlwaysCard(st, true)}
        ${lockPasswordCard(st, true)}`}
    </main>`;
}
function renderLockDesktop(){
  const st = lockLink.state;
  if(!st) lockWatchConnect();
  const header = deskHeader({ icon:'lock', title:'قفل', sub:'بستن اپ‌ها و سایت‌ها روی گوشی' });
  const body = !st ? `<div class="max-w-md mx-auto">${lockConnectCard(false)}</div>` : `
    <div class="max-w-6xl mx-auto grid grid-cols-12 gap-8">
      <div class="col-span-8 space-y-6">
        ${lockSetupCard(st, false)}
        ${lockNowCard(st, false)}
        ${lockListSection(st, false)}
      </div>
      <div class="col-span-4 space-y-6">
        ${lockEnglishCard(st, false)}
        ${lockAlwaysCard(st, false)}
        ${lockPasswordCard(st, false)}
      </div>
    </div>`;
  return deskMain({ header, body });
}

/* ---------- dialogs ---------- */
const lockTick = on => on
  ? `<span class="w-5 h-5 bg-indigo-600 text-white rounded-md flex items-center justify-center shrink-0">${fa('check', 'text-[10px]')}</span>`
  : '<span class="w-5 h-5 border border-slate-700 bg-slate-950 rounded-md shrink-0"></span>';
const lockTimeField = (o, key, label) => field(label, `<input type="time" id="lock-${key}" value="${String(Math.floor(o[key] / 60)).padStart(2, '0')}:${String(o[key] % 60).padStart(2, '0')}" onchange="lockRuleSet('${key}', this.value)" class="${inputCls}" dir="ltr">`);
function lockOverlays(){
  const dlg = state.lockDlg;
  if(!dlg || state.view !== 'lock' || !lockLink.state) return '';
  const close = 'lockCloseDlg()';
  if(dlg.kind === 'apps'){
    const q = (dlg.q || '').trim().toLowerCase();
    // always-open, several at once: a tick on each picked one; the ones already open stay out of the list
    const many = dlg.purpose === 'always' && lockManyAlways();
    const already = new Set(many ? lockLink.state.alwaysOpen.map(a => a.pkg) : []);
    const apps = (lockLink.apps || []).filter(a => !already.has(a.pkg) && (!q || a.label.toLowerCase().includes(q)));
    const tick = pkg => many ? lockTick(dlg.picked.includes(pkg)) : '';
    const list = !lockLink.apps ? `<p class="py-6 text-[11px] font-bold text-slate-500 flex items-center justify-center gap-2">${fa('circle-notch', 'fa-spin')} در حال گرفتن فهرست اپ‌ها…</p>`
      : apps.length ? `<div class="-mx-2">${apps.map(a => `<button type="button" onclick="lockPickApp(this.dataset.pkg)" data-pkg="${ea(a.pkg)}" class="w-full flex items-center gap-3 px-2 py-2.5 rounded-xl hover:bg-slate-900 active:bg-slate-900 text-right">${lockAppIcon(a.icon)}<span class="flex-1 text-xs font-black text-slate-200 truncate" dir="auto">${esc(a.label)}</span>${tick(a.pkg)}</button>`).join('')}</div>`
      : `<p class="py-6 text-[11px] font-bold text-slate-600 text-center">اپی با این اسم نیست</p>`;
    const n = many ? dlg.picked.length : 0;
    return renderDialog({ title: dlg.purpose === 'always' ? `کدوم ${many ? 'اپ‌ها' : 'اپ'} موقع قفل باز ${many ? 'بمونن' : 'بمونه'}؟` : 'کدوم اپ بسته بشه؟', onClose:close, body:`
      <input type="text" id="lock-app-q" dir="auto" placeholder="جستجو" value="${ea(dlg.q)}" oninput="state.lockDlg.q=this.value; render()" class="${inputCls}">
      ${list}`,
      ...(many ? { footer: dlgPrimary(n ? `افزودن ${fd(n)} اپ` : 'افزودن', 'lockAddAlways()', n ? '' : 'disabled') + dlgSecondary('بی‌خیال', close) } : {}) });
  }
  if(dlg.kind === 'site') return renderDialog({ title:'آدرس سایت', onClose:close, body:`
      <input type="url" id="lock-site" dir="ltr" placeholder="youtube.com" value="${ea(dlg.text)}" oninput="state.lockDlg.text=this.value; state.lockDlg.error=''" onkeydown="if(event.key==='Enter'){event.preventDefault(); lockSiteNext();}" class="${inputCls} text-left">
      ${dlg.error ? `<p class="text-[11px] font-bold text-rose-400 px-1 -mt-3">${esc(dlg.error)}</p>` : ''}`,
    footer: dlgPrimary('بعدی', 'lockSiteNext()') + dlgSecondary('بی‌خیال', close) });
  if(dlg.kind === 'rule'){
    const r = dlg.rule;
    return renderDialog({ title:`<span class="flex items-center gap-3">${r.kind === 'APP' ? lockAppIcon(r.icon, 'w-8 h-8') : lockSiteIcon('w-8 h-8')}<span dir="auto">${esc(r.label)}</span></span>`, onClose:close, body:`
      ${(modes => segmented(modes, r.mode, m => `lockRuleSet('mode', '${m}')`, modes.length > 3 && !isDesk() ? 'grid-cols-2' : ''))(lockModesFor(r))}
      ${r.mode === 'NO_INSTALL' ? '<p class="text-[11px] text-slate-500 leading-relaxed px-1">خودش بازه، با اشتراک‌ها و به‌روزرسانی‌ها؛ هر برنامهٔ تازه‌ای که ازش نصب بشه (حتی از سایتش) همون لحظه بسته می‌شه و باز کردنش رمز می‌خواد.</p>' : ''}
      ${r.mode === 'LIMIT' ? field('چند دقیقه در روز؟', `<input type="text" inputmode="numeric" id="lock-minutes" value="${ea(fd(r.minutes))}" oninput="lockRuleSet('minutes', this.value)" class="${inputCls}">`) : ''}
      ${r.mode === 'HOURS' ? `<div class="grid grid-cols-2 gap-3">${lockTimeField(r, 'to', 'باز از ساعت')}${lockTimeField(r, 'from', 'تا ساعت')}</div>` : ''}
      ${dlg.isNew ? '' : `<button type="button" onclick="lockRemoveRule()" class="w-full py-3 bg-rose-500/10 text-rose-400 rounded-xl text-[10px] font-black border border-rose-500/20">${fa('trash-can', 'ml-1')} برداشتن از فهرست</button>`}`,
      footer: dlgPrimary('ذخیره', 'lockSaveRule()') + dlgSecondary('بی‌خیال', close) });
  }
  if(dlg.kind === 'hours'){
    const n = dlg.picked.length;
    return renderDialog({ title:'کی باز باشن؟', onClose:close, body:`
      <div class="grid grid-cols-2 gap-3">${lockTimeField(dlg, 'from', 'باز از ساعت')}${lockTimeField(dlg, 'to', 'تا ساعت')}</div>
      <div class="-mx-2">${lockLink.state.rules.map(r => `<button type="button" onclick="lockHoursPick(this.dataset.key)" data-key="${ea(r.key)}" aria-pressed="${dlg.picked.includes(r.key)}" class="w-full flex items-center gap-3 px-2 py-2.5 rounded-xl hover:bg-slate-900 active:bg-slate-900 text-right">${r.kind === 'APP' ? lockAppIcon(r.icon) : lockSiteIcon()}<span class="flex-1 min-w-0"><span class="block text-xs font-black text-slate-200 truncate" dir="auto">${esc(r.label)}</span><span class="block text-[10px] font-bold text-slate-500 mt-0.5">${lockDescribe(r)}</span></span>${lockTick(dlg.picked.includes(r.key))}</button>`).join('')}</div>`,
      footer: dlgPrimary(n ? `ذخیره برای ${fd(n)} مورد` : 'ذخیره', 'lockSaveHours()', n ? '' : 'disabled') + dlgSecondary('بی‌خیال', close) });
  }
  if(dlg.kind === 'phone') return renderDialog({ title:'چند دقیقه قفل باشه؟', onClose:close, body:`
      <p class="text-[11px] text-slate-500 leading-relaxed px-1">تماس، پیامک، مخاطبین، ساعت، نقشه و مدار باز می‌مونن، با «همیشه باز»ها.</p>
      <input type="text" inputmode="numeric" id="lock-phone-min" value="${ea(fd(dlg.minutes))}" oninput="state.lockDlg.minutes=this.value" onkeydown="if(event.key==='Enter'){event.preventDefault(); lockPhoneNow();}" class="${inputCls}">`,
    footer: dlgPrimary('قفل کن', 'lockPhoneNow()') + dlgSecondary('بی‌خیال', close) });
  if(dlg.kind === 'openFor') return renderDialog({ title:'چقدر باز باشه؟', onClose:close, body:`
      <div class="grid grid-cols-3 gap-2">${[[15, '۱۵ دقیقه'], [60, '۱ ساعت'], [180, '۳ ساعت']].map(([m, l]) => `<button type="button" onclick="lockOpenFor(${m})" class="py-4 bg-slate-900 border border-slate-800 hover:border-indigo-500/40 rounded-2xl text-xs font-black text-slate-200">${l}</button>`).join('')}</div>` });
  return '';
}
