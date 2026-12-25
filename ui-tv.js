/* ---------- مدار UI: تلویزیون ----------
   The Google TV app (android/tv) is a full-screen WebView that opens this site
   with "MadarTV/<version>" in its user agent. There the whole interface is one
   dashboard made for the far side of a room, built from the site's own cards:
   the clock and date with «بعدی» (the next thing with a time today), today's
   tasks (OK on one ticks it, OK again unticks), the streak with today's
   English (OK opens its big timer), and what's coming due (the «سررسیدها»
   rows of بریف); the arrows move to the nearest thing that way. A button by
   the clock turns on guest mode (the clock alone). From settings (tv_settings)
   it also shows the age and one town's temperature, and it looks after the
   screen: the whole stage drifts around slowly (tvShift).
   Everything else stays on the phone.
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
const TV_PAGE_MS = 20000; // the due list turns a page this often while the remote is elsewhere (tvTurnPages)
const TV_GUEST_MS = 3 * 3600_000; // guest mode goes back to the dashboard by itself after this (OK ends it sooner)
const TV_GUEST_KEY = 'madar-tv-guest'; // when guest mode ends (ms); kept on the TV so a reload keeps it
const TV_TIMER_DONE_MS = 30_000; // «جلسه تموم شد» stays this long before the dashboard comes back
const TV_SHIFT_MS = 3 * 60_000; // the stage moves to its next offset this often (tvShift)
const TV_WEATHER_MS = 30 * 60_000; // the temperature is asked for again this often (tvWeatherFetch)
const TV_WEATHER_KEY = 'madar-tv-weather'; // the last temperature, kept on the TV across a reload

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
// the clock and «بعدی» move on their own; a full repaint would also move the remote's place in the list
let tvNextHtml = null;
function tvTick(){
  const el = document.getElementById('tv-clock');
  if(el) el.textContent = tvClock();
  tvShift();
  tvWeatherFetch();
  const age = document.getElementById('tv-age'), ageText = tvAgeText();
  if(age && age.textContent !== ageText) age.textContent = ageText;
  if(document.querySelector('[data-tv-guest]') && !tvGuestUntil()) return render(); // guest mode ran out
  if(state.tvView === 'timer' && state.tvTimerDoneAt && Date.now() - state.tvTimerDoneAt > TV_TIMER_DONE_MS) return tvCloseTimer();
  const next = document.getElementById('tv-next');
  const html = next ? tvNextBar() : null;
  if(next && html !== tvNextHtml){ next.innerHTML = html; tvNextHtml = html; }
  tvSyncNative();
  tvEnglishSync();
}

/* ---------- «بعدی»: what's next today with a time on it ----------
   Task reminders and the English class, soonest first. The bar in the header
   shows the next one with how long till it; tvUpcoming(24) also feeds the
   app's cards over other apps (tvSyncNative). */
const TV_LATE_MS = 10 * 60_000; // a reminder this late is still worth a card over other apps
function tvUpcoming(hours){
  const now = Date.now(), until = now + hours * 3600_000, out = [];
  (state.tasks || []).forEach(t => {
    if(t.done || !t.reminderAt || t.reminderKind === 'always') return;
    const at = Date.parse(t.reminderAt);
    // «کارها» locked on this device (صندوق رمزدار): when, not what
    if(at > now - TV_LATE_MS && at <= until) out.push({ id:'task:' + t.id, at, title: tasksLocked() ? 'یه یادآوری' : t.title, icon:'bell' });
  });
  if(state.englishSettings){
    const today = dateKey(new Date());
    [today, enAddDays(today, 1)].forEach(day => {
      if(!enIsClassDay(day)) return;
      const d = new Date(day + 'T00:00:00');
      d.setMinutes(enMinutesOf(enClassTime(enWeekday(day))));
      const at = d.getTime();
      if(at > now - TV_LATE_MS && at <= until) out.push({ id:'class:' + day, at, title:'کلاس انگلیسی', icon:'language' });
    });
  }
  return out.sort((a, b) => a.at - b.at);
}
function tvUntil(ms){
  const min = Math.ceil(ms / 60_000);
  if(min <= 1) return 'همین الان';
  if(min < 60) return `${fd(min)} دقیقهٔ دیگه`;
  if(min > 3 * 60) return `ساعت ${hhmm(new Date(Date.now() + ms))}`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${fd(h)} ساعت و ${fd(m)} دقیقهٔ دیگه` : `${fd(h)} ساعت دیگه`;
}
// the next one still to come today, '' when there's none (the bar then isn't there at all)
function tvNextBar(){
  if(tvGuestUntil()) return '';
  const now = Date.now(), today = dateKey(new Date());
  const x = tvUpcoming(24).find(i => i.at > now && dateKey(new Date(i.at)) === today);
  if(!x) return '';
  return `
    <div class="max-w-full flex items-center gap-3 bg-slate-900 border border-slate-800 rounded-2xl px-5 py-3">
      ${fa(x.icon, 'text-sm text-indigo-400 shrink-0')}
      <span class="text-base font-black text-indigo-400 whitespace-nowrap shrink-0">${tvUntil(x.at - now)}</span>
      <span class="text-slate-600 shrink-0">·</span>
      <span class="text-base font-bold text-slate-200 truncate" dir="auto">${esc(x.title)}</span>
    </div>`;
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
      class="tv-task tv-focus w-full flex items-center gap-4 px-4 py-3 rounded-2xl border ${card} text-right">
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
  if(tasksLocked()) return tvVaultCard();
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
        <span class="flex items-center gap-4">
          <span class="text-xs font-bold text-slate-500">${openCount ? `${fd(openCount)} کار باز` : ''}${openCount && d.planned ? `، ${formatDuration(d.planned)}` : ''}</span>
          ${tvMicHere() ? `<button type="button" data-tvnav="voice" onclick="tvVoiceStart()" aria-label="کار تازه با صدا" class="tv-focus w-10 h-10 rounded-xl bg-slate-950 border border-slate-800 text-slate-400 flex items-center justify-center">${fa('microphone', 'text-base')}</button>` : ''}
        </span>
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
    const run = enRunning();
    english = `
      <div class="border-t border-slate-800 pt-4 mt-4">
        <button type="button" data-tvnav="en" onclick="tvOpenTimer()" aria-label="${run ? 'تایمر جلسه' : 'شروع جلسه'}" class="tv-focus w-full flex items-center gap-4 p-1 rounded-2xl text-right">
          <span class="w-10 h-10 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center shrink-0">${fa('language', 'text-lg text-amber-500')}</span>
          <span class="flex-1 min-w-0">
            <span class="block text-sm font-bold text-slate-200">${run ? `جلسه در جریانه: <span data-en-clock class="tabular-nums">${enTimerLeft(run)}</span> مونده` : line}</span>
            ${run ? '' : sub.map(x => `<span class="block text-xs font-bold text-amber-400/80 mt-1">${x}</span>`).join('')}
          </span>
          ${fa(run ? 'expand' : 'play', 'text-sm text-amber-500 shrink-0 ml-1')}
        </button>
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
const tvHeadButton = (nav, icon, label, onclick) => `
  <button type="button" data-tvnav="${nav}" onclick="${onclick}" aria-label="${label}" class="tv-focus w-12 h-12 rounded-2xl bg-slate-900 border border-slate-800 text-slate-400 flex items-center justify-center">${fa(icon, 'text-lg')}</button>`;
function renderTv(){
  if(tvGuestUntil()) return renderTvGuest();
  if(state.tvView === 'timer'){
    const timer = renderTvTimer();
    if(timer) return timer;
    state.tvView = null;
  }
  if(state.tvView === 'lock') return state.tvLockPick ? renderTvLockPick() : renderTvLock();
  const { wd, jalali } = fmtHeaderDate(state.today);
  tvNextHtml = tvNextBar();
  return `
    <div class="tv-screen bg-slate-950">
      <div class="tv-stage flex flex-col gap-6">
        <header class="flex items-center gap-6">
          <div class="flex items-center gap-4 shrink-0">
            ${madarLogo('w-14 h-10')}
            <div>
              <p class="text-2xl font-black text-white leading-none mb-2">${wd}</p>
              <p class="text-sm font-bold text-slate-500 leading-none">${jalali}</p>
              ${tvSettings().birthDate ? `<p id="tv-age" class="text-xs font-bold text-slate-600 leading-none mt-2">${tvAgeText()}</p>` : ''}
            </div>
          </div>
          <div id="tv-next" class="flex-1 min-w-0 flex justify-center">${tvNextHtml}</div>
          <div class="flex items-center gap-4 shrink-0">
            ${tvAppHas('lock') ? tvHeadButton('lock', 'lock', 'قفل تلویزیون', 'tvOpenLock()') : ''}
            ${tvHeadButton('guest', 'user-group', 'حالت مهمان', 'tvGuestOn()')}
            <div class="flex flex-col items-end gap-2 mr-2">
              <p id="tv-clock" dir="ltr" class="text-5xl font-black text-white tabular-nums leading-none">${tvClock()}</p>
              ${tvWeatherSlot('text-lg')}
            </div>
          </div>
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
      ${state.tvListen ? renderTvListen(state.tvListen) : state.tvVoice ? renderTvVoice(state.tvVoice) : ''}
    </div>`;
}

/* ---------- notices ----------
   The site's toasts (showInfoToast, showSaveError) on the TV are the card the
   app itself shows over other apps (android/tv TvCard): top right inside the
   overscan, a round badge, a small label, the message, and a short line that
   runs out with its time. There's nothing on it to press, so no ✕: the remote
   never has to go there, and it goes by itself. «what happened — what to do»
   is two lines. Its moves are animations set back by how long it has been up
   (like the timer's ring), so a repaint meanwhile doesn't play them again. */
const TV_NOTICE_TONE = { // the badge's colours and its glyph when the toast names none
  ok:['check', 'bg-emerald-500/10 border-emerald-500/20'],
  info:['bell', 'bg-indigo-500/10 border-indigo-500/20'],
  warn:['exclamation', 'bg-amber-500/10 border-amber-500/20'],
  error:['exclamation', 'bg-rose-500/10 border-rose-500/20'],
  muted:['minus', 'bg-slate-800 border-slate-700'],
};
function tvNotice(){
  if(tvGuestUntil()) return ''; // guest mode shows the clock alone (a notice can name a task)
  const n = state.saveError ? { icon:'triangle-exclamation', tone:'error', ...state.saveError }
    : state.infoToast ? state.infoToast : null;
  if(!n) return '';
  const tone = TV_NOTICE_TONE[n.tone] ? n.tone : 'ok';
  const [glyph, badge] = TV_NOTICE_TONE[tone], text = TOAST_TONE_TEXT[tone];
  const cut = n.message.indexOf(' — ');
  const title = (cut < 0 ? n.message : n.message.slice(0, cut)).replace(/\.$/, '');
  const sub = cut < 0 ? '' : n.message.slice(cut + 3).replace(/\.$/, '');
  const ms = n.ms || 5000, gone = Math.min(ms, Math.max(0, Date.now() - (n.at || Date.now())));
  return `
    <div class="tv-notice-layer" role="status" aria-live="polite">
      <div class="tv-stage">
        <div class="tv-notice rounded-3xl" style="--tv-n-ms:${ms}ms; --tv-n-gone:-${gone}ms; --tv-n-out:${ms - 320 - gone}ms">
          <span class="w-12 h-12 rounded-full border ${badge} ${text} flex items-center justify-center shrink-0">${fa(n.icon || glyph, 'text-lg')}</span>
          <span class="flex-1 min-w-0">
            ${n.label ? `<span class="block text-xs font-bold text-slate-400 mb-1">${esc(n.label)}</span>` : ''}
            <span class="block text-lg font-black text-white leading-tight">${esc(title)}</span>
            ${sub ? `<span class="block text-sm font-bold ${text} mt-1">${esc(sub)}</span>` : ''}
            <span class="tv-notice-time"><i class="${text}"></i></span>
          </span>
        </div>
      </div>
    </div>`;
}

/* ---------- حالت مهمان ----------
   Whoever is in the room sees the TV: one button hides the tasks, the due
   items and «بعدی», leaving the clock and the date. OK (or Back) brings the
   dashboard back at once; otherwise it comes back by itself after TV_GUEST_MS.
   The app doesn't show its reminder cards meanwhile (tvSyncNative). */
let tvGuestMem = null; // what this page set; localStorage only carries it across a reload
function tvGuestUntil(){
  if(tvGuestMem === null){
    try{ tvGuestMem = Number(localStorage.getItem(TV_GUEST_KEY)) || 0; }catch(_e){ tvGuestMem = 0; }
  }
  return tvGuestMem > Date.now() ? tvGuestMem : 0;
}
function tvGuestSet(until){
  tvGuestMem = until;
  try{ if(until) localStorage.setItem(TV_GUEST_KEY, String(until)); else localStorage.removeItem(TV_GUEST_KEY); }catch(_e){}
  if(document.activeElement && document.activeElement.blur) document.activeElement.blur();
  if(!until) tvFocusWant = 'guest';
  render();
}
const tvGuestOn = () => tvGuestSet(Date.now() + TV_GUEST_MS);
const tvGuestOff = () => tvGuestSet(0);
function renderTvGuest(){
  const { wd, jalali } = fmtHeaderDate(state.today);
  return `
    <div class="tv-screen bg-slate-950" data-tv-guest>
      <div class="tv-stage flex flex-col items-center justify-center">
        <p id="tv-clock" dir="ltr" class="tv-big-clock font-black text-white tabular-nums leading-none">${tvClock()}</p>
        <p class="text-3xl font-black text-slate-300 mt-8">${wd}</p>
        <p class="text-lg font-bold text-slate-500 mt-3">${jalali}</p>
        <p class="text-xs font-bold text-slate-600 mt-10">تا ساعت ${hhmm(new Date(tvGuestUntil()))} — با OK برمی‌گرده</p>
      </div>
    </div>`;
}

/* ---------- سن و دما (sql/tv_settings.sql) ----------
   Set in settings on the phone or the desktop (tvSettingsSection), shown on
   the TV: the exact age under the date, and one town's temperature by the clock.
   The birthday and the town are personal: they live in tv_settings only.
   The temperature comes from Open-Meteo (no key, no account): only the town's
   coordinates go there, from the TV. */
const TV_SETTINGS_EMPTY = { birthDate:'', placeName:'', placeLat:null, placeLon:null };
const tvSettings = () => state.tvSettings || TV_SETTINGS_EMPTY;
// the birthday and the town are locked (صندوق رمزدار): the coordinates come back as text
const tvCoord = v => v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v);
function tvSettingsFromRow(r){
  return {
    birthDate:r.birth_date || '', placeName:r.place_name || '',
    placeLat:tvCoord(r.place_lat), placeLon:tvCoord(r.place_lon),
  };
}
// one write at a time, like saveEnglishSettings: an older upsert landing last would win
let tvSettingsQueue = Promise.resolve(), tvSettingsPending = 0;
async function saveTvSettings(patch){
  const before = state.tvSettings;
  const next = { ...tvSettings(), ...patch };
  state.tvSettings = next;
  render();
  const place = !!(next.placeName && next.placeLat !== null && next.placeLon !== null);
  const row = {
    birth_date:next.birthDate || null,
    place_name:place ? next.placeName : null, place_lat:place ? next.placeLat : null, place_lon:place ? next.placeLon : null,
    updated_at:new Date().toISOString(),
  };
  tvSettingsPending++;
  const run = tvSettingsQueue.then(() => persist(sb.from('tv_settings').upsert(row, { onConflict:'user_id' }), {
    message:'تنظیمات تلویزیون ذخیره نشد — اینترنتت رو چک کن و دوباره امتحان کن.',
    rollback:() => { state.tvSettings = before; },
  }));
  tvSettingsQueue = run.catch(() => {});
  try{ await run; } finally { tvSettingsPending--; }
}

