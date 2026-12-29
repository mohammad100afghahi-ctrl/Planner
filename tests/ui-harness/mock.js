/* Local-only stand-in for supabase-js. Reads come from window.FIXTURE, writes are
   recorded in window.__writes and never leave the page. */
(function(){
  const opts = window.__MOCK_OPTS || {};
  const writes = window.__writes = [];
  const session = { access_token:'mock-token', user:{ id:'mock-user', email:'user@example.com' } };
  const signedIn = opts.login !== '1';
  // app=android: look like the installed Android app (Chrome UA + standalone display), so app-only rows like «قفل» show
  if(opts.app === 'android'){
    Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (Linux; Android 16; SM-S938B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36' });
    const mm = window.matchMedia.bind(window);
    window.matchMedia = q => /display-mode:\s*standalone/.test(q) ? { matches:true, media:q, onchange:null, addEventListener(){}, removeEventListener(){}, addListener(){}, removeListener(){} } : mm(q);
    // the phone's side of «قفل» (android/…/lock/LockOps.kt), in memory; phone=0 = an app that never connects
    if(opts.phone !== '0') window.addEventListener('load', () => setTimeout(fakePhone, 300));
  }
  // app=tv: look like the Google TV app (android/tv: WebView + MadarTV in the user agent); open at 960×540
  if(opts.app === 'tv'){
    Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (Linux; Android 14; BRAVIA) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/133.0.0.0 Mobile Safari/537.36 MadarTV/1' });
    if(opts.tvapp !== '0' && !window.MadarTV) fakeTvApp(); // tvapp=0 = the 1.0 app, with no MadarTV bridge; the real app (emulator) brings its own
  }
  // app=widget: the phone app's hidden page for its widgets (android/app …/widget/WidgetPage, ui-widget.js).
  // wtick=<taskId>:<0|1> and wadd=<text> are the widget's job; window.__widget = what the page sent back
  if(opts.app === 'widget'){
    Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (Linux; Android 16; SM-S938B; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/133.0.0.0 Mobile Safari/537.36 MadarWidget/16' });
    if(!window.MadarWidget){
      const got = window.__widget = { calls:[] };
      const job = { ticks:[], adds:[] };
      if(opts.wtick){ const [id, d] = opts.wtick.split(':'); job.ticks.push({ id, done:d !== '0' }); }
      if(opts.wadd) job.adds.push({ id:'widget-add-1', text:opts.wadd });
      const bridge = { onmessage:null, postMessage(s){
        const m = JSON.parse(s);
        got.calls.push(m.op);
        const answer = ok => setTimeout(() => bridge.onmessage({ data:JSON.stringify({ id:m.id, ok }) }), 40);
        if(m.op === 'token') return answer({ token_hash:null });
        if(m.op === 'job') return answer(job);
        if(m.op === 'snapshot'){ got.snap = m.args.snap; got.handled = m.args.handled; return answer({}); }
        if(m.op === 'signed-out'){ got.signedOut = true; return answer({}); }
        setTimeout(() => bridge.onmessage({ data:JSON.stringify({ id:m.id, error:'unknown op' }) }), 40);
      } };
      window.MadarWidget = bridge;
    }
  }
  // the TV app's side (android/tv TvBridge), in memory. voice=<words> is what the microphone «hears»;
  // tvlockpw=1 = a password is set (a loosening then «asks» and is approved 600 ms later); tvlock=0 = service off
  function fakeTvApp(){
    const svg = (c, t) => 'data:image/svg+xml;base64,' + btoa(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" rx="12" fill="${c}"/><text x="24" y="31" font-size="20" text-anchor="middle" fill="#fff" font-family="sans-serif">${t}</text></svg>`);
    const apps = [['com.google.android.youtube.tv','YouTube','#FF0000'], ['com.netflix.ninja','Netflix','#E50914'], ['com.amazon.amazonvideo.livingroom','Prime Video','#00A8E1'],
      ['com.google.android.apps.tv.launcherx','Google TV','#4285F4'], ['com.spotify.tv.android','Spotify','#1DB954'], ['com.google.android.tv.remote.service','Remote','#5F6368'],
      ['org.videolan.vlc','VLC','#FF8800'], ['com.plexapp.android','Plex','#E5A00D'], ['com.android.vending','Play Store','#01875F']]
      .map(([pkg, label, c]) => ({ pkg, label, icon:svg(c, label[0]) }));
    const st = { service: opts.tvlock !== '0', password: opts.tvlockpw === '1', openUntil:0, resetAt:0,
      apps:['com.google.android.youtube.tv', 'com.netflix.ninja'], limitMin:120, nudgeMin:60, from:23 * 60, to:7 * 60, usedMin:47,
      // tvenglish=1: «اول انگلیسی» on (the minutes come from the page, op 'english')
      english:{ on: opts.tvenglish === '1', goal:30, rest:5, doneMin:0, restNext:null } };
    const tvEn = () => ({ on:st.english.on, goal:st.english.goal, rest:st.english.rest, doneMin:st.english.doneMin, restToday:false,
      closed: st.english.on && st.english.doneMin < st.english.goal, ...(st.english.restNext != null ? { restNext:st.english.restNext, restFrom:'2026-12-19' } : {}) });
    const snap = () => ({ service:st.service, running:st.service, password:st.password, waitMs:0, resetAt:st.resetAt, now:Date.now(), openUntil:st.openUntil,
      apps:st.apps.map(p => ({ pkg:p, label:(apps.find(a => a.pkg === p) || { label:p }).label })), limitMin:st.limitMin, nudgeMin:st.nudgeMin, from:st.from, to:st.to, usedMin:st.usedMin, english:tvEn() });
    const looser = a => (a.apps && st.apps.some(p => !a.apps.includes(p))) || (a.limitMin !== undefined && st.limitMin > 0 && (a.limitMin === 0 || a.limitMin > st.limitMin)) ||
      ((a.from !== undefined || a.to !== undefined) && st.from >= 0 && (a.from < 0 || a.from > st.from || a.to < st.to));
    const bridge = { onmessage:null, log:[], postMessage(raw){
      const m = JSON.parse(raw); bridge.log.push(m);
      const answer = ok => setTimeout(() => bridge.onmessage && bridge.onmessage({ data:JSON.stringify({ id:m.id, ok }) }), 60);
      const event = name => setTimeout(() => bridge.onmessage && bridge.onmessage({ data:JSON.stringify({ event:name }) }), 600);
      const a = m.args || {};
      switch(m.op){
        case 'hello': return answer({ version:3, voice:true, record: opts.tvrec !== '0', lock:true, english:true });
        case 'english': {
          const e = st.english; window.__tvEnglish = a;
          if(e.on){ e.goal = Math.max(e.goal, a.goal); if(a.rest !== e.rest) e.restNext = a.rest; } else { e.goal = a.goal; e.rest = a.rest; }
          e.doneMin = a.doneMin; return answer({});
        }
        case 'lock.english': {
          if(a.on){ Object.assign(st.english, { on:true, goal:a.goal, rest:a.rest, restNext:null }); return answer(snap()); }
          if(st.password){ event('lock'); setTimeout(() => { st.english.on = false; }, 500); return answer({ needPassword:true }); }
          st.english.on = false; return answer(snap());
        }
        case 'sync': window.__tvSync = a; return answer({});
        case 'voice': { // a few words as they come (the event «voice»), then the whole sentence
          const words = String(opts.voice || '').split(' ');
          if(opts.voice) bridge.listen = [setTimeout(() => bridge.onmessage({ data:JSON.stringify({ event:'voice', text:words.slice(0, 2).join(' ') }) }), 500)];
          else bridge.listen = [];
          bridge.listen.push(setTimeout(() => { bridge.listen = null; bridge.onmessage({ data:JSON.stringify({ id:m.id, ok: opts.voice ? { text:opts.voice } : { error:'none' } }) }); }, Number(opts.voicems) || 1500));
          bridge.listenId = m.id;
          return;
        }
        case 'record': { // 1.11: a recording (any bytes: the fake «transcribe» answers heard=…) after voicems, or at «تموم شد»
          const send = ok => { bridge.listen = null; bridge.onmessage({ data:JSON.stringify({ id:m.id, ok }) }); };
          bridge.listen = [setTimeout(() => send(opts.voice === '' ? { error:'none' } : { audio:'UklGRg==' }), Number(opts.voicems) || 1500)];
          bridge.listenId = m.id;
          bridge.finish = () => { bridge.listen.forEach(clearTimeout); send({ audio:'UklGRg==' }); };
          return;
        }
        case 'voice.finish': if(bridge.listen) setTimeout(bridge.finish, 60); return answer({});
        case 'voice.stop':
          if(bridge.listen){ bridge.listen.forEach(clearTimeout); bridge.listen = null; setTimeout(() => bridge.onmessage({ data:JSON.stringify({ id:bridge.listenId, ok:{ text:'', error:'cancel' } }) }), 60); }
          return answer({});
        case 'lock.state': return answer(snap());
        case 'lock.apps': return answer({ apps });
        case 'lock.set': {
          const apply = () => { for(const k of ['apps', 'limitMin', 'nudgeMin', 'from', 'to']) if(a[k] !== undefined) st[k] = a[k]; };
          if(st.password && looser(a)){ event('lock'); setTimeout(apply, 500); return answer({ needPassword:true }); }
          apply(); return answer(snap());
        }
        case 'lock.close': st.openUntil = 0; return answer(snap());
        case 'lock.password': setTimeout(() => { st.password = true; }, 500); event('lock'); return answer({});
        case 'lock.unpassword': setTimeout(() => { st.password = false; }, 500); event('lock'); return answer({});
        case 'lock.lost': setTimeout(() => { st.resetAt = Date.now() + 7 * 86400000; }, 500); event('lock'); return answer({});
        case 'lock.settings': st.service = true; return answer({ opened:'a11y' });
        default: return setTimeout(() => bridge.onmessage({ data:JSON.stringify({ id:m.id, error:'unknown op' }) }), 60);
      }
    } };
    window.MadarTV = bridge;
  }
  function fakePhone(){
    const svg = (c, t) => 'data:image/svg+xml;base64,' + btoa(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" rx="12" fill="${c}"/><text x="24" y="31" font-size="20" text-anchor="middle" fill="#fff" font-family="sans-serif">${t}</text></svg>`);
    const apps = [['com.anthropic.claude','Claude','#D97757'], ['com.android.chrome','Chrome','#4285F4'], ['com.instagram.android','Instagram','#C13584'],
      ['com.spotify.music','Spotify','#1DB954'], ['org.telegram.messenger','Telegram','#2AABEE'], ['com.google.android.youtube','YouTube','#FF0000'],
      ['com.android.vending','Google Play Store','#01875F']]
      .map(([pkg, label, c]) => ({ pkg, label, icon:svg(c, label[0]) }));
    const app = pkg => apps.find(a => a.pkg === pkg) || { pkg, label:pkg, icon:'' };
    const rule = (kind, target, mode, minutes = 0, from = 0, to = 0, usedMin = 0) => ({ key:kind + ':' + target, kind, target, label: kind === 'APP' ? app(target).label : target, mode, minutes, from, to, usedMin });
    const st = { service: opts.lockservice !== '0', admin: opts.lockadmin === '1', password: opts.lockpw !== '0',
      openUntil: opts.lockopen === '1' ? Date.now() + 40 * 60000 : 0, lockUntil: opts.lockphone === '1' ? Date.now() + 25 * 60000 : 0,
      resetAt: opts.lockreset === '1' ? Date.now() + 6.5 * 86400000 : 0, stops:7, always:['com.spotify.music'],
      // lockenglish=1: «اول انگلیسی» on, 12 of 30 minutes done today (android …/lock/English.kt)
      // locktop=1: set to the ten most used apps; locktop=learn: on that, but still learning (under a day counted)
      english:{ on: opts.lockenglish === '1', goal:30, rest:5, doneMs:12 * 60000, runAt:0, runMs:0, restNext:null, top: opts.locktop === '1' || opts.locktop === 'learn', count:10 },
      rules:[rule('APP','com.instagram.android','ALWAYS'), rule('APP','com.google.android.youtube','LIMIT',30,0,0,12), rule('APP','com.android.vending','ALWAYS'),
        rule('SITE','instagram.com','ALWAYS'), rule('SITE','youtube.com','LIMIT',30,0,0,31), rule('SITE','youtu.be','HOURS',0,22 * 60,7 * 60)] };
    // lockmany=1: a longer list that shares its hours (open 9 to 15), a second pair of hours, a limit and a store
    if(opts.lockmany === '1') st.rules = [...['com.instagram.android', 'org.telegram.messenger', 'com.spotify.music', 'com.anthropic.claude'].map(p => rule('APP', p, 'HOURS', 0, 15 * 60, 9 * 60)),
      ...['instagram.com', 'x.com', 'reddit.com', 'a-very-long-address.example.com'].map(h => rule('SITE', h, 'HOURS', 0, 15 * 60, 9 * 60)),
      rule('SITE','twitch.tv','HOURS',0,2 * 60,20 * 60), rule('APP','com.google.android.youtube','LIMIT',30,0,0,12), rule('SITE','youtube.com','LIMIT',30,0,0,31), rule('SITE','tiktok.com','ALWAYS'), rule('APP','com.android.vending','NO_INSTALL')];
    if(opts.lockmany === '0') st.rules = [];
    const snap = () => ({ service:st.service, admin:st.admin, password:st.password, now:Date.now(), openUntil:st.openUntil, lockUntil:st.lockUntil,
      resetAt:st.resetAt, waitMs:0, stops:st.stops, minPassword:6, rules:st.rules.map(r => ({ ...r, icon: r.kind === 'APP' ? app(r.target).icon : undefined })),
      alwaysOpen:st.always.map(app), stores:['com.android.vending', 'com.sec.android.app.samsungapps'], english:enInfo() });
    const enInfo = () => {
      const e = st.english, now = Date.now(), running = e.runAt > 0 && now - e.runAt < e.runMs;
      const doneMin = Math.floor((e.doneMs + (e.runAt ? Math.min(now - e.runAt, e.runMs) : 0)) / 60000);
      const top = e.top ? (opts.locktop === 'learn' ? { learning:true } : { apps:['com.instagram.android', 'org.telegram.messenger', 'com.google.android.youtube', 'com.anthropic.claude', 'com.android.chrome'].map(app) }) : {};
      return { on:e.on, goal:e.goal, rest:e.rest, doneMin, restToday:false, closed: e.on && doneMin < e.goal, running, top:!!e.top, count:e.count,
        ...(Number(opts.lockver) < 29 ? { count:undefined } : { counts:[5, 10, 15, 20] }), ...top,
        ...(running ? { runEndsAt:e.runAt + e.runMs } : {}), ...(e.restNext != null ? { restNext:e.restNext, restFrom:'2026-12-19' } : {}) };
    };
    const enStop = () => { const e = st.english; if(e.runAt){ e.doneMs += Math.min(Date.now() - e.runAt, e.runMs); e.runAt = 0; e.runMs = 0; } };
    const enSync = a => { const e = st.english; if(!e.on){ e.goal = a.goal; e.rest = a.rest; return; } e.goal = Math.max(e.goal, a.goal); e.restNext = a.rest === e.rest ? null : a.rest; };
    let pending = null;
    // every loosening asks for the password on its own (LockOps.gate)
    const gate = (op, needed, _always, fn) => {
      if(!needed || !st.password){ pending = null; fn(); return snap(); }
      pending = { op, fn };
      return { needPassword:true, waitMs:0 };
    };
    const same = (a, b) => ['mode','minutes','from','to'].every(k => a[k] === b[k]);
    const loosens = (o, n) => !o ? false : !n ? true : (same(o, n) || n.mode === 'ALWAYS') ? false : (o.mode === 'LIMIT' && n.mode === 'LIMIT') ? n.minutes > o.minutes : true;
    const fail = m => { throw new Error(m); };
    const host = t => { const h = String(t || '').trim().toLowerCase().replace(/^[a-z]+:\/\//, '').split(/[/?#]/)[0].replace(/^www\./, '').replace(/^m\./, ''); return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(h) ? h : fail('مثل youtube.com'); };
    function run(op, a){
      if(op === 'state') return snap();
      if(op === 'apps') return { apps };
      if(op === 'site'){ const h = host(a.text); if(st.rules.some(r => r.key === 'SITE:' + h)) fail('این سایت توی فهرست هست'); return { host:h }; }
      if(op === 'rule.put'){
        const n = { ...a.rule, target: a.rule.kind === 'SITE' ? host(a.rule.target) : a.rule.target };
        // the label comes from the phone, not the page
        const nr = rule(n.kind, n.target, n.mode, n.mode === 'LIMIT' ? n.minutes : 0, n.mode === 'HOURS' ? n.from : 0, n.mode === 'HOURS' ? n.to : 0);
        const old = a.isNew ? null : st.rules.find(r => r.key === nr.key);
        if(!old && st.rules.some(r => r.key === nr.key)) fail(n.kind === 'APP' ? 'این اپ توی فهرست هست' : 'این سایت توی فهرست هست');
        return gate(op, loosens(old, nr), false, () => { nr.usedMin = old ? old.usedMin : 0; st.rules = st.rules.filter(r => r.key !== nr.key).concat(nr); });
      }
      // several listed rules at once, one password (LockOps.putRules)
      if(op === 'rules.put'){
        const ch = a.rules.map(n => { const o = st.rules.find(r => r.key === n.key) || fail('این مورد دیگه توی فهرست نیست'); return [o, { ...o, mode:n.mode, minutes:n.mode === 'LIMIT' ? n.minutes : 0, from:n.mode === 'HOURS' ? n.from : 0, to:n.mode === 'HOURS' ? n.to : 0 }]; });
        return gate(op, ch.some(([o, n]) => loosens(o, n)), false, () => { st.rules = st.rules.map(r => (ch.find(([, n]) => n.key === r.key) || [0, r])[1]); });
      }
      if(op === 'rule.remove') return gate(op, true, false, () => { st.rules = st.rules.filter(r => r.key !== a.key); });
      if(op === 'open.close'){ st.openUntil = 0; return snap(); }
      if(op === 'phone.lock'){ if(!st.service) fail('اول «اجازهٔ دیدن پنجره‌ها» رو روشن کن'); st.lockUntil = Date.now() + a.minutes * 60000; return snap(); }
      if(op === 'phone.unlock') return gate(op, true, false, () => { st.lockUntil = 0; });
      if(op === 'always.add') return gate(op, Date.now() < st.lockUntil, false, () => { (a.pkgs || [a.pkg]).forEach(p => { if(!st.always.includes(p)) st.always.push(p); }); });
      if(op === 'always.remove'){ st.always = st.always.filter(p => p !== a.pkg); return snap(); }
      if(op === 'open.for') return gate(op, true, true, () => { st.openUntil = Date.now() + a.minutes * 60000; });
      if(op === 'off') return gate(op, true, true, () => { st.admin = false; st.password = false; st.lockUntil = 0; st.resetAt = 0; });
      if(op === 'reset.cancel'){ st.resetAt = 0; return snap(); }
      if(op === 'english.on'){ if(!st.service) fail('اول «اجازهٔ دیدن پنجره‌ها» رو روشن کن'); if(st.english.on){ enSync(a); if(!a.top) st.english.top = false; return snap(); } Object.assign(st.english, { on:true, goal:a.goal, rest:a.rest, restNext:null, top:!!a.top, count:a.count || 10 }); return snap(); }
      // fewer closed (everything → the most used, or fewer of them) waits for the password (English.scopeLoosens)
      if(op === 'english.scope'){ const e = st.english, n = a.count || e.count;
        return gate(op, e.on && a.top && (!e.top || n < e.count), false, () => { e.top = !!a.top; e.count = n; }); }
      if(op === 'english.off') return gate(op, st.english.on, false, () => { st.english.on = false; st.english.restNext = null; });
      if(op === 'english.sync'){ enSync(a); return snap(); }
      if(op === 'english.start'){ enSync(a); const e = st.english; if(!(e.runAt && Date.now() - e.runAt < e.runMs)){ enStop(); e.runAt = Date.now(); e.runMs = a.minutes * 60000; } return snap(); }
      if(op === 'english.stop'){ enStop(); return snap(); }
      if(op === 'leave'){ pending = null; return snap(); }
      // the home-screen widgets (android/…/widget, ui-widget.js): the last snapshot and the session handed over
      if(op === 'widget.snapshot'){ window.__widgetSnap = a; return { needSession: opts.wsession === '0' && !window.__widgetToken }; }
      if(op === 'widget.session'){ window.__widgetToken = a.token_hash; return {}; }
      if(op === 'widget.signout'){ window.__widgetSnap = null; window.__widgetToken = null; return {}; }
      fail('unknown op ' + op);
    }
    const ch = new MessageChannel();
    const push = done => setTimeout(() => ch.port1.postMessage(JSON.stringify({ type:'state', data:snap(), done })), 50);
    ch.port1.onmessage = e => {
      const { id, op, args } = JSON.parse(e.data);
      let reply;
      try{ reply = { id, ok:true, data:run(op, args || {}) }; }catch(err){ reply = { id, ok:false, error:err.message }; }
      window.__lockOps = (window.__lockOps || []).concat(op);
      // like LockBridge.send: a long answer (the app list) in pieces, here last piece first
      const s = JSON.stringify(reply), PIECE = 2000;
      const cut = [];
      for(let at = 0; at < s.length; at += PIECE) cut.push(s.slice(at, at + PIECE));
      const part = ++parts;
      setTimeout(() => cut.length < 2 ? ch.port1.postMessage(s)
        : cut.map((data, i) => ({ type:'part', part, i, n:cut.length, data })).reverse().forEach(m => ch.port1.postMessage(JSON.stringify(m))), 30);
    };
    let parts = 0;
    // madar://lock/<path>: the phone's own pages; the password one says yes straight away
    window.__lockOpen = path => {
      window.__lockOpened = (window.__lockOpened || []).concat(path);
      if(path === 'password' && pending){ const p = pending; pending = null; p.fn(); push(p.op); }
      if(path === 'reset' && st.password && !st.resetAt){ st.resetAt = Date.now() + 7 * 86400000; push(); }
      if(path === 'new-password'){ st.password = true; push(); }
      if(path === 'a11y'){ st.service = true; push(); }
      if(path === 'admin'){ st.admin = true; push(); }
    };
    // like Chrome: the port in an empty message, then a hello over it
    window.postMessage('', '*', [ch.port2]);
    ch.port1.postMessage(JSON.stringify({ type:'hello', version: Number(opts.lockver) || 38 })); // lockver=37: before the same hours for many rules at once; lockver=27: an app from before picking many apps at once; 28: before picking how many «اپ‌های پرکار»
  }
  /* صندوق رمزدار (vault.js): vault=none (default) | locked | open. locked/open: the account has a vault
     whose رمز is «رمز آزمایشی صندوق مدار» (window.__vaultRecovery = its کلید نجات) and the fixture's
     locked columns arrive sealed; open: this device has its key too. The device's key store starts empty. */
  const VAULT_TEST_PASS = 'رمز آزمایشی صندوق مدار';
  const vaultStoreGone = new Promise(ok => { try{ const r = indexedDB.deleteDatabase('madar-vault'); r.onsuccess = r.onerror = r.onblocked = () => ok(); }catch(_e){ ok(); } });
  const vaultPrep = (async () => {
    await vaultStoreGone;
    if(opts.vault !== 'locked' && opts.vault !== 'open') return;
    if(document.readyState === 'loading') await new Promise(ok => document.addEventListener('DOMContentLoaded', ok));
    const V = window.MadarVault;
    const made = await V.create(VAULT_TEST_PASS);
    window.__vaultRecovery = made.recovery;
    window.FIXTURE.tables.vault_keys = [{ user_id:'mock-user', ...made.row }];
    // rows of a locked table, and the ones embedded in them (an idea's pictures: idea_images inside ideas)
    const sealRow = async (t, row) => {
      const spec = V.FIELDS[t];
      for(const c of spec.cols) if(typeof row[c] === 'string' || typeof row[c] === 'number') row[c] = await V.seal(made.key, String(row[c]), V.aad(t, c, spec.key ? row[spec.key] : null));
      for(const k of Object.keys(row)) if(k !== t && V.FIELDS[k] && Array.isArray(row[k])) for(const r of row[k]) await sealRow(k, r);
    };
    for(const t of Object.keys(V.FIELDS)) for(const row of window.FIXTURE.tables[t] || []) await sealRow(t, row);
    if(opts.vault === 'open') await vaultLocalPut('mock-user', { row:window.FIXTURE.tables.vault_keys[0], key:made.key });
  })().catch(e => console.error('mock vault', e));
  /* vaultlate=<ms>: the server's answer about the vault (vault_keys) comes that much later, so rows of the
     locked sections arrive before the device knows whether it can read them.
     oldsnap=1: the device copy (offline snapshot) was kept by a site from before the vault and holds sealed
     text as it came; the page paints it first (paintLocalCopyEarly), like the installed app does.
     window.__sealedShown: every moment sealed text (v1:…) was on the page — must stay empty.
     window.__rtFire(table, 'INSERT'|'UPDATE'|'DELETE', { new, old }): a realtime change, as the server sends it. */
  const fakeSealed = () => 'v1:' + btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(44))));
  if(opts.oldsnap === '1') window.__oldSnapReady = new Promise(ok => {
    const req = indexedDB.open('medar-offline', 1);
    req.onupgradeneeded = () => { req.result.createObjectStore('outbox', { keyPath:'seq' }); req.result.createObjectStore('kv'); };
    req.onerror = () => ok();
    req.onsuccess = () => {
      const t = req.result.transaction('kv', 'readwrite');
      t.objectStore('kv').put({ savedAt: Date.now() - 3600000, tasks: [], tags: [],
        motherItems: [{ id:'m1', kind:'do', category:fakeSealed(), body:fakeSealed(), createdAt:'2026-11-19T06:00:00.000Z' },
                      { id:'m2', kind:'dont', category:fakeSealed(), body:fakeSealed(), createdAt:'2026-11-19T06:00:01.000Z' }],
        motherSettings: { why:fakeSealed(), remindDays:[0,1,2,3,4,5,6], showOnToday:true, push:true } }, 'snapshot');
      t.oncomplete = t.onerror = () => { req.result.close(); ok(); };
    };
  });
  window.__sealedShown = [];
  document.addEventListener('DOMContentLoaded', () => {
    const app = document.getElementById('app');
    const look = () => { const m = /v1:[A-Za-z0-9+/]{37,}/.exec(app.innerHTML); if(m) window.__sealedShown.push({ at: Date.now(), view: window.state && state.view, what: m[0].slice(0, 24) }); };
    new MutationObserver(look).observe(app, { subtree:true, childList:true, characterData:true, attributes:true });
  });
  const realtime = [];
  window.__rtFire = (tbl, event, payload) => realtime.filter(h => h.table === tbl && h.event === event).forEach(h => h.cb(payload));
  function table(name){ return (window.FIXTURE.tables[name] || []); }
  // keep=1: a preview the user plays with — what is written to these tables stays, also after a reload
  const KEPT = ['tools', 'tool_entries', 'tasks'], KEEP_KEY = 'madar-preview-v1';
  function keepWrite(name, op, payload, filters){
    if(!KEPT.includes(name)) return;
    const t = window.FIXTURE.tables, hit = r => filters.every(([k, v]) => Array.isArray(v) ? v.includes(r[k]) : r[k] === v);
    if(op === 'insert') t[name] = [...(t[name] || []), ...[].concat(payload).map(p => ({ created_at:new Date().toISOString(), ...(name === 'tasks' ? { subtasks:[], task_tags:[] } : {}), ...p }))];
    if(op === 'update') (t[name] || []).filter(hit).forEach(r => Object.assign(r, payload));
    if(op === 'delete'){
      const gone = t[name].filter(hit).map(r => r.id);
      t[name] = t[name].filter(r => !hit(r));
      if(name === 'tools') t.tool_entries = t.tool_entries.filter(r => !gone.includes(r.tool_id));
    }
    localStorage.setItem(KEEP_KEY, JSON.stringify(Object.fromEntries(KEPT.map(k => [k, t[k]]))));
  }
  function chain(name){
    let op = 'select', payload = null, single = null; const filters = [];
    const q = {
      select(){ return q; }, order(){ return q; }, limit(){ return q; }, range(){ return q; }, is(){ return q; }, lt(){ return q; },
      eq(k, v){ filters.push([k, v]); return q; }, in(k, v){ filters.push([k, v]); return q; },
      insert(p){ op = 'insert'; payload = p; return q; },
      update(p){ op = 'update'; payload = p; return q; },
      upsert(p){ op = 'upsert'; payload = p; return q; },
      delete(){ op = 'delete'; return q; },
      maybeSingle(){ single = 'maybe'; return q; }, single(){ single = 'one'; return q; },
      async then(ok, fail){
        await vaultPrep;
        if(name === 'vault_keys' && opts.vaultlate) await new Promise(r => setTimeout(r, Number(opts.vaultlate)));
        let res;
        if(op === 'select'){
          let rows = table(name);
          filters.forEach(([k, v]) => { rows = rows.filter(r => Array.isArray(v) ? v.includes(r[k]) : r[k] === v); });
          res = { data: single ? (rows[0] || null) : rows, error: null };
        } else {
          writes.push({ table:name, op, payload, filters });
          if(opts.keep === '1') keepWrite(name, op, payload, filters);
          console.log('[mock write]', name, op, JSON.stringify(payload || filters).slice(0, 300));
          // update(…).select(): the rows it changed. __noMatch lists tables whose next update finds none (another device was first)
          const missed = op === 'update' && (window.__noMatch || []).includes(name);
          if(missed) window.__noMatch = window.__noMatch.filter(t => t !== name);
          res = { data: op === 'update' && !missed ? [{ id:(filters.find(f => f[0] === 'id') || [])[1] }] : op === 'update' ? [] : null, error: null, status:200 };
          // __failWrite lists tables whose next write the server refuses (once)
          if((window.__failWrite || []).includes(name)){ window.__failWrite = window.__failWrite.filter(t => t !== name); res = { data:null, error:{ message:'mock: write refused' }, status:500 }; }
        }
        return Promise.resolve(res).then(ok, fail);
      },
    };
    return q;
  }
  window.supabase = { createClient(){
    return {
      from: chain,
      // ورود دومرحله‌ای (ui-security.js): weak=1 = the server says this session isn't strong enough
      rpc: async (fn, args) => { if(fn === 'session_ok') return { data: opts.weak !== '1', error:null };
        // «دستگاه‌های وارد شده» (ui-security.js): a few sessions of each kind; ending takes them off the list
        if(fn === 'my_sessions'){
          const ago = m => new Date(Date.now() - m * 60000).toISOString();
          window.__sessions = window.__sessions || [
            { id:'s-me', kind:'browser', user_agent:'Mozilla/5.0 (Linux; Android 16; SM-S938B) AppleWebKit/537.36 Chrome/133.0 Mobile Safari/537.36', created_at:ago(9000), last_used:ago(0), is_current:true },
            { id:'s-mac', kind:'browser', user_agent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/133.0 Safari/537.36', created_at:ago(3000), last_used:ago(95), is_current:false },
            { id:'s-tv', kind:'tv', user_agent:'Mozilla/5.0 (Linux; Android 11) MadarTV/13', created_at:ago(500), last_used:ago(3), is_current:false },
            { id:'s-widget', kind:'widget', user_agent:'MadarWidget/16', created_at:ago(200), last_used:ago(40), is_current:false },
            { id:'s-ai', kind:'ai', client_name:'Claude', user_agent:'python-httpx', created_at:ago(20000), last_used:ago(2900), is_current:false },
          ];
          return { data: window.__sessions, error:null };
        }
        if(fn === 'vault_init'){
          writes.push({ rpc:fn, args });
          window.FIXTURE.tables.vault_keys = [{ user_id:'mock-user', pass_salt:args.p_pass_salt, pass_iter:args.p_pass_iter, pass_wrap:args.p_pass_wrap, rec_wrap:args.p_rec_wrap, check_value:args.p_check_value }];
          return { data:null, error:null };
        }
        if(fn === 'vault_set_pass'){
          writes.push({ rpc:fn, args });
          Object.assign(window.FIXTURE.tables.vault_keys[0], { pass_salt:args.p_pass_salt, pass_iter:args.p_pass_iter, pass_wrap:args.p_pass_wrap });
          return { data:null, error:null };
        }
        if(fn === 'end_sessions'){ writes.push({ rpc:fn, args }); window.__sessions = (window.__sessions || []).filter(s => !args.p_ids.includes(s.id)); return { data:args.p_ids.length, error:null }; } writes.push({ rpc:fn, args }); return fn === 'backup_now' ? { data:{ app:'madar', created_at:new Date().toISOString(), tables:{} }, error:null } : { data:'pre-id', error:null }; },
      auth: {
        storageKey: 'sb-mock-auth',
        onAuthStateChange(cb){ window.__authCb = cb; setTimeout(() => cb(signedIn ? 'SIGNED_IN' : 'INITIAL_SESSION', signedIn ? session : null), 0); return { data:{ subscription:{ unsubscribe(){} } } }; },
        getSession: async () => { await vaultPrep; return { data:{ session: signedIn ? session : null } }; },
        getUser: async () => ({ data:{ user: signedIn ? session.user : null } }),
        refreshSession: async () => ({ data:{ session } }),
        signOut: async () => ({ error:null }),
        signInWithPassword: async () => ({ error:{ message:'invalid login (mock)' } }),
        verifyOtp: async (args) => { writes.push({ verifyOtp:args }); return { error:{ message:'no sign-in in the harness (mock)' } }; },
        /* ورود دومرحله‌ای: mfa=on = turned on, mfa=step = turned on and this session still needs the code.
           The right code is 123456; enroll hands out a fake QR and key */
        mfa: {
          _on: opts.mfa === 'on' || opts.mfa === 'step', _aal: opts.mfa === 'step' ? 'aal1' : 'aal2', _pending: null,
          async listFactors(){
            const v = this._on ? [{ id:'mock-factor', factor_type:'totp', status:'verified', friendly_name:'Madar' }] : [];
            return { data:{ totp:v, all: this._pending ? [...v, this._pending] : v }, error:null };
          },
          async getAuthenticatorAssuranceLevel(){ return { data:{ currentLevel:this._aal, nextLevel:this._on ? 'aal2' : 'aal1' }, error:null }; },
          async enroll(p){
            writes.push({ mfa:'enroll', p });
            this._pending = { id:'mock-new-factor', factor_type:'totp', status:'unverified' };
            const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="white"/><rect x="1" y="1" width="3" height="3"/><rect x="5" y="4" width="2" height="3"/></svg>';
            return { data:{ id:'mock-new-factor', type:'totp', totp:{ qr_code:'data:image/svg+xml;utf-8,' + svg, secret:'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP', uri:'otpauth://totp/Madar' } }, error:null };
          },
          async challengeAndVerify({ factorId, code }){
            writes.push({ mfa:'verify', factorId, code });
            if(code !== '123456') return { error:{ message:'Invalid TOTP code entered' } };
            if(factorId === 'mock-new-factor'){ this._pending = null; this._on = true; }
            this._aal = 'aal2';
            setTimeout(() => window.__authCb && window.__authCb('MFA_CHALLENGE_VERIFIED', session), 0);
            return { data:{}, error:null };
          },
          async unenroll({ factorId }){
            writes.push({ mfa:'unenroll', factorId });
            if(factorId === 'mock-factor') this._on = false; else this._pending = null;
            return { data:{}, error:null };
          },
        },
      },
      channel(){ const c = { state:'joined', on(_kind, f, cb){ if(f && f.table) realtime.push({ table:f.table, event:f.event, cb }); return c; }, subscribe(){ return c; } }; return c; },
      removeChannel(){},
      functions: { invoke: async () => ({ data:{ text: window.FIXTURE.encouragement }, error:null }) },
    };
  }};
  // the microphone (ui-voice.js): a tone from an AudioContext instead of the real one (no prompt, works headless).
  // It «talks» like a person: 1.6 s of voice, 0.9 s of pause, again and again — so each pause ends a phrase.
  // micms=… : the microphone takes that long to open (a phone's does), to see the button's «opening» pulse
  if(navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => {
    if(opts.micms) await new Promise(ok => setTimeout(ok, Number(opts.micms)));
    const ac = new AudioContext(), osc = ac.createOscillator(), amp = ac.createGain(), dest = ac.createMediaStreamDestination();
    osc.frequency.value = 180; osc.connect(amp); amp.connect(dest);
    const t0 = ac.currentTime;
    for(let k = 0; k < 60; k++){ amp.gain.setValueAtTime(0.25, t0 + k * 2.5); amp.gain.setValueAtTime(0.0005, t0 + k * 2.5 + 1.6); }
    osc.start();
    return dest.stream;
  };
  const realFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input.url;
    if(/\/functions\/v1\//.test(url)){
      writes.push({ fn:url.split('/functions/v1/')[1], body: init && init.body });
      let body = { ok:true };
      if(url.includes('send-push')) body = { publicKey:'BPxxxx', sent:1 };
      // tv-pair (ui-tv.js): pair=approved hands the TV a token on the first poll
      // and approve wants the number the TV shows (4821); any other gets the server's "try again"
      let status = 200;
      if(url.includes('tv-pair')){
        const q = JSON.parse((init && init.body) || '{}'), a = q.action;
        body = a === 'start' ? { id:'MockPairId000000', secret:'mock-secret', code:'4821', ttl:600000 }
          : a === 'poll' ? (opts.pair === 'approved' ? { state:'approved', token_hash:'mock-hash' } : { state:'waiting' })
          : a === 'device' ? { token_hash:'mock-device-hash' }
          : a === 'approve' && q.code !== '4821' ? (status = 400, { error:'این عدد با تلویزیون نمی‌خونه — دوباره از روی صفحهٔ تلویزیون نگاهش کن.', retry:true })
          : { ok:true };
      }
      // transcribe (ui-voice.js, the TV's microphone): heard=<words> is what comes back, heard=a|b|c = the first
      // recording «a», the second «b»…; heard=! = the server says no. Each answer takes 0.9 s (transcribems=…).
      // window.transcribeLog keeps every request's mime and size, to check what the page sent.
      if(url.includes('transcribe')){
        let b = {};
        try{ b = JSON.parse(init.body); }catch(_e){}
        const log = window.transcribeLog = window.transcribeLog || [];
        log.push({ mime:b.mime, bytes:Math.round(String(b.audio || '').length * 3 / 4), head:atob(String(b.audio || '').slice(0, 16)).slice(0, 12), keys:Object.keys(b).join(','), at:Date.now() });
        window.lastTranscribe = log[log.length - 1];
        const said = String(opts.heard != null ? opts.heard : 'فردا ساعت ۵ دندون‌پزشکی').split('|');
        const text = said[Math.min(log.length - 1, said.length - 1)];
        const reply = opts.heard === '!' ? new Response(JSON.stringify({ error:'سرور تبدیل صدا الان شلوغه؛ کمی بعد دوباره بگو', kind:'rate' }), { status:502 })
          : new Response(JSON.stringify({ text }), { status:200, headers:{ 'Content-Type':'application/json' } });
        return new Promise(ok => setTimeout(() => ok(reply), Number(opts.transcribems) || 900));
      }
      return Promise.resolve(new Response(JSON.stringify(body), { status, headers:{ 'Content-Type':'application/json' } }));
    }
    if(/supabase\.co/.test(url)) return Promise.resolve(new Response('{}', { status:503 }));
    return realFetch(input, init);
  };
  // ?view=…&edit=taskId&js=… open a given screen once the app has booted
  window.addEventListener('load', () => setTimeout(() => {
    if(!signedIn) return;
    if(opts.keep === '1'){ window.enMaybeAskMisses = () => {}; state.enMissAsk = null; } // no made-up question in the user's way
    if(opts.view) state.view = opts.view;
    if(opts.edit) openTaskEditorEdit(opts.edit);
    if(opts.js) (0, eval)(opts.js);
    render();
  }, 400));
  if(opts.keep === '1'){
    try{ const kept = JSON.parse(localStorage.getItem(KEEP_KEY) || 'null'); if(kept) Object.assign(window.FIXTURE.tables, kept); }catch(_e){}
  } else try{ localStorage.clear(); }catch(_e){}
  // oldsnap: a stored login, so the page paints its device copy before the server answers
  if(opts.oldsnap === '1') try{ localStorage.setItem('sb-mock-auth', '{"mock":true}'); }catch(_e){}
})();
