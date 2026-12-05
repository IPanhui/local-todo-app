# Microsoft To Do 本地版 (`local-todo-app`)

一款**零云端依赖、纯本地运行**的桌面端与 Web 端待办事项管理应用，采用 **Microsoft To Do 极简视觉与交互风格**，内置本地 Express API、系统托盘、`todo` 命令行工具以及可开关的 **AI 助手工作区**（支持本地 CLI 引擎与 OpenAI/DeepSeek 兼容 API Key）。

所有任务数据、清单配置与文件附件均保存在你指定的本地 `Todo` 文件夹中，支持放入 iCloud Drive、OneDrive 等同步盘目录进行跨设备文件级同步。

---

## 界面预览

### 微软 To Do 极简任务界面与详情面板
![主界面与任务详情](./docs/screenshots/01-main-tasks.png)

### 日历视图与任务悬停详细预览
![日历视图悬停预览](./docs/screenshots/02-calendar-hover.png)

### AI 助手工作区（附件解析、会话管理与结构化待办卡片）
![AI 助手工作区](./docs/screenshots/03-ai-assistant.png)

### 设置中心（AI 总开关、本地 CLI 拖拽优先级排序与 API Key 分区）
![设置中心 AI 与 CLI 优先级配置](./docs/screenshots/04-settings-ai.png)

---

## 版本下载与可执行文件路径

> ⚠️ **运行说明**：Windows 绿色便携版需将压缩包**完整解压到一个文件夹后**再双击运行其中的 `Microsoft To Do 本地版.exe`（不要仅把单个 `.exe` 拖出来运行，程序依赖同级目录下的 `resources/` 与 Electron 运行库）。

