import { execFile, execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { logAgent } from './agent-log.js';
import type {
  AgentChatMessage,
  AgentConfirmMode,
  AgentConversation,
  AgentEngineType,
  AgentProposedAction,
  AppSettings,
  CategoryColor,
  ChecklistItem,
  DetectedCliInfo,
  Importance,
  ListThemeId,
  RecurrencePattern,
  TaskAttachment,
  TodoDatabase,
  TodoTask,
} from '../src/types/todo.js';
import {
  completeTaskInDb,
  createListInDb,
  createTaskInDb,
  deleteTaskInDb,
  getSummary,
  getTodayStr,
  normalizeDateInput,
  queryTasks,
  resolveList,
  uid,
  updateTaskInDb,
} from './todo-store.js';
import { normalizeCliOrder, stripMarkdownToPlainText } from '../src/utils/text.js';

export interface AgentServerContext {
  getStoragePaths: () => { todoDir: string; dbFile: string; attachmentsDir: string };
  readCurrentDb: () => TodoDatabase;
  persistAndBroadcast: (db: TodoDatabase, sourceClientId?: string) => TodoDatabase;
  reconcileTrashAndAttachments: (prevDb: TodoDatabase, incoming: TodoDatabase) => TodoDatabase;
  deleteAttachmentsFromDisk: (attachments: TaskAttachment[]) => void;
  resolveSafePathInDir: (baseDir: string, relPath: string) => string | null;
  getTrashAttachmentsDir: () => string;
}

const HIGH_RISK_ACTION_TYPES = new Set([
  'delete_task',
  'permanently_delete_task',
  'empty_trash',
  'delete_list',
  'batch_delete_tasks',
]);

const TEXT_ATTACHMENT_EXTS = new Set([
  '.txt',
  '.md',
  '.markdown',
  '.csv',
  '.tsv',
  '.json',
  '.yaml',
  '.yml',
  '.xml',
  '.html',
  '.htm',
  '.log',
  '.ini',
  '.conf',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.py',
  '.sql',
  '.css',
  '.sh',
  '.bat',
  '.ps1',
]);

function quoteCmdArg(arg: string): string {
  if (arg === '') return '""';
  if (/[\s"&|<>^()!%]/.test(arg)) {
    return `"${arg.replace(/"/g, '\\"')}"`;
  }
  return arg;
}

function resolveWindowsSafeInvocation(
  executable: string,
  args: string[]
): { bin: string; args: string[]; verbatim: boolean } {
  const isBatch = process.platform === 'win32' && /\.(cmd|bat)$/i.test(executable);
  if (!isBatch) {
    return { bin: executable, args, verbatim: false };
  }

  // Fast-path Doubao CLI wrapper to its bundled node.exe + run.cjs (avoids cmd.exe quoting quirks & UTF-8 issues)
  if (/doubao\.cmd$/i.test(executable)) {
    const dir = path.dirname(executable);
    const nodeBin = path.join(dir, 'node.exe');
    const runCjs = path.join(dir, 'node_modules', '@bytedance', 'doubao-cli', 'scripts', 'run.cjs');
    if (fs.existsSync(nodeBin) && fs.existsSync(runCjs)) {
      return { bin: nodeBin, args: [runCjs, ...args], verbatim: false };
    }
  }

  const quotedCmd = [`"${executable}"`, ...args.map(quoteCmdArg)].join(' ');
  return {
    bin: process.env.ComSpec || 'cmd.exe',
    args: ['/d', '/s', '/c', `"${quotedCmd}"`],
    verbatim: true,
  };
}

/**
 * npm-style `*.cmd` shims fall back to bare `node` when `node.exe` is not next to them.
 * If the machine has no Node.js at all, every invocation dies with
 * "'node' 不是内部或外部命令". Mitigations:
 *   1. prepend any real `node.exe` we can find;
 *   2. otherwise expose a `node.cmd` shim that runs our own Electron binary with
 *      ELECTRON_RUN_AS_NODE=1 (which behaves exactly like Node).
 * The shim itself stays pure ASCII: the executable path travels through the
 * `TODO_CLI_NODE` environment variable, because cmd.exe reads .cmd files in the OEM
 * code page and would corrupt non-ASCII paths (e.g. "…\Microsoft To Do 本地版.exe").
 */
let nodeShimDir: string | null | undefined;

function ensureNodeShim(): string | null {
  if (nodeShimDir !== undefined) return nodeShimDir;
  try {
    const dir = path.join(os.tmpdir(), 'todo-node-shim');
    fs.mkdirSync(dir, { recursive: true });
    const shim = path.join(dir, 'node.cmd');
    const content = [
      '@echo off',
      'set ELECTRON_RUN_AS_NODE=1',
      'if "%TODO_CLI_NODE%"=="" exit /b 9009',
      '"%TODO_CLI_NODE%" %*',
      '',
    ].join('\r\n');
    let existing = '';
    try {
      existing = fs.readFileSync(shim, 'utf8');
    } catch {
      // missing
    }
    if (existing !== content) fs.writeFileSync(shim, content, 'utf8');
    nodeShimDir = dir;
  } catch {
    nodeShimDir = null;
  }
  return nodeShimDir;
}

function collectNodeDirs(roots: string[], maxDepth = 2): string[] {
  const found: string[] = [];
  const walk = (dir: string, depth: number) => {
    if (depth < 0 || found.length > 8) return;
    try {
      if (fs.existsSync(path.join(dir, 'node.exe'))) {
        found.push(dir);
        return;
      }
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        if (/^(node_modules|\.git|Cache|CachedData|logs?)$/i.test(entry.name)) continue;
        walk(path.join(dir, entry.name), depth - 1);
      }
    } catch {
      // ignore unreadable dirs
    }
  };
  for (const root of roots) {
    if (root) walk(root, maxDepth);
  }
  return found;
}

function buildCliEnv(executable: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  const exeDir = path.dirname(executable);
  const localAppData = process.env.LOCALAPPDATA || '';
  const appData = process.env.APPDATA || '';
  const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
  const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';

  const quickDirs = [
    exeDir,
    path.join(exeDir, 'bin'),
    path.join(exeDir, 'node'),
    localAppData ? path.join(localAppData, 'WorkBuddyCLI') : '',
    localAppData ? path.join(localAppData, 'Programs', 'WorkBuddyCLI') : '',
    appData ? path.join(appData, 'npm') : '',
    path.join(programFiles, 'nodejs'),
    path.join(programFilesX86, 'nodejs'),
    localAppData ? path.join(localAppData, 'Programs', 'nodejs') : '',
    localAppData ? path.join(localAppData, 'Volta') : '',
  ].filter(Boolean) as string[];

  let nodeDirs: string[] = [];
  for (const dir of quickDirs) {
    try {
      if (fs.existsSync(path.join(dir, 'node.exe'))) nodeDirs.push(dir);
    } catch {
      // ignore
    }
  }
  if (nodeDirs.length === 0) {
    // Deeper scan: some installers bundle node inside the CLI folder.
    nodeDirs = collectNodeDirs(
      [exeDir, localAppData ? path.join(localAppData, 'WorkBuddyCLI') : ''].filter(Boolean),
      2
    );
  }

  const pathParts: string[] = [];
  if (nodeDirs.length > 0) {
    pathParts.push(...Array.from(new Set(nodeDirs)));
    logAgent('info', 'cli env: using node dirs', { executable, nodeDirs: Array.from(new Set(nodeDirs)) });
  } else {
    const shim = ensureNodeShim();
    if (shim) {
      pathParts.push(shim);
      // Path travels via env (Unicode-safe); the .cmd itself stays ASCII-only.
      env.TODO_CLI_NODE = process.execPath;
      logAgent('warn', 'cli env: node.exe not found, using electron-as-node shim', {
        executable,
        shim,
        nodeExe: process.execPath,
      });
    }
  }
  if (pathParts.length > 0) {
    env.PATH = `${pathParts.join(path.delimiter)}${path.delimiter}${env.PATH || ''}`;
  }
  return env;
}

/** Turn cmd's "'node' is not recognized" into an actionable hint. */
function cliFailureHint(stderr: string): string {
  if (/不是内部或外部命令|is not recognized|command not found/i.test(stderr)) {
    return '\n提示：这个 CLI 依赖 Node.js，但系统里找不到 node.exe。请安装 Node.js（https://nodejs.org）或在「设置 → AI 助手」里把 CLI 路径指向完整可执行文件。';
  }
  return '';
}

function execFileAsync(
  file: string,
  args: string[],
  timeoutMs = 2500
): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const inv = resolveWindowsSafeInvocation(file, args);
    execFile(
      inv.bin,
      inv.args,
      {
        timeout: timeoutMs,
        windowsHide: true,
        windowsVerbatimArguments: inv.verbatim,
        env: buildCliEnv(file),
      },
      (err, stdout, stderr) => {
        resolve({
          ok: !err,
          stdout: String(stdout || '').trim(),
          stderr: String(stderr || '').trim(),
        });
      }
    );
  });
}

const CODEBUDDY_MODELS = [
  'hy4flash-free',
  'hy4std',
  'deepseek-v4.1-flash',
  'glm-5.4',
  'kimi-k3.1-pro',
  'deepseek-v4-pro',
  'minimax-m3.1-flash',
];

function readWindowsRegistryPathSync(): string[] {
  if (process.platform !== 'win32') return [];
  const paths: string[] = [];
  const keys = [
    ['HKCU\\Environment', 'Path'],
    ['HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment', 'Path'],
  ];
  for (const [key, val] of keys) {
    try {
      const out = execFileSync('reg', ['query', key, '/v', val], {
        timeout: 1200,
        windowsHide: true,
        encoding: 'utf8',
      });
      const match = out.match(/Path\s+REG_(?:EXPAND_)?SZ\s+(.+)/i);
      if (match?.[1]) {
        for (const seg of match[1].trim().split(';')) {
          const clean = seg.trim().replace(/%([^%]+)%/g, (_, envName) => process.env[envName] || '');
          if (clean) paths.push(clean);
        }
      }
    } catch {
      // ignore missing key
    }
  }
  return paths;
}

function getAllCliSearchDirs(): string[] {
  const home = os.homedir();
  const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
  const programData = process.env.ProgramData || 'C:\\ProgramData';

  const seen = new Set<string>();
  const dirs: string[] = [];
  const addDir = (d?: string | null) => {
    if (!d) return;
    const norm = path.normalize(d);
    const key = norm.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      dirs.push(norm);
    }
  };

  for (const seg of (process.env.PATH || '').split(path.delimiter)) addDir(seg);
  for (const seg of readWindowsRegistryPathSync()) addDir(seg);

  [
    path.join(appData, 'npm'),
    path.join(localAppData, 'pnpm'),
    path.join(home, '.bun', 'bin'),
    path.join(home, '.local', 'bin'),
    path.join(home, 'scoop', 'shims'),
    path.join(programData, 'chocolatey', 'bin'),
    path.join(home, '.cargo', 'bin'),
    path.join(home, '.volta', 'bin'),
    path.join(localAppData, 'Programs', 'Ollama'),
    path.join(localAppData, 'OfficeCLI'),
    path.join(home, '.gemini', 'antigravity', 'bin'),
    path.join(localAppData, 'Microsoft', 'WindowsApps'),
  ].forEach(addDir);

  // Also include Python Scripts & nvm versions if present
  try {
    const pyRoot = path.join(localAppData, 'Programs', 'Python');
    if (fs.existsSync(pyRoot)) {
      for (const entry of fs.readdirSync(pyRoot, { withFileTypes: true })) {
        if (entry.isDirectory()) addDir(path.join(pyRoot, entry.name, 'Scripts'));
      }
    }
  } catch {
    // ignore
  }
  try {
    const nvmRoot = path.join(home, '.nvm', 'versions', 'node');
    if (fs.existsSync(nvmRoot)) {
      for (const entry of fs.readdirSync(nvmRoot, { withFileTypes: true })) {
        if (entry.isDirectory()) addDir(path.join(nvmRoot, entry.name, 'bin'));
      }
    }
  } catch {
    // ignore
  }

  return dirs;
}

function findInSearchDirs(names: string[], searchDirs: string[]): string | null {
  for (const dir of searchDirs) {
    for (const name of names) {
      const candidate = path.join(dir, name);
      try {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return candidate;
        }
      } catch {
        // ignore inaccessible entry
      }
    }
  }
  return null;
}

function firstExistingFile(candidates: Array<string | null | undefined>): string | null {
  for (const c of candidates) {
    if (!c) continue;
    try {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) {
        return c;
      }
    } catch {
      // ignore
    }
  }
  return null;
}

