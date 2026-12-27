'use strict';
window.addEventListener('DOMContentLoaded', async () => {
  const list = document.getElementById('apps'), search = document.getElementById('search');
  const plain = (s) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  let apps = [], shown = [];
  const render = () => {
    const q = plain(search.value.trim());
    shown = apps.filter((a) => plain(a.name).includes(q));
    list.replaceChildren(...shown.map((a) => {
      const b = document.createElement('button');
      b.title = a.name;
      const icon = document.createElement(a.icon ? 'img' : 'span');
      if (a.icon) { icon.src = a.icon; icon.alt = ''; } else { icon.className = 'letter'; icon.textContent = a.name[0]; }
      const name = document.createElement('span');
      name.className = 'name ellipsis';
      name.textContent = a.name;
      b.append(icon, name);
      b.onclick = () => api.call('launchApp', a.path);
      b.oncontextmenu = () => api.call('menuLauncher', a.path);
      return b;
    }));
  };
  search.oninput = render;
  window.onkeydown = (e) => {
    if (e.key === 'Escape') api.call('close');
    if (e.key === 'Enter' && e.target === search && shown[0]) api.call('launchApp', shown[0].path);
  };
  document.getElementById('start').onclick = () => { api.call('system', 'start'); api.call('close'); };
  document.getElementById('gear').onclick = () => api.call('openSettings');
  apps = await api.call('apps');
  render();
});
