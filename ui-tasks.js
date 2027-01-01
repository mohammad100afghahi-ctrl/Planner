/* ---------- مدار UI: تسک‌ها، ویرایش تسک، تقویم ----------
   Tasks: desktop 2fiGBYM7crNc6yL52J96 (list + editor side by side), phone uJFnbriN8GQ6XbS4fuXT.
   Editor: desktop panel from the same desktop screen, phone QNkUVZaCdsbMaVQvoqSF.
   Calendar: desktop hsUthMdVU2qVDNq3Azob, phone hpZbdqYk7VAEHGta9zgy. */
const TASK_TABS_DESK = [['all','همه'], ['normal','عادی'], ['important','مهم'], ['recurring','تکرار شونده'], ['archive','آرشیو']];
const TASK_TABS_MOB = [['all','همه'], ['normal','عادی'], ['important','مهم'], ['recurring','تکرار شونده'], ['undated','بدون تاریخ']];
function setTasksTab(tab){
  if(tab === 'archive'){ state.archiveSection = 'tasks'; navigateTo('archive'); return; }
  state.tasksTab = tab;
  resetScrollOnRender = true;
  render();
}
function tasksListData(){
  let list = applyFiltersAndSort(state.tasks.filter(t => !isArchived(t)), 'tasksFilters', { dateFilter:true });
  const tab = state.tasksTab;
  if(tab === 'normal') list = list.filter(t => t.priority !== 'high');
  else if(tab === 'important') list = list.filter(t => t.priority === 'high');
  else if(tab === 'recurring') list = list.filter(t => t.recurringTemplateId);
  else if(tab === 'undated') list = list.filter(t => !t.date);
  const q = (state.tasksSearch || '').trim();
  if(q) list = list.filter(t => t.title.includes(q) || (t.notes || '').includes(q));
  return list;
}
/* The list as it's drawn: the tasks, plus the coming turn of each weekly task — that one
   has no task row until its day, and تقویم already shows it. */
function tasksListRows(){
  const rows = tasksListData().map(t => ({ t }));
  const tab = state.tasksTab, f = state.tasksFilters, q = (state.tasksSearch || '').trim();
  if(tab === 'recurring' || tab === 'undated' || f.date === 'none') return rows; // تکرار شونده lists the templates themselves
  const turns = (f.date ? getRecurringPreviewsForDate(f.date).map(tpl => ({ tpl, date:f.date })) : upcomingTurns()).filter(({ tpl }) =>
    (tab === 'important' ? tpl.priority === 'high' : tab === 'normal' ? tpl.priority !== 'high' : true) &&
    (!f.tagIds.length || tpl.tagIds.some(id => f.tagIds.includes(id))) &&
    (!f.priorities.length || f.priorities.includes(tpl.priority)) &&
    (!q || tpl.title.includes(q) || (tpl.notes || '').includes(q)));
  turns.forEach(turn => {
    // in its place by date; with another sort picked, after the open tasks
    let i = rows.findIndex(r => r.t && (r.t.done || (f.sortBy === 'default' && (r.t.date || '9999') > turn.date)));
    if(i === -1) i = rows.length;
    rows.splice(i, 0, { turn });
  });
  return rows;
}
function taskTurnItem({ tpl, date }, mob){
  const sp = mob ? 'text-[9px] font-black text-slate-400 flex items-center gap-1 bg-slate-800 px-2 py-0.5 rounded-md' : 'text-[10px] font-bold text-slate-500 flex items-center gap-1';
  const ic = mob ? 'text-[8px]' : 'text-[9px]';
  const rem = templateReminderLabel(tpl);
  return `
    <div onclick="openRecurringEditor('${tpl.id}')" class="task-list-item p-4 rounded-2xl border border-dashed border-slate-800 ${mob ? 'bg-slate-900/50 active:bg-slate-800/80' : 'bg-slate-800/40 hover:bg-slate-800/60'} flex items-center justify-between gap-4 cursor-pointer transition-all">
      <div class="flex items-center ${mob ? 'gap-3' : 'gap-4'} min-w-0">
        <div class="w-6 h-6 rounded-lg bg-indigo-500/10 text-indigo-400 flex items-center justify-center shrink-0">${fa('rotate', 'text-[10px]')}</div>
        <div class="min-w-0">
          <h4 class="text-sm font-bold text-slate-200 leading-tight mb-1.5" dir="auto">${esc(tpl.title)}</h4>
          <div class="flex items-center flex-wrap ${mob ? 'gap-2' : 'gap-3'}">
            <span class="${sp}">${fa('calendar', ic)} ${jDate(date)}</span>
            ${rem ? `<span class="${sp}">${fa('bell', ic)} ${rem}</span>` : ''}
            ${tpl.durationMin ? `<span class="${sp}">${fa(mob ? 'clock' : 'hourglass-half', ic)} ${fmtMin(tpl.durationMin)}</span>` : ''}
          </div>
        </div>
      </div>
      ${fa('chevron-left', `text-slate-700 shrink-0 ${mob ? 'text-[10px]' : 'text-xs'}`)}
    </div>`;
}
const tasksRowsHtml = (rows, mob) => rows.length
  ? rows.map(r => r.turn ? taskTurnItem(r.turn, mob) : (mob ? taskListItemMob : taskListItemDesk)(r.t)).join('')
  : tasksEmpty();
