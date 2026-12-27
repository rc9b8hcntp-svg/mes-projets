'use strict';
const $ = (id) => document.getElementById(id);
let settings = {}, media = {}, stream = null, audio = null, analyser = null, colors = ['#5b7cfa', '#b44ddb'];

const hue = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

function renderDock(items) {
  $('dock').replaceChildren(...items.map((item) => {
    const b = document.createElement('button');
    b.className = 'app' + (item.windows.length ? ' open' : '') + (item.active ? ' active' : '');
    b.title = item.windows.length === 1 ? item.windows[0].title : item.name;
    let icon;
    if (item.icon) { icon = document.createElement('img'); icon.src = item.icon; icon.alt = item.name; }
    else {
      icon = document.createElement('span'); icon.className = 'letter';
      icon.textContent = item.path === 'shell:RecycleBinFolder' ? '🗑︎' : item.name[0].toUpperCase();
      icon.style.setProperty('--h', hue(item.name));
    }
    b.append(icon);
    b.onclick = () => api.call('clickApp', item.id);
    b.oncontextmenu = () => api.call('menuApp', item.id);
    return b;
  }));
}

function applySettings(s) {
  settings = s;
  document.body.classList.toggle('vertical', s.edge === 'left' || s.edge === 'right');
  requestAnimationFrame(() => Glass.paint());
  updateWeather();
}

// Deux couleurs dominantes (les plus vives) de la pochette.
async function coverColors(url) {
  if (!url) return ['#5b7cfa', '#b44ddb'];
  const img = new Image(); img.src = url;
  await img.decode();
  const c = document.createElement('canvas'); c.width = c.height = 8;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0, 8, 8);
  const d = g.getImageData(0, 0, 8, 8).data, px = [];
  for (let i = 0; i < d.length; i += 4) {
    const [r, gr, b] = [d[i], d[i + 1], d[i + 2]];
    px.push({ css: `rgb(${r},${gr},${b})`, score: Math.max(r, gr, b) - Math.min(r, gr, b) });
  }
  px.sort((a, b) => b.score - a.score);
  return [px[0].css, px[12].css];
}

function renderMedia(m) {
  const changed = m.cover !== media.cover;
  media = m;
  $('player').hidden = !m.active;
  $('title').textContent = m.title || 'Sans titre';
  $('artist').textContent = m.artist || '';
  $('toggle').textContent = m.playing ? '⏸︎' : '▶︎';
  $('cover').style.backgroundImage = m.cover ? `url(${m.cover})` : '';
  if (changed) coverColors(m.cover).then((c) => { colors = c; }).catch(() => {});
}

window.allowAudio = async () => {
  const wanted = (await api.call('settings')).visualizer;
  if (!wanted) { stream?.getTracks().forEach((t) => t.stop()); audio?.close(); stream = audio = analyser = null; return; }
  if (stream) return;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({ audio: true, video: true });
    stream.getVideoTracks().forEach((t) => t.stop()); // seul le son nous intéresse
    audio = new AudioContext();
    analyser = audio.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = .8;
    audio.createMediaStreamSource(stream).connect(analyser);
  } catch (e) { console.warn('Visualiseur indisponible :', e.message); }
};

let last = 0, quiet = true;
function draw(now) {
  requestAnimationFrame(draw);
  if (now - last < 33) return; // 30 images/s suffisent
  last = now;
  const c = $('viz'), g = c.getContext('2d');
  const playing = settings.visualizer && media.playing;
  if (!playing && quiet) return;
  if (c.width !== c.clientWidth || c.height !== c.clientHeight) { c.width = c.clientWidth; c.height = c.clientHeight; }
  g.clearRect(0, 0, c.width, c.height);
  quiet = !playing;
  if (!playing || !analyser) return;
  const data = new Uint8Array(analyser.frequencyBinCount);
  analyser.getByteFrequencyData(data);
  const vertical = document.body.classList.contains('vertical');
  const length = vertical ? c.height : c.width, depth = vertical ? c.width : c.height;
  const grad = g.createLinearGradient(0, 0, vertical ? 0 : length, vertical ? length : 0);
  grad.addColorStop(0, colors[0]); grad.addColorStop(1, colors[1]);
  g.fillStyle = grad; g.globalAlpha = .45;
  const n = 64, step = length / n;
  for (let i = 0; i < n; i++) {
    const v = data[Math.abs(i - n / 2) + 1] / 255 * depth * .8; // basses au centre
    if (vertical) g.fillRect(0, i * step, v, step - 2); else g.fillRect(i * step, depth - v, step - 2, v);
  }
}

function tick() {
  const now = new Date();
  $('time').textContent = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  $('date').textContent = now.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
}

async function updateWeather() {
  const w = await api.call('weather');
  $('weather').textContent = w && !w.error ? `${w.icon} ${w.temp}°` : '—';
  $('weather').title = w && !w.error ? `${w.city} : ${w.label}` : w?.error || 'Météo';
}

window.addEventListener('DOMContentLoaded', async () => {
  $('logo').onclick = () => api.call('launcher');
  $('quick').onclick = () => api.call('system', 'quick');
  $('clock').onclick = () => api.call('system', 'notifications');
  $('gear').onclick = () => api.call('openSettings');
  $('weather').onclick = () => api.call('openSettings');
  document.querySelectorAll('[data-key]').forEach((b) => { b.onclick = () => api.call('mediaKey', b.dataset.key); });
  api.on('dock', renderDock);
  api.on('media', renderMedia);
  api.on('settings', applySettings);
  applySettings(await api.call('settings'));
  renderMedia(await api.call('media'));
  renderDock(await api.call('dock'));
  tick(); setInterval(tick, 1000);
  setInterval(updateWeather, 5 * 60000);
  requestAnimationFrame(draw);
});
