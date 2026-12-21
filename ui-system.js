/* ---------- مدار UI: تنظیمات، آرشیو ----------
   Settings qQaJvC8qAHaJaUT1wDhi / tAb0AcSzpRoSgSmpXE2t · Archive 4oNCwQG3fB2JffmSVxKJ / LlieWErsa2N3Y2Paci3M
   Reports JpgtE3aP90xJm2VQf5sv / v5rdZPNIGB44EChbuFsS.
   The old header menus (اعلان‌ها، پشتیبان، خروج) live on the settings page, where the reference puts them. */

/* ================= تنظیمات ================= */
/* One row for every setting: its name on the right, the current value or control on the left. A row with
   more in it opens in place (state.settingsOpen, one at a time). A line under the name only for what can't be seen. */
const setOpen = key => state.settingsOpen === key;
function toggleSetRow(key){ state.settingsOpen = setOpen(key) ? null : key; render(); }
function setRow({ name, sub = '', value = '', control = '', key = '', onclick = '', body = '', open, tone = '' }){
  const isOpen = open !== undefined ? open : !!key && setOpen(key);
  const act = key ? `toggleSetRow('${key}')` : onclick;
  const chev = key ? fa(isOpen ? 'chevron-up' : 'chevron-down', 'set-chev') : onclick ? fa('chevron-left', 'set-chev') : '';
  const inner = `
    <span class="set-name ${tone}">${name}${sub ? `<span class="set-sub">${sub}</span>` : ''}</span>
    <span class="set-value">${value}${control}${chev}</span>`;
  return `
    <div class="set-item">
      ${act ? `<button type="button" onclick="${act}" ${key ? `aria-expanded="${isOpen}"` : ''} class="set-row">${inner}</button>` : `<div class="set-row">${inner}</div>`}
      ${isOpen && body ? `<div class="set-body">${body}</div>` : ''}
    </div>`;
}
const setCard = (rows, mob, title = '') => `
  <section>
    ${title ? `<h3 class="set-title">${title}</h3>` : ''}
    <div class="set-card ${mob ? 'bg-slate-900 border border-slate-800 rounded-2xl' : 'bg-slate-950 border border-slate-800 rounded-3xl'}">${rows}</div>
  </section>`;

/* a 24-hour time, picked in a small dialog (the browser's own field follows the device's AM/PM) */
const TIME_FIELDS = {
  warnTime:['هشدار زنجیره', () => streakSettings().warnTime, v => saveStreakSettings({ warnTime:v })],
  ringTime:['زنگ زنجیره', () => streakSettings().ringTime, v => saveStreakSettings({ ringTime:v })],
  ring2Time:['زنگ دوم', () => streakSettings().ring2Time, v => saveStreakSettings({ ring2Time:v })],
  sleepFrom:['شروع خاموشی', () => tvSettings().sleepFrom, v => tvSleepSet('sleepFrom', v)],
  sleepTo:['پایان خاموشی', () => tvSettings().sleepTo, v => tvSleepSet('sleepTo', v)],
};
// a stored value goes on screen only if it reads as a time
const timeHM = v => /^([01]\d|2[0-3]):[0-5]\d/.test(v || '') ? v.slice(0, 5) : '';
const timeFa = v => timeHM(v) ? toFaDigits(timeHM(v)) : 'انتخاب';
const timeBtn = key => `<button type="button" onclick="openTimeDlg('${key}')" aria-label="${TIME_FIELDS[key][0]}" class="set-pill">${timeFa(TIME_FIELDS[key][1]())}</button>`;
function openTimeDlg(key){
  const [h = '', m = ''] = timeHM(TIME_FIELDS[key][1]()).split(':');
  state.timeDlg = { key, h, m };
  render();
}
function closeTimeDlg(){ state.timeDlg = null; render(); }
function timeDlgPick(part, v){
  state.timeDlg[part] = v;
  if(part === 'h' && !state.timeDlg.m) state.timeDlg.m = '00';
  render();
}
function timeDlgSave(){
  const d = state.timeDlg;
  if(!d || !d.h) return;
  state.timeDlg = null;
  TIME_FIELDS[d.key][2](`${d.h}:${d.m}`);
  render();
}
function timeDialog(){
  const d = state.timeDlg;
  if(!d) return '';
  const two = n => String(n).padStart(2, '0');
  const cell = (part, v) => `<button type="button" onclick="timeDlgPick('${part}', '${v}')" aria-pressed="${d[part] === v}" class="set-cell ${d[part] === v ? 'is-on' : ''}">${toFaDigits(v)}</button>`;
  const minutes = [...new Set([...Array.from({ length:12 }, (_, i) => two(i * 5)), ...(d.m ? [d.m] : [])])].sort();
  return renderDialog({ title:TIME_FIELDS[d.key][0], onClose:'closeTimeDlg()', body:`
    <div><p class="set-title">ساعت</p><div class="set-grid" dir="ltr">${Array.from({ length:24 }, (_, i) => cell('h', two(i))).join('')}</div></div>
    <div><p class="set-title">دقیقه</p><div class="set-grid" dir="ltr">${minutes.map(v => cell('m', v)).join('')}</div></div>`,
    footer: dlgPrimary(d.h ? `ثبت ${toFaDigits(`${d.h}:${d.m}`)}` : 'ساعت رو انتخاب کن', 'timeDlgSave()', d.h ? '' : 'disabled') });
}