async function fetchOllamaTags(baseUrl = 'http://127.0.0.1:11434'): Promise<string[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/api/tags`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = (await res.json()) as { models?: Array<{ name?: string; model?: string }> };
    return (data.models || [])
      .map((m) => m.name || m.model || '')
      .filter(Boolean);
  } catch {
    return [];
  }
}

function readCodexLocalModels(home: string): { defaultModel?: string; models: string[] } {
  const models: string[] = [];
  const seen = new Set<string>();
  const addModel = (m?: string | null) => {
    const clean = (m || '').trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      models.push(clean);
    }
  };

  let defaultModel: string | undefined;
  let catalogPath = path.join(home, '.codex', 'models.json');

  try {
    const cfgPath = path.join(home, '.codex', 'config.toml');
    if (fs.existsSync(cfgPath)) {
      const text = fs.readFileSync(cfgPath, 'utf8');
      const modelMatch = text.match(/^\s*model\s*=\s*["']([^"']+)["']/m);
      if (modelMatch?.[1]) {
        defaultModel = modelMatch[1].trim();
        addModel(defaultModel);
      }
      const catalogMatch = text.match(/^\s*model_catalog_json\s*=\s*["']([^"']+)["']/m);
      if (catalogMatch?.[1]) {
        catalogPath = catalogMatch[1].trim();
      }
    }
  } catch {
    // ignore config parse failure
  }

  try {
    if (fs.existsSync(catalogPath)) {
      const raw = JSON.parse(fs.readFileSync(catalogPath, 'utf8')) as {
        models?: Array<{ slug?: string; id?: string }>;
      };
      for (const m of raw.models || []) {
        addModel(m.slug || m.id);
      }
    }
  } catch {
    // ignore catalog parse failure
  }

  return { defaultModel, models };
}

export async function scanLocalAgentClis(cliOrder?: readonly string[]): Promise<DetectedCliInfo[]> {
  const home = os.homedir();
  const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const searchDirs = getAllCliSearchDirs();

  const probeTasks: Array<Promise<DetectedCliInfo | null>> = [];

  // 1. OpenAI Codex CLI
  probeTasks.push(
    (async () => {
      const codexExe = firstExistingFile([
        findInSearchDirs(['codex.exe', 'codex.cmd', 'codex'], searchDirs),
        path.join(home, '.codex', '.sandbox-bin', 'codex.exe'),
        path.join(home, '.codex', 'plugins', '.plugin-appserver', 'codex.exe'),
      ]);
      if (!codexExe) return null;
      const [verRes, loginRes] = await Promise.all([
        execFileAsync(codexExe, ['--version'], 2000),
        execFileAsync(codexExe, ['login', 'status'], 2500),
      ]);
      const loginOut = `${loginRes.stdout} ${loginRes.stderr}`;
      const isLoggedIn = /logged in/i.test(loginOut);
      const codexCatalog = readCodexLocalModels(home);
      return {
        id: 'codex',
        name: 'Codex CLI',
        engineType: 'codex' as AgentEngineType,
        executable: codexExe,
        version: verRes.stdout || undefined,
        available: true,
        supportsNativeTools: false,
        category: 'chat-agent' as const,
        models: codexCatalog.models.length > 0 ? codexCatalog.models : undefined,
        detail: `${
          isLoggedIn ? '已登录验证' : '已安装，请确认 codex login 状态'
        }${
          codexCatalog.models.length > 0
            ? ` · 支持 ${codexCatalog.models.length} 个模型`
            : ''
        }`,
      };
    })()
  );

  // 2. Claude Code CLI
  probeTasks.push(
    (async () => {
      const claudeExe = firstExistingFile([
        findInSearchDirs(['claude.exe', 'claude.cmd', 'claude'], searchDirs),
        path.join(home, '.claude', 'local', 'claude.exe'),
      ]);
      if (!claudeExe) return null;
      const verRes = await execFileAsync(claudeExe, ['--version'], 2000);
      return {
        id: 'claude',
        name: 'Claude Code CLI',
        engineType: 'claude' as AgentEngineType,
        executable: claudeExe,
        version: verRes.stdout || undefined,
        available: true,
        supportsNativeTools: false,
        category: 'chat-agent' as const,
        detail: '已安装，通过 claude -p 非交互模式调用',
      };
    })()
  );

  // 3. Antigravity CLI (agy)
  probeTasks.push(
    (async () => {
      const agyCliExe = firstExistingFile([
        findInSearchDirs(['agy.exe', 'agy.cmd', 'agy', 'antigravity.cmd', 'antigravity'], searchDirs),
        path.join(home, '.gemini', 'antigravity', 'bin', 'agy.exe'),
        path.join(home, '.gemini', 'antigravity', 'bin', 'agy.cmd'),
        path.join(localAppData, 'Programs', 'antigravity', 'bin', 'agy.cmd'),
        path.join(localAppData, 'Programs', 'antigravity', 'bin', 'agy.exe'),
      ]);
      if (agyCliExe) {
        const verRes = await execFileAsync(agyCliExe, ['--version'], 2000);
        return {
          id: 'antigravity',
          name: 'Antigravity CLI',
          engineType: 'antigravity' as AgentEngineType,
          executable: agyCliExe,
          version: verRes.ok && verRes.stdout ? verRes.stdout.split(/\r?\n/)[0] : undefined,
          available: true,
          supportsNativeTools: false,
          category: 'chat-agent' as const,
          detail: '已检测到 Antigravity CLI（agy）',
        };
      }
      const agyClientExe = firstExistingFile([
        path.join(home, '.gemini', 'antigravity', 'bin', 'agentapi.bat'),
        path.join(localAppData, 'Programs', 'antigravity', 'Antigravity.exe'),
        path.join(localAppData, 'Programs', 'Antigravity', 'Antigravity.exe'),
      ]);
      if (!agyClientExe) return null;
      return {
        id: 'antigravity',
        name: 'Antigravity CLI',
        engineType: 'antigravity' as AgentEngineType,
        executable: agyClientExe,
        available: false,
        supportsNativeTools: false,
        category: 'chat-agent' as const,
        detail: '已安装 Antigravity 客户端，暂未检测到独立 agy 无头 CLI（或请手动填写 agy 路径）',
      };
    })()
  );

  // 4. Tencent CodeBuddy CLI
  probeTasks.push(
    (async () => {
      const cbExe = firstExistingFile([
        findInSearchDirs(['codebuddy.cmd', 'codebuddy.exe', 'codebuddy', 'cbc.cmd', 'cbc'], searchDirs),
      ]);
      if (!cbExe) return null;
      const verRes = await execFileAsync(cbExe, ['--version'], 2500);
      return {
        id: 'codebuddy',
        name: 'CodeBuddy CLI',
        engineType: 'codebuddy' as AgentEngineType,
        executable: cbExe,
        version: verRes.stdout || undefined,
        available: true,
        supportsNativeTools: false,
        category: 'chat-agent' as const,
        models: CODEBUDDY_MODELS,
        detail: `已就绪（通过 -p 模式调用，支持 ${CODEBUDDY_MODELS.length} 个模型）`,
      };
    })()
  );

  // 5. DeepSeek Harness CLI (dsh)
  probeTasks.push(
    (async () => {
      const dshExe = firstExistingFile([
        findInSearchDirs(['dsh.cmd', 'dsh.exe', 'dsh'], searchDirs),
        path.join(
          localAppData,
          'Programs',
          'DeepSeek Harness',
          'resources',
          'runtime',
          'cli',
          'bin',
          'dsh.cmd'
        ),
      ]);
      if (!dshExe) return null;
      const verRes = await execFileAsync(dshExe, ['--version'], 2500);
      return {
        id: 'dsh',
        name: 'DeepSeek Harness CLI',
        engineType: 'dsh' as AgentEngineType,
        executable: dshExe,
        version: verRes.stdout || undefined,
        available: true,
        supportsNativeTools: false,
        category: 'chat-agent' as const,
        detail: '已就绪（通过 dsh --profile headless 非交互模式调用）',
      };
    })()
  );

  const resolved = (await Promise.all(probeTasks)).filter(
    (item): item is DetectedCliInfo => item !== null
  );
  const order = normalizeCliOrder(cliOrder);
  resolved.sort((a, b) => {
    const ia = order.indexOf(a.engineType);
    const ib = order.indexOf(b.engineType);
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
  });
  return resolved;
}

// --- History persistence ---
function getHistoryFilePath(todoDir: string): string {
  return path.join(todoDir, 'agent-history.json');
}

export function loadAgentHistory(todoDir: string): AgentConversation[] {
  const file = getHistoryFilePath(todoDir);
  if (!fs.existsSync(file)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(parsed) ? (parsed as AgentConversation[]) : [];
  } catch {
    return [];
  }
}

export function saveAgentHistory(todoDir: string, conversations: AgentConversation[]): void {
  const file = getHistoryFilePath(todoDir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const trimmed = conversations.slice(0, 50).map((c) => ({
    ...c,
    messages: c.messages.slice(-100),
  }));
  const tmpFile = `${file}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpFile, JSON.stringify(trimmed, null, 2), 'utf8');
  fs.renameSync(tmpFile, file);
}

// --- Attachment reading ---
function extractDocxOrPdfWithPython(absPath: string): Promise<string | null> {
  const pyCode = [
    'import sys, os',
    'p = sys.argv[1]',
    'ext = os.path.splitext(p)[1].lower()',
    'out = ""',
    'if ext == ".docx":',
    '    import zipfile, xml.etree.ElementTree as ET',
    '    with zipfile.ZipFile(p) as z:',
    '        xml = z.read("word/document.xml")',
    '    root = ET.fromstring(xml)',
    '    ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}',
    '    paras = []',
    '    for para in root.findall(".//w:p", ns):',
    '        texts = [t.text for t in para.findall(".//w:t", ns) if t.text]',
    '        if texts: paras.append("".join(texts))',
    '    out = "\\n".join(paras)',
    'elif ext == ".pdf":',
    '    try:',
    '        import fitz',
    '        doc = fitz.open(p)',
    '        out = "\\n".join(page.get_text() for page in doc[:15])',
    '    except Exception:',
    '        from markitdown import MarkItDown',
    '        out = MarkItDown().convert(p).text_content',
    'else:',
    '    from markitdown import MarkItDown',
    '    out = MarkItDown().convert(p).text_content',
    'print(out[:8000])',
  ].join('\n');

  return new Promise((resolve) => {
    const pyBin = process.platform === 'win32' ? 'python' : 'python3';
    execFile(
      pyBin,
      ['-c', pyCode, absPath],
      { timeout: 5000, windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } },
      (err, stdout) => {
        if (err) {
          resolve(null);
          return;
        }
        const text = String(stdout || '').trim();
        resolve(text || null);
      }
    );
  });
}

const IMAGE_ATTACHMENT_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp']);

function resolveAttachmentAbsPath(ctx: AgentServerContext, att: TaskAttachment): string | null {
  if (!att.storedName) return null;
  const paths = ctx.getStoragePaths();
  const roots = [paths.attachmentsDir, ctx.getTrashAttachmentsDir()];
  for (const root of roots) {
    const resolved = ctx.resolveSafePathInDir(root, att.storedName);
    if (resolved && fs.existsSync(resolved)) {
      return resolved;
    }
  }
  return null;
}

export async function readTaskAttachmentText(
  ctx: AgentServerContext,
  att: TaskAttachment
): Promise<string> {
  const absTarget = resolveAttachmentAbsPath(ctx, att);
  if (!absTarget) {
    return `[找不到本地文件：${att.name}]`;
  }

  const ext = path.extname(att.name || att.storedName).toLowerCase();
  if (TEXT_ATTACHMENT_EXTS.has(ext) || att.mimeType.startsWith('text/')) {
    try {
      const stat = fs.statSync(absTarget);
      if (stat.size > 512 * 1024) {
        const fd = fs.openSync(absTarget, 'r');
        const buf = Buffer.alloc(16384);
        const bytesRead = fs.readSync(fd, buf, 0, 16384, 0);
        fs.closeSync(fd);
        return buf.subarray(0, bytesRead).toString('utf8') + '\n...[文件较大，仅截取前 16KB]';
      }
      return fs.readFileSync(absTarget, 'utf8').slice(0, 16000);
    } catch (err) {
      return `[读取文本附件失败：${(err as Error).message}]`;
    }
  }

  if (['.pdf', '.docx', '.xlsx', '.pptx'].includes(ext)) {
    const extracted = await extractDocxOrPdfWithPython(absTarget);
    if (extracted) return extracted;
    return `[无法提取文档文本（${ext}），可能是扫描件或缺少解析库]`;
  }

  return `[非纯文本附件：${att.name}（${att.mimeType || ext || '未知格式'}，${att.size} 字节）]`;
}

