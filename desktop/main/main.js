import { app, BrowserWindow, ipcMain, Menu, net, Notification, protocol, session } from 'electron';
import electronUpdater from 'electron-updater';
import { appendFileSync, existsSync, readFileSync, renameSync, statSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { physicalPrinters } from './printers.js';
import { settingsFile } from './settings.js';
import { closeSession } from './psSession.js';
import { SpoolWatch, sweepLeftovers } from './spooler.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const DIST = resolve(HERE, '../dist');
const { live } = JSON.parse(readFileSync(join(HERE, '../package.json'), 'utf8'));
const APP_URL = 'zerotray://app/index.html';
const ICON = join(HERE, '../build/icon.png');
// A release build carries the live server addresses; shop staff cannot change them. Dev builds keep them editable.
const LOCKED_ADDRESSES = app.isPackaged && live ? { relay: live.relay, web: live.web } : null;
// Each check downloads only latest.yml (under 1 KB), so checking often costs nothing and updates arrive quickly.
const UPDATE_CHECK_MS = 5 * 60 * 1000;
const UPDATE_FOCUS_GAP_MS = 60 * 1000;
const UPDATE_LOG_MAX_BYTES = 1024 * 1024;
const PAPERS = ['A4', 'A3', 'Letter', 'Legal'];
const TITLE = /^ZeroTray-[0-9a-f]{8}$/;
const COUNTER_TAG = /^[0-9A-Z]{1,8}$/;
const APP_ID = 'in.zerotray.terminal';

app.commandLine.appendSwitch('disable-http-cache');
app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
// The new-job chime must play even if nobody has clicked in the window since it opened.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.setAppUserModelId(APP_ID);
protocol.registerSchemesAsPrivileged([{ scheme: 'zerotray', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

let win;
let jobOpen = false;
let signedIn = false;
let queued = 0;
let updateReady = null;
const watches = new Map();
let printsStopped = null;

// Tells the window, if it is still open (the renderer reports a stopped print to the relay for the customer).
const tell = (channel, value) => {
  if (!win || win.isDestroyed()) return;
  if (win.webContents.isLoading()) win.webContents.once('did-finish-load', () => !win.isDestroyed() && win.webContents.send(channel, value));
  else win.webContents.send(channel, value);
};

// Stops every print that is still waiting in a Windows queue (the app is closing). At most 5 seconds.
function stopAllPrints(reason) {
  printsStopped ??= Promise.race([Promise.all([...watches.values()].map((w) => w.cancel(reason).catch(() => {}))), new Promise((done) => setTimeout(done, 5000))]);
  return printsStopped;
}

function serveApp(request) {
  const url = new URL(request.url);
  const file = resolve(DIST, `.${decodeURIComponent(url.pathname)}`);
  if (url.host !== 'app' || !file.startsWith(DIST + sep)) return new Response('Not found', { status: 404 });
  return net.fetch(pathToFileURL(file).toString());
}

function createWindow() {
  const memoryOnly = session.fromPartition('zerotray');
  if (!memoryOnly.protocol.isProtocolHandled('zerotray')) {
    memoryOnly.protocol.handle('zerotray', serveApp);
    memoryOnly.on('will-download', (e) => e.preventDefault());
    memoryOnly.setPermissionRequestHandler((_, __, allow) => allow(false));
    memoryOnly.setPermissionCheckHandler(() => false);
  }
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 680,
    backgroundColor: '#0b1220',
    title: 'ZeroTray',
    icon: ICON,
    webPreferences: {
      session: memoryOnly,
      preload: join(HERE, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      devTools: !app.isPackaged,
      spellcheck: false,
    },
  });
  win.setContentProtection(true);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('page-title-updated', (e) => e.preventDefault());
  win.webContents.on('render-process-gone', () => {
    jobOpen = false;
    if (!win.isDestroyed()) win.loadURL(APP_URL);
  });
  win.on('focus', () => win.flashFrame(false));
  win.on('close', (e) => {
    // A print still waiting in a queue is cancelled first, while the window can still tell the customer.
    if (watches.size && !printsStopped) {
      e.preventDefault();
      stopAllPrints('app_closed').finally(() => setTimeout(() => !win.isDestroyed() && win.close(), 1500));
      return;
    }
    if (!jobOpen) return;
    e.preventDefault();
    jobOpen = false;
    win.webContents.send('closing');
    setTimeout(() => !win.isDestroyed() && win.destroy(), 4000);
  });
  win.loadURL(APP_URL);
}

function handle(channel, action) {
  ipcMain.handle(channel, (event, ...args) => {
    if (event.sender !== win?.webContents || event.senderFrame !== win.webContents.mainFrame) throw new Error('unexpected sender');
    return action(...args);
  });
}

// Development builds only: the end-to-end test uses fake printers that Windows' own printer list doesn't know, so it
// asks for the generic printer handling. A released app always uses the real platform.
const PRINT_PLATFORM = !app.isPackaged && process.env.ZEROTRAY_FAKE_PRINTERS === '1' ? 'test' : process.platform;

const listPrinters = async () => physicalPrinters(await win.webContents.getPrintersAsync(), PRINT_PLATFORM);

async function printPages({ title, printer, copies, color, duplex, paper }) {
  if (!TITLE.test(title) || !PAPERS.includes(paper) || !Number.isInteger(copies) || copies < 1 || copies > 20) throw new Error('invalid print request');
  const target = (await listPrinters()).find((p) => p.name === printer);
  if (!target) throw new Error('That printer is not available, or is not a real printer');
  // A paused, offline or faulty printer would hold the document in its queue, where it can be copied.
  if (target.problem) throw new Error(`${target.displayName} ${target.problem}. Fix it, click Refresh, then print again`);
  if (target.keepsCopies) throw new Error('Windows is set to keep a copy of everything this printer prints. Turn off “Keep printed documents” first');
  // Otherwise Windows first writes the pages to a file on disk, where someone with admin rights could copy them.
  if (!target.direct) throw new Error('This printer saves each job to disk before printing. In Windows Settings, open Printers & scanners, choose this printer, then Printer properties, Advanced, and select “Print directly to the printer”, then click Refresh');
  if (!watches.has(title)) watches.set(title, new SpoolWatch(title, { platform: PRINT_PLATFORM, onAlert: (reason) => tell('print-alert', { title, reason }) }));
  watches.get(title).sending(printer);
  const options = {
    silent: true,
    printBackground: true,
    deviceName: printer,
    copies,
    collate: true,
    color: Boolean(color),
    duplexMode: duplex ? 'longEdge' : 'simplex',
    pageSize: paper,
    margins: { marginType: 'none' },
    landscape: false,
    scaleFactor: 100,
  };
  await new Promise((done, fail) => win.webContents.print(options, (ok, reason) => (ok ? done() : fail(new Error(reason || 'the printer refused the job')))));
}

async function finishPrint(title) {
  const result = await (watches.get(title)?.finish() ?? 'clean');
  watches.delete(title);
  installIfIdle();
  return result;
}

// Writes the updater's progress to updater.log in the app's data folder, so a PC that did not update can be diagnosed.
function updateLogger() {
  const file = join(app.getPath('userData'), 'updater.log');
  const write = (level) => (...parts) => {
    try {
      if (existsSync(file) && statSync(file).size > UPDATE_LOG_MAX_BYTES) renameSync(file, `${file}.old`);
      appendFileSync(file, `${new Date().toISOString()} ${level} ${parts.join(' ')}\n`);
    } catch {
      // Logging must never stop an update.
    }
  };
  return { info: write('INFO'), warn: write('WARN'), error: write('ERROR'), debug: () => {} };
}

// True while a job could be lost or left half done by a restart: a job is open, customers are waiting in the queue,
// or a sent print is still being watched so its leftover Windows print files can be wiped.
const busy = () => jobOpen || queued > 0 || watches.size > 0;

// Installs a downloaded update at once, but only when nobody is signed in and nothing is busy.
// A signed-in shop gets it when it signs out or quits (autoInstallOnAppQuit), or at the next start.
function installIfIdle() {
  if (updateReady && !signedIn && !busy()) electronUpdater.autoUpdater.quitAndInstall(true, true);
}

// Gets the shopkeeper's attention without showing anything from the document: only the job number and page count.
function alertNewJob({ counter_tag: tag, pages }) {
  if (!COUNTER_TAG.test(String(tag)) || !Number.isInteger(pages) || pages < 1 || pages > 50) return;
  if (!win.isFocused()) win.flashFrame(true);
  if (!Notification.isSupported()) return;
  const note = new Notification({ title: `New print job #${tag}`, body: `${pages} ${pages === 1 ? 'page' : 'pages'}. Waiting for you to accept.`, silent: true });
  note.on('click', () => {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });
  note.show();
}

function startUpdates() {
  if (!app.isPackaged) return;
  const { autoUpdater } = electronUpdater;
  autoUpdater.logger = updateLogger();
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-downloaded', ({ version }) => {
    updateReady = version;
    win?.webContents.send('update-ready', version);
    installIfIdle();
  });
  autoUpdater.on('error', (e) => console.error('update check failed:', e.message));
  let lastCheck = 0;
  const check = () => {
    if (updateReady) return;
    lastCheck = Date.now();
    autoUpdater.checkForUpdates().catch(() => {});
  };
  check();
  setInterval(check, UPDATE_CHECK_MS);
  // Someone returning to the app also checks, so a release shows up without waiting for the next interval.
  app.on('browser-window-focus', () => {
    if (Date.now() - lastCheck >= UPDATE_FOCUS_GAP_MS) check();
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', closeSession);
  app.on('before-quit', (e) => {
    if (!watches.size || printsStopped) return;
    e.preventDefault();
    stopAllPrints('app_closed').finally(() => app.quit());
  });
  app.whenReady().then(() => {
    if (app.isPackaged) Menu.setApplicationMenu(null);
    const settings = settingsFile(join(app.getPath('userData'), 'settings.json'), live);
    const withAddresses = (current) => ({ ...current, ...LOCKED_ADDRESSES, connectionEditable: !LOCKED_ADDRESSES, version: app.getVersion() });
    handle('settings:get', () => withAddresses(settings.get()));
    handle('settings:set', (changes) => {
      const { version, connectionEditable, ...editable } = changes;
      const { relay, web, ...rest } = editable;
      return withAddresses(settings.set(LOCKED_ADDRESSES ? rest : editable));
    });
    handle('printers', listPrinters);
    handle('print', printPages);
    handle('print:finish', finishPrint);
    handle('job-open', (open) => {
      jobOpen = Boolean(open);
      installIfIdle();
    });
    handle('queue', (count) => {
      queued = Number.isInteger(count) && count > 0 ? count : 0;
      installIfIdle();
    });
    handle('job-alert', alertNewJob);
    handle('closed-clean', () => win.destroy());
    handle('signed-in', (value) => {
      signedIn = Boolean(value);
      installIfIdle();
    });
    handle('update:ready', () => updateReady);
    handle('update:install', () => {
      if (updateReady && !busy()) electronUpdater.autoUpdater.quitAndInstall(true, true);
    });
    createWindow();
    // Print jobs an earlier run left waiting (it crashed, or the PC lost power): remove them before anything else.
    if (PRINT_PLATFORM === 'win32') sweepLeftovers().then((n) => n && tell('leftovers', n), () => {});
    startUpdates();
  });
}
