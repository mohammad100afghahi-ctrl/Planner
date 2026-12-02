// The «قفل» channel from outside (listens next to the site's own ui-lock.js): reloads the site's page inside the app (so the port that Chrome hands
// over on load is caught), then runs each argument as JS with tAsk(op, args) and tOpen(path) defined.
//   adb forward tcp:19333 localabstract:chrome_devtools_remote
//   node tests/android/bridge.mjs 'tAsk("state")' 'tAsk("site", { text:"youtube.com" })'
const PORT = process.env.CDP_PORT || 19333;
const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
const page = list.find(x => x.type === 'page' && x.url.includes('/Planner/'));
if(!page){ console.log('no page:', list.map(x => x.type + ' ' + x.url)); process.exit(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let n = 0; const waits = {};
ws.onmessage = m => { const d = JSON.parse(m.data); if(waits[d.id]){ waits[d.id](d); delete waits[d.id]; } };
const call = (method, params = {}) => new Promise(r => { const id = ++n; waits[id] = r; ws.send(JSON.stringify({ id, method, params })); });
await call('Page.enable');
await call('Page.addScriptToEvaluateOnNewDocument', { source: `
  addEventListener('message', e => { if(e.ports && e.ports[0]){ window.__bp = e.ports[0]; window.__bp.addEventListener('message', m => { let d = JSON.parse(m.data); if(d.type === 'part'){ const p = window.__bparts[d.part] = window.__bparts[d.part] || []; p[d.i] = d.data; if(p.filter(x => x !== undefined).length < d.n) return; delete window.__bparts[d.part]; d = JSON.parse(p.join('')); } const w = window.__bw[d.id]; if(w){ delete window.__bw[d.id]; w(d); } }); window.__bp.start(); } }, true);
  window.__bw = {}; window.__bn = 1000; window.__bparts = {};
  window.tAsk = (op, args = {}) => new Promise(r => { const id = ++window.__bn; window.__bw[id] = r; window.__bp.postMessage(JSON.stringify({ id, op, args })); setTimeout(() => r('timeout'), op === 'apps' ? 30000 : 8000); });
  window.tOpen = path => { location.href = 'intent://lock/' + path + '#Intent;scheme=madar;package=app.madar;end'; return path; };` });
await call('Page.reload', { ignoreCache: true });
await new Promise(r => setTimeout(r, 7000));
for(const expr of process.argv.slice(2)){
  const d = await call('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
  const v = d.result?.result?.value ?? d.result ?? d.error;
  console.log(JSON.stringify(v).replace(/data:image[^"\\]*/g, 'img').slice(0, 2000));
}
process.exit(0);
