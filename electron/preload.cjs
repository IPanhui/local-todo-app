const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isDesktop: true,
  setDarkMode: (dark) => ipcRenderer.send('sync-dark-mode', Boolean(dark)),
  setMiniWindow: (mini) => ipcRenderer.send('toggle-mini-window', Boolean(mini)),
  notifyReminder: (payload) => ipcRenderer.send('notify-reminder', payload || {}),
  exportAgentLog: () => ipcRenderer.invoke('export-agent-log'),
  openPath: (target) => ipcRenderer.invoke('open-path', target),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  saveTextFile: (payload) => ipcRenderer.invoke('save-text-file', payload),
});
