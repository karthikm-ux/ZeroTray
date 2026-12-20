const { contextBridge, ipcRenderer } = require('electron');

const call = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);
const listen = (channel) => (fn) => {
  const handler = (_, value) => fn(value);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

contextBridge.exposeInMainWorld('zerotray', {
  getSettings: call('settings:get'),
  saveSettings: call('settings:set'),
  printers: call('printers'),
  print: call('print'),
  finishPrint: call('print:finish'),
  setJobOpen: call('job-open'),
  closedClean: call('closed-clean'),
  setSignedIn: call('signed-in'),
  setQueue: call('queue'),
  alertNewJob: call('job-alert'),
  updateReady: call('update:ready'),
  installUpdate: call('update:install'),
  onClosing: listen('closing'),
  onUpdateReady: listen('update-ready'),
  onPrintAlert: listen('print-alert'),
  onLeftovers: listen('leftovers'),
});
