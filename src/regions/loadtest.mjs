// Headless load test: node loadtest.mjs <file.html> [port]
import { spawn } from 'node:child_process';
const file = process.argv[2], port = +(process.argv[3] || 9361);
const chrome = spawn('google-chrome', ['--headless=new', `--remote-debugging-port=${port}`, '--no-sandbox',
  '--disable-gpu', '--window-size=1600,900', `--user-data-dir=/workspace/crownfall-src/regions/sandbox/chrome_prof_${port}`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let tabs; for (let i = 0; i < 50; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(200); } }
const ws = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let id = 0; const pend = {}; const errors = [];
ws.onmessage = e => { const m = JSON.parse(e.data);
  if (m.id && pend[m.id]) { pend[m.id](m); delete pend[m.id]; }
  if (m.method === 'Runtime.exceptionThrown') errors.push('EXC ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('CONSOLE ' + m.params.args.map(a => a.value ?? a.description).join(' '));
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push('LOG ' + m.params.entry.text + ' ' + (m.params.entry.url || ''));
};
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  return r.result?.exceptionDetails ? 'ERR ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text) : r.result?.result?.value; };
await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
await send('Page.navigate', { url: 'file://' + file });
await sleep(6000);
console.log('after load: errors =', errors.length);
const hasHook = await ev('typeof window.__P');
if (hasHook === 'object') {
  console.log('provinces[] length:', await ev('__P.pv().length'));
  console.log('newCampaign:', await ev('(()=>{__P.nc();return "ok"})()'));
  await sleep(1500);
  const ger = await ev('__P.nat().findIndex(n=>n.name==="Germany")');
  console.log('startAs Germany:', await ev(`(()=>{__P.sa(${ger});return "ok"})()`));
  await sleep(2500);
  console.log('provinces after start:', await ev('__P.pv().length'),
    ' Germany owns:', await ev(`__P.pv().filter(p=>p.owner===${ger}).length`),
    ' France owns:', await ev('(()=>{const f=__P.nat().findIndex(n=>n.name==="France");return __P.pv().filter(p=>p.owner===f).length})()'),
    ' capitals:', await ev('__P.pv().filter(p=>p.capital).length'));
} else console.log('no test hook in this file (hook=' + hasHook + '); checked load only');
await send('Page.captureScreenshot', { format: 'png' }).then(r => { if (r.result?.data) { import('node:fs').then(fs => fs.writeFileSync(file.replace(/\.html$/, '') + '_shot.png', Buffer.from(r.result.data, 'base64'))); } });
await sleep(500);
console.log('total errors:', errors.length); errors.slice(0, 20).forEach(e => console.log('  ' + e));
ws.close(); chrome.kill('SIGKILL'); process.exit(0);