function tasksFilterPanel(){
  if(!state.filterPanelOpen.tasksFilters) return '';
  const f = state.tasksFilters;
  const todayK = dateKey(new Date()), tomK = dateKey(tomorrowDate());
  const row = (label, chips) => `<div class="flex items-center gap-2 flex-wrap"><span class="text-[10px] font-black text-slate-600 uppercase tracking-widest ml-1">${label}</span>${chips}</div>`;
  return `
    <div class="${isDesk() ? 'mx-4 mt-4' : 'mb-4'} bg-slate-950/50 border border-slate-800 rounded-2xl p-4 space-y-3">
      ${state.tags.length ? row('تگ', state.tags.map(t => choiceChip(esc(t.name), f.tagIds.includes(t.id), `toggleFilterTag('tasksFilters','${t.id}')`)).join('')) : ''}
      ${row('اولویت', ['high','medium','low'].map(p => choiceChip(PRIORITY_LABEL[p], f.priorities.includes(p), `toggleFilterPriority('tasksFilters','${p}')`)).join(''))}
      ${row('تاریخ', [
        choiceChip('امروز', f.date === todayK, `setFilterDateQuick('today')`),
        choiceChip('فردا', f.date === tomK, `setFilterDateQuick('tomorrow')`),
        choiceChip('بدون تاریخ', f.date === 'none', `setFilterDateQuick('none')`),
        `<input type="date" value="${f.date && f.date !== 'none' ? f.date : ''}" onchange="setFilterDateCustom(this.value)" class="bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-[10px] text-slate-300">`,
      ].join(''))}
      ${row('مرتب‌سازی', [['today-first','امروز اول'], ['duration-asc','کوتاه‌ترین اول'], ['duration-desc','بلندترین اول']].map(([v, l]) => choiceChip(l, f.sortBy === v, `setFilterSort('tasksFilters','${v}')`)).join(''))}
      ${filtersActive(f, true) ? `<button type="button" onclick="resetFilters('tasksFilters')" class="text-[10px] font-black text-rose-400">پاک‌کردن فیلترها</button>` : ''}
    </div>`;
}
function taskListItemDesk(t){
  const active = state.taskEditor && state.taskEditor.taskId === t.id;
  const meta = taskMetaSpans(t, { priorityLabels:PRIORITY_LABEL, showDate:true });
  return `
    <div onclick="openTaskEditorEdit('${t.id}')" class="task-list-item ${active ? 'active' : ''} p-4 rounded-2xl bg-slate-800/40 border-slate-800 flex items-center justify-between cursor-pointer transition-all hover:bg-slate-800/60 group">
      <div class="flex ${checkAlign(t)} gap-4 min-w-0">
        <button type="button" onclick="toggleTaskDone('${t.id}', event)" aria-label="${t.done ? 'برگرداندن' : 'انجام شد'}" class="w-6 h-6 ${t.done ? 'bg-emerald-500 text-white' : `border-2 ${active ? 'border-indigo-500/50' : 'border-slate-700'} bg-slate-900 text-indigo-400`} rounded-lg flex items-center justify-center shrink-0">${fa('check', `text-xs ${t.done ? '' : 'opacity-0'}`)}</button>
        <div class="min-w-0">
          <h4 class="text-sm font-bold ${t.done ? 'text-slate-500 line-through' : active ? 'text-white' : 'text-slate-200'} leading-tight" dir="auto">${esc(t.title)}</h4>
          ${meta ? `<div class="flex items-center gap-3 mt-1.5 flex-wrap">${meta}</div>` : ''}
          ${subtaskChecklist(t)}
        </div>
      </div>
      ${fa('chevron-left', `${active ? 'text-indigo-500/50' : 'text-slate-700'} text-xs shrink-0`)}
    </div>`;
}
function recurringTemplatesBlock(mob){
  const tpls = state.recurringTemplates;
  if(!tpls.length) return `<p class="text-[11px] text-slate-500 px-2 py-3">هنوز کار تکرارشونده‌ای نساختی — توی فرم «تسک جدید» تیک «تکرار هفتگی» رو بزن.</p>`;
  return tpls.map(tpl => `
    <div class="p-4 rounded-2xl ${mob ? 'bg-slate-900/50 border border-slate-800' : 'bg-slate-800/40'} flex items-center justify-between gap-3 ${tpl.active ? '' : 'opacity-50'}">
      <div class="flex items-center gap-4 min-w-0">
        <div class="w-6 h-6 rounded-lg bg-indigo-500/10 text-indigo-400 flex items-center justify-center shrink-0">${fa('rotate', 'text-[10px]')}</div>
        <div class="min-w-0">
          <h4 class="text-sm font-bold text-slate-200 leading-tight" dir="auto">${esc(tpl.title)}</h4>
          <p class="text-[10px] font-bold text-slate-500 mt-1.5">${tpl.active ? '' : 'متوقف · '}${WEEKDAY_DISPLAY_ORDER.filter(d => tpl.weekdays.includes(d)).map(d => WEEKDAYS_FA[d]).join('، ')}</p>
          ${tpl.reminderTime ? `<p class="text-[10px] font-bold text-slate-500 mt-1 flex items-center gap-1">${fa('bell', 'text-[9px]')} ${templateReminderLabel(tpl)}</p>` : ''}
        </div>
      </div>
      <div class="flex items-center gap-1 shrink-0">
        <button type="button" onclick="openRecurringEditor('${tpl.id}')" title="ویرایش" aria-label="ویرایش" class="p-2 text-slate-500 hover:text-white transition-colors">${fa('pen', 'text-xs')}</button>
        <button type="button" onclick="toggleRecurringActive('${tpl.id}')" title="${tpl.active ? 'توقف' : 'ادامه'}" aria-label="${tpl.active ? 'توقف' : 'ادامه'}" class="p-2 text-slate-500 hover:text-white transition-colors">${fa(tpl.active ? 'pause' : 'play', 'text-xs')}</button>
        <button type="button" onclick="deleteRecurringTemplate('${tpl.id}')" title="حذف تکرار" aria-label="حذف تکرار" class="p-2 text-slate-500 hover:text-rose-500 transition-colors">${fa('trash', 'text-xs')}</button>
      </div>
    </div>`).join('');
}
const tasksEmpty = () => `
  <div class="pt-8 flex flex-col items-center justify-center opacity-20">
    ${fa('list-check', 'text-6xl mb-4')}
    <p class="text-xs font-bold italic text-center">تسکی با فیلتر فعلی پیدا نشد.</p>
  </div>`;
// صندوق رمزدار: «کارها» not opened on this device — the page is its lock card
const tasksLockedDesk = (icon, title) => deskMain({ header: deskHeader({ icon, title }), body:`<div class="pt-8">${vaultLockCard('کارها')}</div>` });
const tasksLockedMob = title => `
  ${mobHeader(mobTitle(title))}
  <div class="p-4">${vaultLockCard('کارها')}</div>`;
