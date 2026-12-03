/* ---------- مدار UI: تلویزیون ----------
   The Google TV app (android/tv) is a full-screen WebView that opens this site
   with "MadarTV/<version>" in its user agent. There the whole interface is one
   dashboard made for the far side of a room, built from the site's own cards:
   the clock and date, today's tasks (ticked with the remote: up/down to move,
   OK to tick, OK again to untick), the streak with today's English, and what's
   coming due (the «سررسیدها» rows of بریف; left/right moves between the two
   lists). Everything else stays on the phone.
   The screen is drawn on a 960×540 stage — what Android TV gives a WebView on
   every TV (960×540 dp) — and zoomed to fit if a TV reports another size.
   «مادر» and the backup reminder are left out: a TV is seen by the whole room.

   Signing in: the TV shows a QR code, the signed-in phone scans it, the site
   there asks «ورود تلویزیون؟» and the TV gets a session of its own
   (supabase/functions/tv-pair, sql/tv_pairings.sql). */
const IN_TV_APP = /MadarTV\//.test(navigator.userAgent);
const TV_W = 960, TV_H = 540;
const TV_PAIR_ID = /^[A-Za-z0-9_-]{16}$/;
const TV_QR_LIB = 'https://cdn.jsdelivr.net/npm/qrcode-generator@2.0.4/dist/qrcode.js';
const TV_QR_SRI = 'sha384-e9EFD6BGC90bkW9aDV5xbbBfzwN7G8YImHao2lfLVKV/hPB0E0go+H3I64h7oHtA';
const TV_PAGE_MS = 10000; // the due list turns a page this often while the remote is elsewhere (tvTurnPages)

if(IN_TV_APP){
  const fit = () => document.documentElement.style.setProperty('--tv-zoom', String(Math.min(innerWidth / TV_W, innerHeight / TV_H)));
  fit();
  window.addEventListener('resize', () => { fit(); tvAfterRender(); });
  document.addEventListener('keydown', tvKey);
  document.addEventListener('scroll', e => { if(e.target.classList && e.target.classList.contains('tv-list')) tvEdges(e.target); }, true);
  if(document.fonts) document.fonts.ready.then(tvAfterRender);
  setInterval(tvTick, 5000);
  setInterval(tvTurnPages, TV_PAGE_MS);
}

