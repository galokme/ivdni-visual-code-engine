# IVDNI Visual Code Engine

[English](README.md) · [SDK 和 Agent 接入](INTEGRATION_NOTES.md) · [技术架构](ARCHITECTURE.md) · [验证记录](docs/verification.md) · [安全边界](SECURITY.md)

**v1.0.0-rc.3** 面向本地 React/Vite 项目。选中真实 DOM 后，可以查看组件实例、JSX 位置、样式声明及计算值，在预览区调整内容与样式，审阅 Diff 后写入源文件。

![Playground 实际运行截图](docs/playground.png)

## 启动

需要 Node.js 22.12+ 和 npm。

```sh
git clone --branch feat/visual-engine-rc3 https://github.com/galokme/ivdni-visual-code-engine.git
cd ivdni-visual-code-engine
npm ci
npm run dev
```

打开 [Playground](http://127.0.0.1:4173/__ivdni/)。根路径是被编辑的应用。

1. 在 Preview 模式点击 Save trail，切回 Design 选择标题。
2. 修改文字和颜色。Review changes 显示两个文件的 Diff，Apply to source 会实际写入 `fixture/src`。检查应用内 Saved 状态，再用 Undo 恢复。
3. 选择第二项时长。改文案只改这次调用的参数，改共享颜色会影响三个值。Source 可查看调用点和样式来源。Copy for AI 将上下文复制到剪贴板，不调用外部模型。

## 接入已有项目

适用于客户端渲染的 React 18/19 和 Vite `^6.4.0 || ^7.0.0`。Vite 8 未验证。在引擎目录执行 `npm ci` 和 `npm pack`，然后在目标项目中运行以下命令。将示例路径换成刚生成的压缩包路径。

```sh
npm install -D /path/to/ivdni-visual-engine-1.0.0-rc.3.tgz
npx ivdni serve --write
```

打开 [本地编辑器](http://127.0.0.1:5173/__ivdni/)。不传 `--write` 时可以定位和生成提案，不能落盘。也可把 `visualCode({ write: true })` 放在现有 Vite 配置的 React 插件前，并使用原项目启动命令。两种方式选一种。详见 [SDK、CLI 和 Agent 示例](INTEGRATION_NOTES.md)。

## RC.3 的 Studio 和 MCP

Studio 在现有工作台预览待提交的源码修订。应用前依据已审阅 Diff 重建源码，并检查当前修订。写入由宿主权限和项目历史管理，撤销重做同步恢复预览与导出的源码。

MCP 默认只读。开启 `--write` 后，应用需要已审阅的计划和客户端表单确认。撤销与重做也逐次确认。客户端缺少表单确认能力时仍可检查、规划和查看 Diff，写操作会被拒绝。

## 边界与验证

[研发验收矩阵](docs/phase-matrix.md) · [框架兼容性](docs/frameworks.md) · [测试报告](docs/verification.md) · [演示录屏](docs/editor.mp4)

候选版提供画布拖拽与尺寸调整、混合属性批量编辑、双视口断点预览、CSS 变量编辑、受限 JSX 结构重构和 MCP 接入。匹配数量来自当前页面。动态表达式和无法确认的样式来源交由人工审阅。已提交的撤销历史保存在本地事务日志，重启后可恢复。

执行 `npx playwright install chromium` 后运行 `npm test`。浏览器测试在临时项目中进行，运行证据写入 `evidence/`。生产构建仅包含样例应用，SDK 与类型声明单独输出至 `dist/`。

自有代码和原创插图使用 [MIT](LICENSE)。[第三方声明](THIRD_PARTY_NOTICES.md) 和 [原始许可证](THIRD_PARTY_LICENSES.md) 继续适用。本版本未发布到 npm。
