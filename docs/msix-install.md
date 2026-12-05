# 安装 MSIX 版本

> ⚠️ MSIX 是自签名包，Windows 的部署服务会**以 SYSTEM 身份**校验证书链，
> 因此证书必须装进「**本地计算机** \ 受信任的根证书颁发机构」（需要管理员权限）。
> 只装到「当前用户」会报 `0x800B0109`。
>
> 如果不想折腾证书，可直接用 NSIS 安装包（`release\Microsoft To Do 本地版 Setup x.y.z.exe`），
> 双击即可安装到 `%LOCALAPPDATA%\Programs\local-todo-app`，无需管理员权限。

## 安装步骤

1. **以管理员身份**打开 PowerShell，信任签名证书：

   ```powershell
   certutil -addstore -f Root "<路径>\Todo-Local-Publisher.cer"
   ```

2. 同一窗口安装应用：

   ```powershell
   Add-AppxPackage "<路径>\Todo v1.2.12-x64.msix"
   ```

   也可以在这两步之后直接双击 `.msix` 安装。

3. 从开始菜单打开「Microsoft To Do 本地版」。

## 卸载

- 设置 → 应用 → 「Microsoft To Do 本地版」→ 卸载。
- 删除证书（可选，管理员）：`certutil -delstore Root "<证书指纹>"`，
  或在 `certmgr.msc` 的「受信任的根证书颁发机构」中删除 `Panhui Local Todo`。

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
