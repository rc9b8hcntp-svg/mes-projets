'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  call: (name, ...args) => ipcRenderer.invoke('api', name, ...args),
  on: (name, fn) => ipcRenderer.on(name, (_e, data) => fn(data)),
});
