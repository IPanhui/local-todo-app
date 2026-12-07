const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  globalShortcut,
  ipcMain,
  nativeImage,
  Notification,
  screen,
  shell,
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const http = require('node:http');

const APP_USER_MODEL_ID = 'com.local.microsofttodo';

// Windows toast notifications need an explicit AppUserModelID for unpackaged builds.
try {
  app.setAppUserModelId(APP_USER_MODEL_ID);
} catch {
  // ignore
}

/**
 * Windows only shows toast banners (and routes click events back to the app) when a
 * Start Menu shortcut carrying the same AppUserModelID exists. Create/refresh it on boot.
 */
function ensureNotificationShortcut() {
  if (process.platform !== 'win32') return;
  try {
    const dir = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs');
    fs.mkdirSync(dir, { recursive: true });
    const lnk = path.join(dir, 'Microsoft To Do 本地版.lnk');
    const operation = fs.existsSync(lnk) ? 'replace' : 'create';
    const ok = shell.writeShortcutLink(lnk, operation, {
      target: process.execPath,
      cwd: path.dirname(process.execPath),
      description: 'Microsoft To Do 本地版',
      icon: process.execPath,
      iconIndex: 0,
      appUserModelId: APP_USER_MODEL_ID,
    });
    logDebug('ensureNotificationShortcut ok=' + ok + ' path=' + lnk);
  } catch (err) {
    logDebug('ensureNotificationShortcut failed: ' + (err && err.message));
  }
}

// Keep Notification objects alive: Electron drops action/click events once the JS wrapper is GC'd.
const liveNotifications = new Set();

let nodeNotifier = null;
try {
  nodeNotifier = require('node-notifier');
} catch (err) {
  try {
    logDebug('node-notifier unavailable: ' + (err && err.message));
  } catch {
    // logger not ready yet
  }
}

const LOG_DIR = path.join(os.homedir(), '.microsoft-todo-local');
const LOG_FILE = path.join(LOG_DIR, 'app-debug.log');

function logDebug(msg) {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.appendFileSync(LOG_FILE, `[${new Date().toISOString()}] ${msg}\n`, 'utf8');
  } catch {
    // ignore log failure
  }
}

process.on('uncaughtException', (err) => {
  logDebug(`uncaughtException: ${err && err.stack ? err.stack : err}`);
});

