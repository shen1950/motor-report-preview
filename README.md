# motor-report-preview（电机诊断报告预览）

玻尔（Bohrium / 科学空间）`file-preview` 类 Widget：打开 `motor-test-diagnostics` 技能产出的诊断结果 JSON 时，渲染为中文可视化报告（概览指标、频谱/包络峰值柱状图、候选故障证据卡片、未评估项、醒目局限声明）。

- 版本：0.1.0（manifest `displayName` = 「电机诊断报告预览」）
- SDK：`@dp-bohrium/widget-sdk@0.11.1`，CLI `bohr-widget@0.7.2`
- 已发布：`widgetId = up0oRyXmXuY-K1jh`（详见下文「发布状态」）

## 一、匹配方式与真实能力边界

SDK 的 `file-preview` 贡献只能按**扩展名**匹配（schema `WidgetFilePreviewContribution` 只有 `extensions` 数组，没有按内容、文件名正则或工具名过滤的字段）。诊断结果 JSON 的扩展名是 `.json`，所以本 Widget 在 manifest 里声明：

```json
"contributes": { "widget": { "type": "file-preview", "extensions": ["json"] } }
```

这意味着**工作区里所有 `.json` 文件的预览入口都会被本 Widget 接管**，不只是诊断结果。因此：

- 是 `motor-test-diagnostics` 诊断结果 → 按下方数据约定渲染报告；
- 不是诊断结果（任意普通 JSON、数组、标量）→ 显示「该 JSON 不是电机诊断结果」降级说明，列出文件大小与顶层字段，不白屏；
- JSON 解析失败 / 文件为空 / 读取被截断 → 各自的降级卡片。

`preview` 字段由 Host 提供文件引用（`request.content.file`），文件内容不能从 RenderRequest 直接拿到，必须通过 `context.files.read({ file, offset, length, encoding })` 读取；manifest 相应申请了 `capabilities.files.metadata` 与 `capabilities.files.read`。

## 二、输入数据约定

识别的 JSON 来源（只读 `motor-test-diagnostics` 的脚本输出，字段以实际 JSON 为准）：

| 类型 | 识别条件 | 渲染 |
|---|---|---|
| 诊断结果（`spectrum_analyze.py` 输出） | `tool` 含 `spectrum_analyze`，或存在 `channels` 且带 `signal_type`/`parameters`/`schema_version` | 完整报告 |
| 理论特征频率（`fault_frequencies.py` 输出） | `tool` 含 `fault_frequencies`，或存在 `characteristic_frequencies` | 特征频率表（附公式与备注） |
| 分析失败结果 | `status == "error"` 且带 `error`/`missing_inputs`/`conflicts`/`tool` | 错误卡片（错误信息、缺失参数、参数冲突） |
| 非电机 JSON | 以上都不满足 | 降级提示（文件名、大小、顶层字段） |
| 非法 JSON / 空文件 | `JSON.parse` 失败 / 空白 | 降级提示 |

诊断结果使用到的字段：

- 顶层：`schema_version`、`status`、`tool`、`input_file`、`signal_type`、`unit`、`symptom`、`motor`、`missing_inputs`、`warnings`、`limitations`；
- `motor.operating_point`：`motor_type_zh`、`pole_pairs`、`f1_hz`、`rotor_speed_rpm`、`sync_speed_rpm`、`slip`、`rotor_mechanical_frequency_hz`；
- `motor.not_computed` / `motor.warnings`；
- `channels[]`：`name`、`unit`、`sampling`（`fs_hz`、`n_samples`、`duration_s`、`rayleigh_resolution_hz`、`fs_source`、`time_uniform`）、`tolerance_hz`、`raw_stats`、`top_peaks[]`、`analysis`、`candidates[]`、`observations[]`、`not_evaluated[]`、`limitations[]`；
- `analysis` 按信号类型读取：
  - `current`：`fundamental`、`sidebands`、`zero_offset_check`、`non_frequency_faults`、`not_evaluated`；
  - `vibration`：`raw_spectrum`（`raw_ac_rms`、`top_peaks`）、`envelope_analysis`（`band_hz`、`envelope_rms`、`max_frequency_hz`、`top_peaks`）、`not_evaluated`；
  - `torque`：`torque_stats`（`ripple_rms`、`ripple_rate_pct`）、`electrical_orders` / `mechanical_orders`（`thd_pct`、`orders`）；
  - `voltage`：`harmonics`（`thd_pct`、`thd_note`、`base_frequency_hz`、`max_order_computed`、`orders`）；
