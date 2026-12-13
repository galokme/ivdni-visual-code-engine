# Architecture / 技术架构

`vite.config.ts` instruments host JSX during development and exposes a source
manifest. `src/engine/selection.ts` reads Chromium DOM geometry and resolves IDs.
`src/engine/proposals.ts` creates fixture-specific text/CSS proposals.
`src/engine/transaction.ts` checks hashes/ranges, writes via same-directory rename,
and verifies the postimage before reverting. `src/shared/contracts.ts` defines
these boundaries. `scripts/demo.ts` exercises the controlled fixture end to end.
The production build contains the fixture UI, not a deployable editing service.

Data flow: browser selection → manifest → proposal/diff → apply → reload → revert.
Browser data is untrusted. Use only a trusted, single-user local fixture without
symlinks or concurrent writers. Path and symlink checks are not a race-proof filesystem sandbox.

开发插件生成源码标记，选择器读取 DOM，提案模块生成 diff，事务模块校验后写入和撤销。
仅开发模式暴露源码 manifest；生产构建是示例 UI。当前边界不是生产文件系统沙箱。
