/* ---------- ورود دومرحله‌ای (TOTP) — docs/security.md، sql/mfa.sql ----------
   A 6-digit code from an authenticator app on top of the password. The
   database enforces it (policy «strong session»): once the account has a
   verified factor, every table answers only aal2 sessions, the AIs' tokens
   (kept to madar-mcp by mcp_security.sql) and device sessions (TV app, the
   widgets' hidden page) that tv-pair made and the device claimed.

   Under a weak session the tables answer with no rows rather than an error, so
   the app never trusts an answer blindly: bootApp() asks the session itself
   first (mfaStepNeeded), and loadAll() asks the server (rpc session_ok) and
   shows the code screen instead of an empty app — the on-device copy stays. */

let mfaWaiting = false; // the code screen is up: render() leaves it alone
const mfaState = { loaded:false, loading:false, factors:[], enroll:null, code:'', busy:false, error:'' };

// the session says it can be stepped up (a verified factor) and isn't yet; the TV and the widgets' page can't type a code
async function mfaStepNeeded(){
  if(IN_TV_APP || IN_WIDGET_APP || !sb.auth.mfa) return false;
  try{
    const { data } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    return !!data && data.nextLevel === 'aal2' && data.currentLevel !== 'aal2';
  }catch(_e){ return false; }
}
// false only when the server answered «no»; offline or an old server → null (carry on)
async function sessionStrong(){
  try{
    const { data, error } = await sb.rpc('session_ok');
    return error ? null : data === false ? false : true;
  }catch(_e){ return null; }
}
/* loadAll() got «no» from the server. A device tries to claim its session once
   (deviceClaim); if that can't help, it signs in afresh (the TV shows its QR, the
   widgets' page asks the app for a new token). Everyone else gets the code screen. */
let deviceClaimTried = false;
async function sessionNotStrong(){
  if(IN_TV_APP || IN_WIDGET_APP){
    if(!deviceClaimTried){
      deviceClaimTried = true;
      if(await deviceClaim()) return loadAll();
    }
    // the app first: signing out reloads the page (onAuthStateChange)
    if(IN_WIDGET_APP) try{ await widgetCall('signed-out'); }catch(_e){}
    try{ await sb.auth.signOut({ scope:'local' }); }catch(_e){}
    return;
  }
  renderMfaChallenge();
}

/* ---------- device sessions ----------
   The TV (ui-tv.js) and the widgets' page (ui-widget.js) note the token they
   signed in with before using it; once signed in, it goes back to tv-pair with
   the new session (claim). Kept until the server has it, so a dropped connection
   tries again on the next start (bootApp). One attempt at a time. */
const DEVICE_CLAIM_KEY = 'madar-device-claim';
function deviceClaimLater(hash){ try{ localStorage.setItem(DEVICE_CLAIM_KEY, hash); }catch(_e){} }
function deviceClaimDrop(){ try{ localStorage.removeItem(DEVICE_CLAIM_KEY); }catch(_e){} } // the sign-in with it failed
let deviceClaimRun = null, deviceClaimed = false;
function deviceClaim(){
  if(deviceClaimed) return Promise.resolve(true); // done already: loadAll's «no» was sent before it landed
  if(!deviceClaimRun) deviceClaimRun = (async () => {
    let hash = null;
    try{ hash = localStorage.getItem(DEVICE_CLAIM_KEY); }catch(_e){}
    if(!hash) return false;
    try{
      const { data:{ session } } = await sb.auth.getSession();
      if(!session) return false;
      await tvPairCall({ action:'claim', token_hash:hash }, session.access_token);
      try{ localStorage.removeItem(DEVICE_CLAIM_KEY); }catch(_e){}
      return (deviceClaimed = true);
    }catch(e){
      // the server doesn't know this token (too old, or claimed already): asking again won't change that
      if(e && e.data && e.data.error === 'unknown token') try{ localStorage.removeItem(DEVICE_CLAIM_KEY); }catch(_e){}
      console.error('device claim', e && e.message);
      return false;
    }
  })().finally(() => { deviceClaimRun = null; });
  return deviceClaimRun;
}

/* ---------- the code screen ----------
   In place of the app, like the sign-in form. A right code upgrades the session
   to aal2 and supabase-js says so (MFA_CHALLENGE_VERIFIED), which boots the app. */
