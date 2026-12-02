const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  globalShortcut,
  ipcMain,
  nativeImage,
  shell,
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const http = require('node:http');

function checkHealth(port) {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
      let body = '';
      res.on('data', (chunk) => {
        body += chunk;
      });
      res.on('end', () => {
        try {
          const json = JSON.parse(body);
          resolve(Boolean(json && json.ok));
        } catch {
          resolve(false);
        }
      });
    });
    req.on('error', () => resolve(false));
    req.setTimeout(800, () => {
      req.destroy();
      resolve(false);
    });
  });
}

function readInitialSettings() {
  try {
    const cfgFile = path.join(os.homedir(), '.microsoft-todo-local', 'storage-config.json');
    let todoDir =
      'C:\\Users\\Panhui\\OneDrive\\Desktop\\Ai\\Antigravity\\Microsoft todo\\local-todo-app\\Todo';
    if (fs.existsSync(cfgFile)) {
      const cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
      if (cfg && cfg.todoDir) todoDir = cfg.todoDir;
    }
    const dbFile = path.join(todoDir, 'todo-db.json');
    if (fs.existsSync(dbFile)) {
      const db = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
      return (db && db.settings) || {};
    }
  } catch {
    // ignore
  }
  return {};
}

function shouldMinimizeToTray() {
  const s = readInitialSettings();
  return s.minimizeToTray !== false;
}

function getTitleBarOverlayColors(isDark) {
  return isDark
    ? { color: '#201f1e', symbolColor: '#f3f2f1', height: 44 }
    : { color: '#f3f2f1', symbolColor: '#323130', height: 44 };
}

async function ensureServer() {
  const alreadyUp = await checkHealth(3456);
  if (alreadyUp) {
    return 'http://127.0.0.1:3456';
  }

  process.env.TODO_DIST_DIR = path.join(__dirname, '..', 'dist');
  process.env.PORT = '3456';

  require('./server.cjs');

  for (let i = 0; i < 30; i++) {
    if (await checkHealth(3456)) {
      return 'http://127.0.0.1:3456';
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  return 'http://127.0.0.1:3456';
}

let mainWindow = null;
let tray = null;
let isQuitting = false;
let shownTrayHint = false;

function showMainWindow(focusNewTask = false) {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  if (focusNewTask) {
    mainWindow.webContents
      .executeJavaScript(
        'window.dispatchEvent(new CustomEvent("todo-focus-new-task"))',
        true
      )
      .catch(() => {});
  }
}

function createTray() {
  const iconPng = path.join(__dirname, 'icon.png');
  const iconIco = path.join(__dirname, 'icon.ico');
  const img = nativeImage.createFromPath(fs.existsSync(iconPng) ? iconPng : iconIco);
  tray = new Tray(img.resize({ width: 16, height: 16 }));
  tray.setToolTip('Microsoft To Do (本地版) · API & 提醒运行中');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: '打开 Microsoft To Do',
      click: () => showMainWindow(false),
    },
    {
      label: '快速新建任务 (Ctrl+Alt+T)',
      click: () => showMainWindow(true),
    },
    { type: 'separator' },
    {
      label: '彻底退出应用',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('click', () => showMainWindow(false));
  tray.on('double-click', () => showMainWindow(false));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow(false);
  });

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);

    const url = await ensureServer();
    const initSettings = readInitialSettings();
    const initialDark = Boolean(initSettings.darkMode);

    mainWindow = new BrowserWindow({
      width: 1320,
      height: 840,
      minWidth: 920,
      minHeight: 620,
      title: 'Microsoft To Do (本地版)',
      icon: path.join(__dirname, 'icon.ico'),
      backgroundColor: initialDark ? '#1b1a19' : '#faf9f8',
      titleBarStyle: 'hidden',
      titleBarOverlay: getTitleBarOverlayColors(initialDark),
      autoHideMenuBar: true,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        preload: path.join(__dirname, 'preload.cjs'),
      },
    });

    ipcMain.on('sync-dark-mode', (_ev, isDark) => {
      if (mainWindow && typeof mainWindow.setTitleBarOverlay === 'function') {
        try {
          mainWindow.setTitleBarOverlay(getTitleBarOverlayColors(Boolean(isDark)));
        } catch {
          // ignore on unsupported platforms
        }
      }
    });

    mainWindow.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
      if (targetUrl.startsWith('http://127.0.0.1') || targetUrl.startsWith('http://localhost')) {
        return { action: 'allow' };
      }
      shell.openExternal(targetUrl);
      return { action: 'deny' };
    });

    // Prevent Electron window from navigating away if a file is dropped outside the dropzone
    mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
      if (!targetUrl.startsWith('http://127.0.0.1') && !targetUrl.startsWith('http://localhost')) {
        event.preventDefault();
      }
    });

    mainWindow.on('close', (e) => {
      if (!isQuitting && shouldMinimizeToTray()) {
        e.preventDefault();
        mainWindow.hide();
        if (tray && !shownTrayHint) {
          shownTrayHint = true;
          tray.displayBalloon({
            title: 'Microsoft To Do (本地版)',
            content: '已最小化到系统托盘，提醒与本地 API 仍在后台运行。',
          });
        }
      }
    });

    mainWindow.on('closed', () => {
      mainWindow = null;
    });

    await mainWindow.loadURL(url);
    createTray();

    try {
      globalShortcut.register('CommandOrControl+Alt+T', () => {
        showMainWindow(true);
      });
    } catch {
      // ignore shortcut registration failure
    }
  });

  app.on('before-quit', () => {
    isQuitting = true;
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && isQuitting) {
      app.quit();
    }
  });
}
