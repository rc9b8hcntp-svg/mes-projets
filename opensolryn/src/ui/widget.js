'use strict';
const type = new URLSearchParams(location.search).get('type');
const content = () => document.getElementById('content');
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const add = (parent, ...children) => { parent.append(...children); return parent; };

/* ----- musique ----- */
let media = {}, position = 0, shownTrack = null;
const time = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function renderMusic(m) {
  media = m; position = m.position || 0;
  // On ne reconstruit que si le morceau ou l'état change, sinon les clics se perdent.
  const track = JSON.stringify([m.active, m.title, m.artist, m.playing, m.cover?.length]);
  if (track === shownTrack) { progress(); return; }
  shownTrack = track;
  const cover = el('div', 'cover');
  if (m.cover) cover.style.backgroundImage = `url(${m.cover})`;
  const info = add(el('div'), el('div', 'big ellipsis', m.active ? m.title || 'Sans titre' : 'Aucune musique'),
    el('div', 'muted ellipsis', m.active ? m.artist : 'Lancez un lecteur ou une vidéo'), el('div', 'muted', ''));
  info.lastChild.id = 'times';
  info.style.minWidth = 0;
  const bar = add(el('div', 'bar'), el('i'));
  bar.onclick = (e) => {
    if (!media.duration) return;
    position = e.offsetX / bar.clientWidth * media.duration;
    api.call('seek', position);
    progress();
  };
  const controls = el('div', 'controls');
  for (const [key, label] of [['prev', '⏮︎'], ['toggle', m.playing ? '⏸︎' : '▶︎'], ['next', '⏭︎']]) {
    const b = el('button', '', label);
    b.onclick = () => api.call('mediaKey', key);
    controls.append(b);
  }
  content().className = 'music';
  content().replaceChildren(add(el('div', 'row'), cover, info), bar, controls);
  progress();
}

function progress() {
  const i = content().querySelector('.bar i'), t = document.getElementById('times');
  if (!i) return;
  const d = media.duration || 0, p = Math.min(position, d);
  i.style.width = d ? `${p / d * 100}%` : '0';
  t.textContent = d ? `${time(p)} / ${time(d)}` : '';
}

/* ----- météo ----- */
async function renderWeather() {
  const w = await api.call('weather');
  if (!w || w.error) { content().replaceChildren(el('div', 'big', 'Météo'), el('div', 'muted', w?.error || 'Indisponible')); return; }
  const days = el('div', 'days');
  for (const d of w.days.slice(1, 4)) {
    const name = new Date(d.date + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short' });
    days.append(add(el('div'), el('div', 'muted', name), el('div', '', d.icon), el('div', '', `${d.max}° / ${d.min}°`)));
  }
  content().replaceChildren(el('div', 'big ellipsis', w.city),
    add(el('div', 'row'), el('span', 'icon', w.icon), el('span', 'temp', `${w.temp}°`)), el('div', 'muted', w.label), days);
}

/* ----- calendrier ----- */
let events = {}, month = new Date(), selected = null;
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function renderCalendar() {
  const today = iso(new Date());
  selected ||= today;
  const move = (n) => { month = new Date(month.getFullYear(), month.getMonth() + n, 1); renderCalendar(); };
  const prev = el('button', '', '‹'), next = el('button', '', '›');
  prev.onclick = () => move(-1); next.onclick = () => move(1);
  const head = add(el('div', 'head'), prev, el('div', 'big', month.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })), next);
  const grid = el('div', 'grid');
  for (const d of 'LMMJVSD') grid.append(el('div', 'muted', d));
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  for (let i = 0; i < (first.getDay() + 6) % 7; i++) grid.append(el('div'));
  const length = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  for (let n = 1; n <= length; n++) {
    const key = iso(new Date(month.getFullYear(), month.getMonth(), n));
    const b = el('button', [key === today && 'today', key === selected && 'selected', events[key] && 'event'].filter(Boolean).join(' '), n);
    b.title = events[key] || '';
    b.onclick = () => { selected = key; renderCalendar(); content().querySelector('.note').focus(); };
    grid.append(b);
  }
  const note = el('input', 'note');
  note.value = events[selected] || '';
  note.placeholder = 'Note pour le ' + new Date(selected + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
  note.onchange = () => {
    if (note.value.trim()) events[selected] = note.value.trim(); else delete events[selected];
    api.call('apply', { events });
  };
  note.onkeydown = (e) => { if (e.key === 'Enter') note.blur(); };
  content().replaceChildren(head, grid, note);
}

window.addEventListener('DOMContentLoaded', async () => {
  if (type === 'music') {
    api.on('media', renderMusic);
    renderMusic(await api.call('media'));
    setInterval(() => { if (media.playing) { position += 1; progress(); } }, 1000);
  } else if (type === 'weather') {
    api.on('settings', renderWeather);
    await renderWeather();
    setInterval(renderWeather, 5 * 60000);
  } else {
    events = (await api.call('settings')).events;
    renderCalendar();
    let day = iso(new Date());
    setInterval(() => { if (iso(new Date()) !== day) { day = iso(new Date()); selected = day; month = new Date(); renderCalendar(); } }, 60000);
  }
});
