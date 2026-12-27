'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, nativeTheme, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');
const { defaultState } = require('./defaults');

const REPO = 'rc9b8hcntp-svg/applauncher';
const isWin = process.platform === 'win32';
const isMac = process.platform === 'darwin';
const SAFE_SCHEMES = new Set(['http:', 'https:', 'mailto:', 'ms-settings:']);

let win = null;
let state = null;
let lastReleaseUrl = null;
const iconCache = new Map();

// Une seule fenêtre à la fois : une 2e instance se ferme sans toucher à la liste
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

/* ------------------------------ Données ------------------------------ */

const storeFile = () => path.join(app.getPath('userData'), 'launcher.json');
const newId = () => crypto.randomUUID();
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// Nettoie une liste (fichier abîmé, import, données venant de l'interface)
function sanitize(raw) {
  const out = { version: 1, categories: [], apps: [] };
  if (!raw || typeof raw !== 'object') return out;

  const seen = new Set();
  for (const c of Array.isArray(raw.categories) ? raw.categories.slice(0, 50) : []) {
    const name = str(c && c.name, 40);
    if (!name) continue;
    let id = str(c.id, 64) || newId();
    if (seen.has(id)) id = newId();
    seen.add(id);
    out.categories.push({ id, name });
  }

  const apps = [];
  const seenApps = new Set();
  for (const a of Array.isArray(raw.apps) ? raw.apps.slice(0, 1000) : []) {
    const name = str(a && a.name, 80);
    const target = str(a && a.target, 1000);
    if (!name || !target) continue;
    let id = str(a.id, 64) || newId();
    if (seenApps.has(id)) id = newId();
    seenApps.add(id);
    apps.push({
      id, name, target,
      description: str(a.description, 500),
      args: str(a.args, 500),
      category: str(a.category, 64),
      task: str(a.task, 120),
    });
  }

  if (!out.categories.length && apps.length) out.categories.push({ id: newId(), name: 'Populaire' });
  const ids = new Set(out.categories.map((c) => c.id));
  for (const a of apps) if (!ids.has(a.category)) a.category = out.categories[0].id;
  out.apps = apps;
  return out;
}

function loadState() {
  let raw;
  try {
    raw = fs.readFileSync(storeFile(), 'utf8');
  } catch {
    return sanitize(defaultState(process.platform)); // premier lancement
  }
  try {
    const s = sanitize(JSON.parse(raw));
    if (s.categories.length) return s;
  } catch { /* fichier illisible */ }
  // Liste illisible : on en garde une copie avant de repartir de la liste par défaut
  try { fs.copyFileSync(storeFile(), storeFile() + '.bak'); } catch { /* sans gravité */ }
  return sanitize(defaultState(process.platform));
}

function saveState() {
  const file = storeFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, file);
}

/* ------------------------------ Lancement ----------------------------- */

function expand(p) {
  let s = p;
  if (s === '~' || s.startsWith('~/') || s.startsWith('~\\')) s = path.join(os.homedir(), s.slice(1));
  if (isWin) s = s.replace(/%([^%]+)%/g, (m, n) => process.env[n] || m);
  return s;
}

const exists = (p) => { try { fs.accessSync(p); return true; } catch { return false; } };

// Trouve le vrai chemin d'un logiciel : chemin complet, ou simple nom (calc.exe, Safari…)
function resolveTarget(target) {
  const t = expand(target);
  if (path.isAbsolute(t)) return exists(t) ? t : null;
  if (/[\\/]/.test(t)) return null;

  const dirs = [];
  if (isWin) {
    const root = process.env.SystemRoot || 'C:\\Windows';
    dirs.push(path.join(root, 'System32'), root);
  }
  dirs.push(...(process.env.PATH || '').split(path.delimiter).filter(Boolean));
  if (isMac) {
    dirs.push('/Applications', '/System/Applications', '/System/Applications/Utilities',
      '/System/Cryptexes/App/System/Applications',
      '/Applications/Utilities', path.join(os.homedir(), 'Applications'));
  }
  const exts = isWin
    ? ['', ...(process.env.PATHEXT || '.EXE;.CMD;.BAT;.COM').split(';').filter(Boolean)]
    : isMac ? ['', '.app'] : [''];
  for (const d of dirs) {
    for (const e of exts) {
      const c = path.join(d, t + e);
      if (exists(c)) return c;
    }
  }
  return null;
}