function newTagRow(){
  return `
    <div class="mt-6 grid grid-cols-12 gap-3">
      <input type="text" id="new-tag-name" placeholder="نام تگ جدید…" onkeydown="if(event.key==='Enter'){event.preventDefault(); addTag();}" class="col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-3 text-sm text-slate-200 focus:outline-none focus:border-indigo-500/50 placeholder:text-slate-600">
      <input type="color" id="new-tag-color" value="#e24e50" aria-label="رنگ تگ" class="col-span-2 h-full min-h-[46px] bg-slate-900 border border-slate-800 rounded-2xl p-1 cursor-pointer">
      <button type="button" onclick="addTag()" class="col-span-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-2xl text-xs font-black transition-all">افزودن تگ</button>
    </div>`;
}
function pushInfo(){
  const s = state.pushStatus;
  if(s === 'ios-install') return { canToggle:false, text:'روی آیفون، اعلان فقط برای نسخهٔ نصب‌شده کار می‌کنه: توی Safari دکمهٔ اشتراک‌گذاری ← «Add to Home Screen» رو بزن، مدار رو از صفحهٔ اصلی باز کن و دوباره همین‌جا بیا.', status:'نیاز به نصب', tone:'text-amber-400' };
  if(s === 'unsupported') return { canToggle:false, text:'این مرورگر از اعلان پشتیبانی نمی‌کنه.', status:'پشتیبانی نمی‌شود', tone:'text-slate-500' };
  if(s === 'denied') return { canToggle:false, text:'اجازهٔ اعلان برای این سایت بسته شده. از تنظیمات مرورگر (یا تنظیمات گوشی ← مدار ← Notifications) اجازه بده و صفحه رو دوباره باز کن.', status:'مسدود', tone:'text-rose-400' };
  if(s === 'checking') return { canToggle:false, text:'در حال بررسی…', status:'در حال بررسی', tone:'text-slate-500' };
  const on = s === 'on' || (s === 'busy' && Notification.permission === 'granted');
  return { canToggle:s !== 'busy', on, status: on ? 'مجاز' : 'خاموش', tone: on ? 'text-emerald-400' : 'text-slate-500',
    text: on ? 'هر روز ساعت ۸ صبح یه اعلان برای بریف امروز میاد؛ هشدار تسک‌ها و چیزهای مهم هم سر وقتشون.'
             : 'با روشن کردن اعلان، هر روز ساعت ۸ صبح بدون باز کردن اپ خبردار می‌شی که توی بریف امروز چی هست، و چیزهای مهم سر وقتشون.' };
}
function restorePanel(){
  const rp = state.restorePreview;
  if(!rp) return '';
  const cur = currentBackupCounts();
  const sum = o => Object.keys(BACKUP_TABLE_LABELS).reduce((n, t) => n + (o[t] || 0), 0);
  const busy = state.backupBusy ? 'disabled' : '';
  const rows = Object.keys(BACKUP_TABLE_LABELS).filter(t => (rp.counts[t] || 0) || (cur[t] || 0))
    .map(t => `<span class="text-slate-400">${BACKUP_TABLE_LABELS[t]}</span><span class="text-left text-slate-500">${fd(cur[t] || 0)}</span><span class="text-left text-indigo-400">${fd(rp.counts[t] || 0)}</span>`).join('');
  const mode = (m, title, sub, danger) => `<button type="button" onclick="setRestoreMode('${m}')" class="p-3 rounded-xl border flex flex-col items-center gap-1 ${rp.mode === m ? (danger ? 'bg-rose-600 border-rose-500' : 'bg-indigo-600 border-indigo-500') : 'bg-slate-900 border-slate-800 opacity-60'}"><span class="text-[10px] font-black ${rp.mode === m ? 'text-white' : danger ? 'text-rose-400' : 'text-slate-400'}">${title}</span><span class="text-[8px] ${rp.mode === m ? 'text-indigo-100' : 'text-slate-600'} leading-relaxed">${sub}</span></button>`;
  return `
    <div class="p-6 bg-indigo-500/5 border border-indigo-500/20 rounded-2xl relative overflow-hidden">
      <div class="relative z-10">
        <h4 class="text-xs font-black text-indigo-400 mb-4 uppercase flex items-center gap-2">${fa('file-import')} بازگردانی نسخه پشتیبان</h4>
        <div class="bg-slate-900 border border-slate-800 rounded-xl p-4 mb-6">
          <div class="flex items-center justify-between mb-3"><span class="text-[10px] text-slate-500">${rp.backupId ? 'نسخهٔ انتخاب شده:' : 'فایل انتخاب شده:'}</span><span class="text-[10px] font-black text-white italic" dir="auto">${esc(rp.label)}${rp.createdAt ? ` — ${backupWhen(rp.createdAt)}` : ''}</span></div>
          <div class="grid grid-cols-2 gap-4">
            <div class="text-center p-2 bg-slate-950 rounded-lg"><p class="text-[8px] text-slate-600 uppercase">موجود</p><p class="text-xs font-black text-slate-400">${fd(sum(cur))} مورد</p></div>
            <div class="text-center p-2 bg-indigo-500/10 rounded-lg"><p class="text-[8px] text-indigo-500 uppercase">نسخه پشتیبان</p><p class="text-xs font-black text-indigo-400">${fd(sum(rp.counts))} مورد</p></div>
          </div>
          <details class="mt-3"><summary class="text-[10px] font-black text-slate-500 cursor-pointer">جزئیات هر بخش</summary><div class="grid grid-cols-3 gap-x-4 gap-y-1 mt-3 text-[10px]"><span></span><span class="text-left text-slate-600">الان</span><span class="text-left text-slate-600">پشتیبان</span>${rows}</div></details>
        </div>
        <div class="grid grid-cols-2 gap-3 mb-6">
          ${mode('merge', 'ادغام (Merge)', 'موارد حذف‌شده برمی‌گردند و موارد تغییرکرده به نسخهٔ پشتیبان برمی‌گردند؛ موارد جدید حفظ می‌شوند.')}
          ${mode('replace', 'جایگزینی کامل', 'همهٔ اطلاعات فعلی پاک و دقیقاً مثل پشتیبان می‌شه؛ هر چیزی که بعدش اضافه کردی از بین می‌ره.', true)}
        </div>
        <p class="text-[9px] text-slate-500 leading-relaxed mb-6">قبل از بازگردانی، یک <b>نسخه پشتیبان خودکار</b> از وضعیت فعلی ساخته می‌شه و می‌تونی واگردش کنی.</p>
        <div class="flex items-center gap-3">
          <button type="button" ${busy} onclick="confirmRestore()" class="flex-1 ${rp.mode === 'replace' ? 'bg-rose-600 hover:bg-rose-500' : 'bg-indigo-600 hover:bg-indigo-500'} text-white py-2.5 rounded-xl text-[10px] font-black transition-all disabled:opacity-50">${state.backupBusy ? 'در حال بازیابی…' : 'تایید و بازگردانی'}</button>
          <button type="button" ${busy} onclick="cancelRestore()" class="px-6 py-2.5 bg-slate-800 text-slate-400 rounded-xl text-[10px] font-black">انصراف</button>
        </div>
      </div>
    </div>`;
}
function renderRestoreModal(){
  return renderDialog({ title:'بازیابی پشتیبان', onClose: state.backupBusy ? '' : 'cancelRestore()', wide:true, body: restorePanel() });
}
function backupList(){
  const busy = state.backupBusy ? 'disabled' : '';
  if(!state.backups) return `<p class="text-[10px] text-slate-500">در حال بررسی نسخه‌های روی سرور…</p>`;
  if(!state.backups.length) return '';
  return `
    <div class="space-y-2">
      ${state.backups.map(b => `
        <div class="flex items-center justify-between gap-3 p-3 bg-slate-900/50 rounded-2xl border border-slate-800">
          <div class="min-w-0"><p class="text-[11px] font-bold text-slate-300">${backupWhen(b.createdAt)}</p><p class="text-[9px] text-slate-500">${BACKUP_KIND_LABELS[b.kind] || esc(b.kind)} · ${fd(b.counts.tasks || 0)} کار</p></div>
          <div class="flex items-center gap-2 shrink-0">
            <button type="button" ${busy} onclick="downloadStoredBackup('${b.id}')" class="px-3 py-1.5 bg-slate-800 text-slate-300 rounded-lg text-[9px] font-black disabled:opacity-50">دانلود</button>
            <button type="button" ${busy} onclick="openStoredRestore('${b.id}')" class="px-3 py-1.5 bg-indigo-500/10 text-indigo-400 rounded-lg text-[9px] font-black border border-indigo-500/10 disabled:opacity-50">برگرداندن</button>
          </div>
        </div>`).join('')}
    </div>`;
}
function backupStatusText(){
  const last = lastBackupDownload();
  return !state.backups ? 'در حال بررسی…' : last ? `آخرین دانلود: ${backupWhen(last.createdAt)}` : 'هنوز هیچ فایل پشتیبانی دانلود نکردی';
}
/* the bottom line of settings: which Madar this is. The phone app's version comes with its hello over the
   lock's channel (ui-lock.js, LockBridge.kt); the site's is the service worker's cache (sw.js CACHE_NAME). */
