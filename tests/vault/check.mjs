/* صندوق رمزدار — checks that need no browser and no database:

     node tests/vault/check.mjs

   1. Every text column of every table is accounted for in vault.js: locked
      (VAULT_FIELDS), readable on purpose (VAULT_PLAIN), waiting its turn (VAULT_LATER)
      or not the user's words (VAULT_SYSTEM). A new table or column that is none of
      these fails — so a new section can't stay readable on the server by accident.
      The columns come from tests/vault/schema.json (the real database, refreshed with
      the query below) plus whatever sql/*.sql creates or adds.

        select c.table_name, json_agg(c.column_name order by c.ordinal_position)
          from information_schema.columns c join pg_tables t on t.schemaname = 'public' and t.tablename = c.table_name
         where c.table_schema = 'public' and c.udt_name in ('text','varchar','bpchar','jsonb','json','_text','_varchar')
         group by 1 order by 1;

   2. The cryptography in vault.js, run with Node's own WebCrypto: sealing and opening,
      the AAD binding, the رمز (with the keyboard differences it forgives), the کلید نجات,
      changing the رمز, and the door's handling of writes and reads. */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../../', import.meta.url));
const ctx = { console, TextEncoder, TextDecoder, btoa, atob, crypto: globalThis.crypto, Uint8Array, Promise, Proxy, Error, Set };
ctx.self = ctx;
vm.createContext(ctx);
vm.runInContext(readFileSync(root + 'vault.js', 'utf8') + '\n;Object.assign(self, { vault, vaultInstall, vaultSealPayload, vaultOpenRow, vaultSealSoon, vaultAiSet, VaultRefused });', ctx, { filename:'vault.js' });
const V = ctx.MadarVault;
let failed = 0;
const ok = (name, fn) => Promise.resolve().then(fn).then(() => console.log('ok   ', name), e => { failed++; console.log('FAIL ', name, '—', e.message); });

/* ---------- 1. every text column is accounted for ---------- */
const TEXT = /^(text|varchar|character varying|char|character|jsonb|json)\b/i; // text[] too, smallint[] not
const schema = JSON.parse(readFileSync(root + 'tests/vault/schema.json', 'utf8'));
delete schema._about;
const cols = new Map(Object.entries(schema).map(([t, c]) => [t, new Set(c)]));
const add = (t, c) => { if(!cols.has(t)) cols.set(t, new Set()); if(c) cols.get(t).add(c); };
for(const f of readdirSync(root + 'sql').filter(f => f.endsWith('.sql'))){
  const sql = readFileSync(root + 'sql/' + f, 'utf8').replace(/--[^\n]*/g, '');
  for(const m of sql.matchAll(/create table (?:if not exists )?public\.(\w+)\s*\(([\s\S]*?)\n\);/gi)){
    add(m[1]);
    for(const line of m[2].split(/,\s*\n/)){
      const d = /^\s*(\w+)\s+([\w ]+(?:\[\])?)/.exec(line);
      if(d && !/^(primary|unique|constraint|check|foreign)$/i.test(d[1]) && TEXT.test(d[2])) add(m[1], d[1]);
    }
  }
  for(const m of sql.matchAll(/alter table (?:if exists )?public\.(\w+)\s+((?:\s*,?\s*add column[^;]*?)+);/gi)){
    for(const a of m[2].matchAll(/add column (?:if not exists )?(\w+)\s+([\w ]+(?:\[\])?)/gi)) if(TEXT.test(a[2])) add(m[1], a[1]);
  }
}
await ok('every text column is locked, plain on purpose, waiting its turn or the system\'s', () => {
  const problems = [];
  for(const [t, set] of cols){
    if(!set.size || V.SYSTEM.includes(t)) continue;
    if(V.LATER.includes(t)){ if(V.FIELDS[t]) problems.push(`${t}: both locked and «later»`); continue; }
    for(const c of set){
      const locked = V.FIELDS[t] && V.FIELDS[t].cols.includes(c);
      const plain = (V.PLAIN[t] || []).includes(c);
      if(locked && plain) problems.push(`${t}.${c}: both locked and plain`);
      if(!locked && !plain) problems.push(`${t}.${c}: not in VAULT_FIELDS, VAULT_PLAIN, VAULT_LATER or VAULT_SYSTEM (vault.js)`);
    }
  }
  for(const [t, spec] of Object.entries(V.FIELDS)){
    if(!cols.has(t)) problems.push(`${t}: in VAULT_FIELDS but no such table`);
    else for(const c of spec.cols) if(!cols.get(t).has(c)) problems.push(`${t}.${c}: in VAULT_FIELDS but not a text column`);
  }
  if(problems.length) throw new Error('\n  ' + problems.join('\n  '));
});