interface ChatAttachmentsContext {
  textSection: string;
  imagePaths: string[];
  imageBase64s: string[];
  imageDataUrls: string[];
}

async function buildChatAttachmentsContext(
  ctx: AgentServerContext,
  attachments: TaskAttachment[]
): Promise<ChatAttachmentsContext> {
  if (attachments.length === 0) {
    return { textSection: '', imagePaths: [], imageBase64s: [], imageDataUrls: [] };
  }

  const parts: string[] = [];
  const imagePaths: string[] = [];
  const imageBase64s: string[] = [];
  const imageDataUrls: string[] = [];

  for (const att of attachments.slice(0, 6)) {
    const ext = path.extname(att.name || att.storedName || '').toLowerCase();
    const isImage = IMAGE_ATTACHMENT_EXTS.has(ext) || att.mimeType?.startsWith('image/');
    const absPath = resolveAttachmentAbsPath(ctx, att);

    if (isImage) {
      if (absPath) {
        imagePaths.push(absPath);
        try {
          const stat = fs.statSync(absPath);
          if (stat.size <= 5 * 1024 * 1024) {
            const b64 = fs.readFileSync(absPath).toString('base64');
            const mime = att.mimeType && att.mimeType.startsWith('image/')
              ? att.mimeType
              : `image/${ext.replace('.', '') || 'png'}`;
            imageBase64s.push(b64);
            imageDataUrls.push(`data:${mime};base64,${b64}`);
          }
        } catch {
          // ignore read error
        }
      }
      parts.push(
        `- [图片附件] ${att.name}（${att.mimeType || ext || 'image'}，${att.size} 字节${absPath ? `，本地路径：${absPath}` : ''}）`
      );
      continue;
    }

    const extracted = await readTaskAttachmentText(ctx, att);
    parts.push(
      `--- 附件：${att.name} (${att.size} 字节) ---\n${extracted.slice(0, 6000)}`
    );
  }

  return {
    textSection: parts.length > 0 ? `【用户随本次消息上传的附件（共 ${attachments.length} 个）】\n${parts.join('\n\n')}` : '',
    imagePaths,
    imageBase64s,
    imageDataUrls,
  };
}

// --- Task resolution & Action execution ---
function resolveTaskFromDb(
  db: TodoDatabase,
  taskId?: unknown,
  taskTitle?: unknown
): TodoTask | null {
  if (typeof taskId === 'string' && taskId.trim()) {
    const byId = db.tasks.find((t) => t.id === taskId.trim());
    if (byId) return byId;
  }
  if (typeof taskTitle === 'string' && taskTitle.trim()) {
    const key = taskTitle.trim().toLowerCase();
    const exact = db.tasks.find((t) => t.title.trim().toLowerCase() === key);
    if (exact) return exact;
    const partial = db.tasks.find((t) => t.title.toLowerCase().includes(key));
    if (partial) return partial;
  }
  return null;
}

function isActionHighRisk(action: { type: string; params: Record<string, unknown> }): boolean {
  if (HIGH_RISK_ACTION_TYPES.has(action.type)) return true;
  if (action.type === 'batch_update_tasks') {
    const ids = Array.isArray(action.params.taskIds) ? action.params.taskIds : [];
    return ids.length >= 2;
  }
  return false;
}

function buildActionSummary(
  db: TodoDatabase,
  type: string,
  params: Record<string, unknown>
): string {
  const taskRef = resolveTaskFromDb(db, params.taskId, params.taskTitle);
  const targetLabel = taskRef ? `「${taskRef.title}」` : String(params.taskTitle || params.taskId || '目标任务');

  switch (type) {
    case 'create_task': {
      const attCount = Array.isArray(params.attachments) ? params.attachments.length : 0;
      return `创建任务「${String(params.title || '新任务')}」${
        params.dueDate ? `（截止 ${params.dueDate}）` : ''
      }${attCount > 0 ? `（含 ${attCount} 个附件）` : ''}`;
    }
    case 'update_task':
      return `更新任务${targetLabel}`;
    case 'complete_task':
      return `标记完成任务${targetLabel}`;
    case 'reopen_task':
      return `重新打开任务${targetLabel}`;
    case 'delete_task':
      return `删除任务${targetLabel}（移入回收站）`;
    case 'permanently_delete_task': {
      const trashed = (db.trash || []).find(
        (t) =>
          (typeof params.taskId === 'string' && t.id === params.taskId) ||
          (typeof params.taskTitle === 'string' &&
            t.title.toLowerCase().includes(params.taskTitle.toLowerCase()))
      );
      return `彻底删除任务「${trashed?.title || String(params.taskTitle || params.taskId || '')}」及对应附件`;
    }
    case 'restore_task':
      return `从回收站还原任务`;
    case 'empty_trash':
      return `彻底清空回收站（共 ${(db.trash || []).length} 项任务及附件）`;
    case 'add_step': {
      const steps = Array.isArray(params.steps) ? params.steps : [params.title];
      return `为${targetLabel}添加 ${steps.filter(Boolean).length} 个步骤`;
    }
    case 'toggle_step':
      return `切换${targetLabel}的步骤完成状态`;
    case 'delete_step':
      return `删除${targetLabel}中的步骤`;
    case 'create_list':
      return `新建清单「${String(params.displayName || params.name || '新清单')}」`;
    case 'delete_list': {
      const list = db.lists.find(
        (l) =>
          l.id === params.listId ||
          (typeof params.listName === 'string' &&
            l.displayName.toLowerCase() === params.listName.toLowerCase())
      );
      return `删除清单「${list?.displayName || String(params.listName || params.listId || '')}」及其任务`;
    }
    case 'move_task':
      return `移动任务${targetLabel}至清单「${String(params.listName || params.listId || '')}」`;
    case 'batch_update_tasks': {
      const ids = Array.isArray(params.taskIds) ? params.taskIds : [];
      const titles = ids
        .map((id) => db.tasks.find((t) => t.id === id)?.title)
        .filter(Boolean)
        .slice(0, 3);
      return `批量更新 ${ids.length} 项任务${titles.length ? `（${titles.join('、')}${ids.length > 3 ? '等' : ''}）` : ''}`;
    }
    case 'batch_delete_tasks': {
      const ids = Array.isArray(params.taskIds) ? params.taskIds : [];
      return `批量删除 ${ids.length} 项任务`;
    }
    default:
      return `${type}`;
  }
}

