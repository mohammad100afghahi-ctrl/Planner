/* ---------- صندوق رمزدار (docs/security.md، مرحلهٔ ۲) ----------
   What the server keeps of a locked column is only `v1:` + base64(iv ‖ AES-256-GCM
   ciphertext). The key that opens it (the DEK: 32 random bytes) never leaves the
   user's devices in the open: vault_keys holds it twice, sealed — once with a key
   PBKDF2-SHA256 (600 000 rounds, random salt) makes from «رمز صندوق», once with
   the «کلید نجات» (32 random bytes, shown once). A device opens it once and keeps
   it in IndexedDB as a non-extractable CryptoKey; sw.js reads it from there to
   open a notification's sealed line.

   Every value is bound to its place (AAD = table:column:id, or table:column:self
   for a one-row-per-account table), so the server can't move a value to another
   row or column without the open failing. WebCrypto only — nothing here does
   cryptography itself; base32 below is just how the recovery key is written.

   This one file is loaded three ways: by the page (index.html, before its script),
   by sw.js (importScripts — so nothing at the top level may touch window/document),
   and by tests/vault/check.mjs in Node. Review it separately from the rest (مرحلهٔ ۴). */

/* ---------- what is locked ----------
   VAULT_FIELDS: table → the columns that only travel sealed. key: the column whose
   value goes into the AAD (null = one row per account: "self"); state: the key of
   `state` the rows end up in (for «گزارش خطا»); label: what settings calls it.
   Everything else with text in it must be named below, or tests/vault/check.mjs fails:
   a new section can't be left readable by accident. */
