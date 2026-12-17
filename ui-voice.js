/* ---------- گفتن به‌جای نوشتن ----------
   A microphone by a text field: tap, speak, tap again. The recording goes to
   supabase/functions/transcribe (Google's gemini-transcribe-1 — better at
   Persian than the phone's own recognizer) and the text lands in the field,
   after whatever is already there. Nothing is saved by itself: the field's own
   button still saves. The fields:
     quick  «افزودن تسک سریع» on امروز (phone and desktop)
     task   «عنوان تسک» in «تسک جدید» — a new, still empty task is read like
            the TV reads speech (tvParseSpoken): «فردا ساعت ۵ دندون‌پزشکی» =
            tomorrow, a reminder at 17:00
     idea   the new-idea box on ایده‌ها
   The phone widget's microphone opens the site at ?view=voice-task (or tells
   the page that is already open, ui-lock.js): a new task with the microphone
   already on. The TV app records by itself (ui-tv.js tvVoiceStart). */

const VOICE_MAX_MS = 60_000;       // a task or an idea, not a dictation
const VOICE_MIN_MS = 700;          // a tap and a tap back: nothing was said
let voiceRec = null;               // { field, recorder, stream, chunks, mime, startedAt, timer, dropped }
// state.voice = { field, phase:'rec'|'wait' } — drives the buttons; one microphone at a time

function voiceCan(){
  return !IN_TV_APP && !IN_WIDGET_APP && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
}

/* The button. box = its size and shape, to sit with the field it serves. */
function voiceMic(field, box){
  if(!voiceCan()) return '';
  const phase = state.voice && state.voice.field === field ? state.voice.phase : null;
  const icon = phase === 'rec' ? fa('stop', 'animate-pulse') : phase === 'wait' ? fa('circle-notch', 'fa-spin') : fa('microphone');
  const tone = phase === 'rec' ? 'text-rose-400 bg-rose-500/10' : 'text-slate-500 hover:text-white';
  const label = phase === 'rec' ? 'تموم شد' : phase === 'wait' ? 'در حال نوشتن' : 'گفتن';
  return `<button type="button" onclick="voiceToggle('${field}')" ${phase === 'wait' ? 'disabled' : ''} aria-label="${label}" title="${label}" class="${box} ${tone} flex items-center justify-center shrink-0 transition-colors">${icon}</button>`;
}

const VOICE_FIELD_ID = { quick:'today-quick-add', task:'editor-title', idea:'new-idea-body' };
// by state, not by the DOM: the widget's microphone starts listening before the first load has drawn anything
const VOICE_FIELD_OPEN = { quick:() => state.view === 'today', task:() => !!state.taskEditor, idea:() => state.view === 'ideas' };

async function voiceToggle(field){
  if(state.voice && state.voice.phase === 'wait') return;
  if(voiceRec){
    const same = voiceRec.field === field;
    voiceStop();
    if(same) return;
  }
  if(!navigator.onLine){ showSaveError('برای گفتن اینترنت لازمه'); return; }
  let stream;
  try{
    stream = await navigator.mediaDevices.getUserMedia({ audio:{ echoCancellation:true, noiseSuppression:true } });
  }catch(e){
    showSaveError(e && e.name === 'NotAllowedError'
      ? 'اجازهٔ میکروفون بسته‌ست؛ از قفل کنار آدرس سایت (یا تنظیمات Chrome) بازش کن'
      : 'میکروفون باز نشد');
    return;
  }
  const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].find(t => MediaRecorder.isTypeSupported(t)) || '';
  let recorder;
  try{ recorder = new MediaRecorder(stream, mime ? { mimeType:mime, audioBitsPerSecond:32000 } : undefined); }
  catch(_e){ stream.getTracks().forEach(t => t.stop()); showSaveError('میکروفون باز نشد'); return; }
  const r = { field, recorder, stream, chunks:[], mime: recorder.mimeType || mime, startedAt:Date.now(), dropped:false };
  recorder.ondataavailable = e => { if(e.data && e.data.size) r.chunks.push(e.data); };
  recorder.onstop = () => voiceSend(r);
  r.timer = setTimeout(() => { if(voiceRec === r) voiceStop(); }, VOICE_MAX_MS);
  // the field went away (editor closed, another page): so does the recording
  r.watch = setInterval(() => { if(voiceRec === r && !VOICE_FIELD_OPEN[field]()) voiceStop(true); }, 1000);
  voiceRec = r;
  recorder.start();
  // the keyboard goes away while speaking — and a typed-in field no longer holds the repaint back (preservedFieldFocused)
  if(document.activeElement && document.activeElement.blur) document.activeElement.blur();
  state.voice = { field, phase:'rec' };
  render();
}

/* drop = the recording goes nowhere (the field went away, the app went to the background) */
function voiceStop(drop){
  const r = voiceRec;
  if(!r) return;
  voiceRec = null;
  clearTimeout(r.timer);
  clearInterval(r.watch);
  r.dropped = !!drop;
  try{ r.recorder.state !== 'inactive' ? r.recorder.stop() : voiceSend(r); }catch(_e){ voiceSend(r); }
  r.stream.getTracks().forEach(t => t.stop());
}

