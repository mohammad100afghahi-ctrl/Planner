/* «زمان‌بندی بلوکی» (ui-blocks.js) on the sample data. In the harness page's console (/app?view=today, phone or desktop size):
     (await import('/tests/ui-harness/blocks-check.js')).run()      → the failures; empty = all good
   Moves the page's clock and drives the page with the events a finger and a mouse send. Reload afterwards. */
const wait = ms => new Promise(r => setTimeout(r, ms));
const RealDate = window.Date;
function clock(h, m = 0, days = 0){
  const base = new RealDate(); base.setDate(base.getDate() + days); base.setHours(h, m, 0, 0);
  const shift = base.getTime() - RealDate.now();
  window.Date = class extends RealDate { constructor(...a){ if(a.length) super(...a); else super(RealDate.now() + shift); } static now(){ return RealDate.now() + shift; } };
}
const grid = () => document.querySelector('.tb-grid');
const box = id => document.querySelector(`[data-tb="${id}"]`);
const yOf = min => { const r = grid().getBoundingClientRect(), from = +grid().dataset.from; return r.top + (min - from) / (1440 - from) * r.height; };
const xMid = () => { const r = grid().getBoundingClientRect(); return r.left + r.width / 2; };
function scrollToMin(min){ const pane = isDesk() ? document.querySelector('[data-scroll="main"]') : window; pane.scrollBy(0, yOf(min) - innerHeight / 2); }
function mouse(type, el, x, y, more = {}){ el.dispatchEvent(new PointerEvent(type, { bubbles:true, cancelable:true, pointerId:1, isPrimary:true, pointerType:'mouse', button:0, clientX:x, clientY:y, ...more })); }
async function mouseDrag(from, to, opts = {}){
  const x = xMid(), el = document.elementFromPoint(x, from); mouse('pointerdown', el, x, from);
  for(let i = 1; i <= 6; i++){ mouse('pointermove', document, x, from + (to - from) * i / 6); await wait(8); }
  if(opts.mid) opts.mid();
  if(opts.escape) document.dispatchEvent(new KeyboardEvent('keydown', { key:'Escape', bubbles:true, cancelable:true }));
  mouse('pointerup', document, x, to); await wait(20);
}
async function finger(from, to, hold, el0){
  const x = xMid(), el = el0 || document.elementFromPoint(x, from);
  const touch = y => new Touch({ identifier:7, target:el, clientX:x, clientY:y });
  const send = (type, y) => { const e = new TouchEvent(type, { bubbles:true, cancelable:true, touches:type === 'touchend' ? [] : [touch(y)], changedTouches:[touch(y)] }); el.dispatchEvent(e); return e.defaultPrevented; };
  mouse('pointerdown', el, x, from, { pointerType:'touch' }); send('touchstart', from);
  await wait(hold);
  let held = false;
  for(let i = 1; i <= 6; i++){ held = send('touchmove', from + (to - from) * i / 6); await wait(8); }
  mouse('pointerup', el, x, to, { pointerType:'touch' });
  send('touchend', to); await wait(20);
  return held; // the page's own scroll was stopped
}
// what a tap or a key calls: render() waits while a field has the focus, unless the person's own event asked for it
const byHand = fn => (...a) => { let r; const b = document.createElement('button'); b.onclick = e => { e.stopPropagation(); r = fn(...a); }; document.body.append(b); b.click(); b.remove(); return r; };
const [render, tbNew, tbOpen, tbDone, tbClose, tbDelete, tbPickTask, tbPlace, tbReplan, tbSetDay, tbCopyHabits, triggerUndo] =
  ['render', 'tbNew', 'tbOpen', 'tbDone', 'tbClose', 'tbDelete', 'tbPickTask', 'tbPlace', 'tbReplan', 'tbSetDay', 'tbCopyHabits', 'triggerUndo'].map(n => byHand((...a) => window[n](...a)));