/* the age to the day: whole months since the birthday (a month-day past the
   month's end falls on its last day), then the days since that month-day */
function tvAge(birth, today){
  const [by, bm, bd] = birth.split('-').map(Number), [ty, tm, td] = today.split('-').map(Number);
  if(!by || !ty) return null;
  const months = (ty - by) * 12 + (tm - bm) - (td < bd ? 1 : 0);
  if(months < 0) return null;
  const am = bm - 1 + months, ay = by + Math.floor(am / 12), amo = am % 12;
  const anchor = Date.UTC(ay, amo, Math.min(bd, new Date(Date.UTC(ay, amo + 1, 0)).getUTCDate()));
  return { y:Math.floor(months / 12), m:months % 12, d:Math.round((Date.UTC(ty, tm - 1, td) - anchor) / 864e5) };
}
function tvAgeText(){
  const a = tvSettings().birthDate && tvAge(tvSettings().birthDate, dateKey(new Date()));
  if(!a) return '';
  const parts = [a.y && `${fd(a.y)} سال`, a.m && `${fd(a.m)} ماه`, a.d && `${fd(a.d)} روز`].filter(Boolean);
  if(!parts.length) return 'امروز تولدته';
  return parts.length > 1 ? `${parts.slice(0, -1).join('، ')} و ${parts[parts.length - 1]}` : parts[0];
}

/* the temperature: asked for every TV_WEATHER_MS while a town is set, kept on
   the TV (a reload shows the last one at once); one older than 3 hours isn't shown */