- `candidates[]`：`rank`、`fault_id`、`fault_zh`、`score`、`level`、`summary_zh`、`evidence_count`、`evidence[]`（`feature_id`、`label_zh`、`expected_hz`、`peak_freq_hz`、`frequency_error_hz`、`amplitude`、`amplitude_unit`、`ratio`、`ratio_reference`、`snr`、`hit`、`core`）、`caveats[]`。

降级规则（不白屏）：

- 缺失字段逐个跳过（指标值为 `null`/缺失时不渲染该卡片；`thd_pct: null` 保留「未计算」提示）；数字字符串按数字解析；非数组字段当空数组；非对象候选项忽略；
- 候选缺 `rank` 时按 `score` 降序后补序号；缺 `evidence_count` 时由 `evidence` 推导 hit/total；
- `channels` 缺失或全空：仍展示头部概览与「未找到通道数据」提示 + 局限声明；
- 多通道：逐通道堆叠展示（每个通道各自指标、图表、候选与说明）；
- 电压信号无 `top_peaks` 时从 `analysis.harmonics.orders` 派生柱状图峰值，转矩同理从 `electrical_orders`/`mechanical_orders` 派生。

## 三、界面组成（中文）

1. 头部：标题「电机诊断报告预览」、信号类型徽章、单位、文件名、现象描述（缺失时提示未提供）、工具/schema/状态/输入文件；
2. 醒目声明条：匹配分是证据加权排序而非故障概率，仅辅助分析，不替代标准试验、解体检查与专家结论；
3. 概览指标卡：电机类型、极对数、转速、同步转速、基频、转差、机械转频、通道数、信号类型、单位；
4. 每通道：采样率/点数/时长/Rayleigh/容差等 chips → 指标卡（RMS、均值及按信号类型的关键指标，如基频幅值、零偏检查、原始振动 AC RMS、包络 RMS、转矩波动率、THD）→ 峰值柱状图（原生 SVG，无第三方依赖；振动为原始谱 + 包络谱双图；命中候选证据的峰用强调色）→ 候选故障卡片（排名、故障名、fault_id、等级、匹配分与分数条、证据 hit/total、摘要、证据明细含理论/实测频率与偏差/幅值/占比/参考量/SNR/核心特征标签、备注与提醒）→ 未评估项与说明（`not_evaluated`、`non_frequency_faults`、`observations`）；
5. 顶部级未评估项与缺失输入（`missing_inputs`、`motor.not_computed`）；
6. 底部「局限与免责声明」：合并顶层与通道级 `limitations` + 固定声明；
7. 页脚版本号。

## 四、文件读取与兼容

`context.files.read` 适配逻辑在 `src/core/file-reader.ts`（纯函数，可在 Node 中测试）：

- 请求统一用 `encoding: "base64"` 分块（默认 64 KiB），逐块解码字节、拼接后用 `TextDecoder("utf-8")` 解码，避免 utf8 字节区间切断多字节字符；
- 按 `eof` / `truncated` / `nextOffset` / `bytesRead` 推进偏移；首块返回的 `revision` 作为后续块 `expectedRevision`；`FileReference.revision` 存在时首块即携带；
- 旧 Host 只返回 `{ content, encoding }`、没有游标字段时按单次完整响应处理（utf8 与 base64 都兼容）；
- 首块返回 `resource-limit` 时自动把块大小减半（最小 1 KiB）重试一次；其他失败显示可恢复错误卡片（按 `reason` 给出中文原因；`retryable`/超时/内部错误提供「重试读取」按钮，不自动重试）；
- 上限：文件 > 2 MiB（`file.size` 已知）时只读首块（64 KiB）做嗅探并标记截断；累计读取不超过 2 MiB，超限标记截断并提示；
- 同一次 render 快照（文件 id/版本/大小 + request.revision + state）命中缓存时不重复读取，主题变化只重绘样式。

## 五、安全

- 所有来自 JSON 与文件名的文本都经 `escapeHtml` 转义（含 `& < > " '`）后才进入 HTML 字符串；SVG 内只有数值坐标与转义后的 aria-label/提示文本；
- 主题颜色 token 经 `safeColor` 白名单校验（十六进制/颜色名/rgb/hsl），拒绝 `;`、`url(...)`、`expression(...)` 等注入；
- 不发起任何网络请求、不加载外部资源、不注入外部脚本；样式仅内联注入并由 `subscriptions` 在停用时移除；
- `innerHTML` 只写入本模块 `render.ts` 生成的已转义 HTML 字符串（单元格全部来自 `escapeHtml` 或数值格式化函数）。