function renderMfaChallenge(){
  mfaWaiting = true;
  loginShown = true;
  appStarted = false;
  appBooted = false;
  document.body.className = 'text-slate-100 bg-slate-950';
  document.getElementById('app').innerHTML = `
    <div class="min-h-screen flex items-center justify-center p-4">
      <form class="w-full max-w-sm bg-slate-950 border border-slate-800 rounded-3xl p-8 space-y-6 shadow-2xl" onsubmit="submitMfaCode(event)">
        <div class="flex items-center gap-3">
          ${madarLogo()}
          <div>
            <span class="text-2xl font-black text-white tracking-tight">مَدار</span>
            <p class="text-[10px] text-slate-500 font-medium">کد ۶ رقمی اپ Authenticator رو بزن</p>
          </div>
        </div>
        <input id="mfaCode" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required dir="ltr" aria-label="کد ورود دومرحله‌ای" class="${inputCls} text-center text-2xl font-black tracking-widest">
        <button type="submit" id="mfaSubmit" class="w-full py-4 bg-indigo-600 hover:bg-indigo-500 text-white rounded-2xl font-black shadow-lg shadow-indigo-900/40 transition-all disabled:opacity-50">تأیید</button>
        <div class="text-[11px] font-bold text-rose-400 min-h-[1em]" id="mfaError" role="alert"></div>
        <button type="button" onclick="signOut()" class="w-full text-[11px] font-bold text-slate-500 hover:text-slate-300 transition-colors">خروج از حساب</button>
      </form>
    </div>`;
  setTimeout(() => { const el = document.getElementById('mfaCode'); if(el) el.focus(); }, 0);
}
async function submitMfaCode(e){
  e.preventDefault();
  const btn = document.getElementById('mfaSubmit');
  const errEl = document.getElementById('mfaError');
  const code = toEnDigits(document.getElementById('mfaCode').value).replace(/\D/g, '');
  if(code.length !== 6){ errEl.textContent = 'کد ۶ رقمیه.'; return; }
  btn.disabled = true;
  errEl.textContent = '';
  const r = await mfaVerify(code);
  if(r.error){ btn.disabled = false; errEl.textContent = r.error; }
  // on success onAuthStateChange (MFA_CHALLENGE_VERIFIED) boots the app
}
async function mfaVerify(code, factorId){
  try{
    if(!factorId){
      const { data, error } = await sb.auth.mfa.listFactors();
      if(error) throw error;
      factorId = ((data && data.totp) || [])[0]?.id; // totp = the verified ones
      if(!factorId) return { error:'ورود دومرحله‌ای روی این حساب پیدا نشد — صفحه رو دوباره باز کن.' };
    }
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code });
    if(error) return { error: /invalid|expired|code/i.test(error.message || '')
      ? 'این کد درست نیست یا وقتش گذشته — کد تازه‌ای که اپ نشون می‌ده رو بزن.'
      : 'تأیید نشد — اینترنتت رو چک کن و دوباره امتحان کن.' };
    return {};
  }catch(e){
    console.error('mfa verify', e);
    return { error:'تأیید نشد — اینترنتت رو چک کن و دوباره امتحان کن.' };
  }
}

/* ---------- settings: turning it on and off ----------
   Turning on: an unverified factor left from an earlier try is removed first
   (Supabase refuses a second one with the same name), then the QR and the key
   in text — the key is also the way back if the phone with the app is lost —
   and one code to prove the app has it. Until that code, nothing is on. */
async function mfaLoad(){
  if(mfaState.loading || !sb.auth.mfa) return;
  mfaState.loading = true;
  try{
    const { data, error } = await sb.auth.mfa.listFactors();
    if(error) throw error;
    mfaState.factors = (data && data.totp) || [];
    mfaState.loaded = true;
  }catch(e){ console.error('mfa factors', e); }
  mfaState.loading = false;
  if(state.view === 'settings') render();
}
async function mfaStartEnroll(){
  if(mfaState.busy) return;
  mfaState.busy = true; mfaState.error = ''; render();
  try{
    const { data:list } = await sb.auth.mfa.listFactors();
    for(const f of ((list && list.all) || [])) if(f.status !== 'verified') await sb.auth.mfa.unenroll({ factorId:f.id });
    const { data, error } = await sb.auth.mfa.enroll({ factorType:'totp', friendlyName:'Madar', issuer:'Madar' });
    if(error) throw error;
    mfaState.enroll = { id:data.id, qr:data.totp.qr_code, secret:data.totp.secret };
    mfaState.code = '';
  }catch(e){
    console.error('mfa enroll', e);
    showSaveError('روشن کردن ورود دومرحله‌ای شروع نشد — اینترنتت رو چک کن و دوباره امتحان کن.');
  }
  mfaState.busy = false;
  render();
  focusEl('mfa-enroll-code');
}
async function mfaConfirmEnroll(){
  const en = mfaState.enroll;
  if(!en || mfaState.busy) return;
  const code = toEnDigits(mfaState.code || '').replace(/\D/g, '');
  if(code.length !== 6){ mfaState.error = 'کد ۶ رقمی‌ای که اپ نشون می‌ده رو بزن.'; return render(); }
  mfaState.busy = true; mfaState.error = ''; render();
  const r = await mfaVerify(code, en.id);
  mfaState.busy = false;
  if(r.error){ mfaState.error = r.error; return render(); }
  mfaState.enroll = null;
  mfaState.code = '';
  await mfaLoad();
  render();
  showInfoToast('ورود دومرحله‌ای روشن شد. هر دستگاه دیگه یه بار کد می‌خواد؛ تلویزیون و ویجت‌ها نه.');
}
async function mfaCancelEnroll(){
  const en = mfaState.enroll;
  mfaState.enroll = null; mfaState.code = ''; mfaState.error = '';
  render();
  if(en) try{ await sb.auth.mfa.unenroll({ factorId:en.id }); }catch(_e){}
}
async function mfaDisable(){
  const f = mfaState.factors[0];
  if(!f || mfaState.busy) return;
  if(!confirm('ورود دومرحله‌ای خاموش بشه؟ بعدش رمز تنها برای ورود کافیه.')) return;
  mfaState.busy = true; render();
  try{
    for(const x of mfaState.factors){
      const { error } = await sb.auth.mfa.unenroll({ factorId:x.id });
      if(error) throw error;
    }
    showInfoToast('ورود دومرحله‌ای خاموش شد.');
  }catch(e){
    console.error('mfa unenroll', e);
    showSaveError('خاموش نشد — اینترنتت رو چک کن و دوباره امتحان کن.');
  }
  mfaState.busy = false;
  await mfaLoad();
  render();
}
function mfaCopySecret(){
  if(mfaState.enroll) copyText(mfaState.enroll.secret, 'کلید کپی شد.');
}
const mfaSecretShown = s => String(s || '').replace(/(.{4})/g, '$1 ').trim();