let tvWeatherMem, tvWeatherBusy = false, tvWeatherFailedAt = 0;
function tvWeather(){
  if(tvWeatherMem === undefined){
    try{ tvWeatherMem = JSON.parse(localStorage.getItem(TV_WEATHER_KEY) || 'null'); }catch(_e){ tvWeatherMem = null; }
  }
  const s = tvSettings(), w = tvWeatherMem;
  if(!w || s.placeLat === null || w.lat !== s.placeLat || w.lon !== s.placeLon) return null;
  return Date.now() - w.at < 3 * 3600_000 ? w : null;
}
function tvWeatherIcon(code, day){
  if(code === 0) return day ? 'sun' : 'moon';
  if(code <= 2) return day ? 'cloud-sun' : 'cloud-moon';
  if(code === 3) return 'cloud';
  if(code === 45 || code === 48) return 'smog';
  if(code >= 95) return 'cloud-bolt';
  if((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snowflake';
  return 'cloud-rain';
}
function tvWeatherHtml(){
  const w = tvWeather();
  return w ? `${fa(tvWeatherIcon(w.code, w.day), 'text-slate-500')}<span dir="ltr">${fd(w.t)}°</span>` : '';
}
// an empty slot while there's no temperature yet, so it can be filled in place
const tvWeatherSlot = size => tvSettings().placeName
  ? `<p id="tv-weather" aria-label="دمای ${ea(tvSettings().placeName)}" class="${size} font-black text-slate-300 tabular-nums leading-none flex items-center gap-2">${tvWeatherHtml()}</p>` : '';
async function tvWeatherFetch(){
  const s = tvSettings();
  if(!IN_TV_APP || s.placeLat === null || tvWeatherBusy || !navigator.onLine) return;
  const w = tvWeather();
  if(w && Date.now() - w.at < TV_WEATHER_MS) return;
  if(Date.now() - tvWeatherFailedAt < 5 * 60_000) return;
  tvWeatherBusy = true;
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 15000);
  try{
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${s.placeLat.toFixed(4)}&longitude=${s.placeLon.toFixed(4)}&current=temperature_2m,weather_code,is_day&timezone=auto`;
    const res = await fetch(url, { signal:ctl.signal, credentials:'omit', referrerPolicy:'no-referrer', cache:'no-store' });
    if(!res.ok) throw new Error(`weather ${res.status}`);
    const c = (await res.json()).current || {};
    if(typeof c.temperature_2m !== 'number') throw new Error('no temperature');
    tvWeatherMem = { lat:s.placeLat, lon:s.placeLon, t:Math.round(c.temperature_2m), code:Number(c.weather_code) || 0, day:c.is_day !== 0, at:Date.now() };
    try{ localStorage.setItem(TV_WEATHER_KEY, JSON.stringify(tvWeatherMem)); }catch(_e){}
    const el = document.getElementById('tv-weather');
    if(el) el.innerHTML = tvWeatherHtml();
  } catch(e){
    tvWeatherFailedAt = Date.now();
    console.warn('weather failed', e);
  } finally { clearTimeout(timer); tvWeatherBusy = false; }
}

/* ---------- the screen's care ----------
   A TV that's always on: nothing should sit on the same pixels for hours.
   tvShift: the whole stage drifts, up to 16px sideways and 9px up and down
   (inside its own overscan padding, wider than the strokes of the clock), a
   few pixels at a time; the two waves have different lengths, so it takes
   7 hours to come back to the same path.
   No dark idle screen: the dashboard is there to be seen (the user took
   «حالت آرام» out, 2026-12-19); on an LCD a black picture barely saves the
   backlight anyway. No night hours either («خاموشی شب», out 2026-12-23). */
function tvShift(){
  const n = Math.floor(Date.now() / TV_SHIFT_MS);
  const x = Math.round(16 * Math.sin(2 * Math.PI * n / 28)), y = Math.round(9 * Math.sin(2 * Math.PI * n / 20));
  const v = `${x}px ${y}px`;
  if(document.documentElement.style.getPropertyValue('--tv-shift') !== v) document.documentElement.style.setProperty('--tv-shift', v);
}

/* ---------- «تلویزیون» در تنظیمات (گوشی و دسکتاپ) ----------
   The birthday, the town for the temperature (Open-Meteo's place search; pick
   one of what it finds). */
async function tvPlaceSearch(){
  const input = document.getElementById('tv-place');
  const q = (input ? input.value : '').trim();
  if(!q) return;
  state.tvPlaceSearch = { q, busy:true, results:[] };
  render();
  try{
    const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=fa&format=json`, { credentials:'omit', referrerPolicy:'no-referrer' });
    if(!res.ok) throw new Error(`geocoding ${res.status}`);
    const found = ((await res.json()).results || []).filter(r => typeof r.latitude === 'number' && typeof r.longitude === 'number');
    if(!state.tvPlaceSearch || state.tvPlaceSearch.q !== q) return;
    const persian = t => String(t || '').replace(/ك/g, 'ک').replace(/ي/g, 'ی').trim(); // its Arabic letters
    state.tvPlaceSearch = { q, busy:false, results:found.map(r => ({ name:persian(r.name).slice(0, 120), area:[r.admin1, r.country].map(persian).filter(Boolean).join('، '), lat:r.latitude, lon:r.longitude })) };
  } catch(e){
    console.warn('place search failed', e);
    if(state.tvPlaceSearch && state.tvPlaceSearch.q === q) state.tvPlaceSearch = { q, busy:false, results:[], error:true };
  }
  render();
}
function tvPlacePick(i){
  const r = state.tvPlaceSearch && state.tvPlaceSearch.results[i];
  if(!r) return;
  state.tvPlaceSearch = null;
  saveTvSettings({ placeName:r.name, placeLat:r.lat, placeLon:r.lon });
}
function tvPlaceClear(){
  const before = tvSettings();
  state.tvPlaceSearch = null;
  saveTvSettings({ placeName:'', placeLat:null, placeLon:null });
  showUndoToast('دما از تلویزیون برداشته شد', () => saveTvSettings({ placeName:before.placeName, placeLat:before.placeLat, placeLon:before.placeLon }));
}
// the birthday as a Jalali date: three lists, saved once all three are picked
function tvBirthParts(){
  if(state.tvBirthDraft) return state.tvBirthDraft;
  const b = tvSettings().birthDate;
  if(!b) return { y:'', m:'', d:'' };
  const j = window.jalaali.toJalaali(new Date(b + 'T12:00:00'));
  return { y:j.jy, m:j.jm, d:j.jd };
}
function tvBirthSet(part, value){
  const next = { ...tvBirthParts(), [part]:value ? +value : '' };
  state.tvBirthDraft = next;
  if(!next.y || !next.m || !next.d) return render();
  next.d = Math.min(next.d, window.jalaali.jalaaliMonthLength(next.y, next.m));
  const g = window.jalaali.toGregorian(next.y, next.m, next.d);
  const key = dateKey(new Date(g.gy, g.gm - 1, g.gd));
  if(key > dateKey(new Date())){ state.tvBirthDraft = null; render(); return showInfoToast('تاریخ تولد نمی‌تونه آینده باشه.', { tone:'warn' }); }
  state.tvBirthDraft = null;
  saveTvSettings({ birthDate:key });
}
function tvSettingsSection(mob){
  // the birthday and the town are locked: not opened on this device, the section is its lock card
  if(vaultHides('tv_settings')) return vaultLockCard('تلویزیون');
  const s = tvSettings(), ps = state.tvPlaceSearch;
  const box = 'bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs font-black text-slate-200 focus:outline-none focus:border-indigo-500/50';
  const b = tvBirthParts();
  const nowJ = window.jalaali.toJalaali(new Date());
  const select = (part, label, options) => `<select aria-label="${label} تولد" onchange="tvBirthSet('${part}', this.value)" class="${box} flex-1 min-w-0"><option value="">${label}</option>${options.map(([v, t]) => `<option value="${v}" ${b[part] === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  const birthBody = `<div class="flex gap-2">
    ${select('d', 'روز', Array.from({ length:31 }, (_, i) => [i + 1, fd(i + 1)]))}
    ${select('m', 'ماه', MONTHS_JALALI.map((n, i) => [i + 1, n]))}
    ${select('y', 'سال', Array.from({ length:100 }, (_, i) => [nowJ.jy - i, toFaDigits(nowJ.jy - i)]))}
  </div>`;
  const birth = s.birthDate ? window.jalaali.toJalaali(new Date(s.birthDate + 'T12:00:00')) : null;
  const age = tvAgeText();
  const results = ps ? (ps.busy ? `<p class="text-[10px] text-slate-500 px-1">${fa('spinner', 'fa-spin ml-1')}دارم می‌گردم…</p>`
    : ps.error ? `<p class="text-[10px] text-rose-400 px-1">پیدا نشد — اینترنتت رو چک کن و دوباره بزن.</p>`
    : !ps.results.length ? `<p class="text-[10px] text-slate-500 px-1">شهری به این اسم پیدا نشد.</p>`
    : ps.results.map((r, i) => `<button type="button" onclick="tvPlacePick(${i})" class="w-full text-right p-3 bg-slate-950 border border-slate-800 rounded-xl hover:border-indigo-500/50"><span class="text-xs font-black text-slate-200">${esc(r.name)}</span>${r.area ? `<span class="text-[10px] text-slate-500 mr-2">${esc(r.area)}</span>` : ''}</button>`).join('')) : '';
  const placeBody = `
    <div class="space-y-2">
      <div class="flex gap-2">
        <input id="tv-place" type="text" placeholder="اسم شهر" value="${ea(ps ? ps.q : s.placeName)}" onkeydown="if(event.key==='Enter'){ event.preventDefault(); tvPlaceSearch(); }" class="${box} flex-1 min-w-0">
        <button type="button" onclick="tvPlaceSearch()" class="set-pill">پیدا کن</button>
      </div>
      ${results}
      ${s.placeName ? `<button type="button" onclick="tvPlaceClear()" class="set-danger">برداشتن دما</button>` : ''}
    </div>`;
  return setCard(
    setRow({ name:'تاریخ تولد', sub: age ? `سن روی تلویزیون: ${age}` : '', value: birth ? `${fd(birth.jd)} ${MONTHS_JALALI[birth.jm - 1]} ${toFaDigits(birth.jy)}` : 'ثبت نشده', key:'tvBirth', body:birthBody })
    + setRow({ name:'دمای شهر', value: s.placeName ? esc(s.placeName) : 'خاموش', key:'tvPlace', body:placeBody }), mob);
}

/* ---------- the English session, big ----------
   OK on the English row starts today's session (the same timer as the
   phone's «شروع جلسه», enStartSession) and fills the screen with its
   countdown, readable from across the room; on a running session it just
   opens it. The ring is a CSS animation set from the session's start, so a
   repaint picks it up where it is. «برگشت» goes back to the dashboard with
   the session still running; when the time is up it's recorded (enTimerSync)
   and «جلسه تموم شد» stays TV_TIMER_DONE_MS. */
async function tvOpenTimer(){
  state.tvView = 'timer';
  state.tvTimerDoneAt = 0;
  if(enRunning()) render();
  else await enStartSession();
}
function tvCloseTimer(){
  state.tvView = null;
  state.tvTimerDoneAt = 0;
  tvFocusWant = 'en';
  render();
}
function tvStopTimer(){
  const run = enRunning();
  tvCloseTimer();
  if(run) enFinishSession(run, false);
}
function renderTvTimer(){
  const run = enRunning();
  const page = (inner, defaultNav) => `
    <div class="tv-screen bg-slate-950">
      <div class="tv-stage flex flex-col items-center justify-center gap-8">
        <p class="text-lg font-black text-amber-500 flex items-center gap-3">${fa('language')} جلسهٔ انگلیسی</p>
        ${inner}
      </div>
    </div>`;
  const button = (nav, label, icon, onclick, primary) => `
    <button type="button" data-tvnav="${nav}" ${primary ? 'data-tvdefault' : ''} onclick="${onclick}" class="tv-focus px-8 py-4 rounded-2xl text-base font-black flex items-center gap-3 ${primary ? 'bg-slate-800 text-slate-100' : 'bg-slate-900 border border-slate-800 text-slate-400'}">${fa(icon)} ${label}</button>`;
  if(run){
    const total = run.targetMin * 60, gone = Math.min(total, Math.max(0, (Date.now() - Date.parse(run.startedAt)) / 1000));
    const c = (2 * Math.PI * 140).toFixed(1);
    return page(`
      <div class="tv-ring">
        <svg viewBox="0 0 300 300" aria-hidden="true">
          <circle class="tv-ring-bg" cx="150" cy="150" r="140"></circle>
          <circle class="tv-ring-fg" cx="150" cy="150" r="140" stroke-dasharray="${c}" style="--tv-ring-c:${c}; animation-duration:${total}s; animation-delay:-${gone.toFixed(1)}s"></circle>
        </svg>
        <div class="absolute inset-0 flex flex-col items-center justify-center">
          <p data-en-clock dir="ltr" class="tv-timer-digits font-black text-white tabular-nums leading-none">${enTimerLeft(run)}</p>
          <p class="text-sm font-bold text-slate-500 mt-4">از ${fd(run.targetMin)} دقیقه</p>
        </div>
      </div>
      <div class="flex items-center gap-4">
        ${button('timer-back', 'برگشت', 'arrow-right', 'tvCloseTimer()', true)}
        ${button('timer-stop', 'توقف و ثبت', 'stop', 'tvStopTimer()', false)}
      </div>`);
  }
  // just finished here (or stopped from the phone): what was recorded, for a little while
  const last = enDaySessions(enAppDay()).filter(x => x.source === 'timer').pop();
  if(!last || Date.now() - Date.parse(last.endedAt) > 10 * 60_000) return '';
  if(!state.tvTimerDoneAt) state.tvTimerDoneAt = Date.now();
  return page(`
    <div class="tv-ring flex flex-col items-center justify-center">
      <span class="w-24 h-24 rounded-full bg-emerald-500 text-white flex items-center justify-center">${fa('check', 'text-5xl')}</span>
      <p class="text-3xl font-black text-white mt-8">${last.completed ? 'جلسه تموم شد' : 'جلسه ثبت شد'}</p>
      <p class="text-base font-bold text-slate-400 mt-3">${fd(last.minutes)} دقیقه انگلیسی</p>
    </div>
    ${button('timer-back', 'برگشت', 'arrow-right', 'tvCloseTimer()', true)}`);
}

/* ---------- the remote ----------
   The arrows move the highlight to the nearest thing that way. A list (the
   tasks, the due items) counts as one block from outside: moving into it
   lands on the row last visited there, up and down inside it walk its rows,
   and off either end goes on to whatever is past the list. OK is the
   highlighted thing's own click; Back (the app's tvBack) closes what's open.
   After a while without a key the highlight goes, so the screen is clean.
   A repaint puts the highlight back on the same place (tvFocusSave/Restore):
   in a list the same row number, so a ticked task's spot goes to the next. */
let tvIdleTimer = null, tvFocusWant = null;
const tvLastAt = {};
const tvListOf = el => el.closest('.tv-list');
const tvRows = list => [...list.querySelectorAll('[data-tvnav]')];
// the row last visited there; a list of choices (the lock's .tv-opts) always starts on the chosen one
function tvRemembered(list){
  const rows = tvRows(list);
  return (list.classList.contains('tv-opts') && rows.find(r => r.getAttribute('aria-pressed') === 'true')) || rows[Math.min(tvLastAt[list.dataset.scroll] || 0, rows.length - 1)];
}
function tvKey(e){
  const k = e.key;
  if(k === 'Escape' || k === 'GoBack' || k === 'BrowserBack'){ if(tvBack()) e.preventDefault(); return; }
  if(tvGuestUntil()){
    if(k === 'Enter' || k.startsWith('Arrow')) e.preventDefault();
    if(k === 'Enter') tvGuestOff();
    return;
  }
  const dir = { ArrowUp:'up', ArrowDown:'down', ArrowLeft:'left', ArrowRight:'right' }[k];
  if(!dir) return;
  const items = [...tvScope().querySelectorAll('[data-tvnav]')];
  if(!items.length) return;
  e.preventDefault();
  const cur = items.includes(document.activeElement) ? document.activeElement : null;
  const next = cur ? tvNeighbour(cur, dir, items) : tvEntry(dir, items);
  if(next) tvFocus(next);
}
// nothing highlighted yet: left goes to the due list, the other arrows to the tasks, else the screen's first thing
function tvEntry(dir, items){
  const list = tvScope().querySelector(`.tv-list[data-scroll="${dir === 'left' ? 'tv-due' : 'tv-tasks'}"]`);
  if(list && tvRows(list).length) return tvRemembered(list);
  return tvScope().querySelector('[data-tvdefault]') || items[0];
}
// an open window (.tv-modal) keeps the remote inside it; the screen behind stays where it was
function tvScope(){
  return document.querySelector('.tv-modal') || document;
}
function tvNeighbour(cur, dir, items){
  const list = tvListOf(cur);
  const vertical = dir === 'up' || dir === 'down';
  if(list && vertical){
    const rows = tvRows(list), i = rows.indexOf(cur) + (dir === 'down' ? 1 : -1);
    if(i >= 0 && i < rows.length) return rows[i];
  }
  let from = cur.getBoundingClientRect();
  if(list){
    const lr = list.getBoundingClientRect();
    from = vertical ? lr : { left:lr.left, right:lr.right, top:Math.max(lr.top, from.top), bottom:Math.min(lr.bottom, from.bottom) };
  }
  const seen = new Set(), cands = [];
  items.forEach(el => {
    const l = tvListOf(el);
    if(l){ if(l !== list && !seen.has(l)){ seen.add(l); cands.push({ el:tvRemembered(l), r:l.getBoundingClientRect() }); } }
    else if(el !== cur) cands.push({ el, r:el.getBoundingClientRect() });
  });
  let best = null, bestScore = Infinity, bestIn = false;
  // up and down in a page that scrolls stay in it while it has more that way
  const box = vertical && !list ? cur.closest('.tv-scroll') : null;
  cands.forEach(({ el, r }) => {
    if(!r.width || !r.height) return;
    const gap = dir === 'up' ? from.top - r.bottom : dir === 'down' ? r.top - from.bottom : dir === 'left' ? from.left - r.right : r.left - from.right;
    if(gap < -4) return; // not that way
    // how far apart the two are across the move (0 when they're in line)
    const off = vertical ? Math.max(0, Math.max(from.left, r.left) - Math.min(from.right, r.right))
      : Math.max(0, Math.max(from.top, r.top) - Math.min(from.bottom, r.bottom));
    const score = Math.max(0, gap) + off * 5;
    const inside = !!box && box.contains(el);
    if(inside === bestIn ? score < bestScore : inside){ bestScore = score; best = el; bestIn = inside; }
  });
  return best;
}
function tvFocus(el){
  const list = tvListOf(el);
  if(list) tvLastAt[list.dataset.scroll] = tvRows(list).indexOf(el);
  el.focus({ preventScroll:true });
  tvAfterRender();
  if(list && list.dataset.pages != null) tvShowPageOf(list, el);
  else tvReveal(el);
  tvLockSync(el);
  clearTimeout(tvIdleTimer);
  tvIdleTimer = setTimeout(() => {
    if(document.querySelector('.tv-modal')) return; // an open window keeps its highlight, so OK still answers it
    if(document.activeElement && document.activeElement.dataset.tvnav != null){ document.activeElement.blur(); tvAfterRender(); }
  }, 20000);
}
// a list moves just enough; a page (.tv-scroll) keeps the highlight mid-screen, so both its ends always come fully into view
function tvReveal(el){
  if(tvListOf(el)) return el.scrollIntoView({ block:'nearest' });
  const box = el.closest('.tv-scroll');
  if(!box) return;
  const b = box.getBoundingClientRect(), r = el.getBoundingClientRect();
  const scale = b.height / box.offsetHeight || 1; // rects may be in zoomed pixels (--tv-zoom), scrollTop isn't
  box.scrollTo({ top:box.scrollTop + ((r.top + r.bottom) - (b.top + b.bottom)) / 2 / scale, behavior:'instant' });
}
function tvFocusSave(){
  const el = document.activeElement;
  if(!el || !el.dataset || el.dataset.tvnav == null) return null;
  const list = tvListOf(el);
  return list ? { list:list.dataset.scroll, i:tvRows(list).indexOf(el) } : { nav:el.dataset.tvnav };
}
// after a repaint: the same place, or what a view change asked for (tvFocusWant), or a new screen's own first button
function tvFocusRestore(saved){
  let el = null;
  if(tvFocusWant) el = document.querySelector(`[data-tvnav="${tvFocusWant}"]`);
  else if(saved && saved.list){
    const list = document.querySelector(`.tv-list[data-scroll="${saved.list}"]`);
    const rows = list ? tvRows(list) : [];
    el = rows[Math.min(saved.i, rows.length - 1)] || null;
  } else if(saved) el = document.querySelector(`[data-tvnav="${saved.nav}"]`);
  tvFocusWant = null;
  const scope = tvScope();
  if(el && !scope.contains(el)) el = null;
  if(!el) el = scope.querySelector('[data-tvdefault]') || scope.querySelector('[data-tvnav]');
  if(!el) return;
  el.focus({ preventScroll:true });
  tvReveal(el);
  tvLockSync(el);
}
// the app's Back button (android/tv TvActivity asks this first): true = handled here, false = مدار goes behind the home screen
function tvBack(){
  if(state.tvListen){ tvVoiceStop(); return true; }
  if(state.tvVoice){ tvVoiceClose(); return true; }
  if(state.tvLockPick){ tvLockPickClose(); return true; }
  if(state.tvView === 'lock'){ if(!tvLockLeavePane()) tvCloseLock(); return true; }
  if(state.tvView === 'timer'){ tvCloseTimer(); return true; }
  if(tvGuestUntil()){ tvGuestOff(); return true; }
  return false;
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
              ${madarLogo()}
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
  deviceClaimLater(data.token_hash); // ورود دومرحله‌ای: bootApp() hands it back for this session (ui-security.js)
  // a magic-link token: «magiclink» is its own type; newer servers also take «email»
  let { error } = await sb.auth.verifyOtp({ token_hash:data.token_hash, type:'magiclink' });
  if(error) ({ error } = await sb.auth.verifyOtp({ token_hash:data.token_hash, type:'email' }));
  if(error){
    deviceClaimDrop();
    console.error('tv verify', error);
    await tvPairStart();
    tvLogin.error = 'ورود کامل نشد — کد تازه رو دوباره اسکن کن.';
    return paintTvLogin();
  }
  // onAuthStateChange (SIGNED_IN) boots the app
}

/* ---------- the key, from the phone (صندوق رمزدار) ----------
   «کارها» and the birthday are locked, and a رمز is no fun to type with a remote. Instead of today's tasks
   the TV shows a QR: the site with ?vaultfor=<id>, and after # a one-time key (the part of an address that no
   server is sent). The phone scans it, asks for the رمز there, seals the vault's key with that one-time key
   and leaves it on the handoff row (vault_handoffs: the account's own, and no AI's). The TV opens it with
   the key only its QR had, keeps it like any device that opened the vault, and the row goes. */
const TV_KEY_MS = 10 * 60_000; // one QR is good this long, then the TV makes a fresh one
const TV_KEY_POLL_MS = 3000;
const tvVaultKey = { id:null, once:null, until:0, url:'', timer:null, busy:false, error:'' };
function tvVaultCard(){
  const ready = vault.status === 'locked' && !vault.opening;
  if(ready && !tvVaultKey.id && !tvVaultKey.busy) setTimeout(tvVaultStart, 0);
  let qr = `<div class="tv-qr flex items-center justify-center">${fa('circle-notch', 'text-3xl text-slate-300 fa-spin')}</div>`;
  if(ready && tvVaultKey.url && window.qrcode){ try{ qr = tvQrSvg(tvVaultKey.url).replace('کد QR ورود', 'کد QR کلید صندوق'); }catch(e){ console.error('qr', e); } }
  return `
    <section class="col-span-7 bg-slate-900 border border-slate-800 rounded-3xl p-5 flex flex-col overflow-hidden">
      <div class="flex items-center justify-between mb-4 px-1"><h3 class="text-base font-black text-white">برنامه امروز</h3></div>
      <div class="flex-1 flex items-center justify-center gap-8">
        <div class="bg-white p-3 rounded-2xl shrink-0">${qr}</div>
        <div class="w-56 space-y-3">
          <p class="text-lg font-black text-white flex items-center gap-2">${fa('lock', 'text-indigo-400 text-base')} کارها اینجا قفلن</p>
          <p class="text-sm text-slate-400 leading-relaxed">${ready ? 'با دوربین گوشیت این کد رو اسکن کن و رمز صندوق رو روی گوشی بزن.' : navigator.onLine || vault.opening ? 'صبر کن…' : 'به اینترنت وصل نیست.'}</p>
          <p class="text-xs font-bold text-rose-400 min-h-[1em]" role="alert">${esc(tvVaultKey.error)}</p>
        </div>
      </div>
    </section>`;
}
function tvVaultLater(fn, ms){ clearTimeout(tvVaultKey.timer); tvVaultKey.timer = setTimeout(fn, ms); }
async function tvVaultStart(){
  if(!IN_TV_APP || vault.status !== 'locked' || tvVaultKey.busy) return;
  tvVaultKey.busy = true;
  try{
    // a QR past its time is no use to anyone: the account's old rows go
    await sb.from('vault_handoffs').delete().lt('created_at', new Date(Date.now() - TV_KEY_MS).toISOString());
    const id = crypto.randomUUID(), once = crypto.getRandomValues(new Uint8Array(32));
    const { error } = await sb.from('vault_handoffs').insert({ id });
    if(error) throw error;
    Object.assign(tvVaultKey, { id, once, until: Date.now() + TV_KEY_MS - 30_000, error:'',
      url:`${location.origin}${location.pathname}?vaultfor=${id}#${vaultB64url(once)}` });
    await tvLoadQr().catch(() => { tvVaultKey.error = 'کد QR بار نشد — اینترنت رو چک کن.'; });
    tvVaultLater(tvVaultPoll, TV_KEY_POLL_MS);
  }catch(e){
    console.error('tv vault key', e);
    Object.assign(tvVaultKey, { id:null, once:null, url:'', error:'به اینترنت وصل نشد — چند ثانیه دیگه دوباره امتحان می‌کنم.' });
    tvVaultLater(tvVaultStart, 15000);
  }finally{ tvVaultKey.busy = false; }
  render();
}
async function tvVaultPoll(){
  const k = tvVaultKey;
  if(!k.id || vault.status !== 'locked') return tvVaultDrop();
  if(Date.now() > k.until){ await tvVaultDrop(); return tvVaultStart(); }
  if(document.hidden) return tvVaultLater(tvVaultPoll, 10000);
  const { data, error } = await sb.from('vault_handoffs').select('box').eq('id', k.id).maybeSingle();
  if(error || !data || !data.box) return tvVaultLater(tvVaultPoll, error ? 10000 : TV_KEY_POLL_MS);
  let raw = null;
  try{
    raw = await vaultBoxOpen(k.once, data.box, `vault_handoffs:box:${k.id}`);
    const key = await vaultKeyFromRaw(vault.row, raw);
    await vaultKeep(vault.row, key);
  }catch(e){
    console.error('tv vault key open', e);
    await tvVaultDrop();
    tvVaultKey.error = 'کلید باز نشد — کد تازه رو دوباره اسکن کن.';
    return tvVaultStart();
  }finally{ if(raw) raw.fill(0); }
  await tvVaultDrop();
  vaultOpened('کلید رسید — کارها روی تلویزیون باز شد.');
}
async function tvVaultDrop(){
  const id = tvVaultKey.id;
  clearTimeout(tvVaultKey.timer);
  Object.assign(tvVaultKey, { id:null, once:null, url:'', until:0 });
  if(id) try{ await sb.from('vault_handoffs').delete().eq('id', id); }catch(_e){}
}

/* the phone's side: ?vaultfor=<id>#<one-time key> (bootApp). Only a handoff of this same account, made in the
   last few minutes and not given yet; the رمز is asked here, the key's bytes never leave sealed-less */
function renderVaultGive(){
  const g = state.vaultGive;
  return renderDialog({ title:`${fa('tv', 'text-indigo-400 ml-1')} کلید صندوق برای تلویزیون`, onClose:'vaultGiveClose()', body:`
    <p class="text-xs text-slate-300 leading-relaxed mb-3">تلویزیون کارها و تاریخ تولد رو قفل می‌بینه. رمز صندوق رو بزن تا کلیدش بره روی تلویزیون:</p>
    <input type="password" id="vault-give-pass" dir="auto" autocomplete="current-password" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="رمز صندوق" placeholder="رمز صندوق" value="${ea(g.pass || '')}" oninput="state.vaultGive.pass=this.value" onkeydown="if(event.key==='Enter'){event.preventDefault(); vaultGiveConfirm();}" class="${inputCls}">
    ${g.error ? `<p class="text-xs font-bold text-rose-400 mt-2" role="alert">${esc(g.error)}</p>` : ''}`,
    footer: dlgPrimary(g.busy ? 'صبر کن…' : 'بفرست', 'vaultGiveConfirm()', g.busy ? 'disabled' : '') + dlgSecondary('نه', 'vaultGiveClose()'),
  });
}
function vaultGiveClose(){ state.vaultGive = null; render(); }
async function vaultGiveConfirm(){
  const g = state.vaultGive;
  if(!g || g.busy || !g.pass) return;
  g.busy = true; g.error = ''; render();
  const fail = msg => { if(state.vaultGive === g){ g.busy = false; g.error = msg; render(); } };
  await vaultLoaded();
  if(!vault.row) return fail(navigator.onLine ? 'روی این حساب صندوقی نیست.' : 'به اینترنت وصل نیستی.');
  const { data:row, error } = await sb.from('vault_handoffs').select('id, box, created_at').eq('id', g.id).maybeSingle();
  if(error) return fail('به اینترنت وصل نشد — دوباره بزن.');
  if(!row || row.box || Date.now() - Date.parse(row.created_at) > TV_KEY_MS){
    state.vaultGive = null;
    return showSaveError('این کد کهنه‌ست یا مال این حساب نیست — کد تازهٔ روی تلویزیون رو اسکن کن.');
  }
  let raw = null;
  try{ raw = await vaultRawByPass(vault.row, g.pass); }
  catch(_e){ return fail('رمز صندوق درست نیست — حروف و فاصله‌ها رو یه بار دیگه نگاه کن.'); }
  try{
    const box = await vaultBoxSeal(g.once, raw, `vault_handoffs:box:${g.id}`);
    const { error: e2 } = await sb.from('vault_handoffs').update({ box }).eq('id', g.id).is('box', null);
    if(e2) throw e2;
    // this phone hadn't opened it yet: it has now
    if(vault.status === 'locked'){ await vaultKeep(vault.row, await vaultKeyFromRaw(vault.row, raw)); vaultOpened('کلید رفت روی تلویزیون، و صندوق روی این گوشی هم باز شد.'); }
    else showInfoToast('کلید رفت روی تلویزیون — چند ثانیه دیگه کارها اونجا باز می‌شن.');
    state.vaultGive = null;
    render();
  }catch(e){
    console.error('vault give', e && e.message);
    fail('نرفت — اینترنتت رو چک کن و دوباره بزن.');
  }finally{ raw.fill(0); }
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

/* ---------- the TV app's side (android/tv TvBridge, app 1.1 and later) ----------
   The app gives this site, and only this site (an origin rule there), a
   MadarTV object: tvCall(op, args) is a promise of its answer, and its own
   news comes as events (tvAppEvent). An older app has none, and what needs it
   (cards over other apps, the lock, voice) just isn't there. */
const tvApp = { seq:0, wait:new Map(), hello:null, synced:'', englishSynced:'' };
const tvHasApp = () => IN_TV_APP && typeof window.MadarTV === 'object' && !!window.MadarTV && typeof window.MadarTV.postMessage === 'function';
const tvAppHas = what => !!(tvApp.hello && tvApp.hello[what]);
// 1.11 records by itself (Google writes it down); before that, only the TV's own recognizer
const tvMicHere = () => (tvAppHas('record') || tvAppHas('voice')) && !tasksLocked();
function tvCall(op, args = {}, ms = 15000){
  if(!tvHasApp()) return Promise.reject(new Error('no app'));
  const id = ++tvApp.seq;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { tvApp.wait.delete(id); reject(new Error('timeout')); }, ms);
    tvApp.wait.set(id, { resolve, reject, timer });
    window.MadarTV.postMessage(JSON.stringify({ id, op, args }));
  });
}
if(tvHasApp()){
  window.MadarTV.onmessage = e => {
    let m;
    try{ m = JSON.parse(e.data); }catch(_e){ return; }
    if(m.event) return tvAppEvent(m.event, m);
    const w = tvApp.wait.get(m.id);
    if(!w) return;
    tvApp.wait.delete(m.id);
    clearTimeout(w.timer);
    if(m.error) w.reject(new Error(m.error)); else w.resolve(m.ok || {});
  };
  tvCall('hello').then(h => { tvApp.hello = h; if(state.tasks) render(); }).catch(() => {});
  document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'visible' && state.tvView === 'lock') tvLockRefresh(); });
}
function tvAppEvent(name, m){
  if(name === 'lock') tvLockRefresh();
  if(name === 'voice' && state.tvListen){ state.tvListen.text = String(m.text || '').slice(0, 200); render(); }
}