await ok('the areas an AI can be given are the database\'s (sql/ai_access.sql), and only locked tables of theirs', () => {
  const sql = readFileSync(root + 'sql/ai_access.sql', 'utf8');
  const fn = sql.slice(sql.indexOf('function private.ai_area_of'), sql.indexOf('function private.ai_level'));
  const db = {};
  for(const m of fn.matchAll(/when t (?:in \(([^)]*)\)|= '(\w+)') then '(\w+)'/g))
    for(const t of (m[1] || `'${m[2]}'`).match(/\w+/g)) db[t] = m[3];
  const check = sql.match(/area in \(([^)]*)\)/)[1].match(/\w+/g);
  const problems = [];
  for(const [area, spec] of Object.entries(V.AI_AREAS)){
    if(!check.includes(area)) problems.push(`${area}: not an area ai_access takes`);
    for(const t of spec.tables){
      if(!V.FIELDS[t]) problems.push(`${t}: in VAULT_AI_AREAS but not locked`);
      if(db[t] !== area) problems.push(`${t}: «${area}» here, «${db[t]}» in private.ai_area_of`);
    }
  }
  for(const area of check) if(!V.AI_AREAS[area]) problems.push(`${area}: in ai_access, not in VAULT_AI_AREAS`);
  for(const [t, area] of Object.entries(db)) if(V.FIELDS[t] && !/_images$/.test(t) && !V.AI_AREAS[area].tables.includes(t)) problems.push(`${t}: locked and in «${area}» on the server, but not opened with it here`);
  if(problems.length) throw new Error('\n  ' + problems.join('\n  '));
});

/* ---------- 2. the cryptography ---------- */
const key = await crypto.subtle.importKey('raw', crypto.getRandomValues(new Uint8Array(32)), { name:'AES-GCM' }, false, ['encrypt', 'decrypt']);
const other = await crypto.subtle.importKey('raw', crypto.getRandomValues(new Uint8Array(32)), { name:'AES-GCM' }, false, ['encrypt', 'decrypt']);
const rejects = async (p, what) => { try{ await p; }catch(_e){ return; } throw new Error(what + ' should have failed'); };