process.on('unhandledRejection', (err) => {
  logDebug(`unhandledRejection: ${err && err.stack ? err.stack : err}`);
});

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
  } catch (err) {
    logDebug(`readInitialSettings error: ${err}`);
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
    logDebug('ensureServer: port 3456 already healthy');
    return 'http://127.0.0.1:3456';
  }

  process.env.TODO_DIST_DIR = path.join(__dirname, '..', 'dist');
  process.env.PORT = '3456';

  try {
    require('./server.cjs');
    logDebug('ensureServer: required ./server.cjs');
  } catch (err) {
    logDebug(`ensureServer require error: ${err && err.stack ? err.stack : err}`);
  }

  for (let i = 0; i < 40; i++) {
    if (await checkHealth(3456)) {
      logDebug(`ensureServer: server healthy after ${i + 1} poll(s)`);
      return 'http://127.0.0.1:3456';
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  logDebug('ensureServer: timed out polling health');
  return 'http://127.0.0.1:3456';
}

let mainWindow = null;
let tray = null;
let serverUrl = 'http://127.0.0.1:3456';
let isQuitting = false;
let shownTrayHint = false;

function ensureWindowOnVisibleDisplay(win) {
  try {
    const bounds = win.getBounds();
    const displays = screen.getAllDisplays();
    const visibleOnAny = displays.some((d) => {
      const wa = d.workArea;
      return (
        bounds.x + bounds.width > wa.x + 50 &&
        bounds.x < wa.x + wa.width - 50 &&
        bounds.y + bounds.height > wa.y + 50 &&
        bounds.y < wa.y + wa.height - 50
      );
    });
    if (!visibleOnAny) {
      win.center();
    }
  } catch {
    // ignore
  }
}

async function createMainWindow() {
  const initSettings = readInitialSettings();
  const initialDark = Boolean(initSettings.darkMode);

  mainWindow = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 920,
    minHeight: 620,
    title: 'Microsoft To Do (本地版)',
    icon: path.join(__dirname, 'icon.ico'),
    show: true,
    center: true,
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

  logDebug(`BrowserWindow created bounds=${JSON.stringify(mainWindow.getBounds())}`);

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

  mainWindow.webContents.on('did-fail-load', (_ev, code, desc, validatedURL) => {
    logDebug(`did-fail-load: code=${code} desc=${desc} url=${validatedURL}`);
  });

  mainWindow.webContents.on('did-finish-load', () => {
    logDebug('did-finish-load');
  });

  mainWindow.webContents.on('render-process-gone', (_ev, details) => {
    logDebug(`render-process-gone: ${JSON.stringify(details)}`);
  });

  mainWindow.on('close', (e) => {
    logDebug(`window close event: isQuitting=${isQuitting}, minimizeToTray=${shouldMinimizeToTray()}`);
    if (!isQuitting && shouldMinimizeToTray() && tray) {
      e.preventDefault();
      mainWindow.hide();
      if (!shownTrayHint) {
        shownTrayHint = true;
        try {
          tray.displayBalloon({
            title: 'Microsoft To Do (本地版)',
            content: '已最小化到系统托盘，提醒与本地 API 仍在后台运行。',
          });
        } catch {
          // ignore
        }
      }
    }
  });

  mainWindow.on('closed', () => {
    logDebug('window closed');
    mainWindow = null;
  });

  try {
    await mainWindow.loadURL(serverUrl);
  } catch (err) {
    logDebug(`loadURL error: ${err && err.stack ? err.stack : err}`);
  }

  if (mainWindow && !mainWindow.isDestroyed()) {
    ensureWindowOnVisibleDisplay(mainWindow);
    mainWindow.show();
    mainWindow.focus();
  }
}

async function showMainWindow(focusNewTask = false) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    await createMainWindow();
  }
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  if (mainWindow.isMinimized()) mainWindow.restore();
  ensureWindowOnVisibleDisplay(mainWindow);
  mainWindow.show();
  mainWindow.moveTop();
  try {
    mainWindow.setAlwaysOnTop(true);
    mainWindow.focus();
    mainWindow.setAlwaysOnTop(false);
  } catch {
    mainWindow.focus();
  }
  logDebug(`showMainWindow visible=${mainWindow.isVisible()} bounds=${JSON.stringify(mainWindow.getBounds())}`);
  if (focusNewTask) {
    mainWindow.webContents
      .executeJavaScript(
        'window.dispatchEvent(new CustomEvent("todo-focus-new-task"))',
        true
      )
      .catch(() => {});
  }
  return true;
}

globalThis.__TODO_SHOW_WINDOW__ = () => showMainWindow(false);

function wakeExistingInstanceViaHttp(port = 3456) {
  return new Promise((resolve) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: '/api/window/show',
        method: 'POST',
        headers: { 'Content-Length': 0 },
      },
      (res) => {
        let body = '';
        res.on('data', (c) => {
          body += c;
        });
        res.on('end', () => {
          try {
            const data = JSON.parse(body);
            resolve(Boolean(data && data.ok && data.hasElectronWindow));
          } catch {
            resolve(false);
          }
        });
      }
    );
    req.on('error', () => resolve(false));
    req.setTimeout(1500, () => {
      req.destroy();
      resolve(false);
    });
    req.end();
  });
}

function createTray() {
  const iconPng = path.join(__dirname, 'icon.png');
  const iconIco = path.join(__dirname, 'icon.ico');
  const candidate = process.platform === 'win32' && fs.existsSync(iconIco) ? iconIco : iconPng;
  let img = nativeImage.createFromPath(candidate);
  if (img.isEmpty() && fs.existsSync(candidate)) {
    try {
      img = nativeImage.createFromBuffer(fs.readFileSync(candidate));
    } catch {
      // ignore
    }
  }
  if (img.isEmpty()) {
    logDebug('createTray: icon image is empty, skipping tray creation');
    return;
  }
  tray = new Tray(img);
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
  logDebug('createTray: success');
}

const gotLock = app.requestSingleInstanceLock();
logDebug(`boot pid=${process.pid} gotLock=${gotLock} argv=${JSON.stringify(process.argv)}`);