function mfaBody(mobile){
  if(!mfaState.loaded){
    if(!mfaState.loading) setTimeout(mfaLoad, 0);
    return `<p class="text-[10px] text-slate-500">صبر کن…</p>`;
  }
  const en = mfaState.enroll;
  if(en){
    const busy = mfaState.busy ? 'disabled' : '';
    const step = 'text-xs text-slate-300 leading-relaxed';
    return `
      <div class="space-y-4">
        <p class="${step}">۱. اپ Google Authenticator (یا مشابهش) رو باز کن و این QR رو اسکن کن:</p>
        <div class="flex justify-center"><img src="${ea(en.qr)}" alt="QR ورود دومرحله‌ای" class="bg-white rounded-2xl p-2" style="width:10rem;height:10rem"></div>
        <p class="${step}">کلید همین QR. یه جای امن هم نگهش دار؛ اگه گوشیت گم شد، با همین دوباره کد می‌گیری:</p>
        <button type="button" onclick="mfaCopySecret()" aria-label="کپی کلید" class="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs font-black text-slate-200 flex items-center justify-between gap-3" dir="ltr"><span>${esc(mfaSecretShown(en.secret))}</span>${fa('copy', 'text-slate-500 shrink-0')}</button>
        <p class="${step}">۲. کد ۶ رقمی‌ای که اپ نشون می‌ده رو بزن:</p>
        <input type="text" id="mfa-enroll-code" inputmode="numeric" maxlength="6" autocomplete="one-time-code" dir="ltr" aria-label="کد ۶ رقمی" value="${ea(mfaState.code)}" oninput="mfaState.code=this.value" onkeydown="if(event.key==='Enter'){event.preventDefault(); mfaConfirmEnroll();}" class="${inputCls} text-center text-2xl font-black tracking-widest">
        ${mfaState.error ? `<p class="text-xs font-bold text-rose-400" role="alert">${esc(mfaState.error)}</p>` : ''}
        <div class="flex gap-3">${dlgPrimary(mfaState.busy ? 'صبر کن…' : 'روشن کن', 'mfaConfirmEnroll()', busy)}${dlgSecondary('انصراف', 'mfaCancelEnroll()', busy)}</div>
      </div>`;
  }
  const on = mfaState.factors.length > 0;
  return toggleRow(on ? 'روشنه' : 'خاموشه',
    on ? 'هر دستگاه تازه یه بار کد اپ Authenticator رو می‌خواد' : 'با رمز تنها هم می‌شه وارد شد',
    on, mfaState.busy ? '' : on ? 'mfaDisable()' : 'mfaStartEnroll()');
}
function mfaSection(mobile){
  if(mobile) return `
    <section id="mfa-settings">
      <h3 class="text-[10px] font-black text-slate-600 uppercase tracking-widest mb-3 px-1">ورود دومرحله‌ای</h3>
      <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4">${mfaBody(true)}</div>
    </section>`;
  return `
    <section id="mfa" class="space-y-6">
      <h3 class="text-sm font-black text-white uppercase tracking-widest flex items-center gap-2">${fa('key', 'text-indigo-500')} ورود دومرحله‌ای</h3>
      <div class="bg-slate-950 border border-slate-800 rounded-3xl p-6">${mfaBody(false)}</div>
    </section>`;
}

/* ---------- «دستگاه‌های وارد شده» (sql/sessions.sql) ----------
   Every session of the account — browsers, the TV, the widgets' hidden page,
   connected AIs — with «بیرونش کن». Ending one deletes it on the server and the
   tables stop answering it at once; the TV then shows its QR again, the widgets
   ask the app for a new session by themselves, an AI connects again through
   «اجازه بده». The list comes again when settings is opened after a minute. */