const madarVersion = { app:'', site:'', asked:false };
function versionLine(){
  if(!madarVersion.asked && 'caches' in window){
    madarVersion.asked = true;
    caches.keys().then(keys => {
      const n = Math.max(0, ...keys.map(k => +((/^medar-shell-v(\d+)$/.exec(k) || [])[1] || 0)));
      if(n){ madarVersion.site = String(n); if(state.view === 'settings') render(); }
    }).catch(() => {});
  }
  const text = [
    madarVersion.app && `نسخهٔ اپ ${fd(madarVersion.app).replace(/\./g, '٫')}`,
    madarVersion.site && `نسخهٔ سایت ${fd(madarVersion.site)}`,
  ].filter(Boolean).join(' · ');
  return text ? `<p class="text-center text-[10px] font-bold text-slate-600" dir="rtl">${text}</p>` : '';
}

/* ---------- «گزارش خطا» (docs/security.md، مرحلهٔ ۲) ----------
   Built once for every section: the list is SNAPSHOT_KEYS (everything loadAll puts in
   state), so a new section is in it by itself. The text comes from the state as it is
   on this device — already opened, so it reads the same with or without the vault —
   plus what helps find a bug: the site's version, the device, the page on screen,
   writes still waiting to be sent, and the last 50 errors (noteError, index.html).
   Without a ticked section only counts go. It is copied, never sent. */
const REPORT_LABELS = {
  tags:'تگ‌ها', tasks:'کارها', recurringTemplates:'کارهای تکراری', tagGoals:'اهداف هفتگی', purchases:'خریدها',
  ideas:'ایده‌ها', projects:'پروژه‌ها', projectItems:'موردهای پروژه‌ها', subscriptions:'اشتراک‌ها', reminders:'یادآورها', prompts:'پرامپت‌ها',
  wins:'تونستم', motherItems:'مادر — ملاحظه‌ها', motherSettings:'مادر — تنظیمات', homeRepairs:'تعمیرات', homeParts:'قطعه‌های تعمیر',
  homeMaint:'نگهداری خونه', englishSettings:'انگلیسی — تنظیمات', englishHomework:'تکلیف‌های انگلیسی', englishChunks:'ریزکارهای انگلیسی',
  englishPractice:'نسخهٔ حداقل انگلیسی', englishSessions:'جلسه‌های انگلیسی', englishMisses:'«کجا گیر کرد؟»', tvSettings:'تلویزیون',
};
const reportState = { picked:new Set() };
const reportLocked = () => new Set(Object.values(VAULT_FIELDS).map(s => s.state));
function reportToggle(k){
  if(reportState.picked.has(k)) reportState.picked.delete(k); else reportState.picked.add(k);
  render();
}
function reportText(){
  const counts = {}, sections = {};
  SNAPSHOT_KEYS.forEach(k => {
    const v = state[k];
    counts[k] = Array.isArray(v) ? v.length : v ? 1 : 0;
    if(reportState.picked.has(k)) sections[k] = v === undefined ? null : v;
  });
  const device = IN_TV_APP ? 'tv' : IN_WIDGET_APP ? 'widget' : IN_ANDROID_APP ? 'android-app' : isDesk() ? 'desktop' : 'phone';
  return JSON.stringify({
    report:'madar', made_at:new Date().toISOString(),
    site:madarVersion.site || null, app:madarVersion.app || null,
    device:{ kind:device, ua:navigator.userAgent, screen:`${innerWidth}x${innerHeight}@${devicePixelRatio}`, online:navigator.onLine, lang:navigator.language },
    view:state.view, data:{ loaded:dataLoaded, from_device_copy:usingLocalCopy, load_error:loadError, offline_send_failed:lastSyncNetworkFailed },
    vault:{ status:vault.status, locked:Object.entries(VAULT_FIELDS).map(([table, s]) => ({ table, cols:s.cols, section:s.state })) },
    outbox:outbox.map(i => ({ what:i.label, queued_about:new Date(i.seq).toISOString() })),
    errors:madarErrors,
    counts, sections,
  }, (k, v) => typeof v === 'string' && v.startsWith('data:') ? `[file, ${v.length} chars]` : v, 1);
}
async function reportCopy(){
  if(await copyText(reportText(), 'گزارش کپی شد — برای Claude بفرستش.')){ state.settingsOpen = null; reportState.picked.clear(); render(); }
}
function reportBody(){
  const locked = reportLocked();
  const chips = SNAPSHOT_KEYS.map(k => choiceChip(`${locked.has(k) ? fa('lock', 'text-[8px] ml-1') : ''}${esc(REPORT_LABELS[k] || k)}`,
    reportState.picked.has(k), 'reportToggle(this.dataset.k)', `data-k="${ea(k)}" aria-pressed="${reportState.picked.has(k)}"`)).join('');
  return `
    <div class="space-y-4">
      <p class="text-xs text-slate-300 leading-relaxed">نسخهٔ سایت، دستگاه، صفحهٔ فعلی، تغییرهای منتظر و خطاهای آخر همیشه توشه. متن کدوم بخش‌ها هم بیاد؟</p>
      ${chipBox(chips)}
      <div class="flex gap-3">${dlgPrimary('کپی گزارش', 'reportCopy()')}</div>
    </div>`;
}
/* Settings come in groups. The desktop shows one group at a time under tabs in the header (segTabs, as انگلیسی
   and تعمیرات do); the phone lists the groups and opens each as its own page — «back» (the arrow or the phone's
   back, index.html popstate) returns to the list. state.settingsGroup: null = the phone's list / the desktop's first tab. */
