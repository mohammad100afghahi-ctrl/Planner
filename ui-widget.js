/* ---------- ویجت‌های گوشی ----------
   The Android app's home-screen widgets (android/app …/widget): «بعدی», «امروز» with its ticks,
   «زنجیره», «سررسیدها», «افزودن» and «قفل». They show what this site works out, never a copy of
   its rules: widgetSnapshot() is built from the same todayData / computeStreak / tvUpcoming /
   dueRows the pages use, so a widget can't disagree with the app. «قفل» comes from the
   phone alone. «مادر» is never on a widget: the home screen is seen by whoever holds the phone.

   Two ways in:
   - The site open in the app (IN_ANDROID_APP) sends the snapshot over the «قفل» message channel
     after its repaints, so a widget follows a change at once.
   - With the app closed, the phone opens this site in a hidden WebView ("MadarWidget/<n>" in its
     user agent, IN_WIDGET_APP): every hour, after midnight, and for what was done on a widget
     (a tick, a new task). Nothing is drawn there: it signs in, loads, does the widget's job with the
     site's own functions (toggleTaskDone, the TV's tvParseSpoken for «فردا ساعت ۵ …»), hands back a
     fresh snapshot and closes. Its session is its own (not the site's: a refresh token serves one
     refresh), minted by tv-pair {action:"device"} when the app says it has none and handed over
     the same channel; the hidden page turns it into a session with verifyOtp.

   صندوق رمزدار: the hidden page is a WebView of its own, so it doesn't have the key the site in the app keeps.
   Settings → صندوق رمزدار there gives it once (widgetGiveKey): the رمز is typed, and the vault's key goes over
   the same channel as a session, in the same slot (`vk1` + its 43 letters + a fresh token_hash; the app keeps it
   only until the hidden page takes it, seconds later). Till then a widget says «یه کار», keeps the alarms the
   site in the app last gave it, and a task added on the home screen waits for the key. */
const IN_WIDGET_APP = /MadarWidget\//.test(navigator.userAgent);
const WIDGET_TASK_ROWS = 15;
const WIDGET_DUE_ROWS = 8;

// a brief row's text is HTML (escaped titles): read in an inert document, nothing in it runs or loads
const widgetText = html => (new DOMParser().parseFromString(String(html || ''), 'text/html').body.textContent || '').replace(/\s+/g, ' ').trim();

// a task's own time today (its reminder), as minutes of the day; null when it has none today
function widgetTaskMinutes(t){
  if(t.done || !t.reminderAt || t.reminderKind === 'always') return null;
  const d = new Date(t.reminderAt);
  return dateKey(d) === dateKey(new Date()) ? d.getHours() * 60 + d.getMinutes() : null;
}
const WIDGET_RANK = { high:0, medium:1, low:2 };
function widgetSnapshot(){
  const now = new Date(), today = dateKey(now);
  const d = todayData();
  const open = d.raw.filter(t => !t.done && t.date >= today).sort((a, b) => {
    const ma = widgetTaskMinutes(a), mb = widgetTaskMinutes(b);
    if((ma == null) !== (mb == null)) return ma == null ? 1 : -1;
    if(ma != null && ma !== mb) return ma - mb;
    return (WIDGET_RANK[a.priority] ?? 3) - (WIDGET_RANK[b.priority] ?? 3);
  });
  const done = d.raw.filter(t => t.done);
  const late = d.raw.filter(t => !t.done && t.date < today);
  const locked = tasksLocked(); // no key here yet: how many and when, not what
  const row = t => {
    const m = widgetTaskMinutes(t);
    return { id:t.id, t: locked ? 'یه کار' : t.title, done:!!t.done, ...(m != null ? { at:m } : {}), ...(t.durationMin && !t.done ? { min:t.durationMin } : {}) };
  };
  const sk = computeStreak();
  const due = dueRows().slice(0, WIDGET_DUE_ROWS)
    .map(r => ({ t:widgetText(r.text), sub:widgetText(r.sub), n:r.n == null ? 0 : r.n, icon:r.icon }));
  return {
    v:1, at:now.getTime(), day:today,
    tasks:[...open, ...done].slice(0, WIDGET_TASK_ROWS).map(row),
    open:open.length, done:done.length, late:late.length,
    leftMin:open.reduce((s, t) => s + (t.durationMin || 0), 0),
    next:tvUpcoming(26).filter(x => x.at > now.getTime()).slice(0, 6).map(x => ({ t:x.title, at:x.at, icon:x.icon })),
    // without the key the alarms aren't sent at all: the app keeps ringing by the last list that had their names
    ...(locked ? {} : { alarms:[...(notifyAllowed('task', today) ? reminderAlarms() : []), ...streakAlarms(), ...toolAlarms()].sort((a, b) => a.at - b.at) }),
    streak:{ days:sk.streak, atRisk:!!sk.atRisk },
    due,
  };
}

