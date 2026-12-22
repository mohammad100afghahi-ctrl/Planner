/* ---------- گفتن به‌جای نوشتن ----------
   A microphone by a text field: tap, speak, tap again. The whole recording
   (16 kHz mono WAV, made here from the microphone's samples) goes once to
   supabase/functions/transcribe (a Google Gemini model through OpenRouter,
   paid, on servers that don't train on it) and the text lands in the field,
   after whatever is already there.
   All in one go, on purpose: the model hears the whole sentence, so it reads
   it better. Sending it phrase by phrase while still talking (2026-12-18,
   with quick guesses in between) cut speech into 1–3 s pieces read without
   the words around them, and the user found it heard them worse — it went.
   Nothing is saved by itself, except that the field's own button («ثبت»,
   «افزودن تسک», the quick add) tapped while the microphone is on stops it,
   waits for the text and then saves (voiceThenSave). The fields:
     quick  «افزودن تسک سریع» on امروز (phone and desktop)
     task   «عنوان تسک» in «تسک جدید» — a new, still empty task is read like
            the TV reads speech (tvParseSpoken): «فردا ساعت ۵ دندون‌پزشکی» =
            tomorrow, a reminder at 17:00
     idea   the quick box of دفتر («هرچی توی ذهنته…»)
     note   the open note of دفتر: the words go where the caret was (ui-notes.js nbSpoken)
     project the writing box on پروژه‌ها (ui-projects.js)
   The phone widget's microphone opens the site at ?view=voice-task (or tells
   the page that is already open, ui-lock.js): a new task with the microphone
   already on. The TV app records by itself (ui-tv.js tvVoiceStart).
   How it looks (ui.css «گفتن»): the button pulses while the microphone opens
   (start talking when its bars move), the bars follow the voice, an arc runs
   round it while the text is being written, the field's box glows. */

const VOICE_MAX_MS = 60_000;       // an idea told in one go, not a lecture (~1.9 MB of WAV, one request; then it stops and writes)
const VOICE_MIN_MS = 700;          // a tap and a tap back: nothing was said
const VOICE_RATE = 16_000;         // what speech needs; a minute is ~1.9 MB of WAV
const VOICE_SILENT = 0.004;        // loudest sample below this: only the room, nothing to send (and pay for)
let voiceRec = null;               // the recording in progress (see voiceToggle)
let voiceWaiting = null;           // a recording that is off, its text on the way
// state.voice = { field, phase:'open'|'rec'|'wait' } — drives the buttons; one microphone at a time.
// 'open': tapped, the microphone isn't on yet. 'wait': it is off and the text is being written.

function voiceCan(){
  return !IN_TV_APP && !IN_WIDGET_APP && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && (window.AudioContext || window.webkitAudioContext));
}

/* The button. box = its size and shape, to sit with the field it serves. */
function voiceMic(field, box){
  if(!voiceCan()) return '';
  const phase = state.voice && state.voice.field === field ? state.voice.phase : null;
  const live = phase === 'rec' || phase === 'wait';
  const inner = live ? '<span class="voice-bars" aria-hidden="true"><i></i><i></i><i></i><i></i></span>' : fa('microphone');
  const tone = phase === 'open' ? 'voice-rec voice-opening' : live ? `voice-rec${phase === 'wait' ? ' voice-writing' : ''}` : 'text-slate-500 hover:text-white';
  const label = phase === 'open' ? 'میکروفون داره روشن می‌شه' : phase === 'rec' ? 'تموم شد' : phase === 'wait' ? 'در حال نوشتن' : 'گفتن';
  return `<button type="button" data-voice="${field}" onclick="voiceToggle('${field}')" ${phase === 'wait' || phase === 'open' ? 'disabled' : ''} aria-label="${label}" title="${label}" class="${box} ${tone} flex items-center justify-center shrink-0 transition-colors">${inner}</button>`;
}

const VOICE_FIELD_ID = { quick:'today-quick-add', task:'editor-title', idea:'new-idea-body', note:'nb-ed', project:'project-quick-body' };
// by state, not by the DOM: the widget's microphone starts listening before the first load has drawn anything
const VOICE_FIELD_OPEN = { quick:() => state.view === 'today', task:() => !!state.taskEditor, idea:() => state.view === 'ideas', note:() => state.view === 'ideas' && !!nbCur(), project:() => state.view === 'projects' && !!currentProject() && (isDesk() || state.projectStage === 'new') };