await ok('seal → open, the format, a fresh iv each time', async () => {
  const text = 'وقتی خسته‌ست، کارهای خونه رو خودم انجام بدم — Claude ۱۲';
  const a = await V.seal(key, text, 'mother_care_items:body:abc');
  const b = await V.seal(key, text, 'mother_care_items:body:abc');
  assert.match(a, /^v1:[A-Za-z0-9+/]+=*$/);
  assert.notEqual(a, b);
  assert.equal(await V.open(key, a, 'mother_care_items:body:abc'), text);
  assert.equal(await V.open(key, await V.seal(key, '', 't:c:1'), 't:c:1'), '');
});
await ok('a value only opens in its own place, with its own key, untouched', async () => {
  const v = await V.seal(key, 'متن', 'mother_care_items:body:1');
  await rejects(V.open(key, v, 'mother_care_items:body:2'), 'another row');
  await rejects(V.open(key, v, 'mother_care_items:category:1'), 'another column');
  await rejects(V.open(other, v, 'mother_care_items:body:1'), 'another key');
  const raw = Buffer.from(v.slice(3), 'base64'); raw[raw.length - 1] ^= 1;
  await rejects(V.open(key, 'v1:' + raw.toString('base64'), 'mother_care_items:body:1'), 'a changed byte');
  await rejects(V.open(key, 'plain text', 'x:y:z'), 'plain text');
});
const made = await V.create('یه جمله‌ی بلند که فقط خودم می‌دونم 1404');
await ok('a new vault opens with its رمز — typed on another keyboard too', async () => {
  assert.equal(made.row.pass_iter, 600000);
  assert.equal(Buffer.from(made.row.pass_salt, 'base64').length, 16);
  for(const typed of ['یه جمله‌ی بلند که فقط خودم می‌دونم 1404', 'يه جمله‌ي بلند كه فقط خودم مي‌دونم ۱۴۰۴', '  یه جملهی بلند  که فقط خودم میدونم ١٤٠٤ ']){
    const k = await V.unlockByPass(made.row, typed);
    assert.ok(await V.keyFits(made.row, k));
  }
  await rejects(V.unlockByPass(made.row, 'یه جمله‌ی بلند که فقط خودم می‌دونم 1405'), 'a wrong رمز');
  const v = await V.seal(made.key, 'x', 't:c:1');
  assert.equal(await V.open(await V.unlockByPass(made.row, 'یه جمله‌ی بلند که فقط خودم می‌دونم 1404'), v, 't:c:1'), 'x');
});
await ok('Latin letters count as small (a phone capitalises the first one)', async () => {
  const m = await V.create('my long secret sentence');
  await V.unlockByPass(m.row, 'My long secret sentence');
  await V.unlockByPass(m.row, 'MY LONG SECRET SENTENCE');
});
await ok('a رمز shorter than the minimum is refused', async () => {
  await rejects(V.create('کوتاه'), 'a short رمز');
});
await ok('the کلید نجات opens it — however it is written back — and a wrong one does not', async () => {
  assert.match(made.recovery, /^([0-9A-HJKMNP-TV-Z]{4}-){12}[0-9A-HJKMNP-TV-Z]{4}$/);
  const raw = await V.rawByRecovery(made.row, made.recovery);
  assert.equal(raw.length, 32);
  await V.rawByRecovery(made.row, made.recovery.toLowerCase().replace(/-/g, ' '));
  await V.rawByRecovery(made.row, made.recovery.replace(/0/g, 'O').replace(/1/g, 'l').replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]));
  const flip = made.recovery.replace(/^./, c => c === 'A' ? 'B' : 'A');
  await rejects(V.rawByRecovery(made.row, flip), 'one wrong letter');
  await rejects(V.rawByRecovery(made.row, made.recovery.slice(0, -1)), 'a letter short');
});
await ok('base32 writes and reads back any 32 bytes', async () => {
  for(let i = 0; i < 200; i++){
    const b = crypto.getRandomValues(new Uint8Array(32));
    assert.deepEqual([...V.recoveryBytes(V.recoveryText(b))], [...b]);
  }
});
await ok('a new رمز: the new one opens, the old one does not, the کلید نجات still does, the data stays readable', async () => {
  const v = await V.seal(made.key, 'نکته', 'mother_care_items:body:9');
  const raw = await V.rawByPass(made.row, 'یه جمله‌ی بلند که فقط خودم می‌دونم 1404');
  const { patch, key:k2 } = await V.repass(made.row, raw, 'یه جملهٔ تازه برای صندوق من');
  const row2 = { ...made.row, ...patch };
  assert.equal(row2.rec_wrap, made.row.rec_wrap);
  assert.equal(row2.check_value, made.row.check_value);
  const k3 = await V.unlockByPass(row2, 'یه جملهٔ تازه برای صندوق من');
  await rejects(V.unlockByPass(row2, 'یه جمله‌ی بلند که فقط خودم می‌دونم 1404'), 'the old رمز');
  await V.rawByRecovery(row2, made.recovery);
  assert.equal(await V.open(k3, v, 'mother_care_items:body:9'), 'نکته');
  assert.equal(await V.open(k2, v, 'mother_care_items:body:9'), 'نکته');
});
await ok('a key from another vault does not fit', async () => {
  assert.equal(await V.keyFits(made.row, other), false);
});

