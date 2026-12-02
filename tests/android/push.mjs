// A real push through Google with a throwaway key (never the real VAPID keys).
//   node tests/android/push.mjs key             -> public key to subscribe with (pushManager.subscribe)
//   node tests/android/push.mjs send <endpoint> -> 201 = taken, 404/410 = the address is dead
import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
const dir = process.env.OUT || path.join(os.tmpdir(), 'madar-android');
fs.mkdirSync(dir, { recursive:true, mode:0o700 });
const mine = f => { const st = fs.lstatSync(f); return !st.isSymbolicLink() && st.uid === process.getuid() && !(st.mode & 0o077); };
if(!mine(dir)){ console.error('not a private folder:', dir); process.exit(1); }
const file = path.join(dir, 'test-vapid.json');
let jwk;
if(fs.existsSync(file)){
  if(!mine(file)){ console.error('not a private file:', file); process.exit(1); }
  jwk = JSON.parse(fs.readFileSync(file));
}
else {
  jwk = crypto.generateKeyPairSync('ec', { namedCurve:'P-256' }).privateKey.export({ format:'jwk' });
  fs.writeFileSync(file, JSON.stringify(jwk), { mode:0o600, flag:'wx' });
}
const pub = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64url');
if(process.argv[2] === 'key'){ console.log(pub); process.exit(); }
const endpoint = process.argv[3];
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const head = b64({ typ:'JWT', alg:'ES256' }) + '.' + b64({ aud:new URL(endpoint).origin, exp:Math.floor(Date.now() / 1000) + 3600, sub:'mailto:test@example.com' });
const sig = crypto.sign('sha256', Buffer.from(head), { key:crypto.createPrivateKey({ key:jwk, format:'jwk' }), dsaEncoding:'ieee-p1363' }).toString('base64url');
const r = await fetch(endpoint, { method:'POST', headers:{ TTL:'600', Urgency:'high', Authorization:`vapid t=${head}.${sig}, k=${pub}` } });
console.log('push service:', r.status, (await r.text()).slice(0, 200));