export function applySingleActionToDb(
  ctx: AgentServerContext,
  db: TodoDatabase,
  type: string,
  params: Record<string, unknown>
): { nextDb: TodoDatabase; resultText: string } {
  const prevDb = db;

  switch (type) {
    case 'create_task': {
      const { db: nextDb, task } = createTaskInDb(db, {
        title: String(params.title || '').trim(),
        listId: typeof params.listId === 'string' ? params.listId : undefined,
        listName: typeof params.listName === 'string' ? params.listName : undefined,
        dueDate: params.dueDate as string | null | undefined,
        myDay: typeof params.myDay === 'boolean' ? params.myDay : undefined,
        important: typeof params.important === 'boolean' ? params.important : undefined,
        importance: params.importance as Importance | undefined,
        reminderDateTime:
          typeof params.reminderDateTime === 'string' || params.reminderDateTime === null
            ? (params.reminderDateTime as string | null)
            : undefined,
        body: typeof params.body === 'string' ? params.body : undefined,
        steps: Array.isArray(params.steps) ? params.steps.map(String) : undefined,
        categories: Array.isArray(params.categories)
          ? (params.categories as CategoryColor[])
          : undefined,
        attachments: Array.isArray(params.attachments)
          ? (params.attachments as TaskAttachment[])
          : undefined,
      });
      return { nextDb, resultText: `已创建任务「${task.title}」(id: ${task.id})` };
    }

    case 'update_task': {
      const target = resolveTaskFromDb(db, params.taskId, params.taskTitle);
      if (!target) throw new Error('未找到目标任务');
      let bodyPatch = typeof params.body === 'string' ? params.body : undefined;
      if (typeof params.appendBody === 'string' && params.appendBody.trim()) {
        bodyPatch = target.body
          ? `${target.body}\n${params.appendBody.trim()}`
          : params.appendBody.trim();
      }
      const { db: nextDb, task } = updateTaskInDb(db, target.id, {
        title: typeof params.title === 'string' ? params.title : undefined,
        listId: typeof params.listId === 'string' ? params.listId : undefined,
        listName: typeof params.listName === 'string' ? params.listName : undefined,
        status:
          params.status === 'completed' || params.status === 'notStarted'
            ? params.status
            : undefined,
        importance: params.importance as Importance | undefined,
        important: typeof params.important === 'boolean' ? params.important : undefined,
        myDay: typeof params.myDay === 'boolean' ? params.myDay : undefined,
        dueDate: params.dueDate as string | null | undefined,
        reminderDateTime:
          params.reminderDateTime !== undefined
            ? (params.reminderDateTime as string | null)
            : undefined,
        recurrence:
          params.recurrence !== undefined
            ? (params.recurrence as RecurrencePattern | null)
            : undefined,
        categories: Array.isArray(params.categories)
          ? (params.categories as CategoryColor[])
          : undefined,
        body: bodyPatch,
      });
      return { nextDb, resultText: `已更新任务「${task.title}」` };
    }

    case 'complete_task': {
      const target = resolveTaskFromDb(db, params.taskId, params.taskTitle);
      if (!target) throw new Error('未找到目标任务');
      const { db: nextDb, task, nextOccurrence } = completeTaskInDb(db, target.id);
      return {
        nextDb,
        resultText: `已完成「${task.title}」${nextOccurrence ? '，并已生成下一周期任务' : ''}`,
      };
    }

    case 'reopen_task': {
      const target = resolveTaskFromDb(db, params.taskId, params.taskTitle);
      if (!target) throw new Error('未找到目标任务');
      const { db: nextDb, task } = updateTaskInDb(db, target.id, { status: 'notStarted' });
      return { nextDb, resultText: `已重新开启「${task.title}」` };
    }

    case 'delete_task': {
      const target = resolveTaskFromDb(db, params.taskId, params.taskTitle);
      if (!target) throw new Error('未找到目标任务');
      const { db: deletedDb, deleted } = deleteTaskInDb(db, target.id);
      const nextDb = ctx.reconcileTrashAndAttachments(prevDb, deletedDb);
      return { nextDb, resultText: `已将「${deleted.title}」移入回收站` };
    }

    case 'permanently_delete_task': {
      const trash = Array.isArray(db.trash) ? db.trash : [];
      const target = trash.find(
        (t) =>
          (typeof params.taskId === 'string' && t.id === params.taskId) ||
          (typeof params.taskTitle === 'string' &&
            t.title.toLowerCase().includes(params.taskTitle.toLowerCase()))
      );
      if (!target) throw new Error('回收站中未找到该任务');
      const nextDb = ctx.reconcileTrashAndAttachments(prevDb, {
        ...db,
        trash: trash.filter((t) => t.id !== target.id),
      });
      return { nextDb, resultText: `已彻底删除「${target.title}」及本地附件` };
    }

    case 'restore_task': {
      const trash = Array.isArray(db.trash) ? db.trash : [];
      const target = trash.find(
        (t) =>
          (typeof params.taskId === 'string' && t.id === params.taskId) ||
          (typeof params.taskTitle === 'string' &&
            t.title.toLowerCase().includes(params.taskTitle.toLowerCase()))
      );
      if (!target) throw new Error('回收站中未找到该任务');
      const { deletedAt: _d, originalListName: _o, ...restored } = target;
      const listExists = db.lists.some((l) => l.id === restored.listId);
      const defaultList = db.lists.find((l) => l.isDefault) || db.lists[0];
      const nextDb = ctx.reconcileTrashAndAttachments(prevDb, {
        ...db,
        tasks: [{ ...restored, listId: listExists ? restored.listId : defaultList.id }, ...db.tasks],
        trash: trash.filter((t) => t.id !== target.id),
      });
      return { nextDb, resultText: `已从回收站还原「${target.title}」` };
    }

    case 'empty_trash': {
      const count = (db.trash || []).length;
      const nextDb = ctx.reconcileTrashAndAttachments(prevDb, {
        ...db,
        trash: [],
      });
      return { nextDb, resultText: `已清空回收站（共 ${count} 项任务及对应附件）` };
    }

    case 'add_step': {
      const target = resolveTaskFromDb(db, params.taskId, params.taskTitle);
      if (!target) throw new Error('未找到目标任务');
      const rawSteps = Array.isArray(params.steps)
        ? params.steps.map(String)
        : [String(params.title || params.displayName || '')];
      const cleanSteps = rawSteps.map((s) => s.trim()).filter(Boolean);
      if (cleanSteps.length === 0) throw new Error('步骤内容不能为空');
      const nowIso = new Date().toISOString();
      const added: ChecklistItem[] = cleanSteps.map((displayName) => ({
        id: uid('step'),
        displayName,
        isChecked: false,
        createdDateTime: nowIso,
      }));
      const nextDb: TodoDatabase = {
        ...db,
        tasks: db.tasks.map((t) =>
          t.id === target.id ? { ...t, checklistItems: [...t.checklistItems, ...added] } : t
        ),
      };
      return {
        nextDb,
        resultText: `已为「${target.title}」添加 ${added.length} 个步骤`,
      };
    }

    case 'toggle_step': {
      const target = resolveTaskFromDb(db, params.taskId, params.taskTitle);
      if (!target) throw new Error('未找到目标任务');
      const step = target.checklistItems.find(
        (s) =>
          (typeof params.stepId === 'string' && s.id === params.stepId) ||
          (typeof params.stepTitle === 'string' &&
            s.displayName.toLowerCase().includes(params.stepTitle.toLowerCase()))
      );
      if (!step) throw new Error('未找到目标步骤');
      const nextChecked =
        typeof params.isChecked === 'boolean' ? params.isChecked : !step.isChecked;
      const nextDb: TodoDatabase = {
        ...db,
        tasks: db.tasks.map((t) =>
          t.id === target.id
            ? {
                ...t,
                checklistItems: t.checklistItems.map((s) =>
                  s.id === step.id ? { ...s, isChecked: nextChecked } : s
                ),
              }
            : t
        ),
      };
      return {
        nextDb,
        resultText: `已将步骤「${step.displayName}」设为${nextChecked ? '已完成' : '未完成'}`,
      };
    }

    case 'delete_step': {
      const target = resolveTaskFromDb(db, params.taskId, params.taskTitle);
      if (!target) throw new Error('未找到目标任务');
      const step = target.checklistItems.find(
        (s) =>
          (typeof params.stepId === 'string' && s.id === params.stepId) ||
          (typeof params.stepTitle === 'string' &&
            s.displayName.toLowerCase().includes(params.stepTitle.toLowerCase()))
      );
      if (!step) throw new Error('未找到目标步骤');
      const nextDb: TodoDatabase = {
        ...db,
        tasks: db.tasks.map((t) =>
          t.id === target.id
            ? { ...t, checklistItems: t.checklistItems.filter((s) => s.id !== step.id) }
            : t
        ),
      };
      return { nextDb, resultText: `已删除步骤「${step.displayName}」` };
    }

    case 'create_list': {
      const displayName = String(params.displayName || params.name || '').trim();
      const { db: nextDb, list } = createListInDb(db, {
        displayName,
        emoji: typeof params.emoji === 'string' ? params.emoji : undefined,
        themeId: typeof params.themeId === 'string' ? (params.themeId as ListThemeId) : undefined,
      });
      return { nextDb, resultText: `已创建清单「${list.displayName}」` };
    }

    case 'delete_list': {
      const targetList = db.lists.find(
        (l) =>
          l.id === params.listId ||
          (typeof params.listName === 'string' &&
            l.displayName.toLowerCase() === params.listName.toLowerCase())
      );
      if (!targetList) throw new Error('未找到目标清单');
      if (targetList.isDefault) throw new Error('默认「任务」清单不可删除');
      const removedAttachments = db.tasks
        .filter((t) => t.listId === targetList.id)
        .flatMap((t) => t.attachments || []);
      const nextDb: TodoDatabase = {
        ...db,
        lists: db.lists.filter((l) => l.id !== targetList.id),
        tasks: db.tasks.filter((t) => t.listId !== targetList.id),
      };
      const reconciled = ctx.reconcileTrashAndAttachments(prevDb, nextDb);
      if (removedAttachments.length > 0) {
        ctx.deleteAttachmentsFromDisk(removedAttachments);
      }
      return { nextDb: reconciled, resultText: `已删除清单「${targetList.displayName}」` };
    }

    case 'move_task': {
      const target = resolveTaskFromDb(db, params.taskId, params.taskTitle);
      if (!target) throw new Error('未找到目标任务');
      const destList = resolveList(
        db,
        typeof params.listId === 'string' ? params.listId : String(params.listName || '')
      );
      const { db: nextDb } = updateTaskInDb(db, target.id, { listId: destList.id });
      return { nextDb, resultText: `已将「${target.title}」移动到「${destList.displayName}」` };
    }

    case 'batch_update_tasks': {
      const ids = Array.isArray(params.taskIds) ? params.taskIds.map(String) : [];
      const patch = (params.patch && typeof params.patch === 'object'
        ? params.patch
        : params) as Record<string, unknown>;
      let curDb = db;
      let count = 0;
      for (const id of ids) {
        if (!curDb.tasks.some((t) => t.id === id)) continue;
        const { db: uDb } = updateTaskInDb(curDb, id, {
          dueDate: patch.dueDate as string | null | undefined,
          myDay: typeof patch.myDay === 'boolean' ? patch.myDay : undefined,
          important: typeof patch.important === 'boolean' ? patch.important : undefined,
          importance: patch.importance as Importance | undefined,
          listId: typeof patch.listId === 'string' ? patch.listId : undefined,
          listName: typeof patch.listName === 'string' ? patch.listName : undefined,
          status:
            patch.status === 'completed' || patch.status === 'notStarted'
              ? patch.status
              : undefined,
        });
        curDb = uDb;
        count += 1;
      }
      if (count === 0) throw new Error('没有匹配的可更新任务');
      return { nextDb: curDb, resultText: `已批量更新 ${count} 项任务` };
    }

    case 'batch_delete_tasks': {
      const ids = Array.isArray(params.taskIds) ? params.taskIds.map(String) : [];
      let curDb = db;
      let count = 0;
      for (const id of ids) {
        if (!curDb.tasks.some((t) => t.id === id)) continue;
        const { db: delDb } = deleteTaskInDb(curDb, id);
        curDb = delDb;
        count += 1;
      }
      if (count === 0) throw new Error('没有匹配的可删除任务');
      const reconciled = ctx.reconcileTrashAndAttachments(prevDb, curDb);
      return { nextDb: reconciled, resultText: `已将 ${count} 项任务移入回收站` };
    }

    default:
      throw new Error(`不支持的操作类型: ${type}`);
  }
}

function cloneAttachmentsForTask(attachments: TaskAttachment[]): TaskAttachment[] {
  return attachments.map((att) => ({
    ...att,
    id: uid('att'),
  }));
}

export function processProposedActions(
  ctx: AgentServerContext,
  rawActions: Array<{ type: string; params: Record<string, unknown> }>,
  confirmMode: AgentConfirmMode,
  defaultTaskAttachments?: TaskAttachment[]
): {
  actions: AgentProposedAction[];
  didMutateDb: boolean;
} {
  let currentDb = ctx.readCurrentDb();
  let didMutateDb = false;
  const output: AgentProposedAction[] = [];

  for (const item of rawActions) {
    if (!item || typeof item.type !== 'string') continue;
    const rawParams = item.params && typeof item.params === 'object' ? item.params : {};
    const params =
      item.type === 'create_task' &&
      defaultTaskAttachments &&
      defaultTaskAttachments.length > 0 &&
      !Array.isArray(rawParams.attachments)
        ? { ...rawParams, attachments: cloneAttachmentsForTask(defaultTaskAttachments) }
        : rawParams;
    const highRisk = isActionHighRisk({ type: item.type, params });
    const summary = buildActionSummary(currentDb, item.type, params);
    const shouldConfirm =
      confirmMode === 'always' || (confirmMode === 'high-risk' && highRisk);

    if (shouldConfirm) {
      output.push({
        id: uid('act'),
        type: item.type,
        summary,
        highRisk,
        params,
        status: 'pending',
      });
      continue;
    }

    try {
      const { nextDb, resultText } = applySingleActionToDb(ctx, currentDb, item.type, params);
      currentDb = nextDb;
      didMutateDb = true;
      output.push({
        id: uid('act'),
        type: item.type,
        summary,
        highRisk,
        params,
        status: 'executed',
        resultText,
      });
    } catch (err) {
      output.push({
        id: uid('act'),
        type: item.type,
        summary,
        highRisk,
        params,
        status: 'failed',
        resultText: (err as Error).message,
      });
    }
  }

  if (didMutateDb) {
    ctx.persistAndBroadcast(currentDb);
  }

  return { actions: output, didMutateDb };
}

// --- Engine context & System prompts ---
async function buildTodoContextSnapshot(
  ctx: AgentServerContext,
  db: TodoDatabase,
  focusedTaskId?: string | null,
  includeAttachmentText = true
): Promise<string> {
  const summary = getSummary(db);
  const today = getTodayStr();
  const listMap = new Map(db.lists.map((l) => [l.id, l.displayName]));

  const orderedTasks = [
    ...db.tasks.filter((t) => t.status !== 'completed'),
    ...db.tasks.filter((t) => t.status === 'completed'),
  ];
  const compactTasks = orderedTasks.slice(0, 80).map((t) => ({
    id: t.id,
    list: listMap.get(t.listId) || '任务',
    title: t.title,
    status: t.status,
    important: t.importance === 'high',
    myDay: t.myDayDate === today,
    dueDate: t.dueDate,
    reminderDateTime: t.reminderDateTime,
    categories: t.categories,
    steps: t.checklistItems.map((s) => ({
      id: s.id,
      title: s.displayName,
      done: s.isChecked,
    })),
    attachments: (t.attachments || []).map((a) => ({ id: a.id, name: a.name })),
    bodyPreview: t.body ? t.body.slice(0, 220) : '',
  }));

  let focusedSection = '';
  if (focusedTaskId) {
    const focused = db.tasks.find((t) => t.id === focusedTaskId);
    if (focused) {
      let attachmentTexts: Array<{ name: string; content: string }> = [];
      if (includeAttachmentText && focused.attachments?.length) {
        for (const att of focused.attachments.slice(0, 3)) {
          const text = await readTaskAttachmentText(ctx, att);
          attachmentTexts.push({ name: att.name, content: text.slice(0, 4000) });
        }
      }
      focusedSection = `\n【当前用户正在查看的焦点任务详情】\n${JSON.stringify(
        {
          id: focused.id,
          list: listMap.get(focused.listId) || '任务',
          title: focused.title,
          status: focused.status,
          importance: focused.importance,
          myDayDate: focused.myDayDate,
          dueDate: focused.dueDate,
          reminderDateTime: focused.reminderDateTime,
          recurrence: focused.recurrence,
          categories: focused.categories,
          body: focused.body,
          checklistItems: focused.checklistItems,
          attachments: focused.attachments.map((a) => ({ id: a.id, name: a.name, size: a.size })),
          attachmentContents: attachmentTexts,
        },
        null,
        2
      )}`;
    }
  }

  const trashPreview = (db.trash || []).slice(0, 15).map((t) => ({
    id: t.id,
    title: t.title,
    deletedAt: t.deletedAt,
    originalListName: t.originalListName,
  }));

  return [
    `当前日期：${today}（服务器时间：${new Date().toLocaleString('zh-CN')}）`,
    `统计概览：${JSON.stringify(summary.counts)}`,
    `清单列表：${JSON.stringify(summary.lists)}`,
    `活跃任务列表（共 ${db.tasks.length} 条，展示前 ${compactTasks.length} 条）：\n${JSON.stringify(compactTasks)}`,
    trashPreview.length > 0
      ? `回收站摘要（共 ${(db.trash || []).length} 条）：\n${JSON.stringify(trashPreview)}`
      : '回收站当前为空。',
    focusedSection,
  ]
    .filter(Boolean)
    .join('\n\n');
}

