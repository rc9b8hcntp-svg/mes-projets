'use strict';
// Fonctions pures (testables sans Windows).

const WS_EX_TOOLWINDOW = 0x80;
const WS_EX_APPWINDOW = 0x40000;

/** Une fenêtre doit-elle apparaître dans la barre ? Mêmes règles que la barre Windows. */
function isTaskWindow(w, ownPid) {
  if (!w.visible || w.cloaked || !w.title || w.pid === ownPid) return false;
  if (['Progman', 'WorkerW', 'Shell_TrayWnd', 'Shell_SecondaryTrayWnd'].includes(w.className)) return false;
  if (w.exStyle & WS_EX_APPWINDOW) return true;
  return !(w.exStyle & WS_EX_TOOLWINDOW) && !w.owner;
}

const key = (p) => String(p || '').toLowerCase();

/**
 * Les applis du Store sont toutes hébergées par ApplicationFrameHost : on les reconnaît à leur titre
 * pour leur rendre leur nom et leur icône.
 */
function identifyStoreWindows(windows, storeApps) {
  return windows.map((w) => {
    if (!/[\\/]ApplicationFrameHost\.exe$/i.test(w.exe)) return w;
    const app = storeApps.find((a) => w.title === a.name || w.title.endsWith(' - ' + a.name) || w.title.endsWith(' \u200e- ' + a.name));
    return app ? { ...w, exe: app.path, appName: app.name } : w;
  });
}

/** Fusionne les applis épinglées et les fenêtres ouvertes. */
function buildDock(pins, windows) {
  const items = pins.map((p) => ({ id: 'pin:' + key(p.path), name: p.name, path: p.path, exe: p.target || p.path, pinned: true, windows: [] }));
  const byExe = new Map(items.map((i) => [key(i.exe), i]));
  for (const w of windows) {
    const k = key(w.exe) || 'hwnd:' + w.hwnd;
    let item = byExe.get(k);
    if (!item) {
      const name = w.appName ? w.appName : w.exe ? w.exe.split(/[\\/]/).pop().replace(/\.exe$/i, '') : w.title;
      item = { id: 'run:' + k, name, path: w.exe, exe: w.exe, pinned: false, windows: [] };
      byExe.set(k, item);
      items.push(item);
    }
    item.windows.push({ hwnd: w.hwnd, title: w.title });
  }
  return items;
}

/** Rectangle de la barre contre un bord d'une zone {left,top,right,bottom}. */
function edgeRect(edge, area, thickness) {
  const r = { ...area };
  if (edge === 'top') r.bottom = r.top + thickness;
  else if (edge === 'left') r.right = r.left + thickness;
  else if (edge === 'right') r.left = r.right - thickness;
  else r.top = r.bottom - thickness;
  return r;
}

/** La fenêtre recouvre-t-elle tout l'écran ? (tolérance d'un pixel) */
function covers(win, screen) {
  return win.left <= screen.left + 1 && win.top <= screen.top + 1 &&
    win.right >= screen.right - 1 && win.bottom >= screen.bottom - 1;
}

/** "v1.2.0" est-elle plus récente que "1.1.9" ? */
function isNewer(remote, local) {
  const n = (v) => String(v).replace(/^v/i, '').split(/[.-]/).slice(0, 3).map((x) => parseInt(x, 10) || 0);
  const a = n(remote), b = n(local);
  for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  return false;
}

/** Code météo WMO -> [icône, libellé]. */
function weatherLabel(code, isDay = 1) {
  if (code === 0) return [isDay ? '☀️' : '🌙', 'Dégagé'];
  if (code <= 2) return [isDay ? '🌤️' : '☁️', 'Peu nuageux'];
  if (code === 3) return ['☁️', 'Couvert'];
  if (code <= 48) return ['🌫️', 'Brouillard'];
  if (code <= 57) return ['🌦️', 'Bruine'];
  if (code <= 67) return ['🌧️', 'Pluie'];
  if (code <= 77) return ['🌨️', 'Neige'];
  if (code <= 82) return ['🌧️', 'Averses'];
  if (code <= 86) return ['🌨️', 'Averses de neige'];
  return ['⛈️', 'Orage'];
}

const DEFAULTS = {
  edge: 'bottom',
  autoHide: false,
  hideWindowsTaskbar: true,
  material: 'liquide',
  visualizer: true,
  startWithWindows: false,
  city: 'Paris',
  widgets: { music: true, weather: true, calendar: true },
  widgetPos: {},
  pins: null,
  events: {},
};

/** Complète / nettoie des réglages lus sur le disque. */
function normalizeSettings(raw) {
  const s = { ...DEFAULTS, ...(raw && typeof raw === 'object' ? raw : {}) };
  s.widgets = { ...DEFAULTS.widgets, ...s.widgets };
  if (!['bottom', 'top', 'left', 'right'].includes(s.edge)) s.edge = 'bottom';
  if (s.pins !== null && !Array.isArray(s.pins)) s.pins = null;
  return s;
}

module.exports = { identifyStoreWindows, isTaskWindow, buildDock, edgeRect, covers, isNewer, weatherLabel, normalizeSettings, DEFAULTS };
