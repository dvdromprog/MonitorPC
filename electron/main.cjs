const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');

let mainWindow = null;
let backendServer = null;

async function createAppWindow() {
  process.env.ELECTRON_RUN = '1';
  process.env.EMBEDDED_SERVER = 'true';
  process.env.NODE_ENV = 'production';
  process.env.DIST_DIR = path.join(__dirname, '..', 'dist');

  const { startTelemetryServer } = require(
    path.join(__dirname, '..', 'dist-server', 'server.cjs')
  );
  const { server, port } = await startTelemetryServer(0);
  backendServer = server;

  mainWindow = new BrowserWindow({
    width: 1160,
    height: 820,
    minWidth: 360,
    minHeight: 580,
    backgroundColor: '#090A0C',
    autoHideMenuBar: true,
    title: 'ПульсСистемы — Монитор ПК',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  await mainWindow.loadURL(`http://127.0.0.1:${port}`);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.handle('desktop:set-always-on-top', (_event, enabled) => {
  if (!mainWindow) return false;
  mainWindow.setAlwaysOnTop(Boolean(enabled), 'screen-saver');
  return mainWindow.isAlwaysOnTop();
});

ipcMain.handle('desktop:set-compact-overlay', (_event, compact) => {
  if (!mainWindow) return false;
  if (compact) {
    mainWindow.setSize(410, 740, true);
    mainWindow.setAlwaysOnTop(true, 'screen-saver');
  } else {
    mainWindow.setAlwaysOnTop(false);
    mainWindow.setSize(1160, 820, true);
  }
  return true;
});

app.whenReady().then(createAppWindow);

app.on('window-all-closed', () => {
  if (backendServer) {
    backendServer.close();
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
