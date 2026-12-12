const { app, BrowserWindow, Menu, ipcMain, session, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const CONFIG_PATH = path.join(app.getPath('userData'), 'kora-config.json');
const DEFAULT_SUGGESTED_URL = 'https://ais-pre-er6tihhehd5pqcxd7gr2j2-926931190988.europe-west2.run.app';

let mainWindow = null;

function readConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
    }
  } catch {
    // Ignore malformed config
  }
  return { serverUrl: '' };
}

function writeConfig(next) {
  try {
    fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(next, null, 2), 'utf-8');
  } catch {
    // Ignore write failure
  }
}

function normalizeUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed.replace(/\/+$/, '');
  if (/^(localhost|127\.0\.0\.1)(:\d+)?/i.test(trimmed)) {
    return `http://${trimmed.replace(/\/+$/, '')}`;
  }
  return `https://${trimmed.replace(/\/+$/, '')}`;
}

function openConnectScreen(errorMessage = '') {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const query = errorMessage ? { err: errorMessage } : {};
  mainWindow.loadFile(path.join(__dirname, 'connect.html'), { query });
}

function connectToUrl(rawUrl) {
  const targetUrl = normalizeUrl(rawUrl);
  if (!targetUrl || !mainWindow || mainWindow.isDestroyed()) return false;
  writeConfig({ serverUrl: targetUrl });
  mainWindow.loadURL(targetUrl);
  return true;
}

function buildAppMenu() {
  const template = [
    {
      label: 'Kora Sohbet',
      submenu: [
        {
          label: 'Sunucu Adresini Değiştir',
          accelerator: 'CmdOrCtrl+Shift+U',
          click: () => openConnectScreen(),
        },
        {
          label: 'Yenile',
          accelerator: 'CmdOrCtrl+R',
          click: () => mainWindow && !mainWindow.isDestroyed() && mainWindow.reload(),
        },
        { type: 'separator' },
        { label: 'Çıkış', role: 'quit' },
      ],
    },
    {
      label: 'Düzen',
      submenu: [
        { label: 'Geri Al', role: 'undo' },
        { label: 'Yinele', role: 'redo' },
        { type: 'separator' },
        { label: 'Kes', role: 'cut' },
        { label: 'Kopyala', role: 'copy' },
        { label: 'Yapıştır', role: 'paste' },
        { label: 'Tümünü Seç', role: 'selectAll' },
      ],
    },
    {
      label: 'Görünüm',
      submenu: [
        { label: 'Tam Ekran', role: 'togglefullscreen' },
        { label: 'Yakınlaştır', role: 'zoomIn' },
        { label: 'Uzaklaştır', role: 'zoomOut' },
        { label: 'Varsayılan Boyut', role: 'resetZoom' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 960,
    minHeight: 620,
    title: 'Kora Sohbet',
    backgroundColor: '#0A0B0E',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    if (errorCode === -3) return; // Aborted navigation
    if (validatedURL && !validatedURL.startsWith('file://')) {
      openConnectScreen(`Sunucuya bağlanılamadı (${errorDescription}). Adresi kontrol edin.`);
    }
  });

  const cfg = readConfig();
  if (cfg.serverUrl) {
    mainWindow.loadURL(cfg.serverUrl);
  } else {
    openConnectScreen();
  }
}

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    if (permission === 'media' || permission === 'audioCapture' || permission === 'notifications') {
      callback(true);
      return;
    }
    callback(false);
  });

  ipcMain.handle('kora:get-config', () => {
    const cfg = readConfig();
    return {
      serverUrl: cfg.serverUrl || '',
      suggestedUrl: DEFAULT_SUGGESTED_URL,
    };
  });

  ipcMain.handle('kora:connect', (_event, url) => {
    return connectToUrl(url);
  });

  buildAppMenu();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
