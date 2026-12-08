# Todo v1.2.15 版本归档与更新日志

- **版本标识**：`v1.2.15`（`package.json` 版本号：`1.2.15`）
- **发布时间**：2026-12-08
- **Git 标签**：`local-todo-app` 仓库内标签 `v1.2.15`

## 归档内容

1. `Microsoft-To-Do-Local-v1.2.15-win-x64.zip`：Windows 64 位绿色便携版压缩包（解压后运行 `Microsoft To Do 本地版.exe`，免安装、免证书）。
2. `VERSION.md`：本说明。

## v1.2.15 相对 v1.2.14 的核心变更

1. **AI 诊断日志**：新增 `~/.microsoft-todo-local/ai-agent.log`，记录 CLI 扫描结果与每次 AI 调用的完整上下文（引擎、可执行文件、参数、耗时、退出码、stdout/stderr 片段、超时与异常）。
2. **导出日志按钮**：设置 → AI 助手 → 「导出日志」，一键下载日志文件，方便发给开发者定位问题。
3. **小窗模式搜索修复**：400×620 小窗下顶栏改为紧凑布局，搜索框恢复可用宽度（约 130px），`Ctrl+F` 可聚焦。

## 排障说明（AI 助手调用异常时）

1. 打开 设置 → AI 助手 → 点「导出日志」
2. 把下载到的 `ai-agent.log` 发出来
3. 日志里能看到：扫描到了哪些 CLI、实际执行的命令、退出码、stderr 内容、超时、以及应用的版本与环境信息（每次启动会写一段 `=== AI agent log started ===` 头）

## 实测验证

- 日志：调用 AI 助手后日志出现 `CLI start` / `CLI done` 记录（含 codebuddy.cmd 的完整参数、耗时 6.6 秒、退出码 0）。
- 日志接口：`/api/agent/log` 返回日志路径与尾部内容，`/api/agent/log/download` 可下载。
- 小窗：400px 宽度下搜索框输入宽 130px，`Ctrl+F` 聚焦，输入关键词后列表正确过滤。
