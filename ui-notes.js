/* ---------- «دفتر» ----------
   The page that took the place of «ایده‌ها» (2026-12-22): notes to empty the head into, put in order, and then
   send line by line to «تسک‌ها», «پروژه‌ها» or another note.

   One note = one row of public.ideas (sql/notes.sql), kept in state.ideas:
     note  = { id, title, blocks, links, tagIds, pinned, inbox, createdAt, updatedAt,
               rev, saved, savedBody, imgs, isNew, sent, base, unsure }
     block = { id, t:p|h1|h2|ul|ol|todo|quote|hr|img, lv, done, html, src }
     links = { blockId: 'task:<id>' | 'rec:<id>' | 'item:<id>' } — apart from the text, so undoing typing never loses one
   A picture is a block whose id is its row in idea_images; its data stays there (nb.srcs), not in the doc.
   «ذهن‌خالی‌کن» (inbox) is the row whose id is the user's own id.

   Text is written to one lasting contenteditable (nb.ed) that every render() puts back in its slot
   (nbBeforeRender / nbAfterRender, called by ui-shell.js).

   Saving: a change marks the note (nbDirty), is kept on the device at once (nbKeep) and goes to the server a
   moment later (nbPush) — only over the version this device last saw (rev). If another device got there first,
   the two are joined line by line (nbWeave); if the same line changed on both, both notes stay (nbFork).
   body is the same note as plain text, for AI and old backups; when an AI changes it, nbRebase brings the
   change into the blocks and keeps the links and pictures. */
const NB_LISTS = ['ul', 'ol', 'todo'];
const NB_TYPES = { p:['متن', 'align-right'], h1:['تیتر بزرگ', 'heading'], h2:['تیتر کوچک', 'heading'], quote:['نقل‌قول', 'quote-right'] };
const NB_ALL_TYPES = ['p', 'h1', 'h2', 'ul', 'ol', 'todo', 'quote', 'hr', 'img'];
const NB_INBOX = 'ذهن‌خالی‌کن';
const NB_SELECT = '*, idea_tags(tag_id), idea_images(id, data_url, position)';
const NB_PENDING = 'notes-pending'; // offlineDB kv: the notes the server hasn't confirmed yet
const nbB = (t, html, o) => ({ id:uid(), t, lv:0, html:html || '', ...o });
const nb = { ed:null, noteId:null, undo:[], redo:[], lastKind:'', lastAt:0, range:null, hover:null,
  me:null, srcs:new Map(), dirty:new Set(), unsure:new Set(), busy:new Set(), mine:new Set(), kept:false, recovered:false, left:false };