/* ---------- the door, on a made-up table ---------- */
V.FIELDS.__test = { key:'id', cols:['body', 'category'], state:'test', label:'آزمایش' };
V.FIELDS.__one = { key:null, cols:['why'], state:'test1', label:'آزمایش' };
const sent = [];
const fake = { from(t){
  const calls = []; let payload = null;
  const q = new Proxy({}, { get(_x, p){
    if(p === 'then') return (a, b) => Promise.resolve({ data: payload ? [].concat(payload) : [], error:null }).then(a, b);
    return (...args) => { calls.push([p, args]); if(['insert', 'update', 'upsert'].includes(p)){ payload = args[0]; sent.push({ t, op:p, payload:args[0], calls }); } return q; };
  } });
  return q;
} };
ctx.sb = { auth:{ getSession: async () => ({ data:{ session:{ user:{ id:'u1' } } } }) }, rpc: async () => ({ data:true, error:null }) };
ctx.vaultInstall(fake);
const door = ctx.vault;
door.ready = Promise.resolve();
await ok('door: with no vault, writes go as they are', async () => {
  door.status = 'none'; door.key = null;
  const r = await fake.from('__test').insert({ id:'a', body:'سلام', kind:'do' });
  assert.equal(r.error, null);
  assert.equal(sent.at(-1).payload.body, 'سلام');
});
await ok('door: open — the locked columns go sealed for their own row, the rest as they are, and come back open', async () => {
  door.status = 'open'; door.key = key;
  const r = await fake.from('__test').insert([{ id:'a', body:'سلام', category:'', kind:'do' }, { id:'b', body:'دو', kind:'dont' }]).select();
  const p = sent.at(-1).payload;
  assert.ok(V.isSealed(p[0].body) && V.isSealed(p[0].category) && V.isSealed(p[1].body));
  assert.equal(p[0].kind, 'do');
  assert.equal(await V.open(key, p[1].body, '__test:body:b'), 'دو');
  assert.equal(r.data[0].body, 'سلام');
  assert.equal(r.data[0].category, '');
  assert.equal(r.data[1].body, 'دو');
});
await ok('door: an update must name exactly one row by its key', async () => {
  await fake.from('__test').update({ body:'تازه' }).eq('id', 'a');
  assert.equal(await V.open(key, sent.at(-1).payload.body, '__test:body:a'), 'تازه');
  const n = sent.length;
  const r1 = await fake.from('__test').update({ body:'x' }).in('id', ['a', 'b']);
  assert.equal(r1.error.code, 'VAULT');
  const r2 = await fake.from('__test').update({ body:'x' }).eq('kind', 'do');
  assert.equal(r2.error.code, 'VAULT');
  const r3 = await fake.from('__test').update({ kind:'dont' }).eq('kind', 'do'); // no locked column: goes
  assert.equal(r3.error, null);
  assert.equal(sent.length, n + 1);
});
await ok('door: a table of an area open to AI goes as it is, and its sealed text is noted to go back readable', async () => {
  V.AI_AREAS.__area = { label:'آزمایش', tables:['__test'] };
  ctx.vaultAiSet({ __area:'read' });
  try{
    await fake.from('__test').update({ body:'باز' }).eq('id', 'a');
    assert.equal(sent.at(-1).payload.body, 'باز');
    const row = await ctx.vaultOpenRow('__test', { id:'a', body: await V.seal(key, 'قفل', '__test:body:a') });
    assert.equal(row.body, 'قفل');
    assert.ok(door.sealedSeen.has('__test'));
    door.plainSeen.clear();
    await ctx.vaultOpenRow('__test', { id:'a', body:'باز' });
    assert.ok(!door.plainSeen.has('__test')); // readable on purpose: not sealed again
  }finally{
    ctx.vaultAiSet({});
    delete V.AI_AREAS.__area;
  }
  assert.ok(door.plainSeen.has('__test')); // closed: its readable text goes sealed again
  door.plainSeen.clear(); door.sealedSeen.clear();
  await fake.from('__test').update({ body:'دوباره' }).eq('id', 'a');
  assert.ok(V.isSealed(sent.at(-1).payload.body));
});
await ok('door: a one-row-per-account table seals as «self»', async () => {
  await fake.from('__one').upsert({ why:'چون', push:true }, { onConflict:'user_id' });
  assert.equal(await V.open(key, sent.at(-1).payload.why, '__one:why:self'), 'چون');
});
await ok('door: locked or not known yet — writes to locked columns are refused, nothing is sent', async () => {
  const n = sent.length;
  for(const st of ['locked', 'unknown']){
    door.status = st; door.key = null;
    const r = await fake.from('__test').insert({ id:'c', body:'نه' });
    assert.equal(r.error.code, 'VAULT');
  }
  assert.equal(sent.length, n);
});
await ok('door: reads — sealed opens, a stranger\'s or locked comes back empty, plain text is noted for sealing', async () => {
  door.status = 'open'; door.key = key; door.plainSeen.clear();
  const good = await V.seal(key, 'باز', '__test:body:r1');
  const moved = await V.seal(key, 'جابه‌جا', '__test:body:r2');
  const r = await ctx.vaultOpenRow('__test', { id:'r1', body:good, category:'قدیمی', kind:'do' });
  assert.equal(r.body, 'باز'); assert.equal(r.category, 'قدیمی'); assert.ok(door.plainSeen.has('__test'));
  assert.equal((await ctx.vaultOpenRow('__test', { id:'r3', body:moved })).body, '');
  door.status = 'locked'; door.key = null;
  assert.equal((await ctx.vaultOpenRow('__test', { id:'r1', body:good })).body, '');
});

