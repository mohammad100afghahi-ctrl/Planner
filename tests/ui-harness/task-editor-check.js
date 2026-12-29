/* فرم تسک (ui-tasks.js taskEditorBody) روی harness:
     (await import('/tests/ui-harness/task-editor-check.js')).run()
   خالی یعنی درست. هم روی گوشی (۳۶۰ و ۳۷۵) بزن هم دسکتاپ. */
export async function run(){
  const bad = [], wait = ms => new Promise(r => setTimeout(r, ms));
  const ok = (name, cond, got) => { if(!cond) bad.push(`${name}${got === undefined ? '' : ': ' + JSON.stringify(got)}`); };
  const $ = s => document.querySelector(s);
  const hit = label => { const b = [...document.querySelectorAll('.te button')].find(e => (e.getAttribute('aria-label') || e.textContent).trim().startsWith(label)); if(!b) return bad.push('نیست: ' + label); b.click(); };
  const type = (id, v) => { const e = document.getElementById(id); if(!e) return bad.push('نیست: #' + id); e.focus(); e.value = v; e.dispatchEvent(new Event('input', { bubbles:true })); };
  const look = name => {
    const w = innerWidth;
    document.querySelectorAll('.te button, .te input, .te textarea').forEach(e => {
      const r = e.getBoundingClientRect(), t = e.id || e.textContent.trim().slice(0, 14) || e.getAttribute('aria-label');
      if(r.left < 0 || r.right > w + 1) bad.push(`${name} بیرون: ${t}`);
      if(e.tagName === 'BUTTON' && !e.closest('.aspect-square') && !e.className.includes('aspect-square') && !e.className.includes('w-9') && !e.className.includes('w-10') && r.height < 40 && !/تأیید/.test(t)) bad.push(`${name} کوتاه: ${t} ${r.height}`);
      if(e.tagName === 'BUTTON' && e.scrollWidth > e.clientWidth + 1) bad.push(`${name} بریده: ${t}`);
    });
  };
  const draft = () => state.taskEditor.draft, today = dateKey(new Date()), day = n => addDaysKey(today, n);
  const writes = (table, from) => window.__writes.slice(from).filter(w => JSON.stringify(w).includes(table));

  // همهٔ جزئیات با هم
  let from = window.__writes.length;
  openTaskEditorNew();
  ok('پیش‌فرض امروز', draft().date === today, draft().date); look('خالی');
  type('editor-title', 'کار آزمایشی');
  hit('کِی'); look('کِی'); hit('فردا'); ok('فردا', draft().date === day(1));
  hit('تقویم'); look('تقویم'); hit('تأیید تاریخ');
  hit('زنگ'); hit('سرِ ساعت'); look('زنگ'); ok('ساعت پیش‌فرض', draft().reminderTime === '09:00' && draft().reminderDate === day(1), [draft().reminderTime, draft().reminderDate]);
  hit('۱۷:۰۰'); hit('۱ روز قبل'); ok('یه روز قبل', draft().reminderDate === today, draft().reminderDate);
  hit('کِی'); [...document.querySelectorAll('.te-days button')][5].click(); ok('زنگ با روز کار می‌ره', draft().reminderDate === day(4), draft().reminderDate);
  hit('زنگ'); hit('روز دیگه'); look('تقویم زنگ');
  hit('ساعت دیگه'); ok('پنجرهٔ ساعت', !!state.timeDlg); timeDlgPick('h', '08'); timeDlgPick('m', '20'); timeDlgSave(); ok('ساعت دلخواه', draft().reminderTime === '08:20');
  hit('مهلت‌دار');
  hit('تگ'); look('تگ'); $('.te-panel .te-chip').click(); hit('اولویت'); look('اولویت'); hit('بالا');
  hit('مدت'); look('مدت'); type('editor-duration', '۲'); type('editor-duration', '۲۵'); ok('مدت', draft().durationMin === 25, draft().durationMin); ok('نشانگر سر جاشه', document.activeElement.id === 'editor-duration');
  hit('ریز کارها'); type('editor-subtask-input', 'الف'); hit('افزودن ریز کار'); type('editor-subtask-input', 'ب'); look('ریز کار');
  hit('یادداشت'); ok('ریز کار نیمه‌کاره نپرید', draft().subtasks.length === 2, draft().subtasks); type('editor-notes', 'یادداشت بلند برای دیدن بریده شدن متن');
  look('پر'); hit('ثبت'); await wait(300);
  let t = state.tasks[0];
  ok('ثبت شد', !state.taskEditor && t.title === 'کار آزمایشی' && t.date === day(5) && t.priority === 'high' && t.durationMin === 25 && t.tagIds.length === 1 && t.subtasks.length === 2 && t.notes && t.reminderKind === 'deadline', t);
  ok('زنگش', new Date(t.reminderAt).getHours() === 8 && dateKey(new Date(t.reminderAt)) === day(4), t.reminderAt);
  ok('نوشته شد', writes('subtasks', from).length && writes('task_tags', from).length, window.__writes.slice(from).length);

  // ویرایش بدون تغییر، چیزی رو عوض نکنه
  const same = x => JSON.stringify([x.title, x.date, x.priority, x.durationMin, x.tagIds, x.notes, x.reminderAt, x.reminderKind, x.subtasks.map(s => s.title)]);
  for(const x of state.tasks.filter(x => !x.done).slice(0, 8)){
    const was = same(x); openTaskEditorEdit(x.id); look('ویرایش');
    for(const k of Object.keys(TASK_TILES)){ editorOpenTile(k); look('ویرایش ' + k); }
    await confirmTaskEditor(); ok('ویرایش ' + x.title, !state.taskEditor && same(state.tasks.find(y => y.id === x.id)) === was, same(x)); state.taskEditor = null;
  }
  // هر هفته
  openTaskEditorNew(); type('editor-title', 'هفتگی'); hit('کِی'); hit('هر هفته'); look('هفته'); ok('یه روز انتخاب شده', draft().recurring.weekdays.length === 1);
  WEEKDAY_DISPLAY_ORDER.forEach(x => { if(!draft().recurring.weekdays.includes(x)) editorToggleRecurringWeekday(x); }); ok('هر روز', taskTileValue(draft(), 'when') === 'هر روز');
  hit('زنگ'); hit('سرِ ساعت'); look('زنگ هفته'); type('editor-bell-before', '۲'); hit('ثبت'); await wait(200);
  const tpl = state.recurringTemplates.at(-1); ok('قالب هفتگی', tpl.title === 'هفتگی' && tpl.weekdays.length === 7 && tpl.reminderTime === '09:00' && tpl.reminderDaysBefore === 2, tpl);
  // هر سال، تا انجام، بدون تاریخ، سریع با Enter
  openTaskEditorNew(); type('editor-title', 'سالانه'); hit('کِی'); hit('فردا'); hit('هر سال'); look('سال'); hit('ثبت'); await wait(100);
  t = state.tasks[0]; ok('سالانه', t.title === 'سالانه' && t.reminderKind === 'yearly' && !!t.reminderAt && t.date === day(1), t);
  openTaskEditorEdit(t.id); hit('زنگ'); hit('نداره'); ok('بی‌زنگ دیگه سالانه نیست', taskRepeat(draft()) === 'once'); closeTaskEditor();
  openTaskEditorNew(); type('editor-title', 'همیشه'); hit('زنگ'); hit('تا انجام'); hit('ثبت'); await wait(100); ok('تا انجام', state.tasks[0].reminderKind === 'always' && !state.tasks[0].reminderAt);
  openTaskEditorNew(); type('editor-title', 'بعداً'); hit('زنگ'); hit('سرِ ساعت'); hit('کِی'); hit('بدون تاریخ'); $('#editor-title').dispatchEvent(new KeyboardEvent('keydown', { key:'Enter', bubbles:true })); await wait(100);
  ok('بدون تاریخ', state.tasks[0].title === 'بعداً' && !state.tasks[0].date && !state.tasks[0].reminderAt, state.tasks[0]);
  // زنگ گذشته ثبت نمی‌شه و پنل زنگ باز می‌شه
  openTaskEditorNew(); type('editor-title', 'گذشته'); hit('زنگ'); hit('سرِ ساعت'); hit('۳ روز قبل'); hit('یادداشت'); hit('ثبت'); await wait(100); ok('زنگ گذشته', state.taskEditor && state.taskEditor.open === 'bell'); closeTaskEditor();
  return bad;
}