function renderTasksDesktop(){
  if(tasksLocked()) return tasksLockedDesk('list-check', 'تسک‌ها');
  const rows = tasksListRows();
  const undated = state.tasks.filter(t => !t.done && !t.date).length;
  const fc = filterActiveCount(state.tasksFilters, true);
  const tab = state.tasksTab === 'undated' ? 'all' : state.tasksTab;
  return `
    <main class="flex-1 flex flex-col h-full overflow-hidden bg-slate-900/50 border-l border-slate-800">
      <header class="h-20 border-b border-slate-800 px-8 flex items-center justify-between shrink-0 bg-slate-950/50">
        <div class="flex items-center gap-4">
          <h1 class="text-xl font-black text-white">تسک‌ها</h1>
          <span class="text-[10px] font-bold text-indigo-400 bg-indigo-500/10 px-2 py-0.5 rounded-full border border-indigo-500/10">${fd(undated)} تسک بی‌تاریخ</span>
        </div>
        <div class="flex items-center gap-3">
          <button type="button" onclick="toggleFilterPanel('tasksFilters')" aria-label="فیلتر و مرتب‌سازی" class="w-10 h-10 bg-slate-900 border border-slate-800 rounded-xl flex items-center justify-center ${fc || state.filterPanelOpen.tasksFilters ? 'text-indigo-400' : 'text-slate-400'} hover:text-white transition-all relative">${fa('filter', 'text-xs')}${fc ? `<span class="absolute -top-1 -left-1 w-4 h-4 bg-indigo-600 text-white rounded-full text-[9px] font-black flex items-center justify-center">${fd(fc)}</span>` : ''}</button>
          <button type="button" onclick="openTaskEditorNew()" aria-label="تسک جدید" class="bg-indigo-600 hover:bg-indigo-500 text-white p-2.5 rounded-xl transition-all shadow-lg shadow-indigo-950/40">${fa('plus')}</button>
        </div>
      </header>
      <div class="px-8 py-3 border-b border-slate-800 flex items-center gap-6 shrink-0 overflow-x-auto no-scrollbar">
        ${TASK_TABS_DESK.map(([id, label]) => `<button type="button" onclick="setTasksTab('${id}')" class="${tab === id ? 'text-xs font-black text-indigo-400 border-b-2 border-indigo-500 pb-1.5 shrink-0' : 'text-xs font-bold text-slate-500 hover:text-slate-300 pb-1.5 shrink-0 transition-colors'}">${label}</button>`).join('')}
      </div>
      ${tasksFilterPanel()}
      <div class="flex-1 overflow-y-auto p-4 space-y-2 custom-scrollbar" data-scroll="tasks">
        ${renderStatusBars()}
        ${tab === 'recurring' ? `<h3 class="text-[10px] font-black text-slate-500 uppercase tracking-widest px-2 pt-2">الگوهای تکرار</h3>${recurringTemplatesBlock(false)}<h3 class="text-[10px] font-black text-slate-500 uppercase tracking-widest px-2 pt-6">نوبت‌های ساخته‌شده</h3>` : ''}
        ${tasksRowsHtml(rows, false)}
      </div>
    </main>
    ${state.taskEditor ? renderTaskEditor({ inline:true }) : `
      <aside class="w-[520px] bg-slate-950 border-r border-slate-800 flex flex-col h-full overflow-hidden shadow-2xl relative z-30">
        <header class="h-20 border-b border-slate-800 px-8 flex items-center justify-between shrink-0 bg-slate-950"><h2 class="text-base font-black text-white">ویرایش تسک</h2></header>
        <div class="flex-1 flex flex-col items-center justify-center p-8 text-center">
          ${fa('pen-to-square', 'text-6xl text-white/5 mb-6')}
          <p class="text-xs font-bold text-slate-500 leading-relaxed mb-6">یک تسک را از فهرست انتخاب کن تا جزئیاتش اینجا باز شود.</p>
          <button type="button" onclick="openTaskEditorNew()" class="px-6 py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-2xl text-xs font-black shadow-lg shadow-indigo-900/40 transition-all">+ تسک جدید</button>
        </div>
      </aside>`}`;
}
function taskListItemMob(t){
  const pills = [];
  if(t.priority === 'high') pills.push(`<span class="text-[9px] font-black text-rose-500 flex items-center gap-1 bg-rose-500/5 px-2 py-0.5 rounded-md border border-rose-500/10">${fa('flag', 'text-[8px]')} بالا</span>`);
  else if(t.priority) pills.push(`<span class="text-[9px] font-black text-slate-500 flex items-center gap-1 bg-slate-800 px-2 py-0.5 rounded-md">${fa('flag', 'text-[8px]')} ${PRIORITY_LABEL[t.priority]}</span>`);
  if(t.durationMin) pills.push(`<span class="text-[9px] font-black text-slate-400 flex items-center gap-1 bg-slate-800 px-2 py-0.5 rounded-md">${fa('clock', 'text-[8px]')} ${fmtMin(t.durationMin)}</span>`);
  if(t.date) pills.push(`<span class="text-[9px] font-black text-slate-400 flex items-center gap-1 bg-slate-800 px-2 py-0.5 rounded-md">${fa('calendar', 'text-[8px]')} ${jDate(t.date)}</span>`);
  t.tagIds.forEach(id => { const tag = tagById(id); if(tag) pills.push(`<span class="text-[9px] font-black flex items-center gap-1 px-2 py-0.5 rounded-md border" style="${tagTint(tag.color, '0d', '0d')}">${fa('tag', 'text-[8px]')} ${esc(tag.name)}</span>`); });
  const rem = reminderShort(t);
  if(rem) pills.push(`<span class="text-[9px] font-black text-slate-400 flex items-center gap-1 bg-slate-800 px-2 py-0.5 rounded-md">${fa('bell', 'text-[8px]')} ${rem}</span>`);
  if(t.recurringTemplateId) pills.push(`<span class="text-[9px] font-black text-slate-400 flex items-center gap-1 bg-slate-800 px-2 py-0.5 rounded-md">${fa('rotate', 'text-[8px]')}</span>`);
  return `
    <div onclick="openTaskEditorEdit('${t.id}')" class="block bg-slate-900/50 p-4 rounded-2xl border border-slate-800 active:bg-slate-800/80 transition-all group cursor-pointer">
      <div class="flex items-start justify-between gap-4">
        <div class="flex items-start gap-3 min-w-0">
          <button type="button" onclick="toggleTaskDone('${t.id}', event)" aria-label="${t.done ? 'برگرداندن' : 'انجام شد'}" class="w-6 h-6 ${t.done ? 'bg-emerald-500 text-white' : `border-2 ${t.priority === 'high' ? 'border-indigo-500/50' : 'border-slate-700'} bg-slate-950`} rounded-lg flex items-center justify-center shrink-0 mt-0.5">${t.done ? fa('check', 'text-[10px]') : ''}</button>
          <div class="min-w-0">
            <h4 class="text-sm font-bold ${t.done ? 'text-slate-500 line-through' : t.priority === 'high' ? 'text-white' : 'text-slate-200'} leading-tight ${pills.length ? 'mb-1.5' : ''}" dir="auto">${esc(t.title)}</h4>
            ${pills.length ? `<div class="flex flex-wrap gap-2">${pills.join('')}</div>` : ''}
            ${subtaskChecklist(t)}
          </div>
        </div>
        ${fa('chevron-left', 'text-slate-700 text-[10px] mt-1 shrink-0')}
      </div>
    </div>`;
}
function renderTasksMobile(){
  if(tasksLocked()) return tasksLockedMob('تسک‌ها');
  const rows = tasksListRows();
  const tab = state.tasksTab === 'archive' ? 'all' : state.tasksTab;
  return `
    ${mobHeader(mobTitle('تسک‌ها', `<span class="text-[9px] font-bold text-indigo-400 bg-indigo-500/10 px-2 py-0.5 rounded-full border border-indigo-500/10">${fd(rows.length)} مورد</span>`), `
      <div class="flex items-center gap-2">
        ${mobIconBtn('magnifying-glass', 'state.tasksSearchOpen=!state.tasksSearchOpen; if(!state.tasksSearchOpen) state.tasksSearch=\'\'; render()', 'جست‌وجو')}
        ${mobIconBtn('plus', 'openTaskEditorNew()', 'تسک جدید', 'primary')}
      </div>`)}
    <div class="sticky top-[69px] z-30 bg-slate-950/80 backdrop-blur-md border-b border-slate-800/50 px-4 py-3 flex items-center gap-2 overflow-x-auto no-scrollbar">
      ${TASK_TABS_MOB.map(([id, label]) => `<button type="button" onclick="setTasksTab('${id}')" class="${tab === id ? 'pill-active px-4 py-1.5 rounded-full border border-transparent text-[10px] font-black shrink-0' : 'bg-slate-900 px-4 py-1.5 rounded-full border border-slate-800 text-slate-500 text-[10px] font-bold shrink-0'}">${label}</button>`).join('')}
      <button type="button" onclick="toggleFilterPanel('tasksFilters')" aria-label="فیلتر" class="bg-slate-900 px-3 py-1.5 rounded-full border border-slate-800 ${filterActiveCount(state.tasksFilters, true) ? 'text-indigo-400' : 'text-slate-500'} text-[10px] font-bold shrink-0">${fa('sliders')}</button>
    </div>
    <main class="safe-area-bottom">
      <div class="p-4 space-y-3">
        ${renderStatusBars()}
        ${state.tasksSearchOpen ? `
          <div class="bg-slate-900 border border-slate-800 rounded-xl p-1.5 flex items-center gap-2 focus-within:border-indigo-500/50 transition-all">
            ${fa('magnifying-glass', 'text-slate-600 text-xs px-3')}
            <input type="text" id="tasks-search" placeholder="جست‌وجو در تسک‌ها..." value="${ea(state.tasksSearch)}" oninput="state.tasksSearch=this.value; refreshTasksMobileList()"
              class="flex-1 bg-transparent border-none text-[11px] text-slate-200 focus:outline-none placeholder:text-slate-600 h-9">
          </div>` : ''}
        ${tasksFilterPanel()}
        ${tab === 'recurring' ? `<h3 class="text-[10px] font-black text-slate-600 uppercase tracking-widest px-1">الگوهای تکرار</h3>${recurringTemplatesBlock(true)}<h3 class="text-[10px] font-black text-slate-600 uppercase tracking-widest px-1 pt-4">نوبت‌های ساخته‌شده</h3>` : ''}
        <div id="tasks-mobile-list" class="space-y-3">${tasksRowsHtml(rows, true)}</div>
      </div>
    </main>
    ${mobFab('openTaskEditorNew()', 'تسک جدید')}`;
}
// typing in the search box only redraws the list, so the keyboard stays up
function refreshTasksMobileList(){
  const el = document.getElementById('tasks-mobile-list');
  if(!el) return;
  el.innerHTML = tasksRowsHtml(tasksListRows(), true);
}

/* ---------- task editor ---------- */
/* Picking a day keeps the calendar open and lists that day's tasks right under
   it, so you can look through days before settling; «تأیید تاریخ» closes it. */
function renderTaskCalendarPicker(){
  const ed = state.taskEditor;
  const key = ed.draft.date || dateKey(new Date());
  const busy = new Set(state.tasks.filter(t => t.date).map(t => t.date));
  // the task being edited isn't one of «that day's other tasks»
  const dayTasks = state.tasks.filter(t => t.date === key && t.id !== ed.taskId);
  return renderPickCalendar({ jy:ed.calendarViewJY, jm:ed.calendarViewJM, date:ed.draft.date, prev:'calendarPrevMonth', next:'calendarNextMonth', pick:'calendarPickDay', dots:k => busy.has(k) }) + `
    <div class="bg-slate-900/50 border border-slate-800 rounded-3xl p-4 space-y-3">
      <div class="flex items-center justify-between px-1">
        <span class="text-xs font-black text-white">کارهای ${jDate(key)}</span>
        <span class="text-[9px] font-black text-slate-500 bg-slate-950 border border-slate-800 px-2 py-0.5 rounded-lg">${dayTasks.length ? `${fd(dayTasks.length)} کار` : 'آزاد'}</span>
      </div>
      ${dayTasks.length ? `<div class="space-y-2 max-h-56 overflow-y-auto no-scrollbar">${dayTasks.map(t => `
        <div class="p-3 bg-slate-950 rounded-xl border border-slate-800">
          <p class="text-xs font-bold ${t.done ? 'text-slate-500 line-through' : 'text-slate-200'}" dir="auto">${esc(t.title)}</p>
          ${taskMetaSpans(t) ? `<div class="flex items-center gap-3 mt-1.5 flex-wrap">${taskMetaSpans(t)}</div>` : ''}
        </div>`).join('')}</div>` : `<p class="text-[11px] text-slate-500 text-center py-2">کاری برای این روز ثبت نشده</p>`}
      <button type="button" onclick="toggleTaskCalendar()" class="w-full py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-2xl text-xs font-black shadow-lg shadow-indigo-900/40 transition-all">${fa('check', 'ml-1')}تأیید تاریخ</button>
    </div>`;
}
/* Two rows of tiles under the title (the user's choice among four drafts, 2026-12-29): seven details and the
   save button. A tile carries its own value; tapping it opens only that detail below. Same on phone and desktop. */
