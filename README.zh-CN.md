# ivdni-visual-code-engine

[English](README.md) · [Architecture / 技术架构](ARCHITECTURE.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Third-party notices](THIRD_PARTY_NOTICES.md) · [Release notes](RELEASE_NOTES.md) · [Audit](OPEN_SOURCE_AUDIT.md)

开发时为 JSX 注入源码标记，将 Chromium 中的选择映射到受控 React/TypeScript/CSS 示例，预览补丁并按哈希校验应用和撤销。

## 安装与运行

需要 Node.js 22.12+ 和 npm，不依赖 IVDNI 主仓库或内部服务。

```sh
git clone https://github.com/galokme/ivdni-visual-code-engine.git
cd ivdni-visual-code-engine
npm ci
npm run build
npx playwright install chromium
npm run demo
```

demo 自行启动 4173 端口服务，修改并撤销自带 fixture；先停止同端口服务，保持 fixture 未被编辑。结果生成于 evidence/。仅查看示例可执行 npm run dev，打开 http://127.0.0.1:4173。

## 边界

仅用于受控本地示例；CSS 和共享组件编辑可能影响多个实例。当前 main 尚无生产级符号链接防护、并发编辑保护、恢复或审批界面，不支持任意网站反向映射。录制脚本仅为演示，不能作为验收证据。

## 许可证与版本

自有代码采用 [MIT](LICENSE)，第三方依赖及字体仍遵循原始许可证。
v0.1.0 最终发行门禁已通过，详见 OPEN_SOURCE_AUDIT.md。private: true 用于避免意外发布 npm 包。