V.FIELDS.__copy = { key:'id', cols:['title'], state:'test2', label:'آزمایش ۲', from:(r, c) => [['__src', c, r.src_id]] };
await ok('door: a copy the server made (a weekly turn of its template) opens in the place it came from, and is written again for its own', async () => {
  door.status = 'open'; door.key = key; door.movedSeen.clear(); door.plainSeen.clear();
  const fromTpl = await V.seal(key, 'هر شنبه', '__src:title:s1');
  const r = await ctx.vaultOpenRow('__copy', { id:'c1', src_id:'s1', title:fromTpl });
  assert.equal(r.title, 'هر شنبه'); assert.ok(door.movedSeen.has('__copy'));
  assert.equal((await ctx.vaultOpenRow('__copy', { id:'c2', src_id:'s9', title:fromTpl })).title, '', 'another template\'s place: no');
  assert.equal((await ctx.vaultOpenRow('__copy', { id:'c3', title:fromTpl })).title, '', 'no link: no');
  // the sweep: only the copy is written, sealed for c1, and only if it is still the copy it read
  const own = await V.seal(key, 'مال خودش', '__copy:title:c4');
  const realFrom = door.realFrom, sbFrom = ctx.sb.from;
  door.realFrom = t => ({ select: async () => ({ data:[{ id:'c1', src_id:'s1', title:fromTpl }, { id:'c4', src_id:'s1', title:own }], error:null }),
    update: (...a) => realFrom(t).update(...a) });
  ctx.sb.from = fake.from;
  sent.length = 0;
  try{ await ctx.vaultSealSoon(); }finally{ door.realFrom = realFrom; ctx.sb.from = sbFrom; }
  assert.equal(sent.length, 1);
  assert.equal(await V.open(key, sent[0].payload.title, '__copy:title:c1'), 'هر شنبه');
  assert.deepEqual(sent[0].calls.filter(([m]) => m === 'eq').map(([, a]) => a), [['id', 'c1'], ['title', fromTpl]]);
  assert.equal(door.movedSeen.size, 0);
});
await ok('a key handed over (TV, widgets): sealed with a one-time key, opens only with it and in its place', async () => {
  const raw = crypto.getRandomValues(new Uint8Array(32)), once = crypto.getRandomValues(new Uint8Array(32));
  const box = await V.boxSeal(once, raw, 'vault_handoffs:box:h1');
  assert.deepEqual([...await V.boxOpen(once, box, 'vault_handoffs:box:h1')], [...raw]);
  await rejects(V.boxOpen(once, box, 'vault_handoffs:box:h2'), 'another place');
  await rejects(V.boxOpen(crypto.getRandomValues(new Uint8Array(32)), box, 'vault_handoffs:box:h1'), 'another one-time key');
  assert.deepEqual([...V.unB64url(V.b64url(raw))], [...raw]);
  assert.match(V.b64url(raw), /^[A-Za-z0-9_-]{43}$/);
});

