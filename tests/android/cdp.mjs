// Run JS in the site's page inside the app (or in Chrome) on the emulator.
//   adb forward tcp:19333 localabstract:chrome_devtools_remote
//   node tests/android/cdp.mjs 'Notification.permission'
// (9222 may belong to another tool on this Mac; remove the forward afterwards.)
const PORT = process.env.CDP_PORT || 19333;
const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
const page = list.find(x => x.type === 'page' && x.url.includes('/Planner/'));
if(!page){ console.log('no page:', list.map(x => x.type + ' ' + x.url)); process.exit(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
ws.onmessage = m => {
  const d = JSON.parse(m.data);
  if(d.id !== 1) return;
  console.log(JSON.stringify(d.result?.result?.value ?? d.result ?? d.error));
  process.exit(0);
};
ws.send(JSON.stringify({ id:1, method:'Runtime.evaluate', params:{ expression:process.argv[2], awaitPromise:true, returnByValue:true, userGesture:true } }));
setTimeout(() => { console.log('timeout'); process.exit(2); }, 30000);
