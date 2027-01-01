/* «تگ خودکار» روی harness: (await import('/tests/ui-harness/tagger-check.js')).run() — خالی یعنی درست */
export async function run(){
  const bad = [], wait = ms => new Promise(r => setTimeout(r, ms));
  const ok = (name, cond, got) => { if(!cond) bad.push(name + ': ' + JSON.stringify(got)); };
  const en = state.tags.find(t => t.name === 'انگلیسی').id, design = state.tags.find(t => t.name === 'دیزاین').id;
  const type = v => { const e = document.getElementById('editor-title'); e.focus(); e.value = v; e.dispatchEvent(new Event('input', { bubbles:true })); };
  const tile = () => document.querySelector('.te-tile[data-tile="tags"]').innerText.trim();
  const wrote = (from, s) => window.__writes.slice(from).filter(w => JSON.stringify(w).includes(s)).length;
  let from = window.__writes.length;
  openTaskEditorNew(); type('مرور لغت‌های انگلیسی');
  ok('خونهٔ تگ همون موقع عوض می‌شه', tile() === 'انگلیسی' && document.activeElement.id === 'editor-title', tile());
  editorOpenTile('tags'); type('طراحی لوگو'); ok('با عنوان عوض می‌شه', tile() === 'دیزاین' && document.querySelectorAll('.te-panel .te-chip.is-on').length === 1, tile());
  await confirmTaskEditor(); let t = state.tasks[0];
  ok('فرم', t.tagIds.join() === design && t.tagsAuto === true && wrote(from, 'task_tags') === 1, t);
  openTaskEditorEdit(t.id); await confirmTaskEditor(); ok('ذخیرهٔ بی‌تغییر، هنوز مال مدله', state.tasks.find(x => x.id === t.id).tagsAuto === true);
  openTaskEditorEdit(t.id); editorToggleTag(design); editorToggleTag(en); await confirmTaskEditor(); t = state.tasks.find(x => x.id === t.id);
  ok('درست کردن کاربر', t.tagIds.join() === en && t.tagsAuto === false, t); ok('یاد گرفت', taggerGuess('طراحی لوگو').join() === en, taggerGuess('طراحی لوگو'));
  openTaskEditorNew(); type('واژه'); editorToggleTag(en); type('واژه‌های انگلیسی'); ok('بعد از دست زدن کاربر دخالت نمی‌کنه', state.taskEditor.draft.tagIds.length === 0, state.taskEditor.draft.tagIds); closeTaskEditor();
  from = window.__writes.length; state.view = 'today'; render();
  const q = document.getElementById('today-quick-add');
  if(q){ q.value = 'تمرین گرامر انگلیسی'; await quickAddTodayTask(); await wait(50); ok('افزودن سریع', state.tasks[0].tagIds.join() === en && wrote(from, 'task_tags') === 1, state.tasks[0]); } else bad.push('کادر افزودن سریع نبود');
  from = window.__writes.length; await widgetAdd({ id:uid(), text:'فردا کلاس زبان' }); ok('ویجت', state.tasks[0].tagIds.join() === en && wrote(from, 'task_tags') === 1, state.tasks[0]);
  document.activeElement.blur(); // a focused field holds back a render that no tap asked for
  openTaskEditorNew(); type('مکالمهٔ انگلیسی'); editorSetRepeat('week'); await confirmTaskEditor(); await wait(50);
  ok('هفتگی', state.recurringTemplates.at(-1).tagIds.join() === en && state.recurringTemplates.at(-1).tagsAuto === true, state.recurringTemplates.at(-1));
  return bad;
}
