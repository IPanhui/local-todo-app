# Todo v1.2.9 版本归档与更新日志

- **版本标识**：`v1.2.9`（`package.json` 版本号：`1.2.9`）
- **发布时间**：2026-12-03
- **Git 标签**：`local-todo-app` 仓库内标签 `v1.2.9`

## 归档内容
1. `Todo-v1.2.9-win-x64.zip`：Windows 64 位绿色便携版桌面程序压缩包（完整解压后运行 `Microsoft To Do 本地版.exe`）。
2. `Todo-v1.2.9-source.zip`：`Todo v1.2.9` 完整源码快照（不含 `node_modules`、本地数据与构建临时目录）。
3. `VERSION.md`：本版本归档说明与更新日志（仓库内同步维护于 `local-todo-app/CHANGELOG.md`）。

## v1.2.9 相对 v1.2.8 的核心变更
1. **附件预览「附件不存在」修复**：
   - 接口同时查找 `attachments/` 与回收站目录 `.trash-attachments`；
   - `sendFile` 允许点目录（`dotfiles: 'allow'`）；
   - 文件名含 `#` / 空格等字符时，预览与下载用 `storedName` 重新编码生成 URL。
2. **AI 聊天消息可选中**：消息气泡 `select-text`。
3. **体积精简**：语言包只留中英文；前端依赖移 devDependencies；解压 408.6MB → 329.6MB，zip 178MB → 145.4MB。

## 实测验证（CDP 远程调试）
- 回收站里的 Excel 附件预览返回 200（原 404）
- 「#退休 2026年12月」任务 4 个 PDF 预览弹窗正常显示、无「文件不存在」
- AI 消息 `user-select: text`，可选中复制
- 解压体积 329.6MB / app.asar 19.9MB / locales 1.14MB