## 六、工程结构

```
motor-report-preview/
├── manifest.json             # file-preview / extensions:["json"] / capabilities.files.{metadata,read} / 6 个 samples
├── package.json / package-lock.json / tsconfig.json / tsdown.config.ts / widget-toolchain.json
├── src/
│   ├── widget.ts             # 胶水：activate、主题、render 调度、事件委托（重试）、files.read 调用
│   ├── widget-host.ts        # SDK 模板入口 runWidgetHost
│   └── core/
│       ├── escape.ts         # HTML 转义
│       ├── format.ts         # 有效数字/Hz/百分比/字节格式化
│       ├── model.ts          # JSON 识别 + 归一化模型 + 图表规格构建（纯函数）
│       ├── chart.ts          # 原生 SVG 柱状图（纯函数）
│       ├── render.ts         # CSS 与各状态/类型 HTML 字符串（纯函数）
│       └── file-reader.ts    # 分块/分页/base64 文件读取（纯函数，注入 read 回调）
├── samples/
│   ├── data/*.json           # 样例数据：3 个诊断示例 + 特征频率示例（复制自 motor-test-diagnostics 合成夹具输出）+ 错误结果 + 普通 JSON
│   └── <id>.json             # sync-samples.mjs 生成的 RenderRequest 样例（6 个）
├── preview/fixtures.json     # 本地预览用 files.read 内容夹具（不随上传 ZIP 打包）
├── scripts/
│   ├── rename-iife.mjs       # 构建后改名产物
│   ├── sync-samples.mjs      # 由 samples/data 生成 RenderRequest + fixtures + 回写 manifest.samples
│   └── render-snapshots.mjs  # 用纯渲染器把 6 个样例渲染成离线 HTML 快照（output/render-snapshots/）
├── tests/                    # node --test 单元测试（38 项）
├── output/                   # 构建/检查/打包/发布回执、ZIP、离线渲染快照、验证说明
├── .wsproject                # wsweep 保留项：manifest.json、widget-toolchain.json、tsdown.config.ts、.widget-build-receipt.json
├── README.md / STATUS.md
└── dist/widget.js            # 构建产物（不提交）
```

渲染逻辑（`core/*`）不碰 DOM、不依赖 SDK，可在 Node 中直接 import（Node ≥ 22.18 原生剥离 TypeScript 类型）；`widget.ts` 只负责主题、调度、DOM 与能力调用。

收尾注意：`wsweep` 的根目录 tidy 不认识 Widget 工程的 `manifest.json` / `widget-toolchain.json`，首次运行曾把它们移进 `output/`；现已在 `.wsproject` 的 `keep_in_root` 登记，这两个文件必须留在工程根目录，否则 `bohr-widget build/check/pack` 会找不到 manifest。`tsdown.config.ts` 与 `.widget-build-receipt.json` 同样登记在保留项中。

## 七、本地命令

```bash
npm install
npm run samples:sync        # 修改/新增样例后运行
npm run build               # tsc --noEmit && tsdown && rename-iife
npm test                    # node --test，38 项纯逻辑测试
npm run check               # bohr-widget check .
npx --no-install bohr-widget doctor . --json
npm run widget:pack -- --out output/motor-report-preview-0.1.0.zip --json
node scripts/render-snapshots.mjs   # 输出 output/render-snapshots/*.html
```

未运行 `bohr-widget dev` / 任何带 `--open` 的预览命令，也未启动任何浏览器（遵守本机 Windows 账户锁定硬规则）。真实渲染效果未见浏览器目检，详见「限制」。

样例（manifest `samples`，每个都有 RenderRequest + `preview/fixtures.json` 夹具）：

| id | 内容 |
|---|---|
| `current-broken-bar` | 电流：50 Hz 基频叠加 46/54 Hz 断条边频，候选「转子断条」 |
| `vibration-bpfo` | 振动：BPFO 周期冲击 + 2 kHz 载波，原始谱 + 包络谱双图 |
| `torque-6x` | 转矩：6×/12× 电频率 + 1× 机械转频脉动，3 个候选 |
| `fault-frequencies` | 感应电机理论特征频率表（21 条） |
| `error-result` | `status: "error"` 且缺失 `--fs` 的结果 |
| `other-json` | 普通 JSON，验证非诊断降级提示 |