/* What the app needs while مدار is behind another app: the reminders still
   to come (worded here: a task at its time, the class 10 minutes before),
   whether guest mode is on (no cards then), and one line on what's next for
   the lock's «an hour of watching» card. Sent only when it changes. */
function tvNextLine(){
  const now = Date.now(), today = dateKey(new Date());
  const x = tvUpcoming(24).find(i => i.at > now && dateKey(new Date(i.at)) === today);
  if(x) return `بعدی: ${x.title}، ساعت ${hhmm(new Date(x.at))}`;
  const t = todayData().open[0];
  return t ? `کار امروز: ${t.title}` : '';
}
function tvSyncNative(){
  if(!tvHasApp() || !state.tasks) return;
  const items = tvUpcoming(30).map(x => x.id.startsWith('class:')
    ? { id:x.id, at:x.at - 10 * 60_000, title:x.title, sub:`ساعت ${hhmm(new Date(x.at))}، ۱۰ دقیقهٔ دیگه`, icon:x.icon }
    : { id:x.id, at:x.at, title:x.title, sub:`ساعت ${hhmm(new Date(x.at))}`, icon:x.icon });
  const body = { items, guestUntil:tvGuestUntil(), next:tvNextLine(),
    sleepFrom:-1, sleepTo:-1 }; // app 1.13 and older had night hours that let the screen sleep: always off
  const key = JSON.stringify(body);
  if(key === tvApp.synced) return;
  tvApp.synced = key;
  tvCall('sync', body).catch(() => { tvApp.synced = ''; });
}

