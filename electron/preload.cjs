// The only bridge between the app page and Windows. Matches DesktopApi in
// src/platform/types.ts.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('restroDesktop', {
  platform: 'windows',
  listPrinters: () => ipcRenderer.invoke('printers:list'),
  printHtml: (args) => ipcRenderer.invoke('print:html', args),
  printNetwork: (args) => ipcRenderer.invoke('print:network', args),
  saveBackup: (args) => ipcRenderer.invoke('backup:save', args),
  openBackupFolder: () => ipcRenderer.invoke('backup:openFolder'),
  openExternal: (url) => ipcRenderer.invoke('open:external', url),
})
