// Vérifie sur un vrai Windows les appels natifs (lancé par GitHub Actions).
const assert = require('node:assert');
const { spawn, execFileSync } = require('node:child_process');
const path = require('node:path');
const win32 = require('../src/main/win32');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (script, ...args) => execFileSync('powershell.exe',
  ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, '..', 'src', 'main', 'scripts', script), ...args],
  { encoding: 'utf8', timeout: 60000 });

(async () => {
  assert.strictEqual(win32.demo, false);
  console.log('fond d\'écran :', win32.wallpaperPath(), '| état barre :', win32.taskbarState(), '| visible :', win32.taskbarVisible());

  const notepad = spawn('notepad.exe', [], { detached: true, stdio: 'ignore' });
  await sleep(5000);
  const list = win32.listWindows();
  console.log(list);
  const found = list.find((w) => /notepad/i.test(w.exe));
  assert.ok(found, 'la fenêtre du Bloc-notes doit être listée avec son chemin');
  win32.minimize(found.hwnd);
  await sleep(500);
  win32.activate(found.hwnd);
  await sleep(500);
  console.log('premier plan :', win32.foreground(), 'attendu :', found.hwnd);
  win32.closeWindow(found.hwnd);
  notepad.unref();

  const media = JSON.parse(ps('media.ps1', '-Once').trim().split('\n').pop());
  console.log('média :', media);
  assert.strictEqual(typeof media.active, 'boolean');
  ps('guard.ps1', '-ParentPid', '999999'); // compile le code de restauration
  console.log('OK');
})().catch((e) => { console.error(e); process.exit(1); });