function urlScheme(t) {
  const m = /^([a-z][a-z0-9+.-]+):/i.exec(t);
  return m && m[1].length > 1 ? m[1].toLowerCase() + ':' : null; // « C: » n'est pas un lien
}

function splitArgs(s) {
  const out = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(s || ''))) out.push(m[1] ?? m[2] ?? m[3]);
  return out;
}

function spawnDetached(cmd, args, shellMode) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (r) => { if (!done) { done = true; resolve(r); } };
    try {
      const child = spawn(cmd, args, { detached: true, stdio: 'ignore', shell: !!shellMode });
      child.on('error', (e) => finish({ ok: false, error: e.message }));
      child.unref();
      setTimeout(() => finish({ ok: true }), 400);
    } catch (e) {
      finish({ ok: false, error: e.message });
    }
  });
}

async function launchApp(id) {
  const a = state.apps.find((x) => x.id === id);
  if (!a) return { ok: false, error: 'Logiciel introuvable dans la liste.' };

  const scheme = urlScheme(a.target);
  if (scheme) {
    if (!SAFE_SCHEMES.has(scheme)) return { ok: false, error: `Type de lien non autorisé (${scheme}).` };
    try { await shell.openExternal(a.target); return { ok: true }; }
    catch (e) { return { ok: false, error: e.message }; }
  }

  const resolved = resolveTarget(a.target);
  if (!resolved) return { ok: false, error: `« ${a.target} » est introuvable sur cet ordinateur. Cliquez sur Modifier pour corriger le chemin.` };

  const args = splitArgs(a.args);
  if (!args.length) {
    const err = await shell.openPath(resolved);
    return err ? { ok: false, error: err } : { ok: true };
  }
  if (isMac && resolved.endsWith('.app')) return spawnDetached('open', ['-a', resolved, '--args', ...args], false);
  if (isWin && /\.(bat|cmd)$/i.test(resolved)) return spawnDetached(`"${resolved}"`, args.map((x) => `"${x}"`), true);
  return spawnDetached(resolved, args, false);
}

const ICON_PX = 64;
const iconFails = new Map(); // site -> heure avant laquelle on ne réessaie pas (hors ligne, etc.)

const withTimeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r(null), ms))]);

// Réduit les très grandes icônes (un .icns fait 1024 px) pour garder des données légères
function fit(img) {
  const { width } = img.getSize();
  return width <= ICON_PX * 2 ? img : img.resize({ width: ICON_PX * 2, quality: 'best' });
}

// Mac : l'icône haute définition est dans le paquet .app (Contents/Resources/*.icns)
function macBundleIcon(appPath) {
  try {
    const dir = path.join(appPath, 'Contents', 'Resources');
    let name = 'AppIcon.icns';
    try {
      const plist = fs.readFileSync(path.join(appPath, 'Contents', 'Info.plist'), 'utf8');
      const m = /<key>CFBundleIconFile<\/key>\s*<string>([^<]+)<\/string>/.exec(plist);
      if (m) name = /\.icns$/i.test(m[1]) ? m[1] : m[1] + '.icns';
    } catch { /* Info.plist binaire : on essaie AppIcon.icns */ }
    const img = nativeImage.createFromPath(path.join(dir, name));
    return img.isEmpty() ? null : img;
  } catch { return null; }
}

// Windows : Electron renvoie parfois l'icône générique « fenêtre » pour un .exe.
// On lit donc la vraie icône avec PowerShell (System.Drawing), 3 à la fois, puis on la garde sur le disque.
const psQueue = [];
let psRunning = 0;
function psNext() {
  while (psRunning < 3 && psQueue.length) { psRunning++; psQueue.shift()(); }
}
function psRun(task) {
  return new Promise((resolve) => {
    psQueue.push(() => task().then(resolve, () => resolve(null)).finally(() => { psRunning--; psNext(); }));
    psNext();
  });
}

const PS_SCRIPT = [
  'Add-Type -AssemblyName System.Drawing',
  '$i = [System.Drawing.Icon]::ExtractAssociatedIcon($env:AL_ICON_PATH)',
  'if (-not $i) { exit 1 }',
  '$m = New-Object System.IO.MemoryStream',
  '$i.ToBitmap().Save($m, [System.Drawing.Imaging.ImageFormat]::Png)',
  '[Console]::Out.Write([Convert]::ToBase64String($m.ToArray()))',
].join('; ');

