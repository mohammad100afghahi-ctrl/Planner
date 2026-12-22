/* ---------- «پروژه‌ها» ----------
   Bugs, ideas and questions of the things being built, one folder per project,
   kept apart from «دفتر» (which can send lines here, ui-notes.js). An item moves تازه → دادم به AI → حل شد:
     · a new one's circle marks it done straight away (most are reminders, told
       to an AI in other words); «انتخاب» turns the circles into tick boxes, and the
       ticked ones go to «دادم به AI» as they are, or «کپی برای AI» copies them as
       one text (to paste into any AI chat) and moves them there;
     · there, «حل شد», or «هنوز خرابه» — back to تازه with a note of what is
       still wrong, which goes out with the next copy.
   Phone: project chips, then one stage at a time. Desktop: the three stages
   side by side. Tables: projects, project_items, project_item_images
   (sql/projects.sql). Every delete waits out an undo window like elsewhere. */

const PROJECT_KINDS = {
  bug:{ one:'ایراد', many:'ایرادها', icon:'bug' },
  idea:{ one:'ایده', many:'ایده‌ها', icon:'lightbulb' },
  question:{ one:'سؤال', many:'سؤال‌ها', icon:'circle-question' },
};
const PROJECT_STAGES = {
  new:{ label:'تازه', icon:'circle-dot', empty:'چیز تازه‌ای نیست' },
  ai:{ label:'دادم به AI', icon:'robot', empty:'چیزی دست AI نیست' },
  done:{ label:'حل شد', icon:'circle-check', empty:'هنوز چیزی حل نشده' },
};
// the colour a new project starts with (changeable like a tag's)
const PROJECT_COLORS = ['#e24e50', '#ffb700', '#d9783a', '#7fbf6a', '#22c7dd', '#8b8cf0', '#e06bb0', '#c9c9d1'];
const PROJECT_PICK_KEY = 'medar-project'; // the project last open, on this device

/* ---------- rows ---------- */
const projectFromRow = r => ({ id:r.id, name:r.name, color:r.color, position:r.position || 0, createdAt:r.created_at || '' });
const projectItemFromRow = r => ({
  id:r.id, projectId:r.project_id, kind:r.kind, stage:r.stage, body:r.body || '', note:r.note || '',
  createdAt:r.created_at || '', stageAt:r.stage_at || r.created_at || '',
  images:(r.project_item_images || []).map(im => ({ id:im.id, dataUrl:im.data_url })),
});

/* asked for with the rest in loadAll(); a failure here never takes the other sections with it */
function loadProjectRows(){
  const ask = q => Promise.resolve(q).catch(error => ({ data:null, error }));
  return Promise.all([
    ask(sb.from('projects').select('*').order('position').order('created_at')),
    ask(selectAllRows(() => sb.from('project_items').select('*, project_item_images(id, data_url, position)')
      .order('created_at', { ascending:true }).order('id', { ascending:true })
      .order('position', { foreignTable:'project_item_images', ascending:true }))),
  ]);
}
function applyProjectRows([projects, items]){
  try{
    if(projects.error) throw projects.error;
    if(items.error) throw items.error;
    state.projects = projects.data.map(projectFromRow);
    state.projectItems = items.data.map(projectItemFromRow);
    projectsTableReady = true;
  } catch(e){
    console.error('load projects failed', e);
    if(!state.projects) state.projects = [];
    if(!state.projectItems) state.projectItems = [];
  }
}

/* live changes from another device or the connector */
function registerProjectsSync(channel){
  registerRealtimeSync(channel, 'projects', {
    onInsert(row){ if(state.projects.some(p => p.id === row.id)) return; state.projects.push(projectFromRow(row)); render(); },
    onUpdate(row){ const p = state.projects.find(x => x.id === row.id); if(!p) return; Object.assign(p, projectFromRow(row)); render(); },
    onDelete(old){
      state.projects = state.projects.filter(p => p.id !== old.id);
      state.projectItems = state.projectItems.filter(i => i.projectId !== old.id);
      render();
    },
  });
  registerRealtimeSync(channel, 'project_items', {
    onInsert(row){ if(projectItem(row.id)) return; state.projectItems.push(projectItemFromRow(row)); render(); },
    onUpdate(row){
      const i = projectItem(row.id);
      if(!i) return;
      // a row change carries no images: keep the ones on screen
      Object.assign(i, projectItemFromRow(row), { images:i.images });
      render();
    },
    onDelete(old){ state.projectItems = state.projectItems.filter(i => i.id !== old.id); render(); },
  });
  registerRealtimeSync(channel, 'project_item_images', {
    onInsert(row){
      const i = projectItem(row.item_id);
      if(!i || i.images.some(im => im.id === row.id)) return;
      i.images.push({ id:row.id, dataUrl:row.data_url });
      render();
    },
    onDelete(old){
      state.projectItems.forEach(i => { i.images = i.images.filter(im => im.id !== old.id); });
      render();
    },
  });
}

