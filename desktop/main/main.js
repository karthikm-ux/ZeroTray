import { app, BrowserWindow, ipcMain, Menu, net, protocol, session } from 'electron';
import electronUpdater from 'electron-updater';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { physicalPrinters } from './printers.js';
import { settingsFile } from './settings.js';
import { SpoolWatch } from './spooler.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const DIST = resolve(HERE, '../dist');
const APP_URL = 'zerotray://app/index.html';
const UPDATE_CHECK_MS = 4 * 3600 * 1000;
const PAPERS = ['A4', 'A3', 'Letter', 'Legal'];
const TITLE = /^ZeroTray-[0-9a-f]{8}$/;

app.commandLine.appendSwitch('disable-http-cache');
app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
protocol.registerSchemesAsPrivileged([{ scheme: 'zerotray', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

let win;
let jobOpen = false;
let updateReady = null;
const watches = new Map();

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
  win.on('close', (e) => {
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

const listPrinters = async () => physicalPrinters(await win.webContents.getPrintersAsync());

async function printPages({ title, printer, copies, color, duplex, paper }) {
  if (!TITLE.test(title) || !PAPERS.includes(paper) || !Number.isInteger(copies) || copies < 1 || copies > 20) throw new Error('invalid print request');
  if (!(await listPrinters()).some((p) => p.name === printer)) throw new Error('That printer is not available, or is not a real printer');
  if (!watches.has(title)) watches.set(title, new SpoolWatch(title));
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
  return result;
}

function startUpdates() {
  if (!app.isPackaged) return;
  const { autoUpdater } = electronUpdater;
  autoUpdater.on('update-downloaded', ({ version }) => {
    updateReady = version;
    win?.webContents.send('update-ready', version);
  });
  autoUpdater.on('error', (e) => console.error('update check failed:', e.message));
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  check();
  setInterval(check, UPDATE_CHECK_MS);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    if (app.isPackaged) Menu.setApplicationMenu(null);
    const settings = settingsFile(join(app.getPath('userData'), 'settings.json'));
    handle('settings:get', settings.get);
    handle('settings:set', settings.set);
    handle('printers', listPrinters);
    handle('print', printPages);
    handle('print:finish', finishPrint);
    handle('job-open', (open) => {
      jobOpen = Boolean(open);
    });
    handle('closed-clean', () => win.destroy());
    handle('update:ready', () => updateReady);
    handle('update:install', () => {
      if (updateReady && !jobOpen) electronUpdater.autoUpdater.quitAndInstall(true, true);
    });
    createWindow();
    startUpdates();
  });
}