/* «اول انگلیسی» on the TV (android/tv …/lock/TvEnglish.kt): today's minutes from the English page's
   timer only (not a manual entry or the minimum version), a running one up to its end, and today's
   goal and rest day. The app keeps its own day and decides; sent only when it changes. */
const tvEnglishArgs = () => ({ goal:Math.min(180, Math.max(1, enHabitNow().goal)), rest:englishSettings().restDay });
function tvEnglishSync(){
  if(!tvAppHas('english') || !englishTableReady) return;
  const day = enAppDay(), now = Date.now();
  const doneMin = (state.englishSessions || []).filter(x => x.day === day && x.source === 'timer').reduce((n, x) => n + (x.endedAt
    ? x.minutes || 0
    : Math.max(0, Math.min(x.targetMin || 0, Math.floor((now - new Date(x.startedAt).getTime()) / 60_000)))), 0);
  const body = { day, doneMin, ...tvEnglishArgs() };
  const key = JSON.stringify(body);
  if(key === tvApp.englishSynced) return;
  tvApp.englishSynced = key;
  tvCall('english', body).catch(() => { tvApp.englishSynced = ''; });
}
function tvEnglishOn(){
  if(!englishTableReady) return showInfoToast('صفحهٔ انگلیسی هنوز بار نشده؛ چند ثانیه دیگه دوباره بزن', { icon:'language', tone:'warn', label:'اول انگلیسی' });
  tvApp.englishSynced = '';
  tvLockDo('lock.english', { on:true, ...tvEnglishArgs() }).then(tvEnglishSync);
}

/* ---------- a task by voice ----------
   The microphone by «برنامه امروز» (or the remote's search key, if it sends
   it to apps): the TV app records (TvActivity.record) and Google's
   transcription writes it down (ui-voice.js voiceTranscribe) — an app from
   before 1.11 asks the TV's own speech recognizer instead. What comes back is
   read here (tvParseSpoken: when, at what time, what) and shown once for OK
   before it's saved, with its reminder. */
