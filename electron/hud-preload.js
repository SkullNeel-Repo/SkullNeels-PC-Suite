const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('hudBridge', {
  onOverlayPayload: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('hud:payload', listener);
    return () => ipcRenderer.removeListener('hud:payload', listener);
  },
  onNetPayload: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('hud:netPayload', listener);
    return () => ipcRenderer.removeListener('hud:netPayload', listener);
  },
  notifySize: (size) => {
    if (size && size.width > 0 && size.height > 0) {
      ipcRenderer.send('hud:resize', {
        width: size.width,
        height: size.height,
        force: Boolean(size.force)
      });
    }
  }
});