async function voiceToggle(field){
  if(state.voice && (state.voice.phase === 'wait' || state.voice.phase === 'open')) return;
  if(voiceRec){
    const same = voiceRec.field === field;
    voiceStop();
    if(same) return;
  }
  if(!navigator.onLine){ showSaveError('برای گفتن اینترنت لازمه'); return; }
  // the button answers the tap at once; the microphone itself takes a moment (its bars move once it hears)
  // — and the keyboard goes away, so a typed-in field no longer holds the repaint back (preservedFieldFocused)
  if(document.activeElement && document.activeElement.blur) document.activeElement.blur();
  state.voice = { field, phase:'open' };
  render();
  const giveUp = () => { if(state.voice && state.voice.field === field && state.voice.phase === 'open'){ state.voice = null; render(); } };
  let stream;
  try{
    stream = await navigator.mediaDevices.getUserMedia({ audio:{ echoCancellation:true, noiseSuppression:true } });
  }catch(e){
    giveUp();
    showSaveError(e && e.name === 'NotAllowedError'
      ? 'اجازهٔ میکروفون بسته‌ست؛ از قفل کنار آدرس سایت (یا تنظیمات Chrome) بازش کن'
      : 'میکروفون باز نشد');
    return;
  }
  // gone meanwhile: the page went to the background, the field away, or its button saved it (voiceThenSave)
  if(document.hidden || !VOICE_FIELD_OPEN[field]() || !state.voice || state.voice.field !== field){
    stream.getTracks().forEach(t => t.stop());
    giveUp();
    return;
  }
  // the raw samples, not MediaRecorder: its webm isn't a format every Google endpoint takes, WAV is
  const Ctx = window.AudioContext || window.webkitAudioContext;
  let r;
  try{
    let ctx;
    try{ ctx = new Ctx({ sampleRate:VOICE_RATE }); }catch(_e){ ctx = new Ctx(); } // else resampled in voiceWav
    const src = ctx.createMediaStreamSource(stream);
    const node = ctx.createScriptProcessor(2048, 1, 1);
    const mute = ctx.createGain();
    mute.gain.value = 0; // the processor only runs while connected to the speakers: connected through silence
    r = { field, stream, ctx, src, node, pcm:[], rate:ctx.sampleRate, startedAt:Date.now(), level:0, lv:0 };
    node.onaudioprocess = e => {
      if(voiceRec !== r) return;
      const x = new Float32Array(e.inputBuffer.getChannelData(0));
      r.pcm.push(x);
      r.level = voiceLevel(x);
    };
    src.connect(node); node.connect(mute); mute.connect(ctx.destination);
    if(ctx.state === 'suspended') await ctx.resume();
  }catch(_e){
    stream.getTracks().forEach(t => t.stop());
    if(r) r.ctx.close().catch(() => {});
    giveUp();
    showSaveError('میکروفون باز نشد');
    return;
  }
  r.timer = setTimeout(() => { if(voiceRec === r) voiceStop(); }, VOICE_MAX_MS);
  // the field went away (editor closed, another page): so does the recording
  r.watch = setInterval(() => { if(voiceRec === r && !VOICE_FIELD_OPEN[field]()) voiceStop(true); }, 1000);
  voiceRec = r;
  state.voice = { field, phase:'rec' };
  render();
  voicePaint(r);
}

