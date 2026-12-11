const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  saveFileDialog: (defaultName) => ipcRenderer.invoke('save-file-dialog', defaultName),
  selectDirectory: () => ipcRenderer.invoke('select-directory'),
  platform: process.platform,
});