const TASK_TILES = { when:['calendar-day', 'کِی'], bell:['bell', 'زنگ'], tags:['tag', 'تگ'], priority:['flag', 'اولویت'], duration:['hourglass-half', 'مدت'], subtasks:['list-check', 'ریز کارها'], notes:['align-right', 'یادداشت'] };
const taskRepeat = d => d.recurring.enabled ? 'week' : d.reminderEnabled && d.reminderKind === 'yearly' ? 'year' : 'once';
function taskDayName(key){
  const n = Math.round((Date.parse(key) - Date.parse(dateKey(new Date()))) / 86400000);
  return n === 0 ? 'امروز' : n === 1 ? 'فردا' : n === 2 ? 'پس‌فردا' : n > 2 && n < 7 ? WEEKDAYS_FA[new Date(key + 'T12:00:00').getDay()] : jDate(key);
}
const bellBeforeName = n => n === 0 ? 'همون روز' : n === 7 ? 'یه هفته قبل' : `${fd(n)} روز قبل`;
// the value a tile shows, '' = not set
function taskTileValue(d, key){
  if(key === 'when'){
    if(d.recurring.enabled){
      const days = WEEKDAY_DISPLAY_ORDER.filter(x => d.recurring.weekdays.includes(x));
      return days.length === 7 ? 'هر روز' : 'هر ' + days.map(x => days.length > 1 ? WEEKDAYS_FA[x][0] : WEEKDAYS_FA[x]).join('، ');
    }
    return !d.date ? '' : taskRepeat(d) === 'year' ? `هر سال ${jDate(d.date)}` : taskDayName(d.date);
  }
  if(key === 'bell'){
    if(!d.reminderEnabled) return '';
    if(d.reminderKind === 'always' && !d.recurring.enabled) return 'تا انجام';
    const before = d.recurring.enabled ? d.reminderDaysBefore || 0 : editorBellBefore(d);
    const day = before === 0 ? '' : before > 0 && (d.recurring.enabled || BELL_BEFORE.includes(before)) ? bellBeforeName(before) : d.reminderDate ? taskDayName(d.reminderDate) : '';
    return [fd(d.reminderTime), day, d.reminderKind === 'deadline' ? 'مهلت' : ''].filter(Boolean).join('، ');
  }
  if(key === 'tags') return d.tagIds.map(tagById).filter(Boolean).map(t => t.name).join('، ');
  if(key === 'priority') return d.priority ? PRIORITY_LABEL[d.priority] : '';
  if(key === 'duration') return d.durationMin ? `${fd(d.durationMin)} دقیقه` : '';
  if(key === 'subtasks') return d.subtasks.length ? `${fd(d.subtasks.length)} ریز کار` : '';
  return (d.notes || '').trim().replace(/\s+/g, ' ').slice(0, 40);
}
function editorOpenTile(key){
  const ed = state.taskEditor;
  editorTakeSubtask();
  ed.open = ed.open === key ? null : key;
  ed.calendarOpen = ed.reminderCalendarOpen = false;
  if(document.activeElement) document.activeElement.blur(); // the keyboard makes room for the choices
  render();
}
const teChip = (label, on, onclick, extra = '') => `<button type="button" onclick="${onclick}" aria-pressed="${!!on}" class="te-chip ${on ? 'is-on' : ''}" ${extra}>${label}</button>`;
const teSeg = (options, current, fn) => `<div class="te-seg">${options.map(([v, l]) => `<button type="button" onclick="${fn}('${v}')" aria-pressed="${current === v}" class="${current === v ? 'is-on' : ''}">${l}</button>`).join('')}</div>`;
const TASK_PANELS = {
  when(ed, d){
    const today = dateKey(new Date()), strip = Array.from({ length:7 }, (_, i) => addDaysKey(today, i));
    const repeat = taskRepeat(d), far = d.date && !strip.includes(d.date);
    const repeats = [['once', 'یک‌بار'], ...(ed.mode === 'create' ? [['week', 'هر هفته']] : []), ['year', 'هر سال']];
    return `
      ${ed.isRecurringInstance ? '' : teSeg(repeats, repeat, 'editorSetRepeat')}
      ${d.recurring.enabled ? `<div class="te-days">${WEEKDAY_DISPLAY_ORDER.map(x => `<button type="button" onclick="editorToggleRecurringWeekday(${x})" aria-pressed="${d.recurring.weekdays.includes(x)}" aria-label="${WEEKDAYS_FA[x]}" class="${d.recurring.weekdays.includes(x) ? 'is-on' : ''}">${WEEKDAYS_FA[x][0]}</button>`).join('')}</div>` : `
      <div class="te-days">${strip.map((k, i) => `<button type="button" onclick="editorSetDate('${k}')" aria-pressed="${d.date === k}" aria-label="${taskDayName(k)}" class="${d.date === k ? 'is-on' : ''}"><span>${i === 0 ? 'امروز' : i === 1 ? 'فردا' : WEEKDAYS_FA[new Date(k + 'T12:00:00').getDay()][0]}</span><b>${fd(window.jalaali.toJalaali(new Date(k + 'T12:00:00')).jd)}</b></button>`).join('')}</div>
      <div class="te-row">${teChip(fa('calendar') + (far ? jDate(d.date, true) : 'تقویم'), far || ed.calendarOpen, 'toggleTaskCalendar()')}${repeat === 'year' ? '' : teChip('بدون تاریخ', !d.date, "editorSetDate('')")}</div>
      ${ed.calendarOpen ? renderTaskCalendarPicker() : ''}
      ${repeat === 'year' ? '<p class="te-note">بعد از انجام، نوبت بعدی همین روز سال آینده ساخته می‌شه.</p>' : ''}`}`;
  },
  bell(ed, d){
    const weekly = d.recurring.enabled, on = d.reminderEnabled, always = on && !weekly && d.reminderKind === 'always', timed = on && !always;
    const kind = !on ? 'off' : weekly || d.reminderKind === 'yearly' ? 'once' : d.reminderKind;
    const before = weekly ? d.reminderDaysBefore || 0 : editorBellBefore(d), own = !weekly && !BELL_BEFORE.includes(before);
    const hours = ['09:00', '12:00', '17:00', '21:00'], past = timed && !weekly && new Date(d.reminderDate + 'T' + d.reminderTime) <= new Date();
    return `
      ${teSeg([['off', 'نداره'], ['once', 'سرِ ساعت'], ...(weekly ? [] : [['deadline', 'مهلت‌دار'], ['always', 'تا انجام']])], kind, 'editorSetBell')}
      ${always ? '<p class="te-note">زنگ نمی‌زنه؛ تا انجامش ندی توی «امروز» می‌مونه.</p>' : ''}
      ${timed ? `
        <div class="te-row">${hours.map(h => teChip(fd(h), d.reminderTime === h, `editorSetBellTime('${h}')`)).join('')}${teChip(fa('clock') + (hours.includes(d.reminderTime) ? 'ساعت دیگه' : fd(d.reminderTime)), !hours.includes(d.reminderTime), "openTimeDlg('task')")}</div>
        <div class="te-row">${BELL_BEFORE.map(n => teChip(bellBeforeName(n), before === n, `editorSetBellBefore(${n})`)).join('')}${weekly
          ? `<label class="te-row te-note"><input type="text" inputmode="numeric" id="editor-bell-before" class="te-in te-num" value="${fd(before)}" oninput="editorSetBellBefore(this.value)" aria-label="چند روز قبل"> روز قبل</label>`
          : teChip(fa('calendar') + (own && d.reminderDate ? taskDayName(d.reminderDate) : 'روز دیگه'), own, 'taskReminderCalendarToggle()')}</div>
        ${!weekly && ed.reminderCalendarOpen ? renderPickCalendar({ jy:ed.reminderJY, jm:ed.reminderJM, date:d.reminderDate, prev:'taskReminderCalendarPrev', next:'taskReminderCalendarNext', pick:'taskReminderCalendarPick' }) : ''}
        ${past ? `<p class="te-note te-warn">این زمان گذشته${ed.mode === 'edit' ? '' : '؛ یه ساعت جلوتر انتخاب کن'}.</p>` : ''}
        ${weekly ? '<p class="te-note">هر نوبت، به وقت بغداد.</p>' : ''}
        ${state.pushStatus !== 'on' ? '<p class="te-note te-warn">اعلان روی این دستگاه خاموشه؛ از تنظیمات روشنش کن.</p>' : ''}` : ''}`;
  },
  tags(ed, d){
    return `<div class="te-row">${state.tags.map(t => { const on = d.tagIds.includes(t.id); return teChip(esc(t.name), on, `editorToggleTag('${t.id}')`, on ? '' : `style="color:${ea(t.color)}"`); }).join('') || '<p class="te-note">هنوز تگی نساختی؛ از تنظیمات بساز.</p>'}</div>`;
  },
  priority(ed, d){ return teSeg(['high', 'medium', 'low'].map(l => [l, PRIORITY_LABEL[l]]), d.priority, 'editorSetPriority'); },
  duration(ed, d){
    return `<div class="te-row">${[15, 30, 45, 60, 90].map(n => teChip(fd(n), d.durationMin === n, `editorSetDuration(${d.durationMin === n ? 0 : n})`)).join('')}<input type="text" inputmode="numeric" id="editor-duration" class="te-in te-num" placeholder="دقیقه" value="${d.durationMin ? fd(d.durationMin) : ''}" oninput="editorSetDuration(this.value)" aria-label="مدت به دقیقه"></div>
      ${ed.mode === 'edit' && ed.actualMinReadonly ? `<p class="te-note">${fa('clock', 'ml-1')}زمان واقعی ثبت‌شده: ${formatDuration(ed.actualMinReadonly)}</p>` : ''}`;
  },
  subtasks(ed, d){
    const desk = isDesk();
    return `<div class="te-subs">${d.subtasks.map((s, idx) => `
      <div class="te-sub" draggable="${desk}" ondragstart="editorSubtaskDragStart(event, ${idx})" ondragover="editorSubtaskDragOver(event)" ondrop="editorSubtaskDrop(event, ${idx})" ondragend="editorSubtaskDragEnd(event)">
        ${s.done ? fa('circle-check', 'text-emerald-500') : ''}
        <input type="text" dir="auto" id="editor-sub-${s.id}" class="te-in ${s.done ? 'line-through' : ''}" value="${ea(s.title)}" oninput="editorRenameSubtask('${s.id}', this.value)" aria-label="عنوان ریز کار">
        <button type="button" onclick="editorMoveSubtask(${idx}, -1)" ${idx === 0 ? 'disabled' : ''} aria-label="بالا">${fa('chevron-up')}</button>
        <button type="button" onclick="editorMoveSubtask(${idx}, 1)" ${idx === d.subtasks.length - 1 ? 'disabled' : ''} aria-label="پایین">${fa('chevron-down')}</button>
        <button type="button" onclick="editorDeleteSubtask('${s.id}')" aria-label="حذف">${fa('xmark')}</button>
      </div>`).join('')}
      <div class="te-sub"><input type="text" id="editor-subtask-input" class="te-in" enterkeyhint="next" placeholder="ریز کار بعدی…" aria-label="ریز کار تازه" onkeydown="if(event.key==='Enter' && !event.isComposing){event.preventDefault(); editorAddSubtask();}"><button type="button" onclick="editorAddSubtask()" aria-label="افزودن ریز کار">${fa('plus')}</button></div></div>`;
  },
  notes(ed, d){ return `<textarea id="editor-notes" class="te-in" rows="5" placeholder="هرچی لازمه یادت بمونه…" aria-label="یادداشت" oninput="state.taskEditor.draft.notes=this.value">${esc(d.notes || '')}</textarea>`; },
};
function taskTile(ed, key){
  const [icon, name] = TASK_TILES[key], value = taskTileValue(ed.draft, key);
  return `<button type="button" data-tile="${key}" onclick="editorOpenTile('${key}')" aria-expanded="${ed.open === key}" aria-label="${name}${value ? ': ' + ea(value) : ''}" class="te-tile ${value ? 'is-set' : ''} ${ed.open === key ? 'is-open' : ''}">${fa(icon)}<span>${esc(value) || name}</span></button>`;
}
function taskEditorBody(){
  taggerDraft(); // the title may have come from elsewhere: a microphone, a line of «دفتر»
  const ed = state.taskEditor, d = ed.draft;
  const mic = voiceMic('task', 'w-12 rounded-2xl bg-slate-900 border border-slate-800');
  return `${ed.taskId ? nbSourceBtn('task:' + ed.taskId) : ''}
    <div class="te">
      <div class="flex gap-2"><input type="text" id="editor-title" value="${ea(d.title)}" placeholder="چی کار داری؟" aria-label="عنوان تسک" enterkeyhint="done" oninput="state.taskEditor.draft.title=this.value; taggerTyped();" onkeydown="if(event.key==='Enter' && !event.isComposing){event.preventDefault(); confirmTaskEditor();}" class="${titleInputCls()} te-title min-w-0">${mic}</div>
      <div class="te-tiles">${Object.keys(TASK_TILES).map(k => taskTile(ed, k)).join('')}<button type="button" onclick="confirmTaskEditor()" class="te-save bg-indigo-600 hover:bg-indigo-500 text-white">${ed.mode === 'edit' ? 'ذخیره' : 'ثبت'}</button></div>
      ${ed.open ? `<div class="te-panel" role="group" aria-label="${TASK_TILES[ed.open][1]}">${TASK_PANELS[ed.open](ed, d)}</div>` : ''}
      ${ed.isRecurringInstance ? toggleRow(`${fa('rotate', 'text-indigo-400 ml-1')} بخشی از یک کار هفتگی`, 'این تغییرات برای تکرارهای بعدی هم اعمال شود', ed.applyToFutureRecurring, 'editorToggleApplyToFuture()') : ''}
    </div>`;
}
function renderTaskEditor({ inline } = {}){
  const ed = state.taskEditor;
  if(!ed) return '';
  const editing = ed.mode === 'edit';
  return renderEditorFrame({
    title: editing ? 'ویرایش تسک' : 'تسک جدید', inline, noFooter:true,
    body: taskEditorBody(), onClose:'closeTaskEditor()',
    onDelete: editing ? `deleteEditingTask()` : '',
    extraHead: editing ? (isDesk()
      ? `<button type="button" onclick="copyTaskToEditor('${ed.taskId}')" aria-label="کپی" title="کپی" class="w-9 h-9 rounded-xl border border-slate-800 text-slate-500 hover:text-white transition-all flex items-center justify-center">${fa('copy', 'text-sm')}</button>`
      : mobIconBtn('copy', `copyTaskToEditor('${ed.taskId}')`, 'کپی')) : '',
  });
}
function deleteEditingTask(){
  const id = state.taskEditor && state.taskEditor.taskId;
  state.taskEditor = null;
  if(id) deleteTask(id); else render();
}

