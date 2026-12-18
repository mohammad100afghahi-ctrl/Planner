/* ---------- گفتن به‌جای نوشتن ----------
   A microphone by a text field: tap, speak, tap again. While you talk, every
   pause ends a phrase: it goes off to supabase/functions/transcribe (a Google
   Gemini model through OpenRouter, paid, on servers that don't train on it —
   better at Persian than the phone's own recognizer) and its words are typed
   into the field, letter by letter, while you go on to the next one. The
   recording is 16 kHz mono WAV, made here from the microphone's samples.
   Nothing is saved by itself: the field's own button still saves. The fields:
     quick  «افزودن تسک سریع» on امروز (phone and desktop)
     task   «عنوان تسک» in «تسک جدید» — a new, still empty task is read like
            the TV reads speech (tvParseSpoken): «فردا ساعت ۵ دندون‌پزشکی» =
            tomorrow, a reminder at 17:00
     idea   the new-idea box on ایده‌ها
   The phone widget's microphone opens the site at ?view=voice-task (or tells
   the page that is already open, ui-lock.js): a new task with the microphone
   already on. The TV app records by itself (ui-tv.js tvVoiceStart).
   How it looks (ui.css «گفتن»): the button's bars follow the voice, an arc runs
   round it while a phrase is being written, the field's box glows crimson. */

const VOICE_MAX_MS = 120_000;      // an idea told in one go, not a lecture
const VOICE_MIN_MS = 700;          // a tap and a tap back: nothing was said
const VOICE_RATE = 16_000;         // what speech needs; a minute is ~1.9 MB of WAV
const VOICE_SILENT = 0.004;        // loudest sample below this: only the room, nothing to send (and pay for)
const VOICE_PAUSE_MS = 650;        // a pause this long ends a phrase: it is written while you go on
const VOICE_PHRASE_MIN_MS = 1200;  // a shorter phrase waits for the next pause (one word alone is read badly)
const VOICE_PHRASE_LONG_MS = 14_000; // past this, the next dip in the voice ends the phrase
const VOICE_PHRASE_MAX_MS = 22_000;  // and past this, the phrase ends anyway
const VOICE_LEAD_MS = 260;         // quiet kept in front of a phrase, so its first syllable isn't cut
const VOICE_FLOOR_MAX = 0.008;     // the loudest a room's hum is taken to be (voice = 3× the room, and at least 0.012)
const VOICE_VOICED_MS = 250;       // a phrase with less voice than this (a cough, a click) isn't sent: given next to
                                   // nothing, the model makes words up (the server checks this too, transcribe voicedMs)
let voiceRec = null;               // the recording in progress (see voiceToggle)
// state.voice = { field, phase:'rec'|'wait' } — drives the buttons; one microphone at a time.
// 'wait': the microphone is off and the last phrases are still being written.

function voiceCan(){
  return !IN_TV_APP && !IN_WIDGET_APP && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && (window.AudioContext || window.webkitAudioContext));
}

/* The button. box = its size and shape, to sit with the field it serves. */
function voiceMic(field, box){
  if(!voiceCan()) return '';
  const phase = state.voice && state.voice.field === field ? state.voice.phase : null;
  const live = phase === 'rec' || phase === 'wait';
  const inner = live ? '<span class="voice-bars" aria-hidden="true"><i></i><i></i><i></i><i></i></span>' : fa('microphone');
  const tone = live ? `voice-rec${phase === 'wait' ? ' voice-writing' : ''}` : 'text-slate-500 hover:text-white';
  const label = phase === 'rec' ? 'تموم شد' : phase === 'wait' ? 'در حال نوشتن' : 'گفتن';
  return `<button type="button" data-voice="${field}" onclick="voiceToggle('${field}')" ${phase === 'wait' ? 'disabled' : ''} aria-label="${label}" title="${label}" class="${box} ${tone} flex items-center justify-center shrink-0 transition-colors">${inner}</button>`;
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
    const node = ctx.createScriptProcessor(2048, 1, 1);
    const mute = ctx.createGain();
    mute.gain.value = 0; // the processor only runs while connected to the speakers: connected through silence
    const ed = state.taskEditor;
    r = {
      field, stream, ctx, src, node, rate:ctx.sampleRate, startedAt:Date.now(),
      pcm:[], phraseMs:0, spoke:false, loudMs:0, quietMs:0, floor:null, level:0, lv:0, // the phrase being heard
      jobs:[], heard:'', sent:0, typeQ:'', typeAt:0, typeCarry:0,           // phrases being written, words being typed
      newTask: field === 'task' && !!ed && ed.mode === 'create' && !String(ed.draft.title || '').trim(),
    };
    node.onaudioprocess = e => { if(voiceRec === r) voiceHear(r, new Float32Array(e.inputBuffer.getChannelData(0))); };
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
  voicePaint(r);
}