/* ---------- a row ← → a note ---------- */
const nbNote = id => (state.ideas || []).find(n => n.id === id);
const nbCur = () => nbNote(state.nbOpen);
const nbInbox = () => (state.ideas || []).find(n => n.inbox);
const nbTpl = document.createElement('template'); // inert: nothing in it loads or runs
function nbText(html){ const s = String(html || ''); if(!/[<&]/.test(s)) return s; nbTpl.innerHTML = s.replace(/<br>/g, '\n'); return nbTpl.content.textContent; }
function nbSafe(html){ const s = String(html || ''); if(!/[<&]/.test(s)) return s; nbTpl.innerHTML = s; return nbClean(nbTpl.content); }
const nbPlain = b => nbText(b.html).trim();
const nbHas = b => b.t === 'img' || !!nbPlain(b);
const nbBlank = n => !n.title.trim() && !n.blocks.some(nbHas);
const nbName = n => n.inbox ? NB_INBOX : n.title.trim() || (n.blocks.map(nbPlain).find(Boolean) || '').split('\n')[0].slice(0, 70) || 'بی‌عنوان';
function nbSnippet(n){
  const lines = n.blocks.map(nbPlain).filter(Boolean);
  if(!n.inbox && !n.title.trim()) lines.shift();
  return lines.slice(0, 3).join(' · ').slice(0, 110) || (n.blocks.some(b => b.t === 'img') ? 'عکس' : '');
}
function nbWhen(iso){
  const d = new Date(iso), k = dateKey(d), today = dateKey(new Date());
  if(k === today) return `امروز ${fd(String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'))}`;
  if(k === addDaysKey(today, -1)) return 'دیروز';
  return jDate(k);
}
const nbSlim = b => ({ id:b.id, t:b.t, lv:b.lv || 0, html:b.t === 'hr' || b.t === 'img' ? '' : b.html, ...(b.done ? { done:true } : {}) });
const nbDoc = n => JSON.stringify({ v:1, blocks:n.blocks.map(nbSlim), links:n.links || {} });
function nbParse(doc){
  let d = null;
  try{ d = JSON.parse(doc || 'null'); }catch(_e){}
  if(!d || !Array.isArray(d.blocks)) return null;
  const ok = /^[\w.-]{1,90}$/, links = {};
  Object.entries(d.links || {}).forEach(([id, ref]) => { if(ok.test(id) && /^(task|rec|item):[\w.-]{1,90}$/.test(ref)) links[id] = ref; });
  return { links, blocks:d.blocks.filter(b => b && NB_ALL_TYPES.includes(b.t)).map(b => nbSlim({ id:ok.test(b.id) ? b.id : uid(), t:b.t, lv:Math.max(0, Math.min(3, b.lv | 0)), html:nbSafe(b.html), done:!!b.done })) };
}
const NB_IMG_LINE = '(عکس)';
/* body was changed by someone who doesn't know the doc (an AI): the lines that are still there keep their block */
function nbRebase(d, body){
  const pool = [...d.blocks];
  const take = fit => { const i = pool.findIndex(fit); return i < 0 ? null : pool.splice(i, 1)[0]; };
  const blocks = nbFromText(body, true).map(x => {
    const text = nbPlain(x);
    if(text === NB_IMG_LINE) return take(b => b.t === 'img') || x;
    const b = take(b => b.t === x.t && nbPlain(b) === text) || (text ? take(b => nbPlain(b) === text) : null);
    return b ? nbSlim({ ...b, t:x.t, lv:x.lv, done:x.done }) : x;
  });
  return { blocks:[...blocks, ...pool.filter(b => b.t === 'img')], links:d.links }; // a picture is never lost this way
}
function nbFromRow(row){
  const images = [...(row.idea_images || [])].sort((a, b) => (a.position || 0) - (b.position || 0)).filter(im => /^data:image\//.test(im.data_url || ''));
  images.forEach(im => nb.srcs.set(im.id, im.data_url));
  const body = row.body || '';
  let d = nbParse(row.doc);
  // from before «دفتر»: the text and its pictures; saved in the new shape with its first edit
  if(!d) d = { links:{}, blocks:[...nbFromText(body).map((b, i) => ({ ...b, id:`${row.id}-${i}` })), ...images.map(im => ({ id:im.id, t:'img', lv:0, html:'' }))] };
  else if(body && nbToText(d.blocks).trim() !== body.trim()) d = nbRebase(d, body);
  if(!d.blocks.length) d.blocks.push({ id:`${row.id}-0`, t:'p', lv:0, html:'' });
  d.blocks.forEach(b => { if(b.t === 'img') b.src = nb.srcs.get(b.id) || ''; });
  const inbox = !!nb.me && row.id === nb.me;
  const n = { id:row.id, title:inbox ? '' : row.title || '', blocks:d.blocks, links:d.links, tagIds:(row.idea_tags || []).map(t => t.tag_id), pinned:!!row.pinned, inbox,
    createdAt:row.created_at, updatedAt:row.updated_at || row.created_at, rev:row.rev || null, savedBody:body, imgs:d.blocks.filter(b => b.t === 'img').map(b => b.id) };
  n.saved = nbDoc(n); n.savedTitle = n.title;
  return n;
}
const nbFresh = o => { const at = new Date().toISOString(); return { id:uid(), title:'', blocks:[nbB('p')], links:{}, tagIds:[], pinned:false, inbox:false, createdAt:at, updatedAt:at, rev:null, saved:null, savedTitle:'', savedBody:'', imgs:[], isNew:true, ...o }; };
// the signed-in user's id, also offline (the inbox is the row with this id)
async function nbWho(){
  if(nb.me) return nb.me;
  try{ const { data } = await sb.auth.getSession(); nb.me = data.session.user.id; }catch(_e){}
  if(!nb.me) try{ nb.me = JSON.parse(localStorage.getItem(sb.auth.storageKey || 'sb-byqowlvyupcusjjyxwaf-auth-token')).user.id; }catch(_e){}
  return nb.me;
}

/* ---------- joining two versions ---------- */
// a line tied to a task shows the task's tick, so its own done isn't a difference
const nbLineKey = (b, links) => b ? JSON.stringify({ ...nbSlim(b), done:links && links[b.id] ? undefined : b.done || undefined }) : '';
const nbTextKey = n => n.blocks.map(b => nbLineKey(b, n.links)).join('\n');
const nbSame = (a, b) => a.title === b.title && !!a.pinned === !!b.pinned && nbTextKey(a) === nbTextKey(b) && JSON.stringify(a.links || {}) === JSON.stringify(b.links || {});
/* mine and theirs, both grown from mine.saved (or mine.base: while a save is only queued, what the server last had). null = the same line (or the title) was changed on both sides */
function nbWeave(m, r){
  const from = m.base || m, title0 = from.savedTitle || '', base = nbParse(from.saved) || { blocks:[], links:{} };
  const key = b => nbLineKey(b, { ...base.links, ...r.links, ...m.links });
  const map = list => new Map(list.map(b => [b.id, b])), was = map(base.blocks), mine = map(m.blocks), theirs = map(r.blocks);
  const title = m.title === title0 ? r.title : r.title === title0 || r.title === m.title ? m.title : null;
  if(title == null) return null;
  const out = [];
  for(const b of r.blocks){
    const b0 = was.get(b.id), mb = mine.get(b.id);
    if(!mb){ if(b0 && key(b0) === key(b)) continue; out.push(b); continue; } // I deleted it and they left it alone
    if(key(mb) === key(b) || (b0 && key(mb) === key(b0))){ out.push(b); continue; }
    if(b0 && key(b) === key(b0)){ out.push(mb); continue; }
    if(!m.inbox) return null;
    out.push(b, { ...mb, id:uid() }); // the inbox keeps both lines
  }
  m.blocks.forEach((b, i) => {
    if(theirs.has(b.id) || (m.isNew && b.t === 'p' && !nbHas(b))) return;
    const b0 = was.get(b.id);
    if(b0 && key(b0) === key(b)) return; // they deleted it
    let at = 0; // after the line it followed here
    for(let j = i - 1; j >= 0; j--){ const k = out.findIndex(x => x.id === m.blocks[j].id); if(k >= 0){ at = k + 1; break; } }
    out.splice(at, 0, b);
  });
  return { title, blocks:out.length ? out : [nbB('p')], links:{ ...r.links, ...m.links } };
}
// pictures are rows of their own: in another note they need an id of their own
const nbOwn = b => { if(b.t !== 'img') return b; const id = uid(); nb.srcs.set(id, b.src); return { ...b, id }; };
function nbSettled(id){ nb.dirty.delete(id); nb.unsure.delete(id); }
/* m = this device's unconfirmed version, r = the server's. Returns what belongs in state.ideas instead of it */
function nbTake(m, r){
  if(nbSame(m, r)){ nbSettled(m.id); return [r]; }
  const onto = o => { Object.assign(m, { rev:r.rev, saved:r.saved, savedTitle:r.savedTitle, savedBody:r.savedBody, imgs:r.imgs, tagIds:r.tagIds, isNew:false, base:null }, o); nb.unsure.delete(m.id); nb.dirty.add(m.id); nbSoon(); return [m]; };
  if(r.rev === m.rev && !m.isNew || (r.rev && (m.sent || []).includes(r.rev))) return onto();
  const w = nbWeave(m, r);
  if(w) return onto(w);
  const copy = nbFresh({ title:nbName(m) + ' (نسخهٔ این دستگاه)', blocks:m.blocks.map(nbOwn), links:{ ...m.links }, tagIds:[...r.tagIds] });
  nbSettled(m.id); nb.dirty.add(copy.id); nbSoon();
  if(state.nbOpen === m.id) state.nbOpen = copy.id;
  setTimeout(() => showInfoToast('این نوشته جای دیگه هم عوض شده بود؛ هر دو نسخه موند', { icon:'code-branch', tone:'info' }), 0);
  return [r, copy];
}
/* loadAll() read everything: the server's rows, with this device's unconfirmed notes on top */
function nbApplyRows(rows){
  const local = state.ideas || [], list = [];
  const wait = n => nb.dirty.has(n.id) || nb.unsure.has(n.id);
  rows.filter(r => !pendingNoteDeletes[r.id]).forEach(row => {
    const r = nbFromRow(row), m = local.find(n => n.id === r.id);
    list.push(...(m && wait(m) ? nbTake(m, r) : [r]));
  });
  local.forEach(m => {
    if(list.some(n => n.id === m.id)) return;
    if(m.isNew) return list.push(m);
    if(wait(m)){ Object.assign(m, { isNew:true, imgs:[], rev:null }); nb.unsure.delete(m.id); nb.dirty.add(m.id); nbSoon(); list.push(m); } // deleted elsewhere, but edited here
  });
  if(nb.me && !list.some(n => n.inbox)) list.push(nbFresh({ id:nb.me, inbox:true }));
  state.ideas = list;
  nbResync();
}
// the copy on the device (restoreSnapshot): also from before «دفتر»
function nbFromSnapshot(list){
  return (list || []).map(n => {
    if(!Array.isArray(n.blocks)) return nbFromRow({ id:n.id, body:n.body, created_at:n.createdAt, idea_tags:(n.tagIds || []).map(tag_id => ({ tag_id })), idea_images:(n.images || []).map((im, position) => ({ id:im.id, data_url:im.dataUrl, position })) });
    n.blocks.forEach(b => { if(b.src) nb.srcs.set(b.id, b.src); });
    return n;
  }).filter(n => !n.isNew || n.inbox || !nbBlank(n));
}

/* ---------- saving ---------- */
let nbTimer = null, nbKeepTimer = null;
const nbSavedText = () => nb.dirty.size ? 'در حال ذخیره…' : nb.unsure.size ? 'روی این دستگاه ذخیره شد' : 'ذخیره شد';
const nbPaintSaved = () => document.querySelectorAll('.nb-saved').forEach(el => { el.textContent = nbSavedText(); });
function nbSoon(){ clearTimeout(nbTimer); nbTimer = setTimeout(nbFlush, 900); }
function nbDirty(...notes){
  notes.forEach(n => { if(n) nb.dirty.add(n.id); });
  nbPaintSaved();
  clearTimeout(nbKeepTimer); nbKeepTimer = setTimeout(nbKeep, 250);
  nbSoon();
}
/* what the server hasn't confirmed stays on the device too, so closing the app mid-sentence loses nothing */
function nbKeep(){
  clearTimeout(nbKeepTimer);
  if(IN_TV_APP || IN_WIDGET_APP || nb.left) return;
  if(!nb.me){ nbWho().then(me => { if(me) nbKeep(); }); return; }
  const list = state.ideas.filter(n => (nb.dirty.has(n.id) || nb.unsure.has(n.id)) && !(n.isNew && nbBlank(n)))
    .map(n => ({ ...n, unsure:!nb.dirty.has(n.id), blocks:n.blocks.map(b => b.t === 'img' && n.imgs.includes(b.id) ? { ...b, src:'' } : b) }));
  if(!list.length && !nb.kept) return;
  nb.kept = !!list.length;
  (list.length ? offlineDB.put('kv', { me:nb.me, list }, NB_PENDING) : offlineDB.del('kv', NB_PENDING)).catch(e => console.error('keep notes', e));
}
// signing out: nothing half-written stays on the device for the next account, and nothing is written after this
function nbForget(){
  nb.left = true;
  clearTimeout(nbTimer); clearTimeout(nbKeepTimer);
  nb.dirty.clear(); nb.unsure.clear();
}
// once, before the first notes are shown: what was left unconfirmed when the page last closed
async function nbRecover(){
  if(nb.recovered || !nb.me || IN_TV_APP || IN_WIDGET_APP) return;
  nb.recovered = true;
  let kept = null;
  try{ kept = await offlineDB.get('kv', NB_PENDING); }catch(_e){}
  if(kept && kept.me !== nb.me){ offlineDB.del('kv', NB_PENDING).catch(() => {}); return; } // another account's
  for(const n of kept ? kept.list : []){
    nb.kept = true;
    n.blocks.forEach(b => { if(b.src) nb.srcs.set(b.id, b.src); });
    (n.sent || []).forEach(r => nb.mine.add(r));
    (n.unsure ? nb.unsure : nb.dirty).add(n.id);
    state.ideas = [...(state.ideas || []).filter(x => x.id !== n.id), n];
  }
  if(nb.dirty.size) nbSoon();
}
function nbFlush(){
  clearTimeout(nbTimer);
  if(nb.left || !dataLoaded || (usingLocalCopy && navigator.onLine && !lastSyncNetworkFailed)) return; // the server's rows are on their way: nbApplyRows first
  [...nb.dirty].forEach(nbPush);
}
document.addEventListener('visibilitychange', () => { if(nb.dirty.size){ if(document.hidden) nbKeep(); nbFlush(); } });
window.addEventListener('pagehide', () => { if(nb.dirty.size) nbKeep(); });
async function nbPush(id){
  const n = nbNote(id);
  if(!n){ nbSettled(id); return; }
  if(nb.busy.has(id) || vaultHides('ideas')) return;
  if(n.isNew && nbBlank(n)){ nb.dirty.delete(id); nbPaintSaved(); return; }
  nb.busy.add(id);
  const at = nbDoc(n) + n.title + n.pinned;
  let res = 'fail';
  try{ res = await nbWrite(n); }catch(e){ writeFailed('save note', e); }finally{ nb.busy.delete(id); }
  if(nbNote(id) !== n && res !== 'met'){ // deleted, or replaced by a fresh load, while it was on its way
    if(!nbNote(id) && !pendingNoteDeletes[id] && res !== 'fail') sb.from('ideas').delete().eq('id', id).then(() => {});
    nbSettled(id);
  } else if(res === 'saved' || res === 'queued'){
    if(nbDoc(n) + n.title + n.pinned === at) nb.dirty.delete(id); else nbSoon();
    if(res === 'queued') nb.unsure.add(id); else nb.unsure.delete(id);
  }
  nbPaintSaved(); nbKeep();
}
/* 'queued' = offline: it waits in the outbox, and whether it landed over the right version is checked later (nbSettle) */
async function nbWrite(n){
  const rev = uid(), doc = nbDoc(n), title = n.title, body = nbToText(n.blocks);
  nb.mine.add(rev); n.sent = [...(n.sent || []).slice(-9), rev];
  const row = { title:n.inbox ? NB_INBOX : title, body, doc, pinned:!!n.pinned, updated_at:n.updatedAt, rev };
  const pics = n.blocks.filter(b => b.t === 'img' && b.src).map(b => ({ id:b.id, idea_id:n.id, data_url:b.src, position:n.blocks.indexOf(b) }));
  const keep = new Set(n.blocks.filter(b => b.t === 'img').map(b => b.id));
  const addPics = async () => {
    const fresh = pics.filter(p => !n.imgs.includes(p.id));
    if(!fresh.length) return null;
    const { error } = await sb.from('idea_images').insert(fresh);
    if(error && error.code !== '23505') return error;
    n.imgs = [...n.imgs, ...fresh.map(p => p.id)];
    return null;
  };
  const done = queued => Object.assign(n, { base:queued ? n.base || { saved:n.saved, savedTitle:n.savedTitle } : null, rev, saved:doc, savedTitle:title, savedBody:body, isNew:false });
  if(n.isNew){
    const { error, status } = await sb.from('ideas').insert({ id:n.id, created_at:n.createdAt, ...row });
    if(error){ if(error.code === '23505') return nbMeet(n); writeFailed('add note', error); return 'fail'; }
    done(status === 204);
    if(n.tagIds.length){
      const { error:e } = await sb.from('idea_tags').insert(n.tagIds.map(tag_id => ({ idea_id:n.id, tag_id })));
      if(e) writeFailed('link note tags', e);
    }
    const e = await addPics();
    if(e) writeFailed('save note images', e);
    return outbox.length || status === 204 ? 'queued' : 'saved';
  }
  // pictures first: a doc never names one that isn't there
  const picErr = await addPics();
  if(picErr){ writeFailed('save note images', picErr); return 'fail'; }
  let q = sb.from('ideas').update(row).eq('id', n.id);
  q = n.rev ? q.eq('rev', n.rev) : q.is('rev', null);
  const { data, error, status } = await q.select('id');
  if(error){ writeFailed('save note', error); return 'fail'; }
  const queued = status === 204;
  if(!queued && !(data && data.length)) return nbMeet(n);
  done(queued);
  const gone = n.imgs.filter(id => !keep.has(id));
  if(gone.length){
    n.imgs = n.imgs.filter(id => keep.has(id));
    const { error:e } = await sb.from('idea_images').delete().in('id', gone);
    if(e) writeFailed('delete note images', e);
  }
  return queued ? 'queued' : 'saved';
}
/* the row isn't the version this device knew: take the server's and join the two */
async function nbMeet(n){
  const { data, error } = await sb.from('ideas').select(NB_SELECT).eq('id', n.id).maybeSingle();
  if(error){ writeFailed('read note', error); return 'fail'; }
  if(!data) Object.assign(n, { isNew:true, imgs:[], rev:null }); // deleted elsewhere: this edit brings it back
  else{
    const i = state.ideas.indexOf(n);
    if(i >= 0) state.ideas.splice(i, 1, ...nbTake(n, nbFromRow(data)));
    nbResync(); renderSoon();
  }
  nbSoon();
  return 'met';
}
// the offline queue went out (flushOutbox): did the notes in it land?
async function nbSettle(){
  const ids = [...nb.unsure];
  if(!ids.length) return;
  const { data, error } = await sb.from('ideas').select(NB_SELECT).in('id', ids);
  if(error || outbox.length) return; // loadAll() or the next flush asks again
  for(const id of ids){
    const n = nbNote(id), row = (data || []).find(r => r.id === id);
    if(!n){ nbSettled(id); continue; }
    if(!row){ Object.assign(n, { isNew:true, imgs:[], rev:null }); nb.unsure.delete(id); nb.dirty.add(id); nbSoon(); continue; }
    state.ideas.splice(state.ideas.indexOf(n), 1, ...nbTake(n, nbFromRow(row)));
  }
  nbResync(); nbPaintSaved(); nbKeep(); renderSoon();
}

/* ---------- what other devices and AI write (realtime) ---------- */
function nbOnRow(row){
  if(pendingNoteDeletes[row.id]) return;
  if(!('body' in row)) return nbFetch(row.id); // too long for a realtime message
  const n = nbNote(row.id);
  if(n && row.rev && nb.mine.has(row.rev) && !(row.rev === n.rev && row.body !== n.savedBody)) return; // my own write coming back
  if(n && (nb.dirty.has(n.id) || nb.unsure.has(n.id) || nb.busy.has(n.id))) return; // my save finds out by itself (nbMeet)
  const r = nbFromRow({ ...row, idea_tags:n ? n.tagIds.map(tag_id => ({ tag_id })) : [] });
  if(n) state.ideas.splice(state.ideas.indexOf(n), 1, r); else state.ideas.unshift(r);
  if(r.blocks.some(b => b.t === 'img' && !b.src)) setTimeout(() => { const x = nbNote(r.id); if(x && x.blocks.some(b => b.t === 'img' && !b.src)) nbFetch(r.id); }, 2500);
  nbResync();
  render();
}
async function nbFetch(id){
  const { data } = await sb.from('ideas').select(NB_SELECT).eq('id', id).maybeSingle();
  const n = nbNote(id);
  if(!data || (n && (nb.dirty.has(id) || nb.unsure.has(id) || nb.busy.has(id)))) return;
  if(n) state.ideas.splice(state.ideas.indexOf(n), 1, nbFromRow(data)); else state.ideas.unshift(nbFromRow(data));
  nbResync(); renderSoon();
}
function nbOnGone(id){
  const n = nbNote(id);
  if(!n) return;
  if(nb.dirty.has(id)) return void Object.assign(n, { isNew:true, imgs:[], rev:null }); // being edited here: it stays
  state.ideas = state.ideas.filter(x => x !== n);
  nbSettled(id);
  if(n.inbox) state.ideas.push(nbFresh({ id, inbox:true }));
  if(state.nbOpen === id){ state.nbOpen = null; state.nbPick = state.nbMenu = null; }
  render();
}
function nbOnImage(row){
  if(!/^data:image\//.test(row.data_url || '')) return;
  nb.srcs.set(row.id, row.data_url);
  const n = nbNote(row.idea_id), b = n && n.blocks.find(x => x.id === row.id);
  if(!b){ if(n && !n.rev && !n.isNew && !nb.dirty.has(n.id)) nbFetch(n.id); return; } // a site from before «دفتر» added it
  b.src = row.data_url;
  const el = nb.ed && [...nb.ed.children].find(e => e.dataset.id === row.id);
  if(el) el.querySelector('img').src = b.src;
}

function nbTouch(){
  const n = nbCur();
  if(!n) return;
  if(nb.noteId === n.id && nb.ed) n.blocks = nbRead();
  n.updatedAt = new Date().toISOString();
  nbDirty(n);
  const list = document.getElementById('nb-list');
  if(list) list.innerHTML = nbListHtml();
}
/* the open note changed under the editor (another device, a sent line): put it on the page, the caret stays on its line */
function nbResync(){
  if(!nb.ed || !nb.noteId) return;
  const n = nbNote(nb.noteId);
  if(!n || state.nbOpen !== nb.noteId){ nb.noteId = null; return; }
  if(nbTextKey({ blocks:nbRead(), links:n.links }) === nbTextKey(n)) return;
  const at = nbShot().at, on = document.activeElement === nb.ed;
  nb.undo = []; nb.redo = [];
  nbLoad(n);
  const el = on && at && [...nb.ed.children].find(e => e.dataset.id === at[0]);
  if(el) nbCaret(el, at[1]);
}

/* پیوندِ یه خط الان چی می‌گه: null = چیزی که بهش وصل بود دیگه نیست */
function nbLink(ref){
  if(!ref) return null;
  const [kind, id] = [ref.slice(0, ref.indexOf(':')), ref.slice(ref.indexOf(':') + 1)];
  if(kind === 'task'){
    const t = state.tasks.find(x => x.id === id);
    if(!t) return state.shelvedTasks.some(x => x.id === id) ? { kind:'shelf', id, done:false, label:'\uf0ae  تسک، کنار گذاشته' } : null;
    const today = dateKey(new Date());
    const day = !t.date ? 'بعداً' : t.date === today ? 'امروز' : t.date === addDaysKey(today, 1) ? 'فردا' : `${WEEKDAYS_FA[new Date(t.date + 'T00:00:00').getDay()]} ${jDate(t.date)}`;
    return { kind, id, done:t.done, label:`\uf0ae  ${t.done ? 'تسک، انجام شد' : 'تسک، ' + day}` };
  }
  if(kind === 'rec'){ const t = state.recurringTemplates.find(x => x.id === id); return t ? { kind, id, done:false, label:'\uf2f1  تسک هفتگی' } : null; }
  const i = state.projectItems.find(x => x.id === id), p = i && state.projects.find(x => x.id === i.projectId);
  return p ? { kind, id, done:i.stage === 'done', label:`\uf07c  ${p.name}، ${i.stage === 'done' ? projectDoneLabel(i) : PROJECT_STAGES[i.stage].label}` } : null;
}
function nbOpenLink(ref){
  const l = nbLink(ref);
  if(!l) return;
  state.nbMenu = null;
  if(l.kind === 'task') return openTaskEditorEdit(l.id);
  if(l.kind === 'rec' || l.kind === 'shelf'){ navigateTo('tasks'); return; }
  const i = state.projectItems.find(x => x.id === l.id);
  rememberProject(i.projectId); state.projectStage = i.stage;
  navigateTo('projects');
}
const nbSourceOf = ref => { for(const n of state.ideas || []) for(const b of n.blocks) if((n.links || {})[b.id] === ref) return n; return null; };

/* ---------- متن ← → صفحه ---------- */
function nbClean(node){
  let out = '';
  node.childNodes.forEach(c => {
    if(c.nodeType === 3){ out += esc(c.data.replace(/\u200b/g, '')); return; }
    if(c.nodeType !== 1 || /^(SCRIPT|STYLE|META|TITLE)$/.test(c.tagName)) return;
    if(c.tagName === 'BR'){ out += '<br>'; return; }
    const inner = nbClean(c);
    if(!inner) return;
    const w = c.style && c.style.fontWeight, tag = c.tagName;
    if(tag === 'A' && /^(https?:|mailto:)/i.test(c.getAttribute('href') || '')) out += `<a href="${ea(c.getAttribute('href'))}">${inner}</a>`;
    else if((/^(B|STRONG)$/.test(tag) && !/^(normal|400)$/.test(w)) || w === 'bold' || +w >= 600) out += `<b>${inner}</b>`;
    else if(tag === 'U') out += `<u>${inner}</u>`;
    else if(/^(S|STRIKE|DEL)$/.test(tag)) out += `<s>${inner}</s>`;
    else if(tag === 'MARK') out += `<mark>${inner}</mark>`;
    else out += inner;
  });
  return out;
}
const nbHtmlOf = el => nbClean(el).replace(/<br>$/, '');
function nbEl(b){
  const el = document.createElement('div');
  el.className = 'nb-b';
  el.dataset.id = b.id; el.dataset.t = b.t; el.dataset.lv = b.lv || 0;
  if(b.done) el.dataset.done = '1';
  if(b.t === 'hr' || b.t === 'img'){
    el.contentEditable = 'false';
    if(b.t === 'img'){ const im = document.createElement('img'); if(b.src){ im.src = b.src; nb.srcs.set(b.id, b.src); } im.alt = ''; im.draggable = false; el.appendChild(im); }
  } else el.innerHTML = b.html ? b.html + (b.html.endsWith('<br>') ? '<br>' : '') : '<br>';
  return el;
}
const nbSolid = el => el.dataset.t === 'hr' || el.dataset.t === 'img';
function nbReadEl(el){
  const b = { id:el.dataset.id, t:el.dataset.t, lv:+el.dataset.lv || 0, html:nbSolid(el) ? '' : nbHtmlOf(el) };
  if(el.dataset.done) b.done = true;
  if(b.t === 'img') b.src = nb.srcs.get(b.id) || '';
  return b;
}
const nbRead = () => [...nb.ed.children].filter(e => e.dataset.id).map(nbReadEl);
/* شماره‌ها، جهت هر خط و نشانِ پیوندها؛ متن رو دست نمی‌زنه */
function nbDress(){
  const n = nbNote(nb.noteId);
  if(!n || !nb.ed) return;
  const seen = new Set(), count = [];
  [...nb.ed.childNodes].forEach(c => {
    if(c.nodeType === 1 && c.classList.contains('nb-b')) return;
    const el = nbEl(nbB('p')); // متنِ بیرون‌افتاده از خط‌ها
    if(c.textContent){ el.textContent = c.textContent; c.replaceWith(el); } else c.remove();
  });
  if(!nb.ed.children.length) nb.ed.appendChild(nbEl(nbB('p')));
  [...nb.ed.children].forEach(el => {
    if(!el.dataset.id || seen.has(el.dataset.id)){ const id = uid(); if(nb.srcs.has(el.dataset.id)) nb.srcs.set(id, nb.srcs.get(el.dataset.id)); el.dataset.id = id; }
    seen.add(el.dataset.id);
    const lv = +el.dataset.lv || 0, t = el.dataset.t;
    el.style.setProperty('--lv', lv);
    if(!nbSolid(el) && !el.firstChild) el.innerHTML = '<br>';
    count.length = Math.min(count.length, lv + 1);
    if(t === 'ol'){ count[lv] = (count[lv] || 0) + 1; el.dataset.n = fd(count[lv]); } else count.length = Math.min(count.length, lv);
    const text = el.textContent;
    el.dir = text.trim() ? textDir(text) : 'rtl';
    const l = nbLink((n.links || {})[el.dataset.id]);
    if(l){ el.dataset.pill = l.label; if(l.done) el.dataset.done = '1'; else delete el.dataset.done; }
    else delete el.dataset.pill;
    if(t !== 'todo' && !l) delete el.dataset.done;
    el.classList.toggle('nb-picked', !!(state.nbPick && state.nbPick.includes(el.dataset.id)));
  });
  const only = nb.ed.children.length === 1 && nb.ed.firstChild;
  nb.ed.classList.toggle('nb-empty', !!only && only.dataset.t === 'p' && !only.textContent);
  nb.ed.classList.toggle('nb-picking', !!state.nbPick);
  nb.ed.contentEditable = state.nbPick ? 'false' : 'true';
}
function nbLoad(n){
  if(!nb.ed){
    nb.ed = document.createElement('div');
    nb.ed.className = 'nb-ed'; nb.ed.id = 'nb-ed';
    nb.ed.setAttribute('data-preserve', ''); nb.ed.setAttribute('role', 'textbox'); nb.ed.setAttribute('aria-multiline', 'true'); nb.ed.setAttribute('aria-label', 'متن نوشته');
    nb.ed.spellcheck = false;
    nbWire(nb.ed);
  }
  if(nb.lastNote !== n.id){ nb.undo = []; nb.redo = []; }
  nb.lastNote = nb.noteId = n.id; nb.lastKind = ''; nb.range = null;
  nb.ed.replaceChildren(...(n.blocks.length ? n.blocks : [nbB('p')]).map(nbEl));
  nbDress();
}

/* ---------- جای نشانگر ---------- */
const nbBlockOf = node => { let e = node; while(e && e.parentNode !== nb.ed) e = e.parentNode; return e && e.nodeType === 1 ? e : null; };
function nbRange(){
  const s = getSelection();
  if(s.rangeCount && nb.ed.contains(s.anchorNode)) return s.getRangeAt(0);
  return nb.range && nb.ed.contains(nb.range.startContainer) ? nb.range : null;
}
function nbEnds(r){
  const at = (c, o, end) => c === nb.ed ? nb.ed.children[Math.max(0, Math.min(nb.ed.children.length - 1, end ? o - 1 : o))] : nbBlockOf(c);
  let a = at(r.startContainer, r.startOffset, false), b = at(r.endContainer, r.endOffset, !r.collapsed);
  // انتخابی که اولِ خط بعدی تموم شده، اون خط رو نمی‌خواد
  if(a && b && a !== b && r.endContainer !== nb.ed && !nbOffset(b, r.endContainer, r.endOffset)) b = b.previousElementSibling || b;
  return [a, b];
}
function nbSelected(){
  const r = nbRange();
  if(!r) return [];
  const [a, b] = nbEnds(r);
  const out = [];
  for(let e = a; e; e = e.nextElementSibling){ out.push(e); if(e === b) break; }
  return out;
}
function nbOffset(block, node, off){ const r = document.createRange(); r.selectNodeContents(block); try{ r.setEnd(node, off); }catch(_e){ return 0; } return r.toString().length + r.cloneContents().querySelectorAll('br').length; }
function nbCaret(block, off = 0){
  if(!block) return;
  const r = document.createRange();
  if(nbSolid(block)) r.setStartAfter(block);
  else{
    let left = off, done = false;
    const walk = node => { for(const c of node.childNodes){ if(done) return;
      if(c.nodeType === 3){ if(left <= c.length){ r.setStart(c, left); done = true; } else left -= c.length; }
      else if(c.tagName === 'BR'){ if(left === 0){ r.setStartBefore(c); done = true; } else left--; }
      else walk(c); } };
    walk(block);
    if(!done){ r.selectNodeContents(block); r.collapse(false); }
  }
  r.collapse(true);
  nb.ed.focus({ preventScroll:true });
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  nb.range = r.cloneRange();
  nbIntoView(block);
}
function nbIntoView(block){
  const sc = document.getElementById('nb-scroll');
  if(!sc) return;
  const a = block.getBoundingClientRect(), b = sc.getBoundingClientRect(), z = sc.currentCSSZoom || 1;
  if(a.bottom > b.bottom - 30) sc.scrollTop += (a.bottom - b.bottom + 60) / z;
  else if(a.top < b.top) sc.scrollTop -= (b.top - a.top + 40) / z;
}
document.addEventListener('selectionchange', () => {
  if(!nb.ed || !nb.ed.isConnected) return;
  const s = getSelection();
  if(s.rangeCount && nb.ed.contains(s.anchorNode)){ nb.range = s.getRangeAt(0).cloneRange(); nbPaintBar(); }
});

/* ---------- واگرد ---------- */
function nbShot(){
  const r = nbRange(); let at = null;
  if(r){ const b = nbEnds(r)[0]; if(b) at = [b.dataset.id, r.startContainer === nb.ed ? 0 : nbOffset(b, r.startContainer, r.startOffset)]; }
  return { blocks:nbRead(), at };
}
function nbHist(kind){
  const now = Date.now();
  if(kind === 'type' && nb.lastKind === 'type' && now - nb.lastAt < 1200){ nb.lastAt = now; return; }
  nb.lastKind = kind; nb.lastAt = now;
  nb.undo.push(nbShot()); if(nb.undo.length > 200) nb.undo.shift();
  nb.redo = [];
}
function nbTimeTravel(from, to){
  if(!from.length) return;
  to.push(nbShot());
  const s = from.pop();
  nb.lastKind = '';
  nb.ed.replaceChildren(...s.blocks.map(nbEl));
  nbDress();
  if(s.at){ const b = [...nb.ed.children].find(e => e.dataset.id === s.at[0]); if(b) nbCaret(b, s.at[1]); }
  nbTouch(); nbPaintBar();
}
const nbUndo = () => nbTimeTravel(nb.undo, nb.redo), nbRedo = () => nbTimeTravel(nb.redo, nb.undo);
function nbAfter(){ nbDress(); nbTouch(); nbPaintBar(); }

/* ---------- نوشتن ---------- */
function nbDeleteRange(){
  const r = nbRange();
  if(!r || r.collapsed) return;
  let a = r.startContainer === nb.ed ? nb.ed.children[r.startOffset] : nbBlockOf(r.startContainer);
  let b = r.endContainer === nb.ed ? nb.ed.children[Math.max(0, r.endOffset - 1)] : nbBlockOf(r.endContainer);
  if(!a || !b) return;
  if(a === b && !nbSolid(a)){ const off = nbOffset(a, r.startContainer, r.startOffset); r.deleteContents(); if(!a.firstChild) a.innerHTML = '<br>'; return nbCaret(a, off); }
  const off = nbSolid(a) || r.startContainer === nb.ed ? 0 : nbOffset(a, r.startContainer, r.startOffset);
  const tail = document.createRange(); tail.selectNodeContents(b);
  if(r.endContainer !== nb.ed) tail.setStart(r.endContainer, r.endOffset); else tail.collapse(false);
  const rest = nbSolid(b) ? null : tail.extractContents();
  if(!nbSolid(a)){ const h = document.createRange(); h.selectNodeContents(a); if(r.startContainer !== nb.ed) h.setStart(r.startContainer, r.startOffset); h.deleteContents(); }
  while(a.nextElementSibling && a !== b){ const x = a.nextElementSibling; x.remove(); if(x === b) break; }
  if(nbSolid(a)){ const p = nbEl(nbB('p')); a.replaceWith(p); a = p; a.innerHTML = ''; }
  if(rest && rest.textContent) a.append(rest);
  if(!a.textContent) a.innerHTML = '<br>';
  nbCaret(a, off);
}
function nbSetType(el, t){
  if(nbSolid(el)) return;
  el.dataset.t = t;
  if(!NB_LISTS.includes(t)) el.dataset.lv = 0;
  if(t !== 'todo') delete el.dataset.done;
}
function nbEnter(){
  let r = nbRange(); if(!r) return;
  if(!r.collapsed){ nbDeleteRange(); r = nbRange(); }
  const el = nbEnds(r)[0]; if(!el) return;
  if(nbSolid(el)){ const p = nbEl(nbB('p')); el.after(p); return nbCaret(p); }
  if(!el.textContent && el.dataset.t !== 'p'){
    if(+el.dataset.lv > 0) el.dataset.lv = +el.dataset.lv - 1; else nbSetType(el, 'p');
    return nbCaret(el);
  }
  nbAutolink(el); r = nbRange();
  const off = nbOffset(el, r.startContainer, r.startOffset), t = el.dataset.t;
  const next = nbEl(nbB(/^h/.test(t) ? 'p' : t, '', { lv:+el.dataset.lv }));
  if(off === 0 && el.textContent){ next.dataset.t = t; el.before(next); return nbCaret(el, 0); } // خط خالی بالاش؛ خودِ خط و پیوندش سر جاشه
  const tail = document.createRange(); tail.selectNodeContents(el); tail.setStart(r.startContainer, r.startOffset);
  const rest = tail.extractContents();
  if(rest.textContent) next.replaceChildren(rest);
  if(!el.textContent) el.innerHTML = '<br>';
  el.after(next);
  nbCaret(next);
}
function nbMerge(a, b){ // خط b بچسبه ته خط a
  const off = nbHtmlOf(a) ? nbText(nbHtmlOf(a)).length : 0;
  if(!off) a.innerHTML = '';
  else if(a.lastChild && a.lastChild.tagName === 'BR') a.lastChild.remove();
  while(b.firstChild) a.append(b.firstChild);
  b.remove();
  if(!a.firstChild) a.innerHTML = '<br>';
  nbCaret(a, off);
}
function nbBackspace(e){
  const r = nbRange(); if(!r) return;
  if(!r.collapsed){ const [a, b] = nbEnds(r); if(a !== b || nbSolid(a) || r.endContainer === nb.ed){ e.preventDefault(); nbHist('del'); nbDeleteRange(); nbAfter(); } else nbHist('del'); return; }
  const el = nbEnds(r)[0]; if(!el) return;
  if(nbSolid(el)){ e.preventDefault(); return nbRemoveBlock(el); }
  if(nbOffset(el, r.startContainer, r.startOffset) > 0) return nbHist('type');
  e.preventDefault();
  nbHist('del');
  const prev = el.previousElementSibling;
  if(+el.dataset.lv > 0){ el.dataset.lv = +el.dataset.lv - 1; nbCaret(el); }
  else if(el.dataset.t !== 'p'){ nbSetType(el, 'p'); nbCaret(el); }
  else if(!prev) return;
  else if(nbSolid(prev)){ prev.remove(); nbCaret(el); }
  else if(!prev.textContent){ prev.remove(); nbCaret(el); }
  else nbMerge(prev, el);
  nbAfter();
}
function nbDeleteForward(e){
  const r = nbRange(); if(!r) return;
  if(!r.collapsed) return nbBackspace(e);
  const el = nbEnds(r)[0], next = el && el.nextElementSibling;
  if(!el || nbSolid(el) || nbOffset(el, r.startContainer, r.startOffset) < nbText(nbHtmlOf(el)).length) return nbHist('type');
  e.preventDefault();
  if(!next) return;
  nbHist('del');
  if(nbSolid(next)) next.remove(); else nbMerge(el, next);
  nbAfter();
}
function nbRemoveBlock(el){
  nbHist('del');
  const near = el.nextElementSibling || el.previousElementSibling;
  el.remove(); nbDress();
  nbCaret(near && near.isConnected ? near : nb.ed.firstElementChild);
  nbAfter();
}
/* «- »، «1. »، «[] »، «# » اولِ خط، مثل Word خودش شکل می‌گیره */
const NB_MARKS = [[/^[-*•]\s/, 'ul'], [/^[1۱][.\-)]\s/, 'ol'], [/^\[\s?\]\s/, 'todo'], [/^##\s/, 'h2'], [/^#\s/, 'h1'], [/^>\s/, 'quote']];
function nbShortcut(chunk){
  const r = nbRange(); if(!r || !r.collapsed) return;
  const el = nbEnds(r)[0]; if(!el || el.dataset.t !== 'p') return;
  const off = nbOffset(el, r.startContainer, r.startOffset), text = el.textContent;
  if(text === '---'){ nbHist('mark'); const hr = nbEl(nbB('hr')); el.before(hr); el.innerHTML = '<br>'; return nbCaret(el); }
  for(const [re, t] of NB_MARKS){
    const m = text.match(re);
    if(!m || (chunk ? off < m[0].length : off !== m[0].length)) continue;
    nbHist('mark');
    const cut = document.createRange(); cut.setStart(el, 0); cut.setEnd(el.firstChild, Math.min(m[0].length, el.firstChild.length)); cut.deleteContents();
    if(!el.textContent) el.innerHTML = '<br>';
    nbSetType(el, t);
    return nbCaret(el, off - m[0].length);
  }
}
const NB_URL = /https?:\/\/[^\s<>"]+[^\s<>".,،؛)]/g;
function nbAutolink(el){
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), texts = [];
  while(w.nextNode()) if(!w.currentNode.parentElement.closest('a')) texts.push(w.currentNode);
  if(!texts.some(t => t.data.match(NB_URL))) return;
  const r = nbRange(), off = r && nbBlockOf(r.startContainer) === el ? nbOffset(el, r.startContainer, r.startOffset) : null;
  texts.forEach(t => { if(!t.data.match(NB_URL)) return; const s = document.createElement('span'); s.innerHTML = esc(t.data).replace(/https?:\/\/[^\s<>"]+[^\s<>".,،؛)]/g, u => `<a href="${u}">${u}</a>`); t.replaceWith(...s.childNodes); });
  if(off != null) nbCaret(el, off);
}
function nbInsertSpoken(text){ // گفته‌شده به کلمه‌های دو طرفش نچسبه
  const r = nbRange(), el = r && nbEnds(r)[0];
  if(el && !nbSolid(el)){
    const t = nbText(nbHtmlOf(el)), a = nbOffset(el, r.startContainer, r.startOffset), z = r.collapsed ? a : nbOffset(el, r.endContainer, r.endOffset);
    if(a && !/\s/.test(t[a - 1] || ' ')) text = ' ' + text;
    if(!/^[\s.,،؛:!؟?)]/.test(t[z] || '')) text += ' ';
  }
  nbInsertText(text);
}
function nbInsertText(text){
  const r = nbRange(); // read before focus(): that alone puts the caret at the very top
  if(!r){ nbCaret(nb.ed.lastElementChild, 1e9); return nbInsertText(text); }
  const at = [r.startContainer, r.startOffset, r.endContainer, r.endOffset];
  nb.ed.focus({ preventScroll:true });
  getSelection().setBaseAndExtent(...at);
  if(!r.collapsed) nbDeleteRange();
  const q = nbRange(), el = nbEnds(q)[0];
  if(nbSolid(el)){ const p = nbEl(nbB('p')); el.after(p); nbCaret(p); return nbInsertText(text); }
  const off = nbOffset(el, q.startContainer, q.startOffset);
  if(!el.textContent) el.textContent = text; else q.insertNode(document.createTextNode(text));
  nbCaret(el, off + text.length);
}