/* ---------- recurring template editor ---------- */
function renderRecurringEditorModal(){
  const ed = state.recurringEditor;
  const quickVals = [15, 30, 45, 60];
  const customVal = (ed.durationMin && !quickVals.includes(ed.durationMin)) ? ed.durationMin : '';
  return renderEditorFrame({
    title:'ویرایش کار تکرارشونده', onClose:'closeRecurringEditor()', onSave:'confirmRecurringEditor()',
    body:`
      <p class="text-[11px] text-slate-400 leading-relaxed bg-indigo-600/5 border border-indigo-500/20 p-4 rounded-2xl">تغییرات روی همه‌ی تکرارهای آینده اعمال می‌شه؛ کارهای گذشته و امروز دست‌نخورده می‌مونن.</p>
      ${field('عنوان', `<input type="text" id="recurring-editor-title" value="${ea(ed.title)}" placeholder="اسم کار…" class="${titleInputCls()}">`)}
      ${field('تگ‌ها', chipBox(state.tags.map(t => `<button type="button" onclick="recurringEditorToggleTag('${t.id}')" class="px-2 py-1 rounded-lg text-[10px] font-bold border ${ed.tagIds.includes(t.id) ? '' : 'bg-slate-800 border-slate-700 opacity-60'}" style="${ed.tagIds.includes(t.id) ? tagTint(t.color, '33', '1a') : `color:${ea(t.color)}`}">${esc(t.name)}</button>`).join('') || '<span class="text-[10px] text-slate-600">تگی نداری</span>'))}
      ${field('اولویت', prioritySeg(ed.priority, 'recurringEditorSetPriority'))}
      ${field('روزهای تکرار', `<div class="flex gap-1 justify-between">${weekdayBtns(ed.weekdays, x => `recurringEditorToggleWeekday(${x})`, 'indigo', 'w-9 h-9')}</div>`)}
      ${field('مدت زمان (دقیقه)', `
        <div class="flex gap-1">${quickVals.map(v => `<button type="button" onclick="recurringEditorSetDuration(${v})" class="flex-1 py-1.5 ${ed.durationMin === v ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400'} rounded-lg text-[9px] font-black">${fd(v)}</button>`).join('')}</div>
        <input type="text" id="recurring-editor-duration" inputmode="numeric" placeholder="سفارشی" value="${customVal}" oninput="normalizeNumericInput(this)" class="w-full bg-slate-900 border border-slate-800 rounded-2xl p-3 text-sm font-black text-white focus:outline-none focus:border-indigo-500/50">`)}
      <section class="space-y-6 pt-8 border-t border-slate-800">${renderRecurringReminderFields(ed)}</section>`,
  });
}

