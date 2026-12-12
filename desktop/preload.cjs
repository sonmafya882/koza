const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('koraDesktop', {
  getConfig: () => ipcRenderer.invoke('kora:get-config'),
  connect: (url) => ipcRenderer.invoke('kora:connect', url),
});
