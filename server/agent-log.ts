import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const LOG_DIR = path.join(os.homedir(), '.microsoft-todo-local');
const LOG_FILE = path.join(LOG_DIR, 'ai-agent.log');
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_FIELD_CHARS = 3000;

let knownSize = -1;

export function getAgentLogPath(): string {
  return LOG_FILE;
}

function truncate(value: string): string {
  if (value.length <= MAX_FIELD_CHARS) return value;
  return `${value.slice(0, MAX_FIELD_CHARS)}…(截断，共 ${value.length} 字符)`;
}

/**
 * Append one line to the AI agent log. Never throws: diagnostics must not break a chat turn.
 */
export function logAgent(
  level: 'info' | 'warn' | 'error',
  message: string,
  extra?: unknown
): void {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    if (knownSize < 0) {
      try {
        knownSize = fs.statSync(LOG_FILE).size;
      } catch {
        knownSize = 0;
      }
    }
    if (knownSize > MAX_BYTES) {
      try {
        fs.renameSync(LOG_FILE, `${LOG_FILE}.1`);
      } catch {
        // ignore rotation failure
      }
      knownSize = 0;
    }
    let payload = '';
    if (extra !== undefined) {
      let text: string;
      try {
        text = typeof extra === 'string' ? extra : JSON.stringify(extra);
      } catch {
        text = String(extra);
      }
      payload = ` ${truncate(text)}`;
    }
    const line = `[${new Date().toISOString()}] [${level}] ${message}${payload}\n`;
    fs.appendFileSync(LOG_FILE, line, 'utf8');
    knownSize += Buffer.byteLength(line, 'utf8');
  } catch {
    // logging must never break the caller
  }
}

/** Read the tail of the log (defaults to the last 256 KB). */
export function readAgentLogTail(maxBytes = 256 * 1024): string {
  try {
    if (!fs.existsSync(LOG_FILE)) return '';
    const stat = fs.statSync(LOG_FILE);
    const start = Math.max(0, stat.size - maxBytes);
    const fd = fs.openSync(LOG_FILE, 'r');
    try {
      const buf = Buffer.alloc(stat.size - start);
      fs.readSync(fd, buf, 0, buf.length, start);
      return buf.toString('utf8');
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return '';
  }
}

/** Environment snapshot written once per server start to make a report self-contained. */
export function logAgentBootSnapshot(info: Record<string, unknown>): void {
  logAgent('info', '=== AI agent log started ===', {
    ...info,
    platform: process.platform,
    arch: process.arch,
    node: process.version,
    logFile: LOG_FILE,
  });
}
