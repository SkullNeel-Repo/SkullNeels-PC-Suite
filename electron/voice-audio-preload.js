const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, cb) {
  if (typeof cb !== 'function') return () => {};
  const handler = (_e, payload) => cb(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('voiceAudioHostAPI', {
  onCommand: (cb) => subscribe('voice-host:command', cb),
  sendEvent: (payload) => ipcRenderer.send('voice-host:event', payload),
  readVerifiedModelBytes: (modelId) => ipcRenderer.invoke('voice-host:readModelBytes', modelId)
});
