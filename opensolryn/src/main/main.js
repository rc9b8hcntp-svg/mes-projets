'use strict';
const { app, BrowserWindow, Menu, Tray, ipcMain, screen, shell, dialog, globalShortcut, nativeImage, session, desktopCapturer } = require('electron');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const logic = require('./logic');
const win32 = require('./win32');
const shellIcons = require('./icons');

const REPO = 'rc9b8hcntp-svg/opensolryn';
const UI = path.join(__dirname, '..', 'ui');
const SCRIPTS = path.join(__dirname, 'scripts').replace('app.asar', 'app.asar.unpacked');
const THICKNESS = 72;
const WIDGETS = { music: [340, 150], weather: [260, 190], calendar: [280, 330] };

let settings, bar, launcher, settingsWin, tray, mediaProc;
const widgets = {};
let media = { active: false };
let cover = null;
let windows = [];
let lastDock = '';
let guarded = false;
let sentWallpaper = '';
let weather = { at: 0, city: '', data: null };
let wallpaper = { key: '', url: null };
const icons = new Map(); // chemin -> { url, ready }
let store = []; // applications du Microsoft Store

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const stateFile = () => path.join(app.getPath('userData'), 'taskbar-state.json');
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const save = () => fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2));
const hwndOf = (w) => {
  const b = w.getNativeWindowHandle();
  return b.length >= 8 ? Number(b.readBigUInt64LE()) : b.readUInt32LE();
};
const allWindows = () => [bar, launcher, settingsWin, ...Object.values(widgets)].filter((w) => w && !w.isDestroyed());
const broadcast = (name, data) => allWindows().forEach((w) => w.webContents.send(name, data));

function makeWindow(page, options, query) {
  const w = new BrowserWindow({
    show: false, frame: false, transparent: true, resizable: false, maximizable: false, fullscreenable: false,
    skipTaskbar: true, hasShadow: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, backgroundThrottling: false },
    ...options,
  });
  w.loadFile(path.join(UI, page), { query });
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', (e) => e.preventDefault());
  w.on('move', () => w.webContents.send('bounds', w.getBounds()));
  w.on('resize', () => w.webContents.send('bounds', w.getBounds()));
  return w;
}

/* ---------- barre ---------- */

function layoutBar() {
  if (!bar) return;
  const d = screen.getPrimaryDisplay();
  const b = d.bounds;
  const area = { left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height };
  let r = logic.edgeRect(settings.edge, area, THICKNESS);
  const hwnd = hwndOf(bar);
  if (settings.autoHide) win32.appbarRemove(hwnd);
  else if (!win32.demo) {
    const phys = screen.dipToScreenRect(null, b);
    const out = win32.appbarSet(hwnd, settings.edge,
      { left: phys.x, top: phys.y, right: phys.x + phys.width, bottom: phys.y + phys.height },
      Math.round(THICKNESS * d.scaleFactor));
    const dip = screen.screenToDipRect(null, { x: out.left, y: out.top, width: out.right - out.left, height: out.bottom - out.top });
    r = { left: dip.x, top: dip.y, right: dip.x + dip.width, bottom: dip.y + dip.height };
  }
  bar.setBounds({ x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top });
  bar.webContents.send('bounds', bar.getBounds());
}

let awaySince = 0;
function barVisibility() {
  if (!bar) return;
  const d = screen.getPrimaryDisplay();
  let show = true;
  if (!win32.demo) {
    const p = screen.dipToScreenRect(null, d.bounds);
    if (win32.fullscreenForeground({ left: p.x, top: p.y, right: p.x + p.width, bottom: p.y + p.height })) show = false;
  }
  if (show && settings.autoHide) {
    const c = screen.getCursorScreenPoint(), b = d.bounds, r = bar.getBounds();
    const atEdge = { bottom: c.y >= b.y + b.height - 2, top: c.y <= b.y + 1, left: c.x <= b.x + 1, right: c.x >= b.x + b.width - 2 }[settings.edge];
    const inside = bar.isVisible() && c.x >= r.x && c.x <= r.x + r.width && c.y >= r.y && c.y <= r.y + r.height;
    if (atEdge || inside) awaySince = 0;
    else awaySince = awaySince || Date.now();
    show = atEdge || inside || (bar.isVisible() && Date.now() - awaySince < 700);
  }
  if (show && !bar.isVisible()) bar.showInactive();
  if (!show && bar.isVisible()) bar.hide();
}

