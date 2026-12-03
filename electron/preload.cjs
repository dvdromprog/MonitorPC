const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopApi', {
  isDesktop: true,
  setAlwaysOnTop: (enabled) => ipcRenderer.invoke('desktop:set-always-on-top', enabled),
  setCompactOverlay: (compact) => ipcRenderer.invoke('desktop:set-compact-overlay', compact),
});