/* ---------- the dashboard ---------- */
function tvClock(){
  const d = new Date();
  return fd(String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'));
}
// the clock moves on its own; a full repaint would also move the remote's place in the list
function tvTick(){
  const el = document.getElementById('tv-clock');
  if(el) el.textContent = tvClock();
}
function tvTaskRow(t){
  const today = dateKey(state.today);
  const overdue = !t.done && t.date < today;
  const meta = [];
  if(overdue) meta.push(`<span class="text-rose-400 flex items-center gap-1.5">${fa('clock', 'text-[10px]')} ${overdueLabel(t)}</span>`);
  t.tagIds.forEach(id => { const tag = tagById(id); if(tag) meta.push(`<span class="flex items-center gap-1.5" style="color:${ea(tag.color)}">${fa('tag', 'text-[10px]')} ${esc(tag.name)}</span>`); });
  const rem = reminderShort(t);
  if(rem) meta.push(`<span class="text-slate-500 flex items-center gap-1.5">${fa('bell', 'text-[10px]')} ${rem}</span>`);
  if(t.durationMin && !t.done) meta.push(`<span class="text-slate-500 flex items-center gap-1.5">${fa('hourglass-half', 'text-[10px]')} ${fmtMin(t.durationMin)}</span>`);
  if(t.subtasks.length && !t.done) meta.push(`<span class="text-slate-500 flex items-center gap-1.5">${fa('list-check', 'text-[10px]')} ${fd(t.subtasks.filter(s => s.done).length)}/${fd(t.subtasks.length)}</span>`);
  const box = t.done
    ? `<span class="w-7 h-7 bg-emerald-500 text-white rounded-lg flex items-center justify-center shrink-0">${fa('check', 'text-sm')}</span>`
    : `<span class="w-7 h-7 border-2 ${overdue ? 'border-rose-500/30' : 'border-slate-700'} rounded-lg bg-slate-900 shrink-0"></span>`;
  const card = t.done ? 'opacity-40 bg-slate-900/30 border-transparent'
    : overdue ? 'bg-rose-500/5 border-rose-500/10' : 'bg-slate-800/40 border-slate-800';
  return `
    <button type="button" data-tvnav="tasks" onclick="toggleTaskDone('${t.id}', event)" aria-label="${t.done ? 'برگرداندن' : 'انجام شد'}"
      class="tv-focus w-full flex items-center gap-4 px-4 py-3 rounded-2xl border ${card} text-right">
      ${box}
      <span class="flex-1 min-w-0">
        <span class="block text-lg font-bold ${t.done ? 'text-slate-500 line-through' : 'text-slate-200'} truncate" dir="auto">${esc(t.title)}</span>
        ${meta.length ? `<span class="flex items-center gap-4 mt-1 text-xs font-bold whitespace-nowrap overflow-hidden">${meta.join('')}</span>` : ''}
      </span>
    </button>`;
}
/* A list taller than its card fades out at the edge that has more rows past
   it. The due list (data-pages) shows a page at a time instead: as many whole
   rows as fit, dots beside its title for the pages (the lit one is showing),
   and while the remote is elsewhere it turns to the next page every
   TV_PAGE_MS, so from the sofa every due item comes round on its own. tvEdges
   runs after every repaint, scroll, resize and move of the remote (the row the
   remote is on grows to its whole text, which can move the pages). */
function tvEdges(list){
  if(list.dataset.pages != null) return tvPagedEdges(list);
  const top = list.scrollTop;
  list.classList.toggle('tv-fade-top', top > 2);
  list.classList.toggle('tv-fade-bottom', list.scrollHeight - top - list.clientHeight > 2);
}
// where each page starts (a scrollTop): a page is the rows that fit whole from its first one
function tvPageTops(list){
  const pad = parseFloat(getComputedStyle(list).paddingTop) || 0;
  const tops = [];
  let top = null;
  list.querySelectorAll('[data-tvnav]').forEach(row => {
    if(top === null || row.offsetTop + row.offsetHeight > top + list.clientHeight - pad){
      top = Math.max(0, row.offsetTop - pad);
      tops.push(top);
    }
  });
  return tops;
}
function tvPageAt(tops, y){
  let i = 0;
  while(i + 1 < tops.length && tops[i + 1] <= y + 2) i++;
  return i;
}
function tvPagedEdges(list){
  const tops = tvPageTops(list);
  if(!tops.length) return;
  // room under the last page, so it too starts at its own first row
  // (worked out without shrinking it first: that would cut short a scroll on its way there)
  const spacer = list.querySelector('[data-tv-spacer]');
  const had = spacer.offsetHeight;
  const want = Math.max(0, Math.ceil(tops[tops.length - 1] + list.clientHeight - (list.scrollHeight - had)));
  if(want !== had) spacer.style.height = `${want}px`;
  const at = tvPageAt(tops, list.scrollTop);
  list.classList.toggle('tv-fade-bottom', at < tops.length - 1); // the next page's first row peeks in, faded
  const dots = list.parentElement.querySelector('[data-tv-dots]');
  const html = tops.length > 1 ? tops.map((_, i) => i === at ? '<i class="on"></i>' : '<i></i>').join('') : '';
  if(dots.innerHTML !== html) dots.innerHTML = html;
}
// the page a row is on, for the remote: at once, so the ring never waits for the page
function tvShowPageOf(list, row){
  const tops = tvPageTops(list);
  const pad = parseFloat(getComputedStyle(list).paddingTop) || 0;
  list.scrollTop = tops[tvPageAt(tops, row.offsetTop - pad)];
}
function tvTurnPages(){
  document.querySelectorAll('.tv-list[data-pages]').forEach(list => {
    if(list.contains(document.activeElement)) return;
    const tops = tvPageTops(list);
    if(tops.length > 1) list.scrollTo({ top: tops[(tvPageAt(tops, list.scrollTop) + 1) % tops.length], behavior:'smooth' });
  });
}
function tvAfterRender(){ document.querySelectorAll('.tv-list').forEach(tvEdges); }

function tvTasksCard(){
  const d = todayData();
  const label = text => `<p class="text-xs font-black text-slate-600 px-1 pt-2">${text}</p>`;
  const openCount = d.open.length + d.overdue.length;
  const list = [
    ...d.open.map(tvTaskRow),
    ...(d.overdue.length ? [label(overdueHeading(d.overdue)), ...d.overdue.map(tvTaskRow)] : []),
    ...(d.done.length ? [label(`تکمیل شده امروز (${fd(d.done.length)})`), ...d.done.map(tvTaskRow)] : []),
  ];
  const empty = `<div class="flex-1 flex flex-col items-center justify-center text-slate-600">${fa(d.scheduled.length ? 'circle-check' : 'mug-hot', 'text-5xl mb-4 opacity-40')}<p class="text-sm font-bold">${d.scheduled.length ? 'همه‌ی کارهای امروز انجام شد' : 'برای امروز کاری ثبت نشده'}</p></div>`;
  return `
    <section class="col-span-7 bg-slate-900 border border-slate-800 rounded-3xl p-5 flex flex-col overflow-hidden">
      <div class="flex items-center justify-between mb-4 px-1">
        <h3 class="text-base font-black text-white">برنامه امروز</h3>
        <span class="text-xs font-bold text-slate-500">${openCount ? `${fd(openCount)} کار باز` : ''}${openCount && d.planned ? `، ${formatDuration(d.planned)}` : ''}</span>
      </div>
      ${list.length ? `<div class="tv-list flex-1 overflow-y-auto space-y-2" data-scroll="tv-tasks">${list.join('')}</div>` : empty}
    </section>`;
}
function tvStreakCard(){
  const sk = computeStreak();
  let english = '';
  if(state.englishSettings){
    const today = dateKey(new Date());
    const habit = enHabitNow(), appDay = enAppDay(), st = enDayStatus(appDay, habit.goal);
    const line = st === 'done' || st === 'min' ? `${fa('check', 'text-emerald-400 ml-1')} جلسهٔ امروز انجام شد`
      : st === 'rest' ? 'امروز روز استراحته'
      : `جلسهٔ امروز: ${fd(enDayMinutes(appDay))} از ${fd(habit.goal)} دقیقه`;
    const chunks = enTodayChunks().filter(c => !c.done);
    const sub = [
      enIsClassDay(today) && !enClassEndedToday() ? `امروز ساعت ${fd(enClassTime(enWeekday(today)))} کلاس داری` : '',
      chunks.length ? `${fd(chunks.length)} ریز کار از تکلیف مونده` : '',
    ].filter(Boolean);
    english = `
      <div class="flex items-center gap-4 border-t border-slate-800 pt-4 mt-4">
        <span class="w-10 h-10 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center shrink-0">${fa('language', 'text-lg text-amber-500')}</span>
        <span class="flex-1 min-w-0">
          <span class="block text-sm font-bold text-slate-200">${line}</span>
          ${sub.map(x => `<span class="block text-xs font-bold text-amber-400/80 mt-1">${x}</span>`).join('')}
        </span>
      </div>`;
  }
  return `
    <div class="bg-slate-900 border border-slate-800 rounded-3xl p-5">
      <div class="flex items-center gap-4">
        <span class="w-10 h-10 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center shrink-0">${fa('fire', `text-lg text-amber-500 ${sk.atRisk && sk.streak ? 'animate-pulse' : ''}`)}</span>
        <span class="flex-1 min-w-0">
          <span class="block text-xs font-black text-slate-500 mb-1">زنجیره</span>
          <span class="block text-2xl font-black text-amber-500 leading-none">${fd(sk.streak)} روز</span>
        </span>
        <span class="text-xs font-bold ${sk.atRisk ? 'text-amber-400' : 'text-slate-500'}">${sk.atRisk ? 'امروز هنوز کاری تموم نکردی' : 'امروز ثبت شد'}</span>
      </div>
      ${english}
    </div>`;
}
// all of them, in a list of its own the remote can walk into; the row it's on shows its whole text
function tvDueCard(){
  const due = (briefSections().find(s => s.label === 'سررسیدها') || {}).rows || [];
  if(!due.length) return '';
  return `
    <div class="tv-grow bg-slate-900 border border-slate-800 rounded-3xl p-4 flex flex-col">
      <div class="flex items-center justify-between px-1 pb-2">
        <p class="text-xs font-black text-slate-600">سررسیدها</p>
        <span class="tv-dots" data-tv-dots></span>
      </div>
      <div class="tv-list flex-1 overflow-y-auto space-y-1" data-scroll="tv-due" data-pages>
        ${due.map(r => `
          <div tabindex="-1" data-tvnav="due" class="tv-focus flex items-center gap-4 px-3 py-2.5 rounded-2xl">
            <span class="w-9 h-9 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center shrink-0">${fa(r.icon, `text-sm ${r.tone}`)}</span>
            <span class="flex-1 min-w-0">
              <span class="block text-sm font-bold text-slate-200 truncate" dir="auto">${r.text}</span>
              ${r.sub ? `<span class="block text-xs font-bold ${r.subTone || 'text-slate-500'} mt-0.5 truncate">${r.sub}</span>` : ''}
            </span>
          </div>`).join('')}
        <div data-tv-spacer></div>
      </div>
    </div>`;
}
function renderTv(){
  const { wd, jalali } = fmtHeaderDate(state.today);
  return `
    <div class="tv-screen bg-slate-950">
      <div class="tv-stage flex flex-col gap-6">
        <header class="flex items-center justify-between">
          <div class="flex items-center gap-4">
            <div class="w-12 h-12 bg-indigo-600 rounded-2xl flex items-center justify-center text-white shadow-lg shadow-indigo-900/20">${fa('circle-notch', 'text-2xl')}</div>
            <div>
              <p class="text-2xl font-black text-white leading-none mb-2">${wd}</p>
              <p class="text-sm font-bold text-slate-500 leading-none">${jalali}</p>
            </div>
          </div>
          <p id="tv-clock" dir="ltr" class="text-5xl font-black text-white tabular-nums leading-none">${tvClock()}</p>
        </header>
        ${renderStatusBars().replace(/mb-6 /g, '')}
        <div class="flex-1 grid grid-cols-12 gap-6 overflow-hidden">
          ${tvTasksCard()}
          <aside class="col-span-5 flex flex-col gap-4 overflow-hidden">
            ${tvStreakCard()}
            ${tvDueCard()}
          </aside>
        </div>
      </div>
    </div>`;
}

/* ---------- the remote ----------
   Up and down walk the tasks and then the due items; left and right jump
   between the two lists (the page is right-to-left: tasks on the right) and
   come back to the row last visited there. OK is a task button's own click.
   After a while without a key the highlight goes, so the screen is clean. */
let tvIdleTimer = null;
const tvLastAt = { tasks:0, due:0 };
function tvKey(e){
  const k = e.key;
  if(!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) return;
  const items = [...document.querySelectorAll('[data-tvnav]')];
  if(!items.length) return;
  e.preventDefault();
  const at = items.indexOf(document.activeElement);
  let next;
  if(k === 'ArrowUp' || k === 'ArrowDown'){
    const step = k === 'ArrowDown' ? 1 : -1;
    next = items[at < 0 ? (step > 0 ? 0 : items.length - 1) : Math.max(0, Math.min(items.length - 1, at + step))];
  } else {
    const want = k === 'ArrowLeft' ? 'due' : 'tasks';
    const group = items.filter(el => el.dataset.tvnav === want);
    if(!group.length || (at >= 0 && items[at].dataset.tvnav === want)) return;
    next = group[Math.min(tvLastAt[want], group.length - 1)];
  }
  tvLastAt[next.dataset.tvnav] = items.filter(el => el.dataset.tvnav === next.dataset.tvnav).indexOf(next);
  next.focus({ preventScroll:true });
  tvAfterRender();
  const paged = next.closest('.tv-list[data-pages]');
  if(paged) tvShowPageOf(paged, next);
  else next.scrollIntoView({ block:'nearest' });
  clearTimeout(tvIdleTimer);
  tvIdleTimer = setTimeout(() => {
    if(document.activeElement && document.activeElement.dataset.tvnav != null){ document.activeElement.blur(); tvAfterRender(); }
  }, 20000);
}

/* ---------- signing in: the TV's side ---------- */
let tvPair = null, tvPairTimer = null;
const tvLogin = { url:'', code:'', error:'' };
async function tvPairCall(body, token = SUPABASE_ANON_KEY){
  const res = await fetch(`${SUPABASE_URL}/functions/v1/tv-pair`, {
    method:'POST',
    headers:{ 'Content-Type':'application/json', apikey:SUPABASE_ANON_KEY, Authorization:'Bearer ' + token },
    body: JSON.stringify(body),
  });
  let data = {};
  try{ data = await res.json(); }catch(_e){}
  if(!res.ok) throw Object.assign(new Error(data.error || `HTTP ${res.status}`), { data });
  return data;
}
function renderTvLogin(){
  loginShown = true;
  appStarted = false;
  appBooted = false;
  document.body.className = 'text-slate-100 bg-slate-950';
  paintTvLogin();
  if(!tvPair) tvPairStart();
}
let tvQrReady = null;
function tvLoadQr(){
  if(window.qrcode) return Promise.resolve();
  if(!tvQrReady) tvQrReady = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = TV_QR_LIB; s.integrity = TV_QR_SRI; s.crossOrigin = 'anonymous';
    s.onload = resolve;
    s.onerror = () => { tvQrReady = null; reject(new Error('qr lib')); };
    document.head.appendChild(s);
  });
  return tvQrReady;
}
function tvQrSvg(text){
  const qr = window.qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let path = '';
  for(let r = 0; r < n; r++) for(let c = 0; c < n; c++) if(qr.isDark(r, c)) path += `M${c} ${r}h1v1h-1z`;
  return `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" class="tv-qr block" shape-rendering="crispEdges" aria-label="کد QR ورود"><path d="${path}" fill="#000"/></svg>`;
}
function paintTvLogin(){
  if(!loginShown || appStarted) return;
  let qr = `<div class="tv-qr flex items-center justify-center">${fa('circle-notch', 'text-3xl text-slate-300 fa-spin')}</div>`;
  if(tvLogin.url && window.qrcode){ try{ qr = tvQrSvg(tvLogin.url); }catch(e){ console.error('qr', e); } }
  document.getElementById('app').innerHTML = `
    <div class="tv-screen bg-slate-950">
      <div class="tv-stage flex items-center justify-center">
        <div class="bg-slate-950 border border-slate-800 rounded-3xl p-8 flex items-center gap-8 shadow-2xl">
          <div class="bg-white p-3 rounded-2xl">${qr}</div>
          <div class="w-64 space-y-5">
            <div class="flex items-center gap-3">
              <div class="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center text-white shadow-lg shadow-indigo-900/20">${fa('circle-notch', 'text-xl')}</div>
              <span class="text-2xl font-black text-white tracking-tight">مَدار</span>
            </div>
            <div>
              <h1 class="text-xl font-black text-white mb-2">ورود با گوشی</h1>
              <p class="text-sm text-slate-400 leading-relaxed">با دوربین گوشیت این کد رو اسکن کن و توی مدار این عدد رو بزن:</p>
              <div class="text-5xl font-black text-white tracking-widest text-right mt-3 min-h-[1em]" dir="ltr">${tvLogin.url ? fd(tvLogin.code) : ''}</div>
            </div>
            <p class="text-xs font-bold text-rose-400 min-h-[1em]" role="alert">${esc(tvLogin.error)}</p>
          </div>
        </div>
      </div>
    </div>`;
}
function tvPairLater(fn, ms){ clearTimeout(tvPairTimer); tvPairTimer = setTimeout(fn, ms); }
async function tvPairStart(){
  if(!loginShown) return;
  try{
    const data = await tvPairCall({ action:'start' });
    tvPair = { id:data.id, secret:data.secret, until: Date.now() + (data.ttl || 600000) - 30000 };
    tvLogin.url = `${location.origin}${location.pathname}?tv=${data.id}`;
    tvLogin.code = data.code || '';
    tvLogin.error = '';
    await tvLoadQr().catch(() => { tvLogin.error = 'کد QR بار نشد — اینترنت رو چک کن.'; });
    paintTvLogin();
    tvPairLater(tvPairPoll, 2500);
  }catch(e){
    console.error('tv pair start', e);
    tvPair = null;
    tvLogin.url = tvLogin.code = '';
    tvLogin.error = 'به اینترنت وصل نشد — چند ثانیه دیگه دوباره امتحان می‌کنم.';
    paintTvLogin();
    tvPairLater(tvPairStart, 15000);
  }
}
async function tvPairPoll(){
  if(!loginShown || appStarted || !tvPair) return;
  if(Date.now() > tvPair.until) return tvPairStart();
  if(document.hidden) return tvPairLater(tvPairPoll, 5000);
  let data;
  try{ data = await tvPairCall({ action:'poll', id:tvPair.id, secret:tvPair.secret }); }
  catch(e){ console.error('tv pair poll', e); return tvPairLater(tvPairPoll, 5000); }
  if(data.state === 'waiting') return tvPairLater(tvPairPoll, 2500);
  if(data.state !== 'approved') return tvPairStart();
  tvPair = null;
  // a magic-link token: «magiclink» is its own type; newer servers also take «email»
  let { error } = await sb.auth.verifyOtp({ token_hash:data.token_hash, type:'magiclink' });
  if(error) ({ error } = await sb.auth.verifyOtp({ token_hash:data.token_hash, type:'email' }));
  if(error){
    console.error('tv verify', error);
    await tvPairStart();
    tvLogin.error = 'ورود کامل نشد — کد تازه رو دوباره اسکن کن.';
    return paintTvLogin();
  }
  // onAuthStateChange (SIGNED_IN) boots the app
}

