# Todo v1.2.20 版本归档与更新日志

- **版本标识**：`v1.2.20`（`package.json` 版本号：`1.2.20`）
- **发布时间**：2026-12-09
- **Git 标签**：`local-todo-app` 仓库内标签 `v1.2.20`

## 归档内容

1. `Microsoft-To-Do-Local-v1.2.20-win-x64.zip`：Windows 64 位绿色便携版压缩包（解压后运行 `Microsoft To Do 本地版.exe`，免安装、免证书）。
2. `VERSION.md`：本说明。

## 背景

用户在另一台电脑上使用 CodeBuddy CLI 时，发消息后立即退出，日志显示：

```
[error] CLI failed (empty stdout) {"code":1,"stderrHead":"'\"node\"' 不是内部或外部命令…"}
```

`codebuddy.cmd` 自身目录没有 `node.exe` 时会去 PATH 找 `node`，那台电脑 PATH 里没有 Node.js，于是脚本第一行就失败。

## v1.2.20 的修复（三级保障）

1. **常见目录探测**：CLI 目录、`%LOCALAPPDATA%\WorkBuddyCLI`、`%APPDATA%\npm`、`C:\Program Files\nodejs`、`Program Files (x86)\nodejs`、`%LOCALAPPDATA%\Programs\nodejs`、Volta 等。
2. **CLI 目录递归查找**：上面都没有时，在 CLI 所在目录向下找 2 层 `node.exe`（跳过 node_modules / Cache / logs），覆盖「随身打包 node」的安装方式。
3. **electron-as-node 垫片**：仍然找不到时，自动在临时目录生成 `node.cmd`：

   ```
   @echo off
   set ELECTRON_RUN_AS_NODE=1
   "<应用 exe 路径>" %*
   ```

   并把它注入子进程 PATH。应用自带的 Electron 运行时在 `ELECTRON_RUN_AS_NODE=1` 下就是标准 Node（本机实测 v24.22.3），因此**即使电脑没装 Node.js，CLI 也能跑起来**。

失败时错误信息会提示「请安装 Node.js 或指定完整 CLI 路径」，日志里同时记录 `hint` 与当前使用的 node 来源。

## 实测

- 把 PATH 精简到只剩系统目录后启动应用 → 日志出现 `cli env: using node dirs {"nodeDirs":["C:\\Program Files\\nodejs"]}`，AI 调用成功（`CLI done {"code":0}`）。
- 垫片机制单独验证：`node.cmd` 注入 PATH 后执行 `node -e "console.log(process.version)"` 输出 `v24.22.3`。

## 给用户的建议

装 v1.2.20 后直接重试即可。若仍失败，把新的 `ai-agent.log` 发回来——日志里会写明是找到了真实 node、用了垫片，还是真的启动不了。