const SETTINGS_GROUPS = [
  ['tags', 'تگ‌ها و اهداف', 'tags'],
  ['notify', 'اعلان و زنگ', 'bell'],
  ['tv', 'تلویزیون', 'tv'],
  ['security', 'امنیت و دستگاه‌ها', 'shield-halved'],
  ['ai', 'هوش مصنوعی', 'robot'],
  ['data', 'پشتیبان و حساب', 'database'],
];
function setSettingsGroup(g){
  state.settingsGroup = g;
  state.settingsOpen = null;
  state.timeDlg = null;
  resetScrollOnRender = true;
  if(!isDesk()) window.scrollTo(0, 0);
  render();
}
function openSettings(g){ navigateTo('settings'); setSettingsGroup(g); }
const settingsGroupNow = () => SETTINGS_GROUPS.some(([id]) => id === state.settingsGroup) ? state.settingsGroup : null;
// the line under each group on the phone's list: what's worth knowing without opening it
function settingsGroupNote(id){
  if(id === 'tags'){
    if(tasksLocked()) return 'قفله';
    const goals = state.tags.filter(t => state.tagGoals.some(g => g.tagId === t.id)).length;
    return `${fd(state.tags.length)} تگ${goals ? ` · ${fd(goals)} با هدف هفتگی` : ''}`;
  }
  if(id === 'notify') return `اعلان ${pushInfo().status} · زنجیره ${timeFa(streakSettings().warnTime)}`;
  if(id === 'security') return vault.status === 'open' ? 'صندوق روی این دستگاه بازه' : vault.status === 'locked' ? 'صندوق روی این دستگاه بسته‌ست' : '';
  if(id === 'data') return backupStatusText();
  if(id === 'tv') return !vaultHides('tv_settings') && tvSettings().placeName ? `دمای ${esc(tvSettings().placeName)}` : '';
  if(id === 'ai'){ const open = Object.values(vault.ai || {}).filter(v => v && v !== 'none').length; return open ? `${fd(open)} بخش بازه` : 'همهٔ بخش‌ها بسته‌ان'; }
  return '';
}

/* ---------- تگ‌ها ---------- */
// desktop: one thin row a tag, every field edited in place (no «ویرایش» to open)
function tagTableDesktop(){
  if(tasksLocked()) return vaultLockCard('کارها');
  const cell = 'w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:border-indigo-500/50';
  const rows = state.tags.map(tag => {
    const g = state.tagGoals.find(x => x.tagId === tag.id);
    return `
      <div class="grid grid-cols-12 gap-3 items-center px-5 py-2.5 border-t border-slate-800/50">
        <div class="col-span-3 flex items-center gap-3 min-w-0">
          <input type="color" value="${ea(tag.color)}" aria-label="رنگ ${ea(tag.name)}" onchange="updateTagColor('${tag.id}', this.value)" class="tag-swatch w-6 h-6 shrink-0 rounded-md cursor-pointer">
          <span class="text-sm font-bold text-slate-200 truncate">${esc(tag.name)}</span>
        </div>
        <div class="col-span-2"><input type="text" inputmode="numeric" aria-label="هدف هفتگی ${ea(tag.name)} (ساعت)" placeholder="—" value="${g ? Math.round(g.weeklyMinutes / 60) : ''}" oninput="normalizeNumericInput(this)" onchange="setTagGoal('${tag.id}', (parseInt(toEnDigits(this.value))||0)*60)" class="${cell} font-black text-white"></div>
        <div class="col-span-6">${g ? `<input type="text" aria-label="چرا هدف ${ea(tag.name)} مهمه؟" placeholder="چرا مهمه؟" value="${ea(g.reason)}" onchange="setTagGoalReason('${tag.id}', this.value)" class="${cell} text-slate-200">` : ''}</div>
        <div class="col-span-1 flex justify-end"><button type="button" onclick="deleteTag('${tag.id}')" aria-label="حذف ${ea(tag.name)}" class="w-8 h-8 rounded-lg text-slate-600 hover:text-rose-500 hover:bg-rose-500/10 transition-colors">${fa('trash-can', 'text-xs')}</button></div>
      </div>`;
  }).join('');
  return `
    <div class="bg-slate-950 border border-slate-800 rounded-3xl overflow-hidden">
      ${state.tags.length ? `
        <div class="grid grid-cols-12 gap-3 px-5 pt-4 pb-2 text-[10px] font-black text-slate-500">
          <span class="col-span-3">تگ</span><span class="col-span-2">ساعت در هفته</span><span class="col-span-7">چرا این هدف مهمه؟</span>
        </div>${rows}` : `<p class="text-[11px] text-slate-500 text-center py-6">هنوز تگی نساختی</p>`}
      <div class="px-4 pb-4 ${state.tags.length ? 'pt-1' : ''}">
        ${state.newTagOpen ? newTagRow().replace('mt-6 ', 'mt-3 ') : `<button type="button" onclick="state.newTagOpen=true; render(); focusEl('new-tag-name')" class="w-full mt-3 py-2.5 border-2 border-dashed border-slate-800 rounded-2xl text-[11px] font-black text-slate-600 hover:border-indigo-500/50 hover:text-indigo-400 transition-all">${fa('plus', 'mr-1')} افزودن تگ جدید</button>`}
      </div>
    </div>`;
}
// phone: a row a tag; opening it gives colour, goal and delete
function tagListMobile(){
  if(tasksLocked()) return vaultLockCard('کارها');
  const box = 'w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-slate-200 focus:outline-none focus:border-indigo-500/50';
  const rows = state.tags.map(tag => { const g = state.tagGoals.find(x => x.tagId === tag.id); return setRow({
    name:`<span class="set-dot" style="background-color:${ea(tag.color)}"></span>${esc(tag.name)}`,
    value: g ? `${fd(Math.round(g.weeklyMinutes / 60))} ساعت در هفته` : 'بدون هدف',
    key:`tag:${tag.id}`,
    body:`
      <div class="space-y-3">
        <div class="grid grid-cols-3 gap-3">
          <div class="space-y-1.5">${fieldLabel('رنگ')}<input type="color" value="${ea(tag.color)}" onchange="updateTagColor('${tag.id}', this.value)" class="w-full h-11 bg-slate-950 border border-slate-800 rounded-xl p-1"></div>
          <div class="col-span-2 space-y-1.5">${fieldLabel('هدف هفتگی (ساعت)')}<input type="text" inputmode="numeric" placeholder="بدون هدف" value="${g ? Math.round(g.weeklyMinutes / 60) : ''}" oninput="normalizeNumericInput(this)" onchange="setTagGoal('${tag.id}', (parseInt(toEnDigits(this.value))||0)*60)" class="${box} font-black"></div>
        </div>
        ${g ? `<div class="space-y-1.5">${fieldLabel('چرا این هدف مهمه؟')}<input type="text" value="${ea(g.reason)}" onchange="setTagGoalReason('${tag.id}', this.value)" class="${box}"></div>` : ''}
        <button type="button" onclick="state.settingsOpen=null; deleteTag('${tag.id}')" class="set-danger">حذف تگ</button>
      </div>` }); }).join('');
  const add = state.newTagOpen ? `<div class="set-item"><div class="set-body">${newTagRow().replace('mt-6 ', 'mt-3 ')}</div></div>`
    : `<div class="set-item"><button type="button" onclick="state.newTagOpen=true; render(); focusEl('new-tag-name')" class="set-row"><span class="set-name text-indigo-400">${fa('plus', 'ml-2')}تگ تازه</span></button></div>`;
  return setCard(rows + add, true);
}