/* ---------- barre des tâches Windows ---------- */

function hideTaskbar() {
  if (win32.demo) return;
  let saved = readJson(stateFile()); // présent après un arrêt brutal : on garde l'état d'origine
  if (!saved) {
    saved = { state: win32.taskbarState() };
    fs.writeFileSync(stateFile(), JSON.stringify(saved));
  }
  if (!guarded) {
    guarded = true;
    spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(SCRIPTS, 'guard.ps1'),
      '-Spawn', '-ParentPid', String(process.pid), '-State', String(saved.state), '-StateFile', stateFile()],
      { stdio: 'ignore', windowsHide: true }).unref();
  }
  win32.taskbarHide();
}

function restoreTaskbar() {
  const saved = readJson(stateFile());
  if (!saved) return;
  win32.taskbarShow(saved.state);
  fs.rmSync(stateFile(), { force: true });
}

/* ---------- applications ---------- */

function defaultPins() {
  const pins = [
    { name: 'Explorateur', path: path.win32.join(process.env.WINDIR || 'C:\\Windows', 'explorer.exe') },
    { name: 'Corbeille', path: 'shell:RecycleBinFolder' },
  ];
  const edge = path.win32.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe');
  if (win32.demo || fs.existsSync(edge)) pins.push({ name: 'Edge', path: edge });
  return pins;
}
const pins = () => settings.pins || defaultPins();

function iconEntry(file) {
  if (!file || win32.demo) return { url: null, ready: Promise.resolve(null) };
  let entry = icons.get(file);
  if (!entry) {
    entry = { url: null };
    entry.ready = shellIcons.shellIcon(file)
      // Secours d'Electron (32 px) pour les fichiers que le shell refuse.
      .then((url) => url || (file.startsWith('shell:') ? null : app.getFileIcon(file, { size: 'large' }).then((i) => i.toDataURL())))
      .catch(() => null)
      .then((url) => (entry.url = url));
    icons.set(file, entry);
  }
  return entry;
}

async function dock() {
  const fg = win32.foreground();
  const items = logic.buildDock(pins(), windows);
  // Sans attendre : la barre s'affiche tout de suite, les icônes arrivent au rafraîchissement suivant.
  return items.map((i) => ({ ...i, icon: iconEntry(i.exe || i.path).url, active: i.windows.some((w) => w.hwnd === fg) }));
}

function launch(file) {
  if (win32.demo) return;
  if (file.startsWith('shell:')) spawn('explorer.exe', [file], { detached: true }).unref();
  else shell.openPath(file);
}

function startMenuApps() {
  if (win32.demo) return ['Bloc-notes', 'Calculatrice', 'Discord', 'Paint', 'Spotify', 'Visual Studio Code'].map((n) => ({ name: n, path: n }));
  const roots = [process.env.ProgramData, process.env.APPDATA].filter(Boolean)
    .map((r) => path.join(r, 'Microsoft', 'Windows', 'Start Menu', 'Programs'));
  const found = new Map();
  const walk = (dir) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(lnk|url)$/i.test(e.name) && !/uninstall|désinstall/i.test(e.name)) {
        found.set(e.name.replace(/\.(lnk|url)$/i, ''), p);
      }
    }
  };
  roots.forEach(walk);
  return [...found].map(([name, p]) => ({ name, path: p })).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

