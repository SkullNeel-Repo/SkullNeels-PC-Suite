const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('progressWidgetAPI', {
  onUpdate: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('progressWidget:payload', listener);
    return () => ipcRenderer.removeListener('progressWidget:payload', listener);
  },
  restore: () => ipcRenderer.invoke('progressWidget:restore'),
  dismiss: () => ipcRenderer.invoke('progressWidget:hide')
});
