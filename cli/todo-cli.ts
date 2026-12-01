#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CategoryColor, ListThemeId, RecurrenceType, TodoDatabase } from '../src/types/todo.js';
import { getActiveStoragePaths } from '../server/storage-config.js';
import {
  completeTaskInDb,
  createListInDb,
  createTaskInDb,
  deleteTaskInDb,
  getSummary,
  loadDb,
  normalizeDateInput,
  queryTasks,
  resolveList,
  saveDbAtomic,
  uid,
  updateTaskInDb,
} from '../server/todo-store.js';

const currentDir =
  typeof __dirname !== 'undefined'
    ? __dirname
    : path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DB_FILE =
  process.env.TODO_DB_FILE ||
  getActiveStoragePaths(path.resolve(currentDir, '..')).dbFile;
const API_BASE = process.env.TODO_API_URL || 'http://127.0.0.1:3456';

interface ParsedArgs {
  positional: string[];
  flags: Record<string, string | boolean | string[]>;
}

function parseArgs(argv: string[]): ParsedArgs {
  const positional: string[] = [];
  const flags: Record<string, string | boolean | string[]> = {};

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const eqIdx = arg.indexOf('=');
      if (eqIdx !== -1) {
        const k = arg.slice(2, eqIdx);
        const v = arg.slice(eqIdx + 1);
        appendFlag(flags, k, v);
      } else {
        const k = arg.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith('--')) {
          appendFlag(flags, k, next);
          i++;
        } else {
          flags[k] = true;
        }
      }
    } else if (arg === '-h') {
      flags.help = true;
    } else if (arg === '-j') {
      flags.json = true;
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function appendFlag(
  flags: Record<string, string | boolean | string[]>,
  key: string,
  val: string
) {
  const prev = flags[key];
  if (prev === undefined) {
    flags[key] = val;
  } else if (Array.isArray(prev)) {
    prev.push(val);
  } else if (typeof prev === 'string') {
    flags[key] = [prev, val];
  } else {
    flags[key] = val;
  }
}

function strFlag(flags: ParsedArgs['flags'], key: string): string | undefined {
  const v = flags[key];
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return v[0];
  return undefined;
}

function arrFlag(flags: ParsedArgs['flags'], key: string): string[] {
  const v = flags[key];
  if (Array.isArray(v)) return v;
  if (typeof v === 'string') return [v];
  return [];
}

function boolFlag(flags: ParsedArgs['flags'], key: string): boolean | undefined {
  const v = flags[key];
  if (v === undefined) return undefined;
  if (typeof v === 'boolean') return v;
  const low = String(v).toLowerCase();
  if (low === 'true' || low === '1' || low === 'yes') return true;
  if (low === 'false' || low === '0' || low === 'no') return false;
  return undefined;
}

async function isServerAlive(): Promise<boolean> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 500);
    const res = await fetch(`${API_BASE}/api/health`, { signal: ctrl.signal });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

function getConfiguredApiKey(): string {
  if (process.env.TODO_API_KEY) return process.env.TODO_API_KEY.trim();
  try {
    const db = loadDb(DEFAULT_DB_FILE);
    return (db.settings.apiKey || '').trim();
  } catch {
    return '';
  }
}

async function apiReq<T = unknown>(
  method: string,
  endpoint: string,
  body?: unknown
): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const apiKey = getConfiguredApiKey();
  if (apiKey) headers['X-API-Key'] = apiKey;

  const res = await fetch(`${API_BASE}${endpoint}`, {
    method,
    headers: Object.keys(headers).length > 0 ? headers : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json()) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(json.error || `HTTP ${res.status}`);
  }
  return json;
}

