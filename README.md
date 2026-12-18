# 数命 SPU 社区 PC 预览

市集开店、企业 AI 转型诊断、巴公房子住客助手、Mark印时间胶囊与机器人咖啡厅共用同一个社区首页。

[26 张高清预览](previews/) · [五分钟演示路线](使用说明.md) · [配图生成记录](生成提示词.md) · [Figma 设计文件](https://www.figma.com/design/o9pyJblk2NvUkRUOFDsgUY/数命科技?node-id=56-2)

![数命 SPU 社区首页](previews/00-1%20社区首页%20·%20服务大厅.png)

## 运行与导出

在此目录使用 `npm ci` 安装依赖。执行 `npm run dev` 启动开发预览。

先执行 `npm run build` 构建 dist。打开 dist/index.html 时需要保留旁边的 art 目录。

- `node scripts/offline.mjs` 生成可独立发放的 HTML 和素材目录。
- `npm run render` 使用本机 Chrome 按 scripts/routes.json 导出 26 张预览图。可通过 OUT 指定目标文件夹。
- `node scripts/check.mjs` 使用本机 Chrome 对构建产物运行五条示例流程。设置 HTML 可指定单文件预览地址。

默认导出路径为 ../output/saig-1218/T06-SPU社区-PC。界面展示虚构样例与本地交互，用户确认仅更新当前页面状态。