// --- Tool definitions for Ollama & OpenAI-compatible API ---
const OPENAI_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'summarize_overview',
      description: '获取今日统计概览（总数、我的一天、重要、已逾期、今日到期及清单数量）',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_tasks',
      description: '按条件查询本地待办任务列表',
      parameters: {
        type: 'object',
        properties: {
          listName: { type: 'string', description: '清单名称或ID' },
          status: { type: 'string', enum: ['notStarted', 'completed', 'all'] },
          myDay: { type: 'boolean' },
          overdue: { type: 'boolean' },
          dueDate: { type: 'string', description: 'YYYY-MM-DD / today / tomorrow' },
          q: { type: 'string', description: '搜索关键词' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_task_detail',
      description: '读取单条任务的完整备注、步骤与附件列表',
      parameters: {
        type: 'object',
        properties: {
          taskId: { type: 'string' },
          taskTitle: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_attachment_content',
      description: '读取指定任务的某个本地附件的文本内容（支持 txt/md/json/csv/docx/pdf 等）',
      parameters: {
        type: 'object',
        properties: {
          taskId: { type: 'string' },
          taskTitle: { type: 'string' },
          attachmentName: { type: 'string', description: '附件文件名（可模糊匹配）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_task',
      description: '创建新待办任务，可同时设置清单、截止日期、我的一天、重要性、备注和子步骤',
      parameters: {
        type: 'object',
        required: ['title'],
        properties: {
          title: { type: 'string' },
          listName: { type: 'string' },
          dueDate: { type: 'string', description: 'today / tomorrow / YYYY-MM-DD' },
          myDay: { type: 'boolean' },
          important: { type: 'boolean' },
          reminderDateTime: { type: 'string', description: 'YYYY-MM-DDTHH:mm' },
          body: { type: 'string' },
          steps: { type: 'array', items: { type: 'string' } },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_task',
      description: '更新任务标题、截止日期、我的一天、重要程度、提醒、备注或所属清单',
      parameters: {
        type: 'object',
        properties: {
          taskId: { type: 'string' },
          taskTitle: { type: 'string' },
          title: { type: 'string' },
          listName: { type: 'string' },
          dueDate: { type: 'string', nullable: true },
          myDay: { type: 'boolean' },
          important: { type: 'boolean' },
          reminderDateTime: { type: 'string', nullable: true },
          body: { type: 'string' },
          appendBody: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'complete_task',
      description: '将指定任务标记为已完成',
      parameters: {
        type: 'object',
        properties: { taskId: { type: 'string' }, taskTitle: { type: 'string' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_step',
      description: '为指定任务添加一个或多个子步骤',
      parameters: {
        type: 'object',
        required: ['steps'],
        properties: {
          taskId: { type: 'string' },
          taskTitle: { type: 'string' },
          steps: { type: 'array', items: { type: 'string' } },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'toggle_step',
      description: '切换任务中某个子步骤的完成状态',
      parameters: {
        type: 'object',
        properties: {
          taskId: { type: 'string' },
          taskTitle: { type: 'string' },
          stepId: { type: 'string' },
          stepTitle: { type: 'string' },
          isChecked: { type: 'boolean' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_list',
      description: '新建一个自定义清单',
      parameters: {
        type: 'object',
        required: ['displayName'],
        properties: {
          displayName: { type: 'string' },
          emoji: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'move_task',
      description: '移动任务到另一个清单',
      parameters: {
        type: 'object',
        required: ['listName'],
        properties: {
          taskId: { type: 'string' },
          taskTitle: { type: 'string' },
          listName: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'restore_task',
      description: '从回收站还原已删除的任务',
      parameters: {
        type: 'object',
        properties: { taskId: { type: 'string' }, taskTitle: { type: 'string' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_task',
      description: '删除任务（高危操作，会先请用户在确认卡片中确认）',
      parameters: {
        type: 'object',
        properties: { taskId: { type: 'string' }, taskTitle: { type: 'string' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'batch_update_tasks',
      description: '批量修改多个任务的截止日期、我的一天或清单（修改>=2条时高危，需用户确认）',
      parameters: {
        type: 'object',
        required: ['taskIds', 'patch'],
        properties: {
          taskIds: { type: 'array', items: { type: 'string' } },
          patch: {
            type: 'object',
            properties: {
              dueDate: { type: 'string', nullable: true },
              myDay: { type: 'boolean' },
              important: { type: 'boolean' },
              listName: { type: 'string' },
            },
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'empty_trash',
      description: '彻底清空回收站及其中附件（高危操作，需用户确认）',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_list',
      description: '删除指定清单及其中的全部任务（高危操作，需用户确认）',
      parameters: {
        type: 'object',
        properties: { listId: { type: 'string' }, listName: { type: 'string' } },
      },
    },
  },
];

async function runToolCallLoop(
  ctx: AgentServerContext,
  mode: 'ollama' | 'openai-api',
  settings: AppSettings,
  historyMessages: AgentChatMessage[],
  userText: string,
  focusedTaskId: string | null | undefined,
  includeAttachments: boolean,
  onProgress: (stage: string) => void,
  attachmentsCtx?: ChatAttachmentsContext,
  defaultTaskAttachments?: TaskAttachment[]
): Promise<{ reply: string; actions: AgentProposedAction[]; engineLabel: string }> {
  const db = ctx.readCurrentDb();
  const snapshot = await buildTodoContextSnapshot(ctx, db, focusedTaskId, includeAttachments);
  const confirmMode: AgentConfirmMode = settings.agentConfirmMode || 'high-risk';
  const modelName =
    settings.agentModel?.trim() ||
    (mode === 'ollama' ? 'qwen3.6:27b' : 'gpt-4o-mini');
  const baseUrl =
    settings.agentApiBaseUrl?.trim() ||
    (mode === 'ollama' ? 'http://127.0.0.1:11434' : 'https://api.openai.com/v1');

  const systemPrompt = [
    '你是内置在「Microsoft To Do 本地版」中的智能任务助手。请始终用清晰简洁的中文纯文本回答用户，禁止使用 Markdown 语法（不要输出 **加粗**、### 标题、反引号 `、代码块 ``` 等格式符，可直接用普通换行和“1. / • ”分条）。',
    '你可以调用工具查询任务、读取附件内容、创建/更新/完成/拆解步骤/移动任务，以及提出删除/清空/批量改期请求。',
    '规则：',
    '1. 创建或修改后，简明总结已完成的操作结果。',
    '2. 涉及删除任务、清空回收站、删除清单或批量改期多个任务时，直接调用对应工具即可，系统会自动在聊天区展示确认卡片供用户确认。',
    '3. 当用户要求「拆解步骤」「整理附件」「总结我的一天」时，优先结合真实任务数据与附件文本给出具体可执行方案。',
    '4. 如果用户本次或上一条消息上传了附件并要求据此创建任务，直接调用 create_task 即可，系统会自动将上传附件添加到新建任务的附件列表中。',
    settings.agentSystemPrompt?.trim() ? `\n用户自定义附加指令：\n${settings.agentSystemPrompt.trim()}` : '',
    `\n当前数据库实时上下文：\n${snapshot}`,
  ]
    .filter(Boolean)
    .join('\n');

  type ChatMsg = {
    role: 'system' | 'user' | 'assistant' | 'tool';
    content:
      | string
      | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }>;
    images?: string[];
    tool_calls?: Array<{
      id?: string;
      type?: string;
      function: { name: string; arguments: Record<string, unknown> | string };
    }>;
    tool_call_id?: string;
    name?: string;
  };

  const combinedUserText = attachmentsCtx?.textSection
    ? `${userText}\n\n${attachmentsCtx.textSection}`
    : userText;

  const userMessageEntry: ChatMsg =
    mode === 'ollama'
      ? {
          role: 'user',
          content: combinedUserText,
          ...(attachmentsCtx && attachmentsCtx.imageBase64s.length > 0
            ? { images: attachmentsCtx.imageBase64s }
            : {}),
        }
      : attachmentsCtx && attachmentsCtx.imageDataUrls.length > 0
      ? {
          role: 'user',
          content: [
            { type: 'text', text: combinedUserText },
            ...attachmentsCtx.imageDataUrls.map((url) => ({
              type: 'image_url' as const,
              image_url: { url },
            })),
          ],
        }
      : { role: 'user', content: combinedUserText };

  const messages: ChatMsg[] = [
    { role: 'system', content: systemPrompt },
    ...historyMessages.slice(-8).map((m) => ({
      role: m.role,
      content: m.content,
    })),
    userMessageEntry,
  ];

  const collectedActions: AgentProposedAction[] = [];

  for (let round = 0; round < 6; round++) {
    onProgress(
      round === 0
        ? `正在连接 ${mode === 'ollama' ? `Ollama (${modelName})` : modelName}…`
        : `正在综合工具结果生成回复（第 ${round + 1} 轮）…`
    );

    let assistantContent = '';
    let toolCalls: Array<{
      id?: string;
      function: { name: string; arguments: Record<string, unknown> };
    }> = [];

    if (mode === 'ollama') {
      const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: modelName,
          messages,
          tools: OPENAI_TOOLS,
          stream: false,
          think: false,
          options: { temperature: 0.2 },
        }),
      });
      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Ollama 调用失败 (${res.status}): ${errText.slice(0, 200)}`);
      }
      const data = (await res.json()) as {
        message?: {
          content?: string;
          tool_calls?: Array<{
            id?: string;
            function: { name: string; arguments: Record<string, unknown> | string };
          }>;
        };
      };
      assistantContent = data.message?.content || '';
      toolCalls = (data.message?.tool_calls || []).map((tc) => ({
        id: tc.id || uid('call'),
        function: {
          name: tc.function.name,
          arguments:
            typeof tc.function.arguments === 'string'
              ? JSON.parse(tc.function.arguments || '{}')
              : tc.function.arguments || {},
        },
      }));
    } else {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (settings.agentApiKey?.trim()) {
        headers.Authorization = `Bearer ${settings.agentApiKey.trim()}`;
      }
      const url = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: modelName,
          messages,
          tools: OPENAI_TOOLS,
          temperature: 0.2,
        }),
      });
      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`API 调用失败 (${res.status}): ${errText.slice(0, 200)}`);
      }
      const data = (await res.json()) as {
        choices?: Array<{
          message?: {
            content?: string | null;
            tool_calls?: Array<{
              id?: string;
              function: { name: string; arguments: string };
            }>;
          };
        }>;
      };
      const msg = data.choices?.[0]?.message;
      assistantContent = msg?.content || '';
      toolCalls = (msg?.tool_calls || []).map((tc) => ({
        id: tc.id || uid('call'),
        function: {
          name: tc.function.name,
          arguments: JSON.parse(tc.function.arguments || '{}'),
        },
      }));
    }

    if (toolCalls.length === 0) {
      return {
        reply: assistantContent.trim() || '已完成处理。',
        actions: collectedActions,
        engineLabel: mode === 'ollama' ? `Ollama · ${modelName}` : `API · ${modelName}`,
      };
    }

    messages.push({
      role: 'assistant',
      content: assistantContent,
      tool_calls: toolCalls.map((tc) => ({
        id: tc.id,
        type: 'function',
        function: {
          name: tc.function.name,
          arguments:
            mode === 'ollama' ? tc.function.arguments : JSON.stringify(tc.function.arguments),
        },
      })),
    });

    for (const tc of toolCalls) {
      const fnName = tc.function.name;
      const args = tc.function.arguments || {};
      onProgress(`正在执行：${fnName}…`);
      let toolResultStr = '';

      const liveDb = ctx.readCurrentDb();
      if (fnName === 'summarize_overview') {
        toolResultStr = JSON.stringify(getSummary(liveDb));
      } else if (fnName === 'query_tasks') {
        const listMatches = queryTasks(liveDb, {
          listName: typeof args.listName === 'string' ? args.listName : undefined,
          status: (args.status as 'notStarted' | 'completed' | 'all') || undefined,
          myDay: typeof args.myDay === 'boolean' ? args.myDay : undefined,
          overdue: typeof args.overdue === 'boolean' ? args.overdue : undefined,
          dueDate:
            typeof args.dueDate === 'string'
              ? normalizeDateInput(args.dueDate) || undefined
              : undefined,
          q: typeof args.q === 'string' ? args.q : undefined,
        });
        toolResultStr = JSON.stringify(
          listMatches.slice(0, 30).map((t) => ({
            id: t.id,
            title: t.title,
            status: t.status,
            dueDate: t.dueDate,
            important: t.importance === 'high',
            myDay: t.myDayDate === getTodayStr(),
            stepsCount: t.checklistItems.length,
            attachments: (t.attachments || []).map((a) => a.name),
          }))
        );
      } else if (fnName === 'get_task_detail') {
        const found = resolveTaskFromDb(liveDb, args.taskId, args.taskTitle);
        toolResultStr = found ? JSON.stringify(found) : JSON.stringify({ error: '未找到该任务' });
      } else if (fnName === 'read_attachment_content') {
        const found = resolveTaskFromDb(liveDb, args.taskId, args.taskTitle);
        if (!found) {
          toolResultStr = JSON.stringify({ error: '未找到目标任务' });
        } else {
          const attName = String(args.attachmentName || '').toLowerCase();
          const att =
            found.attachments.find((a) => a.name.toLowerCase().includes(attName)) ||
            found.attachments[0];
          if (!att) {
            toolResultStr = JSON.stringify({ error: '该任务没有附件' });
          } else {
            const content = await readTaskAttachmentText(ctx, att);
            toolResultStr = JSON.stringify({ attachmentName: att.name, content });
          }
        }
      } else {
        const { actions } = processProposedActions(
          ctx,
          [{ type: fnName, params: args }],
          confirmMode,
          defaultTaskAttachments
        );
        collectedActions.push(...actions);
        const act = actions[0];
        if (act?.status === 'pending') {
          toolResultStr = JSON.stringify({
            status: 'pending_confirmation',
            message: `已生成高危/敏感操作确认卡片（${act.summary}），等待用户在聊天框中点击确认后再执行。`,
          });
        } else {
          toolResultStr = JSON.stringify(act || { ok: true });
        }
      }

      messages.push({
        role: 'tool',
        tool_call_id: tc.id,
        name: fnName,
        content: toolResultStr,
      });
    }
  }

  return {
    reply: '已完成相关工具调用，请查看上方操作记录。',
    actions: collectedActions,
    engineLabel: mode === 'ollama' ? `Ollama · ${modelName}` : `API · ${modelName}`,
  };
}

// --- External CLI runner (Codex CLI / Claude / Gemini / Custom CLI) ---
function parseCliJsonOutput(rawText: string): {
  reply: string;
  actions: Array<{ type: string; params: Record<string, unknown> }>;
} {
  const trimmed = rawText.trim();
  const candidates: string[] = [];

  const fenced = trimmed.match(/```json\s*([\s\S]*?)```/i);
  if (fenced?.[1]) candidates.push(fenced[1].trim());
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) candidates.push(trimmed);
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const cand of candidates) {
    try {
      const parsed = JSON.parse(cand) as {
        reply?: string;
        actions?: Array<{ type?: string; params?: Record<string, unknown> }>;
      };
      if (typeof parsed.reply === 'string' || Array.isArray(parsed.actions)) {
        const actions = Array.isArray(parsed.actions)
          ? parsed.actions
              .filter((a) => a && typeof a.type === 'string')
              .map((a) => ({
                type: String(a.type),
                params: (a.params && typeof a.params === 'object' ? a.params : {}) as Record<
                  string,
                  unknown
                >,
              }))
          : [];
        return {
          reply: (parsed.reply || trimmed).trim(),
          actions,
        };
      }
    } catch {
      // try next candidate
    }
  }

  return { reply: trimmed || 'CLI 执行完成，但未返回文本结果。', actions: [] };
}

function buildCliPrompt(
  snapshot: string,
  historyMessages: AgentChatMessage[],
  userText: string,
  customSystemPrompt?: string,
  attachedTextSection?: string
): string {
  const historyBlock = historyMessages
    .slice(-6)
    .map((m) => `${m.role === 'user' ? '用户' : '助手'}: ${m.content}`)
    .join('\n');

  return [
    '你是「Microsoft To Do 本地版」内置的智能任务 Agent。',
    '请根据当前任务数据库上下文和用户消息，给出简洁清晰的中文纯文本回复，并在需要变更任务/清单/步骤时返回结构化 actions。',
    '重要格式要求：reply 字段必须为纯净纯文本，严禁包含任何 Markdown 符号（如 **、###、```、`、---、[链接](url) 等），可用常规换行、数字序号（1. 2.）或项目圆点（• ）排版。',
    '注意：请严格输出一个合法 JSON 对象（不要输出无关前后缀），格式如下：',
    '{',
    '  "reply": "给用户的中文纯文本回复说明（不要任何 Markdown 语法符号）",',
    '  "actions": [',
    '    { "type": "create_task", "params": { "title": "...", "dueDate": "today", "important": true, "myDay": true, "steps": ["步骤1"] } }',
    '  ]',
    '}',
    '',
    '可用 action type 与常用 params：',
    '- create_task: { title, listName?, dueDate?("today"|"tomorrow"|"YYYY-MM-DD"), myDay?, important?, reminderDateTime?, body?, steps?: string[] }',
    '- update_task: { taskId? or taskTitle, title?, listName?, dueDate?, myDay?, important?, reminderDateTime?, body?, appendBody? }',
    '- complete_task: { taskId? or taskTitle }',
    '- reopen_task: { taskId? or taskTitle }',
    '- add_step: { taskId? or taskTitle, steps: string[] }',
    '- toggle_step: { taskId? or taskTitle, stepId? or stepTitle, isChecked? }',
    '- create_list: { displayName, emoji? }',
    '- move_task: { taskId? or taskTitle, listName }',
    '- restore_task: { taskId? or taskTitle }',
    '- delete_task: { taskId? or taskTitle }  （高危，系统会自动弹窗/卡片确认）',
    '- batch_update_tasks: { taskIds: string[], patch: { dueDate?, myDay?, important?, listName? } } （修改>=2条高危，需确认）',
    '- empty_trash: {} （高危，需确认）',
    '- delete_list: { listName or listId } （高危，需确认）',
    '如果用户本次或最近上传了附件并要求据此创建任务，直接返回 create_task 即可，系统会自动把上传的附件添加到该新建任务中。',
    '如果只需要回答问题、总结任务或解读附件内容（无需修改数据），actions 设为 [] 即可。',
    customSystemPrompt?.trim() ? `\n用户自定义提示词：\n${customSystemPrompt.trim()}` : '',
    `\n【实时数据库与焦点任务上下文】\n${snapshot}`,
    historyBlock ? `\n【最近对话历史】\n${historyBlock}` : '',
    attachedTextSection ? `\n${attachedTextSection}` : '',
    `\n【用户当前指令】\n${userText}`,
  ]
    .filter(Boolean)
    .join('\n');
}

function runCodexCli(
  codexExe: string,
  prompt: string,
  model: string | undefined,
  cwd: string,
  onProgress: (stage: string) => void,
  imagePaths?: string[]
): Promise<string> {
  return new Promise((resolve, reject) => {
    const outFile = path.join(
      os.tmpdir(),
      `todo-codex-last-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.txt`
    );
    const args = [
      'exec',
      '--json',
      '--skip-git-repo-check',
      '--ephemeral',
      '-s',
      'read-only',
      '-C',
      cwd,
      '-o',
      outFile,
    ];
    if (model?.trim()) {
      args.push('-m', model.trim());
    }
    if (imagePaths && imagePaths.length > 0) {
      for (const imgPath of imagePaths) {
        args.push('-i', imgPath);
      }
    }
    args.push('-');

    const startedAt = Date.now();
    logAgent('info', 'Codex CLI start', {
      exe: codexExe,
      args,
      cwd,
      model: model || '',
      promptChars: prompt.length,
      promptHead: prompt.slice(0, 400),
    });
    const child = spawn(codexExe, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });

    let stdoutBuf = '';
    let stderrBuf = '';
    let lastAgentMsg = '';

    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // ignore
      }
      logAgent('error', 'Codex CLI timeout', { exe: codexExe, elapsedMs: Date.now() - startedAt });
      reject(new Error('Codex CLI 响应超时（90秒）'));
    }, 90000);

    child.stdout.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      stdoutBuf += text;
      for (const line of text.split(/\r?\n/)) {
        if (!line.trim()) continue;
        try {
          const ev = JSON.parse(line) as {
            type?: string;
            item?: { type?: string; text?: string };
          };
          if (ev.type === 'turn.started') {
            onProgress('Codex CLI 正在推理与分析任务…');
          } else if (ev.type === 'item.completed' && ev.item?.type === 'agent_message' && ev.item.text) {
            lastAgentMsg = ev.item.text;
          }
        } catch {
          // ignore non-json line
        }
      }
    });

    child.stderr.on('data', (chunk: Buffer) => {
      stderrBuf += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      logAgent('error', 'Codex CLI spawn error', { exe: codexExe, message: (err as Error).message });
      reject(err);
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      let fileMsg = '';
      try {
        if (fs.existsSync(outFile)) {
          fileMsg = fs.readFileSync(outFile, 'utf8').trim();
          fs.unlinkSync(outFile);
        }
      } catch {
        // ignore cleanup
      }
      const finalMsg = fileMsg || lastAgentMsg;
      logAgent(finalMsg ? 'info' : 'warn', 'Codex CLI close', {
        exe: codexExe,
        code,
        elapsedMs: Date.now() - startedAt,
        replyChars: finalMsg.length,
        stderrHead: stderrBuf.slice(0, 800),
        stdoutHead: finalMsg ? '' : stdoutBuf.slice(0, 400),
      });
      if (finalMsg) {
        resolve(finalMsg);
        return;
      }
      if (code !== 0) {
        reject(new Error(`Codex CLI 退出码 ${code}: ${(stderrBuf || stdoutBuf).slice(0, 300)}`));
        return;
      }
      resolve(stdoutBuf.trim());
    });

    child.stdin.write(prompt, 'utf8');
    child.stdin.end();
  });
}

function runGenericCli(
  executable: string,
  args: string[],
  prompt: string,
  cwd: string,
  timeoutMs = 90000
): Promise<string> {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now();
    const inv = resolveWindowsSafeInvocation(executable, args);
    logAgent('info', 'CLI start', {
      executable,
      bin: inv.bin,
      args: inv.args,
      cwd,
      timeoutMs,
      promptChars: prompt.length,
      promptHead: prompt.slice(0, 400),
    });
    const child = spawn(inv.bin, inv.args, {
      cwd,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      windowsVerbatimArguments: inv.verbatim,
      env: buildCliEnv(executable),
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // ignore
      }
      logAgent('error', 'CLI timeout', {
        executable,
        timeoutMs,
        elapsedMs: Date.now() - startedAt,
        stdoutChars: stdout.length,
        stderrHead: stderr.slice(0, 800),
      });
      reject(new Error(`外部 CLI 调用超时（${Math.round(timeoutMs / 1000)}秒）`));
    }, timeoutMs);

    child.stdout.on('data', (c: Buffer) => {
      stdout += c.toString('utf8');
    });
    child.stderr.on('data', (c: Buffer) => {
      stderr += c.toString('utf8');
    });
    child.stdin.on('error', (err) => {
      logAgent('warn', 'CLI stdin error', { executable, message: (err as Error).message });
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      logAgent('error', 'CLI spawn error', {
        executable,
        bin: inv.bin,
        args: inv.args,
        message: (err as Error).message,
      });
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      const elapsedMs = Date.now() - startedAt;
      if (stdout.trim()) {
        logAgent('info', 'CLI done', {
          executable,
          code,
          elapsedMs,
          stdoutChars: stdout.length,
          stderrHead: stderr.slice(0, 600),
        });
        resolve(stdout.trim());
        return;
      }
      logAgent('error', 'CLI failed (empty stdout)', {
        executable,
        code,
        elapsedMs,
        stdoutHead: stdout.slice(0, 400),
        stderrHead: stderr.slice(0, 1500),
        hint: cliFailureHint(stderr) || undefined,
      });
      reject(
        new Error(`CLI 退出码 ${code}: ${stderr.slice(0, 300)}${cliFailureHint(stderr)}`)
      );
    });
    child.stdin.write(prompt, 'utf8');
    child.stdin.end();
  });
}

// --- AI tag suggestions ---

const TAG_SUGGEST_TIMEOUT_MS = 26000;

// CLI detection is slow (~several seconds); reuse the result for tag suggestions.
let tagSuggestCliCache: { at: number; clis: DetectedCliInfo[] } | null = null;

// AI tag-suggestion results, keyed by task content (title + note preview).
// Entries are kept for a week so unchanged tasks are never re-computed.
const TAG_SUGGEST_CACHE_TTL = 7 * 24 * 60 * 60 * 1000;
const tagSuggestionCache = new Map<string, { at: number; tags: string[] }>();

function tagSuggestionKey(title: string, body: string): string {
  return `${(title || '').trim()}|${(body || '').trim().slice(0, 200)}`;
}

/** Distinct hashtags used across task titles. */
function collectTagNames(tasks: { title: string }[]): string[] {
  const re = /(#[\w\u4e00-\u9fa5_-]+)/g;
  const seen = new Map<string, string>();
  for (const task of tasks) {
    for (const match of task.title.matchAll(re)) {
      const tag = match[1];
      if (tag && tag.length > 1 && !seen.has(tag.toLowerCase())) seen.set(tag.toLowerCase(), tag);
    }
  }
  return Array.from(seen.values());
}

let tagPrefetchStarted = false;
let tagPrefetchLastDay = '';
let tagPrefetchAfterOpenScheduled = false;
const TAG_PREFETCH_BUDGET_MS = 30 * 60 * 1000;

/**
 * Background job: runs once a day at the time configured in settings
 * (`tagPrefetchTime`, default 08:00) and pre-computes tag suggestions for every
 * incomplete task. Tasks whose content already has a cached result are skipped.
 */
export function startTagSuggestionPrefetcher(ctx: AgentServerContext): void {
  if (tagPrefetchStarted) return;
  tagPrefetchStarted = true;

  const runSweep = async () => {
    const db = ctx.readCurrentDb();
    const tagNames = collectTagNames(db.tasks);
    if (tagNames.length === 0) return;

    const startedAt = Date.now();
    const pending = db.tasks
      .filter((t) => t.status !== 'completed')
      .sort((a, b) => (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31'));

    for (const task of pending) {
      if (Date.now() - startedAt > TAG_PREFETCH_BUDGET_MS) break;
      const key = tagSuggestionKey(task.title, task.body);
      if (tagSuggestionCache.has(key)) continue;
      try {
        await suggestTagsWithAi(ctx, {
          title: task.title,
          body: task.body,
          listName: db.lists.find((l) => l.id === task.listId)?.displayName || '',
          existingTags: tagNames,
          limit: 5,
        });
      } catch {
        // keep sweeping
      }
    }
  };

  const tick = async () => {
    try {
      const db = ctx.readCurrentDb();
      if (db.settings.aiEnabled === false) return;
      const mode = db.settings.tagPrefetchMode === 'afterOpen' ? 'afterOpen' : 'daily';
      if (mode === 'afterOpen') {
        if (tagPrefetchAfterOpenScheduled) return;
        tagPrefetchAfterOpenScheduled = true;
        const minutes = Math.max(0, Math.min(1440, Number(db.settings.tagPrefetchAfterOpenMinutes ?? 5)));
        setTimeout(() => {
          void runSweep();
        }, minutes * 60 * 1000).unref?.();
        return;
      }
      const target = (db.settings.tagPrefetchTime || '08:00').trim();
      if (!/^\d{1,2}:\d{2}$/.test(target)) return;
      const [th, tm] = target.split(':').map((n) => Number(n));
      const now = new Date();
      const day = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
      const nowMinutes = now.getHours() * 60 + now.getMinutes();
      const targetMinutes = th * 60 + tm;
      // Run at the configured time, or catch up once if the app starts later that day.
      if (nowMinutes < targetMinutes) return;
      if (tagPrefetchLastDay === day) return;
      tagPrefetchLastDay = day;
      await runSweep();
    } catch {
      // background job: ignore failures
    }
  };

  void tick();
  const interval = setInterval(() => {
    void tick();
  }, 30 * 1000);
  interval.unref?.();
}

function normalizeTagKey(value: string): string {
  return value
    .trim()
    .replace(/^[-*•\d.、\s]+/, '')
    .replace(/^#+/, '')
    .trim()
    .toLowerCase();
}

/** Keep only tags that already exist, in the order the model returned them. */
function parseSuggestedTags(text: string, existing: string[], limit: number): string[] {
  const known = new Map(existing.map((tag) => [normalizeTagKey(tag), tag]));
  const found: string[] = [];
  const pieces = text.split(/[\n\r,，、;；]+/);
  for (const piece of pieces) {
    const key = normalizeTagKey(piece);
    if (!key) continue;
    const hit = known.get(key);
    if (hit && !found.includes(hit)) found.push(hit);
    if (found.length >= limit) break;
  }
  return found;
}

export interface TagSuggestionRequest {
  title?: string;
  body?: string;
  listName?: string;
  existingTags?: string[];
  limit?: number;
  /** Tags the user already saw; the model should pick different ones ("换一批"). */
  exclude?: string[];
}

/**
 * Ask the configured AI engine to pick existing tags that fit a task.
 * Returns `{ available: false }` when AI is disabled/unavailable so callers can fall back to local matching.
 */
export async function suggestTagsWithAi(
  ctx: AgentServerContext,
  payload: TagSuggestionRequest
): Promise<{ available: boolean; engine?: string; tags: string[] }> {
  try {
    const paths = ctx.getStoragePaths();
    const db = ctx.readCurrentDb();
    const settings = db.settings;
    if (settings.aiEnabled === false) return { available: false, tags: [] };

    const existing = Array.from(
      new Set((payload.existingTags || []).map((t) => t.trim()).filter((t) => t.replace(/^#+/, '').length >= 1))
    );
    if (existing.length === 0) return { available: false, tags: [] };

    const title = (payload.title || '').trim();
    const body = (payload.body || '').trim();
    if (!title && !body) return { available: false, tags: [] };

    const cacheKey = tagSuggestionKey(title, body);
    const exclude = Array.isArray(payload.exclude)
      ? payload.exclude.filter((t) => typeof t === 'string' && t.trim())
      : [];
    if (exclude.length === 0) {
      const cached = tagSuggestionCache.get(cacheKey);
      if (cached && Date.now() - cached.at < TAG_SUGGEST_CACHE_TTL) {
        return { available: cached.tags.length > 0, tags: cached.tags };
      }
    }
    const limit = Math.min(Math.max(payload.limit ?? 5, 1), 8);

    const prompt = [
      '你是任务标签助手。请从「已有标签」中挑选与任务最相关的标签。',
      `已有标签：${existing.join('、')}`,
      `任务标题：${title}`,
      body ? `任务备注：${body.slice(0, 800)}` : '',
      payload.listName ? `所属列表：${payload.listName}` : '',
      exclude.length > 0 ? `不要选择这些已经给过的标签：${exclude.join('、')}` : '',
      `要求：只从「已有标签」中选择最多 ${limit} 个，每行输出一个标签（保持原样，带 #），不要输出解释、编号或其他任何内容。`,
    ]
      .filter(Boolean)
      .join('\n');

    const result = await runOneShotPrompt(ctx, prompt, settings, TAG_SUGGEST_TIMEOUT_MS);
    if (!result.available) return { available: false, tags: [] };

    const tags = parseSuggestedTags(result.text, existing, limit).filter(
      (tag) => !exclude.some((x) => x.toLowerCase() === tag.toLowerCase())
    );
    if (tags.length > 0) {
      tagSuggestionCache.set(cacheKey, { at: Date.now(), tags });
    }
    return { available: tags.length > 0, engine: result.engine, tags };
  } catch {
    return { available: false, tags: [] };
  }
}

/** Run a single prompt against the configured AI engine (API preferred when configured). */
async function runOneShotPrompt(
  ctx: AgentServerContext,
  prompt: string,
  settings: AppSettings,
  timeoutMs: number
): Promise<{ available: boolean; engine?: AgentEngineType; text: string }> {
  try {
    const paths = ctx.getStoragePaths();
    const order = normalizeCliOrder(settings.agentCliOrder);
    let clis: DetectedCliInfo[];
    if (tagSuggestCliCache && Date.now() - tagSuggestCliCache.at < 5 * 60 * 1000) {
      clis = tagSuggestCliCache.clis;
    } else {
      clis = await scanLocalAgentClis(order);
      tagSuggestCliCache = { at: Date.now(), clis };
    }
    let engine: AgentEngineType = settings.agentEngine || 'auto';
    if (engine === 'auto') {
      if (settings.agentApiBaseUrl?.trim()) engine = 'openai-api';
      else {
        const ready = order
          .map((eng) => clis.find((c) => c.engineType === eng && c.available))
          .find(Boolean);
        if (ready) engine = ready.engineType;
        else return { available: false, text: '' };
      }
    }

    let raw = '';
    if (engine === 'openai-api' || engine === 'ollama') {
      const baseUrl = (settings.agentApiBaseUrl?.trim() || 'https://api.openai.com/v1').replace(/\/+$/, '');
      const model = settings.agentModel?.trim() || (engine === 'ollama' ? 'qwen2.5' : 'gpt-4o-mini');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (settings.agentApiKey?.trim()) headers.Authorization = `Bearer ${settings.agentApiKey.trim()}`;
      const url = engine === 'ollama' ? `${baseUrl.replace(/\/v1$/, '')}/api/chat` : `${baseUrl}/chat/completions`;
      const res = await fetch(url, {
        method: 'POST',
        headers,
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify(
          engine === 'ollama'
            ? { model, messages: [{ role: 'user', content: prompt }], stream: false, options: { temperature: 0.2 } }
            : { model, messages: [{ role: 'user', content: prompt }], temperature: 0.2 }
        ),
      });
      if (!res.ok) return { available: false, text: '' };
      const data = (await res.json()) as any;
      raw = (engine === 'ollama' ? data?.message?.content : data?.choices?.[0]?.message?.content) || '';
    } else {
      const cliEntry = clis.find((c) => c.engineType === engine);
      const exe = settings.agentCliPath?.trim() || cliEntry?.executable;
      if (!exe) return { available: false, text: '' };
      const call = (async () => {
        if (engine === 'codex') return runCodexCli(exe, prompt, settings.agentModel, paths.todoDir, () => {});
        if (engine === 'codebuddy') {
          const args = ['-p', '--output-format', 'text', '--tools', '', '--no-session-persistence'];
          if (settings.agentModel?.trim()) args.push('--model', settings.agentModel.trim());
          return runGenericCli(exe, args, prompt, paths.todoDir, timeoutMs);
        }
        if (engine === 'claude') {
          const args = ['-p', '--output-format', 'text'];
          if (settings.agentModel?.trim()) args.push('--model', settings.agentModel.trim());
          return runGenericCli(exe, args, prompt, paths.todoDir, timeoutMs);
        }
        if (engine === 'dsh') return runGenericCli(exe, ['--profile', 'headless', '-'], prompt, paths.todoDir, timeoutMs);
        return runGenericCli(exe, [], prompt, paths.todoDir, timeoutMs);
      })();
      const timeout = new Promise<string>((resolve) =>
        setTimeout(() => resolve(''), timeoutMs + 2000)
      );
      raw = await Promise.race([call, timeout]);
    }
    return { available: Boolean(raw.trim()), engine, text: raw };
  } catch {
    return { available: false, text: '' };
  }
}

const POLISH_TIMEOUT_MS = 40000;

/** Polish a task title or note with the configured AI engine. */
export async function polishTextWithAi(
  ctx: AgentServerContext,
  payload: { text?: string; kind?: 'title' | 'note' }
): Promise<{ available: boolean; text: string }> {
  try {
    const db = ctx.readCurrentDb();
    const settings = db.settings;
    if (settings.aiEnabled === false) return { available: false, text: '' };
    const text = (payload.text || '').trim();
    if (!text) return { available: false, text: '' };
    const kind = payload.kind === 'note' ? 'note' : 'title';
    const prompt = [
      '你是中文任务文案润色助手。',
      kind === 'title'
        ? '请润色下面这条任务标题：更准确、简洁、可执行；保留原有的 #标签 原样，不要增删标签；只输出润色后的标题本身，不要解释、不要引号、不要 Markdown。'
        : '请润色下面这段任务备注：更清晰、通顺、有条理；保留所有数字、日期、人名、链接和 #标签；只输出润色后的正文，不要解释、不要 Markdown 代码块。',
      '----',
      text.slice(0, 2000),
    ].join('\n');
    const result = await runOneShotPrompt(ctx, prompt, settings, POLISH_TIMEOUT_MS);
    if (!result.available) return { available: false, text: '' };
    const cleaned = result.text
      .trim()
      .replace(/^```[a-zA-Z]*\s*/i, '')
      .replace(/```$/g, '')
      .trim();
    return { available: Boolean(cleaned), text: cleaned };
  } catch {
    return { available: false, text: '' };
  }
}


export async function decomposeTasksWithAi(
  ctx: AgentServerContext,
  payload: { text?: string }
): Promise<{
  available: boolean;
  tasks: { title: string; note: string; deps: number[] }[];
  error?: string;
}> {
  try {
    const db = ctx.readCurrentDb();
    const settings = db.settings;
    if (settings.aiEnabled === false) return { available: false, tasks: [] };
    const text = (payload.text || '').trim();
    if (!text) return { available: false, tasks: [] };
    const prompt = [
      '你是任务拆解助手。把用户的一段目标拆成 3~8 个可执行的待办事项，并给出先后依赖。',
      '只输出 JSON，不要解释、不要 Markdown 代码块。格式：',
      '{"tasks":[{"title":"短标题，<=40字","note":"可选备注","deps":[0]}]}',
      'deps 表示"本任务要等哪些任务完成"，数组元素是其它任务在本数组中的下标；没有依赖就用 []。',
      '不要出现循环依赖。任务之间尽量形成清晰的先后顺序。',
      '----',
      text.slice(0, 2000),
    ].join('\n');
    const result = await runOneShotPrompt(ctx, prompt, settings, POLISH_TIMEOUT_MS);
    if (!result.available) return { available: false, tasks: [], error: 'AI 不可用' };
    const cleaned = result.text.trim().replace(/^```[a-zA-Z]*\s*/i, '').replace(/```$/g, '').trim();
    const jsonStart = cleaned.indexOf('{');
    const jsonEnd = cleaned.lastIndexOf('}');
    if (jsonStart < 0 || jsonEnd <= jsonStart) return { available: false, tasks: [], error: 'AI 输出无法解析' };
    const parsed = JSON.parse(cleaned.slice(jsonStart, jsonEnd + 1)) as {
      tasks?: { title?: string; note?: string; deps?: number[] }[];
    };
    const tasks = (parsed.tasks || [])
      .filter((t) => typeof t?.title === 'string' && t.title.trim())
      .slice(0, 12)
      .map((t) => ({
        title: String(t.title).trim().slice(0, 120),
        note: typeof t.note === 'string' ? t.note : '',
        deps: Array.isArray(t.deps) ? t.deps.filter((d) => Number.isInteger(d) && d >= 0) : [],
      }));
    return { available: tasks.length > 0, tasks };
  } catch (err) {
    return { available: false, tasks: [], error: (err as Error).message };
  }
}

// --- Main Chat Orchestrator ---
export async function handleAgentChatTurn(
  ctx: AgentServerContext,
  payload: {
    conversationId?: string;
    message: string;
    focusedTaskId?: string | null;
    includeAttachments?: boolean;
    attachments?: TaskAttachment[];
  },
  onProgress: (stage: string) => void
): Promise<{
  conversation: AgentConversation;
  assistantMessage: AgentChatMessage;
}> {
  const userAttachments = Array.isArray(payload.attachments)
    ? payload.attachments.filter((a) => a && a.name && a.storedName)
    : [];
  const rawUserText = (payload.message || '').trim();
  const userText =
    rawUserText ||
    (userAttachments.length > 0
      ? '请阅读并分析我上传的附件内容，总结重点并在需要时给出待办建议。'
      : '');
  if (!userText) {
    throw new Error('消息内容不能为空');
  }

  const paths = ctx.getStoragePaths();
  const db = ctx.readCurrentDb();
  const settings = db.settings;
  if (settings.aiEnabled === false) {
    throw new Error('AI 助手功能已关闭，请在「设置 -> AI 助手」中开启后再使用。');
  }
  const confirmMode: AgentConfirmMode = settings.agentConfirmMode || 'high-risk';
  const includeAttachments = payload.includeAttachments !== false;

  const history = loadAgentHistory(paths.todoDir);
  let conv = payload.conversationId
    ? history.find((c) => c.id === payload.conversationId)
    : undefined;
  const nowIso = new Date().toISOString();

  const focusedTask = payload.focusedTaskId
    ? db.tasks.find((t) => t.id === payload.focusedTaskId)
    : undefined;

  if (!conv) {
    conv = {
      id: uid('conv'),
      // Task-linked conversations are named after the task; others use the first message.
      title: (focusedTask?.title || rawUserText || userAttachments[0]?.name || '附件分析').slice(0, 40),
      taskId: payload.focusedTaskId || null,
      createdAt: nowIso,
      updatedAt: nowIso,
      messages: [],
    };
  }

  const userMsg: AgentChatMessage = {
    id: uid('msg'),
    role: 'user',
    content: userText,
    createdAt: nowIso,
    taskIdContext: focusedTask?.id || null,
    taskTitleContext: focusedTask?.title || null,
    attachments: userAttachments.length > 0 ? userAttachments : undefined,
  };

  const attachmentsCtx = await buildChatAttachmentsContext(ctx, userAttachments);

  const resolveTurnTaskAttachments = (): TaskAttachment[] => {
    if (userAttachments.length > 0) return userAttachments;
    const prevUserMessages = conv.messages.filter((m) => m.role === 'user');
    const lastUser = prevUserMessages[prevUserMessages.length - 1];
    if (lastUser?.attachments && lastUser.attachments.length > 0) {
      return lastUser.attachments;
    }
    if (/(附件|文件|文档|截图|图片|表格|pdf|word|excel|这份|刚才|上面)/i.test(userText)) {
      for (let i = prevUserMessages.length - 1; i >= 0; i -= 1) {
        const atts = prevUserMessages[i].attachments;
        if (atts && atts.length > 0) return atts;
      }
    }
    return [];
  };
  const turnTaskAttachments = resolveTurnTaskAttachments();

  onProgress('正在检测本机可用 Agent 引擎…');
  const order = normalizeCliOrder(settings.agentCliOrder);
  const clis = await scanLocalAgentClis(order);
  let chosenEngine: AgentEngineType = settings.agentEngine || 'auto';
  if (chosenEngine === 'auto') {
    const firstReady = order
      .map((eng) => clis.find((c) => c.engineType === eng && c.available))
      .find(Boolean);
    if (firstReady) {
      chosenEngine = firstReady.engineType;
    } else if (settings.agentApiBaseUrl?.trim() && settings.agentApiKey?.trim()) {
      chosenEngine = 'openai-api';
    } else {
      throw new Error('未检测到可用本地 CLI（Codex / Claude Code / Antigravity / CodeBuddy / DeepSeek Harness），且未配置 API Key，请在「设置 -> AI 助手」中检查配置。');
    }
  }

  let replyText = '';
  let actions: AgentProposedAction[] = [];
  let engineLabel = '';

  if (chosenEngine === 'ollama' || chosenEngine === 'openai-api') {
    const resolvedSettings: AppSettings = {
      ...settings,
      agentModel: settings.agentModel?.trim() || 'gpt-4o-mini',
    };
    const res = await runToolCallLoop(
      ctx,
      chosenEngine,
      resolvedSettings,
      conv.messages,
      userText,
      payload.focusedTaskId,
      includeAttachments,
      onProgress,
      attachmentsCtx,
      turnTaskAttachments
    );
    replyText = res.reply;
    actions = res.actions;
    engineLabel = res.engineLabel;
  } else {
    const cliEntry = clis.find((c) => c.engineType === chosenEngine);
    const exe = settings.agentCliPath?.trim() || cliEntry?.executable;
    if (!exe) {
      throw new Error(`未找到 ${chosenEngine} 可执行文件，请在「设置 -> AI 助手」中重新扫描或指定路径。`);
    }
    const snapshot = await buildTodoContextSnapshot(
      ctx,
      db,
      payload.focusedTaskId,
      includeAttachments
    );
    const prompt = buildCliPrompt(
      snapshot,
      conv.messages,
      userText,
      settings.agentSystemPrompt,
      attachmentsCtx.textSection
    );

    let rawOut = '';
    if (chosenEngine === 'codex') {
      onProgress('正在调用本机 Codex CLI…');
      rawOut = await runCodexCli(
        exe,
        prompt,
        settings.agentModel,
        paths.todoDir,
        onProgress,
        attachmentsCtx.imagePaths
      );
      engineLabel = `Codex CLI${settings.agentModel ? ` · ${settings.agentModel}` : ''}`;
    } else if (chosenEngine === 'codebuddy') {
      onProgress('正在调用本机 CodeBuddy CLI…');
      const cbArgs = ['-p', '--output-format', 'text', '--tools', '', '--no-session-persistence'];
      if (settings.agentModel?.trim()) {
        cbArgs.push('--model', settings.agentModel.trim());
      }
      rawOut = await runGenericCli(exe, cbArgs, prompt, paths.todoDir);
      engineLabel = `CodeBuddy CLI${settings.agentModel ? ` · ${settings.agentModel}` : ''}`;
    } else if (chosenEngine === 'claude') {
      onProgress('正在调用本机 Claude Code CLI…');
      const claudeArgs = ['-p', '--output-format', 'text'];
      if (settings.agentModel?.trim()) {
        claudeArgs.push('--model', settings.agentModel.trim());
      }
      rawOut = await runGenericCli(exe, claudeArgs, prompt, paths.todoDir);
      engineLabel = `Claude Code CLI${settings.agentModel ? ` · ${settings.agentModel}` : ''}`;
    } else if (chosenEngine === 'dsh') {
      onProgress('正在调用本机 DeepSeek Harness CLI…');
      rawOut = await runGenericCli(exe, ['--profile', 'headless', '-'], prompt, paths.todoDir);
      engineLabel = 'DeepSeek Harness CLI';
    } else if (chosenEngine === 'antigravity') {
      if (/(?:Antigravity\.exe|agentapi\.bat)$/i.test(exe)) {
        throw new Error(
          '当前检测到的 Antigravity 为桌面端入口，尚未配置支持命令行对话的 agy CLI；请先安装 Antigravity CLI (agy)，或切换为 Codex / CodeBuddy / Claude Code / API Key 模式。'
        );
      }
      onProgress('正在调用本机 Antigravity CLI…');
      rawOut = await runGenericCli(exe, [], prompt, paths.todoDir);
      engineLabel = 'Antigravity CLI';
    } else {
      onProgress(`正在调用本机 CLI (${path.basename(exe)})…`);
      rawOut = await runGenericCli(exe, [], prompt, paths.todoDir);
      engineLabel = path.basename(exe);
    }

    const parsed = parseCliJsonOutput(rawOut);
    replyText = parsed.reply;
    if (parsed.actions.length > 0) {
      onProgress(`正在执行 ${parsed.actions.length} 项任务操作…`);
      const processed = processProposedActions(
        ctx,
        parsed.actions,
        confirmMode,
        turnTaskAttachments
      );
      actions = processed.actions;
    }
  }

  replyText = stripMarkdownToPlainText(replyText);

  const assistantMsg: AgentChatMessage = {
    id: uid('msg'),
    role: 'assistant',
    content: replyText,
    createdAt: new Date().toISOString(),
    engineLabel,
    taskIdContext: focusedTask?.id || null,
    taskTitleContext: focusedTask?.title || null,
    actions: actions.length > 0 ? actions : undefined,
  };

  const nextConv: AgentConversation = {
    ...conv,
    taskId: payload.focusedTaskId || conv.taskId || null,
    updatedAt: assistantMsg.createdAt,
    messages: [...conv.messages, userMsg, assistantMsg],
  };

  const nextHistory = [nextConv, ...history.filter((c) => c.id !== nextConv.id)];
  saveAgentHistory(paths.todoDir, nextHistory);

  return { conversation: nextConv, assistantMessage: assistantMsg };
}

export function confirmPendingAgentActions(
  ctx: AgentServerContext,
  payload: {
    conversationId: string;
    messageId: string;
    actionIds?: string[];
    decision: 'confirm' | 'cancel';
  }
): { conversation: AgentConversation; executedCount: number } {
  const paths = ctx.getStoragePaths();
  const history = loadAgentHistory(paths.todoDir);
  const convIdx = history.findIndex((c) => c.id === payload.conversationId);
  if (convIdx === -1) {
    throw new Error('未找到对应的对话记录');
  }
  const conv = history[convIdx];
  const msgIdx = conv.messages.findIndex((m) => m.id === payload.messageId);
  if (msgIdx === -1) {
    throw new Error('未找到对应的消息记录');
  }
  const msg = conv.messages[msgIdx];
  const currentActions = msg.actions || [];
  const targetIdSet = payload.actionIds?.length ? new Set(payload.actionIds) : null;

  let db = ctx.readCurrentDb();
  let didMutate = false;
  let executedCount = 0;

  const updatedActions: AgentProposedAction[] = currentActions.map((act) => {
    if (act.status !== 'pending') return act;
    if (targetIdSet && !targetIdSet.has(act.id)) return act;

    if (payload.decision === 'cancel') {
      return { ...act, status: 'rejected', resultText: '用户已取消操作' };
    }

    try {
      const { nextDb, resultText } = applySingleActionToDb(ctx, db, act.type, act.params);
      db = nextDb;
      didMutate = true;
      executedCount += 1;
      return { ...act, status: 'executed', resultText };
    } catch (err) {
      return { ...act, status: 'failed', resultText: (err as Error).message };
    }
  });

  if (didMutate) {
    ctx.persistAndBroadcast(db);
  }

  const nextConv: AgentConversation = {
    ...conv,
    updatedAt: new Date().toISOString(),
    messages: conv.messages.map((m, i) => (i === msgIdx ? { ...m, actions: updatedActions } : m)),
  };
  const nextHistory = history.map((c, i) => (i === convIdx ? nextConv : c));
  saveAgentHistory(paths.todoDir, nextHistory);

  return { conversation: nextConv, executedCount };
}
