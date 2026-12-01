const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isDesktop: true,
  setDarkMode: (dark) => ipcRenderer.send('sync-dark-mode', Boolean(dark)),
});
