/* ---------- ویجت‌های گوشی ----------
   The Android app's home-screen widgets (android/app …/widget): «بعدی», «امروز» with its ticks,
   «زنجیره», «سررسیدها», «افزودن» and «قفل». They show what this site works out, never a copy of
   its rules: widgetSnapshot() is built from the same todayData / computeStreak / tvUpcoming /
   briefSections the pages use, so a widget can't disagree with the app. «قفل» comes from the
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
     the same channel; the hidden page turns it into a session with verifyOtp. */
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
  const row = t => {
    const m = widgetTaskMinutes(t);
    return { id:t.id, t:t.title, done:!!t.done, ...(m != null ? { at:m } : {}), ...(t.durationMin && !t.done ? { min:t.durationMin } : {}) };
  };
  const sk = computeStreak();
  const due = ((briefSections().find(s => s.label === 'سررسیدها') || {}).rows || []).slice(0, WIDGET_DUE_ROWS)
    .map(r => ({ t:widgetText(r.text), sub:widgetText(r.sub), n:r.n == null ? 0 : r.n, icon:r.icon }));
  return {
    v:1, at:now.getTime(), day:today,
    tasks:[...open, ...done].slice(0, WIDGET_TASK_ROWS).map(row),
    open:open.length, done:done.length, late:late.length,
    leftMin:open.reduce((s, t) => s + (t.durationMin || 0), 0),
    next:tvUpcoming(26).filter(x => x.at > now.getTime()).slice(0, 6).map(x => ({ t:x.title, at:x.at, icon:x.icon })),
    alarms:[...reminderAlarms(), ...streakAlarms()].sort((a, b) => a.at - b.at),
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
  if(!IN_ANDROID_APP || IN_WIDGET_APP || IN_TV_APP || widgetLink.off || !lockLink.port) return;
  try{ await lockAsk('widget.signout'); }catch(_e){}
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
    if(r && r.token_hash){
      deviceClaimLater(r.token_hash); // ورود دومرحله‌ای: bootApp() hands it back for this session (ui-security.js)
      const { error } = await sb.auth.verifyOtp({ token_hash:r.token_hash, type:'magiclink' });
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
  try{
    const job = await widgetCall('job');
    for(const x of (job.ticks || [])){
      const t = state.tasks.find(t => t.id === x.id);
      if(t && !!t.done !== !!x.done) await toggleTaskDone(t.id);
      handled.ticks.push(x.id);
    }
    for(const a of (job.adds || [])){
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
  state.tasks.unshift(t);
  const row = { id:t.id, title:t.title, date:t.date, done:false };
  if(at) Object.assign(row, { reminder_at:at, reminder_kind:'once', reminder_lead_days:0 });
  const { error } = await sb.from('tasks').insert(row);
  if(error) writeFailed('widget add task', error);
}