/* ---------- اعلان‌ها ---------- */
function notifySection(mob){
  const p = pushInfo();
  // why it can't be turned on here, only when it can't
  const why = state.pushStatus === 'denied' ? 'از تنظیمات مرورگر اجازه بده و صفحه رو دوباره باز کن.'
    : state.pushStatus === 'ios-install' || state.pushStatus === 'unsupported' ? p.text : '';
  const control = p.canToggle ? `${p.on ? `<button type="button" ${state.pushStatus === 'busy' ? 'disabled' : ''} onclick="sendTestPush()" class="set-link">آزمایش</button>` : ''}${switchBtn(p.on, p.on ? 'disablePush()' : 'enablePush()', 'اعلان روی این دستگاه')}` : `<span class="${p.tone}">${p.status}</span>`;
  return setCard(
    setRow({ name:'اعلان روی این دستگاه', sub:why, control })
    + setRow({ name:'بریف صبح', value:toFaDigits('08:00') }), mob);
}
// «زنجیره»: the evening notification, the phone's alarm and the optional second one (task-reminders.js)
function streakSettingsSection(mob){
  const s = streakSettings();
  return setCard(
    setRow({ name:'هشدار زنجیره', sub:'روزی که هنوز کاری تموم نشده', control:timeBtn('warnTime') })
    + setRow({ name:'زنگ زنجیره', sub:'روی اپ گوشی، مثل ساعت زنگ‌دار', control:timeBtn('ringTime') })
    + setRow({ name:'زنگ دوم', control:`${s.ring2 ? timeBtn('ring2Time') : ''}${switchBtn(s.ring2, `saveStreakSettings({ ring2:${!s.ring2} })`, 'زنگ دوم')}` }), mob, 'زنجیره');
}

/* ---------- هوش مصنوعی‌های وصل ---------- */
function aiSection(mob){
  return setCard(aiAccessBody() + setRow({ name:'وصل‌ها و تغییرها', onclick:"location.href='./oauth-consent.html'" }), mob);
}

/* ---------- پشتیبان و حساب ---------- */
function backupSection(mob){
  const busy = state.backupBusy ? 'disabled' : '';
  const n = (state.backups || []).length;
  const data = setCard(
    setRow({ name:'فایل پشتیبان', sub:`<span class="${backupOverdue() ? 'text-rose-400' : ''}">${backupStatusText()}</span>`,
      control:`<button type="button" ${busy} onclick="downloadBackup()" class="set-pill is-main">${state.backupBusy ? 'صبر کن…' : 'دانلود'}</button>` })
    + setRow({ name:'نسخه‌های روی سرور', sub:'هر جمعه خودکار', value: state.backups ? `${fd(n)} نسخه` : '…', key:'backups', body:backupList() })
    + setRow({ name:'برگردوندن از فایل', onclick:'pickRestoreFile()', tone:'is-quiet' })
    + (state.restorePreview ? `<div class="set-item"><div class="set-body">${restorePanel()}</div></div>` : ''), mob);
  const account = setCard(
    setRow({ name:'ایمیل', value:`<span dir="ltr">${esc(state.userEmail || '')}</span>` })
    + setRow({ name:'گزارش خطا', key:'report', body:reportBody() })
    + `<div class="set-item"><button type="button" onclick="signOut()" class="set-row"><span class="set-name is-danger">خروج از حساب</span></button></div>`, mob, 'حساب');
  return data + account;
}

// one group's cards
function settingsGroupBody(id, mob){
  if(id === 'tags') return mob ? tagListMobile() : tagTableDesktop();
  if(id === 'notify') return notifySection(mob) + streakSettingsSection(mob);
  if(id === 'tv') return tvSettingsSection(mob);
  if(id === 'security') return securitySection(mob);
  if(id === 'ai') return aiSection(mob);
  if(id === 'data') return backupSection(mob);
  return '';
}

// the desktop: the phone's list of groups as a column on the right, the open group beside it
function renderSettingsDesktop(){
  const group = settingsGroupNow() || 'tags';
  const header = deskHeader({ icon:'gear', iconBox:'bg-slate-900 text-slate-400', title:'تنظیمات', sub:'' });
  const nav = SETTINGS_GROUPS.map(([id, label, icon]) => { const note = settingsGroupNote(id), warn = id === 'data' && backupOverdue(); return `
    <button type="button" onclick="setSettingsGroup('${id}')" ${group === id ? 'aria-current="page"' : ''} class="set-nav ${group === id ? 'is-on' : ''}">
      <span class="set-nav-icon">${fa(icon, 'text-sm')}</span>
      <span class="set-name">${label}${note ? `<span class="set-sub ${warn ? 'text-rose-400' : ''}">${note}</span>` : ''}</span>
    </button>`; }).join('');
  const body = `
    <div class="set-layout">
      <nav class="set-side bg-slate-950 border border-slate-800 rounded-3xl" aria-label="گروه‌های تنظیمات">${nav}</nav>
      <div class="set-content space-y-6">
        ${settingsGroupBody(group, false)}
        ${versionLine()}
      </div>
    </div>`;
  return deskMain({ header, body }) + timeDialog();
}

function renderSettingsMobile(){
  const group = settingsGroupNow();
  if(group){
    const [, label] = SETTINGS_GROUPS.find(([id]) => id === group);
    return `
      ${mobHeader(`<div class="flex items-center gap-3">${mobIconBtn('arrow-right', 'setSettingsGroup(null)', 'بازگشت')}<h1 class="text-lg font-black text-white">${label}</h1></div>`)}
      <main class="safe-area-bottom p-4">
        <div class="space-y-6 pb-10">
          ${renderStatusBars()}
          ${settingsGroupBody(group, true)}
        </div>
      </main>
      ${timeDialog()}`;
  }
  return `
    ${mobHeader(mobTitle('تنظیمات'), `<div class="w-9 h-9 rounded-xl ring-2 ring-slate-800 bg-indigo-600/20 text-indigo-300 flex items-center justify-center text-sm font-black" aria-hidden="true">${initialOf(state.userEmail)}</div>`)}
    <main class="safe-area-bottom p-4">
      <div class="space-y-6">
        ${renderStatusBars()}
        <div class="bg-slate-900 border border-slate-800 rounded-3xl p-5 flex items-center justify-between">
          <div class="min-w-0"><h3 class="text-sm font-black text-white mb-1 truncate" dir="ltr">${esc(state.userEmail || 'حساب شما')}</h3><p class="text-[10px] text-slate-500">حساب شخصی</p></div>
        </div>
        <nav class="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
          ${SETTINGS_GROUPS.map(([id, label, icon], i) => { const note = settingsGroupNote(id), warn = id === 'data' && backupOverdue(); return `
            <button type="button" onclick="setSettingsGroup('${id}')" class="w-full p-4 flex items-center gap-3 text-right ${i ? 'border-t border-slate-800/50' : ''}">
              <div class="w-10 h-10 shrink-0 bg-indigo-600/10 text-indigo-400 rounded-xl flex items-center justify-center">${fa(icon, 'text-sm')}</div>
              <div class="min-w-0 flex-1">
                <p class="text-xs font-black text-slate-200">${label}</p>
                ${note ? `<p class="text-[10px] ${warn ? 'text-rose-400' : 'text-slate-500'} mt-0.5 truncate">${note}</p>` : ''}
              </div>
              ${warn ? `<span class="w-2 h-2 bg-rose-500 rounded-full shrink-0" aria-hidden="true"></span>` : ''}
              ${fa('chevron-left', 'text-[10px] text-slate-500 shrink-0')}
            </button>`; }).join('')}
        </nav>
        <div class="pt-4 pb-10">
          ${versionLine()}
        </div>
      </div>
    </main>`;
}