if (!gotLock) {
  wakeExistingInstanceViaHttp(3456).then((woken) => {
    logDebug(`second-instance http wake result=${woken}`);
    app.quit();
  });
} else {
/** Escape a string for the toast XML body. */
function escapeToastXml(value) {
  return String(value == null ? '' : value).replace(/[<>&"']/g, (ch) => {
    switch (ch) {
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '&':
        return '&amp;';
      case '"':
        return '&quot;';
      default:
        return '&apos;';
    }
  });
}

const SNOOZE_LABELS = { '15m': '15 分钟', '1h': '1 小时', tomorrow: '明天上午' };

/** Toast with 完成 / 推迟 buttons (Electron toastXml, Windows only). */
function buildReminderToastXml(title, body, snooze) {
  const snoozeLabel = SNOOZE_LABELS[snooze] || SNOOZE_LABELS['1h'];
  return [
    '<toast activationType="foreground" launch="action=open">',
    '  <visual>',
    '    <binding template="ToastGeneric">',
    '      <text>' + escapeToastXml(title) + '</text>',
    '      <text>' + escapeToastXml(body) + '</text>',
    '    </binding>',
    '  </visual>',
    '  <actions>',
    '    <action content="完成" arguments="action=complete" activationType="foreground" />',
    '    <action content="推迟' + escapeToastXml(snoozeLabel) + '" arguments="action=snooze" activationType="foreground" />',
    '  </actions>',
    '</toast>',
  ].join('\n');
}

/** Local ISO-ish timestamp the app stores for reminders: YYYY-MM-DDTHH:mm:00 */
function formatReminderStamp(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return (
    date.getFullYear() +
    '-' +
    pad(date.getMonth() + 1) +
    '-' +
    pad(date.getDate()) +
    'T' +
    pad(date.getHours()) +
    ':' +
    pad(date.getMinutes()) +
    ':00'
  );
}

function snoozeDate(kind) {
  const now = new Date();
  if (kind === 'tomorrow') {
    const next = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    next.setHours(9, 0, 0, 0);
    return formatReminderStamp(next);
  }
  const minutes = kind === '15m' ? 15 : 60;
  return formatReminderStamp(new Date(now.getTime() + minutes * 60 * 1000));
}

async function patchTaskViaApi(taskId, patch) {
  const response = await fetch('http://127.0.0.1:3456/api/v1/tasks/' + encodeURIComponent(taskId), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  if (!response.ok) throw new Error('HTTP ' + response.status);
}

/** Complete / snooze a task straight from the Windows toast buttons. */
async function handleToastAction(taskId, actionIndex, snooze) {
  if (!taskId) {
    logDebug('toast action ignored (no taskId)');
    return;
  }
  try {
    if (actionIndex === 0) {
      await patchTaskViaApi(taskId, { status: 'completed', progress: 100 });
      logDebug('toast action: completed ' + taskId);
    } else if (actionIndex === 1) {
      const when = snoozeDate(snooze);
      await patchTaskViaApi(taskId, { reminderDateTime: when });
      logDebug('toast action: snoozed ' + taskId + ' -> ' + when);
    } else {
      logDebug('toast action: unknown index ' + actionIndex);
    }
  } catch (err) {
    logDebug('toast action failed: ' + (err && err.message));
  }
}
  ipcMain.on('test-notify', () => {
  if (!nodeNotifier) {
    logDebug('test-notify skipped: node-notifier missing');
    return;
  }
  nodeNotifier.notify(
    {
      title: '测试通知',
      message: '点下面按钮，看是否能正确回调',
      appID: APP_USER_MODEL_ID,
      actions: ['完成', '推迟1小时'],
      wait: true,
      close: '关闭',
      silent: true,
    },
    (err, result) => {
      if (err) {
        logDebug('test-notify error: ' + (err.message || err));
        return;
      }
      logDebug('test-notify result: ' + JSON.stringify(result || {}));
    }
  );
  logDebug('test-notify sent');
});

  ipcMain.on('notify-reminder', (_ev, payload) => {
  try {
    const title = (payload && payload.title) || '任务提醒';
    const body = (payload && payload.body) || '';
    const taskId = (payload && payload.taskId) || '';
    const snooze = (payload && payload.snooze) || '1h';

    // SnoreToast reports button clicks back through a named pipe; Electron's own
    // toastXml buttons only activate the app, so prefer SnoreToast on Windows.
    if (nodeNotifier) {
      const snoozeLabel = SNOOZE_LABELS[snooze] || SNOOZE_LABELS['1h'];
      nodeNotifier.notify(
        {
          title,
          message: body,
          appID: APP_USER_MODEL_ID,
          actions: ['完成', '推迟' + snoozeLabel],
          wait: true,
          close: '关闭',
          silent: true,
        },
        (err, result) => {
          if (err) {
            logDebug('snoretoast error: ' + (err.message || err));
            return;
          }
          const activation = (result && (result.activationType || result.action)) || '';
          const button = (result && result.button) || '';
          logDebug('snoretoast result: ' + JSON.stringify(result || {}) + ' task=' + taskId);
          const picked = button || activation;
          if (picked === '完成') {
            void handleToastAction(taskId, 0, snooze);
          } else if (String(picked).indexOf('推迟') === 0) {
            void handleToastAction(taskId, 1, snooze);
          } else if (picked === 'activate' || picked === 'click') {
            void showMainWindow(false);
          }
        }
      );
      logDebug(
        'notify-reminder(snoretoast): ' + title + ' | ' + body + ' | task=' + taskId + ' snooze=' + snooze
      );
      return;
    }

    // Native toastXml first: its 完成 / 推迟 buttons are routed back through
    // Electron's COM activator, so `action` fires with the button index.
    let notification = null;
    let usedToastXml = false;
    try {
      notification = new Notification({
        toastXml: buildReminderToastXml(title, body, snooze),
        silent: true,
      });
      usedToastXml = true;
    } catch (xmlErr) {
      logDebug('toastXml failed: ' + (xmlErr && xmlErr.message));
    }
    if (!notification) {
      notification = new Notification({ title, body, silent: true });
    }

    notification.on('action', (details, legacyIndex) => {
      const index =
        details && typeof details.actionIndex === 'number' ? details.actionIndex : legacyIndex;
      logDebug('notify action fired: index=' + index + ' task=' + taskId);
      void handleToastAction(taskId, index, snooze);
    });
    notification.on('click', () => {
      void showMainWindow(false);
    });
    notification.on('failed', (_e, error) => {
      logDebug('notify-reminder failed event: ' + (error || ''));
    });
    // Electron stops delivering events once the JS wrapper is garbage collected.
    liveNotifications.add(notification);
    notification.on('close', () => {
      setTimeout(() => liveNotifications.delete(notification), 5000);
    });
    notification.show();
    setTimeout(() => liveNotifications.delete(notification), 30 * 60 * 1000);
    logDebug(
      'notify-reminder(' +
        (usedToastXml ? 'toastXml' : 'plain') +
        '): ' +
        title +
        ' | ' +
        body +
        ' | task=' +
        taskId +
        ' snooze=' +
        snooze
    );
  } catch (err) {
    logDebug('notify-reminder failed: ' + (err && err.message));
  }
});

app.on('second-instance', () => {
    logDebug('second-instance triggered');
    showMainWindow(false);
  });

  app.whenReady().then(async () => {
    try {
      fs.writeFileSync(LOG_FILE, `[${new Date().toISOString()}] whenReady pid=${process.pid}\n`, 'utf8');
    } catch {
      // ignore
    }
    Menu.setApplicationMenu(null);
    ensureNotificationShortcut();

    serverUrl = await ensureServer();

    ipcMain.on('sync-dark-mode', (_ev, isDark) => {
      if (mainWindow && !mainWindow.isDestroyed() && typeof mainWindow.setTitleBarOverlay === 'function') {
        try {
          mainWindow.setTitleBarOverlay(getTitleBarOverlayColors(Boolean(isDark)));
        } catch {
          // ignore on unsupported platforms
        }
      }
    });

    // Mini / compact window toggle (shrinks the app to a small list-only window).
    let preMiniBounds = null;
    ipcMain.on('toggle-mini-window', (_ev, mini) => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      try {
        if (mini) {
          if (!preMiniBounds) preMiniBounds = mainWindow.getBounds();
          const wa = screen.getPrimaryDisplay().workAreaSize;
          const w = 400;
          const h = 620;
          mainWindow.setMinimumSize(360, 480);
          mainWindow.setBounds({
            x: Math.max(0, wa.width - w - 24),
            y: Math.max(0, 80),
            width: w,
            height: h,
          });
        } else {
          const restore = preMiniBounds;
          mainWindow.setMinimumSize(920, 620);
          if (restore) mainWindow.setBounds(restore);
          preMiniBounds = null;
        }
      } catch (err) {
        logDebug(`toggle-mini-window error: ${err && err.message}`);
      }
    });

    await createMainWindow();
    try {
      createTray();
    } catch (err) {
      logDebug(`createTray error: ${err && err.stack ? err.stack : err}`);
    }

    try {
      globalShortcut.register('CommandOrControl+Alt+T', () => {
        showMainWindow(true);
      });
    } catch {
      // ignore shortcut registration failure
    }
  });

  app.on('activate', () => {
    showMainWindow(false);
  });

  app.on('before-quit', () => {
    isQuitting = true;
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
  });

  app.on('window-all-closed', () => {
    logDebug(`window-all-closed: isQuitting=${isQuitting}, hasTray=${Boolean(tray)}`);
    if (process.platform !== 'darwin' && (isQuitting || !tray)) {
      app.quit();
    }
  });
}