/* ---------- the site open in the app: snapshots over the channel ---------- */
const widgetLink = { sent:'', timer:null, off:false, giving:false };
// a new channel can be a new app process: it gets the whole snapshot again
function widgetPortUp(){ widgetLink.sent = ''; widgetSchedule(); }
function widgetSchedule(){
  if(!IN_ANDROID_APP || IN_WIDGET_APP || IN_TV_APP || widgetLink.off) return;
  clearTimeout(widgetLink.timer);
  widgetLink.timer = setTimeout(widgetPush, 1200);
}
async function widgetPush(){
  if(!lockLink.port || !dataLoaded || usingLocalCopy || !state.tasks) return;
  const snap = widgetSnapshot();
  const key = JSON.stringify({ ...snap, at:0 });
  if(key === widgetLink.sent) return;
  let r;
  try{ r = await lockAsk('widget.snapshot', snap); }
  catch(e){ if(/unknown op/.test(e.message)) widgetLink.off = true; return; } // an app from before the widgets
  widgetLink.sent = key;
  if(r && r.needSession) widgetGiveSession();
}
async function widgetGiveSession(){
  if(widgetLink.giving) return;
  widgetLink.giving = true;
  try{
    const { data:{ session } } = await sb.auth.getSession();
    if(!session) return;
    const r = await tvPairCall({ action:'device' }, session.access_token);
    if(r && r.token_hash) await lockAsk('widget.session', { token_hash:r.token_hash });
  }catch(e){
    console.error('widget session', e);
  }finally{
    widgetLink.giving = false;
  }
}

// signing out in the app takes the widgets' copy of the account with it (and the hidden page's session)
async function widgetSignOut(){
  try{ localStorage.removeItem(WIDGET_KEY_FLAG); }catch(_e){}
  if(!IN_ANDROID_APP || IN_WIDGET_APP || IN_TV_APP || widgetLink.off || !lockLink.port) return;
  try{ await lockAsk('widget.signout'); }catch(_e){}
}