/* ================= آرشیو ================= */
function archiveTasksList(){
  const f = state.archiveFilters;
  const search = f.search.trim();
  let list = state.tasks.filter(isArchived);
  if(search) list = list.filter(t => t.title.includes(search));
  if(f.tagIds.length) list = list.filter(t => t.tagIds.some(id => f.tagIds.includes(id)));
  if(f.dateFrom) list = list.filter(t => t.completedAt && t.completedAt.slice(0, 10) >= f.dateFrom);
  if(f.dateTo) list = list.filter(t => t.completedAt && t.completedAt.slice(0, 10) <= f.dateTo);
  return [...list].sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''));
}
// one heading per Jalali month, newest first
function byJalaliMonth(list, dateOf){
  const groups = [];
  list.forEach(x => {
    const d = dateOf(x);
    const j = d ? window.jalaali.toJalaali(new Date(d)) : null;
    const label = j ? `${MONTHS_JALALI[j.jm - 1]} ${fd(j.jy)}` : 'بدون تاریخ';
    const g = groups[groups.length - 1];
    if(g && g.label === label) g.items.push(x); else groups.push({ label, items:[x] });
  });
  return groups;
}
function archiveFilterPanel(){
  if(!state.archiveFilterOpen) return '';
  const f = state.archiveFilters;
  const active = !!(f.tagIds.length || f.dateFrom || f.dateTo);
  return `
    <div class="bg-slate-950/50 border border-slate-800 rounded-2xl p-4 space-y-3">
      ${state.tags.length ? `<div class="flex items-center gap-2 flex-wrap"><span class="text-[10px] font-black text-slate-600 uppercase tracking-widest ml-1">تگ</span>${state.tags.map(t => choiceChip(esc(t.name), f.tagIds.includes(t.id), `toggleArchiveTag('${t.id}')`)).join('')}</div>` : ''}
      <div class="flex items-center gap-2 flex-wrap">
        <span class="text-[10px] font-black text-slate-600 uppercase tracking-widest ml-1">بازه‌ی تکمیل</span>
        <input type="date" value="${f.dateFrom || ''}" onchange="setArchiveDateFrom(this.value)" class="bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-[10px] text-slate-300">
        <span class="text-[10px] text-slate-500">تا</span>
        <input type="date" value="${f.dateTo || ''}" onchange="setArchiveDateTo(this.value)" class="bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-[10px] text-slate-300">
      </div>
      ${active ? `<button type="button" onclick="resetArchiveFilters()" class="text-[10px] font-black text-rose-400">پاک‌کردن فیلترها</button>` : ''}
    </div>`;
}
function archiveTaskItem(t){
  return `
    <div class="archive-item bg-slate-900/40 border border-slate-800 rounded-3xl p-5 hover:border-indigo-500/30 transition-all group flex items-center justify-between">
      <div class="flex items-center gap-4 min-w-0">
        <div class="w-8 h-8 bg-emerald-500/10 text-emerald-500 rounded-xl flex items-center justify-center shrink-0">${fa('check', 'text-xs')}</div>
        <div class="min-w-0">
          <h4 class="text-sm font-bold text-slate-400" dir="auto">${esc(t.title)}</h4>
          <div class="flex items-center gap-3 mt-1 flex-wrap">
            ${t.tagIds.map(tagById).filter(Boolean).map(g => `<span class="text-[10px] font-bold px-2 py-0.5 rounded-lg border" style="${tagTint(g.color, '0d', '1a')}">${esc(g.name)}</span>`).join('')}
            <span class="text-[10px] text-slate-600">تکمیل: ${t.completedAt ? jDate(dateKey(new Date(t.completedAt))) : '—'}</span>
            ${t.actualMin ? `<span class="text-[10px] text-slate-600">${formatDuration(t.actualMin)}${t.difficulty ? ` · ${DIFFICULTY_LABEL[t.difficulty]}` : ''}</span>` : ''}
          </div>
        </div>
      </div>
      <div class="archive-actions opacity-0 transition-opacity flex items-center gap-2">
        <button type="button" onclick="toggleTaskDone('${t.id}', event)" class="p-2 text-slate-600 hover:text-indigo-400 transition-colors" title="بازگرداندن" aria-label="بازگرداندن">${fa('rotate-left', 'text-[11px]')}</button>
        <button type="button" onclick="openTaskEditorEdit('${t.id}')" class="p-2 text-slate-600 hover:text-white transition-colors" title="ویرایش" aria-label="ویرایش">${fa('pen', 'text-[11px]')}</button>
        <button type="button" onclick="deleteTask('${t.id}', event)" class="p-2 text-slate-600 hover:text-rose-500 transition-colors" title="حذف" aria-label="حذف">${fa('trash', 'text-[11px]')}</button>
      </div>
    </div>`;
}
/* «کنار گذاشته‌ها»: shelved tasks (an AI can shelve one), back to the lists with one tap */
function shelvedItem(t, mob){
  return `
    <div class="${mob ? 'bg-slate-900 rounded-2xl p-4' : 'bg-slate-950 rounded-2xl p-5'} border border-slate-800 flex items-center justify-between gap-4">
      <div class="min-w-0">
        <h4 class="text-xs font-bold text-slate-300 mb-1" dir="auto">${esc(t.title)}</h4>
        <span class="text-[9px] font-bold text-slate-600">کنار گذاشته: ${jDate(dateKey(new Date(t.shelvedAt)))}</span>
      </div>
      <button type="button" onclick="unshelveTask('${t.id}')" class="flex items-center gap-1.5 px-3 py-2 text-[9px] font-black text-indigo-400 bg-indigo-500/5 rounded-lg border border-indigo-500/10 shrink-0">${fa('rotate-left', 'text-[10px]')}بازگشت</button>
    </div>`;
}
function renderArchiveDesktop(){
  const sec = state.archiveSection;
  const tasks = archiveTasksList();
  const bought = sortPurchases(state.purchases.filter(p => p.bought));
  const fc = state.archiveFilters.tagIds.length + (state.archiveFilters.dateFrom ? 1 : 0) + (state.archiveFilters.dateTo ? 1 : 0);
  const header = deskHeader({ icon:'box-archive', iconBox:'bg-slate-900 text-slate-400', title:'آرشیو موارد تکمیل شده', sub:'مرور و جستجو در تاریخچه فعالیت‌ها',
    right: `
      <div class="flex items-center gap-2">
        <div class="relative">
          ${fa('magnifying-glass', 'absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 text-xs')}
          <input type="text" id="archive-search" placeholder="جستجو در آرشیو..." value="${ea(state.archiveFilters.search)}" oninput="setArchiveSearch(this.value)" class="bg-slate-900 border border-slate-800 rounded-xl py-2 pr-9 pl-4 text-[11px] text-slate-300 focus:outline-none focus:border-indigo-500/50 w-48 placeholder:text-slate-600">
        </div>
        <button type="button" onclick="state.archiveFilterOpen=!state.archiveFilterOpen; render()" aria-label="فیلتر" class="w-10 h-10 bg-slate-900 border border-slate-800 rounded-xl flex items-center justify-center ${fc || state.archiveFilterOpen ? 'text-indigo-400' : 'text-slate-400'} hover:text-white transition-all">${fa('filter', 'text-xs')}</button>
      </div>` });
  const tabBtn = (id, label) => `<button type="button" onclick="setArchiveSection('${id}')" class="px-6 py-2 ${sec === id ? 'bg-indigo-500/10 text-indigo-400' : 'text-slate-500 hover:text-slate-300'} rounded-xl text-[10px] font-black">${label}</button>`;
  const sortBtn = (mode, label) => `<button type="button" onclick="setPurchaseSort('${mode}')" class="px-3 py-1 text-[9px] font-black ${state.purchaseSort === mode ? 'bg-slate-800 text-white rounded-lg' : 'text-slate-500 hover:text-slate-300'}">${label}</button>`;
  const groupsHtml = (groups, item) => groups.map((g, i) => `
    <div class="flex items-center justify-between px-2 ${i ? 'pt-6' : ''}"><h3 class="text-[10px] font-black text-slate-500 uppercase tracking-widest">${g.label}</h3></div>
    ${g.items.map(item).join('')}`).join('');
  const body = `
    <div class="max-w-4xl mx-auto space-y-8">
      <div class="flex items-center justify-between gap-4">
        <div class="flex bg-slate-900/50 p-1 rounded-2xl border border-slate-800 w-fit">${tabBtn('tasks', 'تسک‌های تکمیل شده')}${tabBtn('purchases', 'خریدهای انجام شده')}${tabBtn('shelved', 'کنار گذاشته‌ها')}</div>
        ${sec === 'purchases' ? `<div class="flex bg-slate-900 p-1 rounded-xl border border-slate-800">${sortBtn('default', 'جدیدترین')}${sortBtn('cheapest', 'ارزان‌ترین')}${sortBtn('priciest', 'گران‌ترین')}</div>` : ''}
      </div>
      ${sec === 'tasks' && !tasksLocked() ? archiveFilterPanel() : ''}
      <div class="space-y-4">
        ${sec !== 'purchases' && tasksLocked() ? vaultLockCard('کارها') : sec === 'shelved' ? (state.shelvedTasks.length ? state.shelvedTasks.map(t => shelvedItem(t, false)).join('') : emptyNote('کاری کنار گذاشته نشده', 'box-archive'))
          : sec === 'tasks'
          ? (tasks.length ? groupsHtml(byJalaliMonth(tasks, t => t.completedAt), archiveTaskItem) : emptyNote('چیزی توی آرشیو با این فیلترها پیدا نشد', 'box-archive'))
          : vaultHides('purchases') ? vaultLockCard('خریدها')
          : (bought.length ? (state.purchaseSort === 'default' ? groupsHtml(byJalaliMonth([...bought].sort((a, b) => (b.boughtAt || '').localeCompare(a.boughtAt || '')), p => p.boughtAt), boughtItemDesk) : bought.map(boughtItemDesk).join('')) : emptyNote('هنوز خریدی انجام نشده', 'bag-shopping'))}
      </div>
      <div class="p-6 bg-slate-900/20 border border-dashed border-slate-800 rounded-3xl text-center">
        <p class="text-[10px] text-slate-600 font-bold leading-relaxed">${sec === 'shelved' ? 'کارهای کنار گذاشته این‌جا می‌مونن؛ نه یادآور دارن نه توی لیست‌ها میان. با «بازگشت» سر جاشون برمی‌گردن.' : sec === 'tasks' ? `تسک‌های تکمیل‌شده‌ای که بیش از ${fd(ARCHIVE_THRESHOLD_DAYS)} روز از تکمیلشون گذشته، این‌جا نگه‌داری می‌شن تا لیست‌های فعلی خلوت بمونن. موارد آرشیو شده همچنان در گزارش‌های هوشمند تاثیرگذار هستند.` : 'خریدهایی که تیک خورده‌اند این‌جا می‌مانند؛ با «بازگشت» دوباره به لیست انتظار برمی‌گردند.'}</p>
      </div>
    </div>`;
  return deskMain({ header, body, fab: deskFab('openTaskEditorNew()', 'indigo', 'تسک جدید') });
}
function renderArchiveMobile(){
  const sec = state.archiveSection;
  const tasks = archiveTasksList();
  const byDate = [...state.purchases.filter(p => p.bought)].sort((a, b) => (b.boughtAt || '').localeCompare(a.boughtAt || ''));
  const bought = state.purchaseSort === 'cheapest' || state.purchaseSort === 'priciest' ? sortPurchases(byDate) : byDate;
  const f = state.archiveFilters;
  const sortChip = (mode, label) => `<button type="button" onclick="setPurchaseSort('${mode}')" class="bg-slate-800 px-3 py-1.5 rounded-lg text-[9px] font-black ${(state.purchaseSort === mode || (mode === 'default' && bought === byDate)) ? 'text-indigo-400' : 'text-slate-400'} border border-slate-700 whitespace-nowrap">${label}</button>`;
  const item = (title, sub, tagHtml, actions) => `
    <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex items-center justify-between gap-4 opacity-70">
      <div class="flex items-center gap-3 min-w-0">
        <div class="w-6 h-6 bg-emerald-500 text-white rounded-lg flex items-center justify-center shrink-0">${fa('check', 'text-[10px]')}</div>
        <div class="min-w-0"><h4 class="text-xs font-bold text-slate-400 line-through mb-1" dir="auto">${title}</h4><div class="flex items-center gap-2 flex-wrap"><span class="text-[8px] font-bold text-slate-600">${sub}</span>${tagHtml}</div></div>
      </div>
      <div class="flex items-center gap-2 shrink-0">${actions}</div>
    </div>`;
  return `
    <header id="header" class="sticky top-0 z-40 bg-slate-950/80 backdrop-blur-xl border-b border-slate-800/50 px-4 py-4">
      <div class="flex items-center justify-between mb-4">
        <h1 class="text-lg font-black text-white">آرشیو</h1>
        ${mobIconBtn('magnifying-glass', 'state.archiveSearchOpen=!state.archiveSearchOpen; render()', 'جست‌وجو')}
      </div>
      <div class="flex items-center gap-6">
        <button type="button" onclick="setArchiveSection('tasks')" class="${sec === 'tasks' ? 'tab-active pb-2 text-xs font-black' : 'text-slate-500 pb-2 text-xs font-bold'}">تسک‌ها</button>
        <button type="button" onclick="setArchiveSection('purchases')" class="${sec === 'purchases' ? 'tab-active pb-2 text-xs font-black' : 'text-slate-500 pb-2 text-xs font-bold'}">خریدها</button>
        <button type="button" onclick="setArchiveSection('shelved')" class="${sec === 'shelved' ? 'tab-active pb-2 text-xs font-black' : 'text-slate-500 pb-2 text-xs font-bold'}">کنار گذاشته‌ها</button>
      </div>
    </header>
    ${sec === 'tasks' && !tasksLocked() ? `
      <div class="bg-slate-900/50 border-b border-slate-800/50 px-4 py-3 flex items-center gap-3 overflow-x-auto no-scrollbar">
        <button type="button" onclick="state.archiveFilterOpen=!state.archiveFilterOpen; render()" class="bg-slate-800 px-3 py-1.5 rounded-lg text-[9px] font-black ${f.tagIds.length ? 'text-indigo-400' : 'text-slate-400'} border border-slate-700 whitespace-nowrap">${f.tagIds.length ? `${fd(f.tagIds.length)} تگ` : 'همه تگ‌ها'} ${fa('chevron-down', 'ml-1')}</button>
        <button type="button" onclick="state.archiveFilterOpen=!state.archiveFilterOpen; render()" class="bg-slate-800 px-3 py-1.5 rounded-lg text-[9px] font-black ${f.dateFrom || f.dateTo ? 'text-indigo-400' : 'text-slate-400'} border border-slate-700 whitespace-nowrap">تاریخ تکمیل ${fa('calendar', 'text-[8px] ml-1')}</button>
        <span class="bg-slate-800 px-3 py-1.5 rounded-lg text-[9px] font-black text-slate-400 border border-slate-700 whitespace-nowrap">جدیدترین ${fa('arrow-down-wide-short', 'ml-1')}</span>
      </div>` : sec === 'purchases' ? `
      <div class="bg-slate-900/50 border-b border-slate-800/50 px-4 py-3 flex items-center gap-3 overflow-x-auto no-scrollbar">
        ${sortChip('default', 'جدیدترین')}${sortChip('cheapest', 'ارزان‌ترین')}${sortChip('priciest', 'گران‌ترین')}
      </div>` : ''}
    <main class="safe-area-bottom p-4">
      ${renderStatusBars()}
      ${state.archiveSearchOpen && sec === 'tasks' && !tasksLocked() ? `
        <div class="bg-slate-900 border border-slate-800 rounded-xl p-1.5 mb-4 flex items-center gap-2">
          ${fa('magnifying-glass', 'text-slate-600 text-xs px-3')}
          <input type="text" id="archive-search" placeholder="جست‌وجو در عنوان تسک‌ها…" value="${ea(f.search)}" oninput="setArchiveSearch(this.value)" class="flex-1 bg-transparent border-none text-[11px] text-slate-200 focus:outline-none placeholder:text-slate-600 h-9">
        </div>` : ''}
      ${sec === 'tasks' && state.archiveFilterOpen && !tasksLocked() ? `<div class="mb-4">${archiveFilterPanel()}</div>` : ''}
      <div class="space-y-3">
        ${sec !== 'purchases' && tasksLocked() ? vaultLockCard('کارها') : sec === 'shelved' ? (state.shelvedTasks.length ? state.shelvedTasks.map(t => shelvedItem(t, true)).join('') : emptyNote('کاری کنار گذاشته نشده', 'box-archive')) : sec === 'tasks'
          ? (tasks.length ? tasks.map(t => item(esc(t.title), `تکمیل: ${t.completedAt ? jDate(dateKey(new Date(t.completedAt))) : '—'}`,
              t.tagIds.map(tagById).filter(Boolean).map(g => `<span class="text-[8px] font-black uppercase" style="color:${ea(g.color)}">${esc(g.name)}</span>`).join(''),
              `<button type="button" onclick="toggleTaskDone('${t.id}', event)" title="بازیابی" aria-label="بازیابی" class="w-8 h-8 flex items-center justify-center text-indigo-400 bg-indigo-500/5 rounded-lg border border-indigo-500/10">${fa('rotate-left', 'text-[10px]')}</button>
               <button type="button" onclick="openTaskEditorEdit('${t.id}')" aria-label="ویرایش" class="w-8 h-8 flex items-center justify-center text-slate-600">${fa('pen', 'text-[10px]')}</button>`)).join('') : '')
          : vaultHides('purchases') ? vaultLockCard('خریدها')
          : bought.map(p => item(esc(p.title), `${p.boughtAt ? `خرید: ${jDate(dateKey(new Date(p.boughtAt)))}` : 'خریداری شده'}${p.price != null ? ` · ${fmtPrice(p.price)}` : ''}`, '',
              `<button type="button" onclick="togglePurchaseBought('${p.id}')" title="برگرداندن به لیست" aria-label="برگرداندن به لیست" class="w-8 h-8 flex items-center justify-center text-indigo-400 bg-indigo-500/5 rounded-lg border border-indigo-500/10">${fa('rotate-left', 'text-[10px]')}</button>
               <button type="button" onclick="deletePurchase('${p.id}')" aria-label="حذف" class="w-8 h-8 flex items-center justify-center text-slate-600">${fa('trash-can', 'text-[10px]')}</button>`)).join('')}
        ${sec !== 'shelved' && !(sec === 'purchases' && vaultHides('purchases')) && (sec === 'tasks' ? tasks : bought).length < 3 ? `
          <div class="py-10 flex flex-col items-center justify-center opacity-10">
            ${fa('box-archive', 'text-6xl mb-4')}
            <p class="text-[10px] font-black uppercase tracking-widest italic text-center">تسک‌های تکمیل‌شده و خریدهای انجام‌شده</p>
          </div>` : ''}
      </div>
    </main>`;
}