async function tvVoiceStart(){
  if(!tvMicHere() || tvGuestUntil() || state.tvView || state.tvVoice || state.tvListen) return;
  const rec = tvAppHas('record');
  const l = state.tvListen = { text:'', at:Date.now(), rec };
  render();
  let r;
  try{ r = await tvCall(rec ? 'record' : 'voice', {}, 60_000); }catch(_e){ r = {}; tvVoiceStop(); } // no answer: the microphone mustn't stay on
  if(r.audio && state.tvListen === l){
    l.writing = true;
    render();
    const t = await voiceTranscribe(r.audio, 'audio/wav');
    if(state.tvListen !== l) return; // «لغو» while Google was writing
    r = t.error ? { error:'google', message:t.error } : { text:t.text, error:t.text ? '' : 'none' };
  }
  if(state.tvListen === l) state.tvListen = null;
  if(!r.text){
    tvFocusWant = 'voice'; // the recognizer had the screen: the remote comes back to the microphone
    const why = {
      none:['چیزی نشنیدم — میکروفون رو بزن و دوباره بگو', 'microphone-slash', 'muted'],
      network:['به اینترنت نرسید — اینترنت تلویزیون رو چک کن و دوباره بزن', 'wifi', 'warn'],
      failed:['تشخیص گفتار کار نکرد — یه بار دیگه میکروفون رو بزن', 'microphone-slash', 'warn'],
      denied:['مدار اجازهٔ میکروفون نداره — دوباره بزن و «Allow» رو انتخاب کن', 'microphone-slash', 'warn'],
      language:['تشخیص گفتار این تلویزیون فارسی نداره', 'language', 'muted'],
      unavailable:['تشخیص گفتار روی این تلویزیون نیست', 'microphone-slash', 'muted'],
      google:[r.message, 'microphone-slash', 'warn'],
    }[r.error];
    return why ? showInfoToast(why[0], { icon:why[1], tone:why[2], label:'کار با صدا' }) : render();
  }
  state.tvVoice = { heard:r.text, ...tvParseSpoken(r.text, new Date()) };
  render();
}
function tvVoiceStop(){
  const l = state.tvListen;
  if(l && l.writing){ state.tvListen = null; tvFocusWant = 'voice'; return render(); } // the recording is already gone to Google
  tvCall('voice.stop').catch(() => {}); // the pending «voice» / «record» answers "cancel" and closes the window
}
function tvVoiceFinish(){
  tvCall('voice.finish').catch(() => {}); // the recording ends now and goes to Google
}
/* While the TV listens (TvActivity.listen): the microphone with rings going out
   from it, and the words so far (or how to say it) in a room kept for two
   lines, so the window doesn't grow as they come. The rings are set back by
   how long it has listened, so the repaint each new word brings doesn't
   restart them. */
function renderTvListen(l){
  const t = Math.max(0, Date.now() - (l.at || Date.now()));
  return `
    <div class="tv-modal">
      <div class="tv-modal-card tv-listen bg-slate-900 border border-slate-800 rounded-3xl flex flex-col items-center text-center">
        <div class="tv-mic${l.writing ? ' tv-mic-still' : ''}" style="--tv-mic-t:-${t}ms">${fa(l.writing ? 'circle-notch' : 'microphone', l.writing ? 'text-2xl fa-spin' : 'text-2xl')}</div>
        <p class="text-sm font-black text-indigo-400 mt-8">${l.writing ? 'دارم می‌نویسم' : 'دارم گوش می‌دم'}</p>
        <div class="tv-listen-words">
          ${l.writing ? '<p class="text-xl font-black text-slate-300">یه لحظه…</p>'
            : l.text ? `<p class="text-2xl font-black text-white leading-tight" dir="auto">${esc(l.text)}</p>`
            : '<p class="text-xl font-black text-slate-300">بگو چی کار و کی</p><p class="text-sm font-bold text-slate-500 mt-2">مثلاً «فردا ساعت پنج نون بخرم»</p>'}
        </div>
        <div class="flex items-center gap-3">
          ${l.rec && !l.writing ? `<button type="button" data-tvnav="listen-finish" data-tvdefault onclick="tvVoiceFinish()" class="tv-focus px-8 py-3 rounded-2xl text-base font-black bg-indigo-600 text-white">تموم شد</button>` : ''}
          <button type="button" data-tvnav="listen-cancel" ${l.rec && !l.writing ? '' : 'data-tvdefault'} onclick="tvVoiceStop()" class="tv-focus px-8 py-3 rounded-2xl text-base font-black bg-slate-950 border border-slate-800 text-slate-300">لغو</button>
        </div>
      </div>
    </div>`;
}
function tvVoiceClose(){
  state.tvVoice = null;
  tvFocusWant = 'voice';
  render();
}
function tvVoiceAgain(){
  state.tvVoice = null;
  render();
  tvVoiceStart();
}
async function tvVoiceSave(){
  const v = state.tvVoice;
  if(!v) return;
  const at = v.minutes != null && !v.past ? new Date(new Date(v.date + 'T00:00:00').getTime() + v.minutes * 60_000).toISOString() : null;
  const t = {
    id:uid(), title:v.title, notes:'', done:false, completedAt:null, tagIds:[], priority:null, subtasks:[], date:v.date,
    durationMin:null, actualMin:null, recurringTemplateId:null, ...taskReminderFromRow({ reminder_at:at, reminder_kind:'once' }),
  };
  state.tasks.unshift(t);
  state.tvVoice = null;
  tvFocusWant = 'voice';
  render();
  const when = [tvDayName(v.date), at ? `ساعت ${hhmm(new Date(at))}` : ''].filter(Boolean).join('، ');
  showInfoToast(`${v.title} — ${when}`, { icon:'check', tone:'ok', label:'کار تازه ثبت شد' });
  const { error } = await sb.from('tasks').insert({ id:t.id, title:t.title, date:t.date, done:false, reminder_at:at, reminder_kind:'once', reminder_lead_days:0 });
  if(error) writeFailed('tv voice task', error);
}
function tvDayName(key){
  const today = dateKey(new Date());
  if(key === today) return 'امروز';
  if(key === enAddDays(today, 1)) return 'فردا';
  if(key === enAddDays(today, 2)) return 'پس‌فردا';
  return `${['یک‌شنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنج‌شنبه', 'جمعه', 'شنبه'][enWeekday(key)]} ${jDate(key)}`;
}
function renderTvVoice(v){
  const time = v.minutes == null ? '' : fd(`${String(Math.floor(v.minutes / 60)).padStart(2, '0')}:${String(v.minutes % 60).padStart(2, '0')}`);
  const button = (nav, label, icon, onclick, primary) => `
    <button type="button" data-tvnav="${nav}" ${primary ? 'data-tvdefault' : ''} onclick="${onclick}" class="tv-focus px-6 py-3 rounded-2xl text-base font-black flex items-center gap-3 ${primary ? 'bg-indigo-600 text-white' : 'bg-slate-950 border border-slate-800 text-slate-400'}">${fa(icon)} ${label}</button>`;
  return `
    <div class="tv-modal">
      <div class="tv-modal-card bg-slate-900 border border-slate-800 rounded-3xl p-8">
        <p class="text-xs font-black text-slate-500 flex items-center gap-2 mb-4">${fa('microphone', 'text-indigo-400')} کار تازه</p>
        <p class="text-3xl font-black text-white leading-tight mb-4" dir="auto">${esc(v.title)}</p>
        <div class="space-y-2 mb-6">
          <p class="text-base font-bold text-slate-300 flex items-center gap-3">${fa('calendar', 'text-indigo-400 w-5')} ${tvDayName(v.date)}</p>
          ${time ? `<p class="text-base font-bold ${v.past ? 'text-slate-500' : 'text-slate-300'} flex items-center gap-3">${fa('bell', 'text-indigo-400 w-5')} ${v.past ? `ساعت ${time} گذشته؛ بدون یادآوری` : `یادآوری ساعت ${time}`}</p>` : ''}
        </div>
        <p class="text-xs font-bold text-slate-600 mb-6 truncate" dir="auto">«${esc(v.heard)}»</p>
        <div class="flex items-center gap-3">
          ${button('voice-save', 'ثبت', 'check', 'tvVoiceSave()', true)}
          ${button('voice-again', 'دوباره بگو', 'microphone', 'tvVoiceAgain()', false)}
          ${button('voice-cancel', 'لغو', 'xmark', 'tvVoiceClose()', false)}
        </div>
      </div>
    </div>`;
}
/* «فردا ساعت پنج نون بخرم» → { title:'نون بخرم', date:<tomorrow>, minutes:17*60 }.
   When: امروز/امشب، فردا، پس‌فردا، a weekday (the next one), «۳ روز دیگه».
   Time: «ساعت ۵»، «ساعت پنج و نیم»، «۱۷:۳۰», with صبح/ظهر/بعدازظهر/عصر/شب.
   A bare «ساعت ۵» is the next 5 o'clock still to come (today 17:00 if it's
   afternoon, else…), and on another day 1–6 is the afternoon and 7–11 the
   morning. No day = today, or tomorrow when the time has passed. The rest,
   less «یادم بنداز که», is the title. */