const VAULT_FIELDS = {
  // «مادر» — the pilot (2026-12-19). The server picks the day's item from plain columns only (send-push motherItem)
  mother_care:       { key:null, cols:['why'], state:'motherSettings', label:'مادر' },
  mother_care_items: { key:'id', cols:['category', 'body'], state:'motherItems', label:'مادر' },
  // «تونستم» (2026-12-20). happened_on and tag_ids stay plain: the page sorts and filters by them
  wins:              { key:'id', cols:['title', 'hardship', 'why'], state:'wins', label:'تونستم' },
  // دفتر (was ایده‌ها)، پرامپت‌ها، پروژه‌ها (2026-12-20). doc is a note's lines, body the same as plain text. The pictures come embedded in their idea / item (select '*, idea_images(…)')
  ideas:               { key:'id', cols:['title', 'body', 'doc'], state:'ideas', label:'دفتر' },
  idea_images:         { key:'id', cols:['data_url'], state:'ideas', label:'دفتر' },
  prompts:             { key:'id', cols:['title', 'body', 'category', 'note'], state:'prompts', label:'پرامپت‌ها' },
  projects:            { key:'id', cols:['name'], state:'projects', label:'پروژه‌ها' },
  project_items:       { key:'id', cols:['body', 'note'], state:'projectItems', label:'پروژه‌ها' },
  project_item_images: { key:'id', cols:['data_url'], state:'projectItems', label:'پروژه‌ها' },
  // مالی (2026-12-20). price is text on the server since (it was numeric): the amount travels sealed too.
  // next_renewal, notify_days_before and cycle stay plain: send-push picks the day; the name it can't read goes in the push sealed
  purchases:           { key:'id', cols:['title', 'price'], state:'purchases', label:'خریدها' },
  subscriptions:       { key:'id', cols:['name', 'note'], state:'subscriptions', label:'اشتراک‌ها' },
  // هوشاور › گزارش شبانه (2026-12-20): one row a day, its place is the day. mood is text on the server since (it was
  // numeric); zero_day, tomorrow and complete stay plain. The rows live in hvNight (hooshavar-night.js), not in `state`
  hooshavar_night:     { key:'day', cols:['mood', 'did', 'step'], state:'hvNight', label:'هوشاور' },
  // انگلیسی (2026-12-20): the user's own words only. Days, times, minutes, ticks and reasons stay plain: send-push, the
  // streak and «اول انگلیسی» on the phone and the TV work with them. A ریز کار's title goes in its push sealed
  english_homework:    { key:'id', cols:['title', 'unit'], state:'englishHomework', label:'انگلیسی' },
  english_chunks:      { key:'id', cols:['title'], state:'englishChunks', label:'انگلیسی' },
  english_misses:      { key:'day', cols:['note'], state:'englishMisses', label:'انگلیسی' },
  // تعمیرات (2026-12-20). est_cost and actual_cost are text on the server now (they were numbers): the amounts travel
  // sealed too. urgency, who, status, every_months and the days stay plain: send-push picks the morning's rows by them
  // and names what it can't read sealed
  home_repairs:        { key:'id', cols:['title', 'room', 'trade', 'note', 'est_cost', 'actual_cost'], state:'homeRepairs', label:'تعمیرات' },
  home_repair_parts:   { key:'id', cols:['name'], state:'homeParts', label:'تعمیرات' },
  home_maintenance:    { key:'id', cols:['title', 'room', 'trade', 'note'], state:'homeMaint', label:'تعمیرات' },
  /* کارها (2026-12-20), the last section: titles, notes, tag names and a goal's «why». Days, times, done, minutes,
     priority and the links stay plain: send-push rings by them and the streak counts them. The server copies a
     text without being able to read it — a weekly template's into the day's task (create_reminded_recurring_task),
     a yearly task's into next year's (renew_annual_task), a legacy reminder's into its task (same id) — so such a
     copy is sealed for the row it came from: `from` names those places, the page opens it there and writes it
     again sealed for its own row (vaultSealSoon). A tag's name is shown on ideas and «تونستم» too */
  tasks:               { key:'id', cols:['title', 'notes'], state:'tasks', label:'کارها',
                         from:(r, c) => [['recurring_templates', c, r.recurring_template_id], ['tasks', c, r.annual_parent_id], ['reminders', c === 'notes' ? 'note' : c, r.legacy_reminder_id]] },
  subtasks:            { key:'id', cols:['title'], state:'tasks', label:'کارها', from:(r, c) => [['subtasks', c, r.copied_from]] },
  recurring_templates: { key:'id', cols:['title', 'notes'], state:'recurringTemplates', label:'کارها' },
  tags:                { key:'id', cols:['name'], state:'tags', label:'کارها' },
  tag_goals:           { key:'tag_id', cols:['reason'], state:'tagGoals', label:'کارها' },
  reminders:           { key:'id', cols:['title', 'note'], state:'reminders', label:'کارها' }, // the old یادآورها, before they became tasks
  // ابزارها (sql/tools.sql): a tool's name and shape, and everything written in it. when (on_day, remind_at, until, a tick's hour) and which kind stay plain
  tools:               { key:'id', cols:['name', 'config'], state:'tools', label:'ابزارها' },
  tool_entries:        { key:'id', cols:['data'], state:'toolEntries', label:'ابزارها' },
  // تلویزیون: the birthday and the town (place_lat, place_lon and birth_date are text on the server since). The TV opens
  // them with the key it got from the phone (ui-tv.js, «کلید با QR»); sleep_from and sleep_to stay plain
  tv_settings:         { key:null, cols:['birth_date', 'place_name', 'place_lat', 'place_lon'], state:'tvSettings', label:'تلویزیون' },
};
// text columns that stay readable on purpose: kinds, stages, colours, times — the server works with them
const VAULT_PLAIN = {
  mother_care_items: ['kind'], // 'do' | 'dont': the morning push says «نکن:»
  streak_settings: ['warn_time', 'ring_time', 'ring2_time'], // HH:MM: send-push and the phone's alarm work with them
  ideas: ['rev'], // a random mark of the last write (ui-notes.js)
  projects: ['color'],
  project_items: ['kind', 'stage'], // 'bug' | 'idea' | 'question', 'new' | 'ai' | 'done': the database checks them
  purchases: ['priority'], // 'high' | 'medium' | 'low'
  subscriptions: ['cycle'], // 'monthly' … 'once' | 'lifetime': send-push says «تمدید» or «پایان»
  hooshavar_night: ['tomorrow'], // 'step' | 'rest': the database checks it
  hooshavar_night_prefs: ['notify_at'], // HH:MM: send-push rings then
  english_chunks: ['skips', 'difficulty'], // [{ day, reason }] and 'easy' | 'medium' | 'hard': kinds, not words
  english_misses: ['reason'], // 'forgot' | 'tired' | 'time' | 'unsure' | 'other'
  english_sessions: ['source'], // 'timer' | 'manual': «اول انگلیسی» counts timers only
  english_settings: ['class_time', 'practice_time', 'pushed', 'class_times', 'habit_steps'], // times and days: send-push rings by them
  home_repairs: ['urgency', 'who', 'status'], // the database checks them; send-push names the urgent open ones
  home_maintenance: ['who'], // 'self' | 'pro'
  tasks: ['priority', 'difficulty', 'reminder_kind'], // kinds: the database checks them; send-push and the streak use reminder_kind
  recurring_templates: ['priority'],
  tags: ['color'], // #rrggbb
  tools: ['remind_at', 'reminded_hm', 'remind_ticks', 'kind'], // HH:MM; [{ id, at }]: a tick's random id and its hour; list or log
  tool_entries: ['ticked'], // those random ids
  reminders: ['kind'], // 'once' | 'deadline' | 'yearly' | 'always'
  tv_settings: ['sleep_from', 'sleep_to'], // no longer used (null); an older backup can still carry them
};
// still readable on the server, waiting for the user's word (docs/security.md). No AI reads either of them now («no ai»)
const VAULT_LATER = [
  'mcp_history', // copies of rows an AI changed (مرحلهٔ ۳); gone after 30 days
];
// not the user's words, or the server's own bookkeeping. vault_handoffs: the key on its way to the TV, sealed with a key
// only the TV's QR carries (ui-tv.js)
const VAULT_SYSTEM = ['vault_keys', 'backups', 'push_subscriptions', 'device_sessions', 'tv_pairings', 'vault_handoffs',
  'ai_access', 'ai_reads']; // which areas are open to AI and what an AI read: names of areas and tools, not the user's words

/* مرحلهٔ ۳ (docs/security.md, sql/ai_access.sql): the areas the user can open to AI — one choice for every AI, and
   the same areas as private.ai_area_of. An open area comes out of the vault, because an AI has to read it: the door
   lets its locked columns go as they are, sealed text a read brings is written back readable (vaultUnsealSoon), and
   closing it seals it again (vaultSealSoon). Pictures stay sealed; «مادر» and the TV's settings are never offered. */
const VAULT_AI_AREAS = {
  tasks:         { label:'کارها', tables:['tasks', 'subtasks', 'recurring_templates', 'tags', 'tag_goals'] },
  ideas:         { label:'دفتر', tables:['ideas'] },
  projects:      { label:'پروژه‌ها', tables:['projects', 'project_items'] },
  prompts:       { label:'پرامپت‌ها', tables:['prompts'] },
  purchases:     { label:'خریدها', tables:['purchases'] },
  subscriptions: { label:'اشتراک‌ها', tables:['subscriptions'] },
  repairs:       { label:'تعمیرات', tables:['home_repairs', 'home_repair_parts', 'home_maintenance'] },
  english:       { label:'انگلیسی', tables:['english_homework', 'english_chunks', 'english_misses'] },
  wins:          { label:'تونستم', tables:['wins'] },
  hooshavar:     { label:'هوشاور', tables:['hooshavar_night'], readOnly:true }, // the night reports: an AI only reads them
};