function printHelp() {
  console.log(`Microsoft To Do (本地版) CLI - 类似 Obsidian CLI，专为个人与 AI Agent 设计

用法:
  todo <command> [参数] [选项]

读取与查询:
  todo summary [--json]                         查看今日概览、各状态计数与所有清单
  todo lists [--json]                           列出所有清单和分组
  todo tasks [筛选选项] [--json]                查询待办事项
      --list <名称|ID>                          按清单过滤
      --status <notStarted|completed|all>       按完成状态过滤
      --my-day                                  仅看“我的一天”
      --important                               仅看重要任务
      --overdue                                 仅看已逾期任务
      --due <today|tomorrow|YYYY-MM-DD>         按截止日期过滤
      --search <关键词>                         搜索标题/备注/步骤/清单名
      --category <blue|green|orange|purple|red|yellow>
  todo get <taskId> [--json]                    查看单条任务详情（含步骤与备注）
  todo dump                                     输出完整原始数据库 JSON

新增与修改:
  todo add <标题> [选项] [--json]               创建新待办事项
      --list <名称|ID>                          指定列表（默认“任务”）
      --due <today|tomorrow|YYYY-MM-DD>         设置截止日期
      --my-day                                  加入“我的一天”
      --important                               标记为重要
      --note <文本>                             添加备注
      --step <文本>                             添加步骤（可多次传入）
      --category <颜色>                         添加类别标签（可多次传入）
      --repeat <daily|weekdays|weekly|monthly|yearly>
      --reminder <YYYY-MM-DDTHH:mm>             设置提醒时间
  todo update <taskId> [选项] [--json]          修改任务属性（--due none 可清除日期）
  todo complete <taskId> [--json]               完成任务（循环任务自动生成下一期）
  todo reopen <taskId> [--json]                 恢复为未完成
  todo delete <taskId> [--json]                 删除任务

步骤与列表管理:
  todo step-add <taskId> <步骤文本> [--json]    添加子步骤
  todo step-toggle <taskId> <stepId> [--json]   切换步骤完成状态
  todo step-delete <taskId> <stepId> [--json]   删除子步骤
  todo list-create <名称> [--emoji 💼] [--json] 创建新清单
  todo list-delete <名称|ID> [--json]           删除自定义清单

提示:
  - 默认优先连接运行中的桌面/Web服务 (${API_BASE})，修改后界面实时自动刷新；
  - 若服务未启动，自动直接读写本地数据文件: ${DEFAULT_DB_FILE}
  - 所有命令均支持 --json 输出结构化数据供 AI Agent 解析。`);
}