/* ---------- signing in: the phone's side ----------
   The QR is a link to the site with ?tv=<id>; bootApp() keeps the id here and
   this asks before the TV gets in. A link can be sent by anyone, so the phone
   also types the 4-digit number the TV shows beside the QR (it's in neither):
   only someone in front of that TV has it. Phone and desktop share renderDialog. */
function renderTvApprove(){
  const a = state.tvApprove;
  return renderDialog({ title:`${fa('tv', 'text-indigo-400 ml-1')} ورود تلویزیون`, onClose:'tvApproveClose()', body:`
    <p class="text-xs text-slate-300 leading-relaxed mb-3">تلویزیون با حساب تو وارد مدار می‌شه. عددی که الان روی صفحهٔ تلویزیون خودت هست رو بزن:</p>
    <input type="text" inputmode="numeric" id="tv-code" maxlength="4" autocomplete="off" dir="ltr" value="${ea(a.code || '')}" oninput="state.tvApprove.code=this.value" onkeydown="if(event.key==='Enter'){event.preventDefault(); tvApproveConfirm();}" class="w-full bg-slate-900 border border-slate-800 rounded-2xl p-4 text-2xl font-black text-white text-center tracking-widest focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500/50 focus:outline-none transition-all">
    ${a.error ? `<p class="text-xs font-bold text-rose-400 mt-2" role="alert">${esc(a.error)}</p>` : ''}`,
    footer: dlgPrimary(a.busy ? 'صبر کن…' : 'تأیید', 'tvApproveConfirm()', a.busy ? 'disabled' : '') + dlgSecondary('نه', 'tvApproveClose()'),
  });
}
function tvApproveClose(){ state.tvApprove = null; render(); }
async function tvApproveConfirm(){
  const a = state.tvApprove;
  if(!a || a.busy) return;
  const code = toEnDigits(a.code || '').replace(/\D/g, '');
  if(code.length !== 4){ a.error = 'عدد چهاررقمی روی تلویزیون رو بزن.'; return render(); }
  a.busy = true; a.error = ''; render();
  try{
    const { data:{ session } } = await sb.auth.getSession();
    if(!session) throw new Error('برای این کار باید وارد حسابت شده باشی.');
    await tvPairCall({ action:'approve', id:a.id, code }, session.access_token);
    state.tvApprove = null;
    showInfoToast('تلویزیون وارد مدار شد.');
  }catch(e){
    console.error('tv approve', e);
    // a wrong number: stay here and let them look again (the server allows 5 tries)
    if(e.data && e.data.retry && state.tvApprove === a){ a.busy = false; a.code = ''; a.error = e.data.error; return render(); }
    state.tvApprove = null;
    showSaveError(e.data && e.data.error ? e.data.error : 'تأیید انجام نشد — اینترنتت رو چک کن و کد رو دوباره اسکن کن.');
  }
}
