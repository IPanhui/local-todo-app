import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const GLOBAL_CONFIG_DIR = path.join(os.homedir(), '.microsoft-todo-local');
export const STORAGE_CONFIG_FILE = path.join(GLOBAL_CONFIG_DIR, 'storage-config.json');

export const KNOWN_WORKSPACE_APP_ROOT =
  'C:\\Users\\Panhui\\OneDrive\\Desktop\\Ai\\Antigravity\\Microsoft todo\\local-todo-app';

export interface StorageConfigJson {
  todoDir: string;
  updatedAt?: string;
}

export interface ResolvedStoragePaths {
  todoDir: string;
  dbFile: string;
  attachmentsDir: string;
  isCustom: boolean;
  configFile: string;
}

/**
 * Ensures all Todo data & attachments always live inside a "Todo" folder.
 * If the user picks "D:\Work", resolves to "D:\Work\Todo".
 * If the user picks "D:\Work\Todo", keeps "D:\Work\Todo".
 */
export function resolveTodoFolder(rawPath: string): string {
  const trimmed = rawPath.trim().replace(/^["']|["']$/g, '');
  if (!trimmed) {
    throw new Error('路径不能为空');
  }
  const abs = path.resolve(trimmed);
  if (path.basename(abs).toLowerCase() === 'todo') {
    return abs;
  }
  return path.join(abs, 'Todo');
}

function copyDirContents(srcDir: string, destDir: string): number {
  if (!fs.existsSync(srcDir)) return 0;
  fs.mkdirSync(destDir, { recursive: true });
  let count = 0;
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
      count++;
    } else if (entry.isDirectory()) {
      count += copyDirContents(srcPath, destPath);
    }
  }
  return count;
}

export function readStorageConfig(): StorageConfigJson | null {
  if (!fs.existsSync(STORAGE_CONFIG_FILE)) return null;
  try {
    const raw = fs.readFileSync(STORAGE_CONFIG_FILE, 'utf8');
    const parsed = JSON.parse(raw) as StorageConfigJson;
    if (parsed && typeof parsed.todoDir === 'string' && parsed.todoDir.trim()) {
      return parsed;
    }
  } catch {
    // ignore malformed config
  }
  return null;
}

export function writeStorageConfig(todoDir: string): void {
  fs.mkdirSync(GLOBAL_CONFIG_DIR, { recursive: true });
  const payload: StorageConfigJson = {
    todoDir,
    updatedAt: new Date().toISOString(),
  };
  const tmp = `${STORAGE_CONFIG_FILE}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmp, STORAGE_CONFIG_FILE);
}

function isUsableRealDir(p?: string): p is string {
  if (!p) return false;
  if (p.toLowerCase().includes('.asar')) return false;
  try {
    return fs.existsSync(p) && fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

export function getActiveStoragePaths(appRootHint?: string): ResolvedStoragePaths {
  const appRoot = isUsableRealDir(appRootHint)
    ? appRootHint
    : isUsableRealDir(KNOWN_WORKSPACE_APP_ROOT)
    ? KNOWN_WORKSPACE_APP_ROOT
    : path.join(os.homedir(), 'Documents');

  const defaultTodoDir = path.join(appRoot, 'Todo');
  const saved = readStorageConfig();

  let todoDir = defaultTodoDir;
  let isCustom = false;

  if (process.env.TODO_DATA_DIR && process.env.TODO_DATA_DIR.trim()) {
    todoDir = resolveTodoFolder(process.env.TODO_DATA_DIR);
    isCustom = todoDir.toLowerCase() !== defaultTodoDir.toLowerCase();
  } else if (saved) {
    todoDir = resolveTodoFolder(saved.todoDir);
    isCustom = todoDir.toLowerCase() !== defaultTodoDir.toLowerCase();
  }

  const dbFile = path.join(todoDir, 'todo-db.json');
  const attachmentsDir = path.join(todoDir, 'attachments');

  fs.mkdirSync(todoDir, { recursive: true });
  fs.mkdirSync(attachmentsDir, { recursive: true });

  // Auto-migrate legacy "data/" folder into default "Todo/" folder once
  if (!isCustom && !fs.existsSync(dbFile)) {
    const legacyDir = path.join(appRoot, 'data');
    const legacyDb = path.join(legacyDir, 'todo-db.json');
    if (fs.existsSync(legacyDb)) {
      fs.copyFileSync(legacyDb, dbFile);
      copyDirContents(path.join(legacyDir, 'attachments'), attachmentsDir);
    }
  }

  return {
    todoDir,
    dbFile,
    attachmentsDir,
    isCustom,
    configFile: STORAGE_CONFIG_FILE,
  };
}

export function migrateOrSwitchStorageDir(params: {
  rawPath: string;
  currentPaths: ResolvedStoragePaths;
  mode?: 'migrate' | 'use-existing';
  appRootHint?: string;
}): {
  paths: ResolvedStoragePaths;
  targetHadDb: boolean;
  copiedAttachments: number;
} {
  const targetTodoDir = resolveTodoFolder(params.rawPath);
  const targetDb = path.join(targetTodoDir, 'todo-db.json');
  const targetAtt = path.join(targetTodoDir, 'attachments');
  const targetHadDb = fs.existsSync(targetDb);

  fs.mkdirSync(targetTodoDir, { recursive: true });
  fs.mkdirSync(targetAtt, { recursive: true });

  let copiedAttachments = 0;
  const sameDir =
    path.resolve(targetTodoDir).toLowerCase() ===
    path.resolve(params.currentPaths.todoDir).toLowerCase();

  if (!sameDir && params.mode !== 'use-existing') {
    if (fs.existsSync(params.currentPaths.dbFile)) {
      fs.copyFileSync(params.currentPaths.dbFile, targetDb);
    }
    copiedAttachments = copyDirContents(params.currentPaths.attachmentsDir, targetAtt);
  }

  writeStorageConfig(targetTodoDir);
  const nextPaths = getActiveStoragePaths(params.appRootHint);

  return {
    paths: nextPaths,
    targetHadDb,
    copiedAttachments,
  };
}