/* ---------- pick an existing task for a calendar day ---------- */
function renderMoveTaskPickerList(){
  const { dateStr, tagIds } = state.moveTaskPicker;
  const search = state.moveTaskPicker.search.trim().toLowerCase();
  let list = state.tasks.filter(t => !t.done && t.date !== dateStr);
  if(search) list = list.filter(t => t.title.toLowerCase().includes(search));
  if(tagIds.length) list = list.filter(t => t.tagIds.some(id => tagIds.includes(id)));
  return list.length === 0
    ? `<p class="text-[11px] text-slate-500 text-center py-4">تسک انجام‌نشده‌ای با این جست‌وجو پیدا نشد</p>`
    : list.map(t => `
      <button type="button" onclick="moveTaskToDate('${t.id}')" class="w-full flex items-center justify-between gap-3 p-3 bg-slate-900/50 border border-slate-800 rounded-xl hover:border-indigo-500/30 transition-all text-right">
        <span class="text-xs font-bold text-slate-200" dir="auto">${esc(t.title)}${t.date ? ` <span class="text-[10px] text-slate-500">(${jDate(t.date)})</span>` : ''}</span>
        ${t.durationMin ? `<span class="text-[10px] font-bold text-slate-500 shrink-0">${fmtMin(t.durationMin)}</span>` : ''}
      </button>`).join('');
}
function renderMoveTaskPicker(){
  const tagIds = state.moveTaskPicker.tagIds;
  return renderDialog({ title:`کدوم کار بیاد توی ${jDate(state.moveTaskPicker.dateStr)}؟`, onClose:'cancelMoveTaskPicker()', body:`
    <input type="text" placeholder="جست‌وجو در تسک‌های انجام‌نشده…" value="${ea(state.moveTaskPicker.search)}" oninput="moveTaskPickerSetSearch(this.value)"
      onkeydown="if(event.key==='Enter'){ event.preventDefault(); this.blur(); }" class="${inputCls}">
    ${state.tags.length ? `<div class="flex flex-wrap gap-1.5">${state.tags.map(t => `<button type="button" class="pick-chip ${tagIds.includes(t.id) ? 'on' : ''} px-2 py-1 rounded-lg text-[10px] font-bold border border-slate-700 bg-slate-800 text-slate-500" onclick="moveTaskPickerToggleTag('${t.id}', this)">${esc(t.name)}</button>`).join('')}</div>` : ''}
    <div class="space-y-2" id="move-task-pick-list">${renderMoveTaskPickerList()}</div>`,
    footer: dlgSecondary('انصراف', 'cancelMoveTaskPicker()'),
  });
}