function allApps() {
  const found = startMenuApps();
  const names = new Set(found.map((a) => a.name.toLowerCase()));
  return found.concat(store.filter((a) => !names.has(a.name.toLowerCase())))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

async function loadApps() {
  if (win32.demo) return;
  store = await shellIcons.storeApps();
  allApps().forEach((a) => iconEntry(a.path)); // préparées à l'avance pour le lanceur
}

function pinFile(file, name) {
  let target = file;
  if (/\.lnk$/i.test(file)) { try { target = shell.readShortcutLink(file).target || file; } catch { /* raccourci spécial */ } }
  const list = pins().filter((p) => p.path.toLowerCase() !== file.toLowerCase());
  list.push({ name: name || path.basename(file).replace(/\.(lnk|exe|url)$/i, ''), path: file, target });
  settings.pins = list;
  save();
}

function popup(win, template) {
  if (!win) return;
  // La barre ne prend jamais le focus ; il le faut pourtant pour qu'un menu se ferme au clic extérieur.
  win.setFocusable(true);
  win.focus();
  Menu.buildFromTemplate(template).popup({ window: win, callback: () => { if (win === bar) win.setFocusable(false); } });
}

function appMenu(item) {
  const t = item.windows.map((w) => ({ label: w.title.slice(0, 60), click: () => win32.activate(w.hwnd) }));
  if (t.length) t.push({ type: 'separator' });
  if (item.path) t.push({ label: 'Ouvrir une nouvelle fenêtre', click: () => launch(item.path) });
  if (item.pinned) {
    t.push({ label: 'Détacher de la barre', click: () => { settings.pins = pins().filter((p) => p.path !== item.path); save(); refresh(true); } });
  } else if (item.path) {
    t.push({ label: 'Épingler à la barre', click: () => { pinFile(item.path, item.name); refresh(true); } });
  }
  if (item.windows.length) t.push({ label: 'Fermer', click: () => item.windows.forEach((w) => win32.closeWindow(w.hwnd)) });
  popup(bar, t);
}

/* ---------- musique ---------- */

const powershell = (args, options) => spawn('powershell.exe',
  ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(SCRIPTS, 'media.ps1'), ...args],
  { windowsHide: true, ...options });

function onMedia(m) {
  if (m.cover !== undefined) cover = m.cover;
  media = { ...m, cover: m.active ? cover : null };
  broadcast('media', media);
}

function startMedia() {
  if (win32.demo) {
    onMedia({ active: true, title: 'Morceau de démonstration', artist: 'opensolryn', playing: true, position: 47, duration: 201, cover: null });
    return;
  }
  mediaProc = powershell(['-ParentPid', String(process.pid)]);
  let buffer = '';
  mediaProc.stdout.setEncoding('utf8');
  mediaProc.stdout.on('data', (chunk) => {
    const lines = (buffer + chunk).split('\n');
    buffer = lines.pop();
    for (const line of lines) { try { onMedia(JSON.parse(line)); } catch { /* ligne non JSON */ } }
  });
}

/* ---------- météo, fond d'écran, mises à jour ---------- */

async function getJson(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'opensolryn' }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

async function getWeather() {
  if (weather.city === settings.city && Date.now() - weather.at < 15 * 60000) return weather.data;
  const city = settings.city;
  try {
    const geo = await getJson('https://geocoding-api.open-meteo.com/v1/search?count=1&language=fr&name=' + encodeURIComponent(city));
    const place = geo.results?.[0];
    if (!place) throw new Error('Ville introuvable');
    const f = await getJson('https://api.open-meteo.com/v1/forecast?timezone=auto&forecast_days=4&current=temperature_2m,weather_code,is_day'
      + '&daily=temperature_2m_max,temperature_2m_min,weather_code'
      + `&latitude=${place.latitude}&longitude=${place.longitude}`);
    const [icon, label] = logic.weatherLabel(f.current.weather_code, f.current.is_day);
    weather = { at: Date.now(), city, data: {
      city: place.name, temp: Math.round(f.current.temperature_2m), icon, label,
      days: f.daily.time.map((date, i) => ({ date, icon: logic.weatherLabel(f.daily.weather_code[i])[0],
        max: Math.round(f.daily.temperature_2m_max[i]), min: Math.round(f.daily.temperature_2m_min[i]) })),
    } };
  } catch (e) {
    return { error: e.message === 'Ville introuvable' ? e.message : 'Météo indisponible' };
  }
  return weather.data;
}