/* ---------- reading ---------- */
const projectItem = id => state.projectItems.find(i => i.id === id);
// projects with something still open come first, the one written to (or sent back) most recently leading;
// the rest keep the order they were made in
const projectLastOpen = id => (state.projectItems || []).reduce((m, i) => {
  if(i.projectId !== id || i.stage === 'done') return m;
  const at = i.stage === 'new' ? i.stageAt : i.createdAt;
  return at > m ? at : m;
}, '');
const sortedProjects = () => {
  const last = new Map(state.projects.map(p => [p.id, projectLastOpen(p.id)]));
  return [...state.projects].sort((a, b) => (last.get(b.id) || '').localeCompare(last.get(a.id) || '')
    || a.position - b.position || a.createdAt.localeCompare(b.createdAt));
};
function currentProject(){
  const list = sortedProjects();
  let want = state.projectPick;
  if(!want) try{ want = localStorage.getItem(PROJECT_PICK_KEY); }catch(_e){}
  return list.find(p => p.id === want) || list[0] || null;
}
function rememberProject(id){
  state.projectPick = id;
  try{ localStorage.setItem(PROJECT_PICK_KEY, id); }catch(_e){}
}
// newest arrival in a stage first, so one sent back shows at the top
const projectItemsOf = (projectId, stage) => state.projectItems
  .filter(i => i.projectId === projectId && i.stage === stage)
  .sort((a, b) => b.stageAt.localeCompare(a.stageAt));
// the ticked ones still there to copy (another device may have moved or removed some)
const projectSelected = p => p ? projectItemsOf(p.id, 'new').filter(i => state.projectSel.includes(i.id)) : [];
// what finishing one is called: a bug is fixed, an idea done, a question answered
const projectDoneLabel = i => i.kind === 'question' ? 'جواب گرفتم' : i.kind === 'idea' ? 'انجام شد' : 'حل شد';
const projectColor = p => /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : PROJECT_COLORS[0];

/* ---------- choosing ---------- */
function clearProjectMarks(){ state.projectSel = []; state.projectPicking = false; state.projectNote = null; }
// «انتخاب» on/off: the circles of «تازه» become tick boxes and the bar comes up
function setProjectPicking(on){ state.projectPicking = on; state.projectSel = []; render(); }
function pickProject(id){
  const cur = currentProject();
  if(cur && cur.id === id) return openProjectFolder(id); // the open one's chip again: its name, colour, delete
  rememberProject(id);
  clearProjectMarks();
  render();
}
function setProjectStage(stage){ state.projectStage = stage; clearProjectMarks(); render(); }
function toggleProjectSel(id){
  const at = state.projectSel.indexOf(id);
  if(at === -1) state.projectSel.push(id); else state.projectSel.splice(at, 1);
  render();
}
function toggleProjectSelAll(){
  const p = currentProject();
  if(!p) return;
  const all = projectItemsOf(p.id, 'new').map(i => i.id);
  state.projectSel = projectSelected(p).length === all.length ? [] : all;
  render();
}

/* ---------- moving between stages ---------- */
/* one stage (and note) for some items: on screen at once, then saved; returns what they were, for واگرد */
function moveProjectItems(items, stage, note){
  const was = items.map(i => ({ id:i.id, stage:i.stage, stageAt:i.stageAt, note:i.note }));
  const at = new Date().toISOString();
  const changes = { stage, stage_at:at };
  if(note !== undefined) changes.note = note;
  items.forEach(i => { i.stage = stage; i.stageAt = at; if(note !== undefined) i.note = note; });
  render();
  // a note is locked text (صندوق رمزدار, vault.js): sealed for each item's own row, so one update per item
  const save = q => q.then(({ error }) => { if(error) writeFailed('move project items', error); });
  if(note === undefined) save(sb.from('project_items').update(changes).in('id', was.map(w => w.id)));
  else was.forEach(w => save(sb.from('project_items').update(changes).eq('id', w.id)));
  return was;
}
function putProjectItemsBack(was){
  was.forEach(w => {
    const i = projectItem(w.id);
    if(!i) return;
    Object.assign(i, { stage:w.stage, stageAt:w.stageAt, note:w.note });
    sb.from('project_items').update({ stage:w.stage, stage_at:w.stageAt, note:w.note }).eq('id', w.id)
      .then(({ error }) => { if(error) writeFailed('undo project move', error); });
  });
  render();
}
function moveWithUndo(items, stage, message, note){
  const was = moveProjectItems(items, stage, note);
  showUndoToast(message, () => putProjectItemsBack(was));
}
function doneProjectItem(id){ const i = projectItem(id); if(i) moveWithUndo([i], 'done', i.kind === 'bug' ? 'رفت توی «حل شد»' : `${projectDoneLabel(i)}؛ رفت توی «حل شد»`); }
function reopenProjectItem(id){ const i = projectItem(id); if(i) moveWithUndo([i], 'new', 'برگشت به «تازه»'); }
// «هنوز خرابه»: asks what is still wrong; the same button closes the question again
function askProjectNote(id){
  const open = state.projectNote && state.projectNote.id === id;
  state.projectNote = open ? null : { id, text:'' };
  render();
  if(!open) focusEl('project-note');
}
function sendProjectItemBack(){
  const ask = state.projectNote;
  if(!ask) return;
  const el = document.getElementById('project-note');
  const text = (el ? el.value : ask.text).trim();
  state.projectNote = null;
  const i = projectItem(ask.id);
  if(!i) return render();
  moveWithUndo([i], 'new', 'برگشت به «تازه»', text || i.note); // nothing typed: the old note still holds
}