await ok('a note that only starts with «v1:» is not sealed text', async () => {
  assert.equal(V.isSealed('v1: یادم باشه'), false);
  assert.equal(V.isSealed('v1:abc'), false);
  assert.equal(V.isSealed(await V.seal(key, '', 'x:y:z')), true);
});
await ok('blanks: text this device can\'t open keeps its whole section behind the card, until a whole read with the key', async () => {
  door.blank.clear(); door.fresh.clear(); door.opening = false;
  door.status = 'unknown'; door.key = null;
  const r = await ctx.vaultOpenRow('__test', { id:'r1', body: await V.seal(key, 'باز', '__test:body:r1') });
  assert.equal(r.body, '');
  assert.ok(ctx.vaultHides('__test') && ctx.vaultHides('__one'), 'the same section');
  door.status = 'open'; door.key = key;
  assert.ok(ctx.vaultHides('__test'), 'the key is here, the text not yet');
  await fake.from('__test').select('*').eq('id', 'r1');
  ctx.vaultFresh();
  assert.ok(ctx.vaultHides('__test'), 'one row read again is not the table');
  await fake.from('__test').select('*').order('id');
  ctx.vaultFresh();
  assert.equal(ctx.vaultHides('__test'), false);
  door.opening = true;
  assert.ok(ctx.vaultHides('__test'), 'just opened: waits for loadAll');
  door.opening = false;
});
V.FIELDS.__pic = { key:'id', cols:['data_url'], state:'test', label:'آزمایش' };
await ok('embedded rows (an idea\'s pictures): open with their own place; only a read that brings them clears them; a .range() read is whole only as the last page', async () => {
  door.blank.clear(); door.fresh.clear(); door.status = 'open'; door.key = key;
  const pic = await V.seal(key, 'data:image/jpeg;base64,AAA', '__pic:data_url:p1');
  const moved = await V.seal(key, 'data:x', '__test:data_url:p2');
  const r = await ctx.vaultOpenRow('__test', { id:'r1', body: await V.seal(key, 'متن', '__test:body:r1'),
    __pic:[{ id:'p1', data_url:pic }, { id:'p2', data_url:moved }], tags:[{ tag_id:'t' }] });
  assert.equal(r.body, 'متن'); assert.equal(r.__pic[0].data_url, 'data:image/jpeg;base64,AAA');
  assert.equal(r.__pic[1].data_url, ''); assert.equal(r.tags[0].tag_id, 't');
  door.status = 'locked'; door.key = null;
  await ctx.vaultOpenRow('__test', { id:'r1', body:'', __pic:[{ id:'p1', data_url:pic }] });
  assert.ok(door.blank.has('__pic'));
  door.status = 'open'; door.key = key;
  await fake.from('__test').select('*').order('id');
  ctx.vaultFresh();
  assert.ok(ctx.vaultHides('__test'), 'read without its pictures: still behind the card');
  await fake.from('__test').select('*, __pic(id, data_url)').order('id');
  ctx.vaultFresh();
  assert.equal(ctx.vaultHides('__test'), false);
  assert.deepEqual([...ctx.vaultEmbedded([['select', ['*, idea_tags(tag_id), idea_images(id, data_url, position)']]])], ['idea_images']);
  assert.deepEqual([...ctx.vaultEmbedded([['select', ['*, project_item_images(id, data_url, position)']]])], ['project_item_images']);
  const page = n => ({ data: Array(n).fill({}) });
  const sel = [['select', ['*']], ['order', ['id']], ['range', [0, 999]]];
  assert.equal(ctx.vaultWholeRead(sel, page(1000)), false, 'a full page: more may follow');
  assert.equal(ctx.vaultWholeRead(sel, page(12)), true, 'the last page');
  assert.equal(ctx.vaultWholeRead([['select', ['*']], ['eq', ['id', 'x']]], page(1)), false);
});
await ok('the device copy: sealed text in a locked section becomes empty and the section waits; the rest is untouched', async () => {
  door.blank.clear();
  const sealed = await V.seal(key, 'x', '__test:body:a');
  const out = ctx.vaultScrub('test', [{ id:'a', body:sealed, category:'v1: نه', nested:{ deep:[sealed] } }]);
  assert.equal(out[0].body, ''); assert.equal(out[0].category, 'v1: نه'); assert.equal(out[0].nested.deep[0], '');
  assert.ok(door.blank.has('__test'));
  const tasks = [{ title:'v1:' + 'A'.repeat(50) }];
  assert.equal(ctx.vaultScrub('tasks', tasks), tasks);
  door.blank.clear();
});
await ok('the last door: sealed text is taken off the page, the rest stays', async () => {
  const sealed = await V.seal(key, 'متن', '__test:body:a');
  assert.equal(ctx.vaultScreen(`<p>${sealed}</p><p title="${sealed}">v1: سلام</p>`), '<p></p><p title="">v1: سلام</p>');
  assert.equal(ctx.vaultScreen('<p>بی‌خطر</p>'), '<p>بی‌خطر</p>');
});