const sessState = { loaded:false, loading:false, at:0, list:[], busy:'' };
async function sessLoad(){
  if(sessState.loading) return;
  sessState.loading = true;
  try{
    const { data, error } = await sb.rpc('my_sessions');
    if(error) throw error;
    sessState.list = data || [];
    sessState.loaded = true;
    sessState.at = Date.now();
  }catch(e){ console.error('sessions', e && e.message); }
  sessState.loading = false;
  if(state.view === 'settings') render();
}
// what a session is, from its kind and the browser it signed in from
function sessWhat(s){
  if(s.kind === 'ai') return { icon:'robot', name: s.client_name || 'هوش مصنوعی' };
  if(s.kind === 'tv') return { icon:'tv', name:'تلویزیون' };
  if(s.kind === 'widget') return { icon:'table-cells-large', name:'ویجت‌های گوشی' };
  const ua = s.user_agent || '';
  if(/MadarTV/.test(ua)) return { icon:'tv', name:'تلویزیون' };
  if(/MadarWidget/.test(ua)) return { icon:'table-cells-large', name:'ویجت‌های گوشی' };
  const device = /iPhone/.test(ua) ? 'آیفون' : /iPad/.test(ua) ? 'آیپد' : /Android/.test(ua) ? 'گوشی اندروید'
    : /CrOS/.test(ua) ? 'کروم‌بوک' : /Macintosh|Mac OS X/.test(ua) ? 'مک' : /Windows/.test(ua) ? 'ویندوز' : /Linux/.test(ua) ? 'لینوکس' : 'یه دستگاه';
  const browser = /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  return { icon: /iPhone|Android/.test(ua) ? 'mobile-screen' : 'laptop', name: browser ? `${device} · ${browser}` : device };
}
function sessAgo(iso){
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 2 ? 'همین الان' : m < 60 ? `${toFaDigits(m)} دقیقه پیش` : m < 1440 ? `${toFaDigits(Math.round(m / 60))} ساعت پیش` : `${toFaDigits(Math.round(m / 1440))} روز پیش`;
}
async function sessEnd(ids, ask){
  if(!ids.length || sessState.busy || !confirm(ask)) return;
  sessState.busy = ids.length > 1 ? 'all' : ids[0];
  render();
  try{
    const { error } = await sb.rpc('end_sessions', { p_ids: ids });
    if(error) throw error;
    showInfoToast(ids.length > 1 ? 'بقیه بیرون رفتن.' : 'بیرون رفت.');
  }catch(e){
    console.error('end sessions', e && e.message);
    showSaveError('نشد — اینترنتت رو چک کن و دوباره امتحان کن.');
  }
  sessState.busy = '';
  await sessLoad();
}
function sessEndOne(id){
  const s = sessState.list.find(x => x.id === id);
  if(!s) return;
  const what = sessWhat(s);
  const after = s.kind === 'tv' ? ' تلویزیون باید دوباره QR رو اسکن کنه.' : s.kind === 'ai' ? ' اون هوش برای برگشتن باید دوباره «اجازه بده» بگیره.' : '';
  sessEnd([id], `«${what.name}» از حسابت بیرون بره؟${after}`);
}
function sessEndOthers(){
  sessEnd(sessState.list.filter(s => !s.is_current).map(s => s.id),
    'همهٔ دستگاه‌ها و هوش‌های دیگه بیرون برن؟ فقط همین دستگاه وارد می‌مونه؛ تلویزیون باید دوباره QR رو اسکن کنه.');
}
function sessBody(){
  if(!sessState.loading && (!sessState.loaded || Date.now() - sessState.at > 60000)) setTimeout(sessLoad, 0);
  if(!sessState.loaded) return `<p class="text-[10px] text-slate-500">صبر کن…</p>`;
  const others = sessState.list.filter(s => !s.is_current).length;
  const rows = sessState.list.map(s => {
    const what = sessWhat(s);
    const busy = sessState.busy === s.id || sessState.busy === 'all';
    return `
      <div class="flex items-center gap-3 py-3 border-b border-slate-800/50">
        <div class="w-10 h-10 shrink-0 bg-indigo-600/10 text-indigo-400 rounded-xl flex items-center justify-center">${fa(what.icon, 'text-sm')}</div>
        <div class="flex-1 min-w-0">
          <p class="text-xs font-black text-slate-200 truncate text-right" dir="auto">${esc(what.name)}</p>
          <p class="text-[10px] text-slate-500 mt-0.5">${esc(sessAgo(s.last_used))} · از ${esc(fmtWinDate(dateKey(new Date(s.created_at))))}</p>
        </div>
        ${s.is_current
          ? `<span class="text-[10px] font-black text-emerald-400 shrink-0">همین دستگاه</span>`
          : `<button type="button" ${sessState.busy ? 'disabled' : ''} data-id="${ea(s.id)}" onclick="sessEndOne(this.dataset.id)" class="px-3 py-2 bg-slate-950 border border-slate-800 hover:bg-slate-800 text-rose-400 rounded-xl text-[10px] font-black shrink-0 transition-all disabled:opacity-50">${busy ? 'صبر کن…' : 'بیرونش کن'}</button>`}
      </div>`;
  }).join('');
  return `<div class="-mt-3">${rows}</div>
    ${others > 1 ? `<button type="button" ${sessState.busy ? 'disabled' : ''} onclick="sessEndOthers()" class="w-full mt-4 py-3 bg-slate-950 border border-slate-800 hover:bg-slate-800 text-rose-400 rounded-xl text-[11px] font-black transition-all disabled:opacity-50">${sessState.busy === 'all' ? 'صبر کن…' : 'همه به‌جز همین دستگاه'}</button>` : ''}`;
}
function sessSection(mobile){
  if(mobile) return `
    <section id="sessions-settings">
      <h3 class="text-[10px] font-black text-slate-600 uppercase tracking-widest mb-3 px-1">دستگاه‌های وارد شده</h3>
      <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4">${sessBody()}</div>
    </section>`;
  return `
    <section id="sessions" class="space-y-6">
      <h3 class="text-sm font-black text-white uppercase tracking-widest flex items-center gap-2">${fa('display', 'text-indigo-500')} دستگاه‌های وارد شده</h3>
      <div class="bg-slate-950 border border-slate-800 rounded-3xl p-6">${sessBody()}</div>
    </section>`;
}

