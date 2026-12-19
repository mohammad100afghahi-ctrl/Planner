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