function winExeIcon(file) {
  return psRun(() => new Promise((resolve) => {
    const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    execFile(exists(ps) ? ps : 'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(PS_SCRIPT, 'utf16le').toString('base64')],
      { env: { ...process.env, AL_ICON_PATH: file }, windowsHide: true, timeout: 10000, maxBuffer: 5 * 1024 * 1024 },
      (err, stdout) => {
        if (err || !stdout) return resolve(null);
        try {
          const img = nativeImage.createFromBuffer(Buffer.from(String(stdout).trim(), 'base64'));
          resolve(img.isEmpty() ? null : img);
        } catch { resolve(null); }
      });
  }));
}

async function winCachedIcon(resolved) {
  let st;
  try { st = fs.statSync(resolved); } catch { return null; }
  if (st.isDirectory()) return null; // les dossiers : l'icône d'Electron est la bonne
  const file = path.join(app.getPath('userData'), 'icons',
    'win-' + crypto.createHash('sha1').update(resolved + '|' + st.mtimeMs).digest('hex') + '.png');
  const cached = nativeImage.createFromPath(file);
  if (!cached.isEmpty()) return cached;
  const img = await winExeIcon(resolved);
  if (img) {
    try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, img.toPNG()); } catch { /* sans gravité */ }
  }
  return img;
}

async function localIcon(resolved) {
  const tries = [];
  if (isMac && resolved.endsWith('.app')) tries.push(async () => macBundleIcon(resolved));
  if (isWin) tries.push(() => winCachedIcon(resolved));
  tries.push(() => app.getFileIcon(resolved, { size: 'large' }));
  for (const t of tries) {
    try {
      const img = await t();
      if (img && !img.isEmpty()) return fit(img).toDataURL();
    } catch { /* on passe à la méthode suivante */ }
  }
  return null;
}

// Sites web : favicon récupérée une fois, puis gardée sur le disque (fonctionne ensuite hors ligne)
async function webIcon(target) {
  let u;
  try { u = new URL(target); } catch { return null; }
  const key = u.host;
  if (iconCache.has('web:' + key)) return iconCache.get('web:' + key);
  const file = path.join(app.getPath('userData'), 'icons', crypto.createHash('sha1').update(key).digest('hex') + '.png');
  try {
    const cached = nativeImage.createFromPath(file);
    if (!cached.isEmpty()) {
      const url = cached.toDataURL();
      iconCache.set('web:' + key, url);
      return url;
    }
  } catch { /* pas encore en cache */ }
  if ((iconFails.get(key) || 0) > Date.now()) return null;

  const sources = [
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(u.hostname)}&sz=64`,
    `${u.protocol}//${u.host}/favicon.ico`,
  ];
  for (const src of sources) {
    try {
      const res = await fetch(src, { signal: AbortSignal.timeout(4000) });
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 50 || buf.length > 300000) continue;
      const img = nativeImage.createFromBuffer(buf);
      if (img.isEmpty()) continue;
      const small = fit(img);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, small.toPNG());
      const url = small.toDataURL();
      iconCache.set('web:' + key, url);
      return url;
    } catch { /* source suivante */ }
  }
  iconFails.set(key, Date.now() + 60000);
  return null;
}

async function iconFor(target) {
  if (typeof target !== 'string') return null;
  const scheme = urlScheme(target);
  if (scheme === 'http:' || scheme === 'https:') return webIcon(target);
  if (scheme) return null;
  const resolved = resolveTarget(target);
  if (!resolved) return null;
  if (iconCache.has(resolved)) return iconCache.get(resolved);
  const url = await localIcon(resolved);
  if (url) iconCache.set(resolved, url);
  return url;
}

/* ------------------------------ Mises à jour -------------------------- */

