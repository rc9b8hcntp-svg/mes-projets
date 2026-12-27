'use strict';
// Icônes fournies par Windows lui-même, via un script PowerShell gardé ouvert.
const path = require('path');
const { spawn, execFile } = require('child_process');

const SCRIPT = path.join(__dirname, 'scripts', 'icons.ps1').replace('app.asar', 'app.asar.unpacked');
const ARGS = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT];

let child = null;
const waiting = new Map(); // clé base64 -> resolve

function stop() {
  child?.kill();
  child = null;
}

function start() {
  const proc = spawn('powershell.exe', ARGS, { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  let buffer = '';
  proc.stdout.setEncoding('utf8');
  proc.stdout.on('data', (chunk) => {
    const lines = (buffer + chunk).split('\n');
    buffer = lines.pop();
    for (const line of lines) {
      try {
        const { k, png } = JSON.parse(line);
        waiting.get(k)?.(png ? 'data:image/png;base64,' + png : null);
        waiting.delete(k);
      } catch { /* ligne inattendue */ }
    }
  });
  const gone = () => {
    if (child === proc) child = null;
    for (const resolve of waiting.values()) resolve(null);
    waiting.clear();
  };
  proc.on('error', gone);
  proc.on('exit', gone);
  proc.stdin.on('error', () => {});
  return proc;
}

/** Icône (data URL) d'un fichier ou d'un élément « shell: », ou null. */
function shellIcon(file) {
  child ||= start();
  const key = Buffer.from(file, 'utf8').toString('base64');
  return new Promise((resolve) => {
    waiting.set(key, resolve);
    child.stdin.write(key + '\n');
  });
}

/** Applications du Microsoft Store présentes dans le menu Démarrer. */
function storeApps() {
  return new Promise((resolve) => {
    execFile('powershell.exe', [...ARGS, '-List'], { windowsHide: true, timeout: 30000, maxBuffer: 4e6 }, (error, stdout) => {
      try {
        const list = JSON.parse(Buffer.from(stdout.trim(), 'base64').toString('utf8'));
        resolve(list.map((a) => ({ name: a.name, path: 'shell:AppsFolder\\' + a.id })));
      } catch { resolve([]); }
    });
  });
}

module.exports = { shellIcon, storeApps, stop };