/* ---------- «صندوق رمزدار» (vault.js، sql/vault.sql، docs/security.md مرحلهٔ ۲) ----------
   Making it: a رمز twice → the device makes the key and its two sealed copies →
   the «کلید نجات» shown once, and nothing is kept until its last four letters are
   typed back (proof it was written down) → vault_init. Then every locked section
   still in the open on the server is sealed (vaultSealSoon).
   A device that hasn't opened it shows «باز کن» (here and in place of a locked
   page); «رمز یادم نیست» opens it with the کلید نجات and sets a new رمز. */
const vaultUi = { step:'', pass:'', pass2:'', old:'', rec:'', confirm:'', busy:false, error:'', made:null };
function vaultUiReset(step){
  Object.assign(vaultUi, { step: step || '', pass:'', pass2:'', old:'', rec:'', confirm:'', busy:false, error:'', made:null });
  render();
}
const vaultLockedNames = () => [...new Set(Object.values(VAULT_FIELDS).map(s => s.label).filter(Boolean))];
function vaultPassProblem(p, p2){
  if(vaultNormPass(p).length < VAULT_MIN_PASS) return `رمز صندوق دست‌کم ${toFaDigits(VAULT_MIN_PASS)} حرفه؛ یه جملهٔ کوتاه بهتر از یه کلمه‌ست.`;
  if(vaultNormPass(p) !== vaultNormPass(p2)) return 'دو بار یکی نیست.';
  return '';
}
function vaultFail(msg){ vaultUi.busy = false; vaultUi.error = msg; render(); }
const vaultNoNet = () => !navigator.onLine && (vaultFail('اول اینترنت رو وصل کن.'), true);