function cmpVer(a, b) {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

/* ------------------------------ IPC ----------------------------------- */

ipcMain.handle('get-state', () => state);

ipcMain.handle('save-state', (_e, raw) => {
  state = sanitize(raw);
  if (!state.categories.length) state = sanitize(defaultState(process.platform));
  try { saveState(); } catch (e) { return { ok: false, error: e.message, state }; }
  return { ok: true, state };
});

ipcMain.handle('launch', (_e, id) => launchApp(String(id)));
ipcMain.handle('get-icon', (_e, target) => iconFor(target));
ipcMain.handle('version', () => app.getVersion());

ipcMain.handle('pick-target', async () => {
  const opts = {
    title: 'Choisir un logiciel',
    properties: ['openFile'],
    filters: isWin
      ? [{ name: 'Programmes', extensions: ['exe', 'lnk', 'bat', 'cmd', 'com'] }, { name: 'Tous les fichiers', extensions: ['*'] }]
      : [],
  };
  if (isMac) opts.defaultPath = '/Applications';
  const r = await dialog.showOpenDialog(win, opts);
  return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
});

ipcMain.handle('export', async () => {
  const r = await dialog.showSaveDialog(win, {
    title: 'Exporter ma liste',
    defaultPath: 'app-launcher-liste.json',
    filters: [{ name: 'Liste App Launcher', extensions: ['json'] }],
  });
  if (r.canceled || !r.filePath) return { ok: false, canceled: true };
  try {
    fs.writeFileSync(r.filePath, JSON.stringify(state, null, 2));
    return { ok: true, path: r.filePath };
  } catch (e) {
    return { ok: false, error: e.message };
  }
});

ipcMain.handle('import', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Importer une liste',
    properties: ['openFile'],
    filters: [{ name: 'Liste App Launcher', extensions: ['json'] }],
  });
  if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true };

  let imported;
  try {
    imported = sanitize(JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8')));
  } catch {
    return { ok: false, error: 'Ce fichier n\'est pas une liste App Launcher valide.' };
  }
  if (!imported.apps.length) return { ok: false, error: 'Ce fichier ne contient aucun logiciel.' };

  const choice = await dialog.showMessageBox(win, {
    type: 'question',
    title: 'Importer une liste',
    message: `${imported.apps.length} logiciel(s) trouvé(s) dans ce fichier.`,
    detail: 'Fusionner ajoute ces logiciels à votre liste actuelle. Remplacer efface votre liste actuelle.',
    buttons: ['Fusionner', 'Remplacer', 'Annuler'],
    defaultId: 0,
    cancelId: 2,
  });
  if (choice.response === 2) return { ok: false, canceled: true };

  if (choice.response === 1) {
    state = imported;
  } else {
    const catMap = new Map();
    for (const c of imported.categories) {
      let mine = state.categories.find((x) => x.name.toLowerCase() === c.name.toLowerCase());
      if (!mine) { mine = { id: newId(), name: c.name }; state.categories.push(mine); }
      catMap.set(c.id, mine.id);
    }
    for (const a of imported.apps) {
      const dup = state.apps.some((x) => x.name === a.name && x.target === a.target);
      if (!dup) state.apps.push({ ...a, id: newId(), category: catMap.get(a.category) || state.categories[0].id });
    }
    state = sanitize(state);
  }
  try { saveState(); } catch (e) { return { ok: false, error: e.message }; }
  return { ok: true, state };
});

ipcMain.handle('check-update', async () => {
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'App-Launcher' },
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 404) return { ok: true, newer: false, none: true, current: app.getVersion() };
    if (!res.ok) return { ok: false, error: `GitHub a répondu ${res.status}.` };
    const j = await res.json();
    const latest = String(j.tag_name || '').replace(/^v/, '');
    lastReleaseUrl = typeof j.html_url === 'string' && j.html_url.startsWith(`https://github.com/${REPO}/`)
      ? j.html_url : `https://github.com/${REPO}/releases`;
    return { ok: true, latest, current: app.getVersion(), newer: cmpVer(latest, app.getVersion()) > 0 };
  } catch {
    return { ok: false, error: 'Impossible de joindre GitHub. Vérifiez votre connexion.' };
  }
});

ipcMain.handle('open-update', () => shell.openExternal(lastReleaseUrl || `https://github.com/${REPO}/releases`));

/* ------------------------------ Fenêtre ------------------------------- */

function createWindow() {
  const iconPath = path.join(__dirname, 'build', 'icon.png');
  win = new BrowserWindow({
    width: 780,
    height: 680,
    minWidth: 640,
    minHeight: 540,
    title: 'App Launcher',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1f2023' : '#f0f0f0',
    icon: exists(iconPath) ? iconPath : undefined,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.once('ready-to-show', () => win.show());
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('closed', () => { win = null; });
}

app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

app.whenReady().then(() => {
  if (!gotLock) return;
  state = loadState();
  try { saveState(); } catch { /* sans gravité */ }

  Menu.setApplicationMenu(isMac
    ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }])
    : null);

  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => {
  if (!isMac) app.quit();
});