function getWallpaper() {
  const d = screen.getPrimaryDisplay();
  // Windows garde aussi une copie JPEG du fond : utile si l'original est absent ou illisible (BMP…).
  const files = [win32.wallpaperPath(), path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Themes', 'TranscodedWallpaper')]
    .filter((f) => f && fs.existsSync(f));
  const key = files.map((f) => `${f}:${fs.statSync(f).mtimeMs}`).join('|') + `:${d.bounds.width}x${d.bounds.height}`;
  if (key !== wallpaper.key) {
    let url = null;
    for (const file of files) {
      const img = nativeImage.createFromBuffer(fs.readFileSync(file));
      if (img.isEmpty()) continue;
      const width = Math.min(img.getSize().width, 1920);
      url = 'data:image/jpeg;base64,' + img.resize({ width, quality: 'good' }).toJPEG(85).toString('base64');
      break;
    }
    wallpaper = { key, url };
  }
  return { key: wallpaper.key, url: wallpaper.url, screen: d.bounds };
}

async function checkUpdate() {
  try {
    const r = await getJson(`https://api.github.com/repos/${REPO}/releases/latest`);
    if (!logic.isNewer(r.tag_name, app.getVersion())) return { message: `opensolryn ${app.getVersion()} est à jour.` };
    return { message: `Version ${r.tag_name} disponible.`, notes: r.body || '', url: r.html_url };
  } catch {
    return { message: 'Aucune version publiée trouvée (ou dépôt privé, ou pas de connexion).' };
  }
}

/* ---------- widgets, lanceur, réglages ---------- */

function syncWidgets() {
  const area = screen.getPrimaryDisplay().workArea;
  let y = area.y + 24;
  for (const [name, [width, height]] of Object.entries(WIDGETS)) {
    const wanted = settings.widgets[name];
    if (wanted && !widgets[name]) {
      const saved = settings.widgetPos[name];
      const visible = saved && screen.getAllDisplays().some(({ bounds: b }) =>
        saved[0] >= b.x && saved[1] >= b.y && saved[0] < b.x + b.width - 40 && saved[1] < b.y + b.height - 40);
      const [x, py] = visible ? saved : [area.x + area.width - width - 24, y];
      const w = makeWindow('widget.html', { width, height, x, y: py, focusable: name === 'calendar', minimizable: false }, { type: name });
      widgets[name] = w;
      w.once('ready-to-show', () => { w.showInactive(); win32.sendToBottom(hwndOf(w)); });
      w.on('moved', () => { settings.widgetPos[name] = w.getPosition(); save(); win32.sendToBottom(hwndOf(w)); });
      w.on('focus', () => win32.sendToBottom(hwndOf(w))); // reste derrière les applications
      w.on('closed', () => delete widgets[name]);
    } else if (!wanted && widgets[name]) {
      widgets[name].destroy();
      delete widgets[name];
    }
    y += height + 16;
  }
}

function toggleLauncher() {
  if (launcher) { launcher.close(); return; }
  const d = screen.getPrimaryDisplay().bounds;
  const width = 640, height = 520, gap = THICKNESS + 8;
  const x = { left: d.x + gap, right: d.x + d.width - width - gap }[settings.edge] ?? d.x + Math.round((d.width - width) / 2);
  const y = { top: d.y + gap, bottom: d.y + d.height - height - gap }[settings.edge] ?? d.y + Math.round((d.height - height) / 2);
  const w = launcher = makeWindow('launcher.html', { width, height, x, y, alwaysOnTop: true });
  w.once('ready-to-show', () => { w.show(); w.focus(); });
  w.on('blur', () => { if (!w.isDestroyed()) w.close(); });
  w.on('closed', () => { if (launcher === w) launcher = null; });
}

function openSettings() {
  if (settingsWin) { settingsWin.focus(); return; }
  settingsWin = makeWindow('settings.html', {
    width: 620, height: 720, frame: true, transparent: false, resizable: true, skipTaskbar: false,
    title: 'Réglages opensolryn', backgroundColor: '#16171d', autoHideMenuBar: true,
  });
  settingsWin.removeMenu();
  settingsWin.once('ready-to-show', () => settingsWin.show());
  settingsWin.on('closed', () => { settingsWin = null; });
}

function apply(patch) {
  settings = logic.normalizeSettings({ ...settings, ...patch });
  save();
  if ('hideWindowsTaskbar' in patch) (settings.hideWindowsTaskbar ? hideTaskbar : restoreTaskbar)();
  if ('edge' in patch || 'autoHide' in patch || 'hideWindowsTaskbar' in patch) setTimeout(layoutBar, 200);
  if ('widgets' in patch) syncWidgets();
  if ('startWithWindows' in patch) app.setLoginItemSettings({ openAtLogin: settings.startWithWindows });
  broadcast('settings', settings);
  if ('visualizer' in patch) allowAudio();
}

// executeJavaScript avec « geste utilisateur » : nécessaire pour démarrer la capture audio.
const allowAudio = () => bar?.webContents.executeJavaScript('window.allowAudio && window.allowAudio()', true).catch(() => {});

async function refresh(force) {
  if (!win32.demo && settings.hideWindowsTaskbar && win32.taskbarVisible()) hideTaskbar();
  windows = logic.identifyStoreWindows(win32.listWindows(), store);
  const items = await dock();
  const sig = JSON.stringify(items.map((i) => [i.id, i.active, Boolean(i.icon), i.windows.map((w) => w.title)]));
  if (force || sig !== lastDock) { lastDock = sig; bar?.webContents.send('dock', items); }
}

/* ---------- appels depuis l'interface ---------- */

const api = {
  settings: () => settings,
  apply: (patch) => apply(patch),
  media: () => media,
  dock,
  weather: getWeather,
  wallpaper: getWallpaper,
  bounds: (_a, win) => win.getBounds(),
  async clickApp(_w, id) {
    const item = (await dock()).find((i) => i.id === id);
    if (!item) return;
    if (!item.windows.length) launch(item.path);
    else if (item.windows.length > 1) appMenu(item);
    else if (item.active) win32.minimize(item.windows[0].hwnd);
    else win32.activate(item.windows[0].hwnd);
  },
  async menuApp(_w, id) {
    const item = (await dock()).find((i) => i.id === id);
    if (item) appMenu(item);
  },
  mediaKey: (key) => win32.tapKeys([{ prev: 0xB1, toggle: 0xB3, next: 0xB0 }[key]].filter(Boolean)),
  seek(seconds) {
    if (!win32.demo && Number.isFinite(seconds) && seconds >= 0) powershell(['-Once', '-Seek', String(seconds)], { stdio: 'ignore' });
  },
  system(what) {
    const keys = { start: [0x5B], quick: [0x5B, 0x41], notifications: [0x5B, 0x4E], desktop: [0x5B, 0x44] }[what];
    if (keys) win32.tapKeys(keys);
  },
  launcher: () => toggleLauncher(),
  openSettings: () => openSettings(),
  apps: async () => Promise.all(allApps().map(async (a) => ({ ...a, icon: await iconEntry(a.path).ready }))),
  launchApp(file) {
    if (!allApps().some((a) => a.path === file)) return;
    launch(file);
    launcher?.close();
  },
  menuLauncher(file) {
    const found = allApps().find((a) => a.path === file);
    if (found) popup(launcher, [{ label: 'Épingler à la barre', click: () => { pinFile(found.path, found.name); refresh(true); } }]);
  },
  close: (_a, win) => win.close(),
  async addPin() {
    const r = await dialog.showOpenDialog(settingsWin, { properties: ['openFile'], filters: [{ name: 'Applications', extensions: ['exe', 'lnk'] }] });
    if (!r.canceled) { pinFile(r.filePaths[0]); refresh(true); broadcast('settings', settings); }
  },
  resetPins() { settings.pins = null; save(); refresh(true); broadcast('settings', settings); },
  checkUpdate,
  openRelease: (url) => { if (String(url).startsWith(`https://github.com/${REPO}/`)) shell.openExternal(url); },
  version: () => app.getVersion(),
  quit: () => app.quit(),
};
// Ces fonctions reçoivent aussi la fenêtre appelante.
const WITH_WINDOW = new Set(['bounds', 'close', 'clickApp', 'menuApp']);

/* ---------- démarrage ---------- */

function start() {
  settings = logic.normalizeSettings(readJson(settingsFile()));

  ipcMain.handle('api', (event, name, ...args) => {
    if (!Object.hasOwn(api, name)) throw new Error('Appel inconnu');
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!WITH_WINDOW.has(name)) return api[name](...args);
    return name === 'bounds' || name === 'close' ? api[name](null, win) : api[name](win, ...args);
  });

  // Son du PC (pas le micro) pour l'animation de la barre.
  session.defaultSession.setDisplayMediaRequestHandler(async (_req, callback) => {
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
    callback({ video: sources[0], audio: 'loopback' });
  });

  bar = makeWindow('bar.html', { width: 800, height: THICKNESS, alwaysOnTop: true, focusable: false, minimizable: false });
  bar.setAlwaysOnTop(true, 'screen-saver');
  bar.once('ready-to-show', () => {
    if (settings.hideWindowsTaskbar) hideTaskbar(); else restoreTaskbar();
    bar.showInactive();
    setTimeout(() => { layoutBar(); refresh(true); }, 300);
  });
  bar.webContents.on('did-finish-load', allowAudio);

  syncWidgets();
  startMedia();
  loadApps().catch(console.error);

  setInterval(() => refresh().catch(console.error), 700);
  setInterval(barVisibility, 200);
  setInterval(() => {
    const w = getWallpaper();
    if (w.key !== sentWallpaper) { sentWallpaper = w.key; broadcast('wallpaper', w); }
  }, 5000);
  for (const ev of ['display-metrics-changed', 'display-added', 'display-removed']) {
    screen.on(ev, () => setTimeout(() => { layoutBar(); broadcast('wallpaper', getWallpaper()); }, 500));
  }

  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, '..', '..', 'assets', 'icon.png')).resize({ width: 16, height: 16 }));
  tray.setToolTip('opensolryn');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Réglages', click: openSettings },
    { label: 'Rétablir la barre Windows', click: () => apply({ hideWindowsTaskbar: false }) },
    { type: 'separator' },
    { label: 'Quitter', click: () => app.quit() },
  ]));
  tray.on('click', openSettings);

  globalShortcut.register('Control+Alt+Space', toggleLauncher);
  globalShortcut.register('Control+Alt+Shift+Q', () => app.quit()); // secours
}

function cleanup() {
  try {
    if (bar && !bar.isDestroyed()) win32.appbarRemove(hwndOf(bar));
    restoreTaskbar();
  } catch (e) { console.error(e); }
  mediaProc?.kill();
  shellIcons.stop();
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => openSettings());
  app.on('window-all-closed', () => {});
  app.on('before-quit', cleanup);
  app.whenReady().then(start);
}
