'use strict';
// Appels à l'API Windows via koffi. Hors Windows : version de démonstration.
const { isTaskWindow, edgeRect } = require('./logic');

if (process.platform !== 'win32') {
  const demo = [
    { hwnd: 1, title: 'Documents', exe: 'C:\\Windows\\explorer.exe' },
    { hwnd: 2, title: 'main.js - Visual Studio Code', exe: 'C:\\Apps\\Code.exe' },
    { hwnd: 3, title: 'Discord', exe: 'C:\\Apps\\Discord.exe' },
  ];
  const none = () => {};
  module.exports = {
    demo: true, listWindows: () => demo, foreground: () => 2, activate: none, minimize: none, closeWindow: none,
    fullscreenForeground: () => false, tapKeys: none, wallpaperPath: () => process.env.OPENSOLRYN_WALLPAPER || null,
    appbarSet: () => null, appbarRemove: none, taskbarState: () => 0, taskbarHide: none, taskbarShow: none,
    taskbarVisible: () => false, sendToBottom: none,
  };
  return;
}

const koffi = require('koffi');
const user32 = koffi.load('user32.dll');
const shell32 = koffi.load('shell32.dll');
const kernel32 = koffi.load('kernel32.dll');
const dwmapi = koffi.load('dwmapi.dll');

const RECT = koffi.struct('RECT', { left: 'long', top: 'long', right: 'long', bottom: 'long' });
const APPBARDATA = koffi.struct('APPBARDATA', {
  cbSize: 'uint32', hWnd: 'intptr_t', uCallbackMessage: 'uint32', uEdge: 'uint32', rc: RECT, lParam: 'intptr_t',
});
koffi.proto('bool __stdcall EnumWindowsProc(intptr_t hwnd, intptr_t lParam)');

const EnumWindows = user32.func('bool __stdcall EnumWindows(EnumWindowsProc *cb, intptr_t lParam)');
const IsWindowVisible = user32.func('bool __stdcall IsWindowVisible(intptr_t hwnd)');
const IsIconic = user32.func('bool __stdcall IsIconic(intptr_t hwnd)');
const GetWindowTextW = user32.func('int __stdcall GetWindowTextW(intptr_t hwnd, _Out_ uint16_t *text, int max)');
const GetClassNameW = user32.func('int __stdcall GetClassNameW(intptr_t hwnd, _Out_ uint16_t *text, int max)');
const GetWindowLongPtrW = user32.func('intptr_t __stdcall GetWindowLongPtrW(intptr_t hwnd, int index)');
const GetWindow = user32.func('intptr_t __stdcall GetWindow(intptr_t hwnd, uint32 cmd)');
const GetWindowThreadProcessId = user32.func('uint32 __stdcall GetWindowThreadProcessId(intptr_t hwnd, _Out_ uint32 *pid)');
const GetForegroundWindow = user32.func('intptr_t __stdcall GetForegroundWindow()');
const SwitchToThisWindow = user32.func('void __stdcall SwitchToThisWindow(intptr_t hwnd, bool altTab)');
const ShowWindow = user32.func('bool __stdcall ShowWindow(intptr_t hwnd, int cmd)');
const PostMessageW = user32.func('bool __stdcall PostMessageW(intptr_t hwnd, uint32 msg, intptr_t w, intptr_t l)');
const GetWindowRect = user32.func('bool __stdcall GetWindowRect(intptr_t hwnd, _Out_ RECT *rect)');
const SetWindowPos = user32.func('bool __stdcall SetWindowPos(intptr_t hwnd, intptr_t after, int x, int y, int cx, int cy, uint32 flags)');
const FindWindowExW = user32.func('intptr_t __stdcall FindWindowExW(intptr_t parent, intptr_t after, str16 cls, str16 title)');
const keybd_event = user32.func('void __stdcall keybd_event(uint8 vk, uint8 scan, uint32 flags, uintptr_t extra)');
const SystemParametersInfoW = user32.func('bool __stdcall SystemParametersInfoW(uint32 action, uint32 param, _Out_ uint16_t *out, uint32 winIni)');
const SHAppBarMessage = shell32.func('uintptr_t __stdcall SHAppBarMessage(uint32 msg, _Inout_ APPBARDATA *data)');
const OpenProcess = kernel32.func('intptr_t __stdcall OpenProcess(uint32 access, bool inherit, uint32 pid)');
const CloseHandle = kernel32.func('bool __stdcall CloseHandle(intptr_t handle)');
const QueryFullProcessImageNameW = kernel32.func('bool __stdcall QueryFullProcessImageNameW(intptr_t h, uint32 flags, _Out_ uint16_t *name, _Inout_ uint32 *size)');
const DwmGetWindowAttribute = dwmapi.func('long __stdcall DwmGetWindowAttribute(intptr_t hwnd, uint32 attr, _Out_ int *value, uint32 size)');

const wide = (buf, len) => String.fromCharCode(...buf.subarray(0, len));

function text(fn, hwnd) {
  const buf = new Uint16Array(512);
  return wide(buf, fn(hwnd, buf, buf.length));
}

function exeOf(pid) {
  const h = OpenProcess(0x1000, false, pid); // PROCESS_QUERY_LIMITED_INFORMATION
  if (!h) return '';
  const buf = new Uint16Array(1024), size = [buf.length];
  const ok = QueryFullProcessImageNameW(h, 0, buf, size);
  CloseHandle(h);
  return ok ? wide(buf, size[0]) : '';
}