/* Every ~0.13 s of sound: how loud it is (for the bars), and whether a pause has ended a phrase. */
function voiceHear(r, x){
  const ms = x.length / r.rate * 1000;
  let sum = 0;
  for(let i = 0; i < x.length; i++) sum += x[i] * x[i];
  const rms = Math.sqrt(sum / x.length);
  // the room's own sound, followed down at once and up only slowly and never past a quiet room's
  // (whoever starts talking the moment they tap mustn't have their first words taken for the room)
  r.floor = Math.min(VOICE_FLOOR_MAX, r.floor == null ? rms : rms < r.floor ? rms : r.floor + (rms - r.floor) * 0.003);
  const loud = rms > Math.max(0.012, r.floor * 3);
  r.level = Math.max(0, Math.min(1, (20 * Math.log10(rms + 1e-9) + 52) / 36)); // −52 dB … −16 dB → 0 … 1
  r.pcm.push(x);
  r.phraseMs += ms;
  if(loud){ r.spoke = true; r.loudMs += ms; r.quietMs = 0; } else r.quietMs += ms;
  if(!r.spoke){
    // nothing said yet: keep only a little quiet in front
    while(r.pcm.length > 1 && r.phraseMs - r.pcm[0].length / r.rate * 1000 >= VOICE_LEAD_MS){ r.phraseMs -= r.pcm[0].length / r.rate * 1000; r.pcm.shift(); }
    return;
  }
  if((r.quietMs >= VOICE_PAUSE_MS && r.phraseMs >= VOICE_PHRASE_MIN_MS) || (r.phraseMs >= VOICE_PHRASE_LONG_MS && !loud) || r.phraseMs >= VOICE_PHRASE_MAX_MS) voicePhraseEnd(r);
}

function voicePhraseEnd(r){
  if(r.failed) return; // the server already said no: nothing more goes out
  const chunks = r.pcm, loudMs = r.loudMs;
  r.pcm = []; r.phraseMs = 0; r.spoke = false; r.loudMs = 0; r.quietMs = 0;
  if(loudMs < VOICE_VOICED_MS) return;
  const wav = voiceWav(chunks, r.rate);
  if(wav.peak < VOICE_SILENT || wav.ms < 300) return;
  r.sent++;
  const job = { done:false, text:'', error:'' };
  r.jobs.push(job);
  // each phrase alone: given the words before it, the model filled a quiet phrase with a fitting made-up sentence
  voiceTranscribe(voiceBase64(wav.bytes), 'audio/wav').then(res => {
    job.done = true; job.text = res.text; job.error = res.error;
    voiceFlush(r);
  });
}

/* drop = the recording goes nowhere (the field went away, the app went to the background) */
function voiceStop(drop){
  const r = voiceRec;
  if(!r) return;
  voiceRec = null;
  clearTimeout(r.timer);
  clearInterval(r.watch);
  r.stopped = true;
  r.dropped = !!drop;
  try{ r.src.disconnect(); r.node.disconnect(); }catch(_e){}
  r.ctx.close().catch(() => {});
  r.stream.getTracks().forEach(t => t.stop());
  if(r.dropped){
    r.jobs = []; r.typeQ = '';
    if(state.voice && state.voice.field === r.field){ state.voice = null; render(); }
    return;
  }
  // the last phrase, without waiting for a pause (a tap-and-tap-back is left to the «nothing heard» below)
  if(r.spoke && Date.now() - r.startedAt >= VOICE_MIN_MS) voicePhraseEnd(r);
  if(state.voice && state.voice.field === r.field){ state.voice = { field:r.field, phase:'wait' }; render(); }
  voiceFlush(r);
}

/* Phrases come back in any order; their words go into the field in the order they were said. */
function voiceFlush(r){
  if(r.dropped) return;
  while(r.jobs.length && r.jobs[0].done){
    const job = r.jobs.shift();
    if(job.error){
      showSaveError(job.error);
      r.failed = true;
      r.jobs = [];
      if(voiceRec === r) voiceStop();
      break;
    }
    if(job.text){
      r.heard = (r.heard ? r.heard + ' ' : '') + job.text;
      voiceType(r, job.text);
    }
  }
  voiceMaybeDone(r);
}

