/* ---------- گفتن به‌جای نوشتن ----------
   A microphone by a text field: tap, speak, tap again. The recording (16 kHz
   mono WAV, made here from the microphone's samples) goes to
   supabase/functions/transcribe (a Google Gemini model through OpenRouter,
   paid, on servers that don't train on it — better at Persian than the
   phone's own recognizer) and the text lands in the field,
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
const VOICE_RATE = 16_000;         // what speech needs; a minute is ~1.9 MB of WAV
const VOICE_SILENT = 0.004;        // loudest sample below this: only the room, nothing to send (and pay for)
let voiceRec = null;               // { field, stream, ctx, src, node, pcm, rate, startedAt, timer, watch }
// state.voice = { field, phase:'rec'|'wait' } — drives the buttons; one microphone at a time

function voiceCan(){
  return !IN_TV_APP && !IN_WIDGET_APP && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && (window.AudioContext || window.webkitAudioContext));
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
  // the raw samples, not MediaRecorder: its webm isn't a format every Google endpoint takes, WAV is
  const Ctx = window.AudioContext || window.webkitAudioContext;
  let r;
  try{
    let ctx;
    try{ ctx = new Ctx({ sampleRate:VOICE_RATE }); }catch(_e){ ctx = new Ctx(); } // else resampled in voiceWav
    const src = ctx.createMediaStreamSource(stream);
    const node = ctx.createScriptProcessor(4096, 1, 1);
    const mute = ctx.createGain();
    mute.gain.value = 0; // the processor only runs while connected to the speakers: connected through silence
    r = { field, stream, ctx, src, node, pcm:[], rate:ctx.sampleRate, startedAt:Date.now(), dropped:false };
    node.onaudioprocess = e => { if(voiceRec === r) r.pcm.push(new Float32Array(e.inputBuffer.getChannelData(0))); };
    src.connect(node); node.connect(mute); mute.connect(ctx.destination);
    if(ctx.state === 'suspended') await ctx.resume();
  }catch(_e){
    stream.getTracks().forEach(t => t.stop());
    if(r) r.ctx.close().catch(() => {});
    showSaveError('میکروفون باز نشد');
    return;
  }
  r.timer = setTimeout(() => { if(voiceRec === r) voiceStop(); }, VOICE_MAX_MS);
  // the field went away (editor closed, another page): so does the recording
  r.watch = setInterval(() => { if(voiceRec === r && !VOICE_FIELD_OPEN[field]()) voiceStop(true); }, 1000);
  voiceRec = r;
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
  try{ r.src.disconnect(); r.node.disconnect(); }catch(_e){}
  r.ctx.close().catch(() => {});
  r.stream.getTracks().forEach(t => t.stop());
  voiceSend(r);
}

/* The samples as 16-bit mono WAV at VOICE_RATE (averaged down from the
   microphone's own rate when the browser wouldn't record at 16 kHz). */
function voiceWav(chunks, rate){
  const len = chunks.reduce((n, c) => n + c.length, 0);
  const all = new Float32Array(len);
  let at = 0;
  for(const c of chunks){ all.set(c, at); at += c.length; }
  const outRate = Math.min(rate, VOICE_RATE), step = rate / outRate, n = Math.floor(len / step);
  const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const str = (o, s) => { for(let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, outRate, true); v.setUint32(28, outRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, n * 2, true);
  let peak = 0;
  for(let i = 0; i < n; i++){
    const a = Math.floor(i * step), b = Math.max(a + 1, Math.floor((i + 1) * step));
    let s = 0;
    for(let j = a; j < b; j++) s += all[j];
    const x = Math.max(-1, Math.min(1, s / (b - a)));
    peak = Math.max(peak, Math.abs(x));
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return { bytes:new Uint8Array(buf), peak, ms:n / outRate * 1000 };
}
function voiceBase64(bytes){
  let s = '';
  for(let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function voiceSend(r){
  if(r.sent) return;
  r.sent = true;
  const wav = r.dropped ? null : voiceWav(r.pcm, r.rate);
  r.pcm = [];
  if(!wav || wav.ms < VOICE_MIN_MS || wav.peak < VOICE_SILENT){
    if(state.voice && state.voice.field === r.field){ state.voice = null; render(); }
    if(!r.dropped) showInfoToast('چیزی نشنیدم — میکروفون رو بزن، بگو، بعد دوباره بزن', { icon:'microphone-slash', tone:'muted' });
    return;
  }
  state.voice = { field:r.field, phase:'wait' };
  render();
  const { text, error } = await voiceTranscribe(voiceBase64(wav.bytes), 'audio/wav');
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
    if(!res.ok) return { text:'', error: data.error || 'سرور تبدیل صدا الان جواب نداد؛ چند لحظه دیگه دوباره بگو' };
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
    if(!ed) return render(); // closed while the text was on its way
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
