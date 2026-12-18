# STATUS — motor-report-preview

## 目标

开发并发布玻尔 `file-preview` Widget「电机诊断报告预览」（`motor-report-preview`）：打开 `motor-test-diagnostics` 产出的诊断结果 JSON 时渲染中文可视化报告（概览、频谱/包络峰值 SVG 图、候选故障证据卡片、未评估项、醒目局限声明），对缺失/旧版/非诊断 JSON 友好降级，全文本转义防 XSS。

## 当前状态（2026-12-18）

- 本地工程完成：`src/core/*` 纯逻辑与 `src/widget.ts` 胶水分离；6 个样例（3 诊断 + 1 特征频率 + 1 错误结果 + 1 普通 JSON）；`preview/fixtures.json` 夹具已生成。
- 验证通过：`npm test` 38/38；`tsc --noEmit` 通过；`dist/widget.js` 113,669 B；`bohr-widget check` ok（6 项）；`doctor` ok/ready；`pack` ZIP 123,160 B（8 文件），sha256 `57190c4a67dfb96d2eaeedf67885f8c417119d5b7d05a27d21eac126a0819bbc`。
- 平台发布：
  - private：成功。`widgetId = up0oRyXmXuY-K1jh`，`versionId = 1a5b2578095e98d88b95b7302915a7f7`（v1），`mode = created`，4 步完成；release-checks `publishable=true`（security 为 SDK 自带 `network-api` warning）。
  - public：已 `submit-review`，v1 `status = pending_review`、`visibility = public`；`set-visibility public` 返回 409 `WIDGET_PUBLIC_REQUIRES_APPROVED_VERSION`（需先有审核通过的版本），已记录、未重试。
- 回执与离线渲染快照在 `output/`（索引见 `output/VERIFICATION.md`）。

## 下一步（待用户）

1. 在玻尔客户端/网页实际打开 6 个 sample 目检渲染（本机禁止启动浏览器，未做真实 UI 目检）。
2. 等待平台公开审核结果：通过后执行 `bohr widgets set-visibility up0oRyXmXuY-K1jh public` 完成公开；若需撤回或恢复私有活跃版本，用 `bohr widgets versions ...` 处理（本次未擅自动作）。
3. 如需绑定 Agent：`bohr agents dev widget-bindings available --agent <agent-id>` 后按手册 set。

## 已知坑

- `file-preview` 只能按扩展名匹配；`extensions:["json"]` 会接管工作区全部 `.json` 预览，非诊断 JSON 依赖本 Widget 的降级卡片。
- `preview/fixtures.json` 不随上传 ZIP 打包（pack 会 warning），但 `check` 需要它覆盖 samples 引用的文件；改样例后跑 `npm run samples:sync`。
- `context.files.read` 的 utf8 分块会切断多字节字符，本实现统一用 base64 分块 + 字节拼接 + TextDecoder；旧 Host 无游标字段时按单次完整响应兼容。
- 文件 > 2 MiB 只嗅探首 64 KiB 并标记截断；`resource-limit` 首块自动减半一次。
- `security` 扫描 warning `network-api` 来自 SDK 运行时，不阻断发布，不是本 Widget 发网络请求。
- 收尾门禁：`wsweep sweep --apply` 首次运行时曾把根目录必需的 `manifest.json`、`widget-toolchain.json` 当作散落产物移进 `output/`；已移回原处，并在 `.wsproject` 的 `keep_in_root` 登记 `manifest.json`、`widget-toolchain.json`、`tsdown.config.ts`、`.widget-build-receipt.json`，之后 `sweep` 通过、`check` 退出码 0 且基线为 0 项。后续若再跑全工作区 tidy，不要移除这两个文件。
- `submit-review` 后版本状态由 active/private 变为 pending_review/public，widget 级 visibility 仍为 private；public 切换必须等审核通过。
