'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  platform: process.platform,
  getState: () => ipcRenderer.invoke('get-state'),
  saveState: (state) => ipcRenderer.invoke('save-state', state),
  launch: (id) => ipcRenderer.invoke('launch', id),
  getIcon: (target) => ipcRenderer.invoke('get-icon', target),
  pickTarget: () => ipcRenderer.invoke('pick-target'),
  exportList: () => ipcRenderer.invoke('export'),
  importList: () => ipcRenderer.invoke('import'),
  checkUpdate: () => ipcRenderer.invoke('check-update'),
  openUpdate: () => ipcRenderer.invoke('open-update'),
  version: () => ipcRenderer.invoke('version'),
  // Chemin réel d'un fichier glissé dans la fenêtre
  pathForFile: (file) => {
    try { return webUtils.getPathForFile(file) || ''; } catch { return ''; }
  },
});
