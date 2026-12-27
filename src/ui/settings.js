'use strict';
window.addEventListener('DOMContentLoaded', async () => {
  const $ = (id) => document.getElementById(id);
  const apply = (patch) => api.call('apply', patch);
  const boxes = ['autoHide', 'hideWindowsTaskbar', 'visualizer', 'startWithWindows'];
  const materials = Object.entries(MATERIALS).map(([id, m]) => {
    const b = document.createElement('button');
    b.textContent = m.name;
    b.dataset.id = id;
    b.style.background = `linear-gradient(${m.tint}, ${m.tint}), linear-gradient(120deg, #35508f, #8a4a8f)`;
    if (m.light) { b.style.color = '#17181c'; b.style.textShadow = 'none'; }
    b.onclick = () => apply({ material: id });
    return b;
  });
  $('materials').append(...materials);

  let current;
  const show = (s) => {
    current = s;
    materials.forEach((b) => b.classList.toggle('on', b.dataset.id === s.material));
    boxes.forEach((id) => { $(id).checked = s[id]; });
    $('edge').value = s.edge;
    if (document.activeElement !== $('city')) $('city').value = s.city;
    document.querySelectorAll('[data-widget]').forEach((c) => { c.checked = s.widgets[c.dataset.widget]; });
  };
  boxes.forEach((id) => { $(id).onchange = () => apply({ [id]: $(id).checked }); });
  $('edge').onchange = () => apply({ edge: $('edge').value });
  $('city').onchange = () => { if ($('city').value.trim()) apply({ city: $('city').value.trim() }); };
  document.querySelectorAll('[data-widget]').forEach((c) => {
    c.onchange = () => apply({ widgets: { ...current.widgets, [c.dataset.widget]: c.checked } });
  });
  $('addPin').onclick = () => api.call('addPin');
  $('resetPins').onclick = () => api.call('resetPins');
  $('quit').onclick = () => api.call('quit');
  let url = '';
  $('check').onclick = async () => {
    $('update').textContent = 'Recherche…';
    const r = await api.call('checkUpdate');
    url = r.url || '';
    $('update').textContent = r.message;
    $('notes').textContent = r.notes || '';
    $('download').hidden = !url;
  };
  $('download').onclick = () => api.call('openRelease', url);

  api.on('settings', show);
  show(await api.call('settings'));
  $('version').textContent = await api.call('version');
});
