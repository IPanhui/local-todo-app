# Todo v1.2.21 版本归档与更新日志

- **版本标识**：`v1.2.21`（`package.json` 版本号：`1.2.21`）
- **发布时间**：2026-12-09
- **Git 标签**：`local-todo-app` 仓库内标签 `v1.2.21`

## 本次修复

v1.2.20 的「electron-as-node 垫片」已经生效（日志出现 `cli env: node.exe not found, using electron-as-node shim`），但随后报：

```
stderrHead: "'\"F:\\微信文件\\...\\Microsoft To Do 本地版.exe\"' 不是内部或外部命令…"
```

**根因**：垫片 `node.cmd` 把应用 exe 的完整路径写死在批处理里，而 cmd.exe 按 **OEM 代码页（中文系统 = GBK/936）** 读取 `.cmd` 文件。路径中带中文（「微信文件」「本地版」）时被解码成乱码，于是命令行找不到该程序。

## v1.2.21 的修复

1. `node.cmd` 保持**纯 ASCII**，不再写入任何中文或变量展开后的路径：

   ```
   @echo off
   set ELECTRON_RUN_AS_NODE=1
   if "%TODO_CLI_NODE%"=="" exit /b 9009
   "%TODO_CLI_NODE%" %*
   ```

2. exe 路径改为通过环境变量 `TODO_CLI_NODE` 传给子进程 —— 环境变量是 Unicode，不受代码页影响。

## 实测

- 用 `chcp 936`（GBK）在中文路径下执行垫片：`node -e "console.log(process.version)"` → `v24.22.3`
- 模拟 CLI 调用方式：`node "probe.js" a b` → `script ran: a,b`

## 如果仍然失败

说明该机器完全没有 Node.js 且垫片也起不来（极少见）。可让那台电脑上的 AI 直接修复环境，指令：

```
这台 Windows 上的 CodeBuddy CLI 无法启动，报错 "'node' 不是内部或外部命令"。
请帮我：
1. 运行 where codebuddy / codebuddy --version 并记录输出；
2. 检查 node -v、where node；若没有 Node.js，用 winget install OpenJS.NodeJS.LTS 安装（或从 nodejs.org 装 LTS），装完重开终端；
3. 查看 %LOCALAPPDATA%\WorkBuddyCLI\codebuddy.cmd 的内容，确认它用的是 %dp0%\node.exe 还是 PATH 里的 node；
4. 若 CLI 目录里没有 node.exe，把 Node 安装目录加入 PATH；
5. 最后在新开的 cmd 里跑 codebuddy --version 和 codebuddy -p "你好"，把完整输出贴出来。
```