/* ---------- چسبوندن از Word، Docs، سایت‌ها و چت هوش مصنوعی ---------- */
// own: nbToText wrote it, so «##» is the small heading; in text from elsewhere it is mostly the big one
function nbFromText(text, own){
  const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '$1');
  return text.replace(/\r/g, '').split('\n').filter((l, i, a) => l.trim() || (i && a[i - 1].trim() && i < a.length - 1)).map(raw => {
    const lv = Math.min(3, Math.floor(raw.match(/^\s*/)[0].replace(/\t/g, '  ').length / 2)), l = raw.trim();
    let m;
    if(/^([-*_])\1{2,}$/.test(l)) return nbB('hr');
    if((m = l.match(/^(#{1,6})\s+(.*)/))) return nbB(m[1].length < (own ? 2 : 3) ? 'h1' : 'h2', inline(m[2]).replace(/<\/?b>/g, ''));
    if((m = l.match(/^[-*•]?\s*\[( |x|X)?\]\s+(.*)/))) return nbB('todo', inline(m[2]), { lv, ...(/x/i.test(m[1] || '') ? { done:true } : {}) });
    if((m = l.match(/^[-*•–]\s+(.*)/))) return nbB('ul', inline(m[1]), { lv });
    if((m = l.match(/^[0-9۰-۹]+[.)\-]\s+(.*)/))) return nbB('ol', inline(m[1]), { lv });
    if((m = l.match(/^>\s?(.*)/))) return nbB('quote', inline(m[1]));
    return nbB('p', inline(l));
  });
}
function nbFromHtml(html){
  // everything stays in doc, which is inert: a pasted node that enters the live page can run its onerror before nbClean sees it
  const doc = new DOMParser().parseFromString(html, 'text/html'), out = [];
  const BLOCK = /^(P|DIV|SECTION|ARTICLE|MAIN|HEADER|FOOTER|H[1-6]|UL|OL|LI|BLOCKQUOTE|PRE|TABLE|TBODY|THEAD|TR|HR|FIGURE|BODY)$/;
  const hasBlock = n => [...n.children].some(c => BLOCK.test(c.tagName) || hasBlock(c));
  const push = (t, node, lv) => { const h = nbHtmlOf(node).replace(/\s*\n\s*/g, ' ').trim(); if(nbText(h).trim()) out.push(nbB(t, h, { lv })); };
  const walk = (node, t, lv) => {
    let run = doc.createElement('span');
    const flush = () => { if(run.childNodes.length) push(t, run, lv); run = doc.createElement('span'); };
    [...node.childNodes].forEach(c => {
      if(c.nodeType === 1 && /^(SCRIPT|STYLE|META|LINK|TITLE)$/.test(c.tagName)) return;
      if(c.nodeType !== 1 || (!BLOCK.test(c.tagName) && !hasBlock(c))){ run.append(c.cloneNode(true)); return; }
      flush();
      const g = c.tagName;
      if(g === 'HR') out.push(nbB('hr'));
      else if(/^H[1-6]$/.test(g)){ const n = c.cloneNode(true); n.querySelectorAll('b,strong').forEach(b => b.replaceWith(...b.childNodes)); push(+g[1] < 3 ? 'h1' : 'h2', n, 0); }
      else if(g === 'UL' || g === 'OL') walk(c, g.toLowerCase(), t === 'ul' || t === 'ol' ? Math.min(3, lv + 1) : lv);
      else if(g === 'TR') push('p', Object.assign(doc.createElement('span'), { innerHTML:[...c.children].map(x => nbHtmlOf(x)).join(' | ') }), 0);
      else if(g === 'PRE') c.textContent.split('\n').forEach(l => l.trim() && out.push(nbB('p', esc(l))));
      else walk(c, g === 'BLOCKQUOTE' ? 'quote' : t, lv);
    });
    flush();
  };
  walk(doc.body, 'p', 0);
  return out;
}
function nbInsertBlocks(blocks){
  if(!blocks.length) return;
  const r = nbRange();
  if(r && !r.collapsed) nbDeleteRange();
  const q = nbRange();
  let el = q ? nbEnds(q)[0] : nb.ed.lastElementChild;
  if(blocks.length === 1 && blocks[0].t === 'p' && q && !nbSolid(el)){
    const s = document.createElement('span'); s.innerHTML = blocks[0].html;
    const len = nbText(blocks[0].html).length, off = nbOffset(el, q.startContainer, q.startOffset);
    if(!el.textContent) el.replaceChildren(...s.childNodes); else { const f = document.createDocumentFragment(); f.append(...s.childNodes); q.insertNode(f); }
    nbAutolink(el);
    return nbCaret(el, off + len);
  }
  const els = blocks.map(nbEl), empty = !nbSolid(el) && !el.textContent && !(nbNote(nb.noteId).links || {})[el.dataset.id];
  el.after(...els);
  if(empty) el.remove();
  els.forEach(x => nbSolid(x) || nbAutolink(x));
  const last = els[els.length - 1];
  if(nbSolid(last) && !last.nextElementSibling){ const p = nbEl(nbB('p')); last.after(p); nbCaret(p); } else nbCaret(nbSolid(last) ? last.nextElementSibling : last, 1e9);
}
async function nbAddImages(files){
  const out = [];
  for(const f of files) if(/^image\//.test(f.type)) try{ out.push(nbB('img', '', { src:await readAndCompressImage(f) })); }catch(e){ console.error(e); }
  if(!out.length) return;
  nbHist('img'); nbInsertBlocks(out); nbAfter();
}

function nbWire(ed){
  ed.addEventListener('beforeinput', e => {
    const k = e.inputType;
    if(k === 'historyUndo'){ e.preventDefault(); return nbUndo(); }
    if(k === 'historyRedo'){ e.preventDefault(); return nbRedo(); }
    if(k === 'insertParagraph'){ e.preventDefault(); nbHist('enter'); nbEnter(); return nbAfter(); }
    if(k === 'insertLineBreak'){ nbHist('enter'); return; }
    if(k === 'deleteContentBackward') return nbBackspace(e);
    if(k === 'deleteContentForward') return nbDeleteForward(e);
    if(/^delete/.test(k)){ const r = nbRange(); if(r && !r.collapsed) return nbBackspace(e); if(r){ const el = nbEnds(r)[0]; if(el && !nbOffset(el, r.startContainer, r.startOffset) && /Backward/.test(k)) return nbBackspace(e); } nbHist('del'); return; }
    if(k === 'insertText' || k === 'insertReplacementText'){
      const r = nbRange();
      if(r){ const [a, b] = nbEnds(r); if((a !== b || nbSolid(a) || r.startContainer === nb.ed) && e.data){ e.preventDefault(); nbHist('del'); nbInsertText(e.data); return nbAfter(); } }
      return nbHist('type');
    }
    if(/^format/.test(k)){ e.preventDefault(); const c = { formatBold:'b', formatUnderline:'u', formatStrikeThrough:'s' }[k]; if(c) nbInline(c); return; }
    if(k === 'insertFromDrop'){ e.preventDefault(); return; }
    nbHist('type');
  });
  ed.addEventListener('compositionstart', () => { const r = nbRange(); if(r && !r.collapsed){ const [a, b] = nbEnds(r); if(a !== b){ nbHist('del'); nbDeleteRange(); } } });
  ed.addEventListener('input', e => { if(!e.isComposing || e.inputType === 'insertText') nbShortcut((e.data || '').length > 1); nbAfter(); });
  ed.addEventListener('keydown', e => {
    const mod = e.metaKey || e.ctrlKey, sel = nb.ed.querySelector('[data-sel]');
    if(sel && (e.key === 'Backspace' || e.key === 'Delete')){ e.preventDefault(); return nbRemoveBlock(sel); }
    if(sel) delete sel.dataset.sel;
    if(e.key === 'Tab'){ e.preventDefault(); return nbIndent(e.shiftKey ? -1 : 1); }
    if(mod && e.code === 'KeyZ'){ e.preventDefault(); return e.shiftKey ? nbRedo() : nbUndo(); }
    if(mod && e.code === 'KeyY'){ e.preventDefault(); return nbRedo(); }
    if(mod && e.key === 'Enter'){ e.preventDefault(); return nbAskSend(); }
    if(e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')){ e.preventDefault(); return nbMove(e.key === 'ArrowUp' ? -1 : 1); }
  });
  ed.addEventListener('paste', e => {
    e.preventDefault();
    const d = e.clipboardData, files = [...d.files].filter(f => /^image\//.test(f.type));
    const html = d.getData('text/html'), text = d.getData('text/plain');
    if(files.length && !text) return nbAddImages(files);
    let blocks = html ? nbFromHtml(html) : [];
    if(!blocks.length || (blocks.every(b => b.t === 'p') && /^(\s*([-*•]|\d+\.|#{1,4})\s)/m.test(text))) blocks = nbFromText(text);
    nbHist('paste'); nbInsertBlocks(blocks); nbAfter();
  });
  const copy = e => {
    const r = nbRange(); if(!r || r.collapsed) return;
    const els = nbSelected(); if(els.length < 2) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', nbToText(els.map(nbReadEl)));
    e.clipboardData.setData('text/html', nbToHtml(els.map(nbReadEl)));
    if(e.type === 'cut'){ nbHist('cut'); nbDeleteRange(); nbAfter(); }
  };
  ed.addEventListener('copy', copy); ed.addEventListener('cut', copy);
  ed.addEventListener('dragstart', e => e.preventDefault());
  ed.addEventListener('drop', e => { e.preventDefault(); nbAddImages([...e.dataTransfer.files]); });
  // مربع تیک و نشان پیوند جزو متن نیستن (‎::before و ‎::after)، پس جای ضربه حساب می‌شه
  ed.addEventListener('mousedown', e => { if(!state.nbPick && nbHit(e)) e.preventDefault(); });
  ed.addEventListener('mousemove', e => ed.classList.toggle('nb-hotpill', nbHit(e) === 'pill'));
  ed.addEventListener('click', e => {
    const el = nbBlockOf(e.target); if(!el) return;
    if(state.nbPick) return nbTogglePick(el.dataset.id);
    const hit = nbHit(e);
    if(hit === 'box') return nbTick(el);
    if(hit === 'pill') return nbOpenLink(nbCur().links[el.dataset.id]);
    const a = e.target.closest('a');
    if(a && getSelection().isCollapsed){ e.preventDefault(); return window.open(a.href, '_blank', 'noopener'); }
    nb.ed.querySelectorAll('[data-sel]').forEach(x => delete x.dataset.sel);
    if(nbSolid(el)){ el.dataset.sel = '1'; nb.ed.focus({ preventScroll:true }); }
  });
}
function nbHit(e){
  const el = nbBlockOf(e.target);
  if(!el || nbSolid(el)) return '';
  const box = el.getBoundingClientRect(), z = el.currentCSSZoom || 1, rtl = el.dir !== 'ltr';
  if(el.dataset.t === 'todo'){
    const x = (rtl ? box.right - e.clientX : e.clientX - box.left) / z - (+el.dataset.lv) * 28;
    if(x >= -6 && x < 28 && (e.clientY - box.top) / z < 36) return 'box';
  }
  if(el.dataset.pill){
    const r = document.createRange(); r.selectNodeContents(el);
    const rects = [...r.getClientRects()].filter(q => q.width || q.height), last = rects[rects.length - 1];
    if(!last) return '';
    const w = (parseFloat(getComputedStyle(el, '::after').width) + 34) * z;
    if(e.clientY > last.bottom + 2) return (rtl ? box.right - e.clientX : e.clientX - box.left) < w + 60 * z ? 'pill' : '';
    const d = rtl ? Math.min(...rects.filter(q => Math.abs(q.top - last.top) < 6).map(q => q.left)) - e.clientX : e.clientX - Math.max(...rects.filter(q => Math.abs(q.top - last.top) < 6).map(q => q.right));
    if(e.clientY > last.top - 4 && d > 4 * z && d < w) return 'pill';
  }
  return '';
}

/* ---------- شکل دادن ---------- */
function nbFmt(t){
  const els = nbSelected().filter(e => !nbSolid(e));
  if(!els.length){ nbCaret(nb.ed.lastElementChild, 1e9); if(!nbSelected().length) return; return nbFmt(t); }
  const r = nbRange(), one = els.length === 1 && r.collapsed ? nbOffset(els[0], r.startContainer, r.startOffset) : null;
  nbHist('fmt');
  const to = els.every(e => e.dataset.t === t) ? 'p' : t;
  els.forEach(e => nbSetType(e, to));
  state.nbMenu = null; nbCloseMenu();
  if(one != null) nbCaret(els[0], one); else nbReselect(els);
  nbAfter();
}
function nbReselect(els){
  const r = document.createRange(); r.setStart(els[0], 0); r.setEnd(els[els.length - 1], els[els.length - 1].childNodes.length);
  nb.ed.focus({ preventScroll:true }); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
}
function nbInline(c){
  const r = nbRange(); if(!r) return;
  nb.ed.focus({ preventScroll:true }); const s = getSelection(); if(!s.rangeCount || !nb.ed.contains(s.anchorNode)){ s.removeAllRanges(); s.addRange(r); }
  nbHist('fmt');
  if(c !== 'mark') document.execCommand({ b:'bold', u:'underline', s:'strikeThrough' }[c]);
  else if(!r.collapsed){
    const q = nbRange(), all = nbSelected().filter(e => !nbSolid(e)), up = q.startContainer.parentElement.closest('mark');
    if(up){ const kids = [...up.childNodes]; up.replaceWith(...kids); const w = document.createRange(); w.setStartBefore(kids[0]); w.setEndAfter(kids[kids.length - 1]); s.removeAllRanges(); s.addRange(w); }
    else{
      const parts = all.map(el => { const p = document.createRange(); p.selectNodeContents(el); if(el.contains(q.startContainer)) p.setStart(q.startContainer, q.startOffset); if(el.contains(q.endContainer)) p.setEnd(q.endContainer, q.endOffset); return p; });
      const marks = parts.map(p => { const m = document.createElement('mark'); m.append(p.extractContents()); m.querySelectorAll('mark').forEach(x => x.replaceWith(...x.childNodes)); if(m.textContent) p.insertNode(m); return m; }).filter(m => m.isConnected);
      if(marks.length){ const w = document.createRange(); w.setStartBefore(marks[0].firstChild); w.setEndAfter(marks[marks.length - 1].lastChild); s.removeAllRanges(); s.addRange(w); }
    }
  }
  nbAfter();
}
function nbIndent(d){
  const els = nbSelected().filter(e => !nbSolid(e)); if(!els.length) return;
  nbHist('fmt');
  els.forEach(e => {
    if(!NB_LISTS.includes(e.dataset.t)){ if(d > 0 && e.dataset.t === 'p') e.dataset.t = 'ul'; return; }
    const prev = e.previousElementSibling, max = prev && NB_LISTS.includes(prev.dataset.t) ? +prev.dataset.lv + 1 : 0;
    e.dataset.lv = Math.max(0, Math.min(3, d > 0 ? Math.min(max, +e.dataset.lv + 1) : +e.dataset.lv - 1));
  });
  nbAfter();
}
// یه خط با زیرخط‌هاش
function nbFamily(el){
  const out = [el];
  if(NB_LISTS.includes(el.dataset.t)) for(let n = el.nextElementSibling; n && NB_LISTS.includes(n.dataset.t) && +n.dataset.lv > +el.dataset.lv; n = n.nextElementSibling) out.push(n);
  return out;
}
function nbMove(d){
  const sel = nbSelected(); if(!sel.length) return;
  const els = sel.length > 1 ? sel : nbFamily(sel[0]);
  const near = d < 0 ? els[0].previousElementSibling : els[els.length - 1].nextElementSibling; if(!near) return;
  nbHist('move');
  const r = nbRange(), keep = [r.startContainer, r.startOffset, r.endContainer, r.endOffset];
  if(d < 0) near.before(...els); else near.after(...els);
  nb.ed.focus({ preventScroll:true });
  try{ getSelection().setBaseAndExtent(...keep); }catch(_e){}
  nbIntoView(els[0]); nbAfter();
}
function nbDivider(){ nbHist('fmt'); nbInsertBlocks([nbB('hr')]); nbAfter(); }
function nbTick(el){
  const ref = (nbCur().links || {})[el.dataset.id], l = nbLink(ref);
  if(l && l.kind === 'task') return toggleTaskDone(l.id); // همون تیک خود «تسک‌ها»
  if(l && l.kind === 'item') return l.done ? reopenProjectItem(l.id) : doneProjectItem(l.id);
  nbHist('tick');
  if(el.dataset.done) delete el.dataset.done; else el.dataset.done = '1';
  nbAfter();
}
/* نوار ابزار: وضعیت خطی که نشانگر توشه */
function nbPaintBar(){
  const el = nbSelected()[0], t = el ? el.dataset.t : 'p';
  document.querySelectorAll('[data-nbt]').forEach(b => b.classList.toggle('on', b.dataset.nbt === t));
  document.querySelectorAll('[data-nbi]').forEach(b => { let on = false; try{ const r = nbRange(); const p = r && (r.startContainer.nodeType === 3 ? r.startContainer.parentElement : r.startContainer); on = !!(p && p.closest('.nb-b ' + b.dataset.nbi)); }catch(_e){} b.classList.toggle('on', on); });
  const s = document.getElementById('nb-style'); if(s) s.textContent = (NB_TYPES[t] || NB_TYPES.p)[0];
  document.querySelectorAll('[data-nbu]').forEach(b => b.disabled = !nb[b.dataset.nbu].length);
}

/* ---------- کپی ---------- */
function nbToText(blocks){
  const n = [];
  return blocks.map(b => {
    const pad = '  '.repeat(b.lv || 0), t = nbText(b.html);
    n.length = Math.min(n.length, b.lv + 1); if(b.t === 'ol') n[b.lv] = (n[b.lv] || 0) + 1; else n.length = Math.min(n.length, b.lv);
    return b.t === 'hr' ? '---' : b.t === 'img' ? '(عکس)' : pad + ({ h1:'# ', h2:'## ', ul:'- ', ol:`${fd(n[b.lv])}. `, todo:b.done ? '[x] ' : '[ ] ', quote:'> ' }[b.t] || '') + t;
  }).join('\n');
}
const nbToHtml = blocks => blocks.map(b => b.t === 'hr' ? '<hr>' : b.t === 'img' ? `<img src="${b.src}">` : b.t === 'ul' || b.t === 'todo' ? `<ul><li>${b.html}</li></ul>` : b.t === 'ol' ? `<ol><li>${b.html}</li></ol>` : `<${b.t === 'quote' ? 'blockquote' : b.t} dir="auto">${b.html}</${b.t === 'quote' ? 'blockquote' : b.t}>`).join('');
function nbCopyAll(){ const n = nbCur(); state.nbMenu = null; copyText((n.title ? n.title + '\n\n' : '') + nbToText(n.blocks), 'متن نوشته کپی شد'); }

/* ---------- نوشته‌ها ---------- */
function nbOpenNote(id){
  state.ideas = state.ideas.filter(n => n.id === id || n.inbox || !n.isNew || !nbBlank(n)); // an untouched new note doesn't stay
  state.nbOpen = id; state.nbMenu = null; state.nbPick = null; state.nbTagEdit = false; nb.scrollTo = 0;
  if(document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); // متنِ باز، کشیدنِ صفحه رو نگه نداره
  if(state.view !== 'ideas') navigateTo('ideas'); else render();
  nbFlush();
}
function nbNew(){
  const n = nbFresh();
  state.ideas.unshift(n);
  nbOpenNote(n.id);
  const t = document.getElementById('nb-title'); if(t) t.focus();
}
function nbClose(){
  if(state.nbPick) return nbPickEnd(); // the phone's back: first out of choosing lines
  const n = nbCur();
  if(n && !n.inbox && !n.isNew && nbBlank(n)) return nbDelete(); // نوشتهٔ خالی نمی‌مونه
  state.nbOpen = null; state.nbMenu = null;
  if(n && n.isNew && !n.inbox && nbBlank(n)) state.ideas = state.ideas.filter(x => x !== n);
  render(); nbFlush();
}
const pendingNoteDeletes = {};
function nbDelete(){
  const n = nbCur();
  if(!n || n.inbox) return;
  const at = state.ideas.indexOf(n), id = n.id;
  state.nbMenu = null; state.nbPick = null;
  state.ideas.splice(at, 1);
  state.nbOpen = null;
  if(n.isNew && nbBlank(n)) return render();
  deferDelete(pendingNoteDeletes, id, async () => {
    delete pendingNoteDeletes[id];
    nbSettled(id); nbKeep();
    if(n.isNew) return;
    const { error } = await sb.from('ideas').delete().eq('id', id);
    if(error) writeFailed('delete note', error);
  });
  showUndoToast(`«${nbName(n)}» حذف شد`, () => {
    clearTimeout(pendingNoteDeletes[id]);
    delete pendingNoteDeletes[id];
    if(!nbNote(id)) state.ideas.splice(at, 0, n);
    state.nbOpen = id; nbDirty(n);
  });
}
// a note made a moment ago that isn't wanted after all (واگرد)
function nbUnmake(id){
  const n = nbNote(id);
  if(!n) return;
  state.ideas = state.ideas.filter(x => x !== n);
  nbSettled(id); nbKeep();
  if(!n.isNew) sb.from('ideas').delete().eq('id', id).then(({ error }) => { if(error) writeFailed('delete note', error); });
}
function nbPin(){ const n = nbCur(); n.pinned = !n.pinned; state.nbMenu = null; render(); nbDirty(n); }
async function nbToggleTag(id){
  const n = nbCur(), on = !n.tagIds.includes(id);
  n.tagIds = on ? [...n.tagIds, id] : n.tagIds.filter(x => x !== id);
  render();
  if(n.isNew && !nb.busy.has(n.id)) return; // goes with the note's first save
  const { error } = await (on ? sb.from('idea_tags').insert({ idea_id:n.id, tag_id:id }) : sb.from('idea_tags').delete().eq('idea_id', n.id).eq('tag_id', id));
  if(error && error.code !== '23505') writeFailed('note tag', error);
}
function nbTitleInput(el){ const n = nbCur(); n.title = el.value.replace(/\n/g, ' '); el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; nbTouch(); }
function nbTitleKey(e){ if(e.key === 'Enter' || (e.key === 'ArrowDown' && !e.shiftKey)){ e.preventDefault(); nbCaret(nb.ed.firstElementChild, 0); } }
function nbPaperClick(e){ // زیر آخرین خط: ادامه بده
  if(e.target.id !== 'nb-paper' || state.nbPick) return;
  const last = nb.ed.lastElementChild;
  if(nbSolid(last)){ const p = nbEl(nbB('p')); last.after(p); nbCaret(p); nbAfter(); } else nbCaret(last, 1e9);
}

/* ---------- ذهن‌خالی‌کن: ثبت سریع ---------- */
function nbCapture(){
  if(voiceThenSave('idea', nbCapture)) return; // its microphone on: stops, writes, then saves (ui-voice.js)
  const el = document.getElementById('new-idea-body'), text = (el ? el.value : state.nbCap).trim();
  if(!text && !state.nbCapImgs.length){ if(el) el.focus(); return; }
  let box = nbInbox();
  if(!box){ box = nbFresh(); state.ideas.unshift(box); } // whose inbox isn't known yet (first time, offline): a note of its own
  const add = [...(text ? nbFromText(text).map(b => b.t === 'p' ? { ...b, t:'ul' } : b) : []), ...state.nbCapImgs.map(src => nbB('img', '', { src }))];
  add.forEach(b => { if(b.src) nb.srcs.set(b.id, b.src); });
  const rest = box.blocks.length === 1 && box.blocks[0].t === 'p' && !nbHas(box.blocks[0]) ? [] : box.blocks;
  box.blocks = [...add, ...rest];
  box.updatedAt = new Date().toISOString();
  state.nbCap = ''; state.nbCapImgs = []; if(el) el.value = '';
  nbDirty(box); nbResync();
  showInfoToast(box.inbox ? `رفت توی «${NB_INBOX}»` : 'ثبت شد');
}
async function nbCapImages(input){
  const files = [...input.files], el = document.getElementById('new-idea-body');
  input.value = '';
  state.nbCap = el ? el.value : state.nbCap;
  for(const f of files) try{ state.nbCapImgs.push(await readAndCompressImage(f)); }catch(e){ console.error('image processing failed', e); }
  render();
}
// what was said for the open note (ui-voice.js) goes where the caret was
function nbSpoken(text){
  if(!nb.ed || !nb.ed.isConnected) return render();
  nbHist('voice'); nbInsertSpoken(text); nbAfter(); render();
}

/* ---------- فرستادن ---------- */
// یه خط؛ یا اگه تیتره، همهٔ خط‌های زیرش؛ یا هرچی انتخاب شده
function nbTargetIds(el){
  let els = el ? [el] : nbSelected();
  if(el){ const s = nbSelected(); if(s.length > 1 && s.includes(el)) els = s; }
  if(els.length === 1 && /^h/.test(els[0].dataset.t)){
    const top = els[0].dataset.t, under = [];
    for(let n = els[0].nextElementSibling; n && !(n.dataset.t === 'h1' || (top === 'h2' && n.dataset.t === 'h2')); n = n.nextElementSibling) under.push(n);
    if(under.some(x => !nbSolid(x) && x.textContent.trim())) els = under;
  } else if(els.length === 1) els = nbFamily(els[0]);
  return els.map(e => e.dataset.id);
}
function nbRows(ids, note = nbCur()){
  const rows = [];
  let cur = null, skip = null; // skip: زیرخط‌های خطی که قبلاً رفته یا انجام شده
  note.blocks.forEach(b => {
    if(skip != null && NB_LISTS.includes(b.t) && b.lv > skip) return;
    skip = null;
    if(!ids.includes(b.id)) return;
    const text = nbPlain(b);
    if(!text || /^h|^hr|^img/.test(b.t)){ cur = null; return; }
    if(cur && NB_LISTS.includes(b.t) && NB_LISTS.includes(cur.t) && b.lv > cur.lv){ cur.subs.push({ title:text, done:!!b.done }); return; }
    if(b.done || nbLink((note.links || {})[b.id])){ cur = null; skip = NB_LISTS.includes(b.t) ? b.lv : null; return; } // انجام‌شده یا قبلاً فرستاده‌شده
    rows.push(cur = { id:b.id, t:b.t, lv:b.lv, title:text.replace(/\s*\n\s*/g, ' '), subs:[], date:'', priority:null });
  });
  return rows;
}
function nbAskSend(el, anchor){
  const ids = nbTargetIds(el);
  if(!ids.length){ showInfoToast('اول روی یه خط بزن', { icon:'hand-pointer', tone:'info' }); return; }
  const one = (el || nbSelected()[0]);
  nbMenuOpen('send', anchor || one, { ids, line:one && one.dataset.id });
}
function nbSendTo(dest, ids, newName){
  state.nbMenu = null;
  const rows = nbRows(ids);
  if(!rows.length){ showInfoToast('خط تازه‌ای برای فرستادن نیست', { icon:'circle-info', tone:'info' }); return; }
  if(dest === 'tasks' && rows.length === 1){
    openTaskEditorNew();
    const d = state.taskEditor.draft;
    d.title = rows[0].title; d.subtasks = rows[0].subs.map(s => ({ id:uid(), ...s }));
    state.taskEditor.fromNote = { noteId:state.nbOpen, blockId:rows[0].id };
    return render();
  }
  const p = currentProject();
  if(vaultHides(dest === 'tasks' ? 'tasks' : 'projects')) return showInfoToast('اون بخش روی این دستگاه قفله', { icon:'lock', tone:'info' });
  state.nbSend = { dest, rows, noteId:state.nbOpen, ids, project:newName != null || !p ? 'new' : p.id, newName:newName || '' };
  rows.forEach(r => { r.kind = 'idea'; });
  render();
}
function nbKeepSend(){ const s = state.nbSend; if(!s) return; s.rows.forEach(r => { const el = document.getElementById('nbs-' + r.id); if(el) r.title = el.value; }); const n = document.getElementById('nbs-new'); if(n) s.newName = n.value; }
function nbSendSet(fn){ nbKeepSend(); fn(state.nbSend); if(!state.nbSend.rows.length) state.nbSend = null; render(); }
function nbRowDate(id, date){ nbSendSet(s => { (id ? s.rows.filter(r => r.id === id) : s.rows).forEach(r => { r.date = date; r.cal = null; }); }); }
function nbRowKind(id, kind){ nbSendSet(s => { s.rows.forEach(r => { if(!id || r.id === id) r.kind = kind; }); }); }
function nbRowCal(id){ nbSendSet(s => { s.rows.forEach(r => { if(r.id !== id) r.cal = null; else if(r.cal) r.cal = null; else { const j = window.jalaali.toJalaali(r.date ? new Date(r.date + 'T00:00:00') : new Date()); r.cal = { jy:j.jy, jm:j.jm }; } }); }); }
function nbCalStep(d){ nbSendSet(s => { const c = s.rows.find(r => r.cal).cal; c.jm += d; if(c.jm < 1){ c.jm = 12; c.jy--; } if(c.jm > 12){ c.jm = 1; c.jy++; } }); }
const nbCalPrev = () => nbCalStep(-1), nbCalNext = () => nbCalStep(1);
function nbCalPick(jy, jm, jd){ const g = window.jalaali.toGregorian(jy, jm, jd), id = state.nbSend.rows.find(r => r.cal).id; nbRowDate(id, dateKey(new Date(g.gy, g.gm - 1, g.gd))); }
function nbRowPrio(id){ nbSendSet(s => { const r = s.rows.find(x => x.id === id), o = [null, 'high', 'medium', 'low']; r.priority = o[(o.indexOf(r.priority) + 1) % 4]; }); }
/* خطِ فرستاده‌شده پیوند می‌گیره و تیک‌دار می‌شه؛ شماره‌دارها شماره‌شون رو نگه می‌دارن. برمی‌گردونه: برگردوندنش */
function nbAttach(noteId, pairs){
  const was = {}, n = nbNote(noteId);
  if(!n) return () => {};
  const set = fn => { const x = nbNote(noteId); if(!x) return; x.links = { ...x.links }; pairs.forEach(([bid, ref]) => fn(x, x.blocks.find(b => b.id === bid), bid, ref)); x.updatedAt = new Date().toISOString(); nbDirty(x); nbResync(); };
  set((x, b, bid, ref) => { if(!b) return; was[bid] = b.t; x.links[bid] = ref; if(b.t === 'p' || b.t === 'ul') b.t = 'todo'; });
  return () => set((x, b, bid) => { delete x.links[bid]; if(b && was[bid]) b.t = was[bid]; });
}
/* the server side of sending: rows go in one after another; undo waits for them, then takes them out */
const nbStore = (label, steps) => (async () => { for(const step of steps){ const { error } = await step(); if(error){ writeFailed(label, error); return; } } })();
function nbTakeBack(stored, table, ids){ return stored.then(() => sb.from(table).delete().in('id', ids)).then(({ error }) => { if(error) writeFailed('undo sending', error); }); }
function nbCreateTasks(){
  nbKeepSend();
  const s = state.nbSend, pairs = [], made = [];
  s.rows.filter(r => r.title.trim()).forEach(r => {
    const t = { id:uid(), title:r.title.trim(), notes:'', done:false, completedAt:null, tagIds:[], priority:r.priority, subtasks:r.subs.map(x => ({ id:uid(), ...x })), date:r.date, durationMin:null, actualMin:null, recurringTemplateId:null, ...taskReminderFromRow({}) };
    made.push(taggerTag(t)); pairs.push([r.id, 'task:' + t.id]);
  });
  if(!made.length) return;
  const ids = made.map(t => t.id), subs = made.flatMap(t => t.subtasks.map((x, position) => ({ id:x.id, task_id:t.id, title:x.title, done:x.done, position })));
  state.tasks.unshift(...made);
  const off = nbAttach(s.noteId, pairs);
  state.nbSend = null; state.nbPick = null;
  const stored = nbStore('create tasks from a note', [
    () => sb.from('tasks').insert(made.map(t => ({ id:t.id, title:t.title, priority:t.priority, date:t.date || null, done:false, tags_auto:true }))),
    ...(taggerRows(made).length ? [() => sb.from('task_tags').insert(taggerRows(made))] : []),
    ...(subs.length ? [() => sb.from('subtasks').insert(subs)] : []),
  ]);
  showUndoToast(made.length === 1 ? 'رفت توی «تسک‌ها»' : `${fd(made.length)} خط رفت توی «تسک‌ها»`, () => { state.tasks = state.tasks.filter(t => !ids.includes(t.id)); off(); nbTakeBack(stored, 'tasks', ids); });
}
/* one line went through «تسک جدید» (confirmTaskEditor, createRecurringTemplate): tie it to what came out.
   The returned function is called once that is on the server */
function nbTaskMade(from, kind, id){
  let landed; const stored = new Promise(ok => { landed = ok; });
  const off = nbAttach(from.noteId, [[from.blockId, kind + ':' + id]]);
  showUndoToast('رفت توی «تسک‌ها»', () => {
    if(kind === 'rec'){ state.recurringTemplates = state.recurringTemplates.filter(t => t.id !== id); state.tasks = state.tasks.filter(t => t.recurringTemplateId !== id); }
    else state.tasks = state.tasks.filter(t => t.id !== id);
    off();
    stored.then(async () => {
      if(kind === 'rec'){
        state.tasks = state.tasks.filter(t => t.recurringTemplateId !== id); renderSoon();
        const { error } = await sb.from('tasks').delete().eq('recurring_template_id', id);
        if(error) writeFailed('undo sending', error);
      }
      nbTakeBack(stored, kind === 'rec' ? 'recurring_templates' : 'tasks', [id]);
    });
  });
  return landed;
}
function nbCreateItems(){
  nbKeepSend();
  const s = state.nbSend, at = new Date().toISOString();
  let p = state.projects.find(x => x.id === s.project), fresh = null;
  const rows = s.rows.filter(r => r.title.trim());
  if(!rows.length) return;
  if(!p){
    if(!s.newName.trim()){ const el = document.getElementById('nbs-new'); if(el) el.focus(); return; }
    p = fresh = { id:uid(), name:s.newName.trim(), color:PROJECT_COLORS[state.projects.length % PROJECT_COLORS.length], position:state.projects.reduce((m, x) => Math.max(m, x.position + 1), 0), createdAt:at };
    state.projects.push(p);
  }
  const made = rows.map(r => ({ id:uid(), projectId:p.id, kind:r.kind, stage:'new', body:[r.title.trim(), ...r.subs.map(x => '- ' + x.title)].join('\n'), note:'', createdAt:at, stageAt:at, images:[] })), ids = made.map(i => i.id);
  state.projectItems.push(...made);
  const off = nbAttach(s.noteId, made.map((i, k) => [rows[k].id, 'item:' + i.id]));
  rememberProject(p.id);
  state.nbSend = null; state.nbPick = null;
  const stored = nbStore('send lines to a project', [
    ...(fresh ? [() => sb.from('projects').insert({ id:p.id, name:p.name, color:p.color, position:p.position })] : []),
    () => sb.from('project_items').insert(made.map(i => ({ id:i.id, project_id:i.projectId, kind:i.kind, body:i.body }))),
  ]);
  showUndoToast(`${fd(made.length)} مورد رفت توی پروژهٔ «${p.name}»`, () => {
    state.projectItems = state.projectItems.filter(i => !ids.includes(i.id));
    if(fresh) state.projects = state.projects.filter(x => x.id !== fresh.id);
    off();
    if(fresh) nbTakeBack(stored, 'projects', [fresh.id]); else nbTakeBack(stored, 'project_items', ids); // a project takes its items with it
  });
}
function nbMoveTo(targetId){
  const s = state.nbSend, from = nbNote(s.noteId), at = new Date().toISOString();
  let to = nbNote(targetId), fresh = false;
  if(!from) return;
  if(!to){ to = nbFresh({ blocks:[] }); fresh = true; state.ideas.unshift(to); }
  const before = { from:from.blocks, to:to.blocks, fl:{ ...from.links }, tl:{ ...to.links } }, fromId = from.id, toId = to.id;
  const go = from.blocks.filter(b => s.ids.includes(b.id));
  from.blocks = from.blocks.filter(b => !go.includes(b)); if(!from.blocks.length) from.blocks = [nbB('p')];
  to.blocks = [...to.blocks.filter((b, i, a) => !(i === a.length - 1 && b.t === 'p' && !b.html)), ...go.map(nbOwn)];
  from.links = { ...from.links }; to.links = { ...to.links };
  go.forEach(b => { if(from.links[b.id]){ to.links[b.id] = from.links[b.id]; delete from.links[b.id]; } });
  to.updatedAt = from.updatedAt = at;
  state.nbSend = null; state.nbPick = null;
  nbDirty(from, to); nbResync();
  showUndoToast(`${fd(go.length)} خط رفت توی «${nbName(to)}»`, () => {
    const f = nbNote(fromId), t = nbNote(toId);
    if(f){ f.blocks = before.from; f.links = before.fl; }
    if(fresh){ if(state.nbOpen === toId) state.nbOpen = fromId; nbUnmake(toId); }
    else if(t){ t.blocks = before.to; t.links = before.tl; }
    nbDirty(f, fresh ? null : t); nbResync();
  });
}
/* انتخاب چند خط با ضربه (روی گوشی انتخاب متن سخته) */
function nbPickStart(id){ state.nbMenu = null; state.nbPick = id ? [id] : []; if(document.activeElement) document.activeElement.blur(); render(); }
function nbTogglePick(id){
  const el = [...nb.ed.children].find(e => e.dataset.id === id), fam = nbTargetIds(el), on = state.nbPick.includes(id);
  state.nbPick = on ? state.nbPick.filter(x => x !== id && !fam.includes(x)) : [...new Set([...state.nbPick, id, ...fam])];
  render();
}
function nbPickEnd(){ state.nbPick = null; render(); }

/* ---------- منوها: کنار نشانگر روی کامپیوتر، برگهٔ پایین روی گوشی ---------- */
function nbMenuOpen(kind, anchor, data){
  const r = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : null;
  state.nbMenu = { kind, ...data, at:r ? { left:r.left, right:r.right, top:r.top, bottom:r.bottom } : null };
  if(!isDesk() && document.activeElement) document.activeElement.blur();
  render();
}
function nbCloseMenu(){ if(state.nbMenu || document.querySelector('.nb-menu')){ state.nbMenu = null; render(); } }
document.addEventListener('mousedown', e => { if(state.nbMenu && isDesk() && !e.target.closest('.nb-menu') && !e.target.closest('[data-nbmenu]')) nbCloseMenu(); });
document.addEventListener('keydown', e => {
  if(e.key !== 'Escape') return;
  if(state.nbMenu) return nbCloseMenu();
  if(state.nbSend){ state.nbSend = null; return render(); }
  if(state.nbPick) nbPickEnd();
});
function nbMenuBody(m){
  const mi = (ic, label, fn, cls = '', kbd = '') => `<button type="button" class="nb-mi ${cls}" onmousedown="event.preventDefault()" onclick="${fn}">${fa(ic)}<span>${label}</span>${kbd ? `<kbd>${kbd}</kbd>` : ''}</button>`;
  const n = nbCur(); if(!n) return '';
  if(m.kind === 'style') return Object.entries(NB_TYPES).map(([t, [label, ic]]) => mi(ic, label, `nbFmt('${t}')`)).join('') + '<div class="nb-ms"></div>' + mi('minus', 'خط جداکننده', 'state.nbMenu=null; nbDivider(); render()');
  if(m.kind === 'note') return `
    ${mi('list-check', 'انتخاب چند خط', 'nbPickStart()')}
    ${mi('folder-plus', 'کل نوشته بشه یه پروژه', `nbSendTo('projects', nbCur().blocks.map(b => b.id), nbCur().title)`)}
    ${mi('copy', 'کپی کل متن', 'nbCopyAll()')}
    ${n.inbox ? '' : mi('thumbtack', n.pinned ? 'برداشتن سنجاق' : 'سنجاق بالای فهرست', 'nbPin()')}
    ${n.inbox ? '' : mi('trash', 'حذف نوشته', 'nbDelete()', 'bad')}
    `;
  const ids = JSON.stringify(m.ids).replace(/"/g, "'"), ref = m.line && (n.links || {})[m.line], l = m.ids.length === 1 || nbRows(m.ids).length < 1 ? nbLink(ref) : null, k = nbRows(m.ids).length;
  return `
    ${l ? mi('arrow-up-right-from-square', l.kind === 'item' ? 'باز کردن توی «پروژه‌ها»' : 'باز کردن تسک', `nbOpenLink('${ref}')`, 'hot') : `
    <p class="nb-mh">${k > 1 ? `${fd(k)} خط بره به` : 'این خط بره به'}</p>
    ${mi('list-check', 'تسک‌ها', `nbSendTo('tasks', ${ids})`, 'hot')}
    ${mi('folder-open', 'پروژه‌ها', `nbSendTo('projects', ${ids})`, 'hot')}`}
    ${mi('file-lines', 'یه نوشتهٔ دیگه', `state.nbSend={dest:'note',rows:[1],ids:${ids},noteId:state.nbOpen}; state.nbMenu=null; render()`, 'hot')}`;
}
function nbDropLines(ids){
  state.nbMenu = null; nbHist('del');
  [...nb.ed.children].filter(e => ids.includes(e.dataset.id)).forEach(e => e.remove());
  nbAfter(); state.nbPick = null;
  showUndoToast(ids.length > 1 ? `${fd(ids.length)} خط حذف شد` : 'خط حذف شد', () => nbUndo());
}
function nbOverlays(){
  if(!state.ideas || vaultHides('ideas')) return '';
  let out = '';
  const m = state.nbMenu, s = state.nbSend;
  if(m && state.view === 'ideas' && nbCur()) out += isDesk()
    ? `<div class="nb-menu" id="nb-menu" role="menu">${nbMenuBody(m)}</div>`
    : renderDialog({ title:m.kind === 'send' ? 'فرستادن' : m.kind === 'style' ? 'شکل خط' : esc(nbName(nbCur())), onClose:'nbCloseMenu()', body:`<div style="margin:-12px -8px">${nbMenuBody(m)}</div>` });
  if(s) out += s.dest === 'tasks' ? nbTasksDialog(s) : s.dest === 'projects' ? nbItemsDialog(s) : nbMoveDialog(s);
  return out;
}
const nbChip = (label, on, fn, st = '') => `<button type="button" class="nb-chip ${on ? 'on' : ''}" style="${st}" onclick="${fn}">${label}</button>`;
const nbRowHead = r => `<div class="nb-row-t"><input id="nbs-${r.id}" value="${ea(r.title)}" dir="auto" aria-label="عنوان"><button type="button" class="nb-ib" aria-label="این خط نره" title="این خط نره" onclick="nbSendSet(s => { s.rows = s.rows.filter(r => r.id !== '${r.id}'); })">${fa('xmark')}</button></div>`;
const nbSubs = r => r.subs.length ? `<span class="nb-sub">${fd(r.subs.length)} ریزکار</span>` : '';
// «تسک» که از یه خط دفتر اومده: دکمهٔ برگشت به همون نوشته (taskEditorBody)
function nbSourceBtn(ref){
  const n = !vaultHides('ideas') && nbSourceOf(ref);
  return n ? `<button type="button" class="nb-from" onclick="state.taskEditor=null; nbOpenNote('${n.id}')">${fa('book-open')}<span dir="auto">${esc(nbName(n))}</span></button>` : '';
}
function nbTasksDialog(s){
  const today = dateKey(new Date()), tom = addDaysKey(today, 1);
  const days = (id, cur) => nbChip('امروز', cur === today, `nbRowDate(${id}, '${today}')`) + nbChip('فردا', cur === tom, `nbRowDate(${id}, '${tom}')`) + nbChip('بعداً', cur === '', `nbRowDate(${id}, '')`);
  const other = r => r.date && r.date !== today && r.date !== tom;
  return renderDialog({ title:`${fd(s.rows.length)} تسک تازه`, wide:true, onClose:'state.nbSend=null; render()', body:`
    ${s.rows.length > 1 ? `<div class="nb-all"><span>همه با هم:</span>${days('null', new Set(s.rows.map(r => r.date)).size === 1 ? s.rows[0].date : '-')}</div>` : ''}
    <div class="space-y-2">${s.rows.map(r => `
      <div class="nb-row">${nbRowHead(r)}
        <div class="nb-row-c">${days(`'${r.id}'`, r.cal ? '-' : r.date)}${nbChip(`${fa('calendar')} ${other(r) ? jDate(r.date) : 'روز دیگه'}`, other(r) || r.cal, `nbRowCal('${r.id}')`)}
          <button type="button" class="nb-chip ${r.priority ? PRIORITY_TEXT[r.priority] : ''}" onclick="nbRowPrio('${r.id}')">${fa('flag')} ${r.priority ? 'اولویت ' + PRIORITY_LABEL[r.priority] : 'اولویت'}</button>${nbSubs(r)}</div>
        ${r.cal ? `<div class="mt-2">${renderPickCalendar({ ...r.cal, date:r.date, prev:'nbCalPrev', next:'nbCalNext', pick:'nbCalPick', dots:k => state.tasks.some(t => t.date === k && !t.done) })}</div>` : ''}
      </div>`).join('')}</div>`,
    footer: dlgPrimary('بفرست به تسک‌ها', 'nbCreateTasks()') + dlgSecondary('انصراف', 'state.nbSend=null; render()') });
}
function nbItemsDialog(s){
  const kinds = (id, cur) => Object.entries(PROJECT_KINDS).map(([k, v]) => nbChip(`${fa(v.icon)} ${v.one}`, cur === k, `nbRowKind(${id ? `'${id}'` : 'null'}, '${k}')`)).join('');
  return renderDialog({ title:'فرستادن به پروژه‌ها', wide:true, onClose:'state.nbSend=null; render()', body:`
    ${field('کدوم پروژه', `<div class="nb-all">${sortedProjects().map(p => nbChip(`<span style="display:inline-block;width:8px;height:8px;border-radius:9px;background:${projectColor(p)};margin-inline-end:6px"></span>${esc(p.name)}`, s.project === p.id, `nbSendSet(s => { s.project = '${p.id}'; })`)).join('')}${nbChip(`${fa('plus')} پروژهٔ تازه`, s.project === 'new', `nbSendSet(s => { s.project = 'new'; }); focusEl('nbs-new')`)}</div>
      ${s.project === 'new' ? `<input id="nbs-new" value="${ea(s.newName)}" placeholder="اسم پروژه" dir="auto" class="${inputCls}">` : ''}`)}
    ${s.rows.length > 1 ? `<div class="nb-all"><span>همه با هم:</span>${kinds(null, s.rows.every(r => r.kind === s.rows[0].kind) ? s.rows[0].kind : '')}</div>` : ''}
    <div class="space-y-2">${s.rows.map(r => `<div class="nb-row">${nbRowHead(r)}<div class="nb-row-c">${kinds(r.id, r.kind)}${nbSubs(r)}</div></div>`).join('')}</div>`,
    footer: dlgPrimary('بفرست به پروژه‌ها', 'nbCreateItems()') + dlgSecondary('انصراف', 'state.nbSend=null; render()') });
}
function nbMoveDialog(s){
  return renderDialog({ title:'بره توی کدوم نوشته؟', onClose:'state.nbSend=null; render()', body:`<div style="margin:-12px -8px">
    <button type="button" class="nb-mi hot" onclick="nbMoveTo(null)">${fa('plus')}<span>نوشتهٔ تازه</span></button><div class="nb-ms"></div>
    ${nbSorted().filter(n => n.id !== s.noteId).map(n => `<button type="button" class="nb-mi" onclick="nbMoveTo('${n.id}')">${fa(n.inbox ? 'inbox' : 'file-lines')}<span dir="auto">${esc(nbName(n))}</span></button>`).join('')}</div>` });
}

/* ---------- کشیدن ---------- */
const nbSorted = () => [...state.ideas].sort((a, b) => !!b.inbox - !!a.inbox || !!b.pinned - !!a.pinned || b.updatedAt.localeCompare(a.updatedAt));
function nbListHtml(){
  const q = state.nbSearch.trim().toLowerCase(), wrap = isDesk() ? '' : 'nb-mcard';
  const list = nbSorted().filter(n => (!state.nbTags.length || n.tagIds.some(t => state.nbTags.includes(t))) && (!q || (n.title + ' ' + n.blocks.map(nbPlain).join(' ')).toLowerCase().includes(q)));
  if(!list.length) return emptyNote('نوشته‌ای پیدا نشد');
  return list.map(n => {
    const ls = Object.entries(n.links || {}).filter(([id]) => n.blocks.some(b => b.id === id)).map(([, r]) => nbLink(r)).filter(Boolean), done = ls.filter(l => l.done).length;
    const count = n.inbox ? n.blocks.filter(b => nbHas(b) && !b.done && !(nbLink((n.links || {})[b.id]) || {}).done).length : 0;
    return `<div class="${wrap}"><button type="button" class="nb-item ${n.inbox && isDesk() ? 'nb-inbox' : ''} ${isDesk() && n.id === state.nbOpen ? 'on' : ''}" onclick="nbOpenNote('${n.id}')">
      <b>${n.inbox ? fa('inbox') : n.pinned ? fa('thumbtack') : ''}<span dir="auto">${esc(nbName(n))}</span></b>
      <p dir="auto">${esc(nbSnippet(n)) || '&nbsp;'}</p>
      <small>${n.inbox ? `<em>${fd(count)} خط</em>` : `<em>${nbWhen(n.updatedAt)}</em>`}${ls.length ? `<em>${fa('paper-plane')} ${fd(done)} از ${fd(ls.length)} انجام شد</em>` : ''}<em>${n.tagIds.map(id => { const t = tagById(id); return t ? `<u style="background:${ea(t.color)}" title="${ea(t.name)}"></u>` : ''; }).join('')}</em></small>
    </button></div>`;
  }).join('');
}
function nbFilterChips(){
  const used = new Set(state.ideas.flatMap(n => n.tagIds)), tags = state.tags.filter(t => used.has(t.id));
  return tags.length ? `<div class="nb-chips" aria-label="فیلتر تگ">${nbChip('همه', !state.nbTags.length, 'state.nbTags=[]; render()')}${tags.map(t => nbChip(esc(t.name), state.nbTags.includes(t.id), `state.nbTags = state.nbTags.includes('${t.id}') ? [] : ['${t.id}']; render()`)).join('')}</div>` : '';
}
function nbCapBox(){
  return `<div class="nb-cap border">
    <textarea id="new-idea-body" data-preserve dir="auto" rows="${isDesk() ? 2 : 3}" oninput="state.nbCap=this.value" onkeydown="if(isDesk() && event.key==='Enter' && !event.shiftKey){ event.preventDefault(); nbCapture(); }" placeholder="هرچی توی ذهنته…">${esc(state.nbCap)}</textarea>
    ${state.nbCapImgs.length ? `<div class="nb-thumbs">${state.nbCapImgs.map((src, i) => `<button type="button" aria-label="حذف عکس" onclick="state.nbCapImgs.splice(${i},1); render()"><img src="${src}" alt=""></button>`).join('')}</div>` : ''}
    <div class="nb-cap-row"><div style="display:flex">
      ${voiceMic('idea', 'nb-ib')}
      <label class="nb-ib" aria-label="عکس" title="عکس">${fa('image')}<input type="file" accept="image/*" multiple hidden onchange="nbCapImages(this)"></label></div>
      <button type="button" class="nb-go" onclick="nbCapture()">ثبت</button></div></div>`;
}
const nbSearchBox = () => `<div class="nb-search">${fa('magnifying-glass')}<input id="nb-search" value="${ea(state.nbSearch)}" placeholder="جست‌وجو توی نوشته‌ها" oninput="state.nbSearch=this.value; document.getElementById('nb-list').innerHTML=nbListHtml()"></div>`;
const nbBtn = (ic, label, fn, attr = '') => `<button type="button" class="nb-ib" title="${label}" aria-label="${label}" onmousedown="event.preventDefault()" onclick="${fn}" ${attr}>${fa(ic)}</button>`;
const nbImgBtn = () => `<label class="nb-ib" title="عکس" aria-label="عکس">${fa('image')}<input type="file" accept="image/*" multiple hidden onchange="nbAddImages([...this.files]); this.value=''"></label>`;
function nbPaper(n){
  return `<div class="nb-scroll custom-scrollbar" id="nb-scroll"><div class="nb-paper" id="nb-paper" onclick="nbPaperClick(event)">
    ${n.inbox ? `<h2 class="nb-title">${nbName(n)}</h2>` : `<textarea id="nb-title" class="nb-title" rows="1" dir="auto" data-preserve placeholder="عنوان" oninput="nbTitleInput(this)" onkeydown="nbTitleKey(event)">${esc(n.title)}</textarea>`}
    <div class="nb-meta">${n.inbox ? '<span>هرچی سریع ثبت کنی میاد اینجا، تازه‌ها بالا.</span>' : `
      <span>${jDate(dateKey(new Date(n.createdAt)), true)}</span>
      ${state.nbTagEdit ? '' : n.tagIds.map(id => { const t = tagById(id); return t ? `<button type="button" class="nb-chip" style="${tagTint(t.color)}" onclick="state.nbTagEdit=true; render()">${esc(t.name)}</button>` : ''; }).join('')}
      ${state.nbTagEdit ? '' : `<button type="button" class="nb-chip" onclick="state.nbTagEdit=true; render()">${fa('tag')} تگ</button>`}
      ${state.nbTagEdit ? `<div class="nb-tags"><div class="nb-tags-l">${state.tags.map(t => { const on = n.tagIds.includes(t.id); return `<button type="button" class="nb-chip" aria-pressed="${on}" ${on ? `style="${tagTint(t.color)}"` : ''} onclick="nbToggleTag('${t.id}')">${esc(t.name)}</button>`; }).join('')}</div><button type="button" class="nb-tags-ok" onclick="state.nbTagEdit=false; render()">تموم</button></div>` : ''}`}</div>
    <div id="nb-slot"></div>
    <div class="nb-hand" id="nb-hand"><button type="button" class="g" data-nbmenu title="بکش تا جابه‌جا بشه" aria-label="جابه‌جا کردن خط" onpointerdown="nbGrab(event)">${fa('grip-vertical')}</button><button type="button" data-nbmenu title="فرستادن" aria-label="فرستادن این خط" onmousedown="event.preventDefault()" onclick="nbAskSend(nb.hover, this)">${fa('paper-plane')}</button></div>
    <div class="nb-drop" id="nb-drop"></div>
  </div></div>`;
}
function nbPickBar(){
  const seen = nbCur().blocks.filter(b => state.nbPick.includes(b.id) && (nbPlain(b) || b.t === 'img')).length;
  const k = nbRows(state.nbPick).length, ids = JSON.stringify(state.nbPick).replace(/"/g, "'"), off = k ? '' : 'disabled';
  return `<div class="nb-pickbar"><button type="button" class="nb-ib" onclick="nbPickEnd()" aria-label="تموم" title="تموم">${fa('xmark')}</button><span>${seen ? `${fd(seen)} خط` : 'روی خط‌ها بزن'}</span>
    <button type="button" class="nb-go" ${off} onclick="nbSendTo('tasks', ${ids})">${fa('list-check')} تسک‌ها</button>
    <button type="button" class="nb-go" ${off} onclick="nbSendTo('projects', ${ids})">${fa('folder-open')} پروژه‌ها</button>
    <button type="button" class="nb-go" ${state.nbPick.length ? '' : 'disabled'} onclick="state.nbSend={dest:'note',rows:[1],ids:${ids},noteId:state.nbOpen}; render()">${fa('file-lines')} نوشته</button>
    <button type="button" class="nb-ib nb-del" ${seen ? '' : 'disabled'} onclick="nbDropLines(${ids})" aria-label="حذف خط‌ها" title="حذف خط‌ها">${fa('trash')}</button>
  </div>`;
}
function renderDaftarDesktop(){
  if(vaultHides('ideas')) return deskMain({ header:deskHeader({ icon:'book-open', title:'دفتر' }), body:`<div class="pt-8">${vaultLockCard('دفتر')}</div>` });
  if(!nbCur()) state.nbOpen = (nbSorted().find(n => !n.inbox) || nbInbox() || {}).id || null;
  const n = nbCur();
  return `<main class="flex-1 flex flex-col h-full overflow-hidden bg-slate-900/30">
    ${deskHeader({ icon:'book-open', title:'دفتر', right:`<span class="nb-saved">${nbSavedText()}</span><button type="button" class="nb-go" style="height:40px" onclick="nbNew()">${fa('plus')} نوشتهٔ تازه</button>` })}
    <div class="nb-wrap">
      ${state.nbSideHidden ? '' : `<div class="nb-side"><div class="nb-side-top">${nbCapBox()}${nbSearchBox()}${nbFilterChips()}</div><div class="nb-list custom-scrollbar" id="nb-list" data-scroll="nb-list">${nbListHtml()}</div></div>`}
      ${n ? `<div class="nb-main">
        <div class="nb-bar">
          ${nbBtn('table-columns', state.nbSideHidden ? 'نشون دادن فهرست' : 'بستن فهرست', 'state.nbSideHidden=!state.nbSideHidden; render()')}<span class="sep"></span>
          ${nbBtn('rotate-left', 'واگرد', 'nbUndo()', 'data-nbu="undo"')}${nbBtn('rotate-right', 'دوباره', 'nbRedo()', 'data-nbu="redo"')}<span class="sep"></span>
          <button type="button" class="nb-style" data-nbmenu onmousedown="event.preventDefault()" onclick="state.nbMenu ? nbCloseMenu() : nbMenuOpen('style', this)"><span id="nb-style">متن</span>${fa('chevron-down', 'text-[9px]')}</button><span class="sep"></span>
          ${nbBtn('bold', 'پررنگ', "nbInline('b')", 'data-nbi="b"')}${nbBtn('underline', 'زیرخط', "nbInline('u')", 'data-nbi="u"')}${nbBtn('highlighter', 'هایلایت', "nbInline('mark')", 'data-nbi="mark"')}<span class="sep"></span>
          ${nbBtn('square-check', 'تیک‌دار', "nbFmt('todo')", 'data-nbt="todo"')}${nbBtn('list-ul', 'نقطه‌دار', "nbFmt('ul')", 'data-nbt="ul"')}${nbBtn('list-ol', 'شماره‌دار', "nbFmt('ol')", 'data-nbt="ol"')}<span class="nb-opt">${nbBtn('outdent', 'ببر زیر خط بالایی', 'nbIndent(1)')}${nbBtn('indent', 'برگردون بیرون', 'nbIndent(-1)')}</span><span class="sep"></span>
          ${nbImgBtn()}${voiceMic('note', 'nb-ib')}<span style="flex:1"></span>
          <button type="button" class="nb-go" data-nbmenu onmousedown="event.preventDefault()" onclick="nbAskSend(null, this)">${fa('paper-plane')} بفرست</button>
          ${nbBtn('ellipsis-vertical', 'بیشتر', "state.nbMenu ? nbCloseMenu() : nbMenuOpen('note', this)", 'data-nbmenu')}
        </div>
        ${nbPaper(n)}${state.nbPick ? nbPickBar() : ''}
      </div>` : ''}
    </div></main>`;
}
function renderDaftarMobile(){
  if(vaultHides('ideas')) return `${mobHeader(mobTitle('دفتر'))}<div class="p-4">${vaultLockCard('دفتر')}</div>`;
  const n = nbCur();
  return `${mobHeader(mobTitle('دفتر'), mobIconBtn('plus', 'nbNew()', 'نوشتهٔ تازه', 'primary'))}
    <main class="safe-area-bottom p-4 nb-m">${renderStatusBars()}${nbCapBox()}${nbSearchBox()}${nbFilterChips()}<div id="nb-list">${nbListHtml()}</div></main>
    ${n ? `<div class="modal-overlay nb-phone" role="dialog" aria-label="${ea(nbName(n))}">
      <div class="nb-ph"><button type="button" class="nb-ib" aria-label="بازگشت" onclick="nbClose()">${fa('arrow-right')}</button><span class="nb-saved">${nbSavedText()}</span>
        ${nbBtn('rotate-left', 'واگرد', 'nbUndo()', 'data-nbu="undo"')}${nbBtn('rotate-right', 'دوباره', 'nbRedo()', 'data-nbu="redo"')}${nbBtn('ellipsis-vertical', 'بیشتر', "nbMenuOpen('note', this)", 'data-nbmenu')}</div>
      ${nbPaper(n)}
      ${state.nbPick ? nbPickBar() : `<div class="nb-tools"><button type="button" class="nb-go" onmousedown="event.preventDefault()" onclick="nbAskSend(null, this)">${fa('paper-plane')} بفرست</button><div class="run">
        ${voiceMic('note', 'nb-ib')}${nbBtn('square-check', 'تیک‌دار', "nbFmt('todo')", 'data-nbt="todo"')}${nbBtn('list-ul', 'نقطه‌دار', "nbFmt('ul')", 'data-nbt="ul"')}${nbBtn('list-ol', 'شماره‌دار', "nbFmt('ol')", 'data-nbt="ol"')}${nbBtn('heading', 'شکل خط', "nbMenuOpen('style', this)")}${nbBtn('bold', 'پررنگ', "nbInline('b')", 'data-nbi="b"')}${nbBtn('highlighter', 'هایلایت', "nbInline('mark')", 'data-nbi="mark"')}${nbBtn('arrow-up', 'ببر بالا', 'nbMove(-1)')}${nbBtn('arrow-down', 'ببر پایین', 'nbMove(1)')}${nbBtn('outdent', 'ببر زیر خط بالایی', 'nbIndent(1)')}${nbBtn('indent', 'برگردون بیرون', 'nbIndent(-1)')}${nbImgBtn()}</div></div>`}
    </div>` : ''}`;
}

/* ---------- ویرایشگر از کشیدنِ صفحه جون سالم به در می‌بره ----------
   render() replaces the whole page. nb.ed is the same element every time: what was selected in it is written down
   before (taking it off the page moves every range out of it) and put back once it sits in the new slot. */
function nbBeforeRender(){
  const ed = nb.ed;
  if(!ed || !ed.isConnected) return null;
  const sc = document.getElementById('nb-scroll'), s = getSelection(), r = nbRange();
  const on = document.activeElement === ed && s.rangeCount && ed.contains(s.anchorNode);
  return { id:nb.noteId, top:sc ? sc.scrollTop : 0, sel:on ? [s.anchorNode, s.anchorOffset, s.focusNode, s.focusOffset] : null, range:r ? [r.startContainer, r.startOffset, r.endContainer, r.endOffset] : null };
}
function nbAfterRender(was){
  const slot = document.getElementById('nb-slot'), n = nbCur();
  if(!slot || !n) return;
  const same = nb.noteId === n.id;
  if(!same) nbLoad(n);
  slot.replaceWith(nb.ed);
  if(same){
    nbDress();
    if(was && was.range && was.id === n.id){ const r = document.createRange(); try{ r.setStart(was.range[0], was.range[1]); r.setEnd(was.range[2], was.range[3]); nb.range = r; }catch(_e){} }
  }
  const sc = document.getElementById('nb-scroll');
  if(nb.scrollTo != null) sc.scrollTop = nb.scrollTo; else if(was) sc.scrollTop = was.top;
  nb.scrollTo = null;
  if(was && was.sel && same && !state.nbPick && !state.taskEditor && !state.nbSend){ nb.ed.focus({ preventScroll:true }); try{ getSelection().setBaseAndExtent(...was.sel); }catch(_e){} }
  const t = document.getElementById('nb-title'); if(t && t.tagName === 'TEXTAREA'){ t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }
  nbPlaceMenu(); nbPaintBar();
}

/* ---------- دستگیرهٔ کنار خط (کامپیوتر) ---------- */
document.addEventListener('mousemove', e => {
  const hand = document.getElementById('nb-hand');
  if(!hand || !isDesk() || nb.drag || state.nbPick || !nb.ed || !nb.ed.isConnected) return;
  const paper = e.target.closest && e.target.closest('#nb-paper');
  if(!paper){ if(!state.nbMenu) hand.classList.remove('show'); return; }
  if(e.target.closest('#nb-hand')) return;
  const el = [...nb.ed.children].find(b => { const r = b.getBoundingClientRect(); return e.clientY >= r.top && e.clientY <= r.bottom; });
  if(!el || (!nbSolid(el) && !el.textContent.trim())) return hand.classList.remove('show');
  nb.hover = el;
  const z = paper.currentCSSZoom || 1, r = el.getBoundingClientRect(), big = { h1:6, h2:3 }[el.dataset.t] || 2;
  hand.style.top = (r.top - paper.getBoundingClientRect().top) / z + big + 'px';
  hand.classList.add('show');
});
function nbGrab(e){
  if(e.button) return;
  e.preventDefault();
  const btn = e.currentTarget, el = nb.hover, paper = document.getElementById('nb-paper'), drop = document.getElementById('nb-drop'), y0 = e.clientY, z = paper.currentCSSZoom || 1;
  const sel = nbSelected(), els = sel.length > 1 && sel.includes(el) ? sel : nbFamily(el);
  let to = null, moved = false;
  btn.setPointerCapture(e.pointerId);
  const move = ev => {
    if(!moved && Math.abs(ev.clientY - y0) < 5) return;
    moved = true; nb.drag = true;
    els.forEach(x => x.classList.add('nb-dragging'));
    const sc = document.getElementById('nb-scroll'), b = sc.getBoundingClientRect();
    if(ev.clientY < b.top + 40) sc.scrollTop -= 12; else if(ev.clientY > b.bottom - 40) sc.scrollTop += 12;
    const rest = [...nb.ed.children].filter(x => !els.includes(x));
    to = rest.find(x => { const r = x.getBoundingClientRect(); return ev.clientY < r.top + r.height / 2; }) || null;
    const last = rest[rest.length - 1], y = to ? to.getBoundingClientRect().top : last ? last.getBoundingClientRect().bottom : 0;
    drop.style.display = 'block'; drop.style.top = (y - paper.getBoundingClientRect().top) / z - 2 + 'px';
  };
  const up = ev => {
    btn.removeEventListener('pointermove', move); btn.removeEventListener('pointerup', up); btn.removeEventListener('pointercancel', up);
    nb.drag = false; drop.style.display = 'none'; els.forEach(x => x.classList.remove('nb-dragging'));
    if(ev.type === 'pointercancel') return;
    if(!moved) return nbAskSend(el, btn);
    nbHist('move');
    if(to) to.before(...els); else nb.ed.append(...els);
    document.getElementById('nb-hand').classList.remove('show');
    nbAfter();
  };
  btn.addEventListener('pointermove', move); btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', up);
}

function nbPlaceMenu(){
  const el = document.getElementById('nb-menu'), m = state.nbMenu;
  if(!el || !m || !m.at) return;
  const z = el.currentCSSZoom || 1, w = el.offsetWidth * z, h = el.offsetHeight * z, a = m.at;
  const wide = a.right - a.left > 320;
  const left = Math.max(12, Math.min(innerWidth - w - 12, a.right - w - (wide ? 30 : 0)));
  const top = a.bottom + 6 + h > innerHeight - 12 ? Math.max(12, a.top - h - 6) : a.bottom + 6;
  el.style.left = left / z + 'px'; el.style.top = top / z + 'px';
}
// کیبورد گوشی که باز می‌شه، نوار ابزار بالاش می‌مونه
if(window.visualViewport){
  const fit = () => document.documentElement.style.setProperty('--nb-vh', visualViewport.height + 'px');
  visualViewport.addEventListener('resize', fit); fit();
}