function voiceMaybeDone(r){
  if(!r.stopped || r.dropped || r.finished || r.jobs.length || r.typeQ) return;
  r.finished = true;
  if(!state.voice || state.voice.field !== r.field) return; // another microphone took over meanwhile
  state.voice = null;
  if(r.failed && !r.heard) return render();
  if(!r.heard){
    render();
    showInfoToast(r.sent ? 'چیزی نشنیدم — یه بار دیگه بگو' : 'چیزی نشنیدم — میکروفون رو بزن، بگو، بعد دوباره بزن', { icon:'microphone-slash', tone:'muted' });
    return;
  }
  // a new task said in one go: now the whole sentence is known, its day and hour go to their own fields
  if(r.field === 'task' && r.newTask && state.taskEditor){
    const d = state.taskEditor.draft;
    if(String(d.title || '').trim() === r.heard.trim()) voiceIntoNewTask(d, r.heard.trim());
  }
  render();
  const el = document.getElementById(VOICE_FIELD_ID[r.field]);
  if(el){
    el.focus();
    try{ el.setSelectionRange(el.value.length, el.value.length); }catch(_e){}
    voiceScrollEnd(el);
  }
}

/* ---- the words, typed into the field ---- */
function voiceType(r, text){
  const was = voiceFieldText(r.field) + r.typeQ;
  r.typeQ += (was && !/\s$/.test(was) ? ' ' : '') + text;
  if(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches){
    voiceAppend(r.field, r.typeQ);
    r.typeQ = '';
  }
}

function voiceFieldText(field){
  const el = document.getElementById(VOICE_FIELD_ID[field]);
  if(el) return el.value;
  if(field === 'quick') return state.quickAddTitle || '';
  if(field === 'idea') return state.newIdeaBody || '';
  return state.taskEditor ? state.taskEditor.draft.title || '' : '';
}

function voiceAppend(field, s){
  if(!s) return;
  const el = document.getElementById(VOICE_FIELD_ID[field]);
  const next = voiceFieldText(field) + s;
  if(field === 'quick') state.quickAddTitle = next;
  else if(field === 'idea') state.newIdeaBody = next;
  else if(state.taskEditor) state.taskEditor.draft.title = next;
  if(el){ el.value = next; voiceScrollEnd(el); }
}

// the newest words in sight: the end of a right-to-left line is on its left
function voiceScrollEnd(el){
  if(el.tagName === 'TEXTAREA'){ el.scrollTop = el.scrollHeight; return; }
  el.scrollLeft = getComputedStyle(el).direction === 'rtl' ? -el.scrollWidth : el.scrollWidth;
}

/* One loop while the microphone is busy: the bars follow the voice, the arc
   shows while words are on their way, the field's box glows, the words are
   typed (faster the more are waiting, so a long phrase never lags far behind).
   It works on whatever the last render drew, so a repaint mid-sentence loses nothing. */
function voicePaint(r){
  const tick = now => {
    const busy = !r.dropped && !r.finished;
    const btn = document.querySelector(`[data-voice="${r.field}"]`);
    const el = document.getElementById(VOICE_FIELD_ID[r.field]);
    const box = el ? (el.classList.contains('border') ? el : el.parentElement && el.parentElement.closest('.border')) : null;
    if(!busy){
      if(box) box.classList.remove('voice-live-box');
      return;
    }
    r.lv += ((voiceRec === r ? r.level : 0) - r.lv) * 0.35;
    if(btn){
      btn.style.setProperty('--lv', r.lv.toFixed(3));
      btn.classList.toggle('voice-writing', r.jobs.length > 0 || !!r.typeQ || !!r.stopped);
    }
    if(box && !box.classList.contains('voice-live-box')) box.classList.add('voice-live-box');
    if(r.typeQ){
      const dt = r.typeAt ? Math.min(250, now - r.typeAt) : 16;
      r.typeCarry += dt * Math.max(38, r.typeQ.length * 3) / 1000; // letters a second
      const n = Math.floor(r.typeCarry);
      if(n > 0){
        r.typeCarry -= n;
        voiceAppend(r.field, r.typeQ.slice(0, n));
        r.typeQ = r.typeQ.slice(n);
        if(!r.typeQ) voiceMaybeDone(r);
      }
    }
    r.typeAt = now;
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