const order = new Map(); // garde un ordre stable des boutons
let seq = 0;

function listWindows(ownPid = process.pid) {
  const found = [];
  EnumWindows((hwnd) => {
    if (!IsWindowVisible(hwnd)) return true;
    const pid = [0], cloaked = [0];
    GetWindowThreadProcessId(hwnd, pid);
    DwmGetWindowAttribute(hwnd, 14, cloaked, 4); // DWMWA_CLOAKED
    const w = {
      hwnd, visible: true, pid: pid[0], cloaked: cloaked[0] !== 0,
      title: text(GetWindowTextW, hwnd), className: text(GetClassNameW, hwnd),
      exStyle: Number(GetWindowLongPtrW(hwnd, -20)), owner: GetWindow(hwnd, 4),
    };
    if (isTaskWindow(w, ownPid)) {
      w.exe = exeOf(w.pid);
      if (!order.has(hwnd)) order.set(hwnd, ++seq);
      found.push(w);
    }
    return true;
  }, 0);
  return found.sort((a, b) => order.get(a.hwnd) - order.get(b.hwnd))
    .map(({ hwnd, title, exe }) => ({ hwnd, title, exe }));
}

const foreground = () => GetForegroundWindow();
const activate = (hwnd) => { if (IsIconic(hwnd)) ShowWindow(hwnd, 9); SwitchToThisWindow(hwnd, true); };
const minimize = (hwnd) => ShowWindow(hwnd, 6);
const closeWindow = (hwnd) => PostMessageW(hwnd, 0x10, 0, 0);

/** Une application en plein écran (jeu, vidéo) occupe-t-elle l'écran `screen` (pixels physiques) ? */
function fullscreenForeground(screen) {
  const { covers } = require('./logic');
  const hwnd = GetForegroundWindow();
  if (!hwnd || ['Progman', 'WorkerW'].includes(text(GetClassNameW, hwnd))) return false;
  const pid = [0];
  GetWindowThreadProcessId(hwnd, pid);
  const r = {};
  return pid[0] !== process.pid && GetWindowRect(hwnd, r) && covers(r, screen);
}

/** Appuie sur des touches ensemble (codes virtuels), puis les relâche. */
function tapKeys(vks) {
  for (const vk of vks) keybd_event(vk, 0, 0, 0);
  for (const vk of [...vks].reverse()) keybd_event(vk, 0, 2, 0);
}

function wallpaperPath() {
  const buf = new Uint16Array(1024);
  if (!SystemParametersInfoW(0x73, buf.length, buf, 0)) return null; // SPI_GETDESKWALLPAPER
  return wide(buf, buf.indexOf(0)) || null;
}

const abd = (hwnd, extra = {}) => ({
  cbSize: koffi.sizeof(APPBARDATA), hWnd: hwnd, uCallbackMessage: 0, uEdge: 0,
  rc: { left: 0, top: 0, right: 0, bottom: 0 }, lParam: 0, ...extra,
});

const EDGES = { left: 0, top: 1, right: 2, bottom: 3 };
const registered = new Set();

/** Réserve une bande de l'écran pour la barre (les fenêtres agrandies ne la recouvrent pas). */
function appbarSet(hwnd, edge, screen, thickness) {
  if (!registered.has(hwnd)) { SHAppBarMessage(0, abd(hwnd)); registered.add(hwnd); }
  const data = abd(hwnd, { uEdge: EDGES[edge], rc: edgeRect(edge, screen, thickness) });
  SHAppBarMessage(2, data); // ABM_QUERYPOS : Windows décale si une autre barre occupe le bord
  const q = data.rc;
  if (edge === 'bottom') q.top = q.bottom - thickness;
  else if (edge === 'top') q.bottom = q.top + thickness;
  else if (edge === 'left') q.right = q.left + thickness;
  else q.left = q.right - thickness;
  SHAppBarMessage(3, data); // ABM_SETPOS
  return data.rc;
}

function appbarRemove(hwnd) {
  if (registered.delete(hwnd)) SHAppBarMessage(1, abd(hwnd));
}

function taskbars() {
  const list = [];
  for (const cls of ['Shell_TrayWnd', 'Shell_SecondaryTrayWnd']) {
    let h = 0;
    while ((h = FindWindowExW(0, h, cls, null))) list.push(h);
  }
  return list;
}

const taskbarState = () => Number(SHAppBarMessage(4, abd(0))); // ABM_GETSTATE
const setTaskbarState = (state) => {
  for (const h of taskbars().slice(0, 1)) SHAppBarMessage(10, abd(h, { lParam: state }));
};
function taskbarHide() {
  setTaskbarState(1); // masquage auto : libère la place réservée
  for (const h of taskbars()) ShowWindow(h, 0);
}
function taskbarShow(state = 0) {
  for (const h of taskbars()) ShowWindow(h, 5);
  setTaskbarState(state);
}
const taskbarVisible = () => taskbars().some((h) => IsWindowVisible(h));
// HWND_BOTTOM, sans déplacer ni activer
const sendToBottom = (hwnd) => SetWindowPos(hwnd, 1, 0, 0, 0, 0, 0x13);

module.exports = {
  demo: false, listWindows, foreground, activate, minimize, closeWindow, fullscreenForeground, tapKeys, wallpaperPath,
  appbarSet, appbarRemove, taskbarState, taskbarHide, taskbarShow, taskbarVisible, sendToBottom,
};
