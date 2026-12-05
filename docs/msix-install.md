# 安装 MSIX 版本

## 安装步骤

1. **信任签名证书（只需一次）**
   双击 `Todo-Local-Publisher.cer` → 点「安装证书」→ 选择「当前用户」
   → 选「将所有的证书都放入下列存储」→ 浏览 → **受信任的根证书颁发机构**
   → 确定 → 弹出安全警告时点「是」。

   > 这一步是必须的：MSIX 是自签名包，Windows 要求签名链的根证书受信任。
   > 也可以命令行执行（会弹一次确认框）：
   > `certutil -user -addstore Root Todo-Local-Publisher.cer`

2. **安装应用**
   双击 `Todo v1.2.12-x64.msix` → 在安装窗口中点「安装」。

3. 从开始菜单打开「Microsoft To Do 本地版」。

## 卸载

- 设置 → 应用 → 「Microsoft To Do 本地版」→ 卸载。
- 删除证书（可选）：`certmgr.msc` → 受信任的根证书颁发机构 → 证书 →
  删除签发者为 `Panhui Local Todo` 的条目。

## 说明

- 数据目录与便携版一致（`%USERPROFILE%\.microsoft-todo-local` 与存储配置里指定的
  `todo-db.json`）；MSIX 属于 full-trust 桌面应用，但部分系统目录写入可能被
  重定向到 `%LOCALAPPDATA%\Packages\Panhui.LocalTodo_*\`。
- 与便携版 exe 同时安装不会有冲突，但两者共用同一份数据文件。

## 重新生成

```powershell
npm run pack:win            # 生成 release\win-unpacked
pwsh -File scripts/build-msix.ps1   # 打包 + 签名，输出到项目根目录
```

脚本会复用已有的自签名证书（`Cert:\CurrentUser\My` 中 Subject 为
`CN=Panhui Local Todo` 的那张），没有则自动创建，并导出 `.cer` 供分发。
