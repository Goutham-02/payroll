const { app, BrowserWindow, ipcMain, shell } = require('electron');
const { autoUpdater } = require('electron-updater');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const port = 4179;
let server;
let mainWindow;
let updateState = { status: 'idle', version: app.getVersion() };

function setState(status, extra = {}) {
  updateState = { status, version: app.getVersion(), ...extra };
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('updates:state', updateState);
}

autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = false;
autoUpdater.on('checking-for-update', () => setState('checking'));
autoUpdater.on('update-available', (info) => setState('available', { latest: info.version }));
autoUpdater.on('update-not-available', () => setState('current'));
autoUpdater.on('download-progress', (progress) => setState('downloading', { percent: Math.round(progress.percent) }));
autoUpdater.on('update-downloaded', (info) => setState('downloaded', { latest: info.version }));
autoUpdater.on('error', (error) => setState('error', { message: error.message }));

ipcMain.handle('updates:state', () => updateState);
ipcMain.handle('updates:check', async () => {
  if (!app.isPackaged) return setState('error', { message: 'Updates are available in installed builds only.' });
  try {
    const result = await autoUpdater.checkForUpdates();
    if (result?.updateInfo && updateState.status === 'available') await autoUpdater.downloadUpdate();
  } catch (error) {
    setState('error', { message: error.message });
  }
});
ipcMain.handle('updates:install', () => {
  if (updateState.status === 'downloaded') autoUpdater.quitAndInstall();
});

app.whenReady().then(() => {
  const root = path.join(app.getAppPath(), 'frontend', 'dist');
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
  server = http.createServer((req, res) => {
    const pathname = new URL(req.url, `http://localhost:${port}`).pathname;
    const file = path.resolve(root, `.${decodeURIComponent(pathname === '/' ? '/index.html' : pathname)}`);
    if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
    fs.readFile(file, (error, data) => {
      if (error) { res.writeHead(404).end(); return; }
      res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
      res.end(data);
    });
  });
  server.on('error', () => { require('electron').dialog.showErrorBox('Payroll could not start', `Port ${port} is already in use. Close the other application and try again.`); app.quit(); });
  server.listen(port, '127.0.0.1', () => {
    mainWindow = new BrowserWindow({ width: 1440, height: 900, minWidth: 900, minHeight: 650, webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
    mainWindow.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' }; });
    mainWindow.webContents.on('will-navigate', (event, url) => { if (!url.startsWith(`http://localhost:${port}/`)) event.preventDefault(); });
    mainWindow.loadURL(`http://localhost:${port}/`);
  });
});
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { if (server) server.close(); });