// how loud a stretch of samples is, for the bars: −52 dB … −16 dB → 0 … 1
function voiceLevel(x){
  let sum = 0;
  for(let i = 0; i < x.length; i++) sum += x[i] * x[i];
  return Math.max(0, Math.min(1, (20 * Math.log10(Math.sqrt(sum / x.length) + 1e-9) + 52) / 36));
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

/* The field's own save button, tapped while its microphone is on: the microphone stops,
   the text is written, then it saves — one tap. true = it will save (the caller doesn't, now). */
function voiceThenSave(field, save){
  const v = state.voice;
  if(!v || v.field !== field) return false;
  if(v.phase === 'open'){ state.voice = null; render(); return false; } // never came on: save what is there (voiceToggle lets it go)
  const r = v.phase === 'rec' ? voiceRec : voiceWaiting;
  if(!r || r.field !== field) return false;
  if(!r.thenSave) r.thenSave = save; // a second tap while the text is on its way: still one save
  if(v.phase === 'rec') voiceStop();
  return true;
}
function voiceSaveAfter(r){
  const save = r.thenSave;
  r.thenSave = null;
  if(save && VOICE_FIELD_OPEN[r.field]()) save();
}

async function voiceSend(r){
  if(r.sent) return;
  r.sent = true;
  const wav = r.dropped ? null : voiceWav(r.pcm, r.rate);
  r.pcm = [];
  const mine = () => !!state.voice && state.voice.field === r.field;
  if(!wav || wav.ms < VOICE_MIN_MS || wav.peak < VOICE_SILENT){
    if(mine()){ state.voice = null; render(); }
    if(r.dropped) return;
    if(r.thenSave) return voiceSaveAfter(r); // nothing said: what is already in the field is saved
    showInfoToast('چیزی نشنیدم — میکروفون رو بزن، بگو، بعد دوباره بزن', { icon:'microphone-slash', tone:'muted' });
    return;
  }
  voiceWaiting = r;
  state.voice = { field:r.field, phase:'wait' };
  render();
  voicePaint(r);
  const { text, error } = await voiceTranscribe(voiceBase64(wav.bytes), 'audio/wav');
  if(voiceWaiting === r) voiceWaiting = null;
  if(!mine()) return; // another microphone took over meanwhile
  state.voice = null;
  // a server error: nothing is saved, so the field's text isn't lost — the user says it again
  if(error){ r.thenSave = null; render(); showSaveError(error); return; }
  if(!text){
    render();
    if(r.thenSave) return voiceSaveAfter(r);
    showInfoToast('چیزی نشنیدم — یه بار دیگه بگو', { icon:'microphone-slash', tone:'muted' });
    return;
  }
  voiceInsert(r, text);
  voiceSaveAfter(r);
}

/* While the microphone is on and while its text is written: the bars follow the voice,
   the field's box glows. It works on whatever the last render drew, so a repaint loses nothing. */
function voicePaint(r){
  const tick = () => {
    const on = (voiceRec === r || voiceWaiting === r) && !!state.voice && state.voice.field === r.field;
    const btn = document.querySelector(`[data-voice="${r.field}"]`);
    const el = document.getElementById(VOICE_FIELD_ID[r.field]);
    const box = el ? (el.classList.contains('border') ? el : el.parentElement && el.parentElement.closest('.border')) : null;
    if(!on){
      if(box) box.classList.remove('voice-live-box');
      return;
    }
    r.lv += ((voiceRec === r ? r.level : 0) - r.lv) * 0.35;
    if(btn) btn.style.setProperty('--lv', r.lv.toFixed(3));
    if(box && !box.classList.contains('voice-live-box')) box.classList.add('voice-live-box');
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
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
  if(r.field === 'note') return nbSpoken(text);
  const id = VOICE_FIELD_ID[r.field];
  const box = document.getElementById(id);
  if(r.field === 'quick'){
    state.quickAddTitle = voiceJoin(box ? box.value : state.quickAddTitle, text);
  } else if(r.field === 'idea'){
    state.nbCap = voiceJoin(box ? box.value : state.nbCap, text);
  } else if(r.field === 'project'){
    state.projectQuick.body = voiceJoin(box ? box.value : state.projectQuick.body, text);
  } else if(r.field === 'task'){
    const ed = state.taskEditor;
    if(!ed) return render(); // closed while the text was on its way
    const d = ed.draft;
    if(box) d.title = box.value;
    if(ed.mode === 'create' && !String(d.title || '').trim()) voiceIntoNewTask(d, text);
    else d.title = voiceJoin(d.title, text);
  }
  render();
  const el = document.getElementById(id);
  if(!el) return;
  el.value = r.field === 'quick' ? state.quickAddTitle : r.field === 'idea' ? state.nbCap : r.field === 'project' ? state.projectQuick.body : state.taskEditor.draft.title;
  voiceScrollEnd(el);
  if(r.thenSave) return; // saved next: no keyboard for a field that is about to be emptied
  el.focus();
  try{ el.setSelectionRange(el.value.length, el.value.length); }catch(_e){}
}

// the newest words in sight: the end of a right-to-left line is on its left
function voiceScrollEnd(el){
  if(el.tagName === 'TEXTAREA'){ el.scrollTop = el.scrollHeight; return; }
  el.scrollLeft = getComputedStyle(el).direction === 'rtl' ? -el.scrollWidth : el.scrollWidth;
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
