# 发布手册

## 生成安装包

在插件项目根目录运行：

```bash
npm ci
npm run rc
npm pack
```

`npm run rc` 包含类型检查、构建、单元测试、进程恢复与 DSH 插件加载测试，以及在独立目录真实安装并加载压缩包。安装包包含插件配置、编译产物、安装说明、变更记录和许可证。

在独立目录用 `npm install /绝对路径/dsh-aa-bridge-doctor-<版本>.tgz` 核对依赖安装，再通过 DSH 的「插件 → 添加插件」加载压缩包。启用后观察插件日志和远程控制面板。确认报告所列平台与实际验证环境一致。

## 公开分发

- GitHub Release 使用与 `package.json` 一致的版本标签，附上同一份已验收的 `.tgz`。发布说明引用 `CHANGELOG.md` 中对应版本。
- 若同步到 npm，按 npm 账号的登录流程认证，再在项目根目录运行 `npm publish`。发布后核对注册表版本与归档内容。
- 确认公开页面展示 README 中的完整作者信息，下载包与本地验收文件一致。

GitHub 仓库：[simonsxxs/dsh-aa-bridge-doctor](https://github.com/simonsxxs/dsh-aa-bridge-doctor)