/* ---------- the vault's key for the hidden page (settings → صندوق رمزدار, in the app) ---------- */
const WIDGET_KEY_FLAG = 'madar-widget-key'; // the account whose key the widgets were given, on this phone
const WIDGET_KEY_TOKEN = /^vk1([A-Za-z0-9_-]{43})([A-Za-z0-9_-]*)$/;
const widgetKeyUi = { open:false, pass:'', busy:false, error:'' };
const widgetKeyGiven = () => { try{ return !!vault.uid && localStorage.getItem(WIDGET_KEY_FLAG) === vault.uid; }catch(_e){ return false; } };
function widgetKeyRow(mob){
  if(!IN_ANDROID_APP || IN_WIDGET_APP || IN_TV_APP || widgetLink.off || !lockLink.port || vault.status !== 'open') return '';
  const w = widgetKeyUi, has = widgetKeyGiven();
  const head = `<div><p class="text-sm font-black text-slate-200">ویجت‌ها و زنگ</p><p class="text-[10px] text-slate-600">${has ? 'کلید دارن' : 'وقتی اپ بسته‌ست اسم کارها رو نمی‌بینن'}</p></div>`;
  const line = `border-t border-slate-800/50 ${mob ? 'pt-4 mt-4' : 'pt-6 mt-6'}`;
  if(has && !w.open) return `
    <div class="${line} flex items-center justify-between gap-4">${head}
      <button type="button" onclick="widgetKeyUi.open=true; render(); focusEl('widget-key-pass')" class="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl text-[10px] font-black shrink-0">دوباره بده</button>
    </div>`;
  return `
    <div class="${line} space-y-3">${head}
      <input type="password" id="widget-key-pass" dir="auto" autocomplete="current-password" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="رمز صندوق" placeholder="رمز صندوق" value="${ea(w.pass)}" oninput="widgetKeyUi.pass=this.value" onkeydown="if(event.key==='Enter'){event.preventDefault(); widgetGiveKey();}" class="${inputCls}">
      ${w.error ? `<p class="text-xs font-bold text-rose-400" role="alert">${esc(w.error)}</p>` : ''}
      <div class="flex gap-3">${dlgPrimary(w.busy ? 'صبر کن…' : 'بده به ویجت‌ها', 'widgetGiveKey()', w.busy ? 'disabled' : '')}${has ? dlgSecondary('انصراف', "Object.assign(widgetKeyUi, { open:false, pass:'', error:'' }); render()") : ''}</div>
    </div>`;
}
async function widgetGiveKey(){
  const w = widgetKeyUi;
  if(w.busy || !w.pass || !vault.row) return;
  w.busy = true; w.error = ''; render();
  let raw = null;
  try{ raw = await vaultRawByPass(vault.row, w.pass); }
  catch(_e){ Object.assign(w, { busy:false, error:'رمز صندوق درست نیست — حروف و فاصله‌ها رو یه بار دیگه نگاه کن.' }); return render(); }
  try{
    // a way in too, for a hidden page that has none yet (the slot holds one thing: both go together)
    let hash = '';
    try{
      const { data:{ session } } = await sb.auth.getSession();
      const r = session && await tvPairCall({ action:'device' }, session.access_token);
      if(r && /^[A-Za-z0-9_-]{16,150}$/.test(r.token_hash || '')) hash = r.token_hash;
    }catch(e){ console.error('widget key session', e); }
    await lockAsk('widget.session', { token_hash:'vk1' + vaultB64url(raw) + hash });
    try{ localStorage.setItem(WIDGET_KEY_FLAG, vault.uid); }catch(_e){}
    Object.assign(w, { open:false, pass:'', busy:false, error:'' });
    showInfoToast('کلید رفت برای ویجت‌ها — چند ثانیه دیگه اسم کارها روشون میاد.');
  }catch(e){
    console.error('widget key', e && e.message);
    Object.assign(w, { busy:false, error:'نرفت — اپ رو یه بار ببند و باز کن و دوباره بزن.' });
  }finally{ raw.fill(0); }
  render();
}
// the hidden page: a key the app is holding for it (and the token that came with it, unused once signed in)
async function widgetTakeKey(given){
  let r = given;
  if(r === undefined){ try{ r = await widgetCall('token'); }catch(_e){ return false; } }
  const m = WIDGET_KEY_TOKEN.exec((r && r.token_hash) || '');
  if(!m) return false;
  await vaultLoaded();
  if(!vault.row) return false;
  let raw = null;
  try{
    raw = vaultUnB64url(m[1]);
    await vaultKeep(vault.row, await vaultKeyFromRaw(vault.row, raw));
  }catch(e){ console.error('widget key', e && e.message); return false; }
  finally{ if(raw) raw.fill(0); }
  vault.opening = true;
  try{ await loadAll(); }finally{ vault.opening = false; }
  return true;
}

/* ---------- the hidden page (IN_WIDGET_APP): the app's MadarWidget object ----------
   {id, op, args} → {id, ok} | {id, error}, the TV bridge's shape (tvCall). */