const VAULT_PREFIX = 'v1:';
const VAULT_ITER = 600000;
const VAULT_MIN_PASS = 12; // characters, after vaultNormPass
const VAULT_AAD = { pass:'vault_keys:pass_wrap:self', rec:'vault_keys:rec_wrap:self', check:'vault_keys:check_value:self' };
const VAULT_CHECK_TEXT = 'madar-vault';

/* ---------- the primitives ---------- */
const vaultEnc = new TextEncoder(), vaultDec = new TextDecoder('utf-8', { fatal:true });
const vaultSubtle = () => self.crypto.subtle;
const vaultRandom = n => self.crypto.getRandomValues(new Uint8Array(n));
function vaultB64(bytes){
  let s = '';
  for(let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function vaultUnB64(s){
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for(let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
// v1: + base64 of iv (12) ‖ text ‖ tag (16): at least 40 letters, so a note that merely starts with «v1:» isn't one
const VAULT_SEALED = /^v1:[A-Za-z0-9+/]{37,}={0,2}$/;
const vaultIsSealed = v => typeof v === 'string' && VAULT_SEALED.test(v);

async function vaultSealBytes(key, bytes, aad){
  const iv = vaultRandom(12);
  const ct = new Uint8Array(await vaultSubtle().encrypt({ name:'AES-GCM', iv, additionalData: vaultEnc.encode(aad) }, key, bytes));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv); out.set(ct, iv.length);
  return VAULT_PREFIX + vaultB64(out);
}
async function vaultOpenBytes(key, value, aad){
  if(!vaultIsSealed(value)) throw new Error('not sealed');
  const all = vaultUnB64(value.slice(VAULT_PREFIX.length));
  if(all.length < 12 + 16) throw new Error('too short');
  return new Uint8Array(await vaultSubtle().decrypt({ name:'AES-GCM', iv: all.subarray(0, 12), additionalData: vaultEnc.encode(aad) }, key, all.subarray(12)));
}
const vaultSeal = (key, text, aad) => vaultSealBytes(key, vaultEnc.encode(String(text)), aad);
const vaultOpen = async (key, value, aad) => vaultDec.decode(await vaultOpenBytes(key, value, aad));
const vaultAad = (table, col, id) => `${table}:${col}:${id == null ? 'self' : id}`;

// the DEK as the devices keep it: usable, never exportable
const vaultDekKey = raw => vaultSubtle().importKey('raw', raw, { name:'AES-GCM' }, false, ['encrypt', 'decrypt']);
const vaultRecKek = bytes => vaultSubtle().importKey('raw', bytes, { name:'AES-GCM' }, false, ['encrypt', 'decrypt']);
async function vaultPassKek(pass, salt, iter){
  const base = await vaultSubtle().importKey('raw', vaultEnc.encode(vaultNormPass(pass)), 'PBKDF2', false, ['deriveKey']);
  return vaultSubtle().deriveKey({ name:'PBKDF2', salt, iterations:iter, hash:'SHA-256' }, base, { name:'AES-GCM', length:256 }, false, ['encrypt', 'decrypt']);
}

/* «رمز صندوق» is typed on different keyboards (the phone's, a laptop's): the same words
   must give the same key. So Arabic ي/ك become Persian ی/ک, Persian and Arabic digits
   become 0-9, invisible marks (نیم‌فاصله، جهت) and short vowels go, spaces collapse and
   Latin letters count as small — a phone keyboard capitalises the first one by itself. */
function vaultNormPass(s){
  return String(s || '').normalize('NFKC')
    .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک')
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\u064b-\u065f\u0670\u0640\ufeff]/g, '')
    .replace(/\s+/g, ' ').trim().toLowerCase();
}

/* «کلید نجات»: the 32 bytes written in Crockford's base32 (no I, L, O, U), in groups
   of four — 13 groups. Reading it back forgives case, dashes, spaces, Persian digits
   and the letters people mistake for digits. */
const VAULT_B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function vaultRecoveryText(bytes){
  let bits = 0, val = 0, out = '';
  for(const b of bytes){
    val = ((val << 8) | b) & 0xffff; bits += 8;
    while(bits >= 5){ out += VAULT_B32[(val >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if(bits) out += VAULT_B32[(val << (5 - bits)) & 31];
  return out.match(/.{1,4}/g).join('-');
}
function vaultRecoveryBytes(text){
  const s = String(text || '')
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).toUpperCase()
    .replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');
  if(s.length !== 52) return null;
  let bits = 0, val = 0;
  const out = [];
  for(const ch of s){
    const v = VAULT_B32.indexOf(ch);
    if(v < 0) return null;
    val = ((val << 5) | v) & 0xffff; bits += 5;
    if(bits >= 8){ out.push((val >>> (bits - 8)) & 255); bits -= 8; }
  }
  return new Uint8Array(out.slice(0, 32));
}

/* ---------- the vault's row (vault_keys) ----------
   Making one: a fresh DEK and recovery key, both sealed copies, and a check value
   (a known text sealed with the DEK) that tells a device its key is this vault's.
   Every copy is opened once before anything is handed back. */
async function vaultCreate(pass){
  if(vaultNormPass(pass).length < VAULT_MIN_PASS) throw new Error('short pass');
  const raw = vaultRandom(32), rec = vaultRandom(32), salt = vaultRandom(16);
  const [pk, rk, key] = await Promise.all([vaultPassKek(pass, salt, VAULT_ITER), vaultRecKek(rec), vaultDekKey(raw)]);
  const row = {
    pass_salt: vaultB64(salt), pass_iter: VAULT_ITER,
    pass_wrap: await vaultSealBytes(pk, raw, VAULT_AAD.pass),
    rec_wrap: await vaultSealBytes(rk, raw, VAULT_AAD.rec),
    check_value: await vaultSeal(key, VAULT_CHECK_TEXT, VAULT_AAD.check),
  };
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  if(!same(await vaultOpenBytes(pk, row.pass_wrap, VAULT_AAD.pass), raw)
    || !same(await vaultOpenBytes(rk, row.rec_wrap, VAULT_AAD.rec), raw)
    || await vaultOpen(key, row.check_value, VAULT_AAD.check) !== VAULT_CHECK_TEXT) throw new Error('self-check failed');
  raw.fill(0);
  const recovery = vaultRecoveryText(rec);
  rec.fill(0);
  return { row, key, recovery };
}
// is this key the one that row was made with
async function vaultKeyFits(row, key){
  try{ return await vaultOpen(key, row.check_value, VAULT_AAD.check) === VAULT_CHECK_TEXT; }catch(_e){ return false; }
}
// the DEK's bytes from either copy; a wrong رمز or کلید fails GCM's check and throws
async function vaultRawByPass(row, pass){
  const kek = await vaultPassKek(pass, vaultUnB64(row.pass_salt), row.pass_iter);
  return vaultOpenBytes(kek, row.pass_wrap, VAULT_AAD.pass);
}
async function vaultRawByRecovery(row, text){
  const bytes = vaultRecoveryBytes(text);
  if(!bytes) throw new Error('bad recovery text');
  return vaultOpenBytes(await vaultRecKek(bytes), row.rec_wrap, VAULT_AAD.rec);
}
async function vaultKeyFromRaw(row, raw){
  const key = await vaultDekKey(raw);
  if(!await vaultKeyFits(row, key)) throw new Error('key does not fit');
  return key;
}
const vaultUnlockByPass = async (row, pass) => { const raw = await vaultRawByPass(row, pass); try{ return await vaultKeyFromRaw(row, raw); }finally{ raw.fill(0); } };
// a new رمز: only the passphrase copy changes; the recovery copy is never rewritten
async function vaultRepass(row, raw, newPass){
  if(vaultNormPass(newPass).length < VAULT_MIN_PASS) throw new Error('short pass');
  const salt = vaultRandom(16);
  const kek = await vaultPassKek(newPass, salt, VAULT_ITER);
  const patch = { pass_salt: vaultB64(salt), pass_iter: VAULT_ITER, pass_wrap: await vaultSealBytes(kek, raw, VAULT_AAD.pass) };
  const back = await vaultOpenBytes(kek, patch.pass_wrap, VAULT_AAD.pass);
  if(back.length !== raw.length || back.some((x, i) => x !== raw[i])) throw new Error('self-check failed');
  return { patch, key: await vaultKeyFromRaw(row, raw) };
}

/* ---------- handing the key to a device that can't type the رمز well ----------
   The TV (a QR the phone scans) and the phone's hidden widget page (the app's own channel) get the DEK's
   bytes from a page where the رمز was just typed. On its way through the server (vault_handoffs) it is sealed
   with a one-time key the server never sees: it is only in the QR. base64url, for addresses and the channel. */
const vaultB64url = bytes => vaultB64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const vaultUnB64url = s => vaultUnB64(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4));
const vaultBoxSeal = async (oneTime, raw, aad) => vaultSealBytes(await vaultRecKek(oneTime), raw, aad);
const vaultBoxOpen = async (oneTime, box, aad) => vaultOpenBytes(await vaultRecKek(oneTime), box, aad);

/* ---------- the key on this device (IndexedDB «madar-vault») ----------
   One record per account: { row, key } — row = the vault_keys row last seen (null =
   the account has no vault), key = the CryptoKey once this device opened it. */
const VAULT_DB = 'madar-vault';
function vaultDb(){
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(VAULT_DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('keys');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function vaultDbRun(mode, fn){
  const db = await vaultDb();
  try{
    return await new Promise((resolve, reject) => {
      const t = db.transaction('keys', mode);
      const r = fn(t.objectStore('keys'));
      t.oncomplete = () => resolve(r ? r.result : undefined);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  }finally{ db.close(); }
}
const vaultLocalGet = uid => vaultDbRun('readonly', s => s.get(uid));
const vaultLocalPut = (uid, rec) => vaultDbRun('readwrite', s => s.put(rec, uid));
const vaultLocalDrop = uid => vaultDbRun('readwrite', s => uid ? s.delete(uid) : s.clear());
// sw.js: every key on this device (one per account that opened its vault here)
async function vaultDeviceKeys(){
  const all = await vaultDbRun('readonly', s => s.getAll());
  return (all || []).map(r => r && r.key).filter(Boolean);
}

self.MadarVault = {
  FIELDS: VAULT_FIELDS, PLAIN: VAULT_PLAIN, LATER: VAULT_LATER, SYSTEM: VAULT_SYSTEM, AI_AREAS: VAULT_AI_AREAS, AAD: VAULT_AAD, MIN_PASS: VAULT_MIN_PASS,
  seal: vaultSeal, open: vaultOpen, aad: vaultAad, isSealed: vaultIsSealed, normPass: vaultNormPass,
  recoveryText: vaultRecoveryText, recoveryBytes: vaultRecoveryBytes,
  create: vaultCreate, keyFits: vaultKeyFits, unlockByPass: vaultUnlockByPass,
  rawByPass: vaultRawByPass, rawByRecovery: vaultRawByRecovery, repass: vaultRepass,
  b64url: vaultB64url, unB64url: vaultUnB64url, boxSeal: vaultBoxSeal, boxOpen: vaultBoxOpen,
  deviceKeys: vaultDeviceKeys,
};

/* =====================================================================
   The page's side. Nothing below runs at load; index.html calls vaultInstall(sb)
   right after making the client, and loadAll() calls vaultLoad().
   ===================================================================== */

/* status: 'unknown' (not asked yet, or offline with nothing known), 'none' (the account
   has no vault: writes go as they are), 'locked' (it has one and this device hasn't
   opened it: locked columns come back empty and writes to them are refused), 'open'. */
const vault = { status:'unknown', uid:null, row:null, key:null, ready:null, realFrom:null, plainSeen:new Set(), movedSeen:new Set(),
  /* blank: tables whose rows in `state` hold '' where a sealed value couldn't be opened (no key here yet, or a
     device copy from before) — they stay behind the lock card until a read with the key replaces them (fresh,
     vaultFresh). opening: the key just arrived and loadAll() is bringing the text; the card waits with it. */
  blank:new Set(), fresh:new Set(), opening:false,
  /* echoes: rows vaultSealAll is writing again sealed, with the text they hold ('table:id' → { at, text }) —
     their realtime UPDATE brings back nothing new, so it isn't drawn (vaultOwnEcho) */
  echoes:new Map(),
  /* ai: each area's level for AI ('read' | 'write'; missing = closed), from ai_access at every vaultLoad();
     aiOpen: the locked tables of the open areas; sealedSeen: open tables a read found still sealed */
  ai:{}, aiOpen:new Set(), sealedSeen:new Set() };

/* ---------- the one door ----------
   sb.from(t) for a table in VAULT_FIELDS hands back a stand-in for the query that
   records the calls and runs them when awaited: locked columns of an insert, upsert
   or update are sealed first (each opened once to prove it), and the rows that come
   back (select, or a write's representation) are opened. Every other table gets the
   real query untouched. The outbox (offlineFetch) sits below this, so it only ever
   holds sealed text. Realtime rows come through vaultOpenRow (registerRealtimeSync). */
function vaultInstall(client){
  const realFrom = client.from.bind(client);
  vault.realFrom = realFrom;
  client.from = table => VAULT_FIELDS[table] ? vaultQuery(table) : realFrom(table);
}
function vaultQuery(table){
  const calls = [];
  let run = null;
  const go = () => run || (run = vaultRun(table, calls));
  const q = new Proxy({}, { get(_t, prop){
    if(prop === 'then') return (ok, fail) => go().then(ok, fail);
    if(prop === 'catch') return fail => go().catch(fail);
    if(prop === 'finally') return fn => go().finally(fn);
    if(typeof prop === 'symbol') return undefined;
    return (...args) => { calls.push([prop, args]); return q; };
  } });
  return q;
}
// the filters that pick rows (an update of a locked column must pick exactly one, by its key)
const VAULT_ROW_FILTERS = new Set(['eq', 'neq', 'in', 'is', 'gt', 'gte', 'lt', 'lte', 'like', 'ilike', 'match', 'filter', 'not', 'or', 'contains', 'containedBy']);
class VaultRefused extends Error {
  constructor(why){ super('vault: ' + why); this.why = why; }
}
async function vaultRun(table, calls){
  try{
    await vaultLoaded();
    const w = calls.findIndex(([m]) => m === 'insert' || m === 'upsert' || m === 'update');
    let replay = calls;
    if(w !== -1){
      const sealed = await vaultSealPayload(table, calls[w][0], calls[w][1][0], calls);
      replay = calls.map((c, i) => i === w ? [c[0], [sealed, ...c[1].slice(1)]] : c);
    }
    let b = vault.realFrom(table);
    for(const [m, a] of replay) b = b[m](...a);
    const res = await b;
    if(res && res.data) res.data = await vaultOpenData(table, res.data);
    if(res && !res.error && vault.key && w === -1 && vaultWholeRead(calls, res)) [table, ...vaultEmbedded(calls)].forEach(t => vault.fresh.add(t));
    return res;
  }catch(e){
    if(!(e instanceof VaultRefused)) throw e;
    if(typeof noteError === 'function') noteError('vault', `${table}: ${e.why}`);
    return { data:null, error:{ code:'VAULT', message:e.message, why:e.why }, count:null, status:0, statusText:'vault' };
  }
}
/* a read of every row (no filter, no limit): what it brings replaces the table's rows in `state`. A .range() read
   counts only as the last page of selectAllRows (index.html) — fewer rows than the page holds — so a read that
   fails half way never counts; a locked table is never read by .range() for anything else. */
function vaultWholeRead(calls, res){
  if(!calls.length || calls[0][0] !== 'select' || calls.some(([m]) => VAULT_ROW_FILTERS.has(m) || m === 'limit' || m === 'delete')) return false;
  const ranges = calls.filter(([m]) => m === 'range');
  if(!ranges.length) return true;
  const [from, to] = ranges[ranges.length - 1][1];
  return Array.isArray(res && res.data) && res.data.length < to - from + 1;
}
// the locked tables a select brings embedded in its rows ('*, idea_images(id, data_url)')
function vaultEmbedded(calls){
  const sel = calls.length && calls[0][0] === 'select' ? String(calls[0][1][0] || '') : '';
  return Object.keys(VAULT_FIELDS).filter(t => new RegExp('(^|[\\s,(])' + t + '\\s*\\(').test(sel));
}
async function vaultSealPayload(table, op, payload, calls){
  const spec = VAULT_FIELDS[table];
  const rows = Array.isArray(payload) ? payload : [payload];
  if(!rows.some(r => r && spec.cols.some(c => c in r))) return payload;
  if(vault.status === 'none' || vaultAiOpen(table)) return payload; // an area open to AI lives in the open
  if(vault.status !== 'open' || !vault.key) throw new VaultRefused(vault.status === 'locked' ? 'locked' : 'unknown');
  const idOf = row => {
    if(!spec.key) return null;
    if(op === 'update'){
      // one row by its key — a value sealed for one row must never land on another
      const f = calls.filter(([m, a]) => m === 'eq' && a[0] === spec.key);
      if(f.length !== 1 || calls.some(([m, a]) => m !== 'eq' && VAULT_ROW_FILTERS.has(m) && (m === 'or' || m === 'match' || (a && a[0] === spec.key)))) throw new VaultRefused('update needs .eq(' + spec.key + ')');
      return String(f[0][1][1]);
    }
    if(row[spec.key] == null) throw new VaultRefused('row without ' + spec.key);
    return String(row[spec.key]);
  };
  const out = [];
  for(const r of rows){
    const row = { ...r };
    const id = idOf(row);
    for(const c of spec.cols){
      if(!(c in row) || row[c] == null) continue;
      const text = String(row[c]);
      const aad = vaultAad(table, c, id);
      const sealed = await vaultSeal(vault.key, text, aad);
      // opened once before it leaves: a value that can't come back never goes
      if(await vaultOpen(vault.key, sealed, aad) !== text) throw new VaultRefused('check');
      row[c] = sealed;
    }
    out.push(row);
  }
  return Array.isArray(payload) ? out : out[0];
}
async function vaultOpenData(table, data){
  if(Array.isArray(data)) return Promise.all(data.map(r => vaultOpenRow(table, r)));
  return data && typeof data === 'object' ? vaultOpenRow(table, data) : data;
}
/* A sealed value this device can't open (locked, or not its vault's) comes back as ''
   — the page shows its lock card instead (vaultHides). A value still in the open on
   the server is passed on as it is and noted, so vaultSealSoon() locks it. */
async function vaultOpenRow(table, row){
  const spec = VAULT_FIELDS[table];
  if(!spec || !row || typeof row !== 'object') return row;
  await vaultLoaded();
  const out = { ...row };
  for(const c of spec.cols){
    const v = out[c];
    if(!vaultIsSealed(v)){
      if(typeof v === 'string' && v !== '' && vault.status === 'open' && !vaultAiOpen(table)) vault.plainSeen.add(table);
      continue;
    }
    out[c] = '';
    if(!vault.key){
      vault.blank.add(table);
      if(vault.status === 'none') vaultRecheckSoon(); // sealed text and «no vault»: one was just made somewhere
      continue;
    }
    const id = spec.key ? out[spec.key] : null;
    if(spec.key && id == null){ if(typeof noteError === 'function') noteError('vault', `${table}.${c}: read without ${spec.key}`); continue; }
    // still sealed in an area open to AI: written back readable soon (vaultUnsealSoon)
    try{ out[c] = await vaultOpen(vault.key, v, vaultAad(table, c, id)); if(vaultAiOpen(table)) vault.sealedSeen.add(table); continue; }catch(_e){}
    // a copy the server made: sealed for the row it came from (spec.from); written again for this one soon
    const moved = await vaultOpenMoved(spec, row, c, v);
    if(moved != null){ out[c] = moved; vault[vaultAiOpen(table) ? 'sealedSeen' : 'movedSeen'].add(table); continue; }
    if(typeof noteError === 'function') noteError('vault', `${table}.${c}: did not open (${id == null ? 'self' : String(id).slice(0, 8)})`);
  }
  // rows of another locked table embedded in this one (an idea's pictures) open with their own table's place
  for(const k of Object.keys(out)){
    if(k === table || !VAULT_FIELDS[k] || !out[k] || typeof out[k] !== 'object') continue;
    out[k] = await vaultOpenData(k, out[k]);
  }
  return out;
}

// the places a server-made copy may have been sealed for (VAULT_FIELDS[…].from); null when it opens in none
function vaultFromAads(spec, row, col){
  if(!spec.from) return [];
  return spec.from(row, col).filter(([, , id]) => id != null && id !== '').map(([t, c, id]) => vaultAad(t, c, id));
}
async function vaultOpenMoved(spec, row, col, value){
  for(const aad of vaultFromAads(spec, row, col)){
    try{ return await vaultOpen(vault.key, value, aad); }catch(_e){}
  }
  return null;
}

/* ---------- what this device knows ----------
   Asked again at every loadAll(): the server's vault_keys row (none / one), and the
   key this device kept. Offline, the last row seen stands in. A key that doesn't fit
   the row (an old vault's) is dropped. */
function vaultLoaded(){ return vault.ready || vaultLoad(); }
function vaultLoad(){
  vault.ready = (async () => {
    let uid = null;
    try{ const { data } = await sb.auth.getSession(); uid = data && data.session && data.session.user && data.session.user.id; }catch(_e){}
    if(!uid){ Object.assign(vault, { status:'unknown', uid:null, row:null, key:null }); return; }
    if(vault.uid !== uid) Object.assign(vault, { uid, row:null, key:null, status:'unknown' });
    let local = null;
    try{ local = await vaultLocalGet(uid); }catch(e){ console.error('vault: device store', e); }
    let row, known = false;
    try{
      const { data, error } = await vault.realFrom('vault_keys').select('*').maybeSingle();
      if(error) throw error;
      row = data || null; known = true;
    }catch(_e){ row = local ? local.row : undefined; }
    let key = (local && local.key) || vault.key || null;
    if(row && key && !await vaultKeyFits(row, key)) key = null; // an old vault's key
    /* «no vault» from a session the tables don't answer (ورود دومرحله‌ای not done yet) means
       nothing: loadAll() shows the code screen, and the next load asks again */
    if(known && !row){
      let strong = true;
      try{ const { data, error } = await sb.rpc('session_ok'); strong = error ? true : data !== false; }catch(_e){}
      if(!strong){ known = false; row = local ? local.row : undefined; }
    }
    if(row === undefined) vault.status = key ? 'open' : 'unknown';
    else vault.status = !row ? 'none' : key ? 'open' : 'locked';
    vault.row = row || null;
    vault.key = key;
    // the areas open to AI (مرحلهٔ ۳): known before any row is opened, so an open one isn't sealed again by mistake
    let ai = local && local.ai;
    if(known) try{
      const { data, error } = await vault.realFrom('ai_access').select('area,level');
      if(error) throw error;
      ai = Object.fromEntries((data || []).filter(r => r.level && r.level !== 'none').map(r => [r.area, r.level]));
    }catch(_e){}
    vaultAiSet(ai || {});
    if(known) try{ await vaultLocalPut(uid, { row, key, ai: vault.ai }); }catch(_e){}
  })();
  return vault.ready;
}
/* The locked sections show their lock card (and nothing of them on امروز / بریف) when a vault exists
   and this device can't read it, while the key has just come and the text is on its way, and whenever
   `state` holds blanks for values that were sealed — so sealed text is never on the screen, nor an
   empty page where text should be. */
function vaultHides(table){
  const spec = VAULT_FIELDS[table];
  if(!spec) return false;
  if(vault.status === 'locked' || vault.opening) return true;
  // one page shows every table of its section (label): a blank in any of them keeps the whole section behind the card
  return [...vault.blank].some(t => t === table || (!!spec.label && VAULT_FIELDS[t] && VAULT_FIELDS[t].label === spec.label));
}
// a table read whole outside loadAll() (هوشاور's exercises load on their own): its text is in place now
function vaultFreshTable(table){
  if(vault.fresh.delete(table)) vault.blank.delete(table);
}
// end of loadAll(): the tables it read whole with the key hold their real text now
function vaultFresh(){
  for(const t of vault.fresh) vault.blank.delete(t);
  vault.fresh.clear();
}
let vaultRechecking = null;
function vaultRecheckSoon(){
  if(vaultRechecking) return;
  vaultRechecking = Promise.resolve().then(vaultLoad)
    .then(() => { if(typeof render === 'function') render(); })
    .catch(() => {}).finally(() => { vaultRechecking = null; });
}
/* A device copy of `state` (restoreSnapshot) can be from a version of the site before the vault, which
   kept sealed values as they came: they become '' and their section waits behind its card. */
function vaultScrub(stateKey, value){
  const tables = Object.keys(VAULT_FIELDS).filter(t => VAULT_FIELDS[t].state === stateKey);
  if(!tables.length) return value;
  let found = false;
  const walk = v => {
    if(vaultIsSealed(v)){ found = true; return ''; }
    if(Array.isArray(v)){ for(let i = 0; i < v.length; i++) v[i] = walk(v[i]); return v; }
    if(v && typeof v === 'object'){ for(const k of Object.keys(v)) v[k] = walk(v[k]); return v; }
    return v;
  };
  const out = walk(value);
  if(found){
    tables.forEach(t => vault.blank.add(t));
    if(typeof noteError === 'function') noteError('vault', `${stateKey}: sealed text in the device copy`);
  }
  return out;
}
/* The last door, in render(): any sealed value that got past the others is taken off the page
   (and noted once in «گزارش خطا»), never shown. */
const VAULT_SEALED_ANY = /v1:[A-Za-z0-9+/]{37,}={0,2}/g;
let vaultScreenNoted = false;
function vaultScreen(html){
  if(typeof html !== 'string' || html.indexOf('v1:') === -1) return html;
  const out = html.replace(VAULT_SEALED_ANY, '');
  if(out !== html && !vaultScreenNoted){
    vaultScreenNoted = true;
    if(typeof noteError === 'function') noteError('vault', 'sealed text reached the screen — taken off');
  }
  return out;
}
/* Before the first paint from the device copy: what this device last knew about the vault (its one
   account's record), so a locked section shows its card at once instead of waiting for the server. */
async function vaultPeek(){
  if(vault.status !== 'unknown') return;
  let ids = [], all = [];
  try{ ids = await vaultDbRun('readonly', s => s.getAllKeys()); all = await vaultDbRun('readonly', s => s.getAll()); }catch(_e){ return; }
  if(!ids || ids.length !== 1 || !all || all.length !== 1 || !all[0] || all[0].row === undefined || vault.status !== 'unknown') return;
  const { row, key } = all[0];
  Object.assign(vault, { uid: ids[0], row: row || null, key: key || null, status: !row ? 'none' : key ? 'open' : 'locked' });
}
// this device now holds the key (made here, or opened with the رمز or کلید نجات)
async function vaultKeep(row, key){
  Object.assign(vault, { row, key, status:'open' });
  try{ await vaultLocalPut(vault.uid, { row, key, ai: vault.ai }); }catch(e){ console.error('vault: keep key', e); }
}
// signing out: the key goes with the rest of the account's copy on this device
async function vaultForget(){
  Object.assign(vault, { key:null, row:null, status:'unknown', ready:null, opening:false });
  vault.blank.clear(); vault.fresh.clear(); vault.echoes.clear(); vault.sealedSeen.clear();
  vault.ai = {}; vault.aiOpen = new Set();
  try{ await vaultLocalDrop(vault.uid); }catch(_e){}
}

/* ---------- locking what is still in the open ----------
   After a vault is made, and whenever a load brings plain text in a locked column
   (rows from before, a restored backup), those rows are written again through the
   door — sealed. Only if the value is still the one that was read, so an edit made
   meanwhile on another device is never overwritten. */
let vaultSealing = null;
function vaultSealSoon(){
  if(vaultSealing || vault.status !== 'open' || !(vault.plainSeen.size || vault.movedSeen.size)) return vaultSealing;
  return (vaultSealing = vaultSealAll().catch(e => console.error('vault: seal', e)).finally(() => { vaultSealing = null; }));
}
async function vaultSealAll(){
  for(const table of new Set([...vault.plainSeen, ...vault.movedSeen])){
    vault.plainSeen.delete(table);
    vault.movedSeen.delete(table);
    const spec = VAULT_FIELDS[table];
    if(!spec || vaultAiOpen(table)) continue; // open to AI: it stays readable
    const { data, error } = await vault.realFrom(table).select('*');
    if(error){ vault.plainSeen.add(table); throw error; }
    for(const row of data || []){
      const patch = {};
      for(const c of spec.cols){
        const v = row[c];
        if(typeof v !== 'string' || v === '') continue;
        if(!vaultIsSealed(v)){ patch[c] = v; continue; }
        // a server-made copy (spec.from): sealed again for this row, unless it already is
        if(!spec.from) continue;
        try{ await vaultOpen(vault.key, v, vaultAad(table, c, spec.key ? row[spec.key] : null)); continue; }catch(_e){}
        const text = await vaultOpenMoved(spec, row, c, v);
        if(text != null) patch[c] = text;
      }
      if(!Object.keys(patch).length) continue;
      let q = sb.from(table).update(patch).eq(spec.key || 'user_id', spec.key ? row[spec.key] : row.user_id);
      // only if it is still what was read; a long value (a picture's data_url, a long prompt) can't go into the address
      for(const c of Object.keys(patch)) if(row[c].length <= 500) q = q.eq(c, row[c]);
      if(row.rev) q = q.eq('rev', row.rev); // «دفتر»: a note saved meanwhile wins
      const echo = vaultEchoKey(table, row);
      vault.echoes.set(echo, { at: Date.now(), text: { ...patch } });
      const { error: e } = await q;
      if(e){ vault.echoes.delete(echo); vault.plainSeen.add(table); if(typeof noteError === 'function') noteError('vault', `${table}: seal ${e.message || e.code}`); }
    }
  }
}
const vaultEchoKey = (table, row) => table + ':' + (VAULT_FIELDS[table].key ? row[VAULT_FIELDS[table].key] : 'self');
/* the realtime UPDATE of a row vaultSealAll just wrote again sealed: it opens to the very text that was
   already on the screen, so drawing it again only makes the page jump (one repaint per row: a phone
   locking its old text sent 150 at once, 2026-12-20). A row whose text differs is drawn as usual. */
function vaultOwnEcho(table, row){
  if(!VAULT_FIELDS[table] || !row) return false;
  const key = vaultEchoKey(table, row);
  const sent = vault.echoes.get(key);
  if(!sent) return false;
  vault.echoes.delete(key);
  return Date.now() - sent.at < 30000 && Object.keys(sent.text).every(c => row[c] === sent.text[c]);
}

/* ---------- areas open to AI (مرحلهٔ ۳) ----------
   vault.ai holds each open area's level. Opening one (from settings, or another device) makes its sealed text
   go back readable; closing it makes its readable text go sealed again — both only on a device with the key. */
const vaultAiOpen = table => vault.aiOpen.has(table);
function vaultAiSet(levels){
  const before = vault.aiOpen;
  vault.ai = {};
  for(const [area, level] of Object.entries(levels || {})) if(VAULT_AI_AREAS[area] && (level === 'read' || level === 'write')) vault.ai[area] = level;
  vault.aiOpen = new Set(Object.keys(vault.ai).flatMap(a => VAULT_AI_AREAS[a].tables));
  for(const t of before) if(!vault.aiOpen.has(t)) vault.plainSeen.add(t); // closed: sealed again (vaultSealSoon)
  for(const t of vault.aiOpen) if(!before.has(t)) vault.sealedSeen.add(t); // opened: readable again (vaultUnsealSoon)
}
let vaultUnsealing = null;
function vaultUnsealSoon(){
  if(vaultUnsealing || vault.status !== 'open' || !vault.key || !vault.sealedSeen.size) return vaultUnsealing;
  return (vaultUnsealing = vaultUnsealAll().catch(e => console.error('vault: unseal', e)).finally(() => { vaultUnsealing = null; }));
}
async function vaultUnsealAll(){
  for(const table of [...vault.sealedSeen]){
    vault.sealedSeen.delete(table);
    const spec = VAULT_FIELDS[table];
    if(!spec || !vaultAiOpen(table)) continue;
    const { data, error } = await vault.realFrom(table).select('*');
    if(error){ vault.sealedSeen.add(table); throw error; }
    for(const row of data || []){
      const patch = {};
      for(const c of spec.cols){
        const v = row[c];
        if(!vaultIsSealed(v)) continue;
        let text = null;
        try{ text = await vaultOpen(vault.key, v, vaultAad(table, c, spec.key ? row[spec.key] : null)); }
        catch(_e){ text = await vaultOpenMoved(spec, row, c, v); }
        if(text != null) patch[c] = text;
      }
      if(!Object.keys(patch).length) continue;
      let q = vault.realFrom(table).update(patch).eq(spec.key || 'user_id', spec.key ? row[spec.key] : row.user_id);
      // only if it is still what was read (an edit meanwhile on another device wins)
      for(const c of Object.keys(patch)) if(row[c].length <= 500) q = q.eq(c, row[c]);
      if(row.rev) q = q.eq('rev', row.rev); // «دفتر»: a note saved meanwhile wins
      const echo = vaultEchoKey(table, row);
      vault.echoes.set(echo, { at: Date.now(), text: { ...patch } });
      const { error: e } = await q;
      if(e){ vault.echoes.delete(echo); vault.sealedSeen.add(table); if(typeof noteError === 'function') noteError('vault', `${table}: unseal ${e.message || e.code}`); }
    }
  }
}