async function vaultMakeStart(){
  if(vaultUi.busy) return;
  const bad = vaultPassProblem(vaultUi.pass, vaultUi.pass2);
  if(bad) return vaultFail(bad);
  vaultUi.busy = true; vaultUi.error = ''; render();
  try{
    vaultUi.made = await vaultCreate(vaultUi.pass);
    Object.assign(vaultUi, { step:'recovery', pass:'', pass2:'', confirm:'', busy:false });
    render();
    focusEl('vault-confirm');
  }catch(e){
    console.error('vault create', e && e.message);
    vaultFail('ساخته نشد — صفحه رو دوباره باز کن و امتحان کن.');
  }
}
function vaultCopyRecovery(){
  if(vaultUi.made) copyText(vaultUi.made.recovery, 'کلید نجات کپی شد — یه جای امن بذارش و بعد از کلیپ‌بورد پاکش کن.');
}
async function vaultMakeFinish(){
  const m = vaultUi.made;
  if(!m || vaultUi.busy) return;
  const typed = toEnDigits(vaultUi.confirm || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  if(typed.slice(-4) !== m.recovery.slice(-4)) return vaultFail('چهار حرف آخر کلید نجات با این نمی‌خونه — از روی جایی که نوشتیش نگاه کن.');
  if(vaultNoNet()) return;
  vaultUi.busy = true; vaultUi.error = ''; render();
  const { error } = await sb.rpc('vault_init', { p_pass_salt:m.row.pass_salt, p_pass_iter:m.row.pass_iter,
    p_pass_wrap:m.row.pass_wrap, p_rec_wrap:m.row.rec_wrap, p_check_value:m.row.check_value });
  if(error){
    console.error('vault init', error.message);
    if(/exists/.test(error.message || '')){ vaultUiReset(); await vaultLoad(); render(); return showSaveError('روی یه دستگاه دیگه صندوق ساخته شده — با رمز همون بازش کن.'); }
    return vaultFail('ساخته نشد — اینترنتت رو چک کن و دوباره بزن.');
  }
  await vaultKeep({ ...m.row, user_id:vault.uid }, m.key);
  Object.keys(VAULT_FIELDS).forEach(t => vault.plainSeen.add(t));
  vaultUiReset();
  const names = vaultLockedNames();
  showInfoToast(names.length ? `صندوق ساخته شد. از این به بعد «${names.join('» و «')}» فقط قفل‌شده روی سرور می‌ره.` : 'صندوق ساخته شد.');
  vaultSealSoon();
}
/* this device opened it: read everything again, now openable. The lock card stays (with «صبر کن…»)
   until the opened text is in state — no empty page in between */
async function vaultOpened(toast){
  vault.opening = true;
  vaultUiReset();
  // هوشاور's exercises load on their own (hooshavar.js), so they are read again too
  try{ await Promise.all([loadAll(), hooshavarLoad()]); }catch(e){ console.error('vault: load after opening', e); }
  finally{ vault.opening = false; }
  showInfoToast(toast);
  render();
}
async function vaultUnlock(){
  if(vaultUi.busy || !vault.row || !vaultUi.pass) return;
  vaultUi.busy = true; vaultUi.error = ''; render();
  try{
    const key = await vaultUnlockByPass(vault.row, vaultUi.pass);
    await vaultKeep(vault.row, key);
  }catch(_e){
    return vaultFail('رمز صندوق درست نیست — حروف و فاصله‌ها رو یه بار دیگه نگاه کن.');
  }
  vaultOpened('صندوق روی این دستگاه باز شد.');
}
// a new رمز from the old one (open) or from the کلید نجات (forgot): only the رمز copy changes
async function vaultNewPass(byRecovery){
  if(vaultUi.busy || !vault.row) return;
  const bad = vaultPassProblem(vaultUi.pass, vaultUi.pass2);
  if(bad) return vaultFail(bad);
  if(byRecovery && !vaultRecoveryBytes(vaultUi.rec)) return vaultFail('کلید نجات ۵۲ حرفه (۱۳ دستهٔ چهارتایی) — دوباره از روی جایی که نوشتی نگاهش کن.');
  if(vaultNoNet()) return;
  vaultUi.busy = true; vaultUi.error = ''; render();
  let raw;
  try{ raw = byRecovery ? await vaultRawByRecovery(vault.row, vaultUi.rec) : await vaultRawByPass(vault.row, vaultUi.old); }
  catch(_e){ return vaultFail(byRecovery ? 'این کلید نجات با صندوقت نمی‌خونه.' : 'رمز فعلی درست نیست.'); }
  try{
    const { patch, key } = await vaultRepass(vault.row, raw, vaultUi.pass);
    const { error } = await sb.rpc('vault_set_pass', { p_pass_salt:patch.pass_salt, p_pass_iter:patch.pass_iter, p_pass_wrap:patch.pass_wrap });
    if(error) throw error;
    await vaultKeep({ ...vault.row, ...patch }, key);
  }catch(e){
    console.error('vault new pass', e && e.message);
    return vaultFail('رمز عوض نشد — اینترنتت رو چک کن و دوباره بزن.');
  }finally{ raw.fill(0); }
  if(byRecovery) vaultOpened('رمز تازه گذاشته شد و صندوق روی این دستگاه باز شد.');
  else { vaultUiReset(); showInfoToast('رمز صندوق عوض شد. دستگاه‌هایی که بازش کردن باز می‌مونن.'); }
}

function vaultBody(){
  const st = vault.status;
  const pw = (id, field, label, auto) => `<input type="password" id="${id}" dir="auto" autocomplete="${auto}" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="${label}" placeholder="${label}" value="${ea(vaultUi[field])}" oninput="vaultUi.${field}=this.value" class="${inputCls}">`;
  const err = vaultUi.error ? `<p class="text-xs font-bold text-rose-400" role="alert">${esc(vaultUi.error)}</p>` : '';
  const dis = vaultUi.busy ? 'disabled' : '';
  const go = (label, onclick) => dlgPrimary(vaultUi.busy ? 'صبر کن…' : label, onclick, dis);
  const back = (step) => dlgSecondary('انصراف', `vaultUiReset('${step || ''}')`, dis);
  const note = 'text-xs text-slate-300 leading-relaxed';
  const names = vaultLockedNames();
  const what = names.length ? `«${names.join('» و «')}»` : 'بخش‌های قفل‌شده';

  if(vaultUi.step === 'recovery' && vaultUi.made) return `
    <div class="space-y-4">
      <p class="${note}">این <b>کلید نجات</b>ه. اگه رمز صندوق یادت رفت، فقط با این برمی‌گرده. همین یه بار نشون داده می‌شه — روی کاغذ بنویسش و یه جای امن نگه دار، جدا از همین گوشی:</p>
      <button type="button" onclick="vaultCopyRecovery()" aria-label="کپی کلید نجات" class="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-sm font-black text-slate-200 flex items-center justify-between gap-3" dir="ltr"><span class="text-left">${esc(vaultUi.made.recovery)}</span>${fa('copy', 'text-slate-500 shrink-0')}</button>
      <p class="${note}">اگه هم رمز و هم این کلید گم بشن، ${esc(what)} دیگه باز نمی‌شه؛ هیچ‌کس، حتی Claude، راهی بهش نداره.</p>
      <input type="text" id="vault-confirm" dir="ltr" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="9" aria-label="چهار حرف آخر کلید نجات" placeholder="۴ حرف آخرش رو بنویس" value="${ea(vaultUi.confirm)}" oninput="vaultUi.confirm=this.value" onkeydown="if(event.key==='Enter'){event.preventDefault(); vaultMakeFinish();}" class="${inputCls} text-center font-black tracking-widest">
      ${err}
      <div class="flex gap-3">${go('نوشتمش، بساز', 'vaultMakeFinish()')}${back()}</div>
    </div>`;
  if(vaultUi.step === 'create') return `
    <div class="space-y-4">
      <p class="${note}">یه جمله که فقط خودت می‌دونی (دست‌کم ${toFaDigits(VAULT_MIN_PASS)} حرف). روی هر دستگاه یه بار می‌خوادش.</p>
      ${pw('vault-pass', 'pass', 'رمز صندوق', 'new-password')}
      ${pw('vault-pass2', 'pass2', 'دوباره همون رمز', 'new-password')}
      ${err}
      <div class="flex gap-3">${go('ادامه', 'vaultMakeStart()')}${back()}</div>
    </div>`;
  if(st === 'locked' && vaultUi.step === 'forgot') return `
    <div class="space-y-4">
      <input type="text" id="vault-rec" dir="ltr" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="کلید نجات" placeholder="کلید نجات" value="${ea(vaultUi.rec)}" oninput="vaultUi.rec=this.value" class="${inputCls} font-black">
      ${pw('vault-pass', 'pass', 'رمز تازهٔ صندوق', 'new-password')}
      ${pw('vault-pass2', 'pass2', 'دوباره رمز تازه', 'new-password')}
      ${err}
      <div class="flex gap-3">${go('باز کن', 'vaultNewPass(true)')}${back()}</div>
    </div>`;
  if(st === 'locked') return `
    <div class="space-y-4">
      ${pw('vault-unlock', 'pass', 'رمز صندوق', 'current-password').replace('<input ', `<input onkeydown="if(event.key==='Enter'){event.preventDefault(); vaultUnlock();}" `)}
      ${err}
      <div class="flex gap-3">${go('باز کن', 'vaultUnlock()')}<button type="button" ${dis} onclick="vaultUiReset('forgot'); focusEl('vault-rec')" class="px-4 py-3 text-[11px] font-black text-slate-500 hover:text-slate-300 transition-colors">رمز یادم نیست</button></div>
    </div>`;
  if(st === 'open' && vaultUi.step === 'change') return `
    <div class="space-y-4">
      ${pw('vault-old', 'old', 'رمز فعلی صندوق', 'current-password')}
      ${pw('vault-pass', 'pass', 'رمز تازه', 'new-password')}
      ${pw('vault-pass2', 'pass2', 'دوباره رمز تازه', 'new-password')}
      ${err}
      <div class="flex gap-3">${go('عوض کن', 'vaultNewPass(false)')}${back()}</div>
    </div>`;
  if(st === 'open') return `
    <div class="flex items-center justify-between gap-4">
      <div><p class="text-sm font-black text-slate-200">روی این دستگاه بازه</p><p class="text-[10px] text-slate-600">${names.length ? `قفل‌شده روی سرور: ${esc(what)}` : 'هنوز هیچ بخشی قفل نشده'}</p></div>
      <button type="button" onclick="vaultUiReset('change'); focusEl('vault-old')" class="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl text-[10px] font-black shrink-0">عوض کردن رمز</button>
    </div>`;
  if(st === 'none') return `
    <div class="flex items-center justify-between gap-4">
      <div><p class="text-sm font-black text-slate-200">هنوز ساخته نشده</p><p class="text-[10px] text-slate-600">${names.length ? `با صندوق، متن ${esc(what)} روی سرور قفل می‌شه و فقط دستگاه‌هایی که رمزش رو زدن می‌خوننش` : 'با صندوق، بخش‌های قفل‌شده فقط روی دستگاه‌های خودت خونده می‌شن'}</p></div>
      <button type="button" onclick="vaultUiReset('create'); focusEl('vault-pass')" class="px-4 py-2 bg-indigo-600 text-white rounded-xl text-[10px] font-black shrink-0">ساختن صندوق</button>
    </div>`;
  return `<p class="text-[10px] text-slate-500">${navigator.onLine ? 'صبر کن…' : 'یه بار با اینترنت باز کن تا وضعیت صندوق معلوم بشه.'}</p>`;
}
function vaultSection(mobile){
  if(IN_TV_APP || IN_WIDGET_APP) return '';
  const body = (vault.status === 'locked' && !vaultUi.step ? `<p class="text-sm font-black text-slate-200 mb-4">روی این دستگاه بسته‌ست</p>` : '') + vaultBody()
    + (vaultUi.step ? '' : widgetKeyRow(mobile)); // the app's widgets: their own copy of the key (ui-widget.js)
  if(mobile) return `
    <section id="vault-settings">
      <h3 class="text-[10px] font-black text-slate-600 uppercase tracking-widest mb-3 px-1">صندوق رمزدار</h3>
      <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4">${body}</div>
    </section>`;
  return `
    <section id="vault" class="space-y-6">
      <h3 class="text-sm font-black text-white uppercase tracking-widest flex items-center gap-2">${fa('lock', 'text-indigo-500')} صندوق رمزدار</h3>
      <div class="bg-slate-950 border border-slate-800 rounded-3xl p-6">${body}</div>
    </section>`;
}
// in place of a locked page on a device that hasn't opened the vault (phone and desktop)
function vaultLockCard(name){
  // still finding out, or the key just came and the text is on its way: a short wait, no form
  if(vault.status !== 'locked' || vault.opening) return `
    <div class="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-md mx-auto flex items-center gap-3" role="status">
      <div class="w-10 h-10 shrink-0 bg-indigo-600/10 text-indigo-400 rounded-xl flex items-center justify-center">${fa('lock', 'text-sm')}</div>
      <div><p class="text-sm font-black text-slate-200">«${esc(name)}»</p><p class="text-[10px] text-slate-500">${navigator.onLine || vault.opening ? 'صبر کن…' : 'یه بار با اینترنت باز کن تا نشونش بده.'}</p></div>
    </div>`;
  return `
    <div class="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-5 max-w-md mx-auto">
      <div class="flex items-center gap-3">
        <div class="w-10 h-10 shrink-0 bg-indigo-600/10 text-indigo-400 rounded-xl flex items-center justify-center">${fa('lock', 'text-sm')}</div>
        <div><p class="text-sm font-black text-slate-200">«${esc(name)}» روی این دستگاه قفله</p><p class="text-[10px] text-slate-500">رمز صندوق رو یه بار بزن تا روی این دستگاه باز بمونه.</p></div>
      </div>
      ${vaultBody()}
    </div>`;
}

/* ---------- «اجازهٔ هوش» (docs/security.md مرحلهٔ ۳، sql/ai_access.sql، vault.js VAULT_AI_AREAS) ----------
   One choice per area for every connected AI: closed, it only reads, or it reads and writes. Opening an area takes it
   out of the vault (its text goes back readable on the server, vaultUnsealSoon) and closing locks it again
   (vaultSealSoon) — both need this device to hold the key, so a device that hasn't opened the vault only shows them.
   An AI's own access lasts 30 days from when it was let in (oauth-consent.html). */
const aiUi = { busy:'' };
const AI_LEVELS = [['none', 'بسته'], ['read', 'ببینه'], ['write', 'بنویسه']];
async function aiAccessSet(area, level){
  const spec = VAULT_AI_AREAS[area];
  const was = vault.ai[area] || 'none';
  if(!spec || aiUi.busy || was === level || (spec.readOnly && level === 'write')) return;
  if(vault.status !== 'open' && vault.status !== 'none') return showSaveError('اول صندوق رو روی همین دستگاه باز کن.');
  if(!navigator.onLine) return showSaveError('اول اینترنت رو وصل کن.');
  if(was === 'none' && vault.status === 'open' && !confirm(`«${spec.label}» برای هوش باز بشه؟ متنش از صندوق درمیاد و روی سرور خوانا می‌شه، تا وقتی دوباره ببندیش.`)) return;
  aiUi.busy = area;
  render();
  try{
    // the server first: it lets the readable text in only while the area is open, and wants it sealed once closed
    const { error } = await sb.from('ai_access').upsert({ user_id: vault.uid, area, level, updated_at: new Date().toISOString() }, { onConflict:'user_id,area' });
    if(error) throw error;
    vaultAiSet({ ...vault.ai, [area]: level });
    try{ await vaultLocalPut(vault.uid, { row: vault.row, key: vault.key, ai: vault.ai }); }catch(_e){}
    await vaultUnsealSoon();
    await vaultSealSoon();
    showInfoToast(level === 'none' ? `«${spec.label}» دوباره قفل شد.` : level === 'read' ? `هوش حالا «${spec.label}» رو می‌بینه.` : `هوش حالا «${spec.label}» رو می‌بینه و عوض می‌کنه.`);
  }catch(e){
    console.error('ai access', e && e.message);
    showSaveError('نشد — اینترنتت رو چک کن و دوباره امتحان کن.');
  }
  aiUi.busy = '';
  render();
}
function aiAccessBody(){
  if(IN_TV_APP || IN_WIDGET_APP) return '';
  const can = vault.status === 'open' || vault.status === 'none';
  const rows = Object.entries(VAULT_AI_AREAS).map(([area, spec]) => {
    const cur = vault.ai[area] || 'none';
    const busy = aiUi.busy === area;
    const opts = AI_LEVELS.filter(([lv]) => !(spec.readOnly && lv === 'write')).map(([lv, name]) => {
      const on = cur === lv;
      return `<button type="button" ${!can || aiUi.busy ? 'disabled' : ''} aria-pressed="${on}" onclick="aiAccessSet('${area}', '${lv}')"
        class="px-2.5 py-1.5 rounded-lg text-[10px] font-black transition-all ${on ? (lv === 'none' ? 'bg-slate-800 text-slate-200' : 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/20') : 'text-slate-500'} ${!can && !on ? 'opacity-50' : ''}">${name}</button>`;
    }).join('');
    return `
      <div class="flex items-center justify-between gap-3 py-2.5 border-b border-slate-800/50 last:border-0">
        <p class="text-xs font-black text-slate-200">${esc(spec.label)}${busy ? ' <span class="text-[10px] text-slate-500 font-bold">صبر کن…</span>' : ''}</p>
        <div class="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-xl p-1 shrink-0">${opts}</div>
      </div>`;
  }).join('');
  return `
    <p class="text-[10px] text-slate-500 leading-relaxed mb-2">${can ? 'بخشی که برای هوش باز کنی از صندوق درمیاد و روی سرور خوانا می‌شه.' : 'برای عوض کردنش اول صندوق رو روی همین دستگاه باز کن.'}</p>
    <div>${rows}</div>`;
}