/* ---------- 3. sw.js opens a notification's sealed line ---------- */
const sw = { console, TextEncoder, TextDecoder, btoa, atob, crypto: globalThis.crypto, Uint8Array, Promise, Proxy, Error, Set, URL };
sw.self = sw;
sw.addEventListener = () => {};
sw.importScripts = f => vm.runInContext(readFileSync(root + f.replace(/^\.\//, ''), 'utf8'), sw, { filename:f });
vm.createContext(sw);
vm.runInContext(readFileSync(root + 'sw.js', 'utf8'), sw, { filename:'sw.js' });
await ok('sw.js: the sealed line is opened with a key on the device, cut to its length; without one, the neutral text', async () => {
  const aad = 'mother_care_items:body:id1';
  const push = async (text, keys) => {
    sw.MadarVault.deviceKeys = async () => keys;
    return sw.openSealed({ title:'مدار — بریف امروز', body:'۲ کار برای امروز داری\nمادر — نکن: {{sealed:0}}', tag:'medar-digest',
      sealed:[{ aad, v: await V.seal(key, text, aad), max:70, or:'نکتهٔ امروز توی مدار' }] });
  };
  assert.equal((await push('عجله‌ش نده', [other, key])).body, '۲ کار برای امروز داری\nمادر — نکن: عجله‌ش نده');
  assert.equal((await push('عجله‌ش نده', [other])).body, '۲ کار برای امروز داری\nمادر — نکن: نکتهٔ امروز توی مدار');
  assert.equal((await push('عجله‌ش نده', [])).body.includes('{{'), false);
  const long = (await push('ب'.repeat(100), [key])).body.split('نکن: ')[1];
  assert.equal(long.length, 70); assert.ok(long.endsWith('…'));
  // moved to another row's place: doesn't open
  sw.MadarVault.deviceKeys = async () => [key];
  const moved = await sw.openSealed({ title:'t', body:'{{sealed:0}}', sealed:[{ aad:'mother_care_items:body:id2', v: await V.seal(key, 'x', aad), max:70, or:'نه' }] });
  assert.equal(moved.body, 'نه');
  const plain = { title:'t', body:'بدون قفل' };
  assert.equal(await sw.openSealed(plain), plain);
});

if(failed){ console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nall good');