/* ---------- «کپی برای AI» ---------- */
function projectCopyText(project, items){
  let n = 0;
  const parts = Object.entries(PROJECT_KINDS).map(([kind, k]) => {
    const list = items.filter(i => i.kind === kind);
    if(!list.length) return '';
    return `${k.many}:\n` + list.map(i => {
      const lines = [`${fd(++n)}. ${(i.body || '(فقط عکس)').replace(/\n/g, '\n   ')}`];
      if(i.note) lines.push(`   ${kind === 'bug' ? 'هنوز خرابه' : 'هنوز'}: ${i.note.replace(/\n/g, '\n   ')}`);
      if(i.images.length) lines.push('   (عکس داره، جدا می‌فرستم)');
      return lines.join('\n');
    }).join('\n');
  }).filter(Boolean);
  return `پروژه: ${project.name}\n\n${parts.join('\n\n')}`;
}
async function copyProjectItems(){
  const p = currentProject();
  const items = projectSelected(p);
  if(!items.length) return;
  if(!(await copyText(projectCopyText(p, items)))) return; // not copied: nothing moves
  state.projectSel = []; state.projectPicking = false;
  moveWithUndo(items, 'ai', `${fd(items.length)} مورد کپی شد و رفت «دادم به AI»`);
}
// told to the AI some other way: the ticked ones move without copying
function giveProjectItems(){
  const items = projectSelected(currentProject());
  if(!items.length) return;
  state.projectSel = []; state.projectPicking = false;
  moveWithUndo(items, 'ai', `${fd(items.length)} مورد رفت «دادم به AI»`);
}