样例数据来自 `projects/01-agent-tooling/motor-test-diagnostics/output/example_*_result.json` 与 `example_fault_frequencies_induction.json`（该仓库 `tests/fixtures` 的合成信号输出，只读复制，未改源项目），不含真实台架数据。

## 八、验证与发布状态（2026-12-18）

本地验证：

- `npm test`：38 项通过（转义/格式化、SVG 图表、模型解析与降级、渲染 HTML 与 XSS、文件分页与容错）；
- `npm run build`：tsc 通过，`dist/widget.js` 113,669 字节（< 1 MiB）；
- `bohr-widget check .`：`ok=true`，6 项全过（manifest/schema、entry、samples、fixtures 覆盖 6 个引用文件）；
- `bohr-widget doctor .`：`ok=true, ready=true, hostCompatibility=unknown`；
- `bohr-widget pack`：`ok=true`，ZIP 123,160 字节（8 个文件：dist/widget.js、manifest.json、6 个 samples/*.json），`sha256:57190c4a67dfb96d2eaeedf67885f8c417119d5b7d05a27d21eac126a0819bbc`；唯一 warning 是 `preview/fixtures.json` 未随包包含（预期行为）。

平台回执（全部在 `output/`）：

- `bohr widgets list --query motor-report` 发布前为空，无同名 Widget；
- `--dry-run`：4 步计划与 digest 校验通过（`output/publish-dryrun.json`）；
- **private 发布成功**：`widgetId = up0oRyXmXuY-K1jh`，`mode = created`，`completedSteps = upload/commit/release-checks/publish`，`version.id = 1a5b2578095e98d88b95b7302915a7f7`（v1），`bundleDigest = sha256:57190c4a…819bbc`；release-checks 6 项中 `package/manifest/bundle/package_limits/entry` passed，`security` 为 warning（`dist/widget.js` 命中 `network-api`「发现网络 API 使用特征」，SDK 模板包默认即存在，不阻断发布，`publishable=true`）；回滚命令 `bohr widgets versions unpublish 1a5b2578095e98d88b95b7302915a7f7`；
- 复核 `widgets list --visibility private` / `widgets get` / `versions list` / `release-checks` 与回执一致（`output/widget-*.json`、`output/versions-list*.json`、`output/release-checks.json`）；
- **public 尝试**：`bohr widgets versions submit-review 1a5b2578095e98d88b95b7302915a7f7` 返回 `ok=true`，版本进入 `status=pending_review`、`visibility=public`（`output/public-submit-review.json`）；随后 `bohr widgets set-visibility up0oRyXmXuY-K1jh public` 返回 HTTP 409 `WIDGET_PUBLIC_REQUIRES_APPROVED_VERSION`（`a Widget can be made public once one version is approved`，`retryable=false`，`output/public-set-visibility.json`）。按要求只尝试一次、未重试。

## 九、限制与待用户事项

- **未做浏览器/客户端目检**：本机禁止启动任何浏览器与 `bohr-widget dev --open`，故真实首帧、主题切换、滚动区、iframe 尺寸与玻尔预览面板宽度适配只经过纯渲染快照与单元测试验证，未在玻尔客户端实际打开确认。建议用户在玻尔客户端用 6 个 sample 逐个目检（尤其窄宽度下的图表与证据卡片换行）。
- **public 待审核**：v1 已是 `pending_review`；平台审核通过后由用户执行 `bohr widgets set-visibility up0oRyXmXuY-K1jh public` 切换到公开（如需撤回审核或恢复私有活跃状态，可使用 CLI 的 `bohr widgets versions ...` 子命令，本次未擅自操作）。
- **扩展名接管范围**：`file-preview` 仅支持扩展名匹配，声明 `json` 会接管全部 `.json` 预览；非诊断 JSON 已有降级页但会看到本 Widget 的卡片而不是原始 JSON 文本。
- **体积上限**：单文件读取上限 2 MiB，超限只嗅探首 64 KiB 并提示截断；诊断结果通常远小于此值。
- **数值呈现**：仅格式化展示 JSON 中已有数值，不重算、不补造；`thd_pct: null` 显示「未计算」；图表峰值为 `top_peaks` 前 12 个。
- **preview fixtures**：`preview/fixtures.json` 仅用于本地/平台预览样例，不进入上传 ZIP（`pack` 会有对应 warning）。
- **安全扫描 warning**：`network-api` 命中来自 SDK 运行时依赖，本 Widget 自身未调用 `network.fetch`。

## 开源许可与仓库

- GitHub：https://github.com/shen1950/motor-report-preview
- 许可证：MIT（见 [LICENSE](./LICENSE)）