function printTasksHuman(tasks: Array<{
  id: string;
  title: string;
  status: string;
  importance: string;
  dueDate: string | null;
  myDayDate: string | null;
  listName?: string;
  checklistItems?: Array<{ isChecked: boolean }>;
}>) {
  if (tasks.length === 0) {
    console.log('（无匹配任务）');
    return;
  }
  for (const t of tasks) {
    const chk = t.status === 'completed' ? '[✓]' : '[ ]';
    const star = t.importance === 'high' ? '★ ' : '';
    const meta: string[] = [];
    if (t.listName) meta.push(t.listName);
    if (t.dueDate) meta.push(`截止:${t.dueDate}`);
    if (t.myDayDate) meta.push(`我的一天:${t.myDayDate}`);
    if (t.checklistItems && t.checklistItems.length > 0) {
      const done = t.checklistItems.filter((s) => s.isChecked).length;
      meta.push(`步骤:${done}/${t.checklistItems.length}`);
    }
    const metaStr = meta.length > 0 ? ` (${meta.join(' | ')})` : '';
    console.log(`${chk} ${star}${t.title}${metaStr}  [id:${t.id}]`);
  }
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const cmd = positional[0];
  const asJson = Boolean(flags.json);

  if (!cmd || cmd === 'help' || flags.help) {
    printHelp();
    return;
  }

  const online = await isServerAlive();

  switch (cmd) {
    case 'summary': {
      const data = online
        ? await apiReq('GET', '/api/v1/summary')
        : getSummary(loadDb(DEFAULT_DB_FILE));
      if (asJson) {
        console.log(JSON.stringify(data, null, 2));
      } else {
        const s = data as ReturnType<typeof getSummary>;
        console.log(`📅 日期: ${s.today}`);
        console.log(
          `📊 未完成: ${s.counts.notStarted} | 我的一天: ${s.counts.myDay} | 重要: ${s.counts.important} | 今日到期: ${s.counts.dueToday} | 已逾期: ${s.counts.overdue} | 已完成: ${s.counts.completed}`
        );
        console.log('\n📋 清单:');
        for (const l of s.lists) {
          console.log(`  - ${l.emoji ? l.emoji + ' ' : ''}${l.displayName}: ${l.incompleteCount} 项未完成  [id:${l.id}]`);
        }
      }
      break;
    }

    case 'dump': {
      const data = online
        ? await apiReq<TodoDatabase>('GET', '/api/v1/all')
        : loadDb(DEFAULT_DB_FILE);
      console.log(JSON.stringify(data, null, 2));
      break;
    }

    case 'lists': {
      const data = online
        ? await apiReq<{ lists: TodoDatabase['lists']; groups: TodoDatabase['groups'] }>(
            'GET',
            '/api/v1/lists'
          )
        : (() => {
            const db = loadDb(DEFAULT_DB_FILE);
            return { lists: db.lists, groups: db.groups };
          })();
      if (asJson) {
        console.log(JSON.stringify(data, null, 2));
      } else {
        for (const l of data.lists) {
          console.log(`- ${l.emoji ? l.emoji + ' ' : ''}${l.displayName}${l.isDefault ? ' (默认)' : ''}  [id:${l.id}]`);
        }
      }
      break;
    }

    case 'list-create': {
      const name = positional.slice(1).join(' ').trim();
      if (!name) throw new Error('请提供列表名称: todo list-create <名称>');
      const body = {
        displayName: name,
        emoji: strFlag(flags, 'emoji'),
        themeId: strFlag(flags, 'theme') as ListThemeId | undefined,
      };
      const res = online
        ? await apiReq<{ list: TodoDatabase['lists'][number] }>('POST', '/api/v1/lists', body)
        : (() => {
            const db = loadDb(DEFAULT_DB_FILE);
            const r = createListInDb(db, body);
            saveDbAtomic(DEFAULT_DB_FILE, r.db);
            return { list: r.list };
          })();
      if (asJson) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log(`已创建列表: ${res.list.displayName} [id:${res.list.id}]`);
      }
      break;
    }

    case 'list-delete': {
      const target = positional.slice(1).join(' ').trim();
      if (!target) throw new Error('请提供列表名称或 ID');
      const res = online
        ? await apiReq('DELETE', `/api/v1/lists/${encodeURIComponent(target)}`)
        : (() => {
            const db = loadDb(DEFAULT_DB_FILE);
            const found = resolveList(db, target);
            if (found.isDefault) throw new Error('不能删除默认“任务”列表');
            const nextDb: TodoDatabase = {
              ...db,
              lists: db.lists.filter((l) => l.id !== found.id),
              tasks: db.tasks.filter((t) => t.listId !== found.id),
            };
            saveDbAtomic(DEFAULT_DB_FILE, nextDb);
            return { ok: true, deletedList: found };
          })();
      console.log(asJson ? JSON.stringify(res, null, 2) : `已删除列表: ${target}`);
      break;
    }

    case 'tasks': {
      const list = strFlag(flags, 'list');
      const status = strFlag(flags, 'status') as 'notStarted' | 'completed' | 'all' | undefined;
      const important = boolFlag(flags, 'important');
      const myDay = boolFlag(flags, 'my-day');
      const overdue = boolFlag(flags, 'overdue');
      const dueRaw = strFlag(flags, 'due');
      const dueDate = dueRaw ? normalizeDateInput(dueRaw) ?? undefined : undefined;
      const q = strFlag(flags, 'search') ?? strFlag(flags, 'q');
      const category = strFlag(flags, 'category') as CategoryColor | undefined;

      let result: { count: number; tasks: Array<TodoDatabase['tasks'][number] & { listName?: string }> };
      if (online) {
        const qs = new URLSearchParams();
        if (list) qs.set('listName', list);
        if (status) qs.set('status', status);
        if (important) qs.set('importance', 'high');
        if (myDay !== undefined) qs.set('myDay', String(myDay));
        if (overdue) qs.set('overdue', 'true');
        if (dueDate) qs.set('dueDate', dueDate);
        if (q) qs.set('q', q);
        if (category) qs.set('category', category);
        result = await apiReq('GET', `/api/v1/tasks?${qs.toString()}`);
      } else {
        const db = loadDb(DEFAULT_DB_FILE);
        const listMap = new Map(db.lists.map((l) => [l.id, l.displayName]));
        const items = queryTasks(db, {
          listName: list,
          status,
          importance: important ? 'high' : undefined,
          myDay,
          overdue,
          dueDate,
          q,
          category,
        });
        result = {
          count: items.length,
          tasks: items.map((t) => ({ ...t, listName: listMap.get(t.listId) || '任务' })),
        };
      }

      if (asJson) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        printTasksHuman(result.tasks);
      }
      break;
    }

    case 'get': {
      const id = positional[1];
      if (!id) throw new Error('请提供任务 ID');
      const res = online
        ? await apiReq<{ task: TodoDatabase['tasks'][number] & { listName?: string } }>(
            'GET',
            `/api/v1/tasks/${encodeURIComponent(id)}`
          )
        : (() => {
            const db = loadDb(DEFAULT_DB_FILE);
            const t = db.tasks.find((x) => x.id === id);
            if (!t) throw new Error(`未找到任务: ${id}`);
            const l = db.lists.find((x) => x.id === t.listId);
            return { task: { ...t, listName: l?.displayName || '任务' } };
          })();
      console.log(JSON.stringify(res.task, null, 2));
      break;
    }

    case 'add': {
      const title = positional.slice(1).join(' ').trim();
      if (!title) throw new Error('请提供任务标题: todo add "任务内容"');
      const repeatType = strFlag(flags, 'repeat') as RecurrenceType | undefined;
      const body = {
        title,
        listName: strFlag(flags, 'list'),
        dueDate: strFlag(flags, 'due'),
        myDay: boolFlag(flags, 'my-day'),
        important: boolFlag(flags, 'important'),
        note: strFlag(flags, 'note') ?? strFlag(flags, 'body'),
        steps: arrFlag(flags, 'step'),
        categories: arrFlag(flags, 'category') as CategoryColor[],
        reminderDateTime: strFlag(flags, 'reminder'),
        recurrence: repeatType ? { type: repeatType, interval: 1 } : undefined,
      };
      const res = online
        ? await apiReq<{ task: TodoDatabase['tasks'][number] }>('POST', '/api/v1/tasks', body)
        : (() => {
            const db = loadDb(DEFAULT_DB_FILE);
            const r = createTaskInDb(db, body);
            saveDbAtomic(DEFAULT_DB_FILE, r.db);
            return { task: r.task };
          })();
      if (asJson) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log(`已添加任务: ${res.task.title} [id:${res.task.id}]`);
      }
      break;
    }

    case 'update': {
      const id = positional[1];
      if (!id) throw new Error('请提供任务 ID');
      const repeatRaw = strFlag(flags, 'repeat');
      const remRaw = strFlag(flags, 'reminder');
      const patch = {
        title: strFlag(flags, 'title'),
        listName: strFlag(flags, 'list'),
        dueDate: strFlag(flags, 'due'),
        myDay: boolFlag(flags, 'my-day'),
        important: boolFlag(flags, 'important'),
        note: strFlag(flags, 'note') ?? strFlag(flags, 'body'),
        reminderDateTime: remRaw === 'none' || remRaw === 'null' ? null : remRaw,
        recurrence:
          repeatRaw === 'none' || repeatRaw === 'null'
            ? null
            : repeatRaw
            ? { type: repeatRaw as RecurrenceType, interval: 1 }
            : undefined,
      };
      const res = online
        ? await apiReq<{ task: TodoDatabase['tasks'][number] }>(
            'PATCH',
            `/api/v1/tasks/${encodeURIComponent(id)}`,
            patch
          )
        : (() => {
            const db = loadDb(DEFAULT_DB_FILE);
            const r = updateTaskInDb(db, id, patch);
            saveDbAtomic(DEFAULT_DB_FILE, r.db);
            return { task: r.task };
          })();
      if (asJson) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log(`已更新任务: ${res.task.title} [id:${res.task.id}]`);
      }
      break;
    }

    case 'complete': {
      const id = positional[1];
      if (!id) throw new Error('请提供任务 ID');
      const res = online
        ? await apiReq<{ task: TodoDatabase['tasks'][number]; nextOccurrence: TodoDatabase['tasks'][number] | null }>(
            'POST',
            `/api/v1/tasks/${encodeURIComponent(id)}/complete`
          )
        : (() => {
            const db = loadDb(DEFAULT_DB_FILE);
            const r = completeTaskInDb(db, id);
            saveDbAtomic(DEFAULT_DB_FILE, r.db);
            return { task: r.task, nextOccurrence: r.nextOccurrence };
          })();
      if (asJson) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log(`已完成: ${res.task.title}`);
        if (res.nextOccurrence) {
          console.log(`已自动生成下一期循环任务: ${res.nextOccurrence.dueDate} [id:${res.nextOccurrence.id}]`);
        }
      }
      break;
    }

    case 'reopen': {
      const id = positional[1];
      if (!id) throw new Error('请提供任务 ID');
      const res = online
        ? await apiReq<{ task: TodoDatabase['tasks'][number] }>(
            'POST',
            `/api/v1/tasks/${encodeURIComponent(id)}/reopen`
          )
        : (() => {
            const db = loadDb(DEFAULT_DB_FILE);
            const r = updateTaskInDb(db, id, { status: 'notStarted' });
            saveDbAtomic(DEFAULT_DB_FILE, r.db);
            return { task: r.task };
          })();
      console.log(asJson ? JSON.stringify(res, null, 2) : `已恢复为未完成: ${res.task.title}`);
      break;
    }

    case 'delete': {
      const id = positional[1];
      if (!id) throw new Error('请提供任务 ID');
      const res = online
        ? await apiReq<{ ok: boolean; deleted: TodoDatabase['tasks'][number] }>(
            'DELETE',
            `/api/v1/tasks/${encodeURIComponent(id)}`
          )
        : (() => {
            const db = loadDb(DEFAULT_DB_FILE);
            const r = deleteTaskInDb(db, id);
            saveDbAtomic(DEFAULT_DB_FILE, r.db);
            return { ok: true, deleted: r.deleted };
          })();
      console.log(asJson ? JSON.stringify(res, null, 2) : `已删除任务: ${res.deleted.title}`);
      break;
    }

    case 'step-add': {
      const taskId = positional[1];
      const text = positional.slice(2).join(' ').trim();
      if (!taskId || !text) throw new Error('用法: todo step-add <taskId> <步骤内容>');
      const res = online
        ? await apiReq('POST', `/api/v1/tasks/${encodeURIComponent(taskId)}/steps`, {
            displayName: text,
          })
        : (() => {
            const db = loadDb(DEFAULT_DB_FILE);
            const target = db.tasks.find((t) => t.id === taskId);
            if (!target) throw new Error(`未找到任务: ${taskId}`);
            const step = {
              id: uid('step'),
              displayName: text,
              isChecked: false,
              createdDateTime: new Date().toISOString(),
            };
            const nextDb = {
              ...db,
              tasks: db.tasks.map((t) =>
                t.id === taskId ? { ...t, checklistItems: [...t.checklistItems, step] } : t
              ),
            };
            saveDbAtomic(DEFAULT_DB_FILE, nextDb);
            return { step };
          })();
      console.log(asJson ? JSON.stringify(res, null, 2) : `已添加步骤: ${text}`);
      break;
    }

    case 'step-toggle': {
      const taskId = positional[1];
      const stepId = positional[2];
      if (!taskId || !stepId) throw new Error('用法: todo step-toggle <taskId> <stepId>');
      const explicit = boolFlag(flags, 'checked');
      let result;
      if (online) {
        const cur = await apiReq<{ task: TodoDatabase['tasks'][number] }>(
          'GET',
          `/api/v1/tasks/${encodeURIComponent(taskId)}`
        );
        const step = cur.task.checklistItems.find((s) => s.id === stepId);
        if (!step) throw new Error(`未找到步骤: ${stepId}`);
        result = await apiReq(
          'PATCH',
          `/api/v1/tasks/${encodeURIComponent(taskId)}/steps/${encodeURIComponent(stepId)}`,
          { isChecked: explicit ?? !step.isChecked }
        );
      } else {
        const db = loadDb(DEFAULT_DB_FILE);
        const target = db.tasks.find((t) => t.id === taskId);
        if (!target) throw new Error(`未找到任务: ${taskId}`);
        const step = target.checklistItems.find((s) => s.id === stepId);
        if (!step) throw new Error(`未找到步骤: ${stepId}`);
        const updatedStep = { ...step, isChecked: explicit ?? !step.isChecked };
        const nextDb = {
          ...db,
          tasks: db.tasks.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  checklistItems: t.checklistItems.map((s) =>
                    s.id === stepId ? updatedStep : s
                  ),
                }
              : t
          ),
        };
        saveDbAtomic(DEFAULT_DB_FILE, nextDb);
        result = { step: updatedStep };
      }
      console.log(JSON.stringify(result, null, 2));
      break;
    }

    case 'step-delete': {
      const taskId = positional[1];
      const stepId = positional[2];
      if (!taskId || !stepId) throw new Error('用法: todo step-delete <taskId> <stepId>');
      const res = online
        ? await apiReq(
            'DELETE',
            `/api/v1/tasks/${encodeURIComponent(taskId)}/steps/${encodeURIComponent(stepId)}`
          )
        : (() => {
            const db = loadDb(DEFAULT_DB_FILE);
            const target = db.tasks.find((t) => t.id === taskId);
            if (!target) throw new Error(`未找到任务: ${taskId}`);
            const nextDb = {
              ...db,
              tasks: db.tasks.map((t) =>
                t.id === taskId
                  ? { ...t, checklistItems: t.checklistItems.filter((s) => s.id !== stepId) }
                  : t
              ),
            };
            saveDbAtomic(DEFAULT_DB_FILE, nextDb);
            return { ok: true };
          })();
      console.log(asJson ? JSON.stringify(res, null, 2) : `已删除步骤: ${stepId}`);
      break;
    }

    default:
      throw new Error(`未知命令: ${cmd}，请运行 "todo help" 查看帮助`);
  }
}

main().catch((err) => {
  console.error(`错误: ${(err as Error).message}`);
  process.exit(1);
});