/* ---------- calendar ---------- */
function calendarSelectedKey(){
  if(!state.calendarPage.selectedDayKey) state.calendarPage.selectedDayKey = dateKey(new Date());
  return state.calendarPage.selectedDayKey;
}
function calendarPageToday(){
  const j = window.jalaali.toJalaali(new Date());
  Object.assign(state.calendarPage, { jy:j.jy, jm:j.jm, selectedDayKey:dateKey(new Date()) });
  render();
}
function calendarDayItems(key){
  return {
    tasks: state.calendarShowDated ? state.tasks.filter(t => t.date === key) : [],
    previews: state.calendarShowPreviews ? getRecurringPreviewsForDate(key) : [],
  };
}
// the month's weeks, Saturday first, padded with the neighbouring months' days
function calendarMonthCells(jy, jm){
  const monthLen = window.jalaali.jalaaliMonthLength(jy, jm);
  const g1 = window.jalaali.toGregorian(jy, jm, 1);
  const first = new Date(g1.gy, g1.gm - 1, g1.gd);
  const lead = (first.getDay() + 1) % 7;
  const cells = [];
  const total = Math.ceil((lead + monthLen) / 7) * 7;
  for(let i = 0; i < total; i++){
    const d = new Date(first.getFullYear(), first.getMonth(), first.getDate() - lead + i);
    const j = window.jalaali.toJalaali(d);
    cells.push({ key:dateKey(d), jd:j.jd, inMonth: j.jm === jm && j.jy === jy, friday: i % 7 === 6 });
  }
  return cells;
}
function calendarTaskDot(t, glow){
  const tag = t.tagIds.map(tagById).find(Boolean);
  const color = t.priority === 'high' ? '#f43f5e' : tag ? tag.color : '#e24e50';
  return `<div class="task-dot ${glow ? 'shadow-[0_0_8px_rgb(var(--t-indigo-500)/0.5)]' : ''}" style="background-color:${ea(color)}" title="${ea(t.title)}"></div>`;
}
function calendarDayCard(t){
  const pill = t.priority === 'high'
    ? `<span class="text-[9px] font-black text-rose-500 uppercase tracking-widest bg-rose-500/10 px-1.5 py-0.5 rounded border border-rose-500/10">مهم</span>`
    : t.priority === 'medium' ? `<span class="text-[9px] font-black text-amber-500 uppercase tracking-widest bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/10">متوسط</span>`
    : `<span class="text-[9px] font-black text-slate-500 uppercase tracking-widest bg-slate-800 px-1.5 py-0.5 rounded">عادی</span>`;
  const rem = reminderShort(t);
  return `
    <div onclick="openTaskEditorEdit('${t.id}')" class="bg-slate-950 p-4 rounded-2xl border border-slate-800 hover:border-indigo-500/30 transition-all group cursor-pointer ${t.done ? 'opacity-60' : ''}">
      <div class="flex items-start justify-between mb-2">
        <h4 class="text-xs font-bold ${t.done ? 'text-slate-500 line-through' : 'text-slate-200'} leading-tight" dir="auto">${esc(t.title)}</h4>
        <div class="reveal flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <button type="button" onclick="event.stopPropagation(); openTaskEditorEdit('${t.id}')" aria-label="ویرایش" class="p-1 text-slate-500 hover:text-white">${fa('pen', 'text-[10px]')}</button>
          <button type="button" onclick="toggleTaskDone('${t.id}', event)" aria-label="${t.done ? 'برگرداندن' : 'انجام شد'}" class="p-1 text-slate-500 hover:text-emerald-500">${fa(t.done ? 'rotate-left' : 'check', 'text-[10px]')}</button>
        </div>
      </div>
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-2 flex-wrap">${pill}${rem ? `<span class="text-[9px] font-bold text-slate-500">${rem}</span>` : ''}${t.durationMin ? `<span class="text-[9px] font-bold text-slate-500">${fmtMin(t.durationMin)}</span>` : ''}</div>
        ${rem ? fa('bell', 'text-[10px] text-indigo-500') : t.done ? fa('circle-check', 'text-[10px] text-emerald-500') : ''}
      </div>
    </div>`;
}
function calendarPreviewCard(tpl){
  const rem = templateReminderLabel(tpl);
  return `
    <div class="bg-slate-950/40 p-4 rounded-2xl border border-dashed border-slate-800 group">
      <div class="flex items-center justify-between mb-2">
        <h4 class="text-xs font-bold text-slate-500" dir="auto">${esc(tpl.title)}</h4>
        ${fa('rotate', 'text-[10px] text-slate-600')}
      </div>
      ${rem ? `<p class="text-[9px] font-bold text-indigo-400 mb-2 flex items-center gap-1">${fa('bell', 'text-[9px]')} ${rem}</p>` : ''}
      <div class="flex items-center justify-between">
        <span class="text-[9px] font-black text-indigo-400 bg-indigo-500/10 px-1.5 py-0.5 rounded">تکرار هفتگی</span>
        <div class="flex items-center gap-2">
          <button type="button" onclick="openRecurringEditor('${tpl.id}')" class="text-[9px] font-black text-slate-500 hover:text-white">ویرایش</button>
          <button type="button" onclick="deleteRecurringFuture('${tpl.id}')" class="text-[9px] font-black text-slate-500 hover:text-rose-500">توقف تکرار</button>
        </div>
      </div>
    </div>`;
}
function calendarDaySummary(key){
  const { tasks, previews } = calendarDayItems(key);
  const total = tasks.reduce((s, t) => s + (t.durationMin || 0), 0) + previews.reduce((s, p) => s + (p.durationMin || 0), 0);
  return `${fd(tasks.length)} تسک ثبت شده${previews.length ? ` و ${fd(previews.length)} تکرار` : ''}، ${total ? formatDuration(total) : 'بدون'} زمان تخمینی`;
}
function renderCalendarSidebarFooter(){
  if(tasksLocked()) return '';
  const box = (on, label, onclick) => `
    <button type="button" onclick="${onclick}" class="flex items-center gap-3 cursor-pointer w-full">
      <div class="w-4 h-4 rounded border border-slate-700 flex items-center justify-center ${on ? 'bg-indigo-600 text-white' : 'bg-slate-800'}">${on ? fa('check', 'text-[8px]') : ''}</div>
      <span class="text-[11px] font-bold ${on ? 'text-slate-300' : 'text-slate-500'}">${label}</span>
    </button>`;
  return `
    <div class="p-6 border-t border-slate-800 bg-slate-950">
      <div class="bg-slate-900/50 border border-slate-800 rounded-2xl p-4 mb-4">
        <h5 class="text-[9px] font-black text-slate-500 mb-3 uppercase tracking-widest">فیلتر نمایش</h5>
        <div class="space-y-3">
          ${box(state.calendarShowDated, 'تسک‌های تاریخ‌دار', 'state.calendarShowDated=!state.calendarShowDated; render()')}
          ${box(state.calendarShowPreviews, 'پیش‌نمایش تکرار شونده', 'state.calendarShowPreviews=!state.calendarShowPreviews; render()')}
        </div>
      </div>
      <button type="button" onclick="openTaskEditorNewForDate('${calendarSelectedKey()}')" class="w-full bg-indigo-600 hover:bg-indigo-500 text-white py-3 rounded-xl font-black text-sm transition-all shadow-lg shadow-indigo-900/40">+ تسک جدید</button>
    </div>`;
}
function renderCalendarDesktop(){
  if(tasksLocked()) return tasksLockedDesk('calendar', 'تقویم');
  const c = state.calendarPage;
  const sel = calendarSelectedKey();
  const todayK = dateKey(new Date());
  const cells = calendarMonthCells(c.jy, c.jm);
  const grid = cells.map(cell => {
    const { tasks, previews } = calendarDayItems(cell.key);
    const isToday = cell.key === todayK, isSel = cell.key === sel;
    const num = `<span class="text-xs ${isToday ? 'font-black text-indigo-400' : cell.friday ? 'font-black text-rose-500' : cell.inMonth ? 'font-bold text-slate-300' : 'font-bold text-slate-600'}">${fd(cell.jd)}</span>`;
    const dots = tasks.slice(0, 7).map((t, i) => calendarTaskDot(t, isSel && i === 0)).join('') + previews.slice(0, 3).map(() => `<div class="task-dot bg-slate-600"></div>`).join('');
    const more = tasks.length > 7 ? `<span class="text-[8px] font-black text-slate-500">+${fd(tasks.length - 7)}</span>` : '';
    return `
      <div onclick="calendarPageShowDay('${cell.key}')" class="calendar-day cursor-pointer ${cell.friday ? 'bg-rose-500/5' : ''} ${isSel ? 'active border-indigo-500/50' : ''} ${cell.inMonth ? '' : 'out-month'}">
        ${isToday ? `<div class="flex items-center justify-between">${num}<span class="text-[8px] font-black bg-indigo-600 text-white px-1 rounded uppercase">امروز</span></div>` : num}
        ${dots || more ? `<div class="mt-2 flex gap-1 flex-wrap items-center">${dots}${more}</div>` : ''}
      </div>`;
  }).join('');
  // list view: the month's days that have anything on them
  const listDays = cells.filter(x => x.inMonth).map(x => ({ ...x, ...calendarDayItems(x.key) })).filter(x => x.tasks.length || x.previews.length);
  const list = `
    <div class="p-8 space-y-8 max-w-3xl">
      ${listDays.length ? listDays.map(x => `
        <section>
          <button type="button" onclick="calendarPageShowDay('${x.key}')" class="flex items-center gap-3 mb-4">
            <h3 class="text-sm font-black ${x.key === sel ? 'text-indigo-400' : 'text-white'}">${WEEKDAYS_FA[new Date(x.key + 'T00:00:00').getDay()]}، ${jDate(x.key)}</h3>
            ${x.key === todayK ? `<span class="text-[8px] font-black bg-indigo-600 text-white px-1 rounded uppercase">امروز</span>` : ''}
            <span class="text-[10px] font-bold text-slate-600">${calendarDaySummary(x.key)}</span>
          </button>
          <div class="grid grid-cols-2 gap-3">${x.previews.map(calendarPreviewCard).join('')}${x.tasks.map(calendarDayCard).join('')}</div>
        </section>`).join('') : `<p class="text-xs font-bold text-slate-600 text-center py-16">برای این ماه کاری ثبت نشده</p>`}
    </div>`;
  const { tasks, previews } = calendarDayItems(sel);
  const segBtn = (on, label, v) => `<button type="button" onclick="state.calendarView='${v}'; render()" class="px-4 py-1.5 text-[10px] font-black ${on ? 'text-white bg-slate-800 rounded-lg shadow-sm' : 'text-slate-500 hover:text-slate-300'}">${label}</button>`;
  return `
    <main class="flex-1 flex flex-col h-full bg-slate-950 overflow-hidden border-l border-slate-800">
      <header class="h-20 border-b border-slate-800 px-8 flex items-center justify-between shrink-0 bg-slate-950/50">
        <div class="flex items-center gap-8">
          <div class="flex items-center gap-4">
            <h1 class="text-xl font-black text-white tracking-tight">${MONTHS_JALALI[c.jm - 1]} ${fd(c.jy)}</h1>
            <div class="flex items-center gap-1">
              <button type="button" onclick="calendarPagePrevMonth()" aria-label="ماه قبل" class="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-slate-900 transition-colors text-slate-600 hover:text-white">${fa('chevron-right', 'text-xs')}</button>
              <button type="button" onclick="calendarPageNextMonth()" aria-label="ماه بعد" class="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-slate-900 transition-colors text-slate-600 hover:text-white">${fa('chevron-left', 'text-xs')}</button>
            </div>
          </div>
          <button type="button" onclick="calendarPageToday()" class="px-4 py-1.5 border border-slate-800 rounded-lg text-[10px] font-black text-slate-400 hover:bg-slate-900 hover:text-white transition-all">امروز</button>
        </div>
        <div class="flex items-center gap-4">
          <div class="flex bg-slate-900 p-1 rounded-xl border border-slate-800">${segBtn(state.calendarView !== 'list', 'ماه', 'month')}${segBtn(state.calendarView === 'list', 'لیست', 'list')}</div>
        </div>
      </header>
      ${state.calendarView === 'list' ? `<div class="flex-1 overflow-y-auto custom-scrollbar" data-scroll="calendar-list">${renderStatusBars()}${list}</div>` : `
        <div class="grid grid-cols-7 border-b border-slate-800 bg-slate-950/80 backdrop-blur-sm">
          ${WEEKDAY_DISPLAY_ORDER.map(d => `<div class="py-3 text-center text-[10px] font-black ${d === 5 ? 'text-rose-500' : 'text-slate-500'} uppercase tracking-widest">${WEEKDAYS_FA[d]}</div>`).join('')}
        </div>
        <div class="flex-1 overflow-y-auto custom-scrollbar" data-scroll="calendar">
          ${renderStatusBars()}
          <div class="calendar-grid border-r border-slate-800">${grid}</div>
        </div>`}
    </main>
    <aside id="day-details" class="w-80 bg-slate-900 border-r border-slate-800 flex flex-col h-full shrink-0">
      <header class="h-20 border-b border-slate-800 px-8 flex items-center justify-between shrink-0">
        <h3 class="text-sm font-black text-white">${jDate(sel)}</h3>
        <div class="flex items-center gap-2">
          <button type="button" onclick="openMoveTaskPicker('${sel}')" title="انتخاب از تسک‌های موجود" aria-label="انتخاب از تسک‌های موجود" class="w-8 h-8 rounded-lg bg-slate-800 text-slate-400 flex items-center justify-center hover:text-white transition-all">${fa('arrow-right-to-bracket', 'text-xs')}</button>
          <button type="button" onclick="openTaskEditorNewForDate('${sel}')" aria-label="تسک جدید برای این روز" class="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-lg shadow-indigo-900/20 hover:bg-indigo-500 transition-all">${fa('plus', 'text-xs')}</button>
        </div>
      </header>
      <div class="flex-1 overflow-y-auto p-6 custom-scrollbar space-y-4" data-scroll="day">
        ${tasks.map(calendarDayCard).join('')}
        ${previews.map(calendarPreviewCard).join('')}
        ${!tasks.length && !previews.length ? `<div class="py-10 flex flex-col items-center text-slate-600">${fa('calendar-xmark', 'text-4xl mb-3 opacity-30')}<p class="text-[11px] font-bold">کاری برای این روز ثبت نشده</p></div>` : ''}
      </div>
      <div class="p-6 border-t border-slate-800">
        <div class="text-center p-4 rounded-2xl bg-indigo-600/5 border border-indigo-500/10">
          <p class="text-[10px] font-black text-indigo-400 mb-1">خلاصه روز</p>
          <p class="text-xs font-bold text-slate-300">${calendarDaySummary(sel)}</p>
        </div>
      </div>
    </aside>`;
}
function renderCalendarMobile(){
  if(tasksLocked()) return tasksLockedMob('تقویم');
  const c = state.calendarPage;
  const sel = calendarSelectedKey();
  const todayK = dateKey(new Date());
  const monthLen = window.jalaali.jalaaliMonthLength(c.jy, c.jm);
  const g1 = window.jalaali.toGregorian(c.jy, c.jm, 1);
  const lead = (new Date(g1.gy, g1.gm - 1, g1.gd).getDay() + 1) % 7;
  const cells = [];
  for(let i = 0; i < lead; i++) cells.push('<span class="aspect-square"></span>');
  for(let d = 1; d <= monthLen; d++){
    const g = window.jalaali.toGregorian(c.jy, c.jm, d);
    const key = dateKey(new Date(g.gy, g.gm - 1, g.gd));
    const { tasks, previews } = calendarDayItems(key);
    const busy = tasks.length || previews.length;
    const friday = (lead + d - 1) % 7 === 6;
    const isSel = key === sel, isToday = key === todayK;
    cells.push(`<button type="button" onclick="calendarPageShowDay('${key}')" class="aspect-square flex items-center justify-center rounded-xl text-xs relative ${isSel ? 'font-black bg-indigo-600 text-white shadow-lg shadow-indigo-900/40' : `font-bold ${isToday ? 'bg-slate-800/50 border border-slate-700' : friday ? 'hover:bg-rose-500/10' : 'hover:bg-slate-800'} ${friday ? 'text-rose-500' : ''}`}">${fd(d)}${busy ? `<span class="absolute bottom-1.5 w-1 h-1 ${isSel ? 'bg-white' : 'bg-indigo-400'} rounded-full"></span>` : ''}</button>`);
  }
  while(cells.length % 7) cells.push('<span class="aspect-square"></span>');
  const { tasks, previews } = calendarDayItems(sel);
  const selDate = new Date(sel + 'T00:00:00');
  const item = t => {
    const rem = reminderShort(t);
    return `
      <div onclick="openTaskEditorEdit('${t.id}')" class="bg-slate-900 border border-slate-800 p-4 rounded-2xl flex items-center justify-between gap-4 cursor-pointer">
        <div class="flex items-center gap-3 min-w-0">
          <button type="button" onclick="toggleTaskDone('${t.id}', event)" aria-label="${t.done ? 'برگرداندن' : 'انجام شد'}" class="w-6 h-6 ${t.done ? 'bg-emerald-500 text-white' : `border-2 ${rem ? 'border-indigo-500' : 'border-slate-700'} bg-slate-950`} rounded-lg flex items-center justify-center shrink-0">${t.done ? fa('check', 'text-[10px]') : rem ? fa('check', 'text-[10px] text-indigo-500 opacity-30') : ''}</button>
          <div class="min-w-0">
            <h4 class="text-xs font-bold ${t.done ? 'text-slate-500 line-through' : 'text-slate-200'}" dir="auto">${esc(t.title)}</h4>
            <div class="flex items-center gap-2 mt-1"><span class="text-[9px] font-bold ${rem ? 'text-indigo-400' : 'text-slate-500'}">${rem || (t.durationMin ? fmtMin(t.durationMin) : 'برنامه‌ریزی شده')}</span></div>
          </div>
        </div>
        ${fa(rem ? 'bell' : 'chevron-left', `${rem ? 'text-indigo-500' : 'text-slate-600'} text-[10px] shrink-0`)}
      </div>`;
  };
  return `
    ${mobHeader(mobTitle('تقویم جلالی', `<span class="text-[10px] font-bold text-indigo-400 bg-indigo-500/10 px-2.5 py-1 rounded-full border border-indigo-500/10">${fd(c.jy)}</span>`), `
      <div class="flex items-center gap-2">
        ${mobIconBtn('chevron-right', 'calendarPagePrevMonth()', 'ماه قبل')}
        <button type="button" onclick="calendarPageToday()" class="text-sm font-black px-2">${MONTHS_JALALI[c.jm - 1]}</button>
        ${mobIconBtn('chevron-left', 'calendarPageNextMonth()', 'ماه بعد')}
      </div>`)}
    <main class="safe-area-bottom">
      <div class="p-4">
        ${renderStatusBars()}
        <div class="bg-slate-900/50 border border-slate-800 rounded-3xl p-4">
          <div class="grid grid-cols-7 gap-1 mb-4 text-center">
            ${['ش','ی','د','س','چ','پ','ج'].map((w, i) => `<span class="text-[9px] font-black ${i === 6 ? 'text-rose-400' : 'text-slate-600'} uppercase tracking-widest">${w}</span>`).join('')}
          </div>
          <div class="grid grid-cols-7 gap-1 text-center">${cells.join('')}</div>
        </div>
        <div class="mt-8 space-y-4">
          <div class="flex items-center justify-between px-2">
            <h3 class="text-sm font-black text-white">برنامه ${WEEKDAYS_FA[selDate.getDay()]}، ${jDate(sel)}</h3>
            <div class="flex items-center gap-3">
              <button type="button" onclick="openMoveTaskPicker('${sel}')" class="text-[10px] font-black text-slate-500">${fa('arrow-right-to-bracket', 'ml-1')}از تسک‌ها</button>
              <button type="button" onclick="openTaskEditorNewForDate('${sel}')" class="text-[10px] font-black text-indigo-400">+ افزودن تسک</button>
            </div>
          </div>
          <div class="space-y-3">
            ${tasks.map(item).join('')}
            ${previews.map(tpl => { const rem = templateReminderLabel(tpl); return `
              <div class="bg-slate-900 border border-dashed border-slate-800 p-4 rounded-2xl flex items-center justify-between gap-4 opacity-70">
                <div class="flex items-center gap-3 min-w-0">
                  <div class="w-6 h-6 border-2 border-slate-800 rounded-lg bg-slate-950 shrink-0"></div>
                  <div class="min-w-0">
                    <h4 class="text-xs font-bold text-slate-400" dir="auto">${esc(tpl.title)}</h4>
                    <div class="flex items-center gap-3 mt-1">
                      <span class="text-[9px] font-bold ${rem ? 'text-indigo-400' : 'text-slate-500'}">${rem || 'تکرار هفتگی — خودش ساخته می‌شه'}</span>
                      <button type="button" onclick="openRecurringEditor('${tpl.id}')" class="text-[9px] font-black text-indigo-400">ویرایش</button>
                      <button type="button" onclick="deleteRecurringFuture('${tpl.id}')" class="text-[9px] font-black text-rose-400">توقف</button>
                    </div>
                  </div>
                </div>
                ${fa(rem ? 'bell' : 'rotate', `${rem ? 'text-indigo-500' : 'text-slate-600'} text-[10px] shrink-0`)}
              </div>`; }).join('')}
            ${!tasks.length && !previews.length ? `<p class="text-[11px] font-bold text-slate-600 text-center py-6">کاری برای این روز ثبت نشده</p>` : ''}
          </div>
        </div>
      </div>
    </main>`;
}
