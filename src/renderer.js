'use strict';
(() => {
  const $ = (s) => document.querySelector(s);
  const api = window.api;

  let state = { categories: [], apps: [] };
  let current = null;       // catégorie affichée
  let query = '';           // texte de recherche
  let editingAppId = null;
  let editingCatId = null;
  let toastTimer = null;
  const iconPromises = new Map();

  const uid = () => crypto.randomUUID();
  const dialogOpen = () => $('#appDlg').open || $('#catDlg').open;

  // « www.google.fr » ou « wikipedia.org/wiki/Paris » → lien https://… ; chemins et noms de programmes restent tels quels
  function normalizeTarget(t) {
    if (/^www\.\S+$/i.test(t) || /^[a-z0-9-]+(\.[a-z0-9-]+)*\.(com|fr|org|net|io|dev|be|ch|eu|gg|tv|co|uk|de|es|it)(\/\S*)?$/i.test(t)) {
      return 'https://' + t;
    }
    return t;
  }

  /* ------------------------------ Utilitaires ------------------------------ */

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function toast(msg, isError, action) {
    const t = $('#toast');
    clearTimeout(toastTimer);
    t.textContent = '';
    t.className = isError ? 'error' : '';
    t.append(el('span', null, msg));
    if (action) {
      const b = el('button', 'toast-btn', action.label);
      b.type = 'button';
      b.addEventListener('click', () => { t.hidden = true; action.fn(); });
      t.append(b);
    }
    t.hidden = false;
    toastTimer = setTimeout(() => { t.hidden = true; }, action ? 9000 : (isError ? 6000 : 2600));
  }

  async function persist() {
    const r = await api.saveState(state);
    if (r && r.ok === false) toast('Enregistrement impossible : ' + r.error, true);
  }

  function baseName(p) {
    let n = String(p).split(/[\\/]/).filter(Boolean).pop() || '';
    n = n.replace(/\.(exe|lnk|bat|cmd|com|app)$/i, '');
    return n ? n.charAt(0).toUpperCase() + n.slice(1) : '';
  }

  function hue(name) {
    let h = 0;
    for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
    return h;
  }

  function loadIcon(target) {
    if (!iconPromises.has(target)) {
      const p = api.getIcon(target).catch(() => null);
      iconPromises.set(target, p);
      p.then((url) => { if (!url) iconPromises.delete(target); }); // un échec (hors ligne…) sera retenté
    }
    return iconPromises.get(target);
  }

  /* ------------------------------ Affichage ------------------------------ */

  function renderTabs() {
    const box = $('#tabs');
    box.textContent = '';
    for (const c of state.categories) {
      const b = el('button', 'tab' + (c.id === current && !query ? ' active' : ''), c.name);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(c.id === current && !query));
      b.title = 'Double-clic pour renommer, déplacer ou supprimer cette catégorie';
      b.addEventListener('click', () => {
        query = '';
        $('#search').value = '';
        current = c.id;
        render();
      });
      b.addEventListener('dblclick', () => openCategoryDialog(c));
      box.append(b);
    }
    const plus = el('button', 'tab plus', '+');
    plus.type = 'button';
    plus.title = 'Nouvelle catégorie';
    plus.setAttribute('aria-label', 'Nouvelle catégorie');
    plus.addEventListener('click', () => openCategoryDialog(null));
    box.append(plus);
  }

  function visibleApps() {
    const q = query.trim().toLowerCase();
    if (q) {
      const seen = new Set();
      return state.apps.filter((a) => {
        if (![a.name, a.description, a.target, a.task].some((v) => v.toLowerCase().includes(q))) return false;
        const key = a.name + '\n' + a.target; // un logiciel présent dans deux catégories n'apparaît qu'une fois
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }
    return state.apps.filter((a) => a.category === current);
  }

  function entry(a) {
    const row = el('div', 'entry');

    const ico = el('div', 'ico', /^ms-settings:/i.test(a.target) ? '⚙' : a.name.charAt(0).toUpperCase());
    ico.style.background = `hsl(${hue(a.name)} 55% 45%)`;
    loadIcon(a.target).then((url) => {
      if (!url || !ico.isConnected) return;
      const img = el('img');
      img.alt = '';
      img.src = url;
      ico.textContent = '';
      ico.style.background = 'transparent';
      ico.append(img);
    });

    const body = el('div', 'body');
    const name = el('a', 'name', a.name);
    name.href = '#';
    name.title = `Cliquer pour ouvrir ${a.name}`;
    name.addEventListener('click', (e) => { e.preventDefault(); launch(a, row.querySelector('.btn')); });
    body.append(name, el('p', 'desc', a.description || a.target));

    const side = el('div', 'side');
    const open = el('button', 'btn', 'Ouvrir');
    open.type = 'button';
    open.addEventListener('click', () => launch(a, open));
    const edit = el('button', 'tiny', 'Modifier');
    edit.type = 'button';
    edit.addEventListener('click', () => openAppDialog(a));
    side.append(open, edit);

    row.append(ico, body, side);
    return row;
  }

  function renderList() {
    const list = $('#list');
    list.textContent = '';
    const apps = visibleApps();
    if (!apps.length) {
      const empty = el('div', 'empty');
      empty.append(el('p', null, query
        ? `Aucun logiciel ne correspond à « ${query.trim()} ».`
        : 'Aucun logiciel dans cette catégorie.'));
      if (!query) empty.append(el('p', 'muted', 'Cliquez sur « Ajouter un logiciel » ou glissez un programme dans cette fenêtre.'));
      list.append(empty);
      return;
    }
    if (query) list.append(el('div', 'results-head', `${apps.length} résultat${apps.length > 1 ? 's' : ''} dans toutes les catégories`));
    for (const a of apps) list.append(entry(a));
  }

  function renderTasks() {
    const ul = $('#taskList');
    ul.textContent = '';
    const tasks = state.apps.filter((a) => a.task);
    if (!tasks.length) {
      ul.append(el('li', 'muted', 'Ajoutez une « tâche présentée » à un logiciel (bouton Modifier) pour la retrouver ici.'));
      return;
    }
    for (const a of tasks) {
      const li = el('li');
      li.append(el('span', 'bullet', '▸'), el('span', 'task-text', a.task));
      const b = el('button', 'link small', 'Ouvrir');
      b.type = 'button';
      b.title = `Ouvrir ${a.name}`;
      b.addEventListener('click', () => launch(a));
      li.append(b);
      ul.append(li);
    }
  }

  function render() {
    if (!state.categories.some((c) => c.id === current)) current = state.categories[0] ? state.categories[0].id : null;
    renderTabs();
    renderList();
    renderTasks();
  }

  /* ------------------------------ Actions ------------------------------ */

  async function launch(a, btn) {
    if (btn) btn.classList.add('busy');
    let r;
    try { r = await api.launch(a.id); } catch (e) { r = { ok: false, error: e.message }; }
    if (btn) btn.classList.remove('busy');
    if (r && r.ok) toast(`« ${a.name} » s'ouvre…`);
    else toast(`Impossible d'ouvrir « ${a.name} » : ${(r && r.error) || 'erreur inconnue'}`, true);
  }

  /* --- Dialogue logiciel --- */

  function showErr(id, msg) {
    const p = $(id);
    p.textContent = msg || '';
    p.hidden = !msg;
  }

  function disarm(btn, label) {
    btn.dataset.armed = '';
    btn.textContent = label;
  }

  function openAppDialog(app, prefill) {
    editingAppId = app ? app.id : null;
    const data = app || prefill || {};
    $('#appDlgTitle').textContent = app ? 'Modifier le logiciel' : 'Ajouter un logiciel';
    $('#fName').value = data.name || (data.target ? baseName(data.target) : '');
    $('#fDesc').value = data.description || '';
    $('#fTarget').value = data.target || '';
    $('#fArgs').value = data.args || '';
    $('#fTask').value = data.task || '';
    const sel = $('#fCat');
    sel.textContent = '';
    for (const c of state.categories) {
      const o = el('option', null, c.name);
      o.value = c.id;
      sel.append(o);
    }
    sel.value = data.category || current || (state.categories[0] && state.categories[0].id) || '';
    const del = $('#fDelete');
    del.hidden = !app;
    disarm(del, 'Supprimer');
    showErr('#appErr', '');
    const dlg = $('#appDlg');
    if (!dlg.open) dlg.showModal();
    $('#fName').focus();
  }

  async function saveApp(e) {
    e.preventDefault();
    const name = $('#fName').value.trim();
    const target = normalizeTarget($('#fTarget').value.trim());
    if (!name) return showErr('#appErr', 'Donnez un nom au logiciel.');
    if (!target) return showErr('#appErr', 'Indiquez le logiciel, le dossier ou le lien à ouvrir.');
    const fields = {
      name, target,
      description: $('#fDesc').value.trim(),
      args: $('#fArgs').value.trim(),
      category: $('#fCat').value,
      task: $('#fTask').value.trim(),
    };
    if (editingAppId) {
      Object.assign(state.apps.find((a) => a.id === editingAppId) || {}, fields);
    } else {
      state.apps.push({ id: uid(), ...fields });
    }
    current = fields.category;
    query = '';
    $('#search').value = '';
    $('#appDlg').close();
    render();
    await persist();
  }

  async function deleteApp() {
    const btn = $('#fDelete');
    if (!btn.dataset.armed) {
      btn.dataset.armed = '1';
      btn.textContent = 'Confirmer la suppression';
      return;
    }
    state.apps = state.apps.filter((a) => a.id !== editingAppId);
    $('#appDlg').close();
    render();
    await persist();
    toast('Logiciel supprimé de la liste.');
  }

  /* --- Dialogue catégorie --- */

  function openCategoryDialog(cat) {
    editingCatId = cat ? cat.id : null;
    $('#catDlgTitle').textContent = cat ? 'Modifier la catégorie' : 'Nouvelle catégorie';
    $('#cName').value = cat ? cat.name : '';
    $('#catMove').hidden = !cat;
    const del = $('#cDelete');
    del.hidden = !cat || state.categories.length < 2;
    disarm(del, 'Supprimer');
    showErr('#catErr', '');
    const dlg = $('#catDlg');
    if (!dlg.open) dlg.showModal();
    $('#cName').focus();
    $('#cName').select();
  }

  async function saveCategory(e) {
    e.preventDefault();
    const name = $('#cName').value.trim();
    if (!name) return showErr('#catErr', 'Donnez un nom à la catégorie.');
    if (state.categories.some((c) => c.id !== editingCatId && c.name.toLowerCase() === name.toLowerCase())) {
      return showErr('#catErr', 'Une catégorie porte déjà ce nom.');
    }
    if (editingCatId) {
      state.categories.find((c) => c.id === editingCatId).name = name;
    } else {
      const c = { id: uid(), name };
      state.categories.push(c);
      current = c.id;
      query = '';
      $('#search').value = '';
    }
    $('#catDlg').close();
    render();
    await persist();
  }

  async function moveCategory(delta) {
    const i = state.categories.findIndex((c) => c.id === editingCatId);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= state.categories.length) return;
    [state.categories[i], state.categories[j]] = [state.categories[j], state.categories[i]];
    render();
    await persist();
  }

  async function deleteCategory() {
    const btn = $('#cDelete');
    if (!btn.dataset.armed) {
      btn.dataset.armed = '1';
      btn.textContent = 'Confirmer (les logiciels sont conservés)';
      return;
    }
    const i = state.categories.findIndex((c) => c.id === editingCatId);
    if (i < 0 || state.categories.length < 2) return;
    const heir = state.categories[i === 0 ? 1 : i - 1].id;
    for (const a of state.apps) if (a.category === editingCatId) a.category = heir;
    state.categories.splice(i, 1);
    if (current === editingCatId) current = heir;
    $('#catDlg').close();
    render();
    await persist();
    toast('Catégorie supprimée. Ses logiciels ont été déplacés.');
  }

  /* ------------------------------ Branchements ------------------------------ */

  function wire() {
    $('#addLink').addEventListener('click', () => openAppDialog(null));
    $('#appForm').addEventListener('submit', saveApp);
    $('#fCancel').addEventListener('click', () => $('#appDlg').close());
    $('#fDelete').addEventListener('click', deleteApp);
    $('#fBrowse').addEventListener('click', async () => {
      const p = await api.pickTarget();
      if (!p) return;
      $('#fTarget').value = p;
      if (!$('#fName').value.trim()) $('#fName').value = baseName(p);
    });

    $('#catForm').addEventListener('submit', saveCategory);
    $('#cCancel').addEventListener('click', () => $('#catDlg').close());
    $('#cDelete').addEventListener('click', deleteCategory);
    $('#cLeft').addEventListener('click', () => moveCategory(-1));
    $('#cRight').addEventListener('click', () => moveCategory(1));

    const search = $('#search');
    search.addEventListener('input', () => { query = search.value; render(); });
    $('#searchForm').addEventListener('submit', (e) => {
      e.preventDefault();
      query = search.value;
      render();
      const found = visibleApps();
      if (query.trim() && found.length === 1) launch(found[0]);
    });
    search.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { search.value = ''; query = ''; render(); }
    });

    $('#exportLink').addEventListener('click', async () => {
      const r = await api.exportList();
      if (r.ok) toast('Liste exportée.');
      else if (!r.canceled) toast('Export impossible : ' + r.error, true);
    });
    $('#importLink').addEventListener('click', async () => {
      const r = await api.importList();
      if (r.ok) {
        state = r.state;
        current = state.categories[0] && state.categories[0].id;
        render();
        toast('Liste importée.');
      } else if (!r.canceled) {
        toast('Import impossible : ' + r.error, true);
      }
    });
    $('#updateLink').addEventListener('click', async () => {
      toast('Recherche de mises à jour…');
      const r = await api.checkUpdate();
      if (!r.ok) return toast(r.error, true);
      if (r.newer) toast(`La version ${r.latest} est disponible (vous avez la ${r.current}).`, false, { label: 'Télécharger', fn: () => api.openUpdate() });
      else toast(`App Launcher est à jour (version ${r.current}).`);
    });

    // Raccourcis clavier
    document.addEventListener('keydown', (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'f') { e.preventDefault(); search.focus(); search.select(); }
      if (mod && e.key.toLowerCase() === 'n') { e.preventDefault(); if (!dialogOpen()) openAppDialog(null); }
    });

    // Glisser-déposer d'un logiciel dans la fenêtre
    let depth = 0;
    const overlay = $('#dropOverlay');
    const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
    window.addEventListener('dragenter', (e) => { if (hasFiles(e)) { e.preventDefault(); depth++; overlay.hidden = false; } });
    window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
    window.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) overlay.hidden = true; });
    window.addEventListener('drop', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      overlay.hidden = true;
      if (dialogOpen()) return; // ne pas écraser un formulaire en cours
      const f = e.dataTransfer.files[0];
      const p = f ? api.pathForFile(f) : '';
      if (p) openAppDialog(null, { target: p, category: current });
      else toast('Impossible de lire le chemin de ce fichier.', true);
    });
  }

  async function init() {
    wire();
    state = await api.getState();
    const first = state.categories.find((c) => state.apps.some((a) => a.category === c.id)) || state.categories[0];
    current = first && first.id;
    render();
    api.version().then((v) => { $('#version').textContent = 'v' + v; });
  }

  init();
})();