/* ---------- typed fields survive a repaint ---------- */
function keepProjectFields(){
  const keep = (id, obj, key) => { const el = document.getElementById(id); if(el && obj) obj[key] = el.value; };
  keep('project-quick-body', state.projectQuick, 'body');
  keep('project-editor-body', state.projectEditor, 'body');
  keep('project-editor-note', state.projectEditor, 'note');
}
// target: the open sheet the pictures belong to, 'projectQuick' or 'projectEditor'
async function addProjectImages(input, target){
  const files = [...input.files];
  input.value = '';
  if(!files.length) return;
  const into = state[target];
  for(const f of files){
    try{ into.images.push({ id:uid(), dataUrl:await readAndCompressImage(f) }); }
    catch(e){ console.error('image processing failed', e); }
  }
  keepProjectFields();
  render();
}
function removeProjectImage(target, imgId){
  keepProjectFields();
  state[target].images = state[target].images.filter(im => im.id !== imgId);
  render();
}
function downloadProjectImage(src, imgId){
  const a = document.createElement('a');
  a.href = src;
  a.download = `project-${imgId.slice(0, 8)}.jpg`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
function downloadProjectItemImage(itemId, imgId){
  const i = projectItem(itemId) || state.projectEditor;
  const im = i && i.images.find(x => x.id === imgId);
  if(im) downloadProjectImage(im.dataUrl, imgId);
}
const projectImageRows = (itemId, images) => images.map((im, n) => ({ id:im.id, item_id:itemId, data_url:im.dataUrl, position:n }));

/* ---------- writing a new one ---------- */
function setProjectQuick(key, value){ keepProjectFields(); state.projectQuick[key] = value; render(); }
// forId: the project that was open when «ثبت» was tapped, kept while the voice text is still on its way
async function saveProjectQuick(forId){
  const projectId = forId || (currentProject() || {}).id;
  if(!state.projects.some(p => p.id === projectId)) return;
  if(voiceThenSave('project', () => saveProjectQuick(projectId))) return; // its microphone on: stops, writes, then saves (ui-voice.js)
  keepProjectFields();
  const q = state.projectQuick;
  const body = q.body.trim();
  if(!body && !q.images.length) return focusEl('project-quick-body');
  const at = new Date().toISOString();
  const item = { id:uid(), projectId, kind:q.kind, stage:'new', body, note:'', createdAt:at, stageAt:at, images:[...q.images] };
  state.projectItems.push(item);
  state.projectStage = 'new';
  state.projectQuick = { kind:item.kind, body:'', images:[] };
  const box = document.getElementById('project-quick-body');
  if(box) box.value = ''; // a repaint held back while the box has focus would leave the saved text in it
  render();
  const { error } = await sb.from('project_items').insert({ id:item.id, project_id:item.projectId, kind:item.kind, body:item.body });
  if(error){ writeFailed('add project item', error); return; }
  if(item.images.length){
    const { error: imgErr } = await sb.from('project_item_images').insert(projectImageRows(item.id, item.images));
    if(imgErr) writeFailed('save project images', imgErr);
  }
}

/* ---------- editing one ---------- */
function openProjectItem(id){
  const i = projectItem(id);
  if(!i) return;
  state.projectEditor = { id, projectId:i.projectId, kind:i.kind, stage:i.stage, body:i.body, note:i.note, hadNote:!!i.note, images:i.images.map(im => ({ ...im })) };
  render();
}
function closeProjectItem(){ state.projectEditor = null; render(); }
function setProjectEditor(key, value){ keepProjectFields(); state.projectEditor[key] = value; render(); }
async function saveProjectItem(){
  keepProjectFields();
  const ed = state.projectEditor;
  const i = projectItem(ed.id);
  const body = ed.body.trim(), note = ed.note.trim();
  if(i && !body && !ed.images.length) return focusEl('project-editor-body');
  state.projectEditor = null;
  if(!i) return render();
  const prevImages = i.images;
  const changes = { project_id:ed.projectId, kind:ed.kind, body, note };
  if(ed.stage !== i.stage){
    changes.stage = ed.stage;
    changes.stage_at = new Date().toISOString();
    i.stage = ed.stage;
    i.stageAt = changes.stage_at;
  }
  const moved = ed.projectId !== i.projectId;
  Object.assign(i, { projectId:ed.projectId, kind:ed.kind, body, note, images:ed.images });
  render();
  if(moved){
    const to = state.projects.find(p => p.id === ed.projectId);
    if(to) showInfoToast(`رفت توی پروژهٔ «${to.name}»`);
  }
  const { error } = await sb.from('project_items').update(changes).eq('id', i.id);
  if(error) writeFailed('update project item', error);
  const now = new Set(i.images.map(im => im.id)), before = new Set(prevImages.map(im => im.id));
  const gone = prevImages.filter(im => !now.has(im.id)).map(im => im.id);
  const added = projectImageRows(i.id, i.images).filter(r => !before.has(r.id));
  if(gone.length){
    const { error: e } = await sb.from('project_item_images').delete().in('id', gone);
    if(e) writeFailed('delete project images', e);
  }
  if(added.length){
    const { error: e } = await sb.from('project_item_images').insert(added);
    if(e) writeFailed('save project images', e);
  }
}
const pendingProjectItemDeleteTimers = {};
function deleteProjectItem(id){
  const idx = state.projectItems.findIndex(i => i.id === id);
  if(idx === -1) return;
  const [removed] = state.projectItems.splice(idx, 1);
  showUndoToast(`${PROJECT_KINDS[removed.kind].one} حذف شد`, () => {
    clearTimeout(pendingProjectItemDeleteTimers[id]);
    delete pendingProjectItemDeleteTimers[id];
    state.projectItems.splice(idx, 0, removed);
    render();
  });
  render();
  deferDelete(pendingProjectItemDeleteTimers, id, async () => {
    delete pendingProjectItemDeleteTimers[id];
    const { error } = await sb.from('project_items').delete().eq('id', id);
    if(error) writeFailed('delete project item', error);
  });
}

/* ---------- the folder itself ---------- */
function openProjectFolder(id){
  const p = id ? state.projects.find(x => x.id === id) : null;
  state.projectFolder = p
    ? { id:p.id, name:p.name, color:projectColor(p) }
    : { id:null, name:'', color:PROJECT_COLORS[state.projects.length % PROJECT_COLORS.length] };
  render();
  if(!p) focusEl('project-name');
}
function closeProjectFolder(){ state.projectFolder = null; render(); }
async function saveProjectFolder(){
  const f = state.projectFolder;
  const el = document.getElementById('project-name');
  const name = (el ? el.value : f.name).trim();
  const colorEl = document.getElementById('project-color');
  const color = colorEl ? colorEl.value : f.color;
  if(!name) return focusEl('project-name');
  state.projectFolder = null;
  if(f.id){
    const p = state.projects.find(x => x.id === f.id);
    if(!p) return render();
    Object.assign(p, { name, color });
    render();
    const { error } = await sb.from('projects').update({ name, color }).eq('id', p.id);
    if(error) writeFailed('update project', error);
    return;
  }
  const p = { id:uid(), name, color, position:state.projects.reduce((m, x) => Math.max(m, x.position + 1), 0), createdAt:new Date().toISOString() };
  state.projects.push(p);
  rememberProject(p.id);
  clearProjectMarks();
  render();
  requestAnimationFrame(showProjectChip);
  const { error } = await sb.from('projects').insert({ id:p.id, name, color, position:p.position });
  if(error) writeFailed('add project', error);
}
const pendingProjectDeleteTimers = {};
function deleteProject(id){
  const idx = state.projects.findIndex(p => p.id === id);
  if(idx === -1) return;
  state.projectFolder = null;
  const [removed] = state.projects.splice(idx, 1);
  const items = state.projectItems.filter(i => i.projectId === id); // the server drops them with the project
  state.projectItems = state.projectItems.filter(i => i.projectId !== id);
  state.projectPick = null;
  clearProjectMarks();
  showUndoToast(items.length ? `پروژهٔ «${removed.name}» و ${fd(items.length)} موردش حذف شد` : `پروژهٔ «${removed.name}» حذف شد`, () => {
    clearTimeout(pendingProjectDeleteTimers[id]);
    delete pendingProjectDeleteTimers[id];
    state.projects.splice(idx, 0, removed);
    state.projectItems.push(...items);
    state.projectPick = id;
    render();
  });
  render();
  deferDelete(pendingProjectDeleteTimers, id, async () => {
    delete pendingProjectDeleteTimers[id];
    const { error } = await sb.from('projects').delete().eq('id', id);
    if(error) writeFailed('delete project', error);
  });
}

/* ================= the page ================= */
function projectChips(cur){
  // the row scrolls sideways: coming onto the page, bring the open project into sight
  if(!document.querySelector('[data-scroll="project-chips"]')) requestAnimationFrame(showProjectChip);
  return `<div class="flex gap-2 overflow-x-auto no-scrollbar pb-4" data-scroll="project-chips">
    ${sortedProjects().map(p => {
      const on = p.id === cur.id;
      const left = state.projectItems.filter(i => i.projectId === p.id && i.stage !== 'done').length;
      return `<button type="button" onclick="pickProject('${p.id}')" ${on ? 'aria-current="true" title="ویرایش پروژه"' : ''} class="shrink-0 flex items-center gap-2 px-4 py-1.5 rounded-full text-[11px] font-black border ${on ? 'bg-indigo-600/20 text-indigo-400 border-indigo-500/30' : 'bg-slate-900 text-slate-500 border-slate-800'}">
        <span class="w-2 h-2 rounded-full shrink-0" style="background:${projectColor(p)}"></span>
        <span dir="auto">${esc(p.name)}</span>${left ? `<span>${fd(left)}</span>` : ''}${on ? fa('pen', 'text-[9px]') : ''}
      </button>`;
    }).join('')}
    <button type="button" onclick="openProjectFolder(null)" aria-label="پروژهٔ تازه" class="shrink-0 px-4 py-1.5 rounded-full text-[11px] border bg-slate-900 text-slate-500 border-slate-800">${fa('plus')}</button>
  </div>`;
}
function showProjectChip(){
  const row = document.querySelector('[data-scroll="project-chips"]');
  const on = row && row.querySelector('[aria-current]');
  if(!on) return;
  const r = row.getBoundingClientRect(), c = on.getBoundingClientRect();
  if(c.left < r.left) row.scrollLeft -= r.left - c.left;
  else if(c.right > r.right) row.scrollLeft += c.right - r.right;
}
// what is written here goes into the open project
function projectComposer(){
  const q = state.projectQuick, desk = isDesk();
  const tool = desk ? 'w-10 h-10 rounded-xl border border-slate-800' : 'w-8 h-8 rounded-lg';
  return `
    <div class="${desk ? 'bg-slate-950 rounded-3xl p-6' : 'bg-slate-900 rounded-2xl p-4'} border border-slate-800 focus-within:border-indigo-500/50 transition-all">
      <textarea id="project-quick-body" data-preserve dir="auto" rows="2" oninput="state.projectQuick.body=this.value" placeholder="ایراد، ایده یا سؤال تازه…" style="field-sizing:content; min-height:2lh; max-height:40vh" class="w-full bg-transparent border-none ${desk ? 'text-lg' : 'text-[12px]'} font-bold text-white placeholder:text-slate-600 focus:outline-none resize-none">${esc(q.body)}</textarea>
      ${q.images.length ? `<div class="flex flex-wrap gap-2 mt-3">${projectThumbs('projectQuick')}</div>` : ''}
      <div class="flex items-center justify-between gap-2 mt-3">
        <div class="flex gap-1.5">${Object.entries(PROJECT_KINDS).map(([v, k]) => choiceChip(k.one, q.kind === v, `setProjectQuick('kind','${v}')`, `aria-pressed="${q.kind === v}"`)).join('')}</div>
        <div class="flex items-center gap-2">
          <label class="${tool} flex items-center justify-center text-slate-500 hover:text-white cursor-pointer" aria-label="افزودن عکس">${fa('image', 'text-xs')}<input type="file" accept="image/*" multiple onchange="addProjectImages(this, 'projectQuick')" hidden></label>
          ${voiceMic('project', `${tool} text-xs`)}
          <button type="button" onclick="saveProjectQuick()" class="bg-indigo-600 hover:bg-indigo-500 text-white font-black ${desk ? 'px-8 py-2.5 rounded-xl text-[11px]' : 'px-4 py-2 rounded-lg text-[10px]'}">ثبت</button>
        </div>
      </div>
    </div>`;
}
function projectCard(i){
  const kind = PROJECT_KINDS[i.kind] || PROJECT_KINDS.bug;
  const picking = i.stage === 'new' && state.projectPicking;
  const picked = picking && state.projectSel.includes(i.id);
  const asking = i.stage === 'ai' && state.projectNote && state.projectNote.id === i.id;
  // the mark in front: an empty circle that finishes it, or while «انتخاب» a tick box (new); the robot (given); the green check that reopens (done)
  const lead = i.stage === 'new' && !picking
    ? `<button type="button" onclick="doneProjectItem('${i.id}')" aria-label="${projectDoneLabel(i)}" class="shrink-0 p-2 -m-2"><span class="w-5 h-5 rounded-full border-2 border-slate-600 hover:border-emerald-500 block"></span></button>`
    : i.stage === 'new'
    ? `<button type="button" onclick="toggleProjectSel('${i.id}')" aria-label="انتخاب" aria-pressed="${picked}" class="shrink-0 p-2 -m-2"><span class="w-5 h-5 rounded-md border flex items-center justify-center ${picked ? 'bg-indigo-600 border-indigo-500 text-white' : 'border-slate-600'}">${picked ? fa('check', 'text-[10px]') : ''}</span></button>`
    : i.stage === 'ai'
      ? `<span class="shrink-0 w-5 h-5 flex items-center justify-center text-amber-400">${fa('robot', 'text-xs')}</span>`
      : `<button type="button" onclick="reopenProjectItem('${i.id}')" aria-label="برگردوندن به تازه" class="shrink-0 p-2 -m-2 text-emerald-400"><span class="w-5 h-5 flex items-center justify-center">${fa('circle-check', 'text-sm')}</span></button>`;
  return `
    <div class="bg-slate-900/50 border ${picked ? 'border-indigo-500/50' : 'border-slate-800'} rounded-2xl p-3 flex items-start gap-3">
      ${lead}
      <div class="flex-1 min-w-0">
        <button type="button" onclick="openProjectItem('${i.id}')" class="block w-full text-start"><span class="block text-[12px] leading-relaxed font-bold whitespace-pre-line break-words ${i.stage === 'done' ? 'text-slate-500' : 'text-slate-200'}" dir="auto">${esc(i.body || 'فقط عکس')}</span></button>
        ${i.note && i.stage !== 'done' ? `<p class="text-[10px] text-amber-400 font-bold mt-1 break-words" dir="auto">${fa('rotate-left', 'ml-1')}هنوز: ${esc(i.note)}</p>` : ''}
        ${i.images.length ? `<div class="flex flex-wrap gap-2 mt-2">${i.images.map(im => `<button type="button" onclick="downloadProjectItemImage('${i.id}','${im.id}')" aria-label="دانلود عکس" class="block"><img class="w-12 h-12 rounded-lg object-cover border border-slate-800" src="${ea(im.dataUrl)}" alt=""></button>`).join('')}</div>` : ''}
        <p class="mt-2 text-[10px] font-bold text-slate-500">${fa(kind.icon, 'ml-1')}${kind.one}</p>
        ${i.stage === 'ai' ? `<div class="flex gap-2 mt-2">
          <button type="button" onclick="doneProjectItem('${i.id}')" class="px-3 py-2 rounded-lg text-[10px] font-black bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">${fa('check', 'ml-1')}${projectDoneLabel(i)}</button>
          <button type="button" onclick="askProjectNote('${i.id}')" aria-expanded="${!!asking}" class="px-3 py-2 rounded-lg text-[10px] font-black border ${asking ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30' : 'bg-slate-900 text-slate-400 border-slate-800'}">${i.kind === 'bug' ? 'هنوز خرابه' : 'برگردون'}</button>
        </div>` : ''}
        ${asking ? `<div class="mt-2 flex gap-2">
          <input id="project-note" data-preserve dir="auto" value="${ea(state.projectNote.text)}" oninput="if(state.projectNote) state.projectNote.text=this.value" onkeydown="if(event.key==='Enter') sendProjectItemBack()" placeholder="چی هنوز مونده؟" class="flex-1 min-w-0 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-[11px] font-bold text-white focus:outline-none focus:border-indigo-500/50">
          <button type="button" onclick="sendProjectItemBack()" class="shrink-0 px-3 py-2 rounded-xl text-[10px] font-black bg-indigo-600 text-white">برگردون</button>
        </div>` : ''}
      </div>
    </div>`;
}
function projectList(p, stage){
  const list = projectItemsOf(p.id, stage);
  return list.length ? list.map(projectCard).join('') : emptyNote(PROJECT_STAGES[stage].empty);
}
const projectsEmpty = () => `
  <div class="flex flex-col items-center">
    ${emptyNote('هنوز پروژه‌ای نداری', 'folder-open')}
    <button type="button" onclick="openProjectFolder(null)" class="px-6 py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-black">${fa('plus', 'ml-1')}پروژهٔ تازه</button>
  </div>`;
// «انتخاب»: shown while «تازه» has something and the tick boxes are not out
function projectPickButton(p){
  if(state.projectPicking || !projectItemsOf(p.id, 'new').length) return '';
  return `<button type="button" onclick="setProjectPicking(true)" class="mr-auto px-2 py-1 text-[10px] font-black text-indigo-400">${fa('list-check', 'ml-1')}انتخاب</button>`;
}
function projectCopyBar(p){
  if(!state.projectPicking || state.moreMenuOpen || !projectItemsOf(p.id, 'new').length) return '';
  const n = projectSelected(p).length;
  const all = n === projectItemsOf(p.id, 'new').length;
  const act = on => `flex-1 px-3 py-2 rounded-xl text-[11px] font-black ${n ? on : 'bg-slate-800 text-slate-600'}`;
  return `<div class="project-bar fixed z-50 ${isDesk() ? 'bottom-10 left-1/2 -translate-x-1/2 w-96' : 'bottom-24 inset-x-4'} border rounded-2xl p-3 space-y-3 shadow-2xl">
    <div class="flex items-center gap-3 px-1 text-[11px] font-black text-slate-300">${fd(n)} انتخاب
      <button type="button" onclick="toggleProjectSelAll()" class="text-indigo-400 py-1">${all ? 'هیچ‌کدوم' : 'همه'}</button>
      <button type="button" onclick="setProjectPicking(false)" class="mr-auto text-slate-400 py-1">لغو</button></div>
    <div class="flex gap-2">
      <button type="button" onclick="giveProjectItems()" ${n ? '' : 'disabled'} class="${act('bg-slate-900 text-amber-400 border border-slate-700')}">${fa('robot', 'ml-1')}دادم به AI</button>
      <button type="button" onclick="copyProjectItems()" ${n ? '' : 'disabled'} class="${act('bg-indigo-600 text-white')}">${fa('copy', 'ml-1')}کپی برای AI</button>
    </div>
  </div>`;
}
function renderProjectsDesktop(){
  const header = deskHeader({ icon:'folder-open', title:'پروژه‌ها', sub:'ایراد، ایده و سؤالِ پروژه‌هات' });
  if(vaultHides('projects')) return deskMain({ header, body: `<div class="pt-8">${vaultLockCard('پروژه‌ها')}</div>` });
  const p = currentProject();
  const body = `
    <div class="max-w-6xl mx-auto">
      ${p ? `
        ${projectChips(p)}
        <div class="mb-6">${projectComposer()}</div>
        <div class="grid grid-cols-3 gap-6">${Object.entries(PROJECT_STAGES).map(([stage, s]) => `
          <section class="space-y-2 min-w-0">
            <h2 class="flex items-center gap-2 px-1 text-xs font-black text-white">${fa(s.icon, 'text-indigo-400')}${s.label}<span class="text-slate-600">${fd(projectItemsOf(p.id, stage).length)}</span>${stage === 'new' ? projectPickButton(p) : ''}</h2>
            ${projectList(p, stage)}
          </section>`).join('')}</div>
        <div class="${state.projectPicking ? 'h-40' : 'h-24'}"></div>` : projectsEmpty()}
    </div>`;
  return deskMain({ header, body, fab: p ? projectCopyBar(p) : '' });
}
function renderProjectsMobile(){
  if(vaultHides('projects')) return `
    ${mobHeader(`<div class="min-h-[36px] flex items-center">${mobTitle('پروژه‌ها')}</div>`)}
    <div class="p-4">${vaultLockCard('پروژه‌ها')}</div>`;
  const p = currentProject();
  const stage = state.projectStage;
  const picking = !!p && state.projectPicking && stage === 'new';
  return `
    ${mobHeader(`<div class="min-h-[36px] flex items-center">${mobTitle('پروژه‌ها')}</div>`)}
    <main class="safe-area-bottom p-4">
      ${renderStatusBars()}
      ${p ? `
        ${projectChips(p)}
        <div class="space-y-3">
          ${segmented(Object.entries(PROJECT_STAGES).map(([v, s]) => [v, `${s.label}\u200F ${fd(projectItemsOf(p.id, v).length)}`]), stage, v => `setProjectStage('${v}')`)}
          ${stage === 'new' ? projectComposer() : ''}
          ${stage === 'new' ? `<div class="flex">${projectPickButton(p)}</div>` : ''}
          ${projectList(p, stage)}
          ${picking ? '<div class="h-40"></div>' : ''}
        </div>` : projectsEmpty()}
    </main>
    ${p ? projectCopyBar(p) : ''}`;
}

/* ---------- sheets ---------- */
const projectPickChips = (current, onclickFor) => chipBox(sortedProjects().map(p =>
  choiceChip(`<span class="inline-block w-2 h-2 rounded-full ml-1" style="background:${projectColor(p)}"></span>${esc(p.name)}`, p.id === current, onclickFor(p.id))).join(''));
const projectKindSeg = (current, onclickFor) => segmented(Object.entries(PROJECT_KINDS).map(([v, k]) => [v, k.one]), current, onclickFor);
// download: the sheet where tapping a picture saves it (the editor)
function projectThumbs(target, download){
  return state[target].images.map(im => `
      <div class="relative">
        ${download ? `<button type="button" onclick="downloadProjectItemImage('${state[target].id}','${im.id}')" aria-label="دانلود عکس" class="block">` : ''}<img class="w-20 h-20 rounded-xl object-cover border border-slate-800" src="${ea(im.dataUrl)}" alt="">${download ? '</button>' : ''}
        <button type="button" onclick="removeProjectImage('${target}','${im.id}')" aria-label="حذف عکس" class="absolute -top-2 -right-2 w-5 h-5 bg-rose-500 text-white rounded-full flex items-center justify-center text-[10px]">${fa('xmark')}</button>
      </div>`).join('');
}
function projectImageStrip(target, download){
  return `<div class="flex flex-wrap gap-2">${projectThumbs(target, download)}
    <label class="w-20 h-20 border-2 border-dashed border-slate-800 rounded-xl flex flex-col items-center justify-center text-slate-600 hover:border-indigo-500/50 hover:text-indigo-400 transition-all cursor-pointer">${fa('plus', 'text-xs mb-1')}<span class="text-[8px] font-black">تصویر</span><input type="file" accept="image/*" multiple onchange="addProjectImages(this, '${target}')" hidden></label>
  </div>`;
}
function renderProjectEditor(){
  const ed = state.projectEditor;
  return renderEditorFrame({ title:'ویرایش', onClose:'closeProjectItem()', onSave:'saveProjectItem()', onDelete:`const id=state.projectEditor.id; closeProjectItem(); deleteProjectItem(id)`,
    body:`
      ${field('متن', `<textarea id="project-editor-body" data-preserve dir="auto" oninput="state.projectEditor.body=this.value" class="${textareaCls()} min-h-[160px]">${esc(ed.body)}</textarea>`)}
      ${ed.hadNote ? field('هنوز مونده', `<textarea id="project-editor-note" data-preserve dir="auto" oninput="state.projectEditor.note=this.value" class="${textareaCls()}">${esc(ed.note)}</textarea>`) : ''}
      ${field('دسته', projectKindSeg(ed.kind, v => `setProjectEditor('kind','${v}')`))}
      ${field('مرحله', segmented(Object.entries(PROJECT_STAGES).map(([v, s]) => [v, s.label]), ed.stage, v => `setProjectEditor('stage','${v}')`))}
      ${field('پروژه', projectPickChips(ed.projectId, id => `setProjectEditor('projectId','${id}')`))}
      ${field('تصویرها', projectImageStrip('projectEditor', true))}`,
  });
}
function renderProjectFolder(){
  const f = state.projectFolder;
  return renderDialog({ title:f.id ? 'ویرایش پروژه' : 'پروژهٔ تازه', onClose:'closeProjectFolder()',
    body:`
      ${field('اسم', `<input id="project-name" data-preserve dir="auto" value="${ea(f.name)}" oninput="state.projectFolder.name=this.value" onkeydown="if(event.key==='Enter') saveProjectFolder()" class="${inputCls}">`)}
      ${field('رنگ', `<input id="project-color" type="color" value="${ea(f.color)}" onchange="state.projectFolder.color=this.value" class="w-full h-11 bg-slate-900 border border-slate-800 rounded-xl p-1 cursor-pointer">`)}`,
    footer:`${dlgPrimary('ذخیره', 'saveProjectFolder()')}${f.id ? dlgSecondary(`${fa('trash-can', 'ml-1')}حذف`, `deleteProject('${f.id}')`) : ''}`,
  });
}
function projectOverlays(){
  if(state.view !== 'projects' || vaultHides('projects')) return '';
  return (state.projectEditor ? renderProjectEditor() : '')
    + (state.projectFolder ? renderProjectFolder() : '');
}
