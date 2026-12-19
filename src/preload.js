const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  info: () => ipcRenderer.invoke('app:info'),
  setPresence: (p) => ipcRenderer.invoke('presence:update', p),
  newWindow: () => ipcRenderer.invoke('window:new'),
  toggleFullscreen: () => ipcRenderer.invoke('window:toggle-fullscreen'),
  setFullscreen: (v) => ipcRenderer.invoke('window:set-fullscreen', v),
  onFullscreen: (cb) => ipcRenderer.on('fullscreen-changed', (e, v) => cb(v)),
  devicesInUse: () => ipcRenderer.invoke('device:others'),
  claimDevice: (deviceId) => ipcRenderer.invoke('device:claim', deviceId),
  diagnoseDevice: () => ipcRenderer.invoke('device:diagnose'),
  onDevicesChanged: (cb) => ipcRenderer.on('devices-changed', () => cb()),
  openFolder: (folder) => ipcRenderer.invoke('folder:open', folder),
  saveFile: (folder, name, data) => ipcRenderer.invoke('file:save', folder, name, data),
  recOpen: (folder, name) => ipcRenderer.invoke('rec:open', folder, name),
  recWrite: (id, data, position) => ipcRenderer.invoke('rec:write', id, data, position),
  recClose: (id) => ipcRenderer.invoke('rec:close', id),
  selftestDone: (result) => ipcRenderer.invoke('selftest:done', result),
});