export async function run(){
  const bad = [], ok = (name, v, got) => { if(!v) bad.push(name + (got !== undefined ? ' — ' + JSON.stringify(got) : '')); };
  const day = () => dateKey(state.today), mk = (id, start, end, o = {}) => ({ id, day:day(), start, end, title:'', taskIds:[], carried:false, ...o });
  const at = id => { const b = state.timeBlocks.find(x => x.id === id); return b && [b.start, b.end]; };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const task = (id, o = {}) => ({ id, title:id, notes:'', done:false, completedAt:null, tagIds:[], priority:null, subtasks:[], date:day(), durationMin:null, actualMin:null, recurringTemplateId:null, ...taskReminderFromRow({}), ...o });
  const set = (tasks, blocks) => { state.tasks = tasks; state.timeBlocks = blocks; state.undoToast = state.infoToast = state.saveError = null; state.tbEdit = null; state.tbDay = ''; state.tbFrom = null; tbSkipUntil = 0; render(); };
  const noOverlap = () => { const l = tbBlocks(tbDay()).filter(b => !b.carried); return l.every((b, i) => !i || l[i - 1].end <= b.start) && l.every(b => b.start >= 0 && b.end <= 1440 && b.end > b.start); };
  try{
    clock(9, 0); state.today = new Date(); state.view = 'today'; if(!tbOn()) tbToggle();

    // a waiting task finds its own room, with a breath around it, and can be taken back
    set([task('a', { durationMin:60 }), task('b', { durationMin:20 }), task('c')], [mk('x', 600, 660, { title:'جلسه' })]);
    tbPlace('a'); ok('no room for 60+15 before 10: after the meeting', same(state.timeBlocks.find(b => b.taskIds[0] === 'a').start, 675), state.timeBlocks);
    triggerUndo(); ok('undo a place', state.timeBlocks.length === 1);
    tbPlace('b'); ok('30 minutes fit before the meeting', state.timeBlocks.find(b => b.taskIds[0] === 'b').start === 540, state.timeBlocks);
    ok('placed task leaves the row', !tbWaiting(day()).own.some(t => t.id === 'b'));

    // an older task comes to today with its block, and goes back with undo
    set([task('old', { date:'2020-01-01' })], []);
    tbPlace('old'); ok('old task dated today', state.tasks[0].date === day()); triggerUndo(); ok('and back', state.tasks[0].date === '2020-01-01' && !state.timeBlocks.length);

    // mouse: move pushes the next ones; Escape leaves everything
    const three = () => [mk('p', 600, 660, { title:'یک' }), mk('q', 660, 720, { title:'دو' }), mk('r', 780, 840, { title:'سه' })];
    set([], three()); scrollToMin(660); await mouseDrag(yOf(630), yOf(645), { escape:true }); ok('escape', same(at('p'), [600, 660]), at('p'));
    await mouseDrag(yOf(630), yOf(645)); ok('move +15 pushes', same([at('p'), at('q'), at('r')], [[615, 675], [675, 735], [780, 840]]), [at('p'), at('q'), at('r')]);
    ok('the push can be undone', !!state.undoToast); triggerUndo(); ok('undo move', same([at('p'), at('q')], [[600, 660], [660, 720]]));
    await mouseDrag(yOf(630), yOf(690)); ok('onto the next one: they trade places', same([at('p'), at('q'), at('r')], [[660, 720], [600, 660], [780, 840]]), [at('p'), at('q'), at('r')]);
    set([], three()); scrollToMin(700); await mouseDrag(yOf(630), yOf(855)); ok('on the lower half of a far one: after it', same([at('p'), at('q'), at('r')], [[840, 900], [660, 720], [780, 840]]), [at('p'), at('q'), at('r')]);
    set([], three()); scrollToMin(660); await mouseDrag(yOf(690), yOf(645)); ok('upwards pushes the one before', noOverlap() && at('q')[0] === 615 && at('p')[0] === 675, [at('p'), at('q'), at('r')]);
    // the grip
    set([], three()); scrollToMin(690); await wait(20);
    const g = box('p').querySelector('[data-grip]').getBoundingClientRect(); await mouseDrag(g.top + g.height / 2, yOf(705)); ok('stretch pushes', same([at('p'), at('q'), at('r')], [[600, 705], [705, 765], [780, 840]]), [at('p'), at('q'), at('r')]);
    // drawing
    set([], three()); scrollToMin(900); await mouseDrag(yOf(900), yOf(990)); ok('draw 15:00–16:30', state.tbEdit && state.tbEdit.start === 900 && state.tbEdit.len === 90, state.tbEdit);
    state.tbEdit.title = 'x'; tbDone(); ok('drawn block kept', state.timeBlocks.length === 4 && noOverlap());
    // a click opens / makes
    set([], three()); scrollToMin(690); await wait(500);
    document.elementFromPoint(xMid(), yOf(690)).click(); ok('click opens', state.tbEdit && state.tbEdit.id === 'q'); tbClose();
    grid().dispatchEvent(new MouseEvent('click', { bubbles:true, clientX:xMid(), clientY:yOf(740) })); ok('click in a one-hour gap makes a block that fits', state.tbEdit && state.tbEdit.start === 720 && state.tbEdit.len === 60, state.tbEdit); tbClose();

    // a finger: a quick slide scrolls, a hold lifts
    set([], three()); scrollToMin(690); await wait(20);
    ok('a swipe is a scroll', !(await finger(yOf(690), yOf(750), 30)) && same(at('q'), [660, 720]), at('q'));
    ok('a hold stops the scroll', await finger(yOf(690), yOf(750), 420)); ok('a hold moves', at('q')[0] !== 660 && noOverlap(), at('q'));
    set([], three()); scrollToMin(900); await finger(yOf(905), yOf(1000), 420); ok('a hold on an empty hour draws', state.tbEdit && state.tbEdit.start === 900 && state.tbEdit.len >= 90, state.tbEdit); tbClose();
    ok('nothing left lifted', !tbDrag && !document.querySelector('.tb-ghost, .tb-up') && !document.documentElement.classList.contains('tb-moving'));

    // the end of the day
    set([task('z', { durationMin:240 })], [mk('n', 1320, 1440, { title:'شب' })]); clock(21, 0); render();
    tbPlace('z'); ok('no room before midnight: said, nothing changed', state.timeBlocks.length === 1 && state.infoToast, state.timeBlocks);
    clock(23, 50); render(); set([task('late')], []); tbPlace('late'); ok('23:50: nothing fits', !state.timeBlocks.length && state.infoToast);

    // replan: crossed out behind, new place ahead, not counted twice, undone in one go
    clock(12, 0); set([task('s1'), task('s2', { done:true, completedAt:new Date().toISOString() }), task('s3')], [mk('m1', 540, 600, { taskIds:['s1', 's2'] }), mk('m2', 610, 670, { taskIds:['s3'] }), mk('m3', 720, 780, { title:'ناهار' })]);
    ok('two slipped', tbSlipped(tbBlocks(day())).length === 2 && !!document.querySelector('.tb-slip'));
    tbReplan(); const fresh = state.timeBlocks.filter(b => !['m1', 'm2', 'm3'].includes(b.id));
    ok('replanned after now, open tasks only', fresh.length === 2 && fresh.every(b => b.start >= 720) && same(fresh.map(b => b.taskIds), [['s1'], ['s3']]) && noOverlap(), fresh);
    ok('no more slipped', !document.querySelector('.tb-slip')); triggerUndo(); ok('undo replan', state.timeBlocks.length === 3 && !state.timeBlocks.some(b => b.carried));

    // the day before now is rolled up, and unrolls
    set([], [mk('e1', 420, 480, { title:'صبح' }), mk('e2', 780, 840, { title:'عصر' })]); ok('earlier block rolled up', !box('e1') && document.querySelector('.tb-earlier').textContent.includes('۱')); document.querySelector('.tb-earlier').click(); ok('and unrolled', !!box('e1'));

    // ticks, tasks leaving, a deleted task coming back
    set([task('k')], [mk('kb', 720, 780, { taskIds:['k'] })]); box('kb').querySelector('.tb-tick').click(); ok('tick finishes the task', state.tasks[0].done && !state.tbEdit); ok('done look', box('kb').classList.contains('tb-done'));
    await toggleTaskDone('k'); state.tasks[0].date = '2030-01-01'; render(); ok('a task moved away takes its block', !box('kb')); state.tasks[0].date = day(); render();
    await deleteTask('k'); ok('deleted task', !box('kb')); triggerUndo(); ok('and back with undo', !!box('kb'));
    tbOpen('kb'); tbDelete(); ok('delete block keeps the task', !state.timeBlocks.length && state.tasks.length === 1); triggerUndo(); ok('undo delete', same(at('kb'), [720, 780]));

    // window: several tasks, a named block that is a task, nothing to save
    set([task('t1', { durationMin:30 }), task('t2', { durationMin:15 })], []); tbNew(840); tbPickTask('t1'); tbPickTask('t2'); ok('length follows the tasks', state.tbEdit.len === 45, state.tbEdit.len); tbDone();
    ok('one block, two tasks', state.timeBlocks.length === 1 && state.timeBlocks[0].taskIds.length === 2 && !tbWaiting(day()).own.length);
    tbNew(960); tbDone(); ok('empty is not saved', !!state.tbEdit && state.timeBlocks.length === 1); state.tbEdit.title = '<img src=x onerror=window.__xss=1> "\'`'; state.tbEdit.asTask = true; tbDone(); ok('named as a task', state.tasks[0].title.startsWith('<img') && state.timeBlocks[1].taskIds[0] === state.tasks[0].id);
    tbNew(1080); state.tbEdit.title = '<img src=x onerror=window.__xss=1> "\'`'; tbDone(); tbNew(1200); await wait(60); ok('text stays text', !window.__xss && !document.querySelector('#app img[src=x]'));
    const chip = [...document.querySelectorAll('.modal-overlay .te-chip')].find(c => c.textContent.includes('<img')); if(chip) chip.click(); ok('a name with quotes can be picked again', !!chip && state.tbEdit.title.includes('onerror'), state.tbEdit.title); tbClose();

    // every block, short ones too, says its hours; the names on offer: the user's own, then the ready ones
    set([], [mk('w1', 780, 795, { title:'کوتاه' }), mk('w2', 840, 870, { title:'نیم' }), mk('w3', 900, 1000, { title:'فیلم' })]);
    ok('hours on every block', ['w1', 'w2', 'w3'].every(id => { const el = box(id).querySelector('.tb-time'), r = el.getBoundingClientRect(), o = box(id).getBoundingClientRect(); return el.querySelectorAll('b').length === 2 && r.left >= o.left && r.right <= o.right && r.bottom <= o.bottom + 1; }));
    tbNew(1100); const offered = [...document.querySelectorAll('.tb-win .te-chip')].map(c => c.textContent.trim()); ok('only the user\'s own names on offer', same([...offered].sort(), ['فیلم', 'نیم', 'کوتاه'].sort()), offered); tbClose();
    set([], []); tbNew(1100); ok('no names yet: nothing offered', !document.querySelector('.tb-win .te-chip')); tbClose();
    // every task of a block is on the page, whole inside it, and its name is never smaller than the hours
    const pack = (n, len, title = '') => { set(Array.from({ length:n }, (_, i) => task('p' + i)), [mk('pk', 780, 780 + len, { title, taskIds:Array.from({ length:n }, (_, i) => 'p' + i) })]);
      const o = box('pk').getBoundingClientRect(), names = [...box('pk').querySelectorAll('.tb-name')];
      return { seen:names.length, inside:names.every(x => { const r = x.getBoundingClientRect(); return r.height > 0 && r.width > 30 && r.top >= o.top - 1 && r.bottom <= o.bottom + 1; }), lead:names.every(x => parseFloat(getComputedStyle(x).fontSize) >= parseFloat(getComputedStyle(box('pk').querySelector('.tb-time b')).fontSize)) }; };
    for(const [n, len] of [[1, 15], [2, 15], [1, 30], [2, 30], [3, 30], [2, 45], [3, 45], [4, 45], [2, 60], [3, 60], [5, 60], [6, 90]]){ const g = pack(n, len); ok(`${n} tasks in ${len} minutes all seen`, g.seen === n && g.inside && g.lead, g); }
    { const g = pack(2, 45, 'اسم'); ok('a named block: its name and both tasks', g.seen === 3 && g.inside, g); }

    // Escape closes the time dialog, then the window
    set([task('es')], []); tbNew(900); tbPickTask('es'); ok('the chosen task is painted', getComputedStyle(document.querySelector('.tb-win .te-chip.is-on')).backgroundColor !== getComputedStyle(document.querySelector('.tb-at')).backgroundColor);
    byHand(() => openTimeDlg('tbStart'))(); const esc = () => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key:'Escape', bubbles:true, cancelable:true }));
    esc(); ok('Escape: the time first', !state.timeDlg && !!state.tbEdit, [!!state.timeDlg, !!state.tbEdit]); esc(); ok('then the window', !state.tbEdit && !document.querySelector('.tb-win'));

    // tomorrow
    set([task('tm', { date:tbTomorrow() })], [mk('h', 780, 840, { title:'ناهار' })]); tbSetDay('tomorrow'); ok('the title says tomorrow', document.querySelector('#app h1, #app h2').textContent.includes('فردا'), document.querySelector('#app h1, #app h2').textContent); ok('tomorrow offers its own tasks', tbWaiting(tbDay()).own.length === 1); ok('and today\'s named blocks', !!document.querySelector('.tb-empty button'));
    byHand(() => document.querySelector('#app button[aria-label="تسک جدید"]').click())(); ok('+ makes a task for tomorrow', state.taskEditor && state.taskEditor.draft.date === tbTomorrow()); state.taskEditor = null; render();
    tbCopyHabits(); ok('copied', tbBlocks(tbTomorrow()).length === 1); tbPlace('tm'); ok('placed tomorrow at 9', tbBlocks(tbTomorrow())[0].start === 540);
    clock(0, 5, 1); state.today = new Date(); render(); ok('past midnight it is today', tbDay() === dateKey(new Date()) && tbBlocks(tbDay()).length === 2);
    clock(12, 0); state.today = new Date();

    // the server refuses: said out loud
    set([], three()); window.__failWrite = ['time_blocks']; tbOpen('p'); tbDelete(); await wait(100); ok('a refused save is said', !!state.saveError);
    // two devices put two blocks on one hour: both seen
    set([], [mk('o1', 780, 840, { title:'یک' }), mk('o2', 780, 840, { title:'دو' })]); ok('overlap shows both', box('o2').classList.contains('tb-lane') && box('o1').getBoundingClientRect().right > box('o2').getBoundingClientRect().right + 20);
    // random pushes never overlap or fall off the day
    for(let i = 0; i < 400; i++){
      let bl = []; for(let k = 0; k < 6; k++){ const len = 15 * (1 + Math.floor(Math.random() * 8)), s = tbRoom(bl, len, 15 * Math.floor(Math.random() * 60)); if(s != null) bl.push(mk('r' + k, s, s + len, { title:'r' })); }
      if(bl.length < 2) continue;
      const m = bl[Math.floor(Math.random() * bl.length)], len = m.end - m.start, s = 15 * Math.floor(Math.random() * ((1440 - len) / 15 + 1)), pos = tbSettle(bl, { ...m, start:s, end:s + len, was:i % 2 ? [m.start, m.end] : undefined });
      if(!pos) continue;
      const l = bl.map(b => pos.get(b.id) || [b.start, b.end]).sort((a, b) => a[0] - b[0]);
      if(l.some((p, j) => p[1] > 1440 || (j && l[j - 1][1] > p[0]))){ ok('random push', false, { bl:bl.map(b => [b.id, b.start, b.end]), m:[m.id, s, s + len], pos:[...pos] }); break; }
    }
  }catch(e){ bad.push('crashed: ' + e.stack); }
  finally{ window.Date = RealDate; }
  return bad;
}
