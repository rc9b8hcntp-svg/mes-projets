const test = require('node:test');
const assert = require('node:assert');
const l = require('../src/main/logic');

const win = { visible: true, cloaked: false, title: 'A', pid: 5, className: 'X', exStyle: 0, owner: 0 };

test('fenêtres affichées dans la barre', () => {
  assert.ok(l.isTaskWindow(win, 1));
  for (const bad of [{ visible: false }, { cloaked: true }, { title: '' }, { pid: 1 }, { exStyle: 0x80 }, { owner: 9 }, { className: 'Progman' }]) {
    assert.ok(!l.isTaskWindow({ ...win, ...bad }, 1), JSON.stringify(bad));
  }
  assert.ok(l.isTaskWindow({ ...win, owner: 9, exStyle: 0x40000 }, 1));
});

test('applis épinglées + fenêtres ouvertes', () => {
  const dock = l.buildDock([{ name: 'Explorateur', path: 'C:\\Windows\\explorer.exe' }], [
    { hwnd: 1, title: 'Docs', exe: 'c:\\windows\\EXPLORER.EXE' },
    { hwnd: 2, title: 'a', exe: 'C:\\x\\Code.exe' }, { hwnd: 3, title: 'b', exe: 'C:\\x\\Code.exe' },
    { hwnd: 4, title: 'Sans chemin', exe: '' },
  ]);
  assert.deepStrictEqual(dock.map((i) => [i.name, i.windows.length, i.pinned]),
    [['Explorateur', 1, true], ['Code', 2, false], ['Sans chemin', 1, false]]);
});

test('applications du Store reconnues par leur titre', () => {
  const host = 'C:\\Windows\\System32\\ApplicationFrameHost.exe';
  const store = [{ name: 'Calculatrice', path: 'shell:AppsFolder\\calc!App' }];
  const [a, b] = l.identifyStoreWindows([{ hwnd: 1, title: 'Calculatrice', exe: host }, { hwnd: 2, title: 'Autre', exe: host }], store);
  assert.deepStrictEqual([a.exe, a.appName, b.exe], [store[0].path, 'Calculatrice', host]);
  assert.strictEqual(l.buildDock([], [a])[0].name, 'Calculatrice');
});

test('géométrie, versions, météo, réglages', () => {
  const s = { left: 0, top: 0, right: 1920, bottom: 1080 };
  assert.deepStrictEqual(l.edgeRect('bottom', s, 72), { ...s, top: 1008 });
  assert.deepStrictEqual(l.edgeRect('right', s, 72), { ...s, left: 1848 });
  assert.ok(l.covers(s, s));
  assert.ok(!l.covers({ ...s, bottom: 1008 }, s));
  assert.ok(l.isNewer('v0.10.0', '0.9.9'));
  assert.ok(!l.isNewer('v0.1.0', '0.1.0'));
  assert.strictEqual(l.weatherLabel(63)[1], 'Pluie');
  const n = l.normalizeSettings({ edge: 'haut', widgets: { music: false }, pins: 'x' });
  assert.deepStrictEqual([n.edge, n.widgets.music, n.widgets.weather, n.pins], ['bottom', false, true, null]);
});

test('estimation du temps de compilation', () => {
  const c = require('../scripts/compiler');
  assert.strictEqual(c.fmt(45), '45 s');
  assert.strictEqual(c.fmt(59.9), '1 min 00 s');
  assert.strictEqual(c.fmt(119.6), '2 min 00 s');
  assert.strictEqual(c.median([90, 200, 100]), 100);
  assert.strictEqual(c.median([90, 110]), 100);
  assert.match(c.progressLine(30, 120), /25 % .*reste environ 1 min 30 s/);
  assert.match(c.progressLine(130, 120), /plus long que prévu/);
});