| 版本 | 发布日期 | Windows 桌面程序包（含 `Microsoft To Do 本地版.exe`） | 源码快照 | 更新说明 |
| :--- | :--- | :--- | :--- | :--- |
| **v1.2.13**（最新推荐） | 2026-12-06 | [Todo-v1.2.13-win-x64.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.2.13/Todo-v1.2.13-win-x64.zip) | [Todo-v1.2.13-source.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.2.13/Todo-v1.2.13-source.zip) | [Release v1.2.13](https://github.com/IPanhui/local-todo-app/releases/tag/v1.2.13) |
| **v1.2.12** | 2026-12-04 | [Todo-v1.2.12-win-x64.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.2.12/Todo-v1.2.12-win-x64.zip) | [Todo-v1.2.12-source.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.2.12/Todo-v1.2.12-source.zip) | [Release v1.2.12](https://github.com/IPanhui/local-todo-app/releases/tag/v1.2.12) |
| **v1.2.11** | 2026-12-04 | [Todo-v1.2.11-win-x64.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.2.11/Todo-v1.2.11-win-x64.zip) | [Todo-v1.2.11-source.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.2.11/Todo-v1.2.11-source.zip) | [Release v1.2.11](https://github.com/IPanhui/local-todo-app/releases/tag/v1.2.11) |
| **v1.2.10** | 2026-12-04 | [Todo-v1.2.10-win-x64.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.2.10/Todo-v1.2.10-win-x64.zip) | [Todo-v1.2.10-source.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.2.10/Todo-v1.2.10-source.zip) | [Release v1.2.10](https://github.com/IPanhui/local-todo-app/releases/tag/v1.2.10) |
| **v1.2.9** | 2026-12-03 | [Todo-v1.2.9-win-x64.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.2.9/Todo-v1.2.9-win-x64.zip) | [Todo-v1.2.9-source.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.2.9/Todo-v1.2.9-source.zip) | [Release v1.2.9](https://github.com/IPanhui/local-todo-app/releases/tag/v1.2.9) |
| **v1.2.8** | 2026-12-03 | [Todo-v1.2.8-win-x64.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.2.8/Todo-v1.2.8-win-x64.zip) | [Todo-v1.2.8-source.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.2.8/Todo-v1.2.8-source.zip) | [Release v1.2.8](https://github.com/IPanhui/local-todo-app/releases/tag/v1.2.8) |
| **v1.2.7** | 2026-12-03 | [Todo-v1.2.7-win-x64.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.2.7/Todo-v1.2.7-win-x64.zip) | [Todo-v1.2.7-source.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.2.7/Todo-v1.2.7-source.zip) | [Release v1.2.7](https://github.com/IPanhui/local-todo-app/releases/tag/v1.2.7) |
| **v1.2.6** | 2026-12-03 | [Todo-v1.2.6-win-x64.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.2.6/Todo-v1.2.6-win-x64.zip) | [Todo-v1.2.6-source.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.2.6/Todo-v1.2.6-source.zip) | [Release v1.2.6](https://github.com/IPanhui/local-todo-app/releases/tag/v1.2.6) |
| **v1.2.5** | 2026-12-03 | [Todo-v1.2.5-win-x64.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.2.5/Todo-v1.2.5-win-x64.zip) | [Todo-v1.2.5-source.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.2.5/Todo-v1.2.5-source.zip) | [Release v1.2.5](https://github.com/IPanhui/local-todo-app/releases/tag/v1.2.5) |
| **v1.2.3** | 2026-12-03 | [Todo-v1.2.3-win-x64.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.2.3/Todo-v1.2.3-win-x64.zip) | [Todo-v1.2.3-source.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.2.3/Todo-v1.2.3-source.zip) | [Release v1.2.3](https://github.com/IPanhui/local-todo-app/releases/tag/v1.2.3) |
| **v1.2.2** | 2026-12-02 | [Todo-v1.2.2-win-x64.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.2.2/Todo-v1.2.2-win-x64.zip) | [Todo-v1.2.2-source.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.2.2/Todo-v1.2.2-source.zip) | [Release v1.2.2](https://github.com/IPanhui/local-todo-app/releases/tag/v1.2.2) |
| **v1.2.1** | 2026-12-02 | [Todo-v1.2.1-win-x64.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.2.1/Todo-v1.2.1-win-x64.zip) | [Todo-v1.2.1-source.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.2.1/Todo-v1.2.1-source.zip) | [Release v1.2.1](https://github.com/IPanhui/local-todo-app/releases/tag/v1.2.1) |
| **v1.2** | 2026-12-02 | [Todo-v1.2-win-x64.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.2/Todo-v1.2-win-x64.zip) | [Todo-v1.2-source.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.2/Todo-v1.2-source.zip) | [Release v1.2](https://github.com/IPanhui/local-todo-app/releases/tag/v1.2) |
| **v1.1** | 2026-12-02 | [Todo-v1.1-win-x64.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.1/Todo-v1.1-win-x64.zip) | [Todo-v1.1-source.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.1/Todo-v1.1-source.zip) | [Release v1.1](https://github.com/IPanhui/local-todo-app/releases/tag/v1.1) |
| **v1.0** | 2026-12-01 | [Todo-v1.0-win-x64.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.0/Todo-v1.0-win-x64.zip) | [Todo-v1.0-source.zip](https://github.com/IPanhui/local-todo-app/releases/download/v1.0/Todo-v1.0-source.zip) | [Release v1.0](https://github.com/IPanhui/local-todo-app/releases/tag/v1.0) |

- **全部版本发布页**：https://github.com/IPanhui/local-todo-app/releases
- **直接下载 `.exe` 本体（v1.2.12）**：[Microsoft-To-Do-Local-v1.2.12.exe](https://github.com/IPanhui/local-todo-app/releases/download/v1.2.12/Microsoft-To-Do-Local-v1.2.12.exe) ⚠️ `.exe` 本体需与完整解压包内的 `resources/`、`locales/` 等同级目录放在一起才能运行；**日常使用请优先下载上面的 `Todo-v1.2.12-win-x64.zip`**。
- **解压后可执行文件路径**：`<解压目录>\Microsoft To Do 本地版.exe`
- **本地从源码构建 `.exe` 后的输出路径**：`local-todo-app/release/win-unpacked/Microsoft To Do 本地版.exe`（由 `npm run pack:win` 生成，因体积较大未入库 Git，统一托管于上方 Releases）。

---

## 快速开始（怎么用）

### 方式一：直接使用 Windows 绿色桌面版（推荐）

1. 从上方表格下载对应版本的 **`Todo-v1.x-win-x64.zip`**（日常使用推荐最新 **`v1.2.12`**）。
2. 将压缩包**完整解压**到本地目录（例如 `D:\Apps\Microsoft-ToDo-Local`）。
3. 双击运行解压目录内的 **`Microsoft To Do 本地版.exe`**：
   - 应用会自动拉起本地后端服务（默认端口 `3456`，地址 `http://127.0.0.1:3456`）。
   - 关闭窗口时默认最小化至系统托盘继续提供本地服务与提醒通知（可在设置中关闭）。
   - 升级版本时直接替换程序目录即可，**不会覆盖你原有的待办数据与附件**。

### 方式二：从源码运行与打包

环境要求：**Node.js 20+** 与 **npm**。

```bash
git clone https://github.com/IPanhui/local-todo-app.git
cd local-todo-app
npm install
```

- **开发模式（前后端热重载）**：
  ```bash
  npm run dev
  ```
  启动后可打开浏览器访问前端开发地址（Vite），后端服务监听在 `http://127.0.0.1:3456`。
- **仅启动本地服务（无 Electron 窗口）**：
  ```bash
  npm run build
  npm start
  ```
  浏览器访问 `http://127.0.0.1:3456` 即可使用网页版。
- **类型检查**：
  ```bash
  npm run typecheck
  ```
- **打包 Windows 可执行程序**：
  ```bash
  npm run pack:win
  ```
  打包完成后，绿色版位于 `release/win-unpacked/Microsoft To Do 本地版.exe`。

---

## 功能详解与使用指南

### 1. 基础待办与极简界面
- **智能列表**：「我的一天」、「重要」、「计划内」、「日历」、「全部」、「已完成」、「回收站」。
- **任务组与清单管理**：
  - 侧边栏支持创建清单、设置自定义 Emoji 图标、颜色/风景主题或上传自定义壁纸。
  - **任务组完整右键菜单**：右键点击任务组即可进行 **重命名任务组**、**在组内新建列表**、**展开/收起任务组**、**上移/下移任务组**、**解散分组（保留组内列表）**、**删除组及全部列表**。
- **微软 To Do 极简任务行**：移除常规视图下的常驻前置复选框，仅保留完成圆圈与关键元数据，画面更清爽；需要批量处理时支持多选模式与键盘连选。
- **批量选择与历史/回收站操作**：按住 **`Shift`** 点击可区间连选，`Ctrl + A` 一键全选，支持批量完成、移动、删除、还原或彻底清空。
- **快捷添加与智能日期识别**：底部添加框输入如“明天下午3点开会”自动解析截止日期与提醒（可在设置中开关）。

### 2. 日历视图与悬停详情预览
- 切换侧边栏 **「日历」** 可查看**月视图**与**周视图**，右侧提供未排期任务侧栏，支持直接拖拽任务到日期格子排期。
- **鼠标悬停预览**：将鼠标悬停在日历格子中的任意任务条上，即弹出详细信息浮层，展示所属清单、优先级、截止与提醒时间、子步骤进度与备注摘要。

### 3. 本地附件归档与备注放大编辑
- **拖拽上传附件**：支持直接把文件拖入任务详情面板的附件区上传。
- **按任务自动归档**：单个附件自动加上「任务标题」作为前缀；同一任务上传第 2 个及以上附件时，自动创建以「任务标题」命名的本地子文件夹并迁移归档（兼容 iCloud Drive / OneDrive）。
- **备注放大弹窗**：点击或双击备注卡片标题栏即可弹出居中大编辑器，支持实时保存、字数统计、链接识别跳转、一键复制与 `Ctrl + Enter` / `Esc` 快捷关闭。

### 4. AI 助手工作区与本地 CLI 调度
- **总开关控制**：在 **设置 -> AI 助手** 中提供「开启 AI 功能」开关，不需要时可一键关闭并隐藏侧边栏入口。
- **双模式架构（本地 CLI / API Key 分区）**：
  - **本地 CLI 引擎**：仅扫描白名单内的 5 款本地 CLI 工具 —— `codex`、`codebuddy`、`claude`、`dsh`（DeepSeek Harness）、`antigravity`，自动过滤无关工具。
  - **拖拽调整 CLI 优先级**：在设置页「本地 CLI 引擎」中可直接**拖拽 CLI 卡片**调整优先级顺序；选择 **「自动选择可用 CLI」** 时，系统将严格按照你排列的 `#1 → #2 → ...` 顺位匹配首个可用引擎。
  - **模型选择**：支持选择预设模型或填写自定义模型名称。
  - **API Key 模式**：独立配置面板，支持 DeepSeek / OpenAI 兼容接口地址、模型名称与 API Key。
- **AI 附件解析与任务附件自动绑定**：在 AI 对话区可直接点击添加或**鼠标拖拽上传文件**让 AI 分析文档内容；当通过 AI 确认卡片创建待办时，这些附件会自动关联并归档至对应任务的本地附件目录。
- **AI 对话区鼠标右键菜单**：在对话区域点击鼠标右键，可快速新建会话、插入提示词模板、复制纯文本或 Markdown 回复、重命名或删除当前会话。
- **安全分级确认**：写入/修改/删除操作通过结构化待办草稿卡片呈现，按设置确认策略（`高风险确认` 等）执行。

---

## 常用快捷键

| 快捷键 | 作用域 | 功能 |
| :--- | :--- | :--- |
| `N` | 全局 | 聚焦底部「添加任务」输入框 |
| `Ctrl + A` | 任务列表 / 回收站 | 全选当前视图任务 |
| `Shift + 点击` | 任务列表 / 回收站 | 区间连选多项任务 |
| `↑` / `↓` | 任务列表 | 上下切换选中任务 |
| `Delete` | 任务列表 / 回收站 | 删除当前或已选任务 |
| `Ctrl + D` | 已选中任务 | 标记完成 / 取消完成 |
| `Ctrl + T` | 已选中任务 | 加入 / 移出「我的一天」 |
| `Ctrl + I` | 已选中任务 | 标记 / 取消「重要」 |
| `Enter` / `Alt + Enter` | 任务标题编辑 | 确认提交 / 换行 |
| `Ctrl + Enter` / `Esc` | 备注放大编辑弹窗 | 保存并关闭 |

---

## 命令行工具 (`todo` CLI)

构建后 CLI 入口位于 `cli/todo.cjs`（也可在 `local-todo-app` 目录通过 `npm link` 全局注册 `todo` 命令）。当桌面端/本地服务运行在 `3456` 端口时优先走实时 API 并自动刷新界面；服务未启动时自动直连读写本地数据库文件：

```bash
# 查看今日概览与清单统计
node cli/todo.cjs summary

# 查询任务（支持 --json 输出供脚本或 Agent 解析）
node cli/todo.cjs tasks --my-day --json
node cli/todo.cjs tasks --list 日常工作 --due today

# 创建带步骤、提醒、重复周期的任务
node cli/todo.cjs add "提交季度总结" --list 日常工作 --due tomorrow --important --step "整理数据" --step "导出PDF" --reminder 2026-12-03T09:00

# 完成、更新、步骤与清单管理
node cli/todo.cjs complete <taskId>
node cli/todo.cjs update <taskId> --due 2026-12-10
node cli/todo.cjs step-add <taskId> "复核附件"
node cli/todo.cjs list-create "学习计划" --emoji 📚
```

---

## 数据存储与安全说明

- **数据路径配置**：记录在当前用户主目录 `~/.microsoft-todo-local/storage-config.json` 中；未自定义时默认存放在程序根目录旁的 `Todo/` 文件夹。
- **目录结构**：
  - `todo-db.json`：全部清单、任务组、待办、回收站及应用设置数据（原子写入，防损坏）。
  - `attachments/`：各任务关联的本地附件与子文件夹。
  - `.trash-attachments/`：已移入回收站任务的暂存附件，随保留期到期清理或随任务还原恢复。
  - `agent-history.json`：AI 助手历史会话记录。
- **存储迁移**：可在桌面端 **设置 -> 数据与存储** 中将存储目录切换或迁移到任意本地盘、iCloud Drive 或 OneDrive 文件夹中。

---

## 版本历史

完整变更记录请参阅 [CHANGELOG.md](./CHANGELOG.md)：

- **v1.2.12**（`2026-12-04`）：标签系统重做（标题 #标签 取代彩色类别，新增标签页、`#` 联想与错拼气泡建议）；截止日期菜单改为「今天/明天/下周+周几」并可打开月历，提醒支持「选择日期和时间」；AI 任务会话显示任务标题并可一键回到任务，AI 历史栏可折叠；计划内按天分组、超过两个月才归入「稍晚」；底部添加栏聚焦动画；修复选择日期不弹日历、AI 输入框被遮挡、标签预览移入即消失。
- **v1.2.11**（`2026-12-04`）：计划内改为按天分组（今天 / 明天 / 「周一 12月7日」「周二 12月8日」…，最多两周），超过两周的任务归入「稍晚」。
- **v1.2.10**（`2026-12-04`）：设置新增「界面动画与微动效」开关；我的一天的建议面板接入 AI 建议；右键「选择日期」与批量「选择日期」改为月历弹层；批量栏「重要」换成「到期时间」下拉；右键菜单/二级菜单/批量下拉/日历控件补齐动效；任务重排用 FLIP 平滑位移并加批量 toast；修复多选右键只改一条、批量下拉被遮挡、外部写入不自动刷新、备注链接显示文件名。
- **v1.2.9**（`2026-12-03`）：修复附件预览报「附件不存在」（回收站目录回退 + `sendFile` 允许点目录 + 文件名含 `#`/空格时用 `storedName` 重新编码 URL）；AI 聊天消息可选中复制；精简体积（语言包只留中英文、前端依赖移 devDependencies，解压 408.6MB → 329.6MB，zip → 145.4MB）。
- **v1.2.8**（`2026-12-03`）：AI 助手页改为 Codex 简洁布局（居中「我们要做什么?」+ 紧凑 `+`/`↑` 输入框，有消息回到底部）；`+` 号二级菜单收纳附件与 4 条快捷建议；关联任务移到 `+` 后同一行、点空白自动收起；任务详情 AI 精简为 `⋯` 菜单 + 对话框，「在 AI 页打开」改 `↗` 图标悬停提示；`⋯` 菜单在下方不足时向上弹；启动恢复上次页面。
- **v1.2.7**（`2026-12-03`）：新增小窗模式（右上角按钮缩为 400×620、侧栏浮层抽屉切换列表、默认计划内、退出恢复）；排序并入「…」菜单并加弹出动画；底部添加任务对齐 Microsoft To Do（内联快捷操作，空输入隐藏）；修复启动闪现默认数据；列表左右间距 40px、行间距 2px；日历小窗默认收起待排期。
- **v1.2.6**（`2026-12-03`）：所有任务列表（回收站 / 计划内 / 全部 / 普通列表 / 我的一天 / 重要 / 已完成）统一改为单一扁平化虚拟列表，超大数据量下滚动不再卡顿，后续新建的列表自动生效；移除列表顶部「按“…”排序」提示条。
- **v1.2.5**（`2026-12-03`）：修复进入「已完成」页黑屏（React 无限更新循环）、修复「已完成」页卡顿（打印专用视图此前常驻渲染全部已完成任务，DOM 从约 5.4 万降到约 500）、移除全局平滑滚轮劫持恢复原生滚动、虚拟列表内任务行关闭入场动画。
- **v1.2.4**（`2026-12-03`）：「已完成」与 AI 助手会话框改用虚拟列表（react-virtuoso）优化超长列表滚动（中间版本，其黑屏问题已在 v1.2.5 修复）。
- **v1.2.3**（`2026-12-03`）：修复任务组右键菜单无法打开问题、隐藏「已完成」数字计数；新增 Excel / Word / 图片离线预览与拖拽文件创建任务；优化 AI 助手界面、进入待排期/日历默认关闭任务详情页，并加入全局平滑鼠标滚轮效果。
- **v1.2.2**（`2026-12-02`）：「计划内」视图按完成日期精准过滤，仅保留今天勾选的任务（含已逾期但在今天勾选的任务），今天之前（不含今天）已勾选任务自动隐藏不再显示。
- **v1.2.1**（`2026-12-02`）：「计划内」视图开启显示已完成任务时，不再单独归入底部「已完成」折叠分组，而是直接保留在原有截止日期分组（「今天」「明天」等）下显示，方便就地对照当日进度。
- **v1.2.0**（`2026-12-02`）：新增 AI 助手工作区（CLI 白名单 + 拖拽排序、API Key 分区、AI 总开关、附件自动绑定、右键快捷菜单）、任务组完整右键菜单、微软 To Do 极简 UI、日历悬停预览、Shift 区间批量操作及数据库防呆校验。
- **v1.1.0**（`2026-12-02`）：新增文件拖拽上传按任务自动归档、回收站与到期自动清理、备注放大编辑弹窗与 Fluent 微动效优化。
- **v1.0.0**（`2026-12-01`）：首个纯本地桌面端与 Web/CLI 版本，支持列表组、子步骤、日历拖拽排期、主题壁纸与暗黑模式。