async function voiceSend(r){
  if(r.sent) return;
  r.sent = true;
  const blob = new Blob(r.chunks, { type:(r.mime || 'audio/webm').split(';')[0] });
  if(r.dropped || Date.now() - r.startedAt < VOICE_MIN_MS || blob.size < 800){
    if(state.voice && state.voice.field === r.field){ state.voice = null; render(); }
    if(!r.dropped) showInfoToast('چیزی نشنیدم — میکروفون رو بزن، بگو، بعد دوباره بزن', { icon:'microphone-slash', tone:'muted' });
    return;
  }
  state.voice = { field:r.field, phase:'wait' };
  render();
  let audio = '';
  try{
    audio = await new Promise((ok, fail) => {
      const fr = new FileReader();
      fr.onload = () => ok(String(fr.result).split(',')[1] || '');
      fr.onerror = () => fail(fr.error);
      fr.readAsDataURL(blob);
    });
  }catch(_e){}
  const { text, error } = audio ? await voiceTranscribe(audio, blob.type) : { text:'', error:'' };
  if(!state.voice || state.voice.field !== r.field) return; // another microphone took over meanwhile
  state.voice = null;
  if(error){ showSaveError(error); return; }
  if(!text){ showInfoToast('چیزی نشنیدم — یه بار دیگه بگو', { icon:'microphone-slash', tone:'muted' }); return; }
  voiceInsert(r, text);
}

/* base64 audio → { text } or { error } (Persian, for the user). The TV's microphone sends its WAV here too. */
async function voiceTranscribe(audio, mime){
  try{
    const { data:{ session } } = await sb.auth.getSession();
    const res = await fetch(`${SUPABASE_URL}/functions/v1/transcribe`, {
      method:'POST',
      headers:{ 'Content-Type':'application/json', 'Authorization':`Bearer ${session?.access_token}` },
      body: JSON.stringify({ audio, mime }),
    });
    const data = await res.json().catch(() => ({}));
    if(!res.ok) return { text:'', error: data.error || 'گوگل الان جواب نداد؛ چند لحظه دیگه دوباره بگو' };
    return { text:String(data.text || '').trim(), error:'' };
  }catch(e){
    console.error('transcribe failed', e);
    return { text:'', error:'صدا نرسید؛ اینترنت رو چک کن و دوباره بگو' };
  }
}

const voiceJoin = (was, text) => (String(was || '').trim() ? String(was).trim() + ' ' : '') + text;

function voiceInsert(r, text){
  const id = VOICE_FIELD_ID[r.field];
  if(r.field === 'quick'){
    const box = document.getElementById(id);
    state.quickAddTitle = voiceJoin(box ? box.value : state.quickAddTitle, text);
  } else if(r.field === 'idea'){
    const box = document.getElementById(id);
    state.newIdeaBody = voiceJoin(box ? box.value : state.newIdeaBody, text);
  } else if(r.field === 'task'){
    const ed = state.taskEditor;
    if(!ed) return render(); // closed while Google was listening
    const d = ed.draft;
    const box = document.getElementById(id);
    if(box) d.title = box.value;
    if(ed.mode === 'create' && !d.title.trim()) voiceIntoNewTask(d, text);
    else d.title = voiceJoin(d.title, text);
  }
  render();
  const el = document.getElementById(id);
  if(el){
    el.value = r.field === 'quick' ? state.quickAddTitle : r.field === 'idea' ? state.newIdeaBody : state.taskEditor.draft.title;
    el.focus();
    try{ el.setSelectionRange(el.value.length, el.value.length); }catch(_e){}
  }
}

/* A new task said in one go: the day and the hour go to their own fields,
   the rest is the title — the same reading as the TV and the widget's typing. */
function voiceIntoNewTask(d, text){
  const p = tvParseSpoken(text, new Date());
  d.title = p.title;
  if(p.dayGiven || p.minutes != null) d.date = p.date;
  if(p.minutes != null && !p.past){
    d.reminderEnabled = true;
    d.reminderKind = 'once';
    d.reminderDate = p.date;
    d.reminderTime = String(Math.floor(p.minutes / 60)).padStart(2, '0') + ':' + String(p.minutes % 60).padStart(2, '0');
  }
}

/* The phone widget's microphone (android/…/widget): a new task, listening straight away. */
function voiceTaskByVoice(){
  if(!voiceCan()) return;
  if(voiceRec) voiceStop(true);
  openTaskEditorNew();
  // the widget's tap can reach the page a moment before it is on screen
  if(!document.hidden) return voiceToggle('task');
  const shown = () => {
    if(document.hidden) return;
    document.removeEventListener('visibilitychange', shown);
    if(state.taskEditor && !voiceRec) voiceToggle('task');
  };
  document.addEventListener('visibilitychange', shown);
}

// switching away mid-sentence: that recording isn't meant for anything any more
document.addEventListener('visibilitychange', () => { if(document.hidden && voiceRec) voiceStop(true); });
