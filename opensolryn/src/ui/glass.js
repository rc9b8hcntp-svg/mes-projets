'use strict';
// Effet « verre » : le fond d'écran est redessiné derrière chaque panneau, déformé sur les bords puis teinté.
const MATERIALS = {
  liquide:     { name: 'Liquide',     blur: 3,  lens: 56, tint: 'rgba(255,255,255,.08)' },
  cristal:     { name: 'Cristal',     blur: 0,  lens: 34, tint: 'rgba(20,24,40,.14)' },
  givre:       { name: 'Givre',       blur: 22, lens: 0,  tint: 'rgba(255,255,255,.14)' },
  neige:       { name: 'Neige',       blur: 18, lens: 0,  tint: 'rgba(255,255,255,.74)', light: true },
  sable:       { name: 'Sable',       blur: 16, lens: 0,  tint: 'rgba(236,220,190,.74)', light: true },
  nuit:        { name: 'Nuit',        blur: 18, lens: 0,  tint: 'rgba(10,11,16,.70)' },
  cobalt:      { name: 'Cobalt',      blur: 14, lens: 24, tint: 'rgba(30,64,175,.50)' },
  violet:      { name: 'Violet',      blur: 14, lens: 24, tint: 'rgba(98,40,190,.46)' },
  lagon:       { name: 'Lagon',       blur: 12, lens: 30, tint: 'rgba(10,130,125,.42)' },
  corail:      { name: 'Corail',      blur: 12, lens: 30, tint: 'rgba(205,75,105,.42)' },
  transparent: { name: 'Transparent', blur: 0,  lens: 0,  tint: 'rgba(0,0,0,.22)', clear: true },
};

(() => {
  const PAD = 30;
  let wall = null, image = null, bounds = null, material = MATERIALS.liquide;
  const maps = new Map();

  // Carte de déplacement : sur le pourtour, chaque pixel va chercher l'image un peu vers l'intérieur.
  function lensMap(w, h, radius) {
    const id = `${w}x${h}x${radius}`;
    if (maps.has(id)) return maps.get(id);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d'), img = ctx.createImageData(w, h);
    const bezel = Math.min(24, h / 2, w / 2), r = Math.min(radius, h / 2, w / 2);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const px = x + .5 - w / 2, py = y + .5 - h / 2;
      const qx = Math.abs(px) - (w / 2 - r), qy = Math.abs(py) - (h / 2 - r);
      let dist, nx = 0, ny = 0;
      if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy); dist = r - l; nx = qx / l; ny = qy / l; }
      else if (qx > qy) { dist = r - qx; nx = 1; } else { dist = r - qy; ny = 1; }
      const m = Math.max(0, 1 - Math.max(0, dist) / bezel) ** 2;
      const i = (y * w + x) * 4;
      img.data[i] = 128 - Math.sign(px) * nx * 127 * m;
      img.data[i + 1] = 128 - Math.sign(py) * ny * 127 * m;
      img.data[i + 2] = 128; img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const url = c.toDataURL();
    maps.set(id, url);
    return url;
  }

  function filterFor(index, w, h, radius) {
    let svg = document.getElementById('lenses');
    if (!svg) {
      svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.id = 'lenses';
      svg.style.cssText = 'position:absolute;width:0;height:0';
      document.body.appendChild(svg);
    }
    const id = 'lens' + index, key = `${w},${h},${radius},${material.lens}`;
    let f = document.getElementById(id);
    if (f?.dataset.key === key) return id;
    f?.remove();
    svg.insertAdjacentHTML('beforeend', `<filter id="${id}" data-key="${key}" filterUnits="userSpaceOnUse" x="0" y="0"
      width="${w + 2 * PAD}" height="${h + 2 * PAD}" color-interpolation-filters="sRGB">
      <feFlood flood-color="rgb(128,128,128)" result="flat"/>
      <feImage href="${lensMap(w, h, radius)}" x="${PAD}" y="${PAD}" width="${w}" height="${h}" preserveAspectRatio="none" result="edge"/>
      <feMerge result="map"><feMergeNode in="flat"/><feMergeNode in="edge"/></feMerge>
      <feDisplacementMap in="SourceGraphic" in2="map" scale="${material.lens}" xChannelSelector="R" yChannelSelector="G"/></filter>`);
    return id;
  }

  function paint() {
    if (!wall || !bounds) return;
    document.documentElement.classList.toggle('light', !!material.light);
    document.documentElement.style.setProperty('--tint', material.tint);
    document.querySelectorAll('.glass').forEach((el, index) => {
      let bg = el.querySelector(':scope > .glass-bg');
      if (!bg) { bg = document.createElement('div'); bg.className = 'glass-bg'; el.prepend(bg); }
      bg.hidden = !!material.clear;
      const r = el.getBoundingClientRect(), s = wall.screen;
      if (!r.width) return;
      if (image) {
        const k = Math.max(s.width / image.width, s.height / image.height);
        const w = image.width * k, h = image.height * k;
        const x = (s.width - w) / 2 - (bounds.x - s.x + r.x - PAD);
        const y = (s.height - h) / 2 - (bounds.y - s.y + r.y - PAD);
        Object.assign(bg.style, { backgroundImage: `url(${wall.url})`, backgroundSize: `${w}px ${h}px`, backgroundPosition: `${x}px ${y}px` });
      } else bg.style.background = 'linear-gradient(120deg,#27346b,#6d3a8c)';
      const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
      const lens = material.lens ? `url(#${filterFor(index, Math.round(r.width), Math.round(r.height), radius)}) ` : '';
      bg.style.filter = `${lens}blur(${material.blur}px) saturate(1.5)`;
    });
  }

  async function setWallpaper(data) {
    wall = data;
    image = null;
    if (data.url) {
      const img = new Image();
      img.src = data.url;
      await img.decode().catch(() => {});
      if (img.width) image = img;
    }
    paint();
  }

  const setMaterial = (s) => { material = MATERIALS[s.material] || MATERIALS.liquide; paint(); };

  window.Glass = { paint };
  window.addEventListener('DOMContentLoaded', async () => {
    if (!document.querySelector('.glass')) return; // page des réglages : seule la liste des matières sert
    api.on('wallpaper', setWallpaper);
    api.on('bounds', (b) => { bounds = b; paint(); });
    api.on('settings', setMaterial);
    bounds = await api.call('bounds');
    setMaterial(await api.call('settings'));
    await setWallpaper(await api.call('wallpaper'));
    window.addEventListener('resize', paint);
  });
})();
