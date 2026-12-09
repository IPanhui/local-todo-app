# Todo v1.2.19 版本归档与更新日志

- **版本标识**：`v1.2.19`（`package.json` 版本号：`1.2.19`）
- **发布时间**：2026-12-09
- **Git 标签**：`local-todo-app` 仓库内标签 `v1.2.19`

## 归档内容

1. `Microsoft-To-Do-Local-v1.2.19-win-x64.zip`：Windows 64 位绿色便携版压缩包（解压后运行 `Microsoft To Do 本地版.exe`，免安装、免证书）。
2. `VERSION.md`：本说明。

## 本次修复的问题

用户反馈：某台电脑上 CodeBuddy 已安装、Todo 设置里也能扫描到，但发「你好」后运行一下就退出、没有回复。

**日志证据**：`ai-agent.log` 里每次 CLI 调用都是

```
[error] CLI failed (empty stdout) {"code":1,"stderrHead":"'\"node\"' 不是内部或外部命令…"}
```

**根因**：`codebuddy.cmd` 这类 npm 启动脚本在自身目录没有 `node.exe` 时会退回用 PATH 里的 `node`；那台电脑的 PATH 里没有 Node.js，于是脚本第 1 行就报错退出，应用只看到「退出码 1、空输出」。

## v1.2.19 的修复

1. **自动注入 Node 路径**：启动 CLI 前探测 `CLI 目录`、`%LOCALAPPDATA%\WorkBuddyCLI`、`%APPDATA%\npm`、`C:\Program Files\nodejs`、`Program Files (x86)\nodejs`、`%LOCALAPPDATA%\Programs\nodejs`、Volta/fnm 等位置，找到 `node.exe` 就临时加到子进程 PATH。
2. **错误信息更清楚**：识别「不是内部或外部命令 / is not recognized」时，提示「请安装 Node.js 或在设置里指定完整 CLI 路径」，日志里附 `hint` 字段。
3. CLI 探测（`--version`）也使用同一套 PATH，扫描结果更准确。

## 如果那台电脑仍然报错

说明该机器确实没有 Node.js（CodeBuddy CLI 的运行依赖），两种解决方式：

1. 安装 Node.js LTS（https://nodejs.org），重启 Todo 后再试；
2. 或者在「设置 → AI 助手」把 CLI 路径指向 CodeBuddy 自带的完整可执行文件（若它自带 node 运行时）。

## 实测

- 本机（Node 在 PATH 中）调用 AI 助手正常，日志为 `CLI done {"code":0,...}`；
- 新逻辑对已正常的机器无影响（只是 PATH 里多了几个已存在的 node 目录时去重）。