const widgetApp = { seq:0, wait:new Map(), ran:false };
const widgetHasApp = () => IN_WIDGET_APP && typeof window.MadarWidget === 'object' && !!window.MadarWidget && typeof window.MadarWidget.postMessage === 'function';
function widgetCall(op, args = {}, ms = 15000){
  if(!widgetHasApp()) return Promise.reject(new Error('no app'));
  const id = ++widgetApp.seq;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { widgetApp.wait.delete(id); reject(new Error('timeout')); }, ms);
    widgetApp.wait.set(id, { resolve, reject, timer });
    window.MadarWidget.postMessage(JSON.stringify({ id, op, args }));
  });
}
if(widgetHasApp()){
  window.MadarWidget.onmessage = e => {
    let m;
    try{ m = JSON.parse(e.data); }catch(_e){ return; }
    const w = widgetApp.wait.get(m.id);
    if(!w) return;
    widgetApp.wait.delete(m.id);
    clearTimeout(w.timer);
    if(m.error) w.reject(new Error(m.error)); else w.resolve(m.ok || {});
  };
}
// in place of the sign-in form: the session the app was handed, if any
async function widgetSignIn(){
  loginShown = true;
  appStarted = false;
  appBooted = false;
  try{
    const r = await widgetCall('token');
    // the vault's key may come with it (widgetGiveKey): kept for after the first load
    const vk = WIDGET_KEY_TOKEN.exec((r && r.token_hash) || '');
    if(vk) widgetApp.key = { token_hash:r.token_hash };
    const hash = vk ? vk[2] : r && r.token_hash;
    if(hash){
      deviceClaimLater(hash); // ورود دومرحله‌ای: bootApp() hands it back for this session (ui-security.js)
      const { error } = await sb.auth.verifyOtp({ token_hash:hash, type:'magiclink' });
      if(!error) return; // onAuthStateChange boots the app
      deviceClaimDrop();
      console.error('widget sign-in', error);
    }
    await widgetCall('signed-out');
  }catch(e){ console.error('widget sign-in', e); }
}
// instead of drawing: once the server's data is in, the job, then the snapshot
function widgetRender(){
  if(widgetApp.ran || !dataLoaded || usingLocalCopy || !state.tasks) return;
  widgetApp.ran = true;
  widgetRunJob();
}
async function widgetRunJob(){
  const handled = { ticks:[], adds:[] };
  // صندوق رمزدار: the key the app is holding for this page, if «کارها» can't be read here yet
  if(vault.status === 'locked'){
    await widgetTakeKey(widgetApp.key);
    widgetApp.key = undefined;
  }
  try{
    const job = await widgetCall('job');
    for(const x of (job.ticks || [])){
      const t = state.tasks.find(t => t.id === x.id);
      if(t && !!t.done !== !!x.done) await toggleTaskDone(t.id);
      handled.ticks.push(x.id);
    }
    // a new task's title is locked: without the key it waits on the phone (not handed back as done)
    if(!tasksLocked()) for(const a of (job.adds || [])){
      if(!state.tasks.some(t => t.id === a.id)) await widgetAdd(a);
      handled.adds.push(a.id);
    }
  }catch(e){ console.error('widget job', e); }
  try{ await widgetCall('snapshot', { snap:widgetSnapshot(), handled }); }catch(e){ console.error('widget snapshot', e); }
}
// «افزودن» on the home screen: what was typed (or said), read like the TV's voice («فردا ساعت ۵ …»)
async function widgetAdd(a){
  const text = String(a.text || '').trim().slice(0, 300);
  if(!text) return;
  const v = tvParseSpoken(text, new Date());
  const at = v.minutes != null && !v.past ? new Date(new Date(v.date + 'T00:00:00').getTime() + v.minutes * 60_000).toISOString() : null;
  const t = {
    id:a.id, title:v.title, notes:'', done:false, completedAt:null, tagIds:[], priority:null, subtasks:[], date:v.date,
    durationMin:null, actualMin:null, recurringTemplateId:null, ...taskReminderFromRow(at ? { reminder_at:at, reminder_kind:'once' } : {}),
  };
  state.tasks.unshift(taggerTag(t));
  const row = { id:t.id, title:t.title, date:t.date, done:false, tags_auto:true };
  if(at) Object.assign(row, { reminder_at:at, reminder_kind:'once', reminder_lead_days:0 });
  const { error } = await sb.from('tasks').insert(row);
  if(error) return writeFailed('widget add task', error);
  await taggerStore(t);
}