const TV_WORD_NUM = { 'یک':1, 'یه':1, 'دو':2, 'سه':3, 'چهار':4, 'پنج':5, 'شش':6, 'شیش':6, 'هفت':7, 'هشت':8, 'نه':9, 'ده':10, 'یازده':11, 'دوازده':12 };
const TV_NUM_WORD = Object.keys(TV_WORD_NUM).sort((a, b) => b.length - a.length).join('|');
const TV_WEEKDAY = { 'یکشنبه':0, 'دوشنبه':1, 'سهشنبه':2, 'چهارشنبه':3, 'پنجشنبه':4, 'جمعه':5, 'شنبه':6 };
function tvParseSpoken(text, now){
  let s = ' ' + toEnDigits(String(text)).replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[\u200f\u200e]/g, '')
    .replace(/[،,.!؟?«»"]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  const cut = re => { const m = s.match(re); if(m) s = s.replace(m[0], ' '); return m; };
  const num = w => /^\d+$/.test(w) ? Number(w) : TV_WORD_NUM[w];
  const today = dateKey(now);
  let days = null, night = false, period = null, m;
  if(cut(/ پس[ \u200c]?فردا /)) days = 2;
  else if(cut(/ فردا /)) days = 1;
  else if((m = cut(/ (امروز|امشب) /))){ days = 0; night = m[1] === 'امشب'; }
  else if((m = cut(new RegExp(` (\\d+|${TV_NUM_WORD}) روز (دیگه|دیگر|بعد) `)))) days = num(m[1]);
  else if((m = cut(/ ((?:یک|دو|سه|چهار|پنج)[ \u200c]?شنبه|جمعه|شنبه)( (بعد|دیگه|آینده))? /))){
    days = ((TV_WEEKDAY[m[1].replace(/[ \u200c]/g, '')] - now.getDay() + 7) % 7) || 7;
  }
  const dayGiven = days !== null; // «تسک جدید» by voice keeps a date picked before, unless one was said
  if((m = cut(/ (صبح|ظهر|بعد[ \u200c]?از[ \u200c]?ظهر|عصر|شب) /))) period = m[1].replace(/[ \u200c]/g, '');
  let hour = null, minute = 0;
  if((m = cut(/ (?:ساعت )?(\d{1,2}):(\d{2}) /))){ hour = Number(m[1]); minute = Number(m[2]); }
  else if((m = cut(new RegExp(` ساعت (\\d{1,2}|${TV_NUM_WORD})(?: و (نیم|ربع|\\d{1,2})(?: دقیقه)?)? `)))){
    hour = num(m[1]);
    minute = m[2] === 'نیم' ? 30 : m[2] === 'ربع' ? 15 : m[2] ? Number(m[2]) : 0;
  }
  if(hour != null && (hour > 23 || minute > 59)) hour = null;
  let candidates = null; // a bare hour: morning or afternoon, decided below
  if(hour != null && hour <= 12){
    if(period === 'صبح'){ if(hour === 12) hour = 0; }
    else if(period === 'ظهر'){ if(hour <= 4) hour += 12; }
    else if(period === 'بعدازظهر' || period === 'عصر'){ if(hour < 12) hour += 12; }
    else if(period === 'شب' || night){ if(hour >= 6 && hour < 12) hour += 12; else if(hour === 12) hour = 0; }
    else if(hour >= 1 && hour <= 11) candidates = [hour, hour + 12];
  }
  const nowMin = now.getHours() * 60 + now.getMinutes();
  let minutes = hour == null ? null : hour * 60 + minute;
  if(candidates){
    const at = candidates.map(h => h * 60 + minute);
    if(days === null || days === 0){
      const later = at.find(x => x > nowMin);
      if(later != null){ minutes = later; if(days === null) days = 0; }
      else if(days === null){ days = 1; minutes = hour <= 6 ? at[1] : at[0]; }
      else minutes = at[1];
    } else minutes = hour <= 6 ? at[1] : at[0];
  }
  if(days === null) days = minutes != null && minutes <= nowMin ? 1 : 0;
  const date = enAddDays(today, days);
  const past = minutes != null && date === today && minutes <= nowMin;
  s = s.replace(/ (یادم (بنداز|بیار|باشه)|یادآوری کن|بهم یادآوری کن|یادآوری)( که)? /g, ' ');
  let title = toFaDigits(s.replace(/\s+/g, ' ').trim().replace(/^(که|باید) /, '').trim());
  if(!title) title = String(text).trim();
  return { title, date, minutes, past, dayGiven };
}

/* ---------- the TV's lock (android/tv lock/: TvLock, TvLockService) ----------
   A page of the dashboard (the lock button by the clock), the TV's version
   of the phone's «قفل»: which apps count as watching (the user picks them,
   nothing is set in code), how long a day, the closed hours, and the gentle
   «an hour of watching» card. Everything lives on the TV; this page only asks
   the app. Whatever lets more watching through, the app asks the password
   for in its own dialog (the same person holds it as the phone's, and types
   it here once), so this page never sees it. */
const TV_LOCK_LIMITS = [0, 30, 60, 120, 180, 240];
const TV_LOCK_NUDGES = [0, 30, 60, 120];
const TV_LOCK_FROM = [-1, 22 * 60, 23 * 60, 0, 60];
const TV_LOCK_TO = [6 * 60, 7 * 60, 8 * 60];
async function tvOpenLock(){
  state.tvView = 'lock';
  state.tvLockPick = null;
  state.tvLockTab = null;
  Object.keys(tvLastAt).forEach(k => { if(k.startsWith('tv-lock')) delete tvLastAt[k]; });
  render();
  await tvLockRefresh();
}
function tvCloseLock(){
  state.tvView = null;
  state.tvLockPick = null;
  tvFocusWant = 'lock';
  render();
}
async function tvLockRefresh(){
  if(state.tvView !== 'lock') return;
  try{ state.tvLock = await tvCall('lock.state'); }catch(_e){ state.tvLock = { error:true }; }
  if(state.tvView !== 'lock') return;
  // the page came up: from the waiting page's back button to the menu
  if(!state.tvLockPick && !document.querySelector('.tv-menu')) tvFocusWant = `lock-tab-${tvLockTabs(state.tvLock)[0]?.id}`;
  render();
}
async function tvLockDo(op, args){
  try{
    const r = await tvCall(op, args);
    if(r && r.service !== undefined){ state.tvLock = r; render(); }
    // lock.settings: the app (1.7+) found no settings screen to open at all
    if(r && r.opened === '') showInfoToast('تنظیمات باز نشد؛ با دکمهٔ تنظیمات ریموت برو سراغ «دسترس‌پذیری»', { icon:'lock', tone:'warn', label:'قفل تلویزیون' });
  }catch(_e){ showInfoToast('تغییر انجام نشد — اپ جواب نداد؛ دوباره بزن', { icon:'lock', tone:'warn', label:'قفل تلویزیون' }); }
}
const tvLockSet = change => tvLockDo('lock.set', change);
const tvMinLabel = m => m === 0 ? 'خاموش' : m < 60 ? `${fd(m)} دقیقه` : m % 60 ? `${fd(Math.floor(m / 60))} ساعت و ${fd(m % 60)} دقیقه` : `${fd(m / 60)} ساعت`;
const tvClockLabel = m => fd(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
// one choice of the open setting; picking is the choice itself, there's no save
function tvLockOpt(nav, label, on, onclick){
  return `<button type="button" data-tvnav="${nav}" onclick="${onclick}" aria-pressed="${on}" class="tv-focus tv-opt rounded-xl font-black"><span>${label}</span>${on ? fa('check', 'text-sm') : ''}</button>`;
}
// an action of the open setting (opens something, or asks the app)
function tvLockAct(nav, icon, label, onclick){
  return `<button type="button" data-tvnav="${nav}" onclick="${onclick}" class="tv-focus tv-opt rounded-xl font-black"><span>${label}</span>${fa(icon, 'text-sm text-slate-500')}</button>`;
}
const tvLockList = (name, inner) => `<div class="tv-list tv-opts" data-scroll="tv-lock-${name}">${inner}</div>`;
// a page's whole state when there's nothing else to show (waiting for the app, or what went wrong)
function tvPageState(icon, title, sub = '', spin = false){
  return `
    <div class="flex-1 flex flex-col items-center justify-center text-center">
      <span class="w-14 h-14 rounded-2xl bg-slate-900 border border-slate-800 text-slate-400 flex items-center justify-center mb-4">${fa(icon, `text-xl${spin ? ' fa-spin' : ''}`)}</span>
      <p class="text-base font-black text-slate-200">${title}</p>
      ${sub ? `<p class="text-sm font-bold text-slate-500 mt-2">${sub}</p>` : ''}
    </div>`;
}
function tvLockPage(title, right, body){
  return `
    <div class="tv-screen bg-slate-950">
      <div class="tv-stage flex flex-col gap-4">
        <header class="flex items-center gap-4">
          <button type="button" data-tvnav="lock-back" onclick="tvBack()" aria-label="برگشت" class="tv-focus w-12 h-12 rounded-2xl bg-slate-900 border border-slate-800 text-slate-400 flex items-center justify-center">${fa('arrow-right', 'text-lg')}</button>
          <div class="w-12 h-12 bg-indigo-500/10 rounded-2xl flex items-center justify-center text-indigo-400 border border-indigo-500/20">${fa('lock', 'text-lg')}</div>
          <h1 class="text-2xl font-black text-white flex-1">${title}</h1>
          ${right}
        </header>
        ${body}
      </div>
    </div>`;
}
/* The page is a menu and its open setting, side by side, and never taller than
   the screen: each setting is one row with its value (right), and the row the
   remote is on shows its choices (left). Left or OK goes into them, right or
   Back returns to the same row. */
function tvLockTabs(st){
  if(!st || st.error) return [];
  const en = st.english, hasHours = st.from >= 0 && st.to >= 0;
  return [
    !st.service && { id:'service', icon:'triangle-exclamation', title:'قفل خاموشه', value:'', warn:true },
    { id:'apps', icon:'tv', title:'برنامه‌های تماشا', value:st.apps.length ? `${fd(st.apps.length)} برنامه` : 'هیچ‌کدوم' },
    { id:'limit', icon:'hourglass-half', title:'سقف روزانه', value:tvMinLabel(st.limitMin) },
    { id:'hours', icon:'moon', title:'ساعت‌های بسته', value:hasHours ? `${tvClockLabel(st.from)} تا ${tvClockLabel(st.to)}` : 'خاموش' },
    { id:'nudge', icon:'bell', title:'یادآوری تماشا', value:st.nudgeMin ? `هر ${tvMinLabel(st.nudgeMin)}` : 'خاموش' },
    en && { id:'english', icon:'graduation-cap', title:'اول انگلیسی', value:en.on ? 'روشن' : 'خاموش' },
    { id:'password', icon:'key', title:'رمز', value:st.password ? 'داره' : 'نداره' },
    st.service && st.openUntil > st.now && { id:'open', icon:'lock-open', title:'باز با رمز', value:`تا ${tvLockOpenTill(st)}` },
  ].filter(Boolean);
}
function tvLockOpenTill(st){
  const d = new Date(Date.now() + st.openUntil - st.now);
  return tvClockLabel(d.getHours() * 60 + d.getMinutes());
}
function tvLockTab(){
  const tabs = tvLockTabs(state.tvLock);
  return (tabs.find(t => t.id === state.tvLockTab) || tabs[0]).id;
}
function tvLockPane(){
  const st = state.tvLock, tab = tvLockTab();
  const withOwn = (list, v) => list.includes(v) ? list : [...list, v].sort((a, b) => a - b);
  const note = (text, tone = 'text-slate-400') => `<p class="text-sm font-bold ${tone} leading-relaxed mb-4">${text}</p>`;
  if(tab === 'service') return note('قفل وقتی کار می‌کنه که «قفل مدار» توی تنظیمات تلویزیون ← «دسترس‌پذیری» روشن باشه.', 'text-slate-300')
    + tvLockList(tab, tvLockAct('lock-a11y', 'arrow-left', 'باز کردن تنظیمات', "tvLockDo('lock.settings')"));
  if(tab === 'apps') return (st.apps.length
      ? `<div class="flex flex-wrap gap-2 mb-4 tv-lock-apps">${st.apps.map(a => `<span class="text-sm font-bold text-slate-300 bg-slate-950 border border-slate-800 px-3 py-1.5 rounded-xl" dir="auto">${esc(a.label)}</span>`).join('')}</div>`
      : note('تا برنامه‌ای انتخاب نکنی چیزی بسته نمی‌شه.'))
    + tvLockList(tab, tvLockAct('lock-apps', 'arrow-left', 'انتخاب برنامه‌ها', 'tvLockPickOpen()'));
  if(tab === 'limit'){
    const left = Math.max(0, st.limitMin - st.usedMin);
    return (st.limitMin ? `
      <div class="mb-4">
        <div class="flex items-center justify-between text-sm font-bold text-slate-400 mb-2"><span>امروز ${fd(st.usedMin)} دقیقه</span><span>${left ? `${tvMinLabel(left)} مونده` : 'تموم شده'}</span></div>
        <div class="tv-meter"><i style="width:${Math.min(100, Math.round(st.usedMin / st.limitMin * 100))}%"></i></div>
      </div>` : '')
      + tvLockList(tab, withOwn(TV_LOCK_LIMITS, st.limitMin).map(m => tvLockOpt(`lock-limit-${m}`, tvMinLabel(m), st.limitMin === m, `tvLockSet({limitMin:${m}})`)).join(''));
  }
  if(tab === 'hours'){
    const on = st.from >= 0 && st.to >= 0, from = on ? st.from : -1, to = on ? st.to : 7 * 60;
    const froms = TV_LOCK_FROM.includes(from) ? TV_LOCK_FROM : [...TV_LOCK_FROM, from];
    const tos = TV_LOCK_TO.includes(to) ? TV_LOCK_TO : [...TV_LOCK_TO, to];
    const col = (title, list) => `<div class="flex-1 min-w-0 flex flex-col"><p class="text-sm font-bold text-slate-400 mb-3">${title}</p>${list}</div>`;
    return `<div class="flex-1 flex gap-5 tv-min0">
      ${col('از ساعت', tvLockList('from', froms.map(m => tvLockOpt(`lock-from-${m}`, m < 0 ? 'خاموش' : tvClockLabel(m), from === m, m < 0 ? 'tvLockSet({from:-1,to:-1})' : `tvLockSet({from:${m},to:${to}})`)).join('')))}
      ${on ? col('تا ساعت', tvLockList('to', tos.map(m => tvLockOpt(`lock-to-${m}`, tvClockLabel(m), st.to === m, `tvLockSet({from:${st.from},to:${m}})`)).join(''))) : '<div class="flex-1"></div>'}
    </div>`;
  }
  if(tab === 'nudge') return note('فقط یه کارت میاد، چیزی بسته نمی‌شه.')
    + tvLockList(tab, withOwn(TV_LOCK_NUDGES, st.nudgeMin).map(m => tvLockOpt(`lock-nudge-${m}`, m ? `هر ${tvMinLabel(m)}` : 'خاموش', st.nudgeMin === m, `tvLockSet({nudgeMin:${m}})`)).join(''));
  if(tab === 'english') return tvEnglishPane(st.english, note);
  if(tab === 'open') return tvLockList(tab, tvLockAct('lock-close', 'lock', 'بستن همین الان', "tvLockDo('lock.close')"));
  return note(st.password
      ? 'هر چیزی که تماشای بیشتری می‌ده رمز می‌خواد.'
      : 'بی‌رمز، هر تغییری آزاده. کسی که رمز «قفل» گوشی دستشه، همون رمز رو اینجا یه بار بزنه.')
    + (st.resetAt ? note(`رمز ${fd(Math.max(1, Math.ceil((st.resetAt - st.now) / 86_400_000)))} روز دیگه برداشته می‌شه`, 'text-amber-400') : '')
    + tvLockList(tab, tvLockAct('lock-pw', 'key', st.password ? 'عوض کردن رمز' : 'گذاشتن رمز', "tvLockDo('lock.password')")
      + (st.password ? tvLockAct('lock-unpw', 'lock-open', 'برداشتن رمز', "tvLockDo('lock.unpassword')") + tvLockAct('lock-lost', 'circle-question', 'رمز رو گم کردم', "tvLockDo('lock.lost')") : ''));
}
// «اول انگلیسی»: the watching apps stay closed until today's English is done (an app from before 1.9 has no st.english)
function tvEnglishPane(en, note){
  const today = !en.on ? '' : en.restToday ? 'امروز روز استراحته' : en.closed ? `امروز ${fd(en.doneMin)} از ${fd(en.goal)} دقیقه` : 'امروز انجام شد';
  return note('برنامه‌های تماشا تا تموم شدن انگلیسی امروز بسته می‌مونن؛ فقط تایمر جلسهٔ انگلیسی حساب می‌شه.')
    + (today ? note(today, 'text-slate-200') : '')
    + (en.restNext != null ? note(`روز استراحت از شنبهٔ بعد می‌شه ${WEEKDAYS_FA[en.restNext]}`) : '')
    + tvLockList('english', tvLockOpt('lock-en-on', 'روشن', en.on, en.on ? '' : 'tvEnglishOn()') + tvLockOpt('lock-en-off', 'خاموش', !en.on, en.on ? "tvLockDo('lock.english', { on:false })" : ''));
}
// the remote moved to another row of the menu: only the choices beside it change
function tvLockSync(el){
  const id = el.dataset.tvtab, pane = document.getElementById('tv-lock-pane');
  if(!id || !pane || pane.dataset.tab === id) return;
  state.tvLockTab = id;
  document.querySelectorAll('.tv-menu [data-tvtab]').forEach(r => {
    r.setAttribute('aria-current', String(r === el));
    r.toggleAttribute('data-tvdefault', r === el);
  });
  pane.dataset.tab = id;
  pane.innerHTML = tvLockPane();
  tvAfterRender();
}
function tvLockEnterPane(){
  const list = document.querySelector('#tv-lock-pane .tv-list');
  if(list && tvRows(list).length) tvFocus(tvRemembered(list));
}
// Back from the choices = their row in the menu; false = the remote wasn't in them
function tvLockLeavePane(){
  const pane = document.getElementById('tv-lock-pane'), row = document.querySelector('.tv-menu [aria-current="true"]');
  if(!pane || !row || !pane.contains(document.activeElement)) return false;
  tvFocus(row);
  return true;
}
function renderTvLock(){
  const st = state.tvLock;
  if(!st || st.error) return tvLockPage('قفل تلویزیون', '', st
    ? tvPageState('triangle-exclamation', 'اپ جواب نداد', 'برگرد و دوباره بازش کن')
    : tvPageState('circle-notch', 'یه لحظه…', '', true));
  const open = st.openUntil > st.now, tab = tvLockTab();
  const pill = (text, tone) => `<span class="text-xs font-black px-3 py-1.5 rounded-full border ${tone}">${text}</span>`;
  const right = !st.service ? pill('خاموش', 'text-rose-400 bg-rose-500/10 border-rose-500/20')
    : open ? pill(`تا ${tvLockOpenTill(st)} بازه`, 'text-amber-400 bg-amber-500/10 border-amber-500/20')
    : pill(st.password ? 'روشن، با رمز' : 'روشن، بی‌رمز', 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20');
  const rows = tvLockTabs(st).map(t => `
    <button type="button" data-tvnav="lock-tab-${t.id}" data-tvtab="${t.id}" ${t.id === tab ? 'data-tvdefault' : ''} aria-current="${t.id === tab}" onclick="tvLockEnterPane()" class="tv-focus tv-menu-row rounded-2xl">
      ${fa(t.icon, `tv-menu-icon ${t.warn ? 'text-rose-400' : ''}`)}
      <span class="flex-1 text-base font-black ${t.warn ? 'text-rose-400' : 'text-white'}">${t.title}</span>
      <span class="text-sm font-bold text-slate-400">${t.value}</span>
    </button>`).join('');
  return tvLockPage('قفل تلویزیون', right, `
    <div class="flex-1 flex gap-5 tv-min0">
      <div class="tv-list tv-menu" data-scroll="tv-lock-menu">${rows}</div>
      <section id="tv-lock-pane" data-tab="${tab}" class="flex-1 min-w-0 flex flex-col bg-slate-900 border border-slate-800 rounded-3xl p-5">${tvLockPane()}</section>
    </div>`);
}
async function tvLockPickOpen(){
  state.tvLockPick = { apps:null, chosen:(state.tvLock.apps || []).map(a => a.pkg) };
  render();
  let apps = [];
  try{ apps = (await tvCall('lock.apps', {}, 30_000)).apps || []; }catch(_e){}
  if(state.tvLockPick) state.tvLockPick.apps = apps;
  render();
}
function tvLockPickClose(){
  state.tvLockPick = null;
  tvFocusWant = 'lock-apps';
  render();
}
function tvLockPickToggle(i){
  const p = state.tvLockPick, pkg = p && p.apps[i] && p.apps[i].pkg;
  if(!pkg) return;
  p.chosen = p.chosen.includes(pkg) ? p.chosen.filter(x => x !== pkg) : [...p.chosen, pkg];
  render();
}
function tvLockPickSave(){
  const chosen = state.tvLockPick.chosen;
  tvLockPickClose();
  tvLockSet({ apps:chosen });
}
function renderTvLockPick(){
  const p = state.tvLockPick;
  const body = !p.apps ? tvPageState('circle-notch', 'فهرست برنامه‌ها…', '', true)
    : !p.apps.length ? tvPageState('tv', 'برنامه‌ای پیدا نشد')
    : `<div class="flex-1 flex gap-5 tv-min0"><div class="tv-scroll flex-1 overflow-y-auto"><div class="grid grid-cols-3 gap-3">${p.apps.map((a, i) => {
      const on = p.chosen.includes(a.pkg);
      return `
        <button type="button" data-tvnav="pick-${i}" ${i === 0 ? 'data-tvdefault' : ''} onclick="tvLockPickToggle(${i})" aria-pressed="${on}" class="tv-focus flex items-center gap-3 p-3 rounded-2xl border text-right ${on ? 'bg-indigo-600/15 border-indigo-500/40' : 'bg-slate-900 border-slate-800'}">
          ${a.icon ? `<img src="${ea(a.icon)}" alt="" class="w-9 h-9 rounded-xl shrink-0">` : `<span class="w-9 h-9 rounded-xl bg-slate-800 shrink-0"></span>`}
          <span class="flex-1 min-w-0 text-sm font-bold ${on ? 'text-white' : 'text-slate-300'} truncate" dir="auto">${esc(a.label)}</span>
          <span class="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${on ? 'bg-indigo-600 text-white' : 'border-2 border-slate-700'}">${on ? fa('check', 'text-xs') : ''}</span>
        </button>`;
    }).join('')}</div></div>
      <aside class="tv-pick-side flex flex-col items-center justify-center gap-4 bg-slate-900 border border-slate-800 rounded-3xl p-5">
        <p class="text-sm font-bold text-slate-400">${p.chosen.length ? `${fd(p.chosen.length)} برنامه` : 'هیچ‌کدوم'}</p>
        <button type="button" data-tvnav="pick-save" onclick="tvLockPickSave()" class="tv-focus w-full py-3 rounded-2xl bg-indigo-600 text-white text-sm font-black flex items-center justify-center gap-2">${fa('check')} ذخیره</button>
      </aside></div>`;
  return tvLockPage('برنامه‌های تماشا', '', body);
}